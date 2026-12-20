import 'reflect-metadata';
import {
  ExecutionContext,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DispatchController } from '../modules/dispatch/dispatch.controller';
import { AcademicTimeLockGuard } from '../modules/guardrails/academic-time-lock.guard';
import { TIME_LOCK_FEATURE_KEY } from '../modules/guardrails/time-lock.decorator';
import { TimeLockService } from '../modules/guardrails/time-lock.service';
import {
  TimeLockDecision,
  TimeLockReasonCode,
} from '../modules/guardrails/time-lock.types';

const createContext = (
  request: Record<string, any>,
  handler: (...args: any[]) => any = () => undefined,
  cls: new (...args: any[]) => any = class {},
): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => cls,
  }) as unknown as ExecutionContext;

describe('AcademicTimeLockGuard', () => {
  let guard: AcademicTimeLockGuard;
  let timeLockService: { evaluateUserAccess: jest.Mock };

  const allowedDecision: TimeLockDecision = {
    allowed: true,
    isLocked: false,
    reason: 'Outside registered class hours. Courier is eligible for errands.',
    message: 'You are outside class hours. Restricted errand actions are available.',
    reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
    msuIdNumber: '2023-01429',
    role: 'STUDENT' as never,
    timestamp: new Date(2026, 8, 28, 11, 0, 0).toISOString(),
  };

  const lockedDecision: TimeLockDecision = {
    allowed: false,
    isLocked: true,
    reason: 'Courier is currently in registered class/exam hours',
    message:
      'You cannot accept errands right now: you are in class (CS121 - Data Structures, 08:30-10:00, Science Lab 2). Access is locked during class hours and unlocks at 10:00.',
    reasonCode: TimeLockReasonCode.IN_CLASS,
    msuIdNumber: '2023-01429',
    role: 'STUDENT' as never,
    timestamp: new Date(2026, 8, 28, 9, 0, 0).toISOString(),
    activeCourse: 'CS121',
    courseTitle: 'Data Structures',
    startTime: '08:30',
    endTime: '10:00',
    room: 'Science Lab 2',
    lockedUntil: new Date(2026, 8, 28, 10, 0, 0).toISOString(),
  };

  beforeEach(() => {
    timeLockService = { evaluateUserAccess: jest.fn() };
    guard = new AcademicTimeLockGuard(
      timeLockService as unknown as TimeLockService,
      new Reflector(),
    );
  });

  it('allows access when the time-lock decision allows it', async () => {
    timeLockService.evaluateUserAccess.mockResolvedValue(allowedDecision);
    const request: Record<string, any> = {
      user: { sub: 'u-1', username: 'amina', role: 'STUDENT' },
    };

    const result = await guard.canActivate(
      createContext(
        request,
        DispatchController.prototype.claimErrand,
        DispatchController,
      ),
    );

    expect(result).toBe(true);
    expect(request.timeLockDecision).toEqual(allowedDecision);
    expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith('u-1', {
      feature: 'ERRAND_CLAIM',
      timestamp: expect.any(Date),
    });
  });

  it('blocks access with a clear 423 informational response during class', async () => {
    timeLockService.evaluateUserAccess.mockResolvedValue(lockedDecision);
    const request: Record<string, any> = {
      currentUser: { id: 'u-1' },
      user: { sub: 'u-1', username: 'amina', role: 'STUDENT' },
    };

    let caught: unknown;
    try {
      await guard.canActivate(
        createContext(
          request,
          DispatchController.prototype.claimErrand,
          DispatchController,
        ),
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(HttpException);
    const exception = caught as HttpException;
    expect(exception.getStatus()).toBe(HttpStatus.LOCKED);
    expect(exception.getResponse()).toMatchObject({
      statusCode: HttpStatus.LOCKED,
      error: 'Locked',
      code: 'ACADEMIC_TIME_LOCK',
      isLocked: true,
      message: lockedDecision.message,
      reasonCode: TimeLockReasonCode.IN_CLASS,
      activeCourse: 'CS121',
      room: 'Science Lab 2',
      lockedUntil: lockedDecision.lockedUntil,
    });
    expect(request.timeLockDecision).toEqual(lockedDecision);
  });

  it('rejects unauthenticated requests when no user identity is available', async () => {
    await expect(
      guard.canActivate(createContext({})),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(timeLockService.evaluateUserAccess).not.toHaveBeenCalled();
  });

  it('falls back to a generic feature name when no metadata is declared', async () => {
    timeLockService.evaluateUserAccess.mockResolvedValue(allowedDecision);

    await guard.canActivate(
      createContext({ currentUser: { id: 'u-1' } }),
    );

    expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith('u-1', {
      feature: 'RESTRICTED_FEATURE',
      timestamp: expect.any(Date),
    });
  });

  it('reads the feature name from @TimeLockFeature metadata', () => {
    const handler = () => undefined;
    Reflect.defineMetadata(TIME_LOCK_FEATURE_KEY, 'CUSTOM_FEATURE', handler);
    timeLockService.evaluateUserAccess.mockResolvedValue(allowedDecision);

    return guard
      .canActivate(createContext({ currentUser: { id: 'u-1' } }, handler))
      .then(() => {
        expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith('u-1', {
          feature: 'CUSTOM_FEATURE',
          timestamp: expect.any(Date),
        });
      });
  });
});

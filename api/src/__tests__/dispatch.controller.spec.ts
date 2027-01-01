import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import * as request from 'supertest';
import { DispatchController } from '../modules/dispatch/dispatch.controller';
import { DispatchService } from '../modules/dispatch/dispatch.service';
import { AcademicTimeLockGuard } from '../modules/guardrails/academic-time-lock.guard';
import { TimeLockService } from '../modules/guardrails/time-lock.service';
import { TimeLockReasonCode } from '../modules/guardrails/time-lock.types';
import { JwtAuthGuard } from '../modules/shared/security/jwt-auth.guard';
import { ActiveUserGuard } from '../modules/users/active-user.guard';
import { User, UserRole } from '../modules/users/entities/user.entity';
import { UserService } from '../modules/users/user.service';

describe('DispatchController academic time-lock enforcement', () => {
  let app: any;
  let dispatchService: { claimErrand: jest.Mock };
  let timeLockService: { evaluateUserAccess: jest.Mock };
  let userService: { findById: jest.Mock };
  let jwtService: { verifyAsync: jest.Mock };

  const courierUser = {
    id: 'u-1',
    msuIdNumber: '2023-01429',
    username: 'amina.radiamoda',
    fullName: 'Amina Radiamoda',
    email: 'amina@msumain.edu.ph',
    role: UserRole.STUDENT,
    isCourierVerified: true,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  } as User;

  beforeEach(async () => {
    dispatchService = {
      claimErrand: jest.fn().mockResolvedValue({
        id: 'errand-1',
        status: 'ACCEPTED',
        runnerStudentId: '2023-01429',
      }),
    };
    timeLockService = { evaluateUserAccess: jest.fn() };
    userService = { findById: jest.fn() };
    jwtService = { verifyAsync: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DispatchController],
      providers: [
        { provide: DispatchService, useValue: dispatchService },
        { provide: TimeLockService, useValue: timeLockService },
        { provide: UserService, useValue: userService },
        { provide: JwtService, useValue: jwtService },
        JwtAuthGuard,
        ActiveUserGuard,
        AcademicTimeLockGuard,
        Reflector,
      ],
    }).compile();

    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    jest.clearAllMocks();
  });

  const claimPayload = {
    runnerStudentId: '2023-01429',
    collectedCodAmount: 134,
  };

  it('rejects errand claims without authentication', async () => {
    await request(app.getHttpServer())
      .patch('/errands/errand-1/claim')
      .send(claimPayload)
      .expect(401);
    expect(dispatchService.claimErrand).not.toHaveBeenCalled();
  });

  it('returns 423 with a clear message when the courier is in class', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u-1',
      username: courierUser.username,
      role: UserRole.STUDENT,
    });
    userService.findById.mockResolvedValue(courierUser);
    timeLockService.evaluateUserAccess.mockResolvedValue({
      allowed: false,
      isLocked: true,
      reason: 'Courier is currently in registered class/exam hours',
      message:
        'You cannot accept errands right now: you are in class (CS121 - Data Structures, 08:30-10:00, Science Lab 2). Access is locked during class hours and unlocks at 10:00.',
      reasonCode: TimeLockReasonCode.IN_CLASS,
      msuIdNumber: '2023-01429',
      role: UserRole.STUDENT,
      timestamp: new Date(2026, 8, 28, 9, 0, 0).toISOString(),
      activeCourse: 'CS121',
      courseTitle: 'Data Structures',
      startTime: '08:30',
      endTime: '10:00',
      room: 'Science Lab 2',
      lockedUntil: new Date(2026, 8, 28, 10, 0, 0).toISOString(),
    });

    const response = await request(app.getHttpServer())
      .patch('/errands/errand-1/claim')
      .set('Authorization', 'Bearer signed-token')
      .send(claimPayload)
      .expect(423);

    expect(response.body).toMatchObject({
      code: 'ACADEMIC_TIME_LOCK',
      isLocked: true,
      reasonCode: TimeLockReasonCode.IN_CLASS,
      activeCourse: 'CS121',
      room: 'Science Lab 2',
    });
    expect(response.body.message).toMatch(/in class/i);
    expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith('u-1', {
      feature: 'ERRAND_CLAIM',
      timestamp: expect.any(Date),
    });
    expect(dispatchService.claimErrand).not.toHaveBeenCalled();
  });

  it('allows the claim when the courier is outside class hours', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u-1',
      username: courierUser.username,
      role: UserRole.STUDENT,
    });
    userService.findById.mockResolvedValue(courierUser);
    timeLockService.evaluateUserAccess.mockResolvedValue({
      allowed: true,
      isLocked: false,
      reason: 'Outside registered class hours. Courier is eligible for errands.',
      message: 'You are outside class hours. Restricted errand actions are available.',
      reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
      msuIdNumber: '2023-01429',
      role: UserRole.STUDENT,
      timestamp: new Date(2026, 8, 28, 11, 0, 0).toISOString(),
    });

    const response = await request(app.getHttpServer())
      .patch('/errands/errand-1/claim')
      .set('Authorization', 'Bearer signed-token')
      .send(claimPayload)
      .expect(200);

    expect(response.body.id).toBe('errand-1');
    expect(dispatchService.claimErrand).toHaveBeenCalledWith(
      'errand-1',
      claimPayload,
    );
  });

  it('rejects a claim for a different courier identity', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'u-1',
      username: courierUser.username,
      role: UserRole.STUDENT,
    });
    userService.findById.mockResolvedValue(courierUser);
    timeLockService.evaluateUserAccess.mockResolvedValue({
      allowed: true,
      isLocked: false,
      reason: 'Outside registered class hours. Courier is eligible for errands.',
      message: 'You are outside class hours. Restricted errand actions are available.',
      reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
      msuIdNumber: '2023-01429',
      role: UserRole.STUDENT,
      timestamp: new Date(2026, 8, 28, 11, 0, 0).toISOString(),
    });

    await request(app.getHttpServer())
      .patch('/errands/errand-1/claim')
      .set('Authorization', 'Bearer signed-token')
      .send({ ...claimPayload, runnerStudentId: '2023-08888' })
      .expect(403);

    expect(dispatchService.claimErrand).not.toHaveBeenCalled();
  });
});

import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { GuardrailsController } from '../modules/guardrails/guardrails.controller';
import { OtpService } from '../modules/guardrails/otp.service';
import { ScheduleGuardService } from '../modules/guardrails/schedule-guard.service';
import { TimeLockService } from '../modules/guardrails/time-lock.service';
import { TimeLockAuditAction } from '../modules/guardrails/entities/time-lock-audit-log.entity';
import { JwtAuthGuard } from '../modules/shared/security/jwt-auth.guard';
import { ActiveUserGuard } from '../modules/users/active-user.guard';
import { RolesGuard } from '../modules/users/roles.guard';
import { ROLES_KEY } from '../modules/users/roles.decorator';
import { UserRole } from '../modules/users/entities/user.entity';
import { UserService } from '../modules/users/user.service';

describe('GuardrailsController time-lock endpoints', () => {
  let controller: GuardrailsController;
  let scheduleGuardService: { checkCourierScheduleLock: jest.Mock };
  let otpService: Record<string, jest.Mock>;
  let timeLockService: Record<string, jest.Mock>;

  const request = {
    user: { sub: 'admin-1', username: 'admin', role: UserRole.ADMIN },
    currentUser: { id: 'admin-1' },
  } as never;

  beforeEach(async () => {
    scheduleGuardService = {
      checkCourierScheduleLock: jest
        .fn()
        .mockResolvedValue({ isLocked: false }),
    };
    otpService = {
      generateOtp: jest.fn().mockResolvedValue('1234'),
      verifyOtp: jest.fn().mockResolvedValue({ success: true }),
    };
    timeLockService = {
      evaluateUserAccess: jest.fn().mockResolvedValue({ allowed: true }),
      createOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
      listOverrides: jest.fn().mockResolvedValue([]),
      revokeOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
      listAuditLogs: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GuardrailsController],
      providers: [
        { provide: ScheduleGuardService, useValue: scheduleGuardService },
        { provide: OtpService, useValue: otpService },
        { provide: TimeLockService, useValue: timeLockService },
        { provide: JwtService, useValue: { verifyAsync: jest.fn() } },
        { provide: UserService, useValue: { findById: jest.fn() } },
        JwtAuthGuard,
        ActiveUserGuard,
        RolesGuard,
        Reflector,
      ],
    }).compile();

    controller = module.get<GuardrailsController>(GuardrailsController);
  });

  it('evaluates time-lock status for the authenticated user', async () => {
    const timestamp = '2026-09-28T09:00:00.000Z';
    await controller.getTimeLockStatus(request, { timestamp });

    expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith(
      'admin-1',
      {
        feature: 'TIME_LOCK_STATUS',
        timestamp: new Date(timestamp),
      },
    );
  });

  it('grants overrides with the authenticated administrator/staff identity', async () => {
    const dto = {
      msuIdNumber: '2023-01429',
      reason: 'Approved activity',
      expiresAt: '2026-09-28T12:00:00.000Z',
    };

    await controller.createTimeLockOverride(dto, request);

    expect(timeLockService.createOverride).toHaveBeenCalledWith('admin-1', dto);
  });

  it('lists and revokes overrides and exposes audit logs', async () => {
    const id = 'f1e2d3c4-0000-4000-8000-000000000001';

    await controller.listTimeLockOverrides({ msuIdNumber: '2023-01429' });
    await controller.revokeTimeLockOverride(id, request);
    await controller.listTimeLockAudit({
      action: TimeLockAuditAction.ACCESS_BLOCKED,
      limit: 20,
    });

    expect(timeLockService.listOverrides).toHaveBeenCalledWith({
      msuIdNumber: '2023-01429',
    });
    expect(timeLockService.revokeOverride).toHaveBeenCalledWith('admin-1', id);
    expect(timeLockService.listAuditLogs).toHaveBeenCalledWith({
      action: TimeLockAuditAction.ACCESS_BLOCKED,
      limit: 20,
    });
  });

  it('restricts override and audit management to administrators and authorized staff', () => {
    const protectedMethods = [
      GuardrailsController.prototype.createTimeLockOverride,
      GuardrailsController.prototype.listTimeLockOverrides,
      GuardrailsController.prototype.revokeTimeLockOverride,
      GuardrailsController.prototype.listTimeLockAudit,
    ];

    for (const method of protectedMethods) {
      expect(Reflect.getMetadata(ROLES_KEY, method)).toEqual([
        UserRole.ADMIN,
        UserRole.EMPLOYEE,
      ]);
    }
  });
});

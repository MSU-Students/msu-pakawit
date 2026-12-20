import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { GuardrailsController } from '../modules/guardrails/guardrails.controller';
import { AcademicScheduleImportService } from '../modules/guardrails/academic-schedule-import.service';
import { AcademicScheduleQueryService } from '../modules/guardrails/academic-schedule-query.service';
import { OtpService } from '../modules/guardrails/otp.service';
import { ScheduleGuardService } from '../modules/guardrails/schedule-guard.service';
import { TimeLockService } from '../modules/guardrails/time-lock.service';
import { ScheduleReviewStatus } from '../modules/guardrails/entities/schedule-review-flag.entity';
import { JwtAuthGuard } from '../modules/shared/security/jwt-auth.guard';
import { RolesGuard } from '../modules/users/roles.guard';
import { UserService } from '../modules/users/user.service';

describe('GuardrailsController', () => {
  let controller: GuardrailsController;
  let scheduleGuardService: { checkCourierScheduleLock: jest.Mock };
  let scheduleImportService: Record<string, jest.Mock>;
  let scheduleQueryService: Record<string, jest.Mock>;
  let otpService: Record<string, jest.Mock>;
  let timeLockService: Record<string, jest.Mock>;

  const request = { user: { sub: 'admin-1' } } as never;

  beforeEach(async () => {
    scheduleGuardService = {
      checkCourierScheduleLock: jest.fn().mockResolvedValue({ isLocked: false }),
    };
    scheduleImportService = {
      importSchedule: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      listImports: jest.fn().mockResolvedValue([]),
      getImport: jest.fn().mockResolvedValue({}),
      listReviewFlags: jest.fn().mockResolvedValue([]),
      resolveReviewFlag: jest.fn().mockResolvedValue({ status: 'RESOLVED' }),
    };
    scheduleQueryService = {
      getAcademicEvents: jest.fn().mockResolvedValue([]),
      getStudentSchedule: jest.fn().mockResolvedValue({ schedules: [], events: [] }),
    };
    otpService = {
      generateOtp: jest.fn().mockResolvedValue('1234'),
      verifyOtp: jest.fn().mockResolvedValue({ success: true }),
    };
    timeLockService = {
      evaluateUserAccess: jest
        .fn()
        .mockResolvedValue({ allowed: true, isLocked: false }),
      createOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
      listOverrides: jest.fn().mockResolvedValue([]),
      revokeOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
      listAuditLogs: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GuardrailsController],
      providers: [
        { provide: ScheduleGuardService, useValue: scheduleGuardService },
        { provide: AcademicScheduleImportService, useValue: scheduleImportService },
        { provide: AcademicScheduleQueryService, useValue: scheduleQueryService },
        { provide: OtpService, useValue: otpService },
        { provide: TimeLockService, useValue: timeLockService },
        { provide: JwtService, useValue: { verifyAsync: jest.fn() } },
        { provide: UserService, useValue: { findById: jest.fn() } },
        JwtAuthGuard,
        RolesGuard,
        Reflector,
      ],
    }).compile();

    controller = module.get<GuardrailsController>(GuardrailsController);
  });

  it('passes the authenticated administrator to schedule imports', async () => {
    const dto = {
      term: '2026-2027-1',
      format: 'CSV' as const,
      content: 'msuIdNumber,courseCode',
    };

    await controller.importSchedules(dto, request);

    expect(scheduleImportService.importSchedule).toHaveBeenCalledWith(dto, 'admin-1');
  });

  it('returns the parsed schedule read model for a student', async () => {
    await controller.getStudentSchedule('2023-01429', {
      term: '2026-2027-1',
      at: '2026-09-28',
    });

    expect(scheduleQueryService.getStudentSchedule).toHaveBeenCalledWith('2023-01429', {
      term: '2026-2027-1',
      at: expect.any(Date),
    });
  });

  it('returns active academic events', async () => {
    await controller.getAcademicEvents({
      term: '2026-2027-1',
      from: '2026-09-01',
      to: '2026-12-31',
    });

    expect(scheduleQueryService.getAcademicEvents).toHaveBeenCalledWith({
      term: '2026-2027-1',
      from: '2026-09-01',
      to: '2026-12-31',
    });
  });

  it('resolves review flags with the authenticated administrator', async () => {
    await controller.resolveReviewFlag(
      'f1e2d3c4-0000-4000-8000-000000000001',
      { status: ScheduleReviewStatus.RESOLVED, note: 'checked' },
      request,
    );

    expect(scheduleImportService.resolveReviewFlag).toHaveBeenCalledWith(
      'f1e2d3c4-0000-4000-8000-000000000001',
      { status: ScheduleReviewStatus.RESOLVED, note: 'checked' },
      'admin-1',
    );
  });

  it('evaluates time-lock status for the authenticated user', async () => {
    await controller.getTimeLockStatus(request, {
      timestamp: '2026-09-28T09:00:00.000Z',
    });

    expect(timeLockService.evaluateUserAccess).toHaveBeenCalledWith('admin-1', {
      feature: 'TIME_LOCK_STATUS',
      timestamp: new Date('2026-09-28T09:00:00.000Z'),
    });
  });
});

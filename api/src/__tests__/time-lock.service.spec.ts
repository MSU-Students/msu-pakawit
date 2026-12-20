import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { User, UserRole } from '../modules/users/entities/user.entity';
import { UserService } from '../modules/users/user.service';
import {
  TimeLockAuditAction,
  TimeLockAuditLog,
} from '../modules/guardrails/entities/time-lock-audit-log.entity';
import { TimeLockOverride } from '../modules/guardrails/entities/time-lock-override.entity';
import { ScheduleGuardService } from '../modules/guardrails/schedule-guard.service';
import { TimeLockService } from '../modules/guardrails/time-lock.service';
import {
  TimeLockReasonCode,
} from '../modules/guardrails/time-lock.types';

const MONDAY_9AM = new Date(2026, 8, 28, 9, 0, 0);
const MONDAY_11AM = new Date(2026, 8, 28, 11, 0, 0);

describe('TimeLockService (Academic Time-Lock Enforcement)', () => {
  let service: TimeLockService;
  let overrideRepo: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
  };
  let auditRepo: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
  };
  let userService: {
    findById: jest.Mock;
    findByMsuId: jest.Mock;
  };
  let scheduleGuardService: {
    checkCourierScheduleLock: jest.Mock;
  };

  const lockedScheduleResult = {
    isLocked: true,
    reason: 'Courier is currently in registered class/exam hours',
    message:
      'You cannot accept errands right now: you are in class (CS121 - Data Structures, 08:30-10:00, Science Lab 2). Access is locked during class hours and unlocks at 10:00.',
    reasonCode: TimeLockReasonCode.IN_CLASS,
    msuIdNumber: '2023-01429',
    role: UserRole.STUDENT,
    activeCourse: 'CS121',
    courseTitle: 'Data Structures',
    startTime: '08:30',
    endTime: '10:00',
    room: 'Science Lab 2',
    lockedUntil: new Date(2026, 8, 28, 10, 0, 0).toISOString(),
    term: '2026-2027-1',
    calendarId: 'cal-1',
    calendarVersion: 2,
  };

  const allowedScheduleResult = {
    isLocked: false,
    reason: 'Outside registered class hours. Courier is eligible for errands.',
    message:
      'You are outside class hours. Restricted errand actions are available.',
    reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
    msuIdNumber: '2023-01429',
    role: UserRole.STUDENT,
    term: '2026-2027-1',
    calendarId: 'cal-1',
    calendarVersion: 2,
  };

  const buildUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'u-1',
      msuIdNumber: '2023-01429',
      username: 'amina.radiamoda',
      fullName: 'Amina Radiamoda',
      email: 'amina@msumain.edu.ph',
      phone: null,
      alternativeEmail: null,
      role: UserRole.STUDENT,
      isCourierVerified: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    }) as User;

  beforeEach(async () => {
    overrideRepo = {
      create: jest.fn((data) => ({
        id: 'override-1',
        createdAt: new Date(),
        ...data,
      })),
      save: jest.fn(async (entity) => entity),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
    };
    auditRepo = {
      create: jest.fn((data) => ({ id: 'audit-1', ...data })),
      save: jest.fn(async (entity) => entity),
      find: jest.fn().mockResolvedValue([]),
    };
    userService = {
      findById: jest.fn(),
      findByMsuId: jest.fn(),
    };
    scheduleGuardService = {
      checkCourierScheduleLock: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TimeLockService,
        {
          provide: getRepositoryToken(TimeLockOverride),
          useValue: overrideRepo,
        },
        {
          provide: getRepositoryToken(TimeLockAuditLog),
          useValue: auditRepo,
        },
        { provide: UserService, useValue: userService },
        { provide: ScheduleGuardService, useValue: scheduleGuardService },
      ],
    }).compile();

    service = module.get<TimeLockService>(TimeLockService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('evaluateUserAccess', () => {
    it('blocks an eligible student during a registered class and logs the decision', async () => {
      userService.findById.mockResolvedValue(buildUser());
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue(
        lockedScheduleResult,
      );

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_9AM,
      });

      expect(result.allowed).toBe(false);
      expect(result.isLocked).toBe(true);
      expect(result.reasonCode).toBe(TimeLockReasonCode.IN_CLASS);
      expect(result.activeCourse).toBe('CS121');
      expect(result.room).toBe('Science Lab 2');
      expect(result.lockedUntil).toBeDefined();
      expect(result.term).toBe('2026-2027-1');
      expect(result.calendarVersion).toBe(2);
      expect(result.message).toMatch(/in class/i);
      expect(result.message).toMatch(/CS121/);
      expect(result.timestamp).toBe(MONDAY_9AM.toISOString());
      expect(scheduleGuardService.checkCourierScheduleLock).toHaveBeenCalledWith(
        '2023-01429',
        MONDAY_9AM,
      );
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u-1',
          msuIdNumber: '2023-01429',
          role: UserRole.STUDENT,
          action: TimeLockAuditAction.ACCESS_BLOCKED,
          feature: 'ERRAND_CLAIM',
          isLocked: true,
          reasonCode: TimeLockReasonCode.IN_CLASS,
          actorUserId: null,
          evaluatedAt: MONDAY_9AM,
          details: expect.objectContaining({
            courseCode: 'CS121',
            term: '2026-2027-1',
            calendarId: 'cal-1',
            calendarVersion: 2,
          }),
        }),
      );
      expect(auditRepo.save).toHaveBeenCalledTimes(1);
    });

    it('allows an eligible student outside class hours and logs the allow decision', async () => {
      userService.findById.mockResolvedValue(buildUser());
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue(
        allowedScheduleResult,
      );

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_11AM,
      });

      expect(result.allowed).toBe(true);
      expect(result.isLocked).toBe(false);
      expect(result.reasonCode).toBe(TimeLockReasonCode.OUTSIDE_CLASS_HOURS);
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TimeLockAuditAction.ACCESS_ALLOWED,
          feature: 'ERRAND_CLAIM',
          isLocked: false,
        }),
      );
      expect(auditRepo.save).toHaveBeenCalledTimes(1);
    });

    it('applies time-lock rules to verified couriers too', async () => {
      userService.findById.mockResolvedValue(
        buildUser({ role: UserRole.COURIER }),
      );
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue({
        ...lockedScheduleResult,
        role: UserRole.COURIER,
      });

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_9AM,
      });

      expect(result.allowed).toBe(false);
      expect(result.role).toBe(UserRole.COURIER);
      expect(result.reasonCode).toBe(TimeLockReasonCode.IN_CLASS);
    });

    it.each([UserRole.ADMIN, UserRole.EMPLOYEE])(
      'does not apply time-lock rules to %s users',
      async (role) => {
        userService.findById.mockResolvedValue(buildUser({ role }));

        const result = await service.evaluateUserAccess('u-1', {
          feature: 'ERRAND_CLAIM',
          timestamp: MONDAY_9AM,
        });

        expect(result.allowed).toBe(true);
        expect(result.isLocked).toBe(false);
        expect(result.reasonCode).toBe(TimeLockReasonCode.ROLE_NOT_ELIGIBLE);
        expect(result.message).toMatch(/apply only to student couriers/i);
        expect(scheduleGuardService.checkCourierScheduleLock).not.toHaveBeenCalled();
        expect(overrideRepo.find).not.toHaveBeenCalled();
        expect(auditRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            action: TimeLockAuditAction.ACCESS_ALLOWED,
            reasonCode: TimeLockReasonCode.ROLE_NOT_ELIGIBLE,
            isLocked: false,
          }),
        );
      },
    );

    it('preserves exam-period calendar events from the parsed schedule', async () => {
      userService.findById.mockResolvedValue(buildUser());
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue({
        ...lockedScheduleResult,
        reasonCode: TimeLockReasonCode.EXAM_PERIOD,
        message:
          'You cannot accept errands right now: the academic calendar marks an examination period (Final Examinations, 2026-09-28 to 2026-10-02). Access is locked during this period.',
        academicEvent: {
          id: 'event-1',
          title: 'Final Examinations',
          eventType: 'EXAM_PERIOD',
          startsOn: '2026-09-28',
          endsOn: '2026-10-02',
          affectsTimeLock: true,
        },
      });

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_9AM,
      });

      expect(result.allowed).toBe(false);
      expect(result.reasonCode).toBe(TimeLockReasonCode.EXAM_PERIOD);
      expect(result.academicEvent?.title).toBe('Final Examinations');
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            academicEvent: expect.objectContaining({
              title: 'Final Examinations',
            }),
          }),
        }),
      );
    });

    it('allows an eligible student when a time-lock override is active', async () => {
      userService.findById.mockResolvedValue(buildUser());
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue(
        lockedScheduleResult,
      );
      overrideRepo.find.mockResolvedValue([
        {
          id: 'override-1',
          userId: 'u-1',
          msuIdNumber: '2023-01429',
          reason: 'Approved college activity',
          grantedById: 'admin-1',
          isActive: true,
          startsAt: new Date(2026, 8, 28, 8, 0, 0),
          expiresAt: new Date(2026, 8, 28, 12, 0, 0),
          revokedById: null,
          revokedAt: null,
          createdAt: new Date(2026, 8, 28, 8, 0, 0),
        },
      ]);

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_9AM,
      });

      expect(result.allowed).toBe(true);
      expect(result.isLocked).toBe(false);
      expect(result.reasonCode).toBe(TimeLockReasonCode.ADMIN_OVERRIDE);
      expect(result.overrideApplied).toBe(true);
      expect(result.overrideId).toBe('override-1');
      expect(result.activeCourse).toBe('CS121');
      expect(result.message).toMatch(/override is active/i);
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TimeLockAuditAction.ACCESS_ALLOWED,
          overrideId: 'override-1',
          reasonCode: TimeLockReasonCode.ADMIN_OVERRIDE,
        }),
      );
    });

    it('ignores an expired override and still blocks the user', async () => {
      userService.findById.mockResolvedValue(buildUser());
      scheduleGuardService.checkCourierScheduleLock.mockResolvedValue(
        lockedScheduleResult,
      );
      overrideRepo.find.mockResolvedValue([
        {
          id: 'override-old',
          userId: 'u-1',
          msuIdNumber: '2023-01429',
          reason: 'Expired approval',
          grantedById: 'admin-1',
          isActive: true,
          startsAt: new Date(2026, 8, 27, 8, 0, 0),
          expiresAt: new Date(2026, 8, 27, 12, 0, 0),
          revokedById: null,
          revokedAt: null,
          createdAt: new Date(2026, 8, 27, 8, 0, 0),
        },
      ]);

      const result = await service.evaluateUserAccess('u-1', {
        feature: 'ERRAND_CLAIM',
        timestamp: MONDAY_9AM,
      });

      expect(result.allowed).toBe(false);
      expect(result.isLocked).toBe(true);
      expect(result.overrideApplied).toBeUndefined();
    });

    it('throws when the user no longer exists', async () => {
      userService.findById.mockResolvedValue(null);

      await expect(
        service.evaluateUserAccess('missing', {
          feature: 'ERRAND_CLAIM',
          timestamp: MONDAY_9AM,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('createOverride', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date(2026, 8, 28, 8, 0, 0));
    });

    it('grants a time-bound override and logs the override grant', async () => {
      userService.findByMsuId.mockResolvedValue(buildUser());

      const result = await service.createOverride('admin-1', {
        msuIdNumber: '2023-01429',
        reason: 'Approved off-campus activity',
        startsAt: new Date(2026, 8, 28, 8, 0, 0).toISOString(),
        expiresAt: new Date(2026, 8, 28, 12, 0, 0).toISOString(),
      });

      expect(result.userId).toBe('u-1');
      expect(result.grantedById).toBe('admin-1');
      expect(result.isActive).toBe(true);
      expect(overrideRepo.save).toHaveBeenCalled();
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u-1',
          action: TimeLockAuditAction.OVERRIDE_GRANTED,
          feature: 'TIME_LOCK_OVERRIDE',
          overrideId: 'override-1',
          actorUserId: 'admin-1',
          role: UserRole.STUDENT,
        }),
      );
      expect(auditRepo.save).toHaveBeenCalledTimes(1);
    });

    it('rejects an override whose expiry is not after its start', async () => {
      await expect(
        service.createOverride('admin-1', {
          msuIdNumber: '2023-01429',
          reason: 'Invalid window',
          startsAt: new Date(2026, 8, 28, 12, 0, 0).toISOString(),
          expiresAt: new Date(2026, 8, 28, 10, 0, 0).toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(overrideRepo.save).not.toHaveBeenCalled();
    });

    it('rejects an override that is already expired', async () => {
      await expect(
        service.createOverride('admin-1', {
          msuIdNumber: '2023-01429',
          reason: 'Already expired',
          expiresAt: new Date(2026, 8, 28, 7, 0, 0).toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an override for an unknown MSU ID', async () => {
      userService.findByMsuId.mockResolvedValue(null);

      await expect(
        service.createOverride('admin-1', {
          msuIdNumber: '9999-00000',
          reason: 'Unknown user',
          expiresAt: new Date(2026, 8, 28, 12, 0, 0).toISOString(),
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects an override for a role that is not subject to time-lock rules', async () => {
      userService.findByMsuId.mockResolvedValue(
        buildUser({ role: UserRole.EMPLOYEE }),
      );

      await expect(
        service.createOverride('admin-1', {
          msuIdNumber: '2023-01429',
          reason: 'Not eligible',
          expiresAt: new Date(2026, 8, 28, 12, 0, 0).toISOString(),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('revokeOverride', () => {
    it('revokes an active override and logs the revocation', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date(2026, 8, 28, 9, 0, 0));

      const override = {
        id: 'override-1',
        userId: 'u-1',
        msuIdNumber: '2023-01429',
        reason: 'Approved activity',
        grantedById: 'admin-1',
        isActive: true,
        startsAt: new Date(2026, 8, 28, 8, 0, 0),
        expiresAt: new Date(2026, 8, 28, 12, 0, 0),
        revokedById: null,
        revokedAt: null,
        createdAt: new Date(2026, 8, 28, 8, 0, 0),
      };
      overrideRepo.findOne.mockResolvedValue(override);
      userService.findById.mockResolvedValue(buildUser());

      const result = await service.revokeOverride('staff-2', 'override-1');

      expect(result.isActive).toBe(false);
      expect(result.revokedById).toBe('staff-2');
      expect(result.revokedAt).toBeDefined();
      expect(auditRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: TimeLockAuditAction.OVERRIDE_REVOKED,
          overrideId: 'override-1',
          actorUserId: 'staff-2',
        }),
      );
      expect(auditRepo.save).toHaveBeenCalledTimes(1);
    });

    it('throws when the override does not exist', async () => {
      overrideRepo.findOne.mockResolvedValue(null);

      await expect(
        service.revokeOverride('admin-1', 'missing'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listing and audit filters', () => {
    it('filters overrides by user and active state', async () => {
      await service.listOverrides({
        msuIdNumber: '2023-01429',
        isActive: true,
      });

      expect(overrideRepo.find).toHaveBeenCalledWith({
        where: { msuIdNumber: '2023-01429', isActive: true },
        order: { createdAt: 'DESC' },
      });
    });

    it('filters audit logs by action, feature, date range, and limit', async () => {
      const from = '2026-09-28T00:00:00.000Z';
      const to = '2026-09-28T23:59:59.000Z';

      await service.listAuditLogs({
        action: TimeLockAuditAction.ACCESS_BLOCKED,
        feature: 'ERRAND_CLAIM',
        from,
        to,
        limit: 25,
      });

      expect(auditRepo.find).toHaveBeenCalledWith({
        where: {
          action: TimeLockAuditAction.ACCESS_BLOCKED,
          feature: 'ERRAND_CLAIM',
          createdAt: expect.anything(),
        },
        order: { createdAt: 'DESC' },
        take: 25,
      });
      const callArg = auditRepo.find.mock.calls[0][0];
      expect(callArg.where.createdAt._type).toBe('between');
    });
  });
});

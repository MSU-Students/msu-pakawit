import { Test, TestingModule } from '@nestjs/testing';
import { ScheduleGuardService } from '../modules/guardrails/schedule-guard.service';
import { AcademicScheduleQueryService } from '../modules/guardrails/academic-schedule-query.service';
import { AcademicEventType } from '../modules/guardrails/entities/academic-event.entity';
import { TimeLockReasonCode } from '../modules/guardrails/time-lock.types';
import { User, UserRole } from '../modules/users/entities/user.entity';
import { UserService } from '../modules/users/user.service';

describe('ScheduleGuardService (Academic Time-Lock System)', () => {
  let service: ScheduleGuardService;
  let mockUserService: { findByMsuIdWithSchedules: jest.Mock };

  beforeEach(async () => {
    mockUserService = {
      findByMsuIdWithSchedules: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduleGuardService,
        { provide: UserService, useValue: mockUserService },
      ],
    }).compile();

    service = module.get<ScheduleGuardService>(ScheduleGuardService);
  });

  it('should lock courier shift when current time falls within class schedule', async () => {
    const mockUser: Partial<User> = {
      id: 'u-1',
      msuIdNumber: '2023-01429',
      fullName: 'Amina Radiamoda',
      email: 'amina@msumain.edu.ph',
      role: UserRole.STUDENT,
      academicSchedules: [
        {
          id: 's-1',
          userId: 'u-1',
          courseCode: 'CS121',
          courseTitle: 'Data Structures',
          dayOfWeek: 1, // Monday
          startTime: '08:30',
          endTime: '10:00',
          room: 'Science Lab 2',
          isLocked: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          user: null,
        },
      ],
    };

    mockUserService.findByMsuIdWithSchedules.mockResolvedValue(mockUser);

    // Monday at 09:00 AM (in class)
    const testMondayTime = new Date('2026-09-28T09:00:00');
    const result = await service.checkCourierScheduleLock('2023-01429', testMondayTime);

    expect(result.isLocked).toBe(true);
    expect(result.activeCourse).toBe('CS121');
  });

  it('should allow courier shift when courier has no class at the specified time', async () => {
    const mockUser: Partial<User> = {
      id: 'u-1',
      msuIdNumber: '2023-01429',
      academicSchedules: [
        {
          id: 's-1',
          userId: 'u-1',
          courseCode: 'CS121',
          courseTitle: 'Data Structures',
          dayOfWeek: 1,
          startTime: '08:30',
          endTime: '10:00',
          room: 'Science Lab 2',
          isLocked: true,
          createdAt: new Date(),
          updatedAt: new Date(),
          user: null,
        },
      ],
    };

    mockUserService.findByMsuIdWithSchedules.mockResolvedValue(mockUser);

    // Monday at 11:00 AM (after class)
    const testMondayAfternoon = new Date('2026-09-28T11:00:00');
    const result = await service.checkCourierScheduleLock('2023-01429', testMondayAfternoon);

    expect(result.isLocked).toBe(false);
  });

  describe('with parsed academic calendar data', () => {
    const buildService = async (
      events: Array<Record<string, unknown>>,
      role: UserRole = UserRole.STUDENT,
    ) => {
      const queryService = {
        getStudentSchedule: jest.fn().mockResolvedValue({
          msuIdNumber: '2023-01429',
          userId: 'u-1',
          role,
          term: '2026-2027-1',
          calendarId: 'cal-1',
          calendarVersion: 2,
          source: 'CSV',
          updatedAt: new Date(),
          schedules: [
            {
              id: 's-1',
              courseCode: 'CS121',
              courseTitle: 'Data Structures',
              dayOfWeek: 1,
              startTime: '08:30',
              endTime: '10:00',
              room: 'Science Lab 2',
              isLocked: true,
              term: '2026-2027-1',
              calendarId: 'cal-1',
            },
          ],
          events,
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          ScheduleGuardService,
          { provide: UserService, useValue: { findByMsuIdWithSchedules: jest.fn() } },
          { provide: AcademicScheduleQueryService, useValue: queryService },
        ],
      }).compile();

      return module.get<ScheduleGuardService>(ScheduleGuardService);
    };

    it('uses the active parsed calendar for class conflicts', async () => {
      const parsedService = await buildService([]);

      const result = await parsedService.checkCourierScheduleLock(
        '2023-01429',
        new Date('2026-09-28T09:00:00'),
      );

      expect(result.isLocked).toBe(true);
      expect(result.activeCourse).toBe('CS121');
      expect(result.calendarVersion).toBe(2);
    });

    it('unlocks the courier during a parsed holiday or suspension', async () => {
      const parsedService = await buildService([
        {
          id: 'e-1',
          title: 'Founding Anniversary',
          eventType: AcademicEventType.HOLIDAY,
          startsOn: '2026-09-28',
          endsOn: '2026-09-28',
          affectsTimeLock: true,
        },
      ]);

      const result = await parsedService.checkCourierScheduleLock(
        '2023-01429',
        new Date('2026-09-28T09:00:00'),
      );

      expect(result.isLocked).toBe(false);
      expect(result.reason).toContain('Founding Anniversary');
    });

    it('locks the courier during a parsed examination period', async () => {
      const parsedService = await buildService([
        {
          id: 'e-2',
          title: 'Final Examinations',
          eventType: AcademicEventType.EXAM_PERIOD,
          startsOn: '2026-09-28',
          endsOn: '2026-10-02',
          affectsTimeLock: true,
        },
      ]);

      const result = await parsedService.checkCourierScheduleLock(
        '2023-01429',
        new Date('2026-09-28T15:00:00'),
      );

      expect(result.isLocked).toBe(true);
      expect(result.reason).toContain('examination period');
      expect(result.academicEvent?.title).toBe('Final Examinations');
    });

    it('does not apply parsed schedule or calendar rules to non-student roles', async () => {
      const parsedService = await buildService(
        [
          {
            id: 'e-2',
            title: 'Final Examinations',
            eventType: AcademicEventType.EXAM_PERIOD,
            startsOn: '2026-09-28',
            endsOn: '2026-10-02',
            affectsTimeLock: true,
          },
        ],
        UserRole.ADMIN,
      );

      const result = await parsedService.checkCourierScheduleLock(
        '2023-01429',
        new Date('2026-09-28T09:00:00'),
      );

      expect(result.isLocked).toBe(false);
      expect(result.reasonCode).toBe(TimeLockReasonCode.ROLE_NOT_ELIGIBLE);
      expect(result.role).toBe(UserRole.ADMIN);
      expect(result.message).toMatch(/apply only to student couriers/i);
    });
  });
});

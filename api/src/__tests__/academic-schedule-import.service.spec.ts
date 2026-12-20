import { ConflictException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AcademicScheduleImportService } from '../modules/guardrails/academic-schedule-import.service';
import {
  AcademicCalendar,
  AcademicCalendarStatus,
} from '../modules/guardrails/entities/academic-calendar.entity';
import { AcademicEvent } from '../modules/guardrails/entities/academic-event.entity';
import { AcademicSchedule } from '../modules/guardrails/entities/academic-schedule.entity';
import {
  ScheduleReviewFlag,
  ScheduleReviewSeverity,
  ScheduleReviewStatus,
} from '../modules/guardrails/entities/schedule-review-flag.entity';
import { UserService } from '../modules/users/user.service';

describe('AcademicScheduleImportService', () => {
  let service: AcademicScheduleImportService;
  let calendarRepo: Record<string, jest.Mock>;
  let scheduleRepo: Record<string, jest.Mock>;
  let eventRepo: Record<string, jest.Mock>;
  let flagRepo: Record<string, jest.Mock>;
  let userService: { findByMsuIdNumbers: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let manager: { query: jest.Mock; getRepository: jest.Mock };

  const validCsv = [
    'msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room,recordType',
    '2023-01429,CS121,Data Structures,Monday,08:30,10:00,Science Lab 2,CLASS',
  ].join('\n');

  beforeEach(async () => {
    calendarRepo = {
      create: jest.fn((data) => ({ id: 'cal-1', ...data })),
      save: jest.fn(async (entity) => entity),
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
    };
    scheduleRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (entity) => entity),
      delete: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({}),
    };
    eventRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (entity) => entity),
    };
    flagRepo = {
      create: jest.fn((data) => ({ id: 'flag-1', ...data })),
      save: jest.fn(async (entity) => entity),
      find: jest.fn().mockResolvedValue([]),
      findOneBy: jest.fn(),
    };
    userService = {
      findByMsuIdNumbers: jest.fn().mockResolvedValue([
        { id: 'u-1', msuIdNumber: '2023-01429' },
      ]),
    };

    manager = {
      query: jest.fn().mockResolvedValue(undefined),
      getRepository: jest.fn((entity) => {
        if (entity === AcademicCalendar) return calendarRepo;
        if (entity === AcademicSchedule) return scheduleRepo;
        if (entity === AcademicEvent) return eventRepo;
        if (entity === ScheduleReviewFlag) return flagRepo;
        throw new Error(`Unexpected repository: ${entity}`);
      }),
    };
    dataSource = {
      transaction: jest.fn(async (callback) => callback(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AcademicScheduleImportService,
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(AcademicCalendar), useValue: calendarRepo },
        { provide: getRepositoryToken(ScheduleReviewFlag), useValue: flagRepo },
        { provide: UserService, useValue: userService },
      ],
    }).compile();

    service = module.get<AcademicScheduleImportService>(AcademicScheduleImportService);
  });

  it('parses and activates a versioned schedule import for known students', async () => {
    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'CSV',
      content: validCsv,
    });

    expect(result.status).toBe(AcademicCalendarStatus.ACTIVE);
    expect(result.activated).toBe(true);
    expect(result.classCount).toBe(1);
    expect(result.issueCount).toBe(0);
    expect(result.version).toBe(1);

    expect(calendarRepo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 'cal-1',
        status: AcademicCalendarStatus.ACTIVE,
        classCount: 1,
        eventCount: 0,
      }),
    );
    expect(scheduleRepo.delete).toHaveBeenCalledWith({ term: '2026-2027-1' });
    expect(scheduleRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: 'u-1',
        calendarId: 'cal-1',
        term: '2026-2027-1',
        courseCode: 'CS121',
        dayOfWeek: 1,
        startTime: '08:30',
        endTime: '10:00',
      }),
    ]);
    expect(flagRepo.save).not.toHaveBeenCalled();
  });

  it('supersedes the previous active calendar for the same term', async () => {
    calendarRepo.findOne.mockResolvedValue({ id: 'old-cal', version: 3 });
    calendarRepo.find.mockResolvedValue([{ id: 'old-cal', status: AcademicCalendarStatus.ACTIVE }]);

    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'CSV',
      content: validCsv,
    });

    expect(result.version).toBe(4);
    expect(calendarRepo.update).toHaveBeenCalledWith(['old-cal'], {
      status: AcademicCalendarStatus.SUPERSEDED,
    });
  });

  it('keeps the previous active calendar and flags unknown students', async () => {
    userService.findByMsuIdNumbers.mockResolvedValue([]);

    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'CSV',
      content: validCsv,
    });

    expect(result.status).toBe(AcademicCalendarStatus.FAILED);
    expect(result.activated).toBe(false);
    expect(result.classCount).toBe(0);
    expect(result.issueSummary.UNKNOWN_STUDENT).toBe(1);

    expect(calendarRepo.update).not.toHaveBeenCalled();
    expect(scheduleRepo.delete).not.toHaveBeenCalled();
    expect(scheduleRepo.save).not.toHaveBeenCalled();
    expect(flagRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        calendarId: 'cal-1',
        code: 'UNKNOWN_STUDENT',
        severity: ScheduleReviewSeverity.ERROR,
        status: ScheduleReviewStatus.PENDING,
      }),
    ]);
  });

  it('persists academic events alongside class schedules', async () => {
    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'CSV',
      content: validCsv,
      events: [
        {
          title: 'Founding Anniversary',
          eventType: 'HOLIDAY' as never,
          startsOn: '2026-09-27',
          endsOn: '2026-09-27',
          affectsTimeLock: true,
        },
      ],
    });

    expect(result.status).toBe(AcademicCalendarStatus.ACTIVE);
    expect(result.eventCount).toBe(1);
    expect(eventRepo.save).toHaveBeenCalledWith([
      expect.objectContaining({
        calendarId: 'cal-1',
        title: 'Founding Anniversary',
        eventType: 'HOLIDAY',
      }),
    ]);
  });

  it('carries existing class blocks forward on an events-only import', async () => {
    scheduleRepo.count.mockResolvedValue(2);

    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'JSON',
      content: JSON.stringify({
        classes: [],
        events: [
          {
            title: 'Founding Anniversary',
            eventType: 'HOLIDAY',
            startsOn: '2026-09-27',
            endsOn: '2026-09-27',
            affectsTimeLock: true,
          },
        ],
      }),
    });

    expect(result.status).toBe(AcademicCalendarStatus.ACTIVE);
    expect(result.classCount).toBe(0);
    expect(result.eventCount).toBe(1);
    expect(scheduleRepo.delete).not.toHaveBeenCalled();
    expect(scheduleRepo.update).toHaveBeenCalledWith(
      { term: '2026-2027-1' },
      { calendarId: 'cal-1' },
    );
    expect(calendarRepo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ classCount: 2, eventCount: 1 }),
    );
  });

  it('supports dry-run parsing without touching the database', async () => {    const result = await service.importSchedule({
      term: '2026-2027-1',
      format: 'CSV',
      content: validCsv,
      dryRun: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.status).toBe('VALIDATED');
    expect(result.classCount).toBe(1);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('resolves a pending review flag once', async () => {
    const flag = {
      id: 'flag-1',
      status: ScheduleReviewStatus.PENDING,
      resolutionNote: null,
      resolvedBy: null,
      resolvedAt: null,
    };
    flagRepo.findOneBy.mockResolvedValue(flag);

    const result = await service.resolveReviewFlag(
      'flag-1',
      { status: ScheduleReviewStatus.RESOLVED, note: 'Verified with registrar' },
      'admin-1',
    );

    expect(result.status).toBe(ScheduleReviewStatus.RESOLVED);
    expect(result.resolvedBy).toBe('admin-1');
    expect(result.resolutionNote).toBe('Verified with registrar');
    expect(result.resolvedAt).toBeInstanceOf(Date);

    flagRepo.findOneBy.mockResolvedValue({ ...flag, status: ScheduleReviewStatus.RESOLVED });
    await expect(
      service.resolveReviewFlag(
        'flag-1',
        { status: ScheduleReviewStatus.IGNORED },
        'admin-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

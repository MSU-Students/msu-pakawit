import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { UserService } from '../users/user.service';
import {
  AcademicCalendar,
  AcademicCalendarSource,
  AcademicCalendarStatus,
} from './entities/academic-calendar.entity';
import { AcademicEvent } from './entities/academic-event.entity';
import { AcademicSchedule } from './entities/academic-schedule.entity';
import {
  ScheduleReviewFlag,
  ScheduleReviewSeverity,
  ScheduleReviewStatus,
} from './entities/schedule-review-flag.entity';
import { ImportAcademicScheduleDto } from './dto/import-academic-schedule.dto';
import { ResolveReviewFlagDto } from './dto/review-flags.dto';
import {
  parseAcademicSchedulePayload,
  ParsedClassSchedule,
  ScheduleParseIssue,
} from './academic-schedule.parser';

export interface ScheduleImportResult {
  dryRun: boolean;
  calendarId: string | null;
  term: string;
  version: number | null;
  status: AcademicCalendarStatus | 'VALIDATED';
  source: AcademicCalendarSource;
  checksum: string;
  classCount: number;
  eventCount: number;
  issueCount: number;
  activated: boolean;
  issueSummary: Record<string, number>;
  issues: ScheduleParseIssue[];
}

/**
 * Owns parsing, import, versioning, and review of the MSU registrar academic
 * calendar. A successful import becomes the ACTIVE calendar for its term and
 * supersedes the previous import so every downstream consumer reads the same
 * schedule revision.
 */
@Injectable()
export class AcademicScheduleImportService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AcademicCalendar)
    private readonly calendarRepo: Repository<AcademicCalendar>,
    @InjectRepository(ScheduleReviewFlag)
    private readonly reviewFlagRepo: Repository<ScheduleReviewFlag>,
    private readonly userService: UserService,
  ) {}

  async importSchedule(
    dto: ImportAcademicScheduleDto,
    importedBy?: string,
  ): Promise<ScheduleImportResult> {
    const parsed = parseAcademicSchedulePayload({
      format: dto.format,
      content: dto.content,
      events: dto.events as unknown as Record<string, unknown>[] | undefined,
    });

    const checksum = createHash('sha256').update(dto.content).digest('hex');
    const source =
      dto.format === 'JSON'
        ? AcademicCalendarSource.JSON
        : AcademicCalendarSource.CSV;

    if (dto.dryRun) {
      return this.buildResult({
        dryRun: true,
        calendarId: null,
        term: dto.term,
        version: null,
        status: 'VALIDATED',
        source,
        checksum,
        classCount: parsed.classes.length,
        eventCount: parsed.events.length,
        issues: parsed.issues,
        activated: false,
      });
    }

    return this.dataSource.transaction(async (manager) => {
      // Serialize concurrent imports for the same term so version numbers stay
      // monotonic and only one import can become ACTIVE.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `academic-calendar:${dto.term}`,
      ]);

      const calendarRepo = manager.getRepository(AcademicCalendar);
      const scheduleRepo = manager.getRepository(AcademicSchedule);
      const eventRepo = manager.getRepository(AcademicEvent);
      const flagRepo = manager.getRepository(ScheduleReviewFlag);

      const latest = await calendarRepo.findOne({
        where: { term: dto.term },
        order: { version: 'DESC' },
      });
      const version = (latest?.version ?? 0) + 1;

      const calendar = calendarRepo.create({
        term: dto.term,
        version,
        source,
        status: AcademicCalendarStatus.PENDING,
        checksum,
        importedBy: importedBy ?? null,
        classCount: 0,
        eventCount: 0,
        issueCount: 0,
      });
      await calendarRepo.save(calendar);

      const issues: ScheduleParseIssue[] = [...parsed.issues];

      const users = await this.userService.findByMsuIdNumbers(
        [...new Set(parsed.classes.map((entry) => entry.msuIdNumber))],
      );
      const userByMsuId = new Map(
        users.map((user) => [user.msuIdNumber, user]),
      );

      const acceptedClasses: ParsedClassSchedule[] = [];
      for (const entry of parsed.classes) {
        if (!userByMsuId.has(entry.msuIdNumber)) {
          issues.push({
            rowNumber: entry.rowNumber,
            severity: ScheduleReviewSeverity.ERROR,
            code: 'UNKNOWN_STUDENT',
            message: `No MSU user account matches ID ${entry.msuIdNumber}. Entry was not imported.`,
            rawEntry: entry as unknown as Record<string, unknown>,
          });
          continue;
        }
        acceptedClasses.push(entry);
      }

      const classCount = acceptedClasses.length;
      const eventCount = parsed.events.length;
      const hasUsableData = classCount > 0 || eventCount > 0;

      if (hasUsableData) {
        const previousActive = await calendarRepo.find({
          where: {
            term: dto.term,
            status: AcademicCalendarStatus.ACTIVE,
          },
        });

        if (previousActive.length > 0) {
          await calendarRepo.update(
            previousActive.map((previous) => previous.id),
            { status: AcademicCalendarStatus.SUPERSEDED },
          );
        }

        let effectiveClassCount = classCount;

        if (classCount > 0) {
          // Replace only this term's class blocks. Historical calendars remain
          // for audit, while the guard always reads the ACTIVE revision.
          await scheduleRepo.delete({ term: dto.term });

          const scheduleEntities = acceptedClasses.map((entry) =>
            scheduleRepo.create({
              userId: userByMsuId.get(entry.msuIdNumber).id,
              calendarId: calendar.id,
              term: dto.term,
              courseCode: entry.courseCode,
              courseTitle: entry.courseTitle,
              dayOfWeek: entry.dayOfWeek,
              startTime: entry.startTime,
              endTime: entry.endTime,
              room: entry.room,
              isLocked: true,
            }),
          );
          await scheduleRepo.save(scheduleEntities);
        } else {
          // An events-only import (for example a newly declared holiday) must
          // not wipe the term's existing class blocks. Carry them forward onto
          // the new ACTIVE revision.
          const existingSchedules = await scheduleRepo.count({
            where: { term: dto.term },
          });
          if (existingSchedules > 0) {
            await scheduleRepo.update(
              { term: dto.term },
              { calendarId: calendar.id },
            );
            effectiveClassCount = existingSchedules;
          }
        }

        if (eventCount > 0) {
          const eventEntities = parsed.events.map((event) =>
            eventRepo.create({
              calendarId: calendar.id,
              title: event.title,
              description: event.description,
              eventType: event.eventType,
              startsOn: event.startsOn,
              endsOn: event.endsOn,
              affectsTimeLock: event.affectsTimeLock,
            }),
          );
          await eventRepo.save(eventEntities);
        }

        calendar.classCount = effectiveClassCount;
        calendar.status = AcademicCalendarStatus.ACTIVE;
      } else {
        // Keep the previous ACTIVE calendar in service when the new file is
        // entirely malformed; the review flags explain what needs fixing.
        calendar.status = AcademicCalendarStatus.FAILED;
        calendar.classCount = classCount;
      }

      calendar.eventCount = eventCount;
      calendar.issueCount = issues.length;
      await calendarRepo.save(calendar);

      if (issues.length > 0) {
        const flags = issues.map((entry) =>
          flagRepo.create({
            calendarId: calendar.id,
            rowNumber: entry.rowNumber ?? null,
            code: entry.code,
            severity: entry.severity,
            message: entry.message,
            rawEntry: entry.rawEntry ?? null,
            status: ScheduleReviewStatus.PENDING,
          }),
        );
        await flagRepo.save(flags);
      }

      return this.buildResult({
        dryRun: false,
        calendarId: calendar.id,
        term: dto.term,
        version,
        status: calendar.status,
        source,
        checksum,
        classCount,
        eventCount,
        issues,
        activated: calendar.status === AcademicCalendarStatus.ACTIVE,
      });
    });
  }

  async listImports(term?: string): Promise<AcademicCalendar[]> {
    return this.calendarRepo.find({
      where: term ? { term } : {},
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async getImport(id: string): Promise<{
    calendar: AcademicCalendar;
    issues: ScheduleReviewFlag[];
  }> {
    const calendar = await this.calendarRepo.findOneBy({ id });
    if (!calendar) throw new NotFoundException('Academic calendar import not found');

    const issues = await this.reviewFlagRepo.find({
      where: { calendarId: id },
      order: { createdAt: 'ASC' },
    });

    return { calendar, issues };
  }

  async listReviewFlags(options: {
    status?: ScheduleReviewStatus;
    calendarId?: string;
  } = {}): Promise<ScheduleReviewFlag[]> {
    return this.reviewFlagRepo.find({
      where: {
        ...(options.status ? { status: options.status } : {}),
        ...(options.calendarId ? { calendarId: options.calendarId } : {}),
      },
      order: { createdAt: 'DESC' },
      take: 200,
    });
  }

  async resolveReviewFlag(
    id: string,
    dto: ResolveReviewFlagDto,
    resolvedBy?: string,
  ): Promise<ScheduleReviewFlag> {
    const flag = await this.reviewFlagRepo.findOneBy({ id });
    if (!flag) throw new NotFoundException('Schedule review flag not found');

    if (flag.status !== ScheduleReviewStatus.PENDING) {
      throw new ConflictException('Schedule review flag has already been reviewed');
    }

    flag.status = dto.status;
    flag.resolutionNote = dto.note ?? null;
    flag.resolvedBy = resolvedBy ?? null;
    flag.resolvedAt = new Date();

    return this.reviewFlagRepo.save(flag);
  }

  private buildResult(input: {
    dryRun: boolean;
    calendarId: string | null;
    term: string;
    version: number | null;
    status: AcademicCalendarStatus | 'VALIDATED';
    source: AcademicCalendarSource;
    checksum: string;
    classCount: number;
    eventCount: number;
    issues: ScheduleParseIssue[];
    activated: boolean;
  }): ScheduleImportResult {
    const issueSummary: Record<string, number> = {};
    for (const entry of input.issues) {
      issueSummary[entry.code] = (issueSummary[entry.code] ?? 0) + 1;
    }

    return {
      dryRun: input.dryRun,
      calendarId: input.calendarId,
      term: input.term,
      version: input.version,
      status: input.status,
      source: input.source,
      checksum: input.checksum,
      classCount: input.classCount,
      eventCount: input.eventCount,
      issueCount: input.issues.length,
      activated: input.activated,
      issueSummary,
      issues: input.issues,
    };
  }
}

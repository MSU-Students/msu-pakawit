import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { UserService } from '../users/user.service';
import { UserRole } from '../users/entities/user.entity';
import {
  AcademicCalendar,
  AcademicCalendarStatus,
} from './entities/academic-calendar.entity';
import { AcademicEvent } from './entities/academic-event.entity';
import { AcademicSchedule } from './entities/academic-schedule.entity';

export interface GetStudentScheduleOptions {
  term?: string;
  /** When provided, only academic events active on this date are returned. */
  at?: Date;
}

export interface StudentScheduleView {
  msuIdNumber: string;
  userId: string;
  role: UserRole;
  term: string | null;
  calendarId: string | null;
  calendarVersion: number | null;
  source: string | null;
  updatedAt: Date | null;
  schedules: Array<{
    id: string;
    courseCode: string;
    courseTitle: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room: string;
    isLocked: boolean;
    term: string | null;
    calendarId: string | null;
  }>;
  events: Array<{
    id: string;
    title: string;
    description?: string;
    eventType: string;
    startsOn: string;
    endsOn: string;
    affectsTimeLock: boolean;
  }>;
}

export interface GetAcademicEventsOptions {
  term?: string;
  from?: string;
  to?: string;
}

const toDateOnly = (value: Date): string =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
    value.getDate(),
  ).padStart(2, '0')}`;

const normalizeDateOnly = (value: string): string => value.trim().slice(0, 10).replace(/\//g, '-');

/**
 * Read model for parsed academic calendar data. Other modules can inject this
 * service (via GuardrailsModule) instead of querying guardrails tables
 * directly, which keeps the ACTIVE-calendar propagation rule in one place.
 */
@Injectable()
export class AcademicScheduleQueryService {
  constructor(
    @InjectRepository(AcademicCalendar)
    private readonly calendarRepo: Repository<AcademicCalendar>,
    @InjectRepository(AcademicSchedule)
    private readonly scheduleRepo: Repository<AcademicSchedule>,
    @InjectRepository(AcademicEvent)
    private readonly eventRepo: Repository<AcademicEvent>,
    private readonly userService: UserService,
  ) {}

  async findActiveCalendar(term?: string): Promise<AcademicCalendar | null> {
    const where: FindOptionsWhere<AcademicCalendar> = {
      status: AcademicCalendarStatus.ACTIVE,
    };
    if (term) where.term = term;

    return this.calendarRepo.findOne({
      where,
      order: { createdAt: 'DESC', version: 'DESC' },
    });
  }

  async getStudentSchedule(
    msuIdNumber: string,
    options: GetStudentScheduleOptions = {},
  ): Promise<StudentScheduleView> {
    const user = await this.userService.findByMsuId(msuIdNumber);
    if (!user) {
      throw new NotFoundException(`No user account found for MSU ID ${msuIdNumber}`);
    }

    const calendar = await this.findActiveCalendar(options.term);

    const query = this.scheduleRepo
      .createQueryBuilder('schedule')
      .where('schedule.userId = :userId', { userId: user.id });

    if (calendar) {
      query.andWhere(
        '(schedule.calendarId = :calendarId OR schedule.calendarId IS NULL)',
        { calendarId: calendar.id },
      );
    }

    const schedules = await query
      .orderBy('schedule.dayOfWeek', 'ASC')
      .addOrderBy('schedule.startTime', 'ASC')
      .getMany();

    let events: AcademicEvent[] = [];
    if (calendar) {
      events = await this.eventRepo.find({
        where: { calendarId: calendar.id },
        order: { startsOn: 'ASC' },
      });
    }

    if (options.at) {
      const atDate = toDateOnly(options.at);
      events = events.filter(
        (event) => event.startsOn <= atDate && event.endsOn >= atDate,
      );
    }

    return {
      msuIdNumber: user.msuIdNumber,
      userId: user.id,
      role: user.role,
      term: calendar?.term ?? null,
      calendarId: calendar?.id ?? null,
      calendarVersion: calendar?.version ?? null,
      source: calendar?.source ?? null,
      updatedAt: calendar?.updatedAt ?? null,
      schedules: schedules.map((schedule) => ({
        id: schedule.id,
        courseCode: schedule.courseCode,
        courseTitle: schedule.courseTitle,
        dayOfWeek: schedule.dayOfWeek,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        room: schedule.room,
        isLocked: schedule.isLocked,
        term: schedule.term ?? null,
        calendarId: schedule.calendarId ?? null,
      })),
      events: events.map((event) => ({
        id: event.id,
        title: event.title,
        description: event.description,
        eventType: event.eventType,
        startsOn: event.startsOn,
        endsOn: event.endsOn,
        affectsTimeLock: event.affectsTimeLock,
      })),
    };
  }

  async getAcademicEvents(options: GetAcademicEventsOptions = {}): Promise<AcademicEvent[]> {
    const calendar = await this.findActiveCalendar(options.term);
    if (!calendar) return [];

    const events = await this.eventRepo.find({
      where: { calendarId: calendar.id },
      order: { startsOn: 'ASC' },
    });

    const from = options.from ? normalizeDateOnly(options.from) : null;
    const to = options.to ? normalizeDateOnly(options.to) : null;

    return events.filter((event) => {
      if (from && event.endsOn < from) return false;
      if (to && event.startsOn > to) return false;
      return true;
    });
  }
}

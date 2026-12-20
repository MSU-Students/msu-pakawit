import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { UserService } from '../users/user.service';
import {
  AcademicScheduleQueryService,
  StudentScheduleView,
} from './academic-schedule-query.service';
import { AcademicEventType } from './entities/academic-event.entity';
import {
  ScheduleLockEvaluation,
  TIME_LOCK_ELIGIBLE_ROLES,
  TimeLockReasonCode,
} from './time-lock.types';

export type ScheduleLockResult = ScheduleLockEvaluation;

interface ClassConflict {
  courseCode: string;
  courseTitle: string;
  startTime: string;
  endTime: string;
  room: string;
}

interface CalendarContext {
  msuIdNumber: string;
  role?: UserRole;
  term?: string | null;
  calendarVersion?: number | null;
  calendarId?: string | null;
}

const NO_SCHEDULE_MESSAGE =
  'No academic schedule is registered for this account. Restricted errand actions are available.';

@Injectable()
export class ScheduleGuardService {
  constructor(
    private readonly userService: UserService,
    @Optional()
    private readonly scheduleQueryService?: AcademicScheduleQueryService,
  ) {}

  private timeToMinutes(timeStr: string): number {
    const [hours, minutes] = timeStr.split(':').map(Number);
    if (isNaN(hours) || isNaN(minutes)) return 0;
    return hours * 60 + minutes;
  }

  private formatLockedUntil(date: Date, endTime: string): string | undefined {
    const [hours, minutes] = endTime.split(':').map(Number);
    if (isNaN(hours) || isNaN(minutes)) return undefined;

    const lockedUntil = new Date(date.getTime());
    lockedUntil.setHours(hours, minutes, 0, 0);
    if (lockedUntil.getTime() < date.getTime()) {
      lockedUntil.setDate(lockedUntil.getDate() + 1);
    }
    return lockedUntil.toISOString();
  }

  private formatEventEndToIso(endsOn: string): string | undefined {
    const [year, month, day] = endsOn.split('-').map(Number);
    if (isNaN(year) || isNaN(month) || isNaN(day)) return undefined;
    const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);
    return isNaN(endOfDay.getTime()) ? undefined : endOfDay.toISOString();
  }

  private buildNotEligibleResult(
    msuIdNumber: string,
    role?: UserRole,
  ): ScheduleLockResult {
    return {
      isLocked: false,
      reason: 'Academic time-lock does not apply to this role',
      message: `Academic time-lock rules apply only to student couriers. Your role (${role ?? 'unknown'}) is not restricted by the academic schedule.`,
      reasonCode: TimeLockReasonCode.ROLE_NOT_ELIGIBLE,
      msuIdNumber,
      role,
    };
  }

  private buildClassConflictResult(
    date: Date,
    conflict: ClassConflict,
    context: CalendarContext,
  ): ScheduleLockResult {
    const courseLabel = conflict.courseTitle
      ? `${conflict.courseCode} - ${conflict.courseTitle}`
      : conflict.courseCode;
    const roomLabel = conflict.room ? `, ${conflict.room}` : '';

    return {
      isLocked: true,
      reason: 'Courier is currently in registered class/exam hours',
      message: `You cannot accept errands right now: you are in class (${courseLabel}, ${conflict.startTime}-${conflict.endTime}${roomLabel}). Access is locked during class hours and unlocks at ${conflict.endTime}.`,
      reasonCode: TimeLockReasonCode.IN_CLASS,
      ...context,
      activeCourse: conflict.courseCode,
      courseTitle: conflict.courseTitle,
      startTime: conflict.startTime,
      endTime: conflict.endTime,
      room: conflict.room,
      lockedUntil: this.formatLockedUntil(date, conflict.endTime),
    };
  }

  async checkCourierScheduleLock(
    msuIdNumber: string,
    date: Date = new Date(),
  ): Promise<ScheduleLockResult> {
    if (this.scheduleQueryService) {
      try {
        const schedule = await this.scheduleQueryService.getStudentSchedule(
          msuIdNumber,
          { at: date },
        );
        return this.evaluateParsedSchedule(schedule, msuIdNumber, date);
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }

    return this.checkRegisteredScheduleLock(msuIdNumber, date);
  }

  /**
   * Evaluates the active parsed calendar, including academic events such as
   * holidays, suspensions, and examination periods.
   */
  private evaluateParsedSchedule(
    schedule: StudentScheduleView,
    msuIdNumber: string,
    date: Date,
  ): ScheduleLockResult {
    const role = schedule.role;
    if (role && !TIME_LOCK_ELIGIBLE_ROLES.includes(role)) {
      return this.buildNotEligibleResult(msuIdNumber, role);
    }

    const calendarContext: CalendarContext = {
      msuIdNumber,
      role,
      term: schedule.term,
      calendarVersion: schedule.calendarVersion,
      calendarId: schedule.calendarId,
    };

    const activeEvents = schedule.events.filter((event) => event.affectsTimeLock);

    const suspension = activeEvents.find(
      (event) =>
        event.eventType === AcademicEventType.HOLIDAY ||
        event.eventType === AcademicEventType.SUSPENSION,
    );

    if (suspension) {
      return {
        isLocked: false,
        reason: `No classes scheduled: ${suspension.title}`,
        message: `No classes are scheduled on this date (${suspension.title}). Restricted errand actions are available.`,
        reasonCode: TimeLockReasonCode.ACADEMIC_EVENT,
        academicEvent: suspension,
        ...calendarContext,
      };
    }

    const examPeriod = activeEvents.find(
      (event) => event.eventType === AcademicEventType.EXAM_PERIOD,
    );

    if (examPeriod) {
      return {
        isLocked: true,
        reason: 'Courier is locked during the scheduled examination period',
        message: `You cannot accept errands right now: the academic calendar marks an examination period (${examPeriod.title}, ${examPeriod.startsOn} to ${examPeriod.endsOn}). Access is locked during this period.`,
        reasonCode: TimeLockReasonCode.EXAM_PERIOD,
        academicEvent: examPeriod,
        lockedUntil: this.formatEventEndToIso(examPeriod.endsOn),
        ...calendarContext,
      };
    }

    const currentDay = date.getDay();
    const currentMinutes = date.getHours() * 60 + date.getMinutes();

    const activeConflict = schedule.schedules.find((scheduled) => {
      if (scheduled.isLocked === false || scheduled.dayOfWeek !== currentDay) return false;
      const startMin = this.timeToMinutes(scheduled.startTime);
      const endMin = this.timeToMinutes(scheduled.endTime);
      return currentMinutes >= startMin && currentMinutes <= endMin;
    });

    if (activeConflict) {
      return this.buildClassConflictResult(
        date,
        {
          courseCode: activeConflict.courseCode,
          courseTitle: activeConflict.courseTitle,
          startTime: activeConflict.startTime,
          endTime: activeConflict.endTime,
          room: activeConflict.room,
        },
        calendarContext,
      );
    }

    return {
      isLocked: false,
      reason:
        schedule.schedules.length === 0
          ? 'No class schedules registered or free period'
          : 'Outside registered class hours. Courier is eligible for errands.',
      message:
        schedule.schedules.length === 0
          ? NO_SCHEDULE_MESSAGE
          : 'You are outside class hours. Restricted errand actions are available.',
      reasonCode:
        schedule.schedules.length === 0
          ? TimeLockReasonCode.NO_SCHEDULE
          : TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
      ...calendarContext,
    };
  }

  /**
   * Backward-compatible fallback for callers that have legacy (non-imported)
   * schedules without an attached academic calendar import.
   */
  private async checkRegisteredScheduleLock(
    msuIdNumber: string,
    date: Date,
  ): Promise<ScheduleLockResult> {
    const user = await this.userService.findByMsuIdWithSchedules(msuIdNumber);

    if (!user) {
      return {
        isLocked: false,
        reason: 'No active user account found for this MSU ID',
        message:
          'No active user account was found for this MSU ID. No academic time-lock applies.',
        reasonCode: TimeLockReasonCode.NO_SCHEDULE,
        msuIdNumber,
      };
    }

    if (!TIME_LOCK_ELIGIBLE_ROLES.includes(user.role)) {
      return this.buildNotEligibleResult(msuIdNumber, user.role);
    }

    if (!user.academicSchedules || user.academicSchedules.length === 0) {
      return {
        isLocked: false,
        reason: 'No class schedules registered or free period',
        message: NO_SCHEDULE_MESSAGE,
        reasonCode: TimeLockReasonCode.NO_SCHEDULE,
        msuIdNumber,
        role: user.role,
      };
    }

    const currentDay = date.getDay();
    const currentMinutes = date.getHours() * 60 + date.getMinutes();

    const activeConflict = user.academicSchedules.find((sched) => {
      if (!sched.isLocked || sched.dayOfWeek !== currentDay) return false;
      const startMin = this.timeToMinutes(sched.startTime);
      const endMin = this.timeToMinutes(sched.endTime);
      return currentMinutes >= startMin && currentMinutes <= endMin;
    });

    if (activeConflict) {
      return this.buildClassConflictResult(
        date,
        {
          courseCode: activeConflict.courseCode,
          courseTitle: activeConflict.courseTitle,
          startTime: activeConflict.startTime,
          endTime: activeConflict.endTime,
          room: activeConflict.room,
        },
        { msuIdNumber, role: user.role },
      );
    }

    return {
      isLocked: false,
      reason: 'Outside registered class hours. Courier is eligible for errands.',
      message:
        'You are outside class hours. Restricted errand actions are available.',
      reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
      msuIdNumber,
      role: user.role,
    };
  }
}

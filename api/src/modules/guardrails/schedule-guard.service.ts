import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { UserService } from '../users/user.service';
import {
  AcademicScheduleQueryService,
  StudentScheduleView,
} from './academic-schedule-query.service';
import { AcademicEventType } from './entities/academic-event.entity';

export interface ScheduleLockResult {
  isLocked: boolean;
  reason: string;
  msuIdNumber: string;
  activeCourse?: string;
  courseTitle?: string;
  startTime?: string;
  endTime?: string;
  room?: string;
  term?: string | null;
  calendarId?: string | null;
  calendarVersion?: number | null;
  academicEvent?: {
    id: string;
    title: string;
    description?: string;
    eventType: string;
    startsOn: string;
    endsOn: string;
    affectsTimeLock: boolean;
  };
}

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

  async checkCourierScheduleLock(
    msuIdNumber: string,
    date: Date = new Date(),
  ): Promise<ScheduleLockResult> {
    if (this.scheduleQueryService) {
      try {
        const schedule = await this.scheduleQueryService.getStudentSchedule(msuIdNumber, {
          at: date,
        });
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
    const calendarContext = {
      msuIdNumber,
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
        academicEvent: examPeriod,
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
      return {
        isLocked: true,
        reason: 'Courier is currently in registered class/exam hours',
        activeCourse: activeConflict.courseCode,
        courseTitle: activeConflict.courseTitle,
        startTime: activeConflict.startTime,
        endTime: activeConflict.endTime,
        room: activeConflict.room,
        ...calendarContext,
      };
    }

    return {
      isLocked: false,
      reason:
        schedule.schedules.length === 0
          ? 'No class schedules registered or free period'
          : 'Outside registered class hours. Courier is eligible for errands.',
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

    if (!user || !user.academicSchedules || user.academicSchedules.length === 0) {
      return {
        isLocked: false,
        reason: 'No class schedules registered or free period',
        msuIdNumber,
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
      return {
        isLocked: true,
        reason: 'Courier is currently in registered class/exam hours',
        activeCourse: activeConflict.courseCode,
        courseTitle: activeConflict.courseTitle,
        startTime: activeConflict.startTime,
        endTime: activeConflict.endTime,
        room: activeConflict.room,
        msuIdNumber,
      };
    }

    return {
      isLocked: false,
      reason: 'Outside registered class hours. Courier is eligible for errands.',
      msuIdNumber,
    };
  }
}

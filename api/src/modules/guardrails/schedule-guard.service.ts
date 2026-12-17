import { Injectable } from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { UserService } from '../users/user.service';
import { AcademicSchedule } from './entities/academic-schedule.entity';
import {
  ScheduleLockEvaluation,
  TIME_LOCK_ELIGIBLE_ROLES,
  TimeLockReasonCode,
} from './time-lock.types';

const NO_SCHEDULE_REASON = 'No class schedules registered or free period';

@Injectable()
export class ScheduleGuardService {
  constructor(private readonly userService: UserService) {}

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

  evaluateSchedules(
    schedules: AcademicSchedule[],
    date: Date,
    msuIdNumber: string,
    role?: UserRole,
  ): ScheduleLockEvaluation {
    if (!schedules || schedules.length === 0) {
      return {
        isLocked: false,
        reason: NO_SCHEDULE_REASON,
        message:
          'No academic schedule is registered for this account. Restricted errand actions are available.',
        reasonCode: TimeLockReasonCode.NO_SCHEDULE,
        msuIdNumber,
        role,
      };
    }

    const currentDay = date.getDay();
    const currentMinutes = date.getHours() * 60 + date.getMinutes();

    const activeConflict = schedules.find((sched) => {
      if (!sched.isLocked || sched.dayOfWeek !== currentDay) return false;
      const startMin = this.timeToMinutes(sched.startTime);
      const endMin = this.timeToMinutes(sched.endTime);
      return currentMinutes >= startMin && currentMinutes <= endMin;
    });

    if (activeConflict) {
      const lockedUntil = this.formatLockedUntil(date, activeConflict.endTime);
      const courseLabel = activeConflict.courseTitle
        ? `${activeConflict.courseCode} - ${activeConflict.courseTitle}`
        : activeConflict.courseCode;
      const roomLabel = activeConflict.room ? `, ${activeConflict.room}` : '';

      return {
        isLocked: true,
        reason: 'Courier is currently in registered class/exam hours',
        message: `You cannot accept errands right now: you are in class (${courseLabel}, ${activeConflict.startTime}-${activeConflict.endTime}${roomLabel}). Access is locked during class hours and unlocks at ${activeConflict.endTime}.`,
        reasonCode: TimeLockReasonCode.IN_CLASS,
        msuIdNumber,
        role,
        activeCourse: activeConflict.courseCode,
        courseTitle: activeConflict.courseTitle,
        startTime: activeConflict.startTime,
        endTime: activeConflict.endTime,
        room: activeConflict.room,
        lockedUntil,
      };
    }

    return {
      isLocked: false,
      reason: 'Outside registered class hours. Courier is eligible for errands.',
      message:
        'You are outside class hours. Restricted errand actions are available.',
      reasonCode: TimeLockReasonCode.OUTSIDE_CLASS_HOURS,
      msuIdNumber,
      role,
    };
  }

  async checkCourierScheduleLock(
    msuIdNumber: string,
    date: Date = new Date(),
  ): Promise<ScheduleLockEvaluation> {
    const user = await this.userService.findByMsuIdWithSchedules(msuIdNumber);

    if (!user) {
      return {
        isLocked: false,
        reason: NO_SCHEDULE_REASON,
        message:
          'No active user account was found for this MSU ID. No academic time-lock applies.',
        reasonCode: TimeLockReasonCode.NO_SCHEDULE,
        msuIdNumber,
      };
    }

    if (!TIME_LOCK_ELIGIBLE_ROLES.includes(user.role)) {
      return {
        isLocked: false,
        reason: 'Academic time-lock does not apply to this role',
        message: `Academic time-lock rules apply only to student couriers. Your role (${user.role}) is not restricted by the academic schedule.`,
        reasonCode: TimeLockReasonCode.ROLE_NOT_ELIGIBLE,
        msuIdNumber,
        role: user.role,
      };
    }

    return this.evaluateSchedules(
      user.academicSchedules ?? [],
      date,
      msuIdNumber,
      user.role,
    );
  }
}

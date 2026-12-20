import { UserRole } from '../users/entities/user.entity';

export enum TimeLockReasonCode {
  IN_CLASS = 'IN_CLASS',
  EXAM_PERIOD = 'EXAM_PERIOD',
  ACADEMIC_EVENT = 'ACADEMIC_EVENT',
  OUTSIDE_CLASS_HOURS = 'OUTSIDE_CLASS_HOURS',
  NO_SCHEDULE = 'NO_SCHEDULE',
  ROLE_NOT_ELIGIBLE = 'ROLE_NOT_ELIGIBLE',
  ADMIN_OVERRIDE = 'ADMIN_OVERRIDE',
}

export const TIME_LOCK_ELIGIBLE_ROLES: readonly UserRole[] = [
  UserRole.STUDENT,
  UserRole.COURIER,
];

export const TIME_LOCK_OVERRIDE_MANAGER_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.EMPLOYEE,
];

export interface TimeLockAcademicEvent {
  id: string;
  title: string;
  description?: string;
  eventType: string;
  startsOn: string;
  endsOn: string;
  affectsTimeLock: boolean;
}

export interface ScheduleLockEvaluation {
  isLocked: boolean;
  reason: string;
  message: string;
  reasonCode: TimeLockReasonCode;
  msuIdNumber: string;
  role?: UserRole;
  activeCourse?: string;
  courseTitle?: string;
  startTime?: string;
  endTime?: string;
  room?: string;
  lockedUntil?: string;
  term?: string | null;
  calendarId?: string | null;
  calendarVersion?: number | null;
  academicEvent?: TimeLockAcademicEvent;
}

export interface TimeLockDecision extends ScheduleLockEvaluation {
  allowed: boolean;
  role: UserRole;
  timestamp: string;
  overrideApplied?: boolean;
  overrideId?: string;
  overrideExpiresAt?: string;
  overrideReason?: string;
}

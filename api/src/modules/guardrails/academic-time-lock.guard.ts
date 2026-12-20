import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TIME_LOCK_FEATURE_KEY } from './time-lock.decorator';
import { TimeLockService } from './time-lock.service';

@Injectable()
export class AcademicTimeLockGuard implements CanActivate {
  constructor(
    private readonly timeLockService: TimeLockService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string | undefined =
      request.currentUser?.id ?? request.user?.sub;

    if (!userId) {
      throw new UnauthorizedException();
    }

    const feature =
      this.reflector.getAllAndOverride<string>(TIME_LOCK_FEATURE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'RESTRICTED_FEATURE';

    const decision = await this.timeLockService.evaluateUserAccess(userId, {
      feature,
      timestamp: new Date(),
    });
    request.timeLockDecision = decision;

    if (!decision.allowed) {
      throw new HttpException(
        {
          statusCode: HttpStatus.LOCKED,
          error: 'Locked',
          code: 'ACADEMIC_TIME_LOCK',
          message: decision.message,
          isLocked: true,
          reasonCode: decision.reasonCode,
          activeCourse: decision.activeCourse,
          courseTitle: decision.courseTitle,
          startTime: decision.startTime,
          endTime: decision.endTime,
          room: decision.room,
          lockedUntil: decision.lockedUntil,
          term: decision.term,
          calendarId: decision.calendarId,
          calendarVersion: decision.calendarVersion,
          academicEvent: decision.academicEvent,
          timestamp: decision.timestamp,
          role: decision.role,
        },
        HttpStatus.LOCKED,
      );
    }

    return true;
  }
}

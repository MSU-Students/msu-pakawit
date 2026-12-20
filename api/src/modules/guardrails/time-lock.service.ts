import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { User, UserRole } from '../users/entities/user.entity';
import { UserService } from '../users/user.service';
import { CreateTimeLockOverrideDto } from './dto/create-time-lock-override.dto';
import { ListTimeLockAuditDto } from './dto/list-time-lock-audit.dto';
import { ListTimeLockOverridesDto } from './dto/list-time-lock-overrides.dto';
import {
  TimeLockAuditAction,
  TimeLockAuditLog,
} from './entities/time-lock-audit-log.entity';
import { TimeLockOverride } from './entities/time-lock-override.entity';
import { ScheduleGuardService } from './schedule-guard.service';
import {
  TIME_LOCK_ELIGIBLE_ROLES,
  TimeLockDecision,
  TimeLockReasonCode,
} from './time-lock.types';

export interface EvaluateTimeLockOptions {
  feature: string;
  timestamp?: Date;
  actorUserId?: string;
}

@Injectable()
export class TimeLockService {
  constructor(
    @InjectRepository(TimeLockOverride)
    private readonly overrideRepo: Repository<TimeLockOverride>,
    @InjectRepository(TimeLockAuditLog)
    private readonly auditRepo: Repository<TimeLockAuditLog>,
    private readonly userService: UserService,
    private readonly scheduleGuardService: ScheduleGuardService,
  ) {}

  async evaluateUserAccess(
    userId: string,
    options: EvaluateTimeLockOptions,
  ): Promise<TimeLockDecision> {
    const timestamp = options.timestamp ?? new Date();
    const user = await this.userService.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    let decision: TimeLockDecision;

    if (!TIME_LOCK_ELIGIBLE_ROLES.includes(user.role)) {
      decision = {
        allowed: true,
        isLocked: false,
        reason: 'Academic time-lock does not apply to this role',
        message: `Academic time-lock rules apply only to student couriers. Your role (${user.role}) is not restricted by the academic schedule.`,
        reasonCode: TimeLockReasonCode.ROLE_NOT_ELIGIBLE,
        msuIdNumber: user.msuIdNumber,
        role: user.role,
        timestamp: timestamp.toISOString(),
      };
    } else {
      const evaluation = await this.scheduleGuardService.checkCourierScheduleLock(
        user.msuIdNumber,
        timestamp,
      );
      decision = {
        ...evaluation,
        allowed: !evaluation.isLocked,
        role: user.role,
        timestamp: timestamp.toISOString(),
      };

      if (decision.isLocked) {
        const override = await this.findActiveOverride(user.id, timestamp);
        if (override) {
          decision = {
            ...decision,
            allowed: true,
            isLocked: false,
            reason: 'Academic time-lock override active',
            reasonCode: TimeLockReasonCode.ADMIN_OVERRIDE,
            message: `An authorized override is active until ${override.expiresAt.toISOString()}. You may proceed. Reason: ${override.reason}`,
            overrideApplied: true,
            overrideId: override.id,
            overrideExpiresAt: override.expiresAt.toISOString(),
            overrideReason: override.reason,
          };
        }
      }
    }

    await this.recordDecisionAudit(user, decision, {
      action: decision.allowed
        ? TimeLockAuditAction.ACCESS_ALLOWED
        : TimeLockAuditAction.ACCESS_BLOCKED,
      feature: options.feature,
      timestamp,
      actorUserId: options.actorUserId ?? null,
    });

    return decision;
  }

  async findActiveOverride(
    userId: string,
    timestamp: Date = new Date(),
  ): Promise<TimeLockOverride | null> {
    const overrides = await this.overrideRepo.find({
      where: { userId, isActive: true },
      order: { createdAt: 'DESC' },
    });

    const now = timestamp.getTime();
    return (
      overrides.find(
        (override) =>
          override.startsAt.getTime() <= now &&
          override.expiresAt.getTime() >= now,
      ) ?? null
    );
  }

  async createOverride(
    actorUserId: string,
    dto: CreateTimeLockOverrideDto,
  ): Promise<TimeLockOverride> {
    const now = new Date();
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : now;
    const expiresAt = new Date(dto.expiresAt);

    if (isNaN(startsAt.getTime()) || isNaN(expiresAt.getTime())) {
      throw new BadRequestException(
        'startsAt and expiresAt must be valid dates',
      );
    }
    if (expiresAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('expiresAt must be after startsAt');
    }
    if (expiresAt.getTime() <= now.getTime()) {
      throw new BadRequestException('expiresAt must be in the future');
    }

    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('reason is required');
    }

    const user = await this.userService.findByMsuId(dto.msuIdNumber);
    if (!user) {
      throw new NotFoundException(
        `No user found with MSU ID ${dto.msuIdNumber}`,
      );
    }
    if (!TIME_LOCK_ELIGIBLE_ROLES.includes(user.role)) {
      throw new BadRequestException(
        `User role ${user.role} is not subject to academic time-lock rules`,
      );
    }

    const override = this.overrideRepo.create({
      userId: user.id,
      msuIdNumber: user.msuIdNumber,
      reason,
      grantedById: actorUserId,
      startsAt,
      expiresAt,
      isActive: true,
      revokedById: null,
      revokedAt: null,
    });
    const saved = await this.overrideRepo.save(override);
    await this.recordOverrideAudit(
      user,
      saved,
      TimeLockAuditAction.OVERRIDE_GRANTED,
      actorUserId,
      now,
      `Time-lock override granted: ${reason}`,
    );
    return saved;
  }

  async revokeOverride(
    actorUserId: string,
    overrideId: string,
  ): Promise<TimeLockOverride> {
    const override = await this.overrideRepo.findOne({
      where: { id: overrideId },
    });
    if (!override) {
      throw new NotFoundException(
        `Time-lock override ${overrideId} not found`,
      );
    }
    if (!override.isActive) {
      return override;
    }

    override.isActive = false;
    override.revokedAt = new Date();
    override.revokedById = actorUserId;
    const saved = await this.overrideRepo.save(override);

    const user = await this.userService.findById(saved.userId);
    await this.recordOverrideAudit(
      user,
      saved,
      TimeLockAuditAction.OVERRIDE_REVOKED,
      actorUserId,
      saved.revokedAt,
      `Time-lock override revoked (original reason: ${saved.reason})`,
    );
    return saved;
  }

  async listOverrides(
    dto: ListTimeLockOverridesDto = {},
  ): Promise<TimeLockOverride[]> {
    const where: FindOptionsWhere<TimeLockOverride> = {};
    if (dto.userId) where.userId = dto.userId;
    if (dto.msuIdNumber) where.msuIdNumber = dto.msuIdNumber;
    if (dto.isActive !== undefined) where.isActive = dto.isActive;

    return this.overrideRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  async listAuditLogs(
    dto: ListTimeLockAuditDto = {},
  ): Promise<TimeLockAuditLog[]> {
    const where: FindOptionsWhere<TimeLockAuditLog> = {};
    if (dto.userId) where.userId = dto.userId;
    if (dto.msuIdNumber) where.msuIdNumber = dto.msuIdNumber;
    if (dto.action) where.action = dto.action;
    if (dto.feature) where.feature = dto.feature;

    if (dto.from && dto.to) {
      where.createdAt = Between(new Date(dto.from), new Date(dto.to));
    } else if (dto.from) {
      where.createdAt = MoreThanOrEqual(new Date(dto.from));
    } else if (dto.to) {
      where.createdAt = LessThanOrEqual(new Date(dto.to));
    }

    return this.auditRepo.find({
      where,
      order: { createdAt: 'DESC' },
      take: dto.limit ?? 100,
    });
  }

  private async recordDecisionAudit(
    user: User,
    decision: TimeLockDecision,
    options: {
      action: TimeLockAuditAction;
      feature: string;
      timestamp: Date;
      actorUserId: string | null;
    },
  ): Promise<void> {
    const log = this.auditRepo.create({
      userId: user.id,
      msuIdNumber: user.msuIdNumber,
      role: user.role,
      action: options.action,
      feature: options.feature,
      isLocked: decision.isLocked,
      reasonCode: decision.reasonCode,
      message: decision.message.slice(0, 500),
      details: {
        courseCode: decision.activeCourse ?? null,
        courseTitle: decision.courseTitle ?? null,
        startTime: decision.startTime ?? null,
        endTime: decision.endTime ?? null,
        room: decision.room ?? null,
        lockedUntil: decision.lockedUntil ?? null,
        term: decision.term ?? null,
        calendarId: decision.calendarId ?? null,
        calendarVersion: decision.calendarVersion ?? null,
        academicEvent: decision.academicEvent ?? null,
        overrideApplied: decision.overrideApplied ?? false,
        overrideId: decision.overrideId ?? null,
        overrideExpiresAt: decision.overrideExpiresAt ?? null,
        overrideReason: decision.overrideReason ?? null,
      },
      overrideId: decision.overrideId ?? null,
      actorUserId: options.actorUserId,
      evaluatedAt: options.timestamp,
    });
    await this.auditRepo.save(log);
  }

  private async recordOverrideAudit(
    user: User | null,
    override: TimeLockOverride,
    action: TimeLockAuditAction,
    actorUserId: string,
    timestamp: Date,
    message: string,
  ): Promise<void> {
    const log = this.auditRepo.create({
      userId: override.userId,
      msuIdNumber: override.msuIdNumber,
      role: user?.role ?? null,
      action,
      feature: 'TIME_LOCK_OVERRIDE',
      isLocked: false,
      reasonCode: TimeLockReasonCode.ADMIN_OVERRIDE,
      message: message.slice(0, 500),
      details: {
        reason: override.reason,
        startsAt: override.startsAt.toISOString(),
        expiresAt: override.expiresAt.toISOString(),
        grantedById: override.grantedById,
        revokedById: override.revokedById,
        revokedAt: override.revokedAt
          ? override.revokedAt.toISOString()
          : null,
      },
      overrideId: override.id,
      actorUserId,
      evaluatedAt: timestamp,
    });
    await this.auditRepo.save(log);
  }
}

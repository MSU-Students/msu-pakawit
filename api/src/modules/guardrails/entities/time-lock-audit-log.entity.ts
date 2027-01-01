import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TimeLockReasonCode } from '../time-lock.types';

export enum TimeLockAuditAction {
  ACCESS_ALLOWED = 'ACCESS_ALLOWED',
  ACCESS_BLOCKED = 'ACCESS_BLOCKED',
  OVERRIDE_GRANTED = 'OVERRIDE_GRANTED',
  OVERRIDE_REVOKED = 'OVERRIDE_REVOKED',
}

@Entity('time_lock_audit_logs')
@Index('IDX_time_lock_audit_logs_userId_createdAt', ['userId', 'createdAt'])
@Index('IDX_time_lock_audit_logs_action_createdAt', ['action', 'createdAt'])
export class TimeLockAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid', { nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  msuIdNumber: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  role: string | null;

  @Column({ type: 'varchar', length: 32 })
  action: TimeLockAuditAction;

  @Column({ type: 'varchar', length: 64 })
  feature: string;

  @Column({ type: 'boolean' })
  isLocked: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true })
  reasonCode: TimeLockReasonCode | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  message: string | null;

  @Column('jsonb', { nullable: true })
  details: Record<string, unknown> | null;

  @Column('uuid', { nullable: true })
  overrideId: string | null;

  @Column('uuid', { nullable: true })
  actorUserId: string | null;

  @Column({ type: 'timestamp' })
  evaluatedAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}

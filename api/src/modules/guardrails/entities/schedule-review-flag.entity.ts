import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AcademicCalendar } from './academic-calendar.entity';

export enum ScheduleReviewSeverity {
  ERROR = 'ERROR',
  WARNING = 'WARNING',
}

export enum ScheduleReviewStatus {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  IGNORED = 'IGNORED',
}

/**
 * A missing, malformed, duplicate, or unresolvable schedule entry that needs
 * human review. Flags remain attached to the import that produced them.
 */
@Entity('schedule_review_flags')
@Index(['calendarId', 'status'])
@Index(['code'])
export class ScheduleReviewFlag {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  calendarId: string;

  @ManyToOne(() => AcademicCalendar, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'calendarId' })
  calendar: AcademicCalendar;

  @Column({ type: 'int', nullable: true })
  rowNumber?: number;

  @Column({ length: 64 })
  code: string;

  @Column({
    type: 'enum',
    enum: ScheduleReviewSeverity,
    default: ScheduleReviewSeverity.WARNING,
  })
  severity: ScheduleReviewSeverity;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'jsonb', nullable: true })
  rawEntry?: Record<string, unknown> | null;

  @Column({
    type: 'enum',
    enum: ScheduleReviewStatus,
    default: ScheduleReviewStatus.PENDING,
  })
  status: ScheduleReviewStatus;

  @Column({ type: 'text', nullable: true })
  resolutionNote?: string | null;

  @Column({ nullable: true })
  resolvedBy?: string | null;

  @Column({ type: 'timestamp', nullable: true })
  resolvedAt?: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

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

export enum AcademicEventType {
  HOLIDAY = 'HOLIDAY',
  SUSPENSION = 'SUSPENSION',
  EXAM_PERIOD = 'EXAM_PERIOD',
  CAMPUS_EVENT = 'CAMPUS_EVENT',
  OTHER = 'OTHER',
}

/**
 * Parsed academic calendar event (holiday, suspension, exam period, ...).
 * Events are scoped to the import that delivered them.
 */
@Entity('academic_events')
@Index(['calendarId', 'startsOn', 'endsOn'])
export class AcademicEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  calendarId: string;

  @ManyToOne(() => AcademicCalendar, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'calendarId' })
  calendar: AcademicCalendar;

  @Column({ length: 160 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({
    type: 'enum',
    enum: AcademicEventType,
    default: AcademicEventType.OTHER,
  })
  eventType: AcademicEventType;

  @Column({ type: 'date' })
  startsOn: string;

  @Column({ type: 'date' })
  endsOn: string;

  @Column({ default: true })
  affectsTimeLock: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

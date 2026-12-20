import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum AcademicCalendarSource {
  CSV = 'CSV',
  JSON = 'JSON',
  REGISTRAR_API = 'REGISTRAR_API',
}

export enum AcademicCalendarStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  SUPERSEDED = 'SUPERSEDED',
  FAILED = 'FAILED',
}

/**
 * Versioned record of one academic calendar import for a term.
 *
 * Every successful import supersedes the previous active import for the same
 * term. Downstream services read only the ACTIVE calendar, which keeps
 * schedule updates consistent across consumers.
 */
@Entity('academic_calendars')
@Index(['term', 'version'], { unique: true })
@Index(['term', 'status'])
export class AcademicCalendar {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 64 })
  term: string;

  @Column({ type: 'int' })
  version: number;

  @Column({
    type: 'enum',
    enum: AcademicCalendarSource,
    default: AcademicCalendarSource.CSV,
  })
  source: AcademicCalendarSource;

  @Column({
    type: 'enum',
    enum: AcademicCalendarStatus,
    default: AcademicCalendarStatus.PENDING,
  })
  status: AcademicCalendarStatus;

  @Column({ length: 64 })
  checksum: string;

  @Column({ nullable: true })
  importedBy?: string;

  @Column({ type: 'int', default: 0 })
  classCount: number;

  @Column({ type: 'int', default: 0 })
  eventCount: number;

  @Column({ type: 'int', default: 0 })
  issueCount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

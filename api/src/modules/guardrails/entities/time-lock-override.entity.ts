import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('time_lock_overrides')
@Index('IDX_time_lock_overrides_userId_isActive', ['userId', 'isActive'])
@Index('IDX_time_lock_overrides_msuIdNumber', ['msuIdNumber'])
export class TimeLockOverride {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @Column({ type: 'varchar', length: 64 })
  msuIdNumber: string;

  @Column({ type: 'varchar', length: 500 })
  reason: string;

  @Column('uuid')
  grantedById: string;

  @Column({ type: 'timestamp' })
  startsAt: Date;

  @Column({ type: 'timestamp' })
  expiresAt: Date;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column('uuid', { nullable: true })
  revokedById: string | null;

  @Column({ type: 'timestamp', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}

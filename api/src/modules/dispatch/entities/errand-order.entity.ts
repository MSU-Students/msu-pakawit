import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum ErrandOrderStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  PURCHASED = 'PURCHASED',
  DELIVERING = 'DELIVERING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Index('UQ_errand_orders_clientOrderId', ['clientOrderId'], {
  unique: true,
  where: '"clientOrderId" IS NOT NULL',
})
@Entity('errand_orders')
export class ErrandOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  buyerStudentId: string;

  @Column({ nullable: true })
  runnerStudentId: string;

  @Column()
  storeId: string;

  @Column({ nullable: true })
  clientOrderId: string | null;

  @Column('jsonb', { default: [] })
  items: Array<{ productId: string; name: string; quantity: number; unitPrice: number }>;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  totalProductCost: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  convenienceFee: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  totalAmount: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  collectedCodAmount: number | null;

  @Column()
  dropZone: string;

  @Column({
    type: 'enum',
    enum: ErrandOrderStatus,
    default: ErrandOrderStatus.PENDING,
  })
  status: ErrandOrderStatus;

   @Column({ type: 'varchar', nullable: true })
  cancellationReason: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  cancellationNote: string | null;

  @Column({ type: 'timestamp', nullable: true })
  cancelledAt: Date | null;
  
  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

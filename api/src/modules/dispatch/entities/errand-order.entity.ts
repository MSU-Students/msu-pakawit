import { 
  Entity, 
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn
} from 'typeorm'


export enum ErrandOrderStatus{
  PENDING = 'PENDING', 
  ACCEPTED = 'ACCEPTED',
  PURCHASED = 'PURCHASED',
  DELIVERING = 'DELIVERING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED'
}

@Entity('errand_order')
export class ErrandOrder{
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column()
    buyerStudentId: string
  
  @Column({nullable: true})
  runnerStudentId: string;

  @Column()
  storedId: string;

  @Column('jsonb' , {default: []})
  items: Array<{productId: string ; name: string ; quantity: number ; unitPrice: number}>

  @Column({type: 'decimal' , precision: 10 , scale: 2})
    totalProductCost: number;

  @Column({type: 'decimal' , precision: 10 , scale: 2})

    convenience: number;

  @Column({type: 'decimal' , precision: 10 , scale: 2})
    totalAmount: number;

  @Column({type: 'decimal' , precision: 10 , scale: 2 , nullable: true})
    collectedCodAmount: number | null;

  @Column()
    dropZone: string

  @Column({ type: 'enum' , enum: ErrandOrderStatus , default: ErrandOrderStatus.PENDING})
    status: ErrandOrderStatus;

  @Column({type: 'uuid' , nullable:true})
    handoffOtpLogId: string | null;

  @Column({type: 'timestamp' , nullable: true})
    completedAt: Date | null;

  @CreateDateColumn()
    createdAt: Date;

  @UpdateDateColumn()
    updateAt: Date;
}
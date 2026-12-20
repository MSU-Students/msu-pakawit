import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export interface CartLineRecord {
  productId: string;
  quantity: number;
}

@Entity('carts')
@Index('UQ_carts_user_store', ['userId', 'storeId'], { unique: true })
export class Cart {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  userId: string; // JWT "sub" of the signed-in user

  @Column()
  storeId: string;

  @Column('jsonb', { default: () => "'[]'" })
  items: CartLineRecord[];

  @Column({ type: 'timestamptz' })
  clientUpdatedAt: Date; // used to keep the newest cart (last write wins)

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
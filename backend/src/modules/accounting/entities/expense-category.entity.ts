import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseAuditEntity } from '../../../common/entities/base-audit.entity';
import { ChartOfAccount } from './chart-of-account.entity';

@Entity('expense_categories')
export class ExpenseCategory extends BaseAuditEntity {
  @Column({ type: 'varchar', length: 50, unique: true })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 50 })
  category_group: string; // 'COLD_CHAIN_ENERGY' | 'LOGISTICS_FLEET' | 'MAINTENANCE' | 'SUPPLIES' | 'GENERAL'

  @Column({ type: 'int', name: 'account_id' })
  account_id: number;

  @ManyToOne(() => ChartOfAccount, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'account_id' })
  account: ChartOfAccount;

  @Column({ type: 'varchar', length: 20 })
  account_code: string;

  @Column({ type: 'varchar', length: 10, default: 'CASH' })
  default_payment_method: 'CASH' | 'BANK';

  @Column({ type: 'boolean', default: false })
  requires_vehicle: boolean;

  @Column({ type: 'boolean', default: false })
  requires_freezer: boolean;

  @Column({ type: 'boolean', default: true })
  is_active: boolean;

  @Column({ type: 'text', nullable: true })
  description: string | null;
}

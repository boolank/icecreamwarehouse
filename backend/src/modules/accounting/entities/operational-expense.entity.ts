import { Entity, Column, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { BaseAuditEntity } from '../../../common/entities/base-audit.entity';
import { ExpenseCategory } from './expense-category.entity';
import { JournalEntry } from './journal-entry.entity';
import { FreezerLocation } from '../../master-data/entities/freezer-location.entity';
import { OperationalExpenseAttachment } from './operational-expense-attachment.entity';

@Entity('operational_expenses')
export class OperationalExpense extends BaseAuditEntity {
  @Column({ type: 'varchar', length: 50, unique: true })
  expense_number: string;

  @Column({ type: 'date' })
  expense_date: string;

  @Column({ type: 'int', name: 'category_id' })
  category_id: number;

  @ManyToOne(() => ExpenseCategory, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: ExpenseCategory;

  @Column({ type: 'decimal', precision: 15, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 10 })
  payment_method: 'CASH' | 'BANK';

  @Column({ type: 'varchar', length: 20 })
  cash_bank_account_code: string;

  @Column({ type: 'varchar', length: 150 })
  payee: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  vehicle_number: string | null;

  @Column({ type: 'int', name: 'freezer_location_id', nullable: true })
  freezer_location_id: number | null;

  @ManyToOne(() => FreezerLocation, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'freezer_location_id' })
  freezer_location: FreezerLocation | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_no: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'int', name: 'journal_entry_id', nullable: true })
  journal_entry_id: number | null;

  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'journal_entry_id' })
  journal_entry: JournalEntry | null;

  @Column({ type: 'varchar', length: 20, default: 'CONFIRMED' })
  status: 'CONFIRMED' | 'VOID' | 'DRAFT';

  @OneToMany(() => OperationalExpenseAttachment, (att) => att.expense)
  attachments: OperationalExpenseAttachment[];
}

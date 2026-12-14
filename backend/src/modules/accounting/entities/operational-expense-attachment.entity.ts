import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { OperationalExpense } from './operational-expense.entity';

@Entity('operational_expense_attachments')
export class OperationalExpenseAttachment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'expense_id' })
  expense_id: number;

  @ManyToOne(() => OperationalExpense, (exp) => exp.attachments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expense_id' })
  expense: OperationalExpense;

  @Column({ type: 'varchar', length: 255 })
  file_name: string;

  @Column({ type: 'varchar', length: 255 })
  original_name: string;

  @Column({ type: 'varchar', length: 20 })
  file_type: 'PDF' | 'IMAGE';

  @Column({ type: 'varchar', length: 100 })
  mime_type: string;

  @Column({ type: 'varchar', length: 10 })
  file_extension: string;

  @Column({ type: 'bigint' })
  file_size: number;

  @Column({ type: 'varchar', length: 500 })
  storage_path: string;

  @Column({ type: 'int', default: 1 })
  sequence_no: number;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @Column({ type: 'int', nullable: true })
  created_by: number | null;
}

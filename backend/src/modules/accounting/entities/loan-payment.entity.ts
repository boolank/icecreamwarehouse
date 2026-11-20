import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Loan } from './loan.entity';

@Entity('loan_payments')
export class LoanPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'loan_id', type: 'int' })
  loanId: number;

  @ManyToOne(() => Loan, (loan) => loan.payments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'loan_id' })
  loan: Loan;

  @Column({ name: 'payment_date', type: 'date' })
  paymentDate: string;

  @Column({ name: 'installment_no', type: 'int' })
  installmentNo: number;

  @Column({ name: 'principal_amount', type: 'numeric', precision: 15, scale: 2 })
  principalAmount: number;

  @Column({ name: 'interest_amount', type: 'numeric', precision: 15, scale: 2, default: 0 })
  interestAmount: number;

  @Column({ name: 'total_paid', type: 'numeric', precision: 15, scale: 2 })
  totalPaid: number;

  @Column({ name: 'bank_account_code', type: 'varchar', length: 50, default: '1-10100' })
  bankAccountCode: string;

  @Column({ name: 'reference_no', type: 'varchar', length: 100, nullable: true })
  referenceNo: string;

  @Column({ name: 'paid_by', type: 'varchar', length: 100, nullable: true })
  paidBy: string;

  @Column({ name: 'notes', type: 'text', nullable: true })
  notes: string;

  @Column({ name: 'journal_id', type: 'int', nullable: true })
  journalId: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

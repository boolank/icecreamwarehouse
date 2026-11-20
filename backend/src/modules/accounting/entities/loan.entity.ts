import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { LoanPayment } from './loan-payment.entity';

@Entity('loans')
export class Loan {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'loan_code', type: 'varchar', length: 50, unique: true })
  loanCode: string;

  @Column({ name: 'facility_name', type: 'varchar', length: 255 })
  facilityName: string;

  @Column({ name: 'creditor_name', type: 'varchar', length: 255 })
  creditorName: string;

  @Column({ name: 'loan_type', type: 'varchar', length: 50 })
  loanType: string;

  @Column({ name: 'principal_amount', type: 'numeric', precision: 15, scale: 2 })
  principalAmount: number;

  @Column({ name: 'interest_rate_pct', type: 'numeric', precision: 5, scale: 2, default: 0 })
  interestRatePct: number;

  @Column({ name: 'tenor_months', type: 'int' })
  tenorMonths: number;

  @Column({ name: 'disbursement_date', type: 'date' })
  disbursementDate: string;

  @Column({ name: 'maturity_date', type: 'date' })
  maturityDate: string;

  @Column({ name: 'monthly_principal', type: 'numeric', precision: 15, scale: 2 })
  monthlyPrincipal: number;

  @Column({ name: 'monthly_interest', type: 'numeric', precision: 15, scale: 2, default: 0 })
  monthlyInterest: number;

  @Column({ name: 'monthly_total', type: 'numeric', precision: 15, scale: 2 })
  monthlyTotal: number;

  @Column({ name: 'remaining_principal', type: 'numeric', precision: 15, scale: 2 })
  remainingPrincipal: number;

  @Column({ name: 'liability_account_code', type: 'varchar', length: 50, default: '2-10100' })
  liabilityAccountCode: string;

  @Column({ name: 'disbursement_account_code', type: 'varchar', length: 50, default: '1-10100' })
  disbursementAccountCode: string;

  @Column({ name: 'status', type: 'varchar', length: 50, default: 'AKTIF' })
  status: string;

  @Column({ name: 'notes', type: 'text', nullable: true })
  notes: string;

  @Column({ name: 'journal_id', type: 'int', nullable: true })
  journalId: number;

  @OneToMany(() => LoanPayment, (payment) => payment.loan, { cascade: true })
  payments: LoanPayment[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

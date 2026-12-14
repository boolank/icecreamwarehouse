import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from "typeorm";
import { SalesOrder } from "./sales-order.entity";

@Entity("customer_payments")
export class CustomerPayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "so_id" })
  soId: number;

  @ManyToOne(() => SalesOrder, (so) => so.payments, { onDelete: "CASCADE" })
  @JoinColumn({ name: "so_id" })
  salesOrder: SalesOrder;

  @Column({ name: "payment_number", unique: true, length: 40 })
  paymentNumber: string;

  @Column({ name: "payment_date", type: "date" })
  paymentDate: string;

  @Column({ type: "decimal", precision: 15, scale: 2 })
  amount: number;

  @Column({ name: "payment_method", length: 20 })
  paymentMethod: string;

  @Column({ name: "bank_account_code", length: 30, default: "1-10200" })
  bankAccountCode: string;

  @Column({ name: "reference_no", length: 100, nullable: true })
  referenceNo: string | null;

  @Column({ type: "text", nullable: true })
  notes: string | null;

  @Column({ name: "journal_entry_id", nullable: true })
  journalEntryId: number | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @Column({ name: "created_by", nullable: true })
  createdBy: number | null;
}

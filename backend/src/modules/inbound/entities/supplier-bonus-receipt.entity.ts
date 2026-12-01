import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from "typeorm";
import { JournalEntry } from "../../accounting/entities/journal-entry.entity";
import { SupplierBonusPeriod } from "./supplier-bonus-period.entity";
import { SupplierBonusReceiptItem } from "./supplier-bonus-receipt-item.entity";

@Entity("supplier_bonus_receipts")
export class SupplierBonusReceipt {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "receipt_number", unique: true, length: 30 })
  receiptNumber: string;

  @Column({ name: "period_id" })
  periodId: number;

  @ManyToOne(() => SupplierBonusPeriod)
  @JoinColumn({ name: "period_id" })
  period: SupplierBonusPeriod;

  @Column({ name: "received_date", type: "date" })
  receivedDate: string;

  @Column({
    name: "truck_temperature",
    type: "decimal",
    precision: 5,
    scale: 2,
  })
  truckTemperature: number;

  @Column({
    name: "allocated_cost",
    type: "decimal",
    precision: 15,
    scale: 2,
  })
  allocatedCost: number;

  @Column({ name: "journal_id", nullable: true })
  journalId: number | null;

  @ManyToOne(() => JournalEntry, { nullable: true })
  @JoinColumn({ name: "journal_id" })
  journal: JournalEntry | null;

  @Column({ type: "text", nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @Column({ name: "created_by", nullable: true })
  createdBy: number | null;

  @OneToMany(() => SupplierBonusReceiptItem, (item) => item.receipt, {
    cascade: true,
  })
  items: SupplierBonusReceiptItem[];
}

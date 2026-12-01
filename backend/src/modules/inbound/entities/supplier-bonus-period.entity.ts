import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from "typeorm";
import { User } from "../../users/entities/user.entity";
import { SupplierBonusProgram } from "./supplier-bonus-program.entity";
import { SupplierBonusPeriodSource } from "./supplier-bonus-period-source.entity";
import { SupplierBonusReceipt } from "./supplier-bonus-receipt.entity";

@Entity("supplier_bonus_periods")
export class SupplierBonusPeriod {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "program_id" })
  programId: number;

  @ManyToOne(() => SupplierBonusProgram)
  @JoinColumn({ name: "program_id" })
  program: SupplierBonusProgram;

  @Column({ name: "period_start", type: "date" })
  periodStart: string;

  @Column({
    name: "eligible_purchase_value",
    type: "decimal",
    precision: 15,
    scale: 2,
  })
  eligiblePurchaseValue: number;

  @Column({
    name: "eligible_purchase_quantity_dus",
    type: "decimal",
    precision: 15,
    scale: 6,
  })
  eligiblePurchaseQuantityDus: number;

  @Column({ name: "bonus_quantity_dus" })
  bonusQuantityDus: number;

  @Column({
    name: "bonus_reference_value",
    type: "decimal",
    precision: 18,
    scale: 6,
    default: 0,
  })
  bonusReferenceValue: number;

  @Column({
    name: "allocated_bonus_cost",
    type: "decimal",
    precision: 15,
    scale: 2,
    default: 0,
  })
  allocatedBonusCost: number;

  @Column({
    name: "received_quantity_dus",
    type: "decimal",
    precision: 15,
    scale: 6,
    default: 0,
  })
  receivedQuantityDus: number;

  @Column({ length: 20, default: "CLOSED" })
  status: "CLOSED" | "PARTIAL" | "RECEIVED";

  @Column({ name: "closed_at", type: "timestamp" })
  closedAt: Date;

  @Column({ name: "closed_by", nullable: true })
  closedBy: number | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @OneToMany(() => SupplierBonusPeriodSource, (source) => source.period, {
    cascade: true,
  })
  sources: SupplierBonusPeriodSource[];

  @OneToMany(() => SupplierBonusReceipt, (receipt) => receipt.period)
  receipts: SupplierBonusReceipt[];

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: "closed_by" })
  closedByUser: User | null;
}

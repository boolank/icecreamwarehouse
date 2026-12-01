import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { Supplier } from "../../master-data/entities/supplier.entity";

@Entity("supplier_bonus_programs")
export class SupplierBonusProgram {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "supplier_id" })
  supplierId: number;

  @ManyToOne(() => Supplier, { eager: true })
  @JoinColumn({ name: "supplier_id" })
  supplier: Supplier;

  @Column({ name: "target_purchase_quantity_dus" })
  targetPurchaseQuantityDus: number;

  @Column({ name: "bonus_quantity_dus" })
  bonusQuantityDus: number;

  @Column({ name: "effective_from", type: "date" })
  effectiveFrom: string;

  @Column({ name: "effective_to", type: "date", nullable: true })
  effectiveTo: string | null;

  @Column({ name: "is_active", default: true })
  isActive: boolean;

  @Column({ type: "text", nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @Column({ name: "created_by", nullable: true })
  createdBy: number | null;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;

  @Column({ name: "updated_by", nullable: true })
  updatedBy: number | null;
}

import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { InventoryTransaction } from "./inventory-transaction.entity";
import { ProductBatch } from "./product-batch.entity";
import { SupplierBonusPeriod } from "./supplier-bonus-period.entity";

@Entity("supplier_bonus_period_sources")
export class SupplierBonusPeriodSource {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "period_id" })
  periodId: number;

  @ManyToOne(() => SupplierBonusPeriod, (period) => period.sources, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "period_id" })
  period: SupplierBonusPeriod;

  @Column({ name: "inventory_transaction_id" })
  inventoryTransactionId: number;

  @ManyToOne(() => InventoryTransaction)
  @JoinColumn({ name: "inventory_transaction_id" })
  inventoryTransaction: InventoryTransaction;

  @Column({ name: "batch_id" })
  batchId: number;

  @ManyToOne(() => ProductBatch)
  @JoinColumn({ name: "batch_id" })
  batch: ProductBatch;

  @Column({ name: "eligible_quantity_base_uom" })
  eligibleQuantityBaseUom: number;

  @Column({
    name: "eligible_cost",
    type: "decimal",
    precision: 15,
    scale: 2,
  })
  eligibleCost: number;

  @Column({
    name: "original_unit_cost",
    type: "decimal",
    precision: 12,
    scale: 6,
  })
  originalUnitCost: number;
}

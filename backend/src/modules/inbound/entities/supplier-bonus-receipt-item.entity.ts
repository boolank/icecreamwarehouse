import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { FreezerLocation } from "../../master-data/entities/freezer-location.entity";
import { Product } from "../../master-data/entities/product.entity";
import { ProductUom } from "../../master-data/entities/product-uom.entity";
import { ProductBatch } from "./product-batch.entity";
import { SupplierBonusReceipt } from "./supplier-bonus-receipt.entity";

@Entity("supplier_bonus_receipt_items")
export class SupplierBonusReceiptItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: "receipt_id" })
  receiptId: number;

  @ManyToOne(() => SupplierBonusReceipt, (receipt) => receipt.items, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "receipt_id" })
  receipt: SupplierBonusReceipt;

  @Column({ name: "product_id" })
  productId: number;

  @ManyToOne(() => Product)
  @JoinColumn({ name: "product_id" })
  product: Product;

  @Column({ name: "batch_id" })
  batchId: number;

  @ManyToOne(() => ProductBatch)
  @JoinColumn({ name: "batch_id" })
  batch: ProductBatch;

  @Column({ name: "freezer_location_id" })
  freezerLocationId: number;

  @ManyToOne(() => FreezerLocation)
  @JoinColumn({ name: "freezer_location_id" })
  freezerLocation: FreezerLocation;

  @Column({ name: "input_quantity" })
  inputQuantity: number;

  @Column({ name: "input_uom_id" })
  inputUomId: number;

  @ManyToOne(() => ProductUom)
  @JoinColumn({ name: "input_uom_id" })
  inputUom: ProductUom;

  @Column({ name: "quantity_base_uom" })
  quantityBaseUom: number;

  @Column({
    name: "unit_cost",
    type: "decimal",
    precision: 12,
    scale: 6,
  })
  unitCost: number;

  @Column({
    name: "total_cost",
    type: "decimal",
    precision: 15,
    scale: 2,
  })
  totalCost: number;

  @Column({
    name: "reference_unit_cost",
    type: "decimal",
    precision: 12,
    scale: 6,
  })
  referenceUnitCost: number;

  @Column({ type: "text", nullable: true })
  notes: string | null;
}

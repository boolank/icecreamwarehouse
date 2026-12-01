import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { PurchaseOrder } from "./entities/purchase-order.entity";
import { PurchaseOrderItem } from "./entities/purchase-order-item.entity";
import { ProductBatch } from "./entities/product-batch.entity";
import { InventoryStock } from "./entities/inventory-stock.entity";
import { InventoryTransaction } from "./entities/inventory-transaction.entity";
import { TemperatureLog } from "./entities/temperature-log.entity";
import { ProductUom } from "../master-data/entities/product-uom.entity";
import { FreezerLocation } from "../master-data/entities/freezer-location.entity";
import { Supplier } from "../master-data/entities/supplier.entity";
import { ReturnOrder } from "../returns/entities/return-order.entity";
import { ReturnOrderItem } from "../returns/entities/return-order-item.entity";
import { InboundService } from "./inbound.service";
import { InboundController } from "./inbound.controller";
import { SupplierBonusProgram } from "./entities/supplier-bonus-program.entity";
import { SupplierBonusPeriod } from "./entities/supplier-bonus-period.entity";
import { SupplierBonusPeriodSource } from "./entities/supplier-bonus-period-source.entity";
import { SupplierBonusReceipt } from "./entities/supplier-bonus-receipt.entity";
import { SupplierBonusReceiptItem } from "./entities/supplier-bonus-receipt-item.entity";
import { SupplierBonusService } from "./supplier-bonus.service";
import { AccountingModule } from "../accounting/accounting.module";
import { Product } from "../master-data/entities/product.entity";

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PurchaseOrder,
      PurchaseOrderItem,
      ProductBatch,
      InventoryStock,
      InventoryTransaction,
      TemperatureLog,
      ProductUom,
      Product,
      FreezerLocation,
      Supplier,
      ReturnOrder,
      ReturnOrderItem,
      SupplierBonusProgram,
      SupplierBonusPeriod,
      SupplierBonusPeriodSource,
      SupplierBonusReceipt,
      SupplierBonusReceiptItem,
    ]),
    AccountingModule,
  ],
  controllers: [InboundController],
  providers: [InboundService, SupplierBonusService],
  exports: [InboundService, SupplierBonusService],
})
export class InboundModule {}


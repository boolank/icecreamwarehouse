import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

// Modules
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MasterDataModule } from './modules/master-data/master-data.module';
import { CustomersModule } from './modules/customers/customers.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { InboundModule } from './modules/inbound/inbound.module';
import { OutboundModule } from './modules/outbound/outbound.module';
import { ReturnsModule } from './modules/returns/returns.module';
import { OpnameModule } from './modules/opname/opname.module';

// Entities
import { User } from './modules/users/entities/user.entity';
import { Role } from './modules/users/entities/role.entity';
import { UserRole } from './modules/users/entities/user-role.entity';
import { RefreshToken } from './modules/users/entities/refresh-token.entity';
import { ActivityLog } from './modules/users/entities/activity-log.entity';
import { DataChangeLog } from './modules/users/entities/data-change-log.entity';
import { Product } from './modules/master-data/entities/product.entity';
import { ProductUom } from './modules/master-data/entities/product-uom.entity';
import { ProductCategory } from './modules/master-data/entities/product-category.entity';
import { FreezerLocation } from './modules/master-data/entities/freezer-location.entity';
import { Supplier } from './modules/master-data/entities/supplier.entity';
import { CustomerCategory } from './modules/customers/entities/customer-category.entity';
import { Customer } from './modules/customers/entities/customer.entity';
import { ProductCustomerPrice } from './modules/pricing/entities/product-customer-price.entity';
import { ChartOfAccount } from './modules/accounting/entities/chart-of-account.entity';
import { JournalEntry } from './modules/accounting/entities/journal-entry.entity';
import { JournalLine } from './modules/accounting/entities/journal-line.entity';
import { ExpenseCategory } from './modules/accounting/entities/expense-category.entity';
import { OperationalExpense } from './modules/accounting/entities/operational-expense.entity';
import { OperationalExpenseAttachment } from './modules/accounting/entities/operational-expense-attachment.entity';
import { Loan } from './modules/accounting/entities/loan.entity';
import { LoanPayment } from './modules/accounting/entities/loan-payment.entity';
import { PurchaseOrder } from './modules/inbound/entities/purchase-order.entity';
import { PurchaseOrderItem } from './modules/inbound/entities/purchase-order-item.entity';
import { ProductBatch } from './modules/inbound/entities/product-batch.entity';
import { InventoryStock } from './modules/inbound/entities/inventory-stock.entity';
import { InventoryTransaction } from './modules/inbound/entities/inventory-transaction.entity';
import { TemperatureLog } from './modules/inbound/entities/temperature-log.entity';
import { SalesOrder } from './modules/outbound/entities/sales-order.entity';
import { SalesOrderItem } from './modules/outbound/entities/sales-order-item.entity';
import { PickingList } from './modules/outbound/entities/picking-list.entity';
import { PickingListItem } from './modules/outbound/entities/picking-list-item.entity';
import { DeliveryOrder } from './modules/outbound/entities/delivery-order.entity';
import { CustomerPayment } from './modules/outbound/entities/customer-payment.entity';
import { ReturnOrder } from './modules/returns/entities/return-order.entity';
import { ReturnOrderItem } from './modules/returns/entities/return-order-item.entity';
import { StockOpname } from './modules/opname/entities/stock-opname.entity';
import { StockOpnameItem } from './modules/opname/entities/stock-opname-item.entity';
import { SupplierBonusProgram } from './modules/inbound/entities/supplier-bonus-program.entity';
import { SupplierBonusPeriod } from './modules/inbound/entities/supplier-bonus-period.entity';
import { SupplierBonusPeriodSource } from './modules/inbound/entities/supplier-bonus-period-source.entity';
import { SupplierBonusReceipt } from './modules/inbound/entities/supplier-bonus-receipt.entity';
import { SupplierBonusReceiptItem } from './modules/inbound/entities/supplier-bonus-receipt-item.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USER', 'wms_user'),
        password: config.get<string>('DB_PASSWORD', 'SuperS3cr3tPass!'),
        database: config.get<string>('DB_NAME', 'icecream_wms_db'),
        entities: [
          User,
          Role,
          UserRole,
          RefreshToken,
          ActivityLog,
          DataChangeLog,
          Product,
          ProductUom,
          ProductCategory,
          FreezerLocation,
          Supplier,
          CustomerCategory,
          Customer,
          ProductCustomerPrice,
          ChartOfAccount,
          JournalEntry,
          JournalLine,
          ExpenseCategory,
          OperationalExpense,
          OperationalExpenseAttachment,
          Loan,
          LoanPayment,
          PurchaseOrder,
          PurchaseOrderItem,
          ProductBatch,
          InventoryStock,
          InventoryTransaction,
          TemperatureLog,
          SalesOrder,
          SalesOrderItem,
          PickingList,
          PickingListItem,
          DeliveryOrder,
          CustomerPayment,
          ReturnOrder,
          ReturnOrderItem,
          StockOpname,
          StockOpnameItem,
          SupplierBonusProgram,
          SupplierBonusPeriod,
          SupplierBonusPeriodSource,
          SupplierBonusReceipt,
          SupplierBonusReceiptItem,
        ],
        synchronize: false, // Gunakan migration / DDL script
        logging: config.get<string>('NODE_ENV') === 'development',
      }),
    }),
    AuthModule,
    UsersModule,
    MasterDataModule,
    CustomersModule,
    PricingModule,
    AccountingModule,
    InboundModule,
    OutboundModule,
    ReturnsModule,
    OpnameModule,
  ],
})
export class AppModule {}


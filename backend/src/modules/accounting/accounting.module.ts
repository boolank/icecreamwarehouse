import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChartOfAccount } from './entities/chart-of-account.entity';
import { JournalEntry } from './entities/journal-entry.entity';
import { JournalLine } from './entities/journal-line.entity';
import { ExpenseCategory } from './entities/expense-category.entity';
import { OperationalExpense } from './entities/operational-expense.entity';
import { OperationalExpenseAttachment } from './entities/operational-expense-attachment.entity';
import { Loan } from './entities/loan.entity';
import { LoanPayment } from './entities/loan-payment.entity';
import { CoaService } from './coa.service';
import { CoaController } from './coa.controller';
import { JournalEngineService } from './journal-engine.service';
import { AccountingReportsService } from './reports.service';
import { AccountingReportsController } from './reports.controller';
import { ExpensesService } from './expenses.service';
import { ExpensesController } from './expenses.controller';
import { LoansService } from './loans.service';
import { LoansController } from './loans.controller';
import { InventoryStock } from '../inbound/entities/inventory-stock.entity';
import { InventoryTransaction } from '../inbound/entities/inventory-transaction.entity';
import { DataChangeLog } from '../users/entities/data-change-log.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChartOfAccount,
      JournalEntry,
      JournalLine,
      ExpenseCategory,
      OperationalExpense,
      OperationalExpenseAttachment,
      Loan,
      LoanPayment,
      InventoryStock,
      InventoryTransaction,
      DataChangeLog,
    ]),
  ],
  controllers: [
    CoaController,
    AccountingReportsController,
    ExpensesController,
    LoansController,
  ],
  providers: [
    CoaService,
    JournalEngineService,
    AccountingReportsService,
    ExpensesService,
    LoansService,
  ],
  exports: [
    CoaService,
    JournalEngineService,
    AccountingReportsService,
    ExpensesService,
    LoansService,
  ],
})
export class AccountingModule {}

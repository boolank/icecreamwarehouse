import { Controller, Get, Query } from "@nestjs/common";
import { AccountingReportsService } from "./reports.service";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { ReportListQueryDto } from "./dto/report-list-query.dto";

@Controller("accounting/reports")
export class AccountingReportsController {
  constructor(private readonly reportsService: AccountingReportsService) {}

  @Get("general-journal")
  async getGeneralJournal(@Query() query: PaginationQueryDto) {
    return this.reportsService.getGeneralJournal(query);
  }

  @Get("general-ledger")
  async getGeneralLedger(@Query() query: ReportListQueryDto) {
    return this.reportsService.getGeneralLedger(query);
  }

  @Get("trial-balance")
  async getTrialBalance() {
    return this.reportsService.getTrialBalance();
  }

  @Get("income-statement")
  async getIncomeStatement() {
    return this.reportsService.getIncomeStatement();
  }

  @Get("balance-sheet")
  async getBalanceSheet() {
    return this.reportsService.getBalanceSheet();
  }

  @Get("stock-movement")
  async getStockMovement(@Query() query: PaginationQueryDto) {
    return this.reportsService.getStockMovement(query);
  }

  @Get("sales")
  async getSalesReport(@Query() query: ReportListQueryDto) {
    return this.reportsService.getSalesReport(query);
  }

  @Get("executive-summary")
  async getExecutiveSummary(@Query("month") month?: string) {
    return this.reportsService.getExecutiveSummary(month);
  }
}


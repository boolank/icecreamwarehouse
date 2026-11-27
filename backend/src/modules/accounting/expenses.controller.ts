import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ExpensesService } from './expenses.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('accounting')
@UseGuards(JwtAuthGuard)
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  // ----------------------------------------------------
  // KATEGORI PENGELUARAN (MASTER DATA EXPENSE)
  // ----------------------------------------------------
  @Get('expense-accounts')
  async getExpenseAccounts() {
    return this.expensesService.getExpenseAccounts();
  }

  @Get('expense-categories')
  async getAllCategories() {
    return this.expensesService.findAllCategories();
  }

  @Get('expense-categories/:id')
  async getCategoryById(@Param('id') id: string) {
    return this.expensesService.findOneCategory(Number(id));
  }

  @Post('expense-categories')
  async createCategory(@Body() body: any, @CurrentUser('id') userId: number) {
    return this.expensesService.createCategory(body, userId);
  }

  @Put('expense-categories/:id')
  async updateCategory(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentUser('id') userId: number
  ) {
    return this.expensesService.updateCategory(Number(id), body, userId);
  }

  @Delete('expense-categories/:id')
  async deleteCategory(
    @Param('id') id: string,
    @CurrentUser('id') userId: number
  ) {
    return this.expensesService.deleteCategory(Number(id), userId);
  }

  // ----------------------------------------------------
  // TRANSAKSI KAS KELUAR (OPERATIONAL EXPENSES)
  // ----------------------------------------------------
  @Get('expenses/summary')
  async getSummary() {
    return this.expensesService.getExpenseSummary();
  }

  @Get('expenses')
  async getAllExpenses(
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('categoryId') categoryId?: string,
    @Query('paymentMethod') paymentMethod?: string
  ) {
    return this.expensesService.findAllExpenses({
      startDate,
      endDate,
      categoryId: categoryId ? Number(categoryId) : undefined,
      paymentMethod,
    });
  }

  @Post('expenses')
  async createExpense(@Body() body: any, @CurrentUser('id') userId: number) {
    return this.expensesService.createExpense(body, userId);
  }

  @Patch('expenses/:id/post')
  async postExpense(
    @Param('id') id: string,
    @CurrentUser('id') userId: number
  ) {
    return this.expensesService.postExpense(Number(id), userId);
  }
}

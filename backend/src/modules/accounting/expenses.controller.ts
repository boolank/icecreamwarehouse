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
  UseInterceptors,
  UploadedFiles,
  Res,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import * as fs from 'fs';
import { ExpensesService } from './expenses.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ExpenseListQueryDto } from './dto/expense-list-query.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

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
  async getAllCategories(
    @Query() query: PaginationQueryDto,
    @Query('group') group?: string,
  ) {
    return this.expensesService.findAllCategories(query, group);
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
  async getAllExpenses(@Query() query: ExpenseListQueryDto) {
    return this.expensesService.findAllExpenses(query);
  }

  @Post('expenses')
  @UseInterceptors(
    FilesInterceptor('attachments', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async createExpense(
    @Body() body: any,
    @UploadedFiles() files: any[],
    @CurrentUser('id') userId: number,
  ) {
    return this.expensesService.createExpense(body, userId, files || []);
  }

  @Get('expenses/:id/attachments')
  async getExpenseAttachments(@Param('id') id: string) {
    return this.expensesService.getExpenseAttachments(Number(id));
  }

  @Get('expenses/attachments/:attachmentId/file')
  async streamAttachmentFile(
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
  ) {
    const { attachment, absolutePath } =
      await this.expensesService.getAttachmentFile(Number(attachmentId));
    res.setHeader('Content-Type', attachment.mime_type);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${attachment.file_name}"`,
    );
    fs.createReadStream(absolutePath).pipe(res);
  }

  @Patch('expenses/:id/post')
  async postExpense(
    @Param('id') id: string,
    @CurrentUser('id') userId: number
  ) {
    return this.expensesService.postExpense(Number(id), userId);
  }
}

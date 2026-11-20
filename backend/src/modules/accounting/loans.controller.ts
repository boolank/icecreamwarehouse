import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { LoansService, CreateLoanDto, PayInstallmentDto } from './loans.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('accounting/loans')
@UseGuards(JwtAuthGuard)
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Get()
  async getAllLoans() {
    return this.loansService.getAllLoans();
  }

  @Get(':id')
  async getLoanById(@Param('id') id: string) {
    return this.loansService.getLoanById(Number(id));
  }

  @Post()
  async createLoan(
    @Body() body: CreateLoanDto,
    @CurrentUser('id') userId: number
  ) {
    return this.loansService.createLoan(body, userId);
  }

  @Post(':id/pay')
  async payInstallment(
    @Param('id') id: string,
    @Body() body: PayInstallmentDto,
    @CurrentUser('id') userId: number
  ) {
    return this.loansService.payInstallment(Number(id), body, userId);
  }

  @Delete(':id')
  async deleteLoan(@Param('id') id: string) {
    return this.loansService.deleteLoan(Number(id));
  }

  @Delete()
  async resetAllLoans() {
    return this.loansService.resetAllLoans();
  }
}

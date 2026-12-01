import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { CustomersService } from './customers.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get('customer-categories')
  async getCategories() {
    return this.customersService.findAllCategories();
  }

  @Get('customers')
  async getCustomers(
    @Query() query: PaginationQueryDto,
    @Query('category_id') categoryId?: number,
  ) {
    return this.customersService.findAllCustomers(query, categoryId);
  }

  @Get('customers/:id')
  async getCustomer(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.findOneCustomer(id);
  }

  @Post('customers')
  @Roles('ADMIN_SISTEM', 'OPERATOR_OUTBOUND')
  async createCustomer(
    @Body() data: any,
    @CurrentUser('id') userId: number,
  ) {
    return this.customersService.createCustomer(data, userId);
  }

  @Put('customers/:id')
  @Roles('ADMIN_SISTEM', 'OPERATOR_OUTBOUND')
  async updateCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() data: any,
    @CurrentUser('id') userId: number,
  ) {
    return this.customersService.updateCustomer(id, data, userId);
  }

  @Delete('customers/:id')
  @Roles('ADMIN_SISTEM')
  async deleteCustomer(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.customersService.deleteCustomer(id, userId);
  }
}


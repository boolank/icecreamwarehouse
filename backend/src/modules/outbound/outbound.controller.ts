import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Patch,
  UseGuards,
  ParseIntPipe,
  Query,
} from "@nestjs/common";
import { OutboundService } from "./outbound.service";
import { CreateSalesOrderDto } from "./dto/create-sales-order.dto";
import { BreakdownUomDto } from "./dto/breakdown-uom.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";

@Controller("outbound")
@UseGuards(JwtAuthGuard, RolesGuard)
export class OutboundController {
  constructor(private readonly outboundService: OutboundService) {}

  @Post("so")
  @Roles("ADMIN_SISTEM", "STAF_PENJUALAN", "MANAJER_OPERASIONAL")
  async createSalesOrder(
    @Body() dto: CreateSalesOrderDto,
    @CurrentUser() user: any
  ) {
    return this.outboundService.createSalesOrder(dto, user?.userId);
  }

  @Get("so")
  async findAllSalesOrders(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.outboundService.findAllSalesOrders(
      query,
      status,
      query.customerId
    );
  }

  @Get("so/:id")
  async findSalesOrderById(@Param("id", ParseIntPipe) id: number) {
    return this.outboundService.findSalesOrderById(id);
  }

  @Put("so/:id")
  @Roles("ADMIN_SISTEM", "STAF_PENJUALAN", "MANAJER_OPERASIONAL")
  async updateSalesOrder(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: Partial<CreateSalesOrderDto>,
    @CurrentUser() user: any
  ) {
    return this.outboundService.updateSalesOrder(id, dto, user?.userId);
  }

  @Delete("so/:id")
  @Roles("ADMIN_SISTEM", "STAF_PENJUALAN", "MANAJER_OPERASIONAL")
  async deleteSalesOrder(@Param("id", ParseIntPipe) id: number) {
    return this.outboundService.deleteSalesOrder(id);
  }

  @Patch("so/:id/confirm")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async confirmSalesOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.outboundService.confirmSalesOrder(id, user?.userId);
  }

  @Post("so/:id/picking-list")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async generateFefoPickingList(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.outboundService.generateFefoPickingList(id, user?.userId);
  }

  @Get("picking-lists")
  async findAllPickingLists(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.outboundService.findAllPickingLists(query, status);
  }

  @Get("picking")
  async findAllPickingAlias(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.outboundService.findAllPickingLists(query, status);
  }

  @Patch("picking-lists/:id/complete")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async completePicking(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.outboundService.completePicking(id, user?.userId);
  }

  @Get("delivery-orders")
  async findAllDeliveryOrders(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.outboundService.findAllDeliveryOrders(query, status);
  }

  @Post("delivery-orders")
  async createDeliveryOrder(
    @Body() dto: { soId?: number; vehiclePlate?: string; departureTemp?: number; departureTime?: string; notes?: string },
    @CurrentUser() user: any
  ) {
    return this.outboundService.createDeliveryOrder(dto, user?.userId);
  }

  @Get("deliveries")
  async findAllDeliveriesAlias(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.outboundService.findAllDeliveryOrders(query, status);
  }

  @Patch("delivery-orders/:id/status")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL", "PENGEMUDI")
  async updateDeliveryStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: { status?: string; truckTemp?: number; departureTime?: string; deliveredAt?: string; notes?: string },
    @CurrentUser() user: any
  ) {
    return this.outboundService.updateDeliveryStatus(id, dto, user?.userId);
  }

  @Post("breakdown")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async breakdownUom(
    @Body() dto: BreakdownUomDto,
    @CurrentUser() user: any
  ) {
    return this.outboundService.breakdownUom(dto, user?.userId);
  }

  @Post("so/:id/payment")
  @Roles("ADMIN_SISTEM", "STAF_PENJUALAN", "STAF_FINANCE", "MANAJER_OPERASIONAL")
  async recordCustomerPayment(
    @Param("id", ParseIntPipe) id: number,
    @Body()
    dto: {
      paymentDate: string;
      amount: number;
      paymentMethod: "CASH" | "BANK";
      bankAccountCode?: string;
      referenceNo?: string;
      notes?: string;
    },
    @CurrentUser() user: any
  ) {
    return this.outboundService.recordCustomerPayment(id, dto, user?.userId);
  }
}


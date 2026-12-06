import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Patch,
  Query,
  UseGuards,
  ParseIntPipe,
} from "@nestjs/common";
import { InboundService } from "./inbound.service";
import { CreatePoDto } from "./dto/create-po.dto";
import { InboundReceiveDto } from "./dto/inbound-receive.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { SupplierBonusService } from "./supplier-bonus.service";
import {
  CloseSupplierBonusPeriodDto,
  CreateSupplierBonusProgramDto,
  ReceiveSupplierBonusDto,
  SetSupplierBonusProgramStatusDto,
} from "./dto/supplier-bonus.dto";

@Controller("inbound")
@UseGuards(JwtAuthGuard, RolesGuard)
export class InboundController {
  constructor(
    private readonly inboundService: InboundService,
    private readonly supplierBonusService: SupplierBonusService,
  ) {}

  @Post("po")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async createPo(@Body() dto: CreatePoDto, @CurrentUser() user: any) {
    return this.inboundService.createPo(dto, user?.userId);
  }

  @Get("po")
  async findAllPo(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.inboundService.findAllPo(query, status);
  }

  @Get("reports/po-item-summary")
  async getPoItemSummary(
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("supplierId") supplierId?: string
  ) {
    return this.inboundService.getPoItemSummary({
      startDate,
      endDate,
      supplierId,
    });
  }

  @Get("po/:id")
  async findPoById(@Param("id", ParseIntPipe) id: number) {
    return this.inboundService.findPoById(id);
  }

  @Put("po/:id")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async updatePo(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CreatePoDto,
    @CurrentUser() user: any
  ) {
    return this.inboundService.updatePo(id, dto, user?.userId);
  }

  @Delete("po/:id")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async deletePo(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.inboundService.deletePo(id, user?.userId);
  }

  @Patch("po/:id/confirm")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async confirmPo(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: any
  ) {
    return this.inboundService.confirmPo(id, user?.userId);
  }

  @Post("po/:id/payment")
  @Roles("ADMIN_SISTEM", "STAF_FINANCE", "MANAJER_OPERASIONAL")
  async recordSupplierPayment(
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
    return this.inboundService.recordSupplierPayment(id, dto, user?.userId);
  }

  @Post("receive")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async receiveInbound(
    @Body() dto: InboundReceiveDto,
    @CurrentUser() user: any
  ) {
    return this.inboundService.receiveInbound(dto, user?.userId);
  }

  @Post("temperature-logs")
  async logTemperature(
    @Body()
    body: {
      freezerLocationId: number;
      temperatureCelsius: number;
      notes?: string;
    },
    @CurrentUser() user: any
  ) {
    return this.inboundService.logTemperature({
      ...body,
      userId: user?.userId,
    });
  }

  @Get("temperature-logs")
  async getTemperatureLogs(
    @Query() query: PaginationQueryDto,
    @Query("freezerId") freezerId?: string
  ) {
    return this.inboundService.getTemperatureLogs(
      query,
      freezerId ? Number(freezerId) : undefined
    );
  }

  @Get("stocks")
  async getInventoryStocks(@Query() query: PaginationQueryDto) {
    return this.inboundService.getInventoryStocks(query);
  }

  @Get("supplier-bonus/programs")
  async getSupplierBonusPrograms() {
    return this.supplierBonusService.getPrograms();
  }

  @Post("supplier-bonus/programs")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async createSupplierBonusProgram(
    @Body() dto: CreateSupplierBonusProgramDto,
    @CurrentUser() user: any,
  ) {
    return this.supplierBonusService.createProgram(dto, user?.userId);
  }

  @Patch("supplier-bonus/programs/:id/status")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async setSupplierBonusProgramStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SetSupplierBonusProgramStatusDto,
    @CurrentUser() user: any,
  ) {
    return this.supplierBonusService.setProgramStatus(id, dto.isActive, user?.userId);
  }

  @Get("supplier-bonus/periods")
  async getSupplierBonusPeriods(@Query("month") month: string) {
    return this.supplierBonusService.getPeriods(month);
  }

  @Post("supplier-bonus/periods/close")
  @Roles("ADMIN_SISTEM", "MANAJER_OPERASIONAL")
  async closeSupplierBonusPeriod(
    @Body() dto: CloseSupplierBonusPeriodDto,
    @CurrentUser() user: any,
  ) {
    return this.supplierBonusService.closePeriod(dto, user?.userId);
  }

  @Get("supplier-bonus/receipts")
  async getSupplierBonusReceipts(@Query("month") month?: string) {
    return this.supplierBonusService.getReceipts(month);
  }

  @Post("supplier-bonus/receipts")
  @Roles("ADMIN_SISTEM", "STAF_GUDANG", "MANAJER_OPERASIONAL")
  async receiveSupplierBonus(
    @Body() dto: ReceiveSupplierBonusDto,
    @CurrentUser() user: any,
  ) {
    return this.supplierBonusService.receiveBonus(dto, user?.userId);
  }
}


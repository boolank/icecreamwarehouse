import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  ParseIntPipe,
  Query,
} from "@nestjs/common";
import { ReturnsService } from "./returns.service";
import { CreateReturnOrderDto } from "./dto/create-return-order.dto";
import { DisposeReturnOrderDto } from "./dto/dispose-return-order.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";

@Controller("returns")
export class ReturnsController {
  constructor(private readonly returnsService: ReturnsService) {}

  @Post()
  async createCustomerReturn(@Body() dto: CreateReturnOrderDto) {
    return this.returnsService.createCustomerReturn(dto);
  }

  @Get()
  async findAll(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string,
    @Query("returnType") returnType?: string
  ) {
    return this.returnsService.findAll(query, status, returnType);
  }

  @Get("quarantine-stocks")
  async getQuarantineStocks(@Query() query: PaginationQueryDto) {
    return this.returnsService.getQuarantineInventory(query);
  }

  @Get(":id")
  async findOne(@Param("id", ParseIntPipe) id: number) {
    return this.returnsService.findOne(id);
  }

  @Patch(":id/dispose")
  async disposeReturn(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: DisposeReturnOrderDto
  ) {
    return this.returnsService.disposeReturn(id, dto);
  }
}


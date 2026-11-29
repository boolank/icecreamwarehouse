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
import { OpnameService } from "./opname.service";
import { CreateOpnameDto } from "./dto/create-opname.dto";
import { SubmitCountDto } from "./dto/submit-count.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";

@Controller("opname")
export class OpnameController {
  constructor(private readonly opnameService: OpnameService) {}

  @Post()
  async createOpname(@Body() dto: CreateOpnameDto) {
    return this.opnameService.createOpname(dto);
  }

  @Get()
  async findAll(
    @Query() query: PaginationQueryDto,
    @Query("status") status?: string
  ) {
    return this.opnameService.findAll(query, status);
  }

  @Get(":id")
  async findOne(@Param("id", ParseIntPipe) id: number) {
    return this.opnameService.findOne(id);
  }

  @Patch(":id/count")
  async submitCount(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SubmitCountDto
  ) {
    return this.opnameService.submitCount(id, dto);
  }

  @Patch(":id/approve")
  async approveAndPost(@Param("id", ParseIntPipe) id: number) {
    return this.opnameService.approveAndPost(id);
  }
}


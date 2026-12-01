import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  IsBoolean,
  MaxLength,
  MinLength,
  Min,
  ValidateNested,
  IsArray,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateSupplierBonusProgramDto {
  @IsInt()
  @Min(1)
  supplierId: number;

  @IsInt()
  @Min(1)
  targetPurchaseQuantityDus: number;

  @IsInt()
  @Min(1)
  bonusQuantityDus: number;

  @IsDateString()
  effectiveFrom: string;

  @IsOptional()
  @IsDateString()
  effectiveTo?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class SetSupplierBonusProgramStatusDto {
  @IsBoolean()
  isActive: boolean;
}

export class CloseSupplierBonusPeriodDto {
  @IsInt()
  @Min(1)
  programId: number;

  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  periodMonth: string;

}

export class SupplierBonusReceiptItemDto {
  @IsInt()
  @Min(1)
  productId: number;

  @IsInt()
  @Min(1)
  inputQuantity: number;

  @IsInt()
  @Min(1)
  inputUomId: number;

  @IsString()
  @MinLength(1)
  @MaxLength(50)
  batchNumber: string;

  @IsOptional()
  @IsDateString()
  productionDate?: string;

  @IsDateString()
  expiredDate: string;

  @IsInt()
  @Min(1)
  freezerLocationId: number;

  @IsNumber()
  @Min(0.000001)
  referenceUnitCost: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReceiveSupplierBonusDto {
  @IsInt()
  @Min(1)
  periodId: number;

  @IsOptional()
  @IsDateString()
  receivedDate?: string;

  @IsNumber()
  truckTemperature: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierBonusReceiptItemDto)
  items: SupplierBonusReceiptItemDto[];
}

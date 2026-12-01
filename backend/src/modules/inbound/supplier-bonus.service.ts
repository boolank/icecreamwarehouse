import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { randomBytes } from "crypto";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, EntityManager, In, Repository } from "typeorm";
import { FreezerLocation } from "../master-data/entities/freezer-location.entity";
import { Product } from "../master-data/entities/product.entity";
import { ProductUom } from "../master-data/entities/product-uom.entity";
import { Supplier } from "../master-data/entities/supplier.entity";
import { ReturnOrder } from "../returns/entities/return-order.entity";
import { InventoryStock } from "./entities/inventory-stock.entity";
import { InventoryTransaction } from "./entities/inventory-transaction.entity";
import { ProductBatch } from "./entities/product-batch.entity";
import { SupplierBonusPeriodSource } from "./entities/supplier-bonus-period-source.entity";
import { SupplierBonusPeriod } from "./entities/supplier-bonus-period.entity";
import { SupplierBonusProgram } from "./entities/supplier-bonus-program.entity";
import { SupplierBonusReceiptItem } from "./entities/supplier-bonus-receipt-item.entity";
import { SupplierBonusReceipt } from "./entities/supplier-bonus-receipt.entity";
import {
  CloseSupplierBonusPeriodDto,
  CreateSupplierBonusProgramDto,
  ReceiveSupplierBonusDto,
  SupplierBonusReceiptItemDto,
} from "./dto/supplier-bonus.dto";
import {
  calculateAllocatedBonusCostFromReferenceValue,
  calculateBonusEntitlement,
  calculateEligiblePurchaseQuantityDus,
  calculateEligiblePurchaseValue,
  convertBaseQuantityToDus,
  roundCurrency,
} from "./supplier-bonus-calculations";
import { JournalEngineService } from "../accounting/journal-engine.service";

interface MonthRange {
  start: string;
  end: string;
  month: string;
}

interface EligibleSource {
  inventoryTransactionId: number;
  batchId: number;
  productId: number;
  eligibleQuantityBaseUom: number;
  eligibleCost: number;
  originalUnitCost: number;
}

interface EligibleSnapshot {
  sources: EligibleSource[];
  eligiblePurchaseQuantityDus: number;
  eligiblePurchaseValue: number;
}

interface ValidatedBonusItem extends SupplierBonusReceiptItemDto {
  product: Product;
  uom: ProductUom;
  freezer: FreezerLocation;
  quantityBaseUom: number;
  quantityDus: number;
}

interface BatchAllocation {
  batch: ProductBatch;
  eligibleQuantityBaseUom: number;
  eligibleCost: number;
  originalUnitCost: number;
  currentQuantityBaseUom: number;
}

@Injectable()
export class SupplierBonusService {
  constructor(
    @InjectRepository(SupplierBonusProgram)
    private readonly programRepo: Repository<SupplierBonusProgram>,
    @InjectRepository(SupplierBonusPeriod)
    private readonly periodRepo: Repository<SupplierBonusPeriod>,
    @InjectRepository(SupplierBonusReceipt)
    private readonly receiptRepo: Repository<SupplierBonusReceipt>,
    @InjectRepository(InventoryTransaction)
    private readonly transactionRepo: Repository<InventoryTransaction>,
    @InjectRepository(ProductBatch)
    private readonly batchRepo: Repository<ProductBatch>,
    @InjectRepository(ProductUom)
    private readonly uomRepo: Repository<ProductUom>,
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    @InjectRepository(Supplier)
    private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(ReturnOrder)
    private readonly returnRepo: Repository<ReturnOrder>,
    private readonly journalEngine: JournalEngineService,
    private readonly dataSource: DataSource,
  ) {}

  async getPrograms(): Promise<SupplierBonusProgram[]> {
    return this.programRepo.find({
      order: { supplierId: "ASC", effectiveFrom: "DESC", id: "DESC" },
    });
  }

  async createProgram(
    dto: CreateSupplierBonusProgramDto,
    userId?: number,
  ): Promise<SupplierBonusProgram> {
    const supplier = await this.supplierRepo.findOne({
      where: { id: dto.supplierId },
    });

    if (!supplier || !supplier.is_active || supplier.is_deleted) {
      throw new NotFoundException("Supplier aktif tidak ditemukan.");
    }

    if (
      dto.effectiveTo &&
      new Date(dto.effectiveTo).getTime() < new Date(dto.effectiveFrom).getTime()
    ) {
      throw new BadRequestException("Tanggal akhir program tidak boleh sebelum tanggal mulai.");
    }

    const existingPrograms = await this.programRepo.find({
      where: {
        supplierId: supplier.id,
        isActive: true,
      },
    });
    const newStart = dto.effectiveFrom;
    const newEnd = dto.effectiveTo || "9999-12-31";
    const overlaps = existingPrograms.some((program) => {
      const currentEnd = program.effectiveTo || "9999-12-31";
      return newStart <= currentEnd && program.effectiveFrom <= newEnd;
    });
    if (overlaps) {
      throw new ConflictException(
        "Sudah ada program bonus aktif untuk supplier ini pada tanggal yang tumpang tindih.",
      );
    }

    const program = this.programRepo.create({
      supplierId: supplier.id,
      targetPurchaseQuantityDus: dto.targetPurchaseQuantityDus,
      bonusQuantityDus: dto.bonusQuantityDus,
      effectiveFrom: dto.effectiveFrom,
      effectiveTo: dto.effectiveTo || null,
      isActive: true,
      notes: dto.notes || null,
      createdBy: userId || null,
      updatedBy: userId || null,
    });

    return this.programRepo.save(program);
  }

  async setProgramStatus(
    id: number,
    isActive: boolean,
    userId?: number,
  ): Promise<SupplierBonusProgram> {
    if (typeof isActive !== "boolean") {
      throw new BadRequestException("Status aktif program wajib berupa boolean.");
    }

    const program = await this.programRepo.findOne({ where: { id } });
    if (!program) {
      throw new NotFoundException(`Program bonus supplier ${id} tidak ditemukan.`);
    }

    program.isActive = isActive;
    program.updatedBy = userId || null;
    return this.programRepo.save(program);
  }

  async getPeriods(month: string) {
    const range = this.getMonthRange(month);
    const programs = await this.programRepo.find({
      order: { supplierId: "ASC", id: "ASC" },
    });
    const summaries = [];

    for (const program of programs) {
      if (!this.programCoversMonth(program, range)) continue;

      const period = await this.periodRepo.findOne({
        where: { programId: program.id, periodStart: range.start },
      });
      if (!program.isActive && !period) continue;
      if (period) {
        const remaining = Math.max(
          0,
          Number(period.bonusQuantityDus) - Number(period.receivedQuantityDus),
        );
        summaries.push({
          periodId: period.id,
          program,
          month: range.month,
          eligiblePurchaseValue: Number(period.eligiblePurchaseValue),
          eligiblePurchaseQuantityDus: Number(period.eligiblePurchaseQuantityDus),
          bonusQuantityDus: Number(period.bonusQuantityDus),
          receivedQuantityDus: Number(period.receivedQuantityDus),
          remainingQuantityDus: remaining,
          totalAllocatedBonusCost: this.getFullAllocatedCost(period),
          allocatedBonusCost: Number(period.allocatedBonusCost),
          status: period.status,
          canClose: false,
        });
        continue;
      }

      const snapshot = await this.buildEligibleSnapshot(program, range);
      const entitlement = this.getEntitlement(
        program,
        snapshot.eligiblePurchaseQuantityDus,
      );

      summaries.push({
        periodId: null,
        program,
        month: range.month,
        eligiblePurchaseValue: snapshot.eligiblePurchaseValue,
        eligiblePurchaseQuantityDus: snapshot.eligiblePurchaseQuantityDus,
        bonusQuantityDus: entitlement.bonusQuantityDus,
        receivedQuantityDus: 0,
        remainingQuantityDus: entitlement.bonusQuantityDus,
        totalAllocatedBonusCost: 0,
        allocatedBonusCost: 0,
        status: "OPEN",
        canClose: this.isMonthEnded(range),
      });
    }

    return summaries;
  }

  async closePeriod(
    dto: CloseSupplierBonusPeriodDto,
    userId?: number,
  ): Promise<SupplierBonusPeriod> {
    const range = this.getMonthRange(dto.periodMonth);
    if (!this.isMonthEnded(range)) {
      throw new BadRequestException(
        "Periode bonus hanya dapat difinalisasi setelah bulan berakhir.",
      );
    }

    const program = await this.programRepo.findOne({ where: { id: dto.programId } });
    if (!program) {
      throw new NotFoundException(`Program bonus supplier ${dto.programId} tidak ditemukan.`);
    }
    if (!program.isActive) {
      throw new BadRequestException(
        "Program bonus nonaktif tidak dapat difinalisasi. Aktifkan kembali untuk menutup periodenya.",
      );
    }
    if (!this.programCoversMonth(program, range)) {
      throw new BadRequestException("Program bonus tidak berlaku untuk bulan yang dipilih.");
    }

    const existing = await this.periodRepo.findOne({
      where: { programId: program.id, periodStart: range.start },
    });
    if (existing) {
      throw new ConflictException("Periode program bonus ini sudah difinalisasi.");
    }

    const snapshot = await this.buildEligibleSnapshot(program, range);
    const entitlement = this.getEntitlement(
      program,
      snapshot.eligiblePurchaseQuantityDus,
    );

    if (
      entitlement.bonusQuantityDus > 0 &&
      snapshot.eligiblePurchaseValue <= 0
    ) {
      throw new UnprocessableEntityException(
        "Periode tidak dapat difinalisasi karena biaya pembelian eligible belum tersedia.",
      );
    }

    if (entitlement.bonusQuantityDus > 0) {
      await this.validateSourceBatchCosts(snapshot.sources);
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      const period = runner.manager.create(SupplierBonusPeriod, {
        programId: program.id,
        periodStart: range.start,
        eligiblePurchaseValue: snapshot.eligiblePurchaseValue,
        eligiblePurchaseQuantityDus: snapshot.eligiblePurchaseQuantityDus,
        bonusQuantityDus: entitlement.bonusQuantityDus,
        bonusReferenceValue: 0,
        allocatedBonusCost: 0,
        receivedQuantityDus: 0,
        status: "CLOSED",
        closedAt: new Date(),
        closedBy: userId || null,
      });
      const savedPeriod = await runner.manager.save(period);

      if (entitlement.bonusQuantityDus > 0) {
        const sources = snapshot.sources.map(({ productId: _productId, ...source }) =>
          runner.manager.create(SupplierBonusPeriodSource, {
            ...source,
            periodId: savedPeriod.id,
          }),
        );
        await runner.manager.save(sources);
      }

      await runner.commitTransaction();
      return savedPeriod;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  async getReceipts(month?: string) {
    const query = this.receiptRepo
      .createQueryBuilder("receipt")
      .leftJoinAndSelect("receipt.period", "period")
      .leftJoinAndSelect("period.program", "program")
      .leftJoinAndSelect("program.supplier", "supplier")
      .leftJoinAndSelect("receipt.items", "items")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.batch", "batch")
      .leftJoinAndSelect("items.freezerLocation", "freezer")
      .orderBy("receipt.receivedDate", "DESC")
      .addOrderBy("receipt.id", "DESC");

    if (month) {
      const range = this.getMonthRange(month);
      query
        .andWhere("receipt.receivedDate >= :start", { start: range.start })
        .andWhere("receipt.receivedDate < :end", { end: range.end });
    }

    return query.getMany();
  }

  async receiveBonus(
    dto: ReceiveSupplierBonusDto,
    userId?: number,
  ): Promise<SupplierBonusReceipt> {
    if (dto.truckTemperature > -18) {
      throw new UnprocessableEntityException(
        `QC ditolak: suhu truk ${dto.truckTemperature}°C harus maksimal -18°C.`,
      );
    }
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException("Minimal satu batch bonus harus dicatat.");
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      const period = await runner.manager.findOne(SupplierBonusPeriod, {
        where: { id: dto.periodId },
        lock: { mode: "pessimistic_write" },
      });
      if (!period) {
        throw new NotFoundException(`Periode bonus ${dto.periodId} tidak ditemukan.`);
      }

      const program = await runner.manager.findOne(SupplierBonusProgram, {
        where: { id: period.programId },
      });
      if (!program) {
        throw new NotFoundException("Program bonus untuk periode ini tidak ditemukan.");
      }
      if (period.bonusQuantityDus <= 0) {
        throw new BadRequestException("Periode ini tidak memiliki hak bonus yang dapat diterima.");
      }

      const periodSources = await runner.manager.find(SupplierBonusPeriodSource, {
        where: { periodId: period.id },
        relations: ["batch"],
      });
      if (periodSources.length === 0) {
        throw new UnprocessableEntityException(
          "Periode bonus tidak memiliki sumber pembelian yang dapat dialokasikan.",
        );
      }

      const supplier = await runner.manager.findOne(Supplier, {
        where: { id: program.supplierId },
      });
      if (!supplier) {
        throw new NotFoundException("Supplier program tidak ditemukan.");
      }

      const receiptDate =
        dto.receivedDate || new Date().toISOString().slice(0, 10);
      const today = new Date().toISOString().slice(0, 10);
      if (receiptDate > today) {
        throw new BadRequestException("Tanggal penerimaan bonus tidak boleh di masa depan.");
      }

      const productIds = [...new Set(dto.items.map((item) => item.productId))];
      const dusFactors = await this.getDusConversionFactors(
        productIds,
        runner.manager,
      );
      const validatedItems: ValidatedBonusItem[] = [];
      let totalReceivedDus = 0;
      for (const item of dto.items) {
        const product = await runner.manager.findOne(Product, {
          where: { id: item.productId },
        });
        if (!product || !product.is_active || product.is_deleted) {
          throw new NotFoundException(
            `Produk bonus ${item.productId} aktif tidak ditemukan.`,
          );
        }
        const uom = await runner.manager.findOne(ProductUom, {
          where: { id: item.inputUomId },
        });
        this.assertProductUom(uom, product.id, "UOM penerimaan");

        const freezer = await runner.manager.findOne(FreezerLocation, {
          where: { id: item.freezerLocationId },
        });
        if (!freezer || !freezer.is_active || freezer.is_deleted || freezer.is_quarantine) {
          throw new BadRequestException(
            `Lokasi freezer ${item.freezerLocationId} tidak aktif atau berstatus karantina.`,
          );
        }
        if (item.expiredDate < receiptDate) {
          throw new BadRequestException(
            `Tanggal kedaluwarsa batch ${item.batchNumber} sudah lewat.`,
          );
        }
        if (item.productionDate && item.productionDate > item.expiredDate) {
          throw new BadRequestException(
            `Tanggal produksi batch ${item.batchNumber} tidak boleh setelah tanggal kedaluwarsa.`,
          );
        }

        const quantityBaseUom =
          item.inputQuantity * Number(uom.conversion_factor || 1);
        if (!Number.isInteger(quantityBaseUom) || quantityBaseUom <= 0) {
          throw new BadRequestException(
            `Kuantitas batch ${item.batchNumber} tidak valid setelah konversi UOM.`,
          );
        }
        const quantityDus = convertBaseQuantityToDus(
          quantityBaseUom,
          dusFactors.get(product.id)!,
        );
        if (quantityDus <= 0) {
          throw new BadRequestException(
            `Kuantitas batch ${item.batchNumber} tidak menghasilkan kuantitas DUS yang valid.`,
          );
        }
        if (!Number.isFinite(item.referenceUnitCost) || item.referenceUnitCost <= 0) {
          throw new BadRequestException(
            `Biaya referensi produk ${product.name} harus lebih dari nol.`,
          );
        }
        totalReceivedDus += quantityDus;
        validatedItems.push({
          ...item,
          product,
          uom,
          freezer,
          quantityBaseUom,
          quantityDus,
        });
      }

      totalReceivedDus =
        Math.round((totalReceivedDus + Number.EPSILON) * 1_000_000) /
        1_000_000;
      const remaining =
        Math.round(
          (Number(period.bonusQuantityDus) -
            Number(period.receivedQuantityDus) +
            Number.EPSILON) *
            1_000_000,
        ) / 1_000_000;
      if (totalReceivedDus > remaining) {
        throw new UnprocessableEntityException(
          `Kuantitas penerimaan ${totalReceivedDus} Dus melebihi sisa hak bonus ${remaining} Dus.`,
        );
      }

      const itemReferenceValues = validatedItems.map(
        (item) => item.referenceUnitCost * item.quantityBaseUom,
      );
      const cumulativeBonusReferenceValue =
        Number(period.bonusReferenceValue) +
        itemReferenceValues.reduce((total, value) => total + value, 0);
      const cumulativeBonusCost = calculateAllocatedBonusCostFromReferenceValue(
        Number(period.eligiblePurchaseValue),
        cumulativeBonusReferenceValue,
      );
      const receiptAllocatedCost = roundCurrency(
        cumulativeBonusCost - Number(period.allocatedBonusCost),
      );
      if (receiptAllocatedCost <= 0) {
        throw new UnprocessableEntityException(
          "Nilai alokasi penerimaan bonus harus lebih dari nol.",
        );
      }

      const allocations = await this.buildBatchAllocations(
        runner,
        period,
        periodSources,
        program,
      );
      const sourceCost = allocations.reduce(
        (total, allocation) => total + allocation.eligibleCost,
        0,
      );
      if (sourceCost <= 0) {
        throw new UnprocessableEntityException("Biaya batch eligible tidak valid.");
      }

      const cumulativeSourceReductions = allocateCurrency(
        cumulativeBonusCost,
        allocations.map((allocation) => allocation.eligibleCost),
      );
      const previousSourceReductions = allocateCurrency(
        Number(period.allocatedBonusCost),
        allocations.map((allocation) => allocation.eligibleCost),
      );

      let inventoryCostReduction = 0;
      let cogsCostReduction = 0;
      for (let index = 0; index < allocations.length; index += 1) {
        const allocation = allocations[index];
        const oldUnitCost = Number(allocation.batch.costPricePerBaseUom);
        const cumulativeDiscount = cumulativeSourceReductions[index];
        const previousDiscount = previousSourceReductions[index];
        const expectedOldUnitCost = roundUnitCost(
          allocation.originalUnitCost -
            previousDiscount / allocation.eligibleQuantityBaseUom,
        );
        if (Math.abs(oldUnitCost - expectedOldUnitCost) > 0.02) {
          throw new UnprocessableEntityException(
            `Biaya batch ${allocation.batch.batchNumber} berubah di luar alokasi bonus; perlu rekonsiliasi sebelum menerima bonus.`,
          );
        }

        const newUnitCost = roundUnitCost(
          allocation.originalUnitCost -
            cumulativeDiscount / allocation.eligibleQuantityBaseUom,
        );
        if (newUnitCost < 0) {
          throw new UnprocessableEntityException(
            `Alokasi bonus membuat biaya batch ${allocation.batch.batchNumber} negatif.`,
          );
        }

        const stockReduction = roundCurrency(
          (oldUnitCost - newUnitCost) *
            allocation.currentQuantityBaseUom,
        );
        const batchReduction = roundCurrency(
          cumulativeDiscount - previousDiscount,
        );
        const cogsReduction = roundCurrency(batchReduction - stockReduction);
        if (stockReduction < 0 || cogsReduction < 0) {
          throw new UnprocessableEntityException(
            `Pembulatan biaya batch ${allocation.batch.batchNumber} menghasilkan alokasi yang tidak valid.`,
          );
        }

        allocation.batch.costPricePerBaseUom = newUnitCost;
        await runner.manager.save(allocation.batch);
        inventoryCostReduction += stockReduction;
        cogsCostReduction += cogsReduction;
      }

      const receiptNumber = await this.generateReceiptNumber(runner);
      const receipt = runner.manager.create(SupplierBonusReceipt, {
        receiptNumber,
        periodId: period.id,
        receivedDate: receiptDate,
        truckTemperature: dto.truckTemperature,
        allocatedCost: receiptAllocatedCost,
        notes: dto.notes || null,
        createdBy: userId || null,
      });
      const savedReceipt = await runner.manager.save(receipt);

      const receiptItems: SupplierBonusReceiptItem[] = [];
      const itemCosts = allocateCurrency(
        receiptAllocatedCost,
        itemReferenceValues,
      );
      for (let index = 0; index < validatedItems.length; index += 1) {
        const item = validatedItems[index];
        const itemCost = itemCosts[index];
        const itemUnitCost = roundUnitCost(
          itemCost / item.quantityBaseUom,
        );

        let batch = await runner.manager.findOne(ProductBatch, {
          where: {
            productId: item.product.id,
            batchNumber: item.batchNumber,
          },
        });
        if (!batch) {
          batch = runner.manager.create(ProductBatch, {
            productId: item.product.id,
            supplierId: program.supplierId,
            batchNumber: item.batchNumber,
            productionDate: item.productionDate || null,
            expiredDate: item.expiredDate,
            costPricePerBaseUom: itemUnitCost,
            isActive: true,
            createdBy: userId || null,
          });
          batch = await runner.manager.save(batch);
        } else if (
          Math.abs(Number(batch.costPricePerBaseUom) - itemUnitCost) > 0.000001 ||
          batch.supplierId !== program.supplierId ||
          batch.expiredDate !== item.expiredDate ||
          (item.productionDate && batch.productionDate !== item.productionDate)
        ) {
          throw new ConflictException(
            `Batch ${item.batchNumber} sudah ada dengan biaya berbeda. Gunakan nomor batch yang dapat dibedakan.`,
          );
        }

        let stock = await runner.manager.findOne(InventoryStock, {
          where: {
            productId: item.product.id,
            batchId: batch.id,
            freezerLocationId: item.freezerLocationId,
          },
        });
        if (!stock) {
          stock = runner.manager.create(InventoryStock, {
            productId: item.product.id,
            batchId: batch.id,
            freezerLocationId: item.freezerLocationId,
            quantityInBaseUom: item.quantityBaseUom,
            updatedBy: userId || null,
          });
        } else {
          stock.quantityInBaseUom =
            Number(stock.quantityInBaseUom) + item.quantityBaseUom;
          stock.updatedBy = userId || null;
        }
        await runner.manager.save(stock);

        const transaction = runner.manager.create(InventoryTransaction, {
          transactionCode: `TRX-BN-${randomBytes(8).toString("hex")}`,
          transactionType: "SUPPLIER_BONUS",
          referenceDoc: receiptNumber,
          productId: item.product.id,
          batchId: batch.id,
          freezerLocationId: item.freezerLocationId,
          supplierId: program.supplierId,
          inputQuantity: item.inputQuantity,
          inputUomId: item.inputUomId,
          qtyInBaseUom: item.quantityBaseUom,
          unitCost: itemUnitCost,
          unitPrice: null,
          totalCost: itemCost,
          totalAmount: null,
          tempCheck: dto.truckTemperature,
          notes: item.notes || `Penerimaan bonus supplier ${receiptNumber}`,
          createdBy: userId || null,
        });
        await runner.manager.save(transaction);

        const receiptItem = runner.manager.create(SupplierBonusReceiptItem, {
          receiptId: savedReceipt.id,
          productId: item.product.id,
          batchId: batch.id,
          freezerLocationId: item.freezerLocationId,
          inputQuantity: item.inputQuantity,
          inputUomId: item.inputUomId,
          quantityBaseUom: item.quantityBaseUom,
          unitCost: itemUnitCost,
          totalCost: itemCost,
          referenceUnitCost: item.referenceUnitCost,
          notes: item.notes || null,
        });
        receiptItems.push(receiptItem);
      }
      await runner.manager.save(receiptItems);

      const journal = await this.journalEngine.createSupplierBonusAllocationJournal({
        receiptNumber,
        supplierName: supplier.name,
        transactionDate: receiptDate,
        totalCost: receiptAllocatedCost,
        inventoryCostReduction: roundCurrency(inventoryCostReduction),
        cogsCostReduction: roundCurrency(cogsCostReduction),
        userId,
        queryRunner: runner,
      });

      savedReceipt.journalId = journal.id;
      savedReceipt.items = receiptItems;
      await runner.manager.save(savedReceipt);

      const cumulativeReceivedDus =
        Math.round(
          (Number(period.receivedQuantityDus) +
            totalReceivedDus +
            Number.EPSILON) *
            1_000_000,
        ) / 1_000_000;
      period.receivedQuantityDus =
        cumulativeReceivedDus;
      period.bonusReferenceValue =
        Math.round((cumulativeBonusReferenceValue + Number.EPSILON) * 1_000_000) /
        1_000_000;
      period.allocatedBonusCost = cumulativeBonusCost;
      period.status =
        cumulativeReceivedDus >= Number(period.bonusQuantityDus)
          ? "RECEIVED"
          : "PARTIAL";
      await runner.manager.save(period);

      await runner.commitTransaction();
      return savedReceipt;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  private assertProductUom(
    uom: ProductUom | null,
    productId: number,
    label: string,
  ): asserts uom is ProductUom {
    if (!uom || uom.product_id !== productId || !uom.is_active) {
      throw new BadRequestException(`${label} tidak aktif atau bukan milik produk terpilih.`);
    }
    if (
      !Number.isInteger(Number(uom.conversion_factor)) ||
      Number(uom.conversion_factor) <= 0
    ) {
      throw new BadRequestException(`${label} memiliki faktor konversi yang tidak valid.`);
    }
  }

  private getMonthRange(month: string): MonthRange {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) {
      throw new BadRequestException("Bulan wajib menggunakan format YYYY-MM.");
    }
    const [year, monthNumber] = month.split("-").map(Number);
    const nextMonth = new Date(Date.UTC(year, monthNumber, 1))
      .toISOString()
      .slice(0, 10);
    return {
      month,
      start: `${month}-01`,
      end: nextMonth,
    };
  }

  private isMonthEnded(range: MonthRange): boolean {
    const currentMonth = new Date().toISOString().slice(0, 7);
    return range.month < currentMonth;
  }

  private programCoversMonth(
    program: SupplierBonusProgram,
    range: MonthRange,
  ): boolean {
    const monthEnd = new Date(`${range.end}T00:00:00Z`);
    monthEnd.setUTCDate(monthEnd.getUTCDate() - 1);
    const monthEndString = monthEnd.toISOString().slice(0, 10);
    return (
      program.effectiveFrom <= monthEndString &&
      (!program.effectiveTo || program.effectiveTo >= range.start)
    );
  }

  private getEntitlement(
    program: SupplierBonusProgram,
    eligiblePurchaseQuantityDus: number,
  ) {
    return {
      bonusQuantityDus: calculateBonusEntitlement(
        eligiblePurchaseQuantityDus,
        Number(program.targetPurchaseQuantityDus),
        Number(program.bonusQuantityDus),
      ),
    };
  }

  private getFullAllocatedCost(period: SupplierBonusPeriod): number {
    const referenceValue = Number(period.bonusReferenceValue);
    if (referenceValue <= 0) {
      return 0;
    }

    return calculateAllocatedBonusCostFromReferenceValue(
      Number(period.eligiblePurchaseValue),
      referenceValue,
    );
  }

  private async getDusConversionFactors(
    productIds: number[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<number, number>> {
    if (productIds.length === 0) return new Map();

    const uoms = await manager
      .getRepository(ProductUom)
      .createQueryBuilder("uom")
      .where("uom.product_id IN (:...productIds)", { productIds })
      .andWhere("UPPER(TRIM(uom.uom_name)) = 'DUS'")
      .andWhere("uom.is_active = TRUE")
      .getMany();
    const factors = new Map<number, number>();
    for (const uom of uoms) {
      const factor = Number(uom.conversion_factor);
      if (!Number.isInteger(factor) || factor <= 0) {
        throw new UnprocessableEntityException(
          `Faktor konversi DUS untuk produk ${uom.product_id} tidak valid.`,
        );
      }
      const current = factors.get(uom.product_id);
      if (current !== undefined && current !== factor) {
        throw new UnprocessableEntityException(
          `Produk ${uom.product_id} memiliki lebih dari satu faktor konversi DUS yang aktif.`,
        );
      }
      factors.set(uom.product_id, factor);
    }

    const missingProductId = productIds.find((productId) => !factors.has(productId));
    if (missingProductId !== undefined) {
      throw new UnprocessableEntityException(
        `Produk ${missingProductId} belum memiliki UOM DUS aktif; kuantitas pembelian lintas SKU tidak dapat dikonversi.`,
      );
    }
    return factors;
  }

  private async buildEligibleSnapshot(
    program: SupplierBonusProgram,
    range: MonthRange,
  ): Promise<EligibleSnapshot> {
    const inboundTransactions = await this.transactionRepo
      .createQueryBuilder("transaction")
      .leftJoinAndSelect("transaction.batch", "batch")
      .where("transaction.transactionType = :type", { type: "INBOUND" })
      .andWhere("transaction.supplierId = :supplierId", {
        supplierId: program.supplierId,
      })
      .andWhere("transaction.createdAt >= :start", { start: range.start })
      .andWhere("transaction.createdAt < :end", { end: range.end })
      .orderBy("transaction.createdAt", "ASC")
      .addOrderBy("transaction.id", "ASC")
      .getMany();

    const claims = await this.returnRepo
      .createQueryBuilder("returnOrder")
      .leftJoinAndSelect("returnOrder.items", "item")
      .where("returnOrder.supplierId = :supplierId", {
        supplierId: program.supplierId,
      })
      .andWhere("returnOrder.returnType = :returnType", {
        returnType: "SUPPLIER_CLAIM",
      })
      .andWhere("returnOrder.status = :status", {
        status: "APPROVED_CLAIM",
      })
      .andWhere("returnOrder.disposition = :disposition", {
        disposition: "RETURN_TO_SUPPLIER",
      })
      .andWhere("returnOrder.returnDate >= :start", { start: range.start })
      .andWhere("returnOrder.returnDate < :end", { end: range.end })
      .getMany();

    const productIds = [
      ...new Set([
        ...inboundTransactions.map((transaction) => transaction.productId),
        ...claims.flatMap((claim) =>
          (claim.items || []).map((item) => item.productId),
        ),
      ]),
    ];
    const dusFactors = await this.getDusConversionFactors(productIds);
    const returnsByBatch = new Map<number, number>();
    const inboundQuantityByBatch = new Map<number, number>();
    for (const transaction of inboundTransactions) {
      if (!transaction.batchId) continue;
      inboundQuantityByBatch.set(
        transaction.batchId,
        (inboundQuantityByBatch.get(transaction.batchId) || 0) +
          Number(transaction.qtyInBaseUom || 0),
      );
    }

    let returnsOutsideEligibleSourcesValue = 0;
    let returnsOutsideEligibleSourcesDus = 0;
    for (const claim of claims) {
      for (const item of claim.items || []) {
        const quantity = Number(item.returnQtyBaseUom);
        const totalCost = Number(item.totalCost);
        const unitCost = Number(
          item.unitCost ?? (quantity > 0 ? totalCost / quantity : NaN),
        );
        if (
          !Number.isInteger(quantity) ||
          quantity <= 0 ||
          !Number.isFinite(totalCost) ||
          totalCost < 0 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0
        ) {
          throw new UnprocessableEntityException(
            `Nilai kuantitas atau biaya retur ${claim.returnNumber} tidak valid.`,
          );
        }
        const previousReturns = returnsByBatch.get(item.batchId) || 0;
        const availableInbound =
          inboundQuantityByBatch.get(item.batchId) || 0;
        const eligibleReturnQuantity = Math.min(
          quantity,
          Math.max(availableInbound - previousReturns, 0),
        );
        const outsideEligibleQuantity = quantity - eligibleReturnQuantity;
        if (outsideEligibleQuantity > 0) {
          returnsOutsideEligibleSourcesValue +=
            unitCost * outsideEligibleQuantity;
          returnsOutsideEligibleSourcesDus +=
            convertBaseQuantityToDus(
              outsideEligibleQuantity,
              dusFactors.get(item.productId)!,
            );
        }
        returnsByBatch.set(
          item.batchId,
          previousReturns + eligibleReturnQuantity,
        );
      }
    }

    const transactionsByBatch = new Map<number, InventoryTransaction[]>();
    for (const transaction of inboundTransactions) {
      if (!transaction.batchId) {
        throw new UnprocessableEntityException(
          `Inbound ${transaction.referenceDoc || transaction.id} tidak memiliki batch; periode bonus tidak dapat dinilai.`,
        );
      }
      const rows = transactionsByBatch.get(transaction.batchId) || [];
      rows.push(transaction);
      transactionsByBatch.set(transaction.batchId, rows);
    }

    const sources: EligibleSource[] = [];
    for (const [batchId, transactions] of transactionsByBatch.entries()) {
      let returnQty = returnsByBatch.get(batchId) || 0;
      for (const transaction of [...transactions].reverse()) {
        const receivedQty = Number(transaction.qtyInBaseUom || 0);
        const unitCost = Number(
          transaction.unitCost ??
            (receivedQty > 0
              ? Number(transaction.totalCost || 0) / receivedQty
              : 0),
        );
        if (
          !Number.isInteger(receivedQty) ||
          receivedQty <= 0 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0
        ) {
          throw new UnprocessableEntityException(
            `Nilai kuantitas atau biaya inbound ${transaction.referenceDoc || transaction.id} tidak valid.`,
          );
        }

        const returnedFromTransaction = Math.min(returnQty, receivedQty);
        returnQty -= returnedFromTransaction;
        const eligibleQty = receivedQty - returnedFromTransaction;
        if (eligibleQty <= 0) continue;
        const eligibleCost = roundCurrency(unitCost * eligibleQty);
        sources.push({
          inventoryTransactionId: Number(transaction.id),
          batchId,
          productId: transaction.productId,
          eligibleQuantityBaseUom: eligibleQty,
          eligibleCost,
          originalUnitCost: unitCost,
        });
      }
    }

    const eligiblePurchaseValue = calculateEligiblePurchaseValue(
      sources.map((source) => source.eligibleCost),
      returnsOutsideEligibleSourcesValue,
    );
    const eligiblePurchaseQuantityDus =
      calculateEligiblePurchaseQuantityDus(
        sources.map(
          (source) =>
            convertBaseQuantityToDus(
              source.eligibleQuantityBaseUom,
              dusFactors.get(source.productId)!,
            ),
        ),
        returnsOutsideEligibleSourcesDus,
      );
    return {
      sources,
      eligiblePurchaseQuantityDus,
      eligiblePurchaseValue,
    };
  }

  private async validateSourceBatchCosts(
    sources: EligibleSource[],
  ): Promise<void> {
    const batches = new Map<number, { quantity: number; weightedUnitCost: number }>();
    for (const source of sources) {
      const existing = batches.get(source.batchId) || {
        quantity: 0,
        weightedUnitCost: 0,
      };
      existing.quantity += source.eligibleQuantityBaseUom;
      existing.weightedUnitCost +=
        source.originalUnitCost * source.eligibleQuantityBaseUom;
      batches.set(source.batchId, existing);
    }

    for (const [batchId, source] of batches.entries()) {
      const batch = await this.batchRepo.findOne({ where: { id: batchId } });
      if (!batch) {
        throw new NotFoundException(`Batch sumber ${batchId} tidak ditemukan.`);
      }
      const sourceUnitCost = source.weightedUnitCost / source.quantity;
      if (
        sourceUnitCost <= 0 ||
        Math.abs(Number(batch.costPricePerBaseUom) - sourceUnitCost) > 0.000001
      ) {
        throw new UnprocessableEntityException(
          `Biaya pada batch ${batch.batchNumber} tidak sama dengan biaya inbound eligible; periode tidak dapat difinalisasi otomatis.`,
        );
      }
    }
  }

  private async buildBatchAllocations(
    runner: ReturnType<DataSource["createQueryRunner"]>,
    period: SupplierBonusPeriod,
    periodSources: SupplierBonusPeriodSource[],
    program: SupplierBonusProgram,
  ): Promise<BatchAllocation[]> {
    const batchIds = [...new Set(periodSources.map((source) => source.batchId))];
    if (batchIds.length === 0) {
      throw new UnprocessableEntityException("Sumber batch eligible tidak ditemukan.");
    }

    const allTransactions = await runner.manager.find(InventoryTransaction, {
      where: { batchId: In(batchIds) },
    });
    const allStocks = await runner.manager.find(InventoryStock, {
      where: { batchId: In(batchIds) },
    });
    const stockByBatch = new Map<number, number>();
    for (const stock of allStocks) {
      stockByBatch.set(
        stock.batchId,
        (stockByBatch.get(stock.batchId) || 0) +
          Number(stock.quantityInBaseUom || 0),
      );
    }

    const sourceByBatch = new Map<number, SupplierBonusPeriodSource[]>();
    for (const source of periodSources) {
      const rows = sourceByBatch.get(source.batchId) || [];
      rows.push(source);
      sourceByBatch.set(source.batchId, rows);
    }

    const periodRange = this.getMonthRange(period.periodStart.slice(0, 7));
    const allocations: BatchAllocation[] = [];
    for (const batchId of batchIds) {
      const sourceRows = sourceByBatch.get(batchId) || [];
      const batch = sourceRows[0]?.batch ||
        (await runner.manager.findOne(ProductBatch, { where: { id: batchId } }));
      if (!batch) {
        throw new NotFoundException(`Batch sumber ${batchId} tidak ditemukan.`);
      }

      const eligibleQuantity = sourceRows.reduce(
        (total, source) => total + Number(source.eligibleQuantityBaseUom),
        0,
      );
      const eligibleCost = roundCurrency(
        sourceRows.reduce((total, source) => total + Number(source.eligibleCost), 0),
      );
      const originalUnitCost = roundUnitCost(
        sourceRows.reduce(
          (total, source) =>
            total +
            Number(source.originalUnitCost) *
              Number(source.eligibleQuantityBaseUom),
          0,
        ) / eligibleQuantity,
      );
      const currentQuantity =
        stockByBatch.get(batchId) || 0;
      const soldQuantity = eligibleQuantity - currentQuantity;
      if (soldQuantity < 0) {
        throw new UnprocessableEntityException(
          `Stok batch ${batch.batchNumber} melebihi kuantitas eligible yang difinalisasi.`,
        );
      }

      let outboundQuantity = 0;
      for (const transaction of allTransactions.filter(
        (row) => row.batchId === batchId,
      )) {
        if (transaction.transactionType === "OUTBOUND") {
          outboundQuantity += Number(transaction.qtyInBaseUom || 0);
          continue;
        }
        if (
          transaction.transactionType === "SUPPLIER_CLAIM" ||
          transaction.transactionType === "INBOUND"
        ) {
          if (transaction.transactionType === "SUPPLIER_CLAIM") {
            const createdAt = new Date(transaction.createdAt)
              .toISOString()
              .slice(0, 10);
            if (
              createdAt < periodRange.start ||
              createdAt >= periodRange.end
            ) {
              throw new UnprocessableEntityException(
                `Klaim supplier atas batch ${batch.batchNumber} terjadi di luar periode eligible; periode bonus perlu ditinjau ulang.`,
              );
            }
          }
          if (transaction.transactionType === "INBOUND") {
            const createdAt = new Date(transaction.createdAt)
              .toISOString()
              .slice(0, 10);
            if (
              transaction.supplierId !== program.supplierId ||
              createdAt < periodRange.start ||
              createdAt >= periodRange.end
            ) {
              throw new UnprocessableEntityException(
                `Batch ${batch.batchNumber} digunakan oleh inbound di luar periode/program eligible; alokasi otomatis ditolak.`,
              );
            }
          }
          continue;
        }
        throw new UnprocessableEntityException(
          `Batch ${batch.batchNumber} memiliki mutasi ${transaction.transactionType} yang belum dapat dialokasikan otomatis.`,
        );
      }

      if (outboundQuantity !== soldQuantity) {
        throw new UnprocessableEntityException(
          `Riwayat stok batch ${batch.batchNumber} tidak cocok dengan transaksi penjualan; rekonsiliasi stok diperlukan sebelum penerimaan bonus.`,
        );
      }
      allocations.push({
        batch,
        eligibleQuantityBaseUom: eligibleQuantity,
        eligibleCost,
        originalUnitCost,
        currentQuantityBaseUom: currentQuantity,
      });
    }

    return allocations;
  }

  private async generateReceiptNumber(
    runner: ReturnType<DataSource["createQueryRunner"]>,
  ): Promise<string> {
    await runner.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      ["supplier_bonus_receipts"],
    );
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `BN-${yearMonth}-`;
    const last = await runner.manager
      .getRepository(SupplierBonusReceipt)
      .createQueryBuilder("receipt")
      .where("receipt.receiptNumber LIKE :prefix", {
        prefix: `${prefix}%`,
      })
      .orderBy("receipt.id", "DESC")
      .getOne();
    const sequence = last
      ? Number(last.receiptNumber.split("-").pop()) + 1
      : 1;
    return `${prefix}${String(sequence).padStart(4, "0")}`;
  }
}

function roundUnitCost(value: number): number {
  return Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
}

function allocateCurrency(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalCents = Math.round(total * 100);
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightTotal <= 0) {
    throw new UnprocessableEntityException("Bobot alokasi biaya harus lebih dari nol.");
  }

  let allocatedCents = 0;
  return weights.map((weight, index) => {
    const cents =
      index === weights.length - 1
        ? totalCents - allocatedCents
        : Math.round((totalCents * weight) / weightTotal);
    allocatedCents += cents;
    return cents / 100;
  });
}

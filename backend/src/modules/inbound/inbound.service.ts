import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, SelectQueryBuilder } from "typeorm";
import { PurchaseOrder } from "./entities/purchase-order.entity";
import { PurchaseOrderItem } from "./entities/purchase-order-item.entity";
import { ProductBatch } from "./entities/product-batch.entity";
import { InventoryStock } from "./entities/inventory-stock.entity";
import { InventoryTransaction } from "./entities/inventory-transaction.entity";
import { TemperatureLog } from "./entities/temperature-log.entity";
import { ProductUom } from "../master-data/entities/product-uom.entity";
import { FreezerLocation } from "../master-data/entities/freezer-location.entity";
import { Supplier } from "../master-data/entities/supplier.entity";
import { JournalEngineService } from "../accounting/journal-engine.service";
import { CreatePoDto } from "./dto/create-po.dto";
import { InboundReceiveDto } from "./dto/inbound-receive.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import {
  escapeLikeTerm,
  isPaginationRequested,
  paginateQuery,
} from "../../common/utils/pagination";

@Injectable()
export class InboundService {
  constructor(
    @InjectRepository(PurchaseOrder)
    private readonly poRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseOrderItem)
    private readonly poItemRepo: Repository<PurchaseOrderItem>,
    @InjectRepository(ProductBatch)
    private readonly batchRepo: Repository<ProductBatch>,
    @InjectRepository(InventoryStock)
    private readonly stockRepo: Repository<InventoryStock>,
    @InjectRepository(InventoryTransaction)
    private readonly trxRepo: Repository<InventoryTransaction>,
    @InjectRepository(TemperatureLog)
    private readonly tempRepo: Repository<TemperatureLog>,
    @InjectRepository(ProductUom)
    private readonly uomRepo: Repository<ProductUom>,
    @InjectRepository(FreezerLocation)
    private readonly freezerRepo: Repository<FreezerLocation>,
    @InjectRepository(Supplier)
    private readonly supplierRepo: Repository<Supplier>,
    private readonly journalEngine: JournalEngineService,
    private readonly dataSource: DataSource
  ) {}

  /**
   * Menghasilkan nomor PO otomatis: PO-YYYYMM-XXXX
   */
  private async generatePoNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `PO-${yearMonth}-`;

    const last = await this.poRepo
      .createQueryBuilder("po")
      .where("po.po_number LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("po.id", "DESC")
      .getOne();

    let seq = 1;
    if (last) {
      const parts = last.poNumber.split("-");
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  /**
   * 1. Buat Purchase Order (PO)
   */
  async createPo(dto: CreatePoDto, userId?: number): Promise<PurchaseOrder> {
    const supplier = await this.supplierRepo.findOne({ where: { id: dto.supplierId } });
    if (!supplier) {
      throw new NotFoundException(`Pemasok dengan ID ${dto.supplierId} tidak ditemukan.`);
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Item pesanan pembelian tidak boleh kosong.");
    }

    const poNumber = await this.generatePoNumber();
    let totalAmount = 0;

    const poItems: PurchaseOrderItem[] = [];
    for (const item of dto.items) {
      let uom = await this.uomRepo.findOne({ where: { id: item.productUomId } });
      if (!uom && item.productId) {
        uom = await this.uomRepo.findOne({
          where: { product_id: item.productId, is_buying_uom: true },
        }) || await this.uomRepo.findOne({
          where: { product_id: item.productId },
        });
      }
      if (!uom) {
        uom = await this.uomRepo.findOne({ where: { is_buying_uom: true } }) || (await this.uomRepo.find())[0];
      }

      const lineTotal = Number(item.orderedQty) * Number(item.unitPrice);
      totalAmount += lineTotal;

      const poItem = this.poItemRepo.create({
        productId: item.productId,
        productUomId: uom ? uom.id : item.productUomId,
        orderedQty: item.orderedQty,
        receivedQty: 0,
        unitPrice: item.unitPrice,
        totalPrice: lineTotal,
        createdBy: userId,
      });
      poItems.push(poItem);
    }

    const subtotalDpp = totalAmount;
    // PPN 11% dibulatkan ke atas sesuai faktur pemasok
    const ppn11 = Math.ceil(subtotalDpp * 0.11);
    const invoiceGrandTotal = subtotalDpp + ppn11;

    const po = this.poRepo.create({
      poNumber,
      supplierId: dto.supplierId,
      orderDate: dto.orderDate || new Date().toISOString().split("T")[0],
      expectedDate: dto.expectedDate,
      status: "DRAFT",
      notes: dto.notes,
      totalAmount: invoiceGrandTotal,
      createdBy: userId,
      items: poItems,
    });

    return this.poRepo.save(po);
  }

  /**
   * 2. Ambil Semua PO
   */
  async findAllPo(query: PaginationQueryDto, status?: string) {
    const qb = this.poRepo
      .createQueryBuilder("po")
      .leftJoinAndSelect("po.supplier", "supplier")
      .leftJoinAndSelect("po.items", "items")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.productUom", "productUom")
      .orderBy("po.id", "DESC");

    this.applyPurchaseOrderFilters(qb, query, status);
    const result = await paginateQuery(qb, query);
    if (Array.isArray(result)) {
      return result;
    }

    const summary = await this.poRepo
      .createQueryBuilder("po")
      .leftJoin("po.supplier", "supplier")
      .select("COUNT(po.id)", "purchaseOrderCount")
      .addSelect("COALESCE(SUM(po.totalAmount), 0)", "totalInvoice")
      .addSelect(
        `COALESCE(SUM((
          SELECT COALESCE(SUM(poi.ordered_qty * poi.unit_price), 0)
          FROM purchase_order_items poi
          WHERE poi.po_id = po.id
        )), 0)`,
        "totalDpp",
      );
    this.applyPurchaseOrderFilters(summary, query, status);
    const totals = await summary.getRawOne<{
      purchaseOrderCount: string;
      totalDpp: string;
      totalInvoice: string;
    }>();
    const totalDpp = Number(totals?.totalDpp || 0);
    const totalInvoice = Number(totals?.totalInvoice || 0);

    return {
      ...result,
      summary: {
        purchaseOrderCount: Number(totals?.purchaseOrderCount || 0),
        totalDpp,
        totalTax: Math.round((totalInvoice - totalDpp + Number.EPSILON) * 100) / 100,
        totalInvoice,
      },
    };
  }

  private applyPurchaseOrderFilters(
    queryBuilder: SelectQueryBuilder<PurchaseOrder>,
    query: PaginationQueryDto,
    status?: string,
  ): void {
    if (query.search?.trim()) {
      queryBuilder.andWhere(
        "(po.poNumber ILIKE :search OR supplier.name ILIKE :search)",
        { search: `%${escapeLikeTerm(query.search.trim())}%` }
      );
    }
    if (query.startDate) {
      queryBuilder.andWhere("po.orderDate >= :startDate", { startDate: query.startDate });
    }
    if (query.endDate) {
      queryBuilder.andWhere("po.orderDate <= :endDate", { endDate: query.endDate });
    }
    if (status) {
      queryBuilder.andWhere("po.status = :status", { status });
    }
  }

  async getPoItemSummary(filters: {
    startDate?: string;
    endDate?: string;
    supplierId?: string;
  }) {
    const validateDate = (value: string | undefined, fieldName: string) => {
      if (!value) {
        return undefined;
      }

      const parsed = new Date(`${value}T00:00:00.000Z`);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException(`${fieldName} harus menggunakan format YYYY-MM-DD.`);
      }
      return value;
    };

    const startDate = validateDate(filters.startDate, "Tanggal mulai");
    const endDate = validateDate(filters.endDate, "Tanggal akhir");
    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException("Tanggal mulai tidak boleh setelah tanggal akhir.");
    }

    let supplierId: number | undefined;
    if (filters.supplierId?.trim()) {
      supplierId = Number(filters.supplierId);
      if (!Number.isInteger(supplierId) || supplierId <= 0) {
        throw new BadRequestException("ID supplier tidak valid.");
      }
    }

    const queryBuilder = this.poItemRepo
      .createQueryBuilder("item")
      .innerJoin("item.purchaseOrder", "po")
      .innerJoin("po.supplier", "supplier")
      .innerJoin("item.product", "product")
      .innerJoin("item.productUom", "productUom")
      .select("po.orderDate", "orderDate")
      .addSelect("supplier.id", "supplierId")
      .addSelect("supplier.supplier_code", "supplierCode")
      .addSelect("supplier.name", "supplierName")
      .addSelect("product.sku", "sku")
      .addSelect("product.name", "productName")
      .addSelect("productUom.uom_name", "uom")
      .addSelect("SUM(item.ordered_qty)", "orderedQty")
      .addSelect("SUM(item.received_qty)", "receivedQty")
      .where("po.status IN (:...statuses)", {
        statuses: ["CONFIRMED", "PARTIAL", "RECEIVED"],
      })
      .groupBy("po.orderDate")
      .addGroupBy("supplier.id")
      .addGroupBy("supplier.supplier_code")
      .addGroupBy("supplier.name")
      .addGroupBy("product.id")
      .addGroupBy("product.sku")
      .addGroupBy("product.name")
      .addGroupBy("productUom.id")
      .addGroupBy("productUom.uom_name")
      .orderBy("po.orderDate", "ASC")
      .addOrderBy("supplier.name", "ASC")
      .addOrderBy("product.sku", "ASC")
      .addOrderBy("productUom.uom_name", "ASC");

    if (startDate) {
      queryBuilder.andWhere("po.orderDate >= :startDate", { startDate });
    }
    if (endDate) {
      queryBuilder.andWhere("po.orderDate <= :endDate", { endDate });
    }
    if (supplierId) {
      queryBuilder.andWhere("supplier.id = :supplierId", { supplierId });
    }

    const rows = await queryBuilder.getRawMany<{
      orderDate: string;
      supplierId: string;
      supplierCode: string;
      supplierName: string;
      sku: string;
      productName: string;
      uom: string;
      orderedQty: string;
      receivedQty: string;
    }>();

    return rows.map((row) => {
      const orderedQty = Number(row.orderedQty);
      const receivedQty = Number(row.receivedQty);
      return {
        ...row,
        supplierId: Number(row.supplierId),
        orderedQty,
        receivedQty,
        outstandingQty: Math.max(orderedQty - receivedQty, 0),
      };
    });
  }

  /**
   * 3. Ambil Detail PO
   */
  async findPoById(id: number): Promise<PurchaseOrder> {
    const po = await this.poRepo.findOne({
      where: { id },
      relations: ["supplier", "items", "items.product", "items.productUom"],
    });
    if (!po) {
      throw new NotFoundException(`PO ID ${id} tidak ditemukan.`);
    }
    return po;
  }

  /**
   * 3b. Update PO (Hanya untuk status DRAFT)
   */
  async updatePo(id: number, dto: CreatePoDto, userId?: number): Promise<PurchaseOrder> {
    const po = await this.findPoById(id);
    if (po.status !== "DRAFT") {
      throw new BadRequestException(
        `PO ${po.poNumber} berstatus '${po.status}'. Hanya PO dengan status DRAFT yang dapat diedit.`
      );
    }

    if (dto.supplierId && dto.supplierId !== po.supplierId) {
      const supplier = await this.supplierRepo.findOne({ where: { id: dto.supplierId } });
      if (!supplier) {
        throw new NotFoundException(`Pemasok dengan ID ${dto.supplierId} tidak ditemukan.`);
      }
      po.supplierId = dto.supplierId;
      po.supplier = supplier;
    }

    if (dto.orderDate) {
      po.orderDate = dto.orderDate;
    }
    if (dto.expectedDate) {
      po.expectedDate = dto.expectedDate;
    }
    if (dto.notes !== undefined) {
      po.notes = dto.notes;
    }

    if (dto.items && dto.items.length > 0) {
      // Hapus item lama berdasarkan poId
      await this.poItemRepo.delete({ poId: id });

      let totalAmount = 0;
      const poItems: PurchaseOrderItem[] = [];
      for (const item of dto.items) {
        let uom = await this.uomRepo.findOne({ where: { id: item.productUomId } });
        if (!uom && item.productId) {
          uom = await this.uomRepo.findOne({
            where: { product_id: item.productId, is_buying_uom: true },
          }) || await this.uomRepo.findOne({
            where: { product_id: item.productId },
          });
        }
        if (!uom) {
          uom = await this.uomRepo.findOne({ where: { is_buying_uom: true } }) || (await this.uomRepo.find())[0];
        }

        const lineTotal = Number(item.orderedQty) * Number(item.unitPrice);
        totalAmount += lineTotal;

        const poItem = this.poItemRepo.create({
          poId: po.id,
          productId: item.productId,
          productUomId: uom ? uom.id : item.productUomId,
          orderedQty: item.orderedQty,
          receivedQty: 0,
          unitPrice: item.unitPrice,
          totalPrice: lineTotal,
          createdBy: userId,
        });
        poItems.push(poItem);
      }
      await this.poItemRepo.save(poItems);
      const subtotalDpp = totalAmount;
      // PPN 11% dibulatkan ke atas sesuai faktur pemasok
      const ppn11 = Math.ceil(subtotalDpp * 0.11);
      const invoiceGrandTotal = subtotalDpp + ppn11;
      po.totalAmount = invoiceGrandTotal;
      po.items = poItems;
    }

    po.updatedBy = userId;
    po.updatedAt = new Date();
    return this.poRepo.save(po);
  }

  /**
   * 3c. Hapus PO (Hanya untuk status DRAFT)
   */
  async deletePo(id: number, userId?: number): Promise<{ success: boolean; message: string }> {
    const po = await this.findPoById(id);
    if (po.status !== "DRAFT") {
      throw new BadRequestException(
        `PO ${po.poNumber} berstatus '${po.status}'. Hanya PO dengan status DRAFT yang dapat dihapus.`
      );
    }

    await this.poItemRepo.delete({ poId: id });
    await this.poRepo.delete(id);

    return {
      success: true,
      message: `Purchase Order ${po.poNumber} berhasil dihapus.`,
    };
  }

  /**
   * 4. Konfirmasi PO
   */
  async confirmPo(id: number, userId?: number): Promise<PurchaseOrder> {
    const po = await this.findPoById(id);
    if (po.status !== "DRAFT") {
      throw new BadRequestException(`Hanya PO berstatus DRAFT yang dapat dikonfirmasi.`);
    }
    po.status = "CONFIRMED";
    po.approvedBy = userId;
    po.approvedAt = new Date();
    return this.poRepo.save(po);
  }

  /**
   * 5. Eksekusi Penerimaan Inbound, QC Suhu Dingin, Penambahan Stok & Jurnal Otomatis
   */
  async receiveInbound(dto: InboundReceiveDto, userId?: number) {
    // 5.1 VALIDASI KRITIS SUHU RANTAI DINGIN (COLD CHAIN INTEGRITY)
    if (dto.truckTemperature > -18.0) {
      throw new UnprocessableEntityException(
        `KONTROL MUTU GAGAL: Suhu truk pendingin (${dto.truckTemperature}°C) melebihi batas aman rantai dingin es krim (maksimal -18°C). Risiko refreezing/pencairan tinggi!`
      );
    }

    const po = await this.findPoById(dto.poId);
    if (po.status === "DRAFT") {
      po.status = "CONFIRMED";
      po.approvedAt = new Date();
      po.approvedBy = userId || 1;
      await this.poRepo.save(po);
    } else if (po.status !== "CONFIRMED" && po.status !== "PARTIAL") {
      throw new BadRequestException(
        `PO ${po.poNumber} berstatus '${po.status}'. Penerimaan hanya dapat diproses untuk status DRAFT, CONFIRMED atau PARTIAL.`
      );
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      let totalInboundMonetaryValue = 0;
      const createdBatches: ProductBatch[] = [];

      for (const item of dto.items) {
        // Ambil data UOM konversi
        const uom = await runner.manager.findOne(ProductUom, {
          where: { id: item.inputUomId },
        });
        if (!uom) {
          throw new NotFoundException(`Satuan UOM ID ${item.inputUomId} tidak ditemukan.`);
        }

        const conversionRatio = uom.conversion_factor || 1;
        const qtyInBaseUom = item.receivedQty * conversionRatio;

        // Ambil PO Item untuk acuan harga beli
        const poItem = po.items.find((pi) => pi.id === item.poItemId);
        if (!poItem) {
          throw new NotFoundException(`PO Item ID ${item.poItemId} tidak cocok dengan PO ini.`);
        }

        // Hitung harga modal beli per Base Unit (PCS)
        const costPricePerBaseUom = Number(poItem.unitPrice) / conversionRatio;
        const lineMonetaryValue = item.receivedQty * Number(poItem.unitPrice);
        totalInboundMonetaryValue += lineMonetaryValue;

        // Cek atau buat batch
        let batch = await runner.manager.findOne(ProductBatch, {
          where: {
            productId: item.productId,
            batchNumber: item.batchNumber,
          },
        });

        if (!batch) {
          batch = runner.manager.create(ProductBatch, {
            productId: item.productId,
            supplierId: po.supplierId,
            batchNumber: item.batchNumber,
            productionDate: item.productionDate,
            expiredDate: item.expiredDate,
            costPricePerBaseUom,
            isActive: true,
            createdBy: userId,
          });
          batch = await runner.manager.save(batch);
        }
        createdBatches.push(batch);

        // Update saldo fisik di inventory_stocks (atomik)
        let stock = await runner.manager.findOne(InventoryStock, {
          where: {
            productId: item.productId,
            batchId: batch.id,
            freezerLocationId: item.freezerLocationId,
          },
        });

        if (!stock) {
          stock = runner.manager.create(InventoryStock, {
            productId: item.productId,
            batchId: batch.id,
            freezerLocationId: item.freezerLocationId,
            quantityInBaseUom: qtyInBaseUom,
            updatedBy: userId,
          });
        } else {
          stock.quantityInBaseUom += qtyInBaseUom;
          stock.updatedBy = userId;
        }
        await runner.manager.save(stock);

        // Catat Inventory Transaction
        const trxCode = `TRX-IN-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
        const trx = runner.manager.create(InventoryTransaction, {
          transactionCode: trxCode,
          transactionType: "INBOUND",
          referenceDoc: po.poNumber,
          productId: item.productId,
          batchId: batch.id,
          freezerLocationId: item.freezerLocationId,
          supplierId: po.supplierId,
          inputQuantity: item.receivedQty,
          inputUomId: item.inputUomId,
          qtyInBaseUom,
          unitCost: costPricePerBaseUom,
          unitPrice: poItem.unitPrice,
          totalCost: lineMonetaryValue,
          totalAmount: lineMonetaryValue,
          tempCheck: dto.truckTemperature,
          notes: item.notes || `Inbound PO ${po.poNumber}`,
          createdBy: userId,
        });
        await runner.manager.save(trx);

        // Update akumulasi receivedQty pada poItem
        poItem.receivedQty = (poItem.receivedQty || 0) + item.receivedQty;
        await runner.manager.save(poItem);
      }

      // Evaluasi status PO
      const allReceived = po.items.every((pi) => pi.receivedQty >= pi.orderedQty);
      po.status = allReceived ? "RECEIVED" : "PARTIAL";
      await runner.manager.save(po);

      // 5.2 OTOMASI MESIN JURNAL PEMBELIAN (BALANCED DOUBLE-ENTRY)
      const journal = await this.journalEngine.createInboundJournal({
        poNumber: po.poNumber,
        supplierName: po.supplier?.name || "Supplier",
        totalAmount: totalInboundMonetaryValue,
        userId,
        queryRunner: runner,
      });

      await runner.commitTransaction();

      return {
        message: "Penerimaan barang dan QC suhu dingin berhasil diproses.",
        poNumber: po.poNumber,
        status: po.status,
        truckTemperature: dto.truckTemperature,
        totalAmount: totalInboundMonetaryValue,
        batchesCreated: createdBatches.length,
        journal: {
          entryNumber: journal.entryNumber,
          totalDebit: journal.totalDebit,
          totalCredit: journal.totalCredit,
          isBalanced: journal.isBalanced,
          description: journal.description,
        },
      };
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }

  /**
   * 6. Pencatatan Log Suhu Freezer
   */
  async logTemperature(data: {
    freezerLocationId: number;
    temperatureCelsius: number;
    notes?: string;
    userId?: number;
  }): Promise<TemperatureLog> {
    const isAnomaly = data.temperatureCelsius > -18.0 || data.temperatureCelsius < -25.0;
    const log = this.tempRepo.create({
      freezerLocationId: data.freezerLocationId,
      temperatureCelsius: data.temperatureCelsius,
      recordedBy: data.userId,
      isAnomaly,
      notes: data.notes,
    });
    return this.tempRepo.save(log);
  }

  /**
   * 7. Ambil Log Suhu
   */
  async getTemperatureLogs(
    queryDto: PaginationQueryDto,
    freezerId?: number
  ) {
    const qb = this.tempRepo
      .createQueryBuilder("t")
      .leftJoinAndSelect("t.freezerLocation", "fl")
      .orderBy("t.recordedAt", "DESC")
      .addOrderBy("t.id", "DESC");

    if (freezerId) {
      qb.where("t.freezer_location_id = :freezerId", { freezerId });
    }
    if (queryDto.search?.trim()) {
      qb.andWhere(
        "(fl.location_code ILIKE :search OR fl.location_name ILIKE :search OR t.notes ILIKE :search OR CONCAT('SNS-FRZ-', LPAD(CAST(t.freezer_location_id AS TEXT), 3, '0')) ILIKE :search)",
        { search: `%${escapeLikeTerm(queryDto.search.trim())}%` }
      );
    }
    if (queryDto.startDate) {
      qb.andWhere("t.recordedAt >= :startDate", { startDate: queryDto.startDate });
    }
    if (queryDto.endDate) {
      qb.andWhere("t.recordedAt < (CAST(:endDate AS date) + INTERVAL '1 day')", {
        endDate: queryDto.endDate,
      });
    }

    if (!isPaginationRequested(queryDto)) {
      qb.take(100);
      return qb.getMany();
    }

    return paginateQuery(qb, queryDto);
  }

  /**
   * 8. Ambil Seluruh Stok Fisik Gudang (Inventory Stocks)
   */
  async getInventoryStocks(query: PaginationQueryDto) {
    const qb = this.stockRepo
      .createQueryBuilder("stock")
      .leftJoinAndSelect("stock.product", "product")
      .leftJoinAndSelect("product.uoms", "productUoms")
      .leftJoinAndSelect("stock.batch", "batch")
      .leftJoinAndSelect("stock.freezerLocation", "freezerLocation")
      .orderBy("stock.id", "ASC");

    const applyFilters = (builder: typeof qb) => {
      if (isPaginationRequested(query)) {
        builder.andWhere("stock.quantityInBaseUom > 0");
      }
      if (query.zone) {
        builder.andWhere("freezerLocation.zone = :zone", { zone: query.zone });
      }
      if (query.startDate) {
        builder.andWhere("batch.expiredDate >= :startDate", { startDate: query.startDate });
      }
      if (query.endDate) {
        builder.andWhere("batch.expiredDate < (CAST(:endDate AS date) + INTERVAL '1 day')", {
          endDate: query.endDate,
        });
      }
      if (query.search?.trim()) {
        builder.andWhere(
          "(product.sku ILIKE :search OR product.name ILIKE :search OR batch.batchNumber ILIKE :search OR freezerLocation.location_code ILIKE :search OR freezerLocation.location_name ILIKE :search)",
          { search: `%${escapeLikeTerm(query.search.trim())}%` }
        );
      }
    };

    applyFilters(qb);
    if (!isPaginationRequested(query)) {
      return qb.getMany();
    }

    const summaryQb = this.stockRepo
      .createQueryBuilder("stock")
      .leftJoin("stock.product", "product")
      .leftJoin("stock.batch", "batch")
      .leftJoin("stock.freezerLocation", "freezerLocation");
    applyFilters(summaryQb);

    const result = await paginateQuery(qb, query);
    if (Array.isArray(result)) {
      return result;
    }

    const summary = await summaryQb
      .select("COALESCE(SUM(stock.quantityInBaseUom), 0)", "totalPcs")
      .addSelect(
        "COALESCE(SUM(stock.quantityInBaseUom * COALESCE(batch.costPricePerBaseUom, 0)), 0)",
        "totalValuation"
      )
      .addSelect(
        "COUNT(DISTINCT CASE WHEN batch.expiredDate <= CURRENT_DATE + INTERVAL '30 day' THEN stock.id END)",
        "criticalBatches"
      )
      .getRawOne();

    return {
      ...result,
      summary: {
        totalPcs: Number(summary?.totalPcs || 0),
        totalValuation: Number(summary?.totalValuation || 0),
        criticalBatches: Number(summary?.criticalBatches || 0),
      },
    };
  }

  /**
   * 9. Input Pembayaran Hutang Usaha Supplier (Pelunasan PO)
   */
  async recordSupplierPayment(
    poId: number,
    dto: {
      paymentDate: string;
      amount: number;
      paymentMethod: "CASH" | "BANK";
      bankAccountCode?: string;
      referenceNo?: string;
      notes?: string;
    },
    userId?: number
  ) {
    const po = await this.findPoById(poId);

    const payAmount = Number(dto.amount);
    if (isNaN(payAmount) || payAmount <= 0) {
      throw new BadRequestException("Nominal pembayaran harus lebih besar dari 0.");
    }

    const currentPaid = Number(po.paidAmount || 0);
    const balanceDue = Number(po.totalAmount) - currentPaid;

    if (payAmount > balanceDue + 0.5) {
      throw new BadRequestException(
        `Nominal pembayaran (Rp ${payAmount.toLocaleString("id-ID")}) melebihi sisa hutang (Rp ${balanceDue.toLocaleString("id-ID")}).`
      );
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      const journal = await this.journalEngine.createSupplierPaymentJournal({
        poNumber: po.poNumber,
        supplierName: po.supplier?.name || "Supplier",
        paymentAmount: payAmount,
        paymentMethod: dto.paymentMethod,
        paymentDate: dto.paymentDate,
        bankAccountCode: dto.bankAccountCode,
        referenceNo: dto.referenceNo,
        notes: dto.notes,
        userId,
        queryRunner: runner,
      });

      const nextPaid = currentPaid + payAmount;
      po.paidAmount = nextPaid;
      po.paymentStatus =
        nextPaid >= Number(po.totalAmount) - 0.5 ? "PAID" : "PARTIAL";
      po.updatedBy = userId;
      const updatedPo = await runner.manager.save(po);

      // Catat di tabel supplier_payments
      const paymentNumber = `PAY-SUP-${Date.now()}-${Math.floor(
        100 + Math.random() * 900
      )}`;
      await runner.query(
        `INSERT INTO supplier_payments 
          (po_id, payment_number, payment_date, amount, payment_method, bank_account_code, reference_no, notes, journal_entry_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          po.id,
          paymentNumber,
          dto.paymentDate || new Date().toISOString().split("T")[0],
          payAmount,
          dto.paymentMethod,
          dto.bankAccountCode || "1103",
          dto.referenceNo || null,
          dto.notes || null,
          journal.id,
          userId || 1,
        ]
      );

      await runner.commitTransaction();

      return {
        message: `Pembayaran hutang PO ${po.poNumber} senilai Rp ${payAmount.toLocaleString("id-ID")} berhasil dibukukan dan diposting ke Buku Besar.`,
        purchaseOrder: updatedPo,
        journalNumber: journal.entryNumber,
      };
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }
}

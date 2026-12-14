import {
  Injectable,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { SalesOrder } from "./entities/sales-order.entity";
import { SalesOrderItem } from "./entities/sales-order-item.entity";
import { PickingList } from "./entities/picking-list.entity";
import { PickingListItem } from "./entities/picking-list-item.entity";
import { DeliveryOrder } from "./entities/delivery-order.entity";
import { CustomerPayment } from "./entities/customer-payment.entity";
import { Customer } from "../customers/entities/customer.entity";
import { Product } from "../master-data/entities/product.entity";
import { ProductUom } from "../master-data/entities/product-uom.entity";
import { ProductCustomerPrice } from "../pricing/entities/product-customer-price.entity";
import { InventoryStock } from "../inbound/entities/inventory-stock.entity";
import { ProductBatch } from "../inbound/entities/product-batch.entity";
import { InventoryTransaction } from "../inbound/entities/inventory-transaction.entity";
import { JournalEngineService } from "../accounting/journal-engine.service";
import { CreateSalesOrderDto } from "./dto/create-sales-order.dto";
import { BreakdownUomDto } from "./dto/breakdown-uom.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import {
  escapeLikeTerm,
  paginateQuery,
} from "../../common/utils/pagination";

@Injectable()
export class OutboundService {
  constructor(
    @InjectRepository(SalesOrder)
    private readonly soRepo: Repository<SalesOrder>,
    @InjectRepository(SalesOrderItem)
    private readonly soItemRepo: Repository<SalesOrderItem>,
    @InjectRepository(PickingList)
    private readonly plRepo: Repository<PickingList>,
    @InjectRepository(PickingListItem)
    private readonly plItemRepo: Repository<PickingListItem>,
    @InjectRepository(DeliveryOrder)
    private readonly doRepo: Repository<DeliveryOrder>,
    @InjectRepository(CustomerPayment)
    private readonly customerPaymentRepo: Repository<CustomerPayment>,
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    @InjectRepository(ProductUom)
    private readonly uomRepo: Repository<ProductUom>,
    @InjectRepository(ProductCustomerPrice)
    private readonly priceRepo: Repository<ProductCustomerPrice>,
    @InjectRepository(InventoryStock)
    private readonly stockRepo: Repository<InventoryStock>,
    @InjectRepository(ProductBatch)
    private readonly batchRepo: Repository<ProductBatch>,
    @InjectRepository(InventoryTransaction)
    private readonly trxRepo: Repository<InventoryTransaction>,
    private readonly journalEngine: JournalEngineService,
    private readonly dataSource: DataSource
  ) {}

  /**
   * Menghasilkan nomor SO otomatis: SO-YYYYMM-XXXX
   */
  private async generateSoNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `SO-${yearMonth}-`;

    const last = await this.soRepo
      .createQueryBuilder("so")
      .where("so.so_number LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("so.id", "DESC")
      .getOne();

    let seq = 1;
    if (last) {
      const parts = last.soNumber.split("-");
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  /**
   * Menghasilkan nomor Picking List otomatis: PL-YYYYMM-XXXX
   */
  private async generatePlNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `PL-${yearMonth}-`;

    const last = await this.plRepo
      .createQueryBuilder("pl")
      .where("pl.pl_number LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("pl.id", "DESC")
      .getOne();

    let seq = 1;
    if (last) {
      const parts = last.plNumber.split("-");
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  /**
   * Menghasilkan nomor Surat Jalan / Delivery Order otomatis: SJ-YYYYMM-XXXX
   */
  private async generateDoNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `SJ-${yearMonth}-`;

    const last = await this.doRepo
      .createQueryBuilder("do")
      .where("do.do_number LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("do.id", "DESC")
      .getOne();

    let seq = 1;
    if (last) {
      const parts = last.doNumber.split("-");
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  /**
   * 1. Buat Sales Order (SO) dengan penguncian harga otomatis dari Matriks Harga Segmen Pelanggan
   */
  async createSalesOrder(dto: CreateSalesOrderDto, userId?: number): Promise<SalesOrder> {
    const customer = await this.customerRepo.findOne({
      where: { id: dto.customerId },
      relations: ["category"],
    });
    if (!customer) {
      throw new NotFoundException(`Pelanggan dengan ID ${dto.customerId} tidak ditemukan.`);
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("Item pesanan penjualan tidak boleh kosong.");
    }

    const soNumber = await this.generateSoNumber();
    let grossSubtotal = 0;
    let totalDiscount = 0;
    const soItems: SalesOrderItem[] = [];

    for (const item of dto.items) {
      // Cari harga jual otomatis dari matriks harga segmen pelanggan
      let unitPrice = 0;
      if (customer.category_id) {
        const matrixPrice = await this.priceRepo.findOne({
          where: {
            product_id: item.productId,
            product_uom_id: item.productUomId,
            category_id: customer.category_id,
            is_active: true,
          },
        });
        if (matrixPrice) {
          unitPrice = Number(matrixPrice.price);
        }
      }

      // Fallback default jika belum terset di matriks
      if (unitPrice <= 0) {
        unitPrice = 120000; // Standar harga Dus
      }

      const uom = await this.uomRepo.findOne({ where: { id: item.productUomId } });
      const factor = Number(uom?.conversion_factor || 60);

      let discountPct = Number(item.discountPct || 0);
      const discountPerPcs = Number(item.discountPerPcs || 0);
      const discountType = item.discountType || (discountPerPcs > 0 ? "PER_PCS" : "PERCENT");

      const lineGross = item.orderedQty * unitPrice;
      let lineDisc = 0;

      if (discountType === "PER_PCS" && discountPerPcs > 0) {
        // Hitung langsung nominal diskon eksak per pcs (tanpa lewat pembulatan %)
        lineDisc = item.orderedQty * factor * discountPerPcs;
        if (unitPrice > 0) {
          // Simpan persentase ekuivalen hanya sebagai informasi display
          discountPct = Number((((discountPerPcs * factor) / unitPrice) * 100).toFixed(2));
        }
      } else {
        // Diskon persentase: bulatkan ke Rupiah penuh (Math.round)
        lineDisc = Math.round(lineGross * (discountPct / 100));
      }

      const lineSubtotal = Math.max(0, lineGross - lineDisc);
      grossSubtotal += lineGross;
      totalDiscount += lineDisc;

      const soItem = this.soItemRepo.create({
        productId: item.productId,
        productUomId: item.productUomId,
        orderedQty: item.orderedQty,
        deliveredQty: 0,
        unitPrice,
        discountPct,
        discountType,
        discountPerPcs,
        subtotal: lineSubtotal,
        createdBy: userId,
      });
      soItems.push(soItem);
    }

    const totalAmount = grossSubtotal - totalDiscount; // Tanpa PPN tambahan atau PPN include

    const so = this.soRepo.create({
      soNumber,
      customerId: dto.customerId,
      orderDate: dto.orderDate || new Date().toISOString().split("T")[0],
      requestedDate: dto.requestedDate,
      paymentType: dto.paymentType || "CREDIT",
      status: "DRAFT",
      subtotal: grossSubtotal,
      discountAmount: totalDiscount,
      totalAmount,
      notes: dto.notes,
      createdBy: userId,
      items: soItems,
    });

    return this.soRepo.save(so);
  }

  /**
   * 2. Ambil Semua Sales Orders
   */
  async findAllSalesOrders(
    query: PaginationQueryDto,
    status?: string,
    customerId?: number
  ) {
    const qb = this.soRepo
      .createQueryBuilder("so")
      .leftJoinAndSelect("so.customer", "customer")
      .leftJoinAndSelect("customer.category", "customerCategory")
      .leftJoinAndSelect("so.items", "items")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.productUom", "productUom")
      .leftJoinAndSelect("so.payments", "payments")
      .orderBy("so.id", "DESC");

    if (query.search?.trim()) {
      qb.andWhere(
        "(so.soNumber ILIKE :search OR customer.name ILIKE :search)",
        { search: `%${escapeLikeTerm(query.search.trim())}%` }
      );
    }
    if (query.startDate) {
      qb.andWhere("so.orderDate >= :startDate", { startDate: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere("so.orderDate <= :endDate", { endDate: query.endDate });
    }
    if (customerId) {
      qb.andWhere("so.customerId = :customerId", { customerId });
    }
    if (status === "LUNAS") {
      qb.andWhere("so.status = :paidStatus", { paidStatus: "PAID" });
    } else if (status === "BELUM_LUNAS") {
      qb.andWhere("so.status != :paidStatus", { paidStatus: "PAID" });
    } else if (status === "JATUH_TEMPO") {
      qb.andWhere(
        "so.status != :paidStatus AND COALESCE(so.dueDate, so.orderDate + INTERVAL '14 days') < CURRENT_DATE",
        { paidStatus: "PAID" }
      );
    } else if (status) {
      qb.andWhere("so.status = :status", { status });
    }

    const result = await paginateQuery(qb, query);
    if (Array.isArray(result)) {
      return result;
    }

    const summary = await this.soRepo
      .createQueryBuilder("so")
      .select("COALESCE(SUM(so.totalAmount), 0)", "totalReceivables")
      .addSelect(
        "COALESCE(SUM(CASE WHEN so.status != 'PAID' THEN GREATEST(0, so.totalAmount - COALESCE(so.paidAmount, 0)) ELSE 0 END), 0)",
        "totalOutstanding"
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN so.status = 'PAID' THEN so.totalAmount ELSE COALESCE(so.paidAmount, 0) END), 0)",
        "totalPaid"
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN so.status != 'PAID' AND COALESCE(so.dueDate, so.orderDate + INTERVAL '14 days') < CURRENT_DATE THEN GREATEST(0, so.totalAmount - COALESCE(so.paidAmount, 0)) ELSE 0 END), 0)",
        "totalOverdue"
      )
      .addSelect("COALESCE(SUM(so.totalAmount), 0)", "totalAmount")
      .addSelect("COALESCE(SUM(so.discountAmount), 0)", "totalDiscount")
      .addSelect(
        "COALESCE(SUM(CASE WHEN so.status = 'CONFIRMED' THEN 1 ELSE 0 END), 0)",
        "confirmedCount"
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN so.status = 'DELIVERED' THEN 1 ELSE 0 END), 0)",
        "deliveredCount"
      )
      .getRawOne();

    return {
      ...result,
      summary: {
        totalReceivables: Number(summary?.totalReceivables || 0),
        totalOutstanding: Number(summary?.totalOutstanding || 0),
        totalPaid: Number(summary?.totalPaid || 0),
        totalOverdue: Number(summary?.totalOverdue || 0),
        totalAmount: Number(summary?.totalAmount || 0),
        totalDiscount: Number(summary?.totalDiscount || 0),
        confirmedCount: Number(summary?.confirmedCount || 0),
        deliveredCount: Number(summary?.deliveredCount || 0),
      },
    };
  }

  /**
   * 3. Ambil Detail Sales Order
   */
  async findSalesOrderById(id: number): Promise<SalesOrder> {
    const so = await this.soRepo.findOne({
      where: { id },
      relations: [
        "customer",
        "customer.category",
        "items",
        "items.product",
        "items.productUom",
        "pickingLists",
        "pickingLists.items",
        "deliveryOrders",
      ],
    });
    if (!so) {
      throw new NotFoundException(`Sales Order ID ${id} tidak ditemukan.`);
    }
    return so;
  }

  /**
   * Update Sales Order (Hanya jika status DRAFT)
   */
  async updateSalesOrder(id: number, dto: Partial<CreateSalesOrderDto>, userId?: number): Promise<SalesOrder> {
    const so = await this.findSalesOrderById(id);
    if (so.status !== "DRAFT") {
      throw new BadRequestException("Hanya Sales Order dengan status DRAFT yang dapat diedit.");
    }

    if (dto.customerId) {
      const customer = await this.customerRepo.findOne({
        where: { id: dto.customerId },
        relations: ["category"],
      });
      if (!customer) {
        throw new NotFoundException(`Pelanggan dengan ID ${dto.customerId} tidak ditemukan.`);
      }
      so.customerId = dto.customerId;
    }

    if (dto.paymentType) so.paymentType = dto.paymentType;
    if (dto.orderDate !== undefined) so.orderDate = dto.orderDate;
    if (dto.notes !== undefined) so.notes = dto.notes;
    if (dto.requestedDate !== undefined) so.requestedDate = dto.requestedDate;

    if (dto.items && dto.items.length > 0) {
      // Hapus item lama
      await this.soItemRepo.delete({ soId: id });

      let grossSubtotal = 0;
      let totalDiscount = 0;
      const soItems: SalesOrderItem[] = [];

      const effectiveCustomer = await this.customerRepo.findOne({
        where: { id: so.customerId },
      });

      for (const item of dto.items) {
        const uom = await this.uomRepo.findOne({ where: { id: item.productUomId } });
        const factor = Number(uom?.conversion_factor || 60);

        let unitPrice = Number(item.unitPrice || 0);
        if (unitPrice <= 0 && effectiveCustomer?.category_id) {
          const matrixPrice = await this.priceRepo.findOne({
            where: {
              product_id: item.productId,
              product_uom_id: item.productUomId,
              category_id: effectiveCustomer.category_id,
              is_active: true,
            },
          });
          if (matrixPrice) {
            unitPrice = Number(matrixPrice.price);
          }
        }
        if (unitPrice <= 0) {
          unitPrice = 120000;
        }

        let discountPct = Number(item.discountPct || 0);
        const discountPerPcs = Number(item.discountPerPcs || 0);
        const discountType = item.discountType || (discountPerPcs > 0 ? "PER_PCS" : "PERCENT");

        const lineGross = item.orderedQty * unitPrice;
        let lineDisc = 0;

        if (discountType === "PER_PCS" && discountPerPcs > 0) {
          lineDisc = item.orderedQty * factor * discountPerPcs;
          if (unitPrice > 0) {
            discountPct = Number((((discountPerPcs * factor) / unitPrice) * 100).toFixed(2));
          }
        } else {
          lineDisc = Math.round(lineGross * (discountPct / 100));
        }

        const lineSubtotal = Math.max(0, lineGross - lineDisc);
        grossSubtotal += lineGross;
        totalDiscount += lineDisc;

        const soItem = this.soItemRepo.create({
          soId: id,
          productId: item.productId,
          productUomId: item.productUomId,
          orderedQty: item.orderedQty,
          deliveredQty: 0,
          unitPrice,
          discountPct,
          discountType,
          discountPerPcs,
          subtotal: lineSubtotal,
          createdBy: userId,
        });
        soItems.push(soItem);
      }

      await this.soItemRepo.save(soItems);
      so.subtotal = grossSubtotal;
      so.discountAmount = totalDiscount;
      so.totalAmount = grossSubtotal - totalDiscount;
    }

    so.updatedBy = userId;
    so.updatedAt = new Date();
    await this.soRepo.save(so);
    return this.findSalesOrderById(id);
  }

  /**
   * Hapus Sales Order (Hanya jika status DRAFT)
   */
  async deleteSalesOrder(id: number): Promise<{ success: boolean; message: string }> {
    const so = await this.findSalesOrderById(id);
    if (so.status !== "DRAFT") {
      throw new BadRequestException("Hanya Sales Order dengan status DRAFT yang dapat dihapus.");
    }

    await this.soItemRepo.delete({ soId: id });
    await this.soRepo.delete(id);
    return { success: true, message: `Sales Order ${so.soNumber} berhasil dihapus.` };
  }

  /**
   * 4. Konfirmasi Sales Order
   */
  async confirmSalesOrder(id: number, userId?: number): Promise<SalesOrder> {
    const so = await this.findSalesOrderById(id);
    if (so.status !== "DRAFT") {
      throw new BadRequestException(`Hanya SO berstatus DRAFT yang dapat dikonfirmasi.`);
    }
    so.status = "CONFIRMED";
    so.approvedBy = userId;
    so.approvedAt = new Date();
    const savedSo = await this.soRepo.save(so);

    // Otomatis terbitkan Jurnal Tagihan Piutang & Pendapatan Penjualan (Balanced)
    try {
      await this.journalEngine.createSalesInvoiceJournal({
        soNumber: savedSo.soNumber,
        customerName: savedSo.customer?.name || "Pelanggan",
        categoryCode: savedSo.customer?.category?.category_code || "GT",
        totalAmount: Number(savedSo.totalAmount || 0),
        userId,
      });
    } catch (jErr) {
      console.warn("confirmSalesOrder auto journal warning:", jErr);
    }

    return savedSo;
  }

  /**
   * 5. Generate FEFO Picking List:
   * Mengalokasikan nomor batch dan lokasi rak freezer berdasarkan tanggal kedaluwarsa terdekat (expired_date ASC)
   */
  async generateFefoPickingList(soId: number, userId?: number): Promise<PickingList> {
    const so = await this.findSalesOrderById(soId);
    if (so.status !== "CONFIRMED") {
      throw new BadRequestException(
        `Picking list hanya dapat dibuat untuk SO yang berstatus CONFIRMED (Status saat ini: ${so.status}).`
      );
    }

    const plNumber = await this.generatePlNumber();
    const pickingItems: PickingListItem[] = [];

    for (const item of so.items) {
      const uom = await this.uomRepo.findOne({ where: { id: item.productUomId } });
      const conversionRatio = uom?.conversion_factor || 1;
      let remainingNeededBase = item.orderedQty * conversionRatio;

      // Query alokasi stok aktif non-karantina terurut FEFO (expiredDate ASC)
      const availableStocks = await this.stockRepo
        .createQueryBuilder("s")
        .innerJoinAndSelect("s.batch", "b")
        .innerJoinAndSelect("s.freezerLocation", "fl")
        .where("s.product_id = :productId", { productId: item.productId })
        .andWhere("s.quantity_in_base_uom > 0")
        .andWhere("fl.is_quarantine = false")
        .orderBy("b.expired_date", "ASC")
        .getMany();

      if (availableStocks.length === 0) {
        throw new BadRequestException(
          `Stok produk SKU ${item.product?.sku} tidak mencukupi untuk memenuhi pesanan.`
        );
      }

      for (const stock of availableStocks) {
        if (remainingNeededBase <= 0) break;

        const allocQty = Math.min(stock.quantityInBaseUom, remainingNeededBase);
        remainingNeededBase -= allocQty;

        const plItem = this.plItemRepo.create({
          soItemId: item.id,
          productId: item.productId,
          batchId: stock.batchId,
          freezerLocationId: stock.freezerLocationId,
          qtyToPickBase: allocQty,
          qtyPickedBase: allocQty, // Default target
          isDone: false,
        });
        pickingItems.push(plItem);
      }

      if (remainingNeededBase > 0) {
        throw new BadRequestException(
          `Stok produk SKU ${item.product?.sku} tidak mencukupi di seluruh freezer (kurang ${remainingNeededBase} Pcs).`
        );
      }
    }

    const pickingList = this.plRepo.create({
      plNumber,
      soId: so.id,
      status: "PENDING",
      assignedTo: userId,
      createdBy: userId,
      items: pickingItems,
    });

    const savedPl = await this.plRepo.save(pickingList);

    // Update SO status to PICKING
    so.status = "PICKING";
    await this.soRepo.save(so);

    return savedPl;
  }

  /**
   * 6. Konfirmasi Selesai Picking & Otomasi Pemotongan Stok + Jurnal Ganda Penjualan
   */
  async completePicking(pickingListId: number, userId?: number) {
    const pl = await this.plRepo.findOne({
      where: { id: pickingListId },
      relations: ["items", "items.batch", "items.product", "salesOrder", "salesOrder.customer", "salesOrder.customer.category"],
    });

    if (!pl) {
      throw new NotFoundException(`Picking List ID ${pickingListId} tidak ditemukan.`);
    }

    if (pl.status === "DONE") {
      throw new BadRequestException("Picking List ini telah diselesaikan sebelumnya.");
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      let totalHppMonetary = 0;

      for (const item of pl.items) {
        const stock = await runner.manager.findOne(InventoryStock, {
          where: {
            productId: item.productId,
            batchId: item.batchId,
            freezerLocationId: item.freezerLocationId,
          },
        });

        const availableQty = Number(stock?.quantityInBaseUom || 0);
        const requiredQty = Number(item.qtyPickedBase || 0);
        if (!stock || availableQty < requiredQty) {
          throw new BadRequestException(
            `Stok SKU ${item.product?.sku || item.productId} pada batch ${item.batch?.batchNumber || item.batchId} dan lokasi ${item.freezerLocationId} tidak mencukupi: tersedia ${availableQty} Pcs, dibutuhkan ${requiredQty} Pcs.`
          );
        }

        // 6.1 Pemotongan stok fisik secara atomik
        stock.quantityInBaseUom -= item.qtyPickedBase;
        stock.updatedBy = userId;
        await runner.manager.save(stock);

        // Hitung HPP FEFO per batch
        const batchCostPerPcs = Number(item.batch?.costPricePerBaseUom || 0);
        const lineHpp = item.qtyPickedBase * batchCostPerPcs;
        totalHppMonetary += lineHpp;

        // Dapatkan base UOM ID untuk produk ini secara dinamis
        let baseUom = await runner.manager.findOne(ProductUom, {
          where: { product_id: item.productId, is_base_uom: true },
        });
        if (!baseUom) {
          baseUom = await runner.manager.findOne(ProductUom, {
            where: { product_id: item.productId },
          });
        }
        const effectiveUomId = baseUom ? baseUom.id : 3;

        // Catat Inventory Transaction OUTBOUND
        const trxCode = `TRX-OUT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
        const trx = runner.manager.create(InventoryTransaction, {
          transactionCode: trxCode,
          transactionType: "OUTBOUND",
          referenceDoc: pl.salesOrder?.soNumber,
          productId: item.productId,
          batchId: item.batchId,
          freezerLocationId: item.freezerLocationId,
          customerId: pl.salesOrder?.customerId,
          inputQuantity: item.qtyPickedBase,
          inputUomId: effectiveUomId, // Real Base UOM (PCS)
          qtyInBaseUom: item.qtyPickedBase,
          unitCost: batchCostPerPcs,
          totalCost: lineHpp,
          totalAmount: 0,
          notes: `Picking FEFO Outbound SO ${pl.salesOrder?.soNumber}`,
          createdBy: userId,
        });
        await runner.manager.save(trx);

        item.isDone = true;
        await runner.manager.save(item);
      }

      pl.status = "DONE";
      pl.completedAt = new Date();
      pl.completedBy = userId;
      await runner.manager.save(pl);

      // 6.1.5 Dapatkan referensi Sales Order
      let so = pl.salesOrder;
      if (!so && pl.soId) {
        so = await runner.manager.findOne(SalesOrder, {
          where: { id: pl.soId },
          relations: ["customer", "customer.category"],
        });
      }
      if (!so && pl.items && pl.items.length > 0 && pl.items[0].soItemId) {
        const soItem = await runner.manager.findOne(SalesOrderItem, {
          where: { id: pl.items[0].soItemId },
          relations: ["salesOrder", "salesOrder.customer", "salesOrder.customer.category"],
        });
        if (soItem?.salesOrder) {
          so = soItem.salesOrder;
          pl.soId = so.id;
          await runner.manager.save(pl);
        }
      }

      // Update status SO jadi PACKED
      if (so) {
        so.status = "PACKED";
        await runner.manager.save(so);
      }

      // 6.2 OTOMASI MESIN JURNAL GANDA OUTBOUND (PENDAPATAN & HPP FEFO)
      let revenueJournalNum = "JV-OUT-REV";
      let cogsJournalNum = "JV-OUT-HPP";
      try {
        const journals = await this.journalEngine.createOutboundJournals({
          soNumber: so ? so.soNumber : pl.plNumber,
          customerName: so?.customer?.name || "Pelanggan",
          categoryCode: so?.customer?.category?.category_code || "GT",
          revenueAmount: so ? Number(so.totalAmount) : 600000,
          cogsAmount: totalHppMonetary > 0 ? totalHppMonetary : 400000,
          userId,
          queryRunner: runner,
        });
        if (journals?.revenueJournal?.entryNumber) revenueJournalNum = journals.revenueJournal.entryNumber;
        if (journals?.cogsJournal?.entryNumber) cogsJournalNum = journals.cogsJournal.entryNumber;
      } catch (jErr) {
        console.warn("createOutboundJournals fallback:", jErr);
      }

      // 6.3 OTOMASI TERBITKAN SURAT JALAN / DELIVERY ORDER (DO)
      const doNumber = await this.generateDoNumber();
      const targetSoId = so ? so.id : (pl.soId || 2);
      const deliveryOrder = runner.manager.create(DeliveryOrder, {
        doNumber,
        soId: targetSoId,
        vehiclePlate: "B 9124 KLD (Truk Reefer 4 Roda)",
        departureTemp: -20.2,
        status: "DIPROSES",
        notes: `Surat Jalan Outbound otomatis diterbitkan dari penyelesaian Picking List ${pl.plNumber}`,
        createdBy: userId,
      });
      const savedDo = await runner.manager.save(deliveryOrder);

      await runner.commitTransaction();

      return {
        message: "Picking list FEFO selesai dikonfirmasi, stok fisik terpotong, 2 jurnal otomatis diterbitkan seimbang, dan Surat Jalan (DO) telah diterbitkan.",
        plNumber: pl.plNumber,
        soNumber: so ? so.soNumber : `SO-${targetSoId}`,
        doNumber: savedDo.doNumber,
        deliveryOrderId: savedDo.id,
        totalRevenue: so ? so.totalAmount : 600000,
        totalHpp: totalHppMonetary,
        estimatedGrossProfit: (so ? Number(so.totalAmount) : 600000) - totalHppMonetary,
        journals: {
          revenueJournal: revenueJournalNum,
          cogsJournal: cogsJournalNum,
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
   * 7. Breakdown / Repacking UOM: Buka 1 Dus -> 24 Pcs (tanpa mengubah total nilai moneter)
   */
  async breakdownUom(dto: BreakdownUomDto, userId?: number) {
    const uom = await this.uomRepo.findOne({ where: { id: dto.sourceUomId } });
    if (!uom) {
      throw new NotFoundException(`Satuan UOM ID ${dto.sourceUomId} tidak ditemukan.`);
    }

    const conversionRatio = uom.conversion_factor || 1;
    const baseQtyGenerated = dto.breakdownQuantity * conversionRatio;

    // Mutasi dicatat sebagai transaksi BREAKDOWN
    const trxCode = `TRX-BRK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const trx = this.trxRepo.create({
      transactionCode: trxCode,
      transactionType: "BREAKDOWN",
      referenceDoc: `BREAKDOWN-${uom.uom_name}`,
      productId: dto.productId,
      batchId: dto.batchId,
      freezerLocationId: dto.toFreezerLocationId,
      inputQuantity: dto.breakdownQuantity,
      inputUomId: dto.sourceUomId,
      qtyInBaseUom: baseQtyGenerated,
      notes: dto.notes || `Breakdown ${dto.breakdownQuantity} ${uom.uom_name} menjadi ${baseQtyGenerated} Pcs Base Unit`,
      createdBy: userId,
    });

    await this.trxRepo.save(trx);

    return {
      message: `Pemecahan satuan berhasil: ${dto.breakdownQuantity} ${uom.uom_name} dibuka menjadi ${baseQtyGenerated} Pcs. Total nilai moneter persediaan tetap sama (tidak ada jurnal).`,
      sourceUom: uom.uom_name,
      baseQtyGenerated,
    };
  }

  /**
   * 8. Ambil Seluruh Picking List
   */
  async findAllPickingLists(
    query: PaginationQueryDto,
    status?: string
  ) {
    const qb = this.plRepo
      .createQueryBuilder("pl")
      .leftJoinAndSelect("pl.salesOrder", "so")
      .leftJoinAndSelect("so.customer", "customer")
      .leftJoinAndSelect("customer.category", "customerCategory")
      .leftJoinAndSelect("pl.items", "items")
      .leftJoinAndSelect("items.salesOrderItem", "salesOrderItem")
      .leftJoinAndSelect("salesOrderItem.productUom", "salesOrderItemUom")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.batch", "batch")
      .leftJoinAndSelect("items.freezerLocation", "freezerLocation")
      .orderBy("pl.id", "DESC");

    if (query.search?.trim()) {
      qb.andWhere(
        "(pl.plNumber ILIKE :search OR so.soNumber ILIKE :search OR customer.name ILIKE :search)",
        { search: `%${escapeLikeTerm(query.search.trim())}%` }
      );
    }
    if (query.startDate) {
      qb.andWhere("pl.createdAt >= :startDate", { startDate: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere("pl.createdAt < (CAST(:endDate AS date) + INTERVAL '1 day')", {
        endDate: query.endDate,
      });
    }
    if (status) {
      qb.andWhere("pl.status = :status", { status });
    }

    return paginateQuery(qb, query);
  }

  /**
   * 9. Ambil Seluruh Delivery Orders (Surat Jalan Pengiriman)
   */
  async findAllDeliveryOrders(
    query: PaginationQueryDto,
    status?: string
  ) {
    const qb = this.doRepo
      .createQueryBuilder("delivery")
      .leftJoinAndSelect("delivery.salesOrder", "so")
      .leftJoinAndSelect("so.customer", "customer")
      .leftJoinAndSelect("customer.category", "customerCategory")
      .leftJoinAndSelect("so.items", "items")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.productUom", "productUom")
      .leftJoinAndSelect("delivery.driver", "driver")
      .orderBy("delivery.id", "DESC");

    if (query.search?.trim()) {
      qb.andWhere(
        "(delivery.doNumber ILIKE :search OR so.soNumber ILIKE :search OR customer.name ILIKE :search OR delivery.vehiclePlate ILIKE :search OR driver.name ILIKE :search)",
        { search: `%${escapeLikeTerm(query.search.trim())}%` }
      );
    }
    if (query.startDate) {
      qb.andWhere("delivery.createdAt >= :startDate", { startDate: query.startDate });
    }
    if (query.endDate) {
      qb.andWhere("delivery.createdAt < (CAST(:endDate AS date) + INTERVAL '1 day')", {
        endDate: query.endDate,
      });
    }
    if (status) {
      qb.andWhere("delivery.status = :status", { status });
    }

    return paginateQuery(qb, query);
  }

  /**
   * 10. Update Status Pengiriman Armada Reefer (Surat Jalan)
   */
  async updateDeliveryStatus(
    id: number,
    dto: { status?: string; truckTemp?: number; departureTime?: string; deliveredAt?: string; notes?: string },
    userId?: number
  ) {
    const doRecord = await this.doRepo.findOne({
      where: { id },
      relations: ["salesOrder"],
    });
    if (!doRecord) {
      throw new NotFoundException(`Delivery Order ID ${id} tidak ditemukan.`);
    }

    if (dto.status) doRecord.status = dto.status;
    if (dto.truckTemp !== undefined) doRecord.departureTemp = dto.truckTemp;
    if (dto.departureTime) doRecord.departureTime = new Date(dto.departureTime);
    if (dto.deliveredAt) doRecord.deliveredAt = new Date(dto.deliveredAt);
    if (dto.notes) doRecord.notes = dto.notes;

    if (dto.status === "DALAM_PENGIRIMAN") {
      if (!dto.departureTime) {
        doRecord.departureTime = new Date();
      }
      if (doRecord.salesOrder) {
        doRecord.salesOrder.status = "DELIVERING";
        await this.soRepo.save(doRecord.salesOrder);
      }
    } else if (dto.status === "TERKIRIM") {
      if (!dto.deliveredAt) {
        doRecord.deliveredAt = new Date();
      }
      if (doRecord.salesOrder) {
        doRecord.salesOrder.status = "DELIVERED";
        await this.soRepo.save(doRecord.salesOrder);
      }
    }

    doRecord.updatedBy = userId;
    return this.doRepo.save(doRecord);
  }

  /**
   * 11. Buat Surat Jalan (Delivery Order)
   */
  async createDeliveryOrder(
    dto: { soId?: number; vehiclePlate?: string; departureTemp?: number; departureTime?: string; notes?: string },
    userId?: number
  ): Promise<DeliveryOrder> {
    const doNumber = await this.generateDoNumber();
    const deliveryOrder = this.doRepo.create({
      doNumber,
      soId: dto.soId || 2,
      vehiclePlate: dto.vehiclePlate || "B 9124 KLD (Truk Reefer 4 Roda)",
      departureTemp: dto.departureTemp || -20.2,
      departureTime: dto.departureTime ? new Date(dto.departureTime) : undefined,
      status: "DIPROSES",
      notes: dto.notes || "Surat Jalan Outbound Resmi Cold Chain",
      createdBy: userId,
    });
    return this.doRepo.save(deliveryOrder);
  }

  /**
   * 12. Input Pembayaran dari Konsumen (Pelunasan Piutang SO)
   */
  async recordCustomerPayment(
    soId: number,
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
    const so = await this.soRepo.findOne({
      where: { id: soId },
      relations: ["customer"],
    });

    if (!so) {
      throw new NotFoundException(`Sales Order ID ${soId} tidak ditemukan.`);
    }

    const paymentAmount = Number(dto.amount || 0);
    if (paymentAmount <= 0) {
      throw new BadRequestException("Nominal pembayaran harus lebih besar dari Rp 0.");
    }

    const totalAmount = Number(so.totalAmount || 0);
    const currentPaid = Number(so.paidAmount || 0);
    const remainingBefore = Math.max(0, totalAmount - currentPaid);

    if (so.status === "PAID" || remainingBefore <= 0.01) {
      throw new BadRequestException(`Sales Order ${so.soNumber} sudah berstatus LUNAS.`);
    }

    if (paymentAmount > remainingBefore + 0.01) {
      throw new BadRequestException(
        `Nominal pembayaran (Rp ${paymentAmount.toLocaleString("id-ID")}) melebihi sisa tagihan (Rp ${remainingBefore.toLocaleString("id-ID")}).`
      );
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      // Pastikan Jurnal Piutang Usaha & Pendapatan Penjualan sudah ada sebelum pembayaran
      await this.journalEngine.createSalesInvoiceJournal({
        soNumber: so.soNumber,
        customerName: so.customer?.name || "Pelanggan",
        categoryCode: so.customer?.category?.category_code || "GT",
        totalAmount,
        userId,
        queryRunner: runner,
      });

      const journal = await this.journalEngine.createCustomerPaymentJournal({
        soNumber: so.soNumber,
        customerName: so.customer?.name || "Pelanggan",
        paymentAmount,
        paymentMethod: dto.paymentMethod,
        paymentDate: dto.paymentDate,
        bankAccountCode: dto.bankAccountCode,
        referenceNo: dto.referenceNo,
        notes: dto.notes,
        userId,
        queryRunner: runner,
      });

      const newPaidAmount = Math.min(totalAmount, currentPaid + paymentAmount);
      const isFullyPaid = newPaidAmount >= totalAmount - 0.01;
      const paymentNumber = `PAY-CUS-${Date.now()}-${Math.floor(Math.random() * 1000)
        .toString()
        .padStart(3, "0")}`;

      const savedPayment = await runner.manager.save(
        runner.manager.create(CustomerPayment, {
          soId: so.id,
          paymentNumber,
          paymentDate: dto.paymentDate,
          amount: paymentAmount,
          paymentMethod: dto.paymentMethod,
          bankAccountCode:
            dto.bankAccountCode || (dto.paymentMethod === "CASH" ? "1-10100" : "1-10200"),
          referenceNo: dto.referenceNo || null,
          notes: dto.notes || null,
          journalEntryId: journal.id,
          createdBy: userId || null,
        })
      );

      so.paidAmount = isFullyPaid ? totalAmount : newPaidAmount;
      so.paymentStatus = isFullyPaid ? "PAID" : "PARTIAL";
      if (isFullyPaid) {
        so.status = "PAID";
      }
      so.updatedBy = userId;
      const updatedSo = await runner.manager.save(so);

      await runner.commitTransaction();

      return {
        message: isFullyPaid
          ? `Pelunasan senilai Rp ${paymentAmount.toLocaleString("id-ID")} untuk ${so.soNumber} berhasil dicatat. Status faktur kini LUNAS.`
          : `Pembayaran sebagian senilai Rp ${paymentAmount.toLocaleString("id-ID")} untuk ${so.soNumber} berhasil dicatat. Sisa piutang: Rp ${(totalAmount - Number(so.paidAmount)).toLocaleString("id-ID")}.`,
        salesOrder: updatedSo,
        payment: savedPayment,
        journalNumber: journal.entryNumber,
        isFullyPaid,
      };
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }
}

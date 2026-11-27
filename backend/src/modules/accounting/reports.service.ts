import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, Between, DataSource } from "typeorm";
import { JournalEntry } from "./entities/journal-entry.entity";
import { JournalLine } from "./entities/journal-line.entity";
import { ChartOfAccount } from "./entities/chart-of-account.entity";
import { InventoryStock } from "../inbound/entities/inventory-stock.entity";
import { InventoryTransaction } from "../inbound/entities/inventory-transaction.entity";
import { SalesOrder } from "../outbound/entities/sales-order.entity";

@Injectable()
export class AccountingReportsService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
    @InjectRepository(JournalLine)
    private readonly lineRepo: Repository<JournalLine>,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    @InjectRepository(InventoryStock)
    private readonly stockRepo: Repository<InventoryStock>,
    @InjectRepository(InventoryTransaction)
    private readonly txRepo: Repository<InventoryTransaction>,
    private readonly dataSource: DataSource
  ) {}

  /**
   * Laporan Jurnal Umum (General Journal)
   */
  async getGeneralJournal(params: {
    startDate?: string;
    endDate?: string;
    referenceType?: string;
  }) {
    let qb = this.journalRepo
      .createQueryBuilder("j")
      .leftJoinAndSelect("j.lines", "l")
      .leftJoinAndSelect("l.account", "acc")
      .orderBy("j.transaction_date", "DESC")
      .addOrderBy("j.id", "DESC");

    if (params.referenceType) {
      qb = qb.andWhere("j.reference_type = :refType", {
        refType: params.referenceType,
      });
    }

    if (params.startDate && params.endDate) {
      qb = qb.andWhere("j.transaction_date BETWEEN :start AND :end", {
        start: params.startDate,
        end: params.endDate,
      });
    }

    const entries = await qb.getMany();

    const totalDebit = entries.reduce((sum, e) => {
      return (
        sum +
        (e.lines || []).reduce((s, l) => s + Number(l.debitAmount || 0), 0)
      );
    }, 0);

    const totalCredit = entries.reduce((sum, e) => {
      return (
        sum +
        (e.lines || []).reduce((s, l) => s + Number(l.creditAmount || 0), 0)
      );
    }, 0);

    return {
      period: {
        startDate: params.startDate || "Semua",
        endDate: params.endDate || "Semua",
      },
      summary: {
        totalEntries: entries.length,
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
      },
      entries,
    };
  }

  /**
   * Laporan Buku Besar (General Ledger) per Akun
   */
  async getGeneralLedger(accountCode: string) {
    const account = await this.coaRepo.findOne({
      where: { account_code: accountCode, is_deleted: false },
    });
    if (!account) {
      throw new NotFoundException(`Akun COA '${accountCode}' tidak ditemukan.`);
    }

    const lines = await this.lineRepo
      .createQueryBuilder("l")
      .innerJoinAndSelect("l.journal", "j")
      .where("l.account_id = :accId", { accId: account.id })
      .andWhere("j.is_posted = TRUE")
      .orderBy("j.transaction_date", "ASC")
      .addOrderBy("l.id", "ASC")
      .getMany();

    let runningBalance = 0;
    const isNormalDebit = account.normal_balance === "DEBIT";

    const ledgerEntries = lines.map((line) => {
      const debit = Number(line.debitAmount || 0);
      const credit = Number(line.creditAmount || 0);

      if (isNormalDebit) {
        runningBalance += debit - credit;
      } else {
        runningBalance += credit - debit;
      }

      return {
        id: line.id,
        entryDate: line.journal.transactionDate,
        entryNumber: line.journal.entryNumber,
        referenceType: line.journal.referenceType,
        description: line.description || line.journal.description,
        debit,
        credit,
        runningBalance,
      };
    });

    return {
      account: {
        code: account.account_code,
        name: account.account_name,
        type: account.account_type,
        normalBalance: account.normal_balance,
      },
      totalTransactions: ledgerEntries.length,
      endingBalance: runningBalance,
      entries: ledgerEntries,
    };
  }

  /**
   * Laporan Neraca Saldo (Trial Balance)
   */
  async getTrialBalance() {
    // Auto-sync: Pastikan seluruh SO yang berstatus CONFIRMED, PACKED, SHIPPED, DELIVERED, atau PAID tersinkronkan ke jurnal
    try {
      const sos = await this.dataSource.getRepository(SalesOrder).find({
        where: [
          { status: "PAID" },
          { status: "CONFIRMED" },
          { status: "PACKED" },
          { status: "SHIPPED" },
          { status: "DELIVERED" },
        ],
        relations: ["customer", "customer.category"],
      });

      for (const so of sos) {
        const total = Number(so.totalAmount || 0);
        if (total <= 0) continue;

        // 1. Cek atau sinkronkan jurnal tagihan piutang penjualan
        const existingInv = await this.journalRepo.findOne({
          where: [
            { referenceCode: so.soNumber, referenceType: "OUTBOUND_INVOICE" },
            { referenceCode: so.soNumber, referenceType: "OUTBOUND" },
          ],
        });

        if (!existingInv) {
          const accRec = await this.coaRepo.findOne({ where: { account_code: "1-10300" } });
          const accRev = await this.coaRepo.findOne({ where: { account_code: "4-10100" } });
          if (accRec && accRev) {
            const entryNumber = `JV-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
            const jv = this.journalRepo.create({
              entryNumber,
              transactionDate: so.orderDate ? new Date(so.orderDate).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
              referenceType: "OUTBOUND_INVOICE",
              referenceCode: so.soNumber,
              description: `Pengakuan Pendapatan & Piutang Penjualan SO ${so.soNumber} - ${so.customer?.name || "Pelanggan"}`,
              totalDebit: total,
              totalCredit: total,
              isPosted: true,
            });
            const savedJv = await this.journalRepo.save(jv);
            await this.lineRepo.save([
              this.lineRepo.create({
                journalId: savedJv.id,
                accountId: accRec.id,
                description: `Piutang Usaha SO ${so.soNumber}`,
                debitAmount: total,
                creditAmount: 0,
              }),
              this.lineRepo.create({
                journalId: savedJv.id,
                accountId: accRev.id,
                description: `Pendapatan Penjualan SO ${so.soNumber}`,
                debitAmount: 0,
                creditAmount: total,
              }),
            ]);
          }
        }

        // 2. Jika SO berstatus PAID, pastikan jurnal pelunasan kas/bank tersedia
        if (so.status === "PAID") {
          const existingPay = await this.journalRepo.findOne({
            where: { referenceCode: so.soNumber, referenceType: "PAYMENT_RECEIPT" },
          });
          if (!existingPay) {
            const accBank = (await this.coaRepo.findOne({ where: { account_code: "1-10200" } })) ||
                            (await this.coaRepo.findOne({ where: { account_code: "1-10100" } }));
            const accRec = await this.coaRepo.findOne({ where: { account_code: "1-10300" } });
            if (accBank && accRec) {
              const entryNumber = `JV-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
              const jv = this.journalRepo.create({
                entryNumber,
                transactionDate: new Date().toISOString().split("T")[0],
                referenceType: "PAYMENT_RECEIPT",
                referenceCode: so.soNumber,
                description: `Penerimaan Pembayaran Pelunasan SO ${so.soNumber} dari ${so.customer?.name || "Pelanggan"}`,
                totalDebit: total,
                totalCredit: total,
                isPosted: true,
              });
              const savedJv = await this.journalRepo.save(jv);
              await this.lineRepo.save([
                this.lineRepo.create({
                  journalId: savedJv.id,
                  accountId: accBank.id,
                  description: `Penerimaan Kas/Bank Pelunasan SO ${so.soNumber}`,
                  debitAmount: total,
                  creditAmount: 0,
                }),
                this.lineRepo.create({
                  journalId: savedJv.id,
                  accountId: accRec.id,
                  description: `Pelunasan Piutang Usaha SO ${so.soNumber}`,
                  debitAmount: 0,
                  creditAmount: total,
                }),
              ]);
            }
          }
        }

        // 3. Cek atau sinkronkan jurnal HPP FEFO jika SO sudah memiliki Picking List berstatus DONE
        const existingCogs = await this.journalRepo
          .createQueryBuilder("j")
          .where("j.reference_code = :soNum", { soNum: so.soNumber })
          .andWhere("j.description LIKE :desc", { desc: "%HPP FEFO%" })
          .getOne();

        if (!existingCogs) {
          const hppRows = await this.dataSource.query(
            `SELECT COALESCE(SUM(pli.qty_picked_base * pb.cost_price_per_base_uom), 0) AS total_hpp,
                    MAX(pl.completed_at) AS completed_at
             FROM picking_lists pl
             JOIN picking_list_items pli ON pli.pl_id = pl.id
             JOIN product_batches pb ON pb.id = pli.batch_id
             WHERE pl.so_id = $1 AND pl.status = 'DONE'`,
            [so.id]
          );
          const totalHpp = Number(hppRows?.[0]?.total_hpp || 0);
          if (totalHpp > 0) {
            const accCogs = await this.coaRepo.findOne({ where: { account_code: "5-10100" } });
            const accInv = await this.coaRepo.findOne({ where: { account_code: "1-10400" } });
            if (accCogs && accInv) {
              const entryNumber = `JV-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
              const completedDate = hppRows?.[0]?.completed_at
                ? new Date(hppRows[0].completed_at).toISOString().split("T")[0]
                : (so.orderDate ? new Date(so.orderDate).toISOString().split("T")[0] : new Date().toISOString().split("T")[0]);
              const jv = this.journalRepo.create({
                entryNumber,
                transactionDate: completedDate,
                referenceType: "OUTBOUND",
                referenceCode: so.soNumber,
                description: `Pengakuan HPP FEFO Pengeluaran Stok SO ${so.soNumber}`,
                totalDebit: totalHpp,
                totalCredit: totalHpp,
                isPosted: true,
              });
              const savedJv = await this.journalRepo.save(jv);
              await this.lineRepo.save([
                this.lineRepo.create({
                  journalId: savedJv.id,
                  accountId: accCogs.id,
                  description: `Beban Pokok Penjualan (HPP) FEFO SO ${so.soNumber}`,
                  debitAmount: totalHpp,
                  creditAmount: 0,
                }),
                this.lineRepo.create({
                  journalId: savedJv.id,
                  accountId: accInv.id,
                  description: `Pengurangan Persediaan Es Krim Gudang SO ${so.soNumber}`,
                  debitAmount: 0,
                  creditAmount: totalHpp,
                }),
              ]);
            }
          }
        }
      }
    } catch (e) {
      // Abaikan jika tabel belum siap
    }

    const leafAccounts = await this.coaRepo.find({
      where: { is_header: false, is_active: true, is_deleted: false },
      order: { account_code: "ASC" },
    });

    const lines = await this.lineRepo
      .createQueryBuilder("l")
      .innerJoin("l.journal", "j")
      .select("l.account_id", "accountId")
      .addSelect("SUM(l.debit_amount)", "totalDebit")
      .addSelect("SUM(l.credit_amount)", "totalCredit")
      .where("j.is_posted = TRUE")
      .groupBy("l.account_id")
      .getRawMany();

    const lineMap = new Map<number, { debit: number; credit: number }>();
    lines.forEach((r) => {
      lineMap.set(Number(r.accountId), {
        debit: Number(r.totalDebit || 0),
        credit: Number(r.totalCredit || 0),
      });
    });

    let grandTotalDebit = 0;
    let grandTotalCredit = 0;

    const rows = leafAccounts.map((acc) => {
      const tx = lineMap.get(acc.id) || { debit: 0, credit: 0 };
      const isDebit = acc.normal_balance === "DEBIT";

      let debitBalance = 0;
      let creditBalance = 0;

      if (isDebit) {
        const net = tx.debit - tx.credit;
        if (net >= 0) {
          debitBalance = net;
        } else {
          creditBalance = Math.abs(net);
        }
      } else {
        const net = tx.credit - tx.debit;
        if (net >= 0) {
          creditBalance = net;
        } else {
          debitBalance = Math.abs(net);
        }
      }

      grandTotalDebit += debitBalance;
      grandTotalCredit += creditBalance;

      return {
        id: acc.id,
        accountCode: acc.account_code,
        accountName: acc.account_name,
        accountType: acc.account_type,
        normalBalance: acc.normal_balance,
        debit: debitBalance,
        credit: creditBalance,
      };
    });

    return {
      asOfDate: new Date().toISOString().split("T")[0],
      isBalanced: Math.abs(grandTotalDebit - grandTotalCredit) < 0.01,
      grandTotalDebit,
      grandTotalCredit,
      rows,
    };
  }

  /**
   * Laporan Laba Rugi (Income Statement)
   */
  async getIncomeStatement() {
    const trial = await this.getTrialBalance();

    const revenues = trial.rows.filter((r) => r.accountType === "REVENUE");
    const cogs = trial.rows.filter((r) => r.accountType === "COGS");
    const expenses = trial.rows.filter((r) => r.accountType === "EXPENSE");

    const totalRevenue = revenues.reduce((s, r) => s + (r.credit - r.debit), 0);
    const totalCogs = cogs.reduce((s, r) => s + (r.debit - r.credit), 0);
    const grossProfit = totalRevenue - totalCogs;
    const grossMarginPct =
      totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

    const totalExpense = expenses.reduce((s, r) => s + (r.debit - r.credit), 0);
    const netOperatingIncome = grossProfit - totalExpense;
    const netMarginPct =
      totalRevenue > 0 ? (netOperatingIncome / totalRevenue) * 100 : 0;

    return {
      period: "Tahun Berjalan 2026",
      revenue: {
        items: revenues,
        total: totalRevenue,
      },
      cogs: {
        items: cogs,
        total: totalCogs,
      },
      grossProfit,
      grossMarginPct: Number(grossMarginPct.toFixed(2)),
      expense: {
        items: expenses,
        total: totalExpense,
      },
      netOperatingIncome,
      netMarginPct: Number(netMarginPct.toFixed(2)),
    };
  }

  /**
   * Laporan Neraca (Balance Sheet)
   */
  async getBalanceSheet() {
    const trial = await this.getTrialBalance();
    const incomeStmt = await this.getIncomeStatement();

    const assets = trial.rows.filter((r) => r.accountType === "ASSET");
    const liabilities = trial.rows.filter((r) => r.accountType === "LIABILITY");
    const equities = trial.rows.filter((r) => r.accountType === "EQUITY");

    const totalAssets = assets.reduce((s, r) => s + (r.debit - r.credit), 0);
    const totalLiabilities = liabilities.reduce(
      (s, r) => s + (r.credit - r.debit),
      0
    );
    const baseEquities = equities.reduce((s, r) => s + (r.credit - r.debit), 0);

    // Laba Berjalan ditambahkan ke Ekuitas
    const retainedEarnings = incomeStmt.netOperatingIncome;
    const totalEquities = baseEquities + retainedEarnings;
    const totalLiabilitiesAndEquity = totalLiabilities + totalEquities;

    return {
      asOfDate: new Date().toISOString().split("T")[0],
      isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 1.0,
      assets: {
        items: assets,
        total: totalAssets,
      },
      liabilities: {
        items: liabilities,
        total: totalLiabilities,
      },
      equity: {
        items: equities,
        retainedEarnings,
        total: totalEquities,
      },
      totalLiabilitiesAndEquity,
    };
  }

  /**
   * Laporan Mutasi Persediaan (Stock Movement Card)
   * Agregasi mutasi riil: Stok Awal, Masuk (PO Inbound), Keluar (SO Picking), Saldo Akhir, Valuasi
   */
  async getStockMovement() {
    // 1. Ambil seluruh data stok fisik saat ini
    const stocks = await this.stockRepo
      .createQueryBuilder("s")
      .innerJoinAndSelect("s.product", "p")
      .leftJoinAndSelect("p.uoms", "uoms")
      .innerJoinAndSelect("s.batch", "b")
      .innerJoinAndSelect("s.freezerLocation", "fl")
      .orderBy("p.name", "ASC")
      .addOrderBy("b.expired_date", "ASC")
      .getMany();

    // 2. Ambil seluruh transaksi inventaris untuk menghitung mutasi riil
    const txs = await this.txRepo
      .createQueryBuilder("t")
      .select("t.product_id", "productId")
      .addSelect("t.batch_id", "batchId")
      .addSelect("t.transaction_type", "type")
      .addSelect("t.reference_doc", "refDoc")
      .addSelect("SUM(t.qty_in_base_uom)", "totalQtyBase")
      .groupBy("t.product_id")
      .addGroupBy("t.batch_id")
      .addGroupBy("t.transaction_type")
      .addGroupBy("t.reference_doc")
      .getRawMany();

    // Petakan transaksi per (productId_batchId)
    const txMap = new Map<
      string,
      {
        inflowBase: number;
        inflowDocs: Set<string>;
        outflowBase: number;
        outflowDocs: Set<string>;
      }
    >();

    txs.forEach((row) => {
      const key = `${row.productId}_${row.batchId}`;
      if (!txMap.has(key)) {
        txMap.set(key, {
          inflowBase: 0,
          inflowDocs: new Set<string>(),
          outflowBase: 0,
          outflowDocs: new Set<string>(),
        });
      }
      const item = txMap.get(key)!;
      const qty = Number(row.totalQtyBase || 0);
      const ref = row.refDoc || "";

      if (row.type === "INBOUND") {
        item.inflowBase += qty;
        if (ref) item.inflowDocs.add(ref);
      } else if (row.type === "OUTBOUND") {
        item.outflowBase += qty;
        if (ref) item.outflowDocs.add(ref);
      }
    });

    // 3. Gabungkan data stok fisik dan mutasi transaksi
    return stocks.map((s, idx) => {
      const key = `${s.productId}_${s.batchId}`;
      const txData = txMap.get(key) || {
        inflowBase: 0,
        inflowDocs: new Set<string>(),
        outflowBase: 0,
        outflowDocs: new Set<string>(),
      };

      const dusUom = s.product?.uoms?.find(
        (u) => u.uom_name === "DUS"
      );
      const factor = dusUom?.conversion_factor || 60;

      const endingPcs = Number(s.quantityInBaseUom || 0);
      const endingDus = Math.round(endingPcs / factor);

      let inflowPcs = txData.inflowBase;
      let outflowPcs = txData.outflowBase;

      // Fallback jika belum ada record transaksi spesifik
      if (inflowPcs === 0 && outflowPcs === 0 && endingPcs > 0) {
        inflowPcs = endingPcs;
      }

      const initialPcs = Math.max(0, endingPcs + outflowPcs - inflowPcs);
      const initialDus = Math.round(initialPcs / factor);
      const inflowDus = Math.round(inflowPcs / factor);
      const outflowDus = Math.round(outflowPcs / factor);

      const hpp = Number(s.batch?.costPricePerBaseUom || 1000);
      const expDate = s.batch?.expiredDate
        ? new Date(s.batch.expiredDate).toISOString().split("T")[0]
        : "2027-10-25";
      const loc = s.freezerLocation?.location_code || "FRZ-A1";

      const inflowDesc =
        txData.inflowDocs.size > 0
          ? Array.from(txData.inflowDocs)
              .map((d) => `Penerimaan ${d} (Inbound QC)`)
              .join(", ")
          : inflowPcs > 0
          ? "Penerimaan Stok (Inbound QC)"
          : "-";

      const outflowDesc =
        txData.outflowDocs.size > 0
          ? Array.from(txData.outflowDocs)
              .map((d) => `Picking ${d}`)
              .join(", ")
          : outflowPcs > 0
          ? "Pengeluaran SO (Picking)"
          : "-";

      return {
        id: s.id || idx + 1,
        productId: s.productId,
        productCode: s.product?.sku || `SKU-${s.productId}`,
        productName: s.product?.name || "Es Krim Korudo",
        batchNumber: s.batch?.batchNumber || `BATCH-${s.id}`,
        expiredDate: expDate,
        locationCode: s.freezerLocation?.location_name
          ? `${loc} (${s.freezerLocation.location_name})`
          : `${loc} / RAK-01`,
        conversionFactor: factor,
        initialStockDus: initialDus,
        initialStockPcs: initialPcs,
        inflowDus,
        inflowPcs,
        inflowDesc,
        outflowDus,
        outflowPcs,
        outflowDesc,
        endingStockDus: endingDus,
        endingStockPcs: endingPcs,
        hppPerPcs: Math.round(hpp),
        endingValuation: endingPcs * hpp,
      };
    });
  }

  /**
   * Laporan Penjualan (Sales Report)
   * Filter: Periode (startDate s/d endDate), Product (productId), Customer (customerId)
   */
  async getSalesReport(params: {
    startDate?: string;
    endDate?: string;
    productId?: number;
    customerId?: number;
  }) {
    let qb = this.dataSource
      .getRepository(SalesOrder)
      .createQueryBuilder("so")
      .leftJoinAndSelect("so.customer", "customer")
      .leftJoinAndSelect("customer.category", "customerCategory")
      .leftJoinAndSelect("so.items", "items")
      .leftJoinAndSelect("items.product", "product")
      .leftJoinAndSelect("items.productUom", "productUom")
      .orderBy("so.order_date", "DESC")
      .addOrderBy("so.id", "DESC");

    if (params.startDate) {
      qb = qb.andWhere("so.order_date >= :startDate", { startDate: params.startDate });
    }
    if (params.endDate) {
      qb = qb.andWhere("so.order_date <= :endDate", { endDate: params.endDate });
    }
    if (params.customerId) {
      qb = qb.andWhere("so.customer_id = :customerId", { customerId: params.customerId });
    }

    const orders = await qb.getMany();

    const allItems: any[] = [];
    orders.forEach((so) => {
      (so.items || []).forEach((it) => {
        if (params.productId && Number(it.productId) !== Number(params.productId)) {
          return;
        }
        const factor = Number(it.productUom?.conversion_factor || 1);
        const qtyDus = Number(it.orderedQty || 0);
        const qtyPcs = qtyDus * factor;
        const price = Number(it.unitPrice || 0);
        const disc = Number(it.discountPct || 0);
        const subtotal = Number(it.subtotal || qtyDus * price * (1 - disc / 100));

        allItems.push({
          soId: so.id,
          soNumber: so.soNumber,
          orderDate: so.orderDate,
          dueDate: so.dueDate,
          status: so.status,
          paymentType: so.paymentType,
          customerId: so.customerId,
          customerName: so.customer?.name || "-",
          customerCode: so.customer?.customer_code || "-",
          customerCategory: so.customer?.category?.category_name || "General Trade",
          itemId: it.id,
          productId: it.productId,
          sku: it.product?.sku || "-",
          productName: it.product?.name || "-",
          uom: it.productUom?.uom_name || "DUS",
          conversionFactor: factor,
          orderedQty: qtyDus,
          orderedQtyPcs: qtyPcs,
          deliveredQty: Number(it.deliveredQty || 0),
          unitPrice: price,
          discountPct: disc,
          subtotal: subtotal,
        });
      });
    });

    const totalRevenue = allItems.reduce((sum, it) => sum + it.subtotal, 0);
    const totalVolumeDus = allItems.reduce((sum, it) => sum + it.orderedQty, 0);
    const totalVolumePcs = allItems.reduce((sum, it) => sum + it.orderedQtyPcs, 0);
    const uniqueSoCount = new Set(allItems.map((it) => it.soId)).size;
    const averageOrderValue = uniqueSoCount > 0 ? totalRevenue / uniqueSoCount : 0;

    // Grouping per Customer
    const custMap = new Map<number, any>();
    allItems.forEach((it) => {
      const existing = custMap.get(it.customerId) || {
        customerId: it.customerId,
        customerName: it.customerName,
        customerCode: it.customerCode,
        customerCategory: it.customerCategory,
        soIds: new Set<number>(),
        totalDus: 0,
        totalPcs: 0,
        totalAmount: 0,
      };
      existing.soIds.add(it.soId);
      existing.totalDus += it.orderedQty;
      existing.totalPcs += it.orderedQtyPcs;
      existing.totalAmount += it.subtotal;
      custMap.set(it.customerId, existing);
    });

    const salesByCustomer = Array.from(custMap.values())
      .map((c) => ({
        customerId: c.customerId,
        customerName: c.customerName,
        customerCode: c.customerCode,
        customerCategory: c.customerCategory,
        orderCount: c.soIds.size,
        totalDus: c.totalDus,
        totalPcs: c.totalPcs,
        totalAmount: c.totalAmount,
        revenueContributionPct: totalRevenue > 0 ? (c.totalAmount / totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // Grouping per Product
    const prodMap = new Map<number, any>();
    allItems.forEach((it) => {
      const existing = prodMap.get(it.productId) || {
        productId: it.productId,
        sku: it.sku,
        productName: it.productName,
        uom: it.uom,
        totalDus: 0,
        totalPcs: 0,
        totalRevenue: 0,
      };
      existing.totalDus += it.orderedQty;
      existing.totalPcs += it.orderedQtyPcs;
      existing.totalRevenue += it.subtotal;
      prodMap.set(it.productId, existing);
    });

    const salesByProduct = Array.from(prodMap.values())
      .map((p) => ({
        productId: p.productId,
        sku: p.sku,
        productName: p.productName,
        uom: p.uom,
        totalDus: p.totalDus,
        totalPcs: p.totalPcs,
        totalRevenue: p.totalRevenue,
        revenueContributionPct: totalRevenue > 0 ? (p.totalRevenue / totalRevenue) * 100 : 0,
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue);

    return {
      period: {
        startDate: params.startDate || "Semua",
        endDate: params.endDate || "Semua",
      },
      filters: {
        productId: params.productId || null,
        customerId: params.customerId || null,
      },
      summary: {
        totalRevenue,
        totalVolumeDus,
        totalVolumePcs,
        totalOrders: uniqueSoCount,
        averageOrderValue,
      },
      salesByCustomer,
      salesByProduct,
      items: allItems,
    };
  }
}

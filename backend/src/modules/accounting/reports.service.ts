import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, Between, DataSource } from "typeorm";
import { JournalEntry } from "./entities/journal-entry.entity";
import { JournalLine } from "./entities/journal-line.entity";
import { ChartOfAccount } from "./entities/chart-of-account.entity";
import { InventoryStock } from "../inbound/entities/inventory-stock.entity";
import { InventoryTransaction } from "../inbound/entities/inventory-transaction.entity";
import { SalesOrder } from "../outbound/entities/sales-order.entity";
import { SalesOrderItem } from "../outbound/entities/sales-order-item.entity";
import { ReportListQueryDto } from "./dto/report-list-query.dto";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import {
  escapeLikeTerm,
  isPaginationRequested,
  paginateArray,
  paginateQuery,
} from "../../common/utils/pagination";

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
  async getGeneralJournal(params: PaginationQueryDto) {
    let qb = this.journalRepo
      .createQueryBuilder("j")
      .leftJoinAndSelect("j.lines", "l")
      .leftJoinAndSelect("l.account", "acc")
      .orderBy("j.transactionDate", "DESC")
      .addOrderBy("j.id", "DESC");

    if (params.referenceType) {
      qb = qb.andWhere("j.reference_type = :refType", {
        refType: params.referenceType,
      });
    }

    if (params.startDate) {
      qb = qb.andWhere("j.transaction_date >= :startDate", {
        startDate: params.startDate,
      });
    }

    if (params.endDate) {
      qb = qb.andWhere("j.transaction_date <= :endDate", {
        endDate: params.endDate,
      });
    }

    if (params.search?.trim()) {
      const search = `%${escapeLikeTerm(params.search.trim())}%`;
      qb = qb.andWhere(
        "(j.entry_number ILIKE :search OR j.reference_code ILIKE :search OR j.description ILIKE :search)",
        { search }
      );
    }

    const result = await paginateQuery(qb, params);
    const paginated = !Array.isArray(result);
    const entries = paginated ? result.items : result;

    let totalEntries = entries.length;
    let totalDebit = 0;
    let totalCredit = 0;

    if (paginated) {
      const totals = await qb
        .clone()
        .orderBy()
        .select("COUNT(DISTINCT j.id)", "totalEntries")
        .addSelect("COALESCE(SUM(l.debitAmount), 0)", "totalDebit")
        .addSelect("COALESCE(SUM(l.creditAmount), 0)", "totalCredit")
        .getRawOne();
      totalEntries = Number(totals?.totalEntries || 0);
      totalDebit = Number(totals?.totalDebit || 0);
      totalCredit = Number(totals?.totalCredit || 0);
    } else {
      totalDebit = entries.reduce(
        (sum, entry) =>
          sum +
          (entry.lines || []).reduce(
            (lineSum, line) => lineSum + Number(line.debitAmount || 0),
            0
          ),
        0
      );
      totalCredit = entries.reduce(
        (sum, entry) =>
          sum +
          (entry.lines || []).reduce(
            (lineSum, line) => lineSum + Number(line.creditAmount || 0),
            0
          ),
        0
      );
    }

    const response = {
      period: {
        startDate: params.startDate || "Semua",
        endDate: params.endDate || "Semua",
      },
      summary: {
        totalEntries,
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
      },
    };

    return paginated
      ? { ...response, items: entries, meta: result.meta }
      : { ...response, entries };
  }

  /**
   * Laporan Buku Besar (General Ledger) per Akun
   */
  async getGeneralLedger(params: {
    accountCode?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const accountCode = params.accountCode || "1130";
    const account = await this.coaRepo.findOne({
      where: { account_code: accountCode, is_deleted: false },
    });
    if (!account) {
      throw new NotFoundException(`Akun COA '${accountCode}' tidak ditemukan.`);
    }

    const qb = this.lineRepo
      .createQueryBuilder("l")
      .innerJoinAndSelect("l.journal", "j")
      .where("l.account_id = :accId", { accId: account.id })
      .andWhere("j.is_posted = TRUE")
      .orderBy("j.transaction_date", "ASC")
      .addOrderBy("l.id", "ASC");

    if (params.startDate) {
      qb.andWhere("j.transaction_date >= :startDate", {
        startDate: params.startDate,
      });
    }
    if (params.endDate) {
      qb.andWhere("j.transaction_date <= :endDate", {
        endDate: params.endDate,
      });
    }
    const balanceQb = qb.clone();
    if (params.search?.trim()) {
      const search = `%${escapeLikeTerm(params.search.trim())}%`;
      qb.andWhere(
        "(j.entry_number ILIKE :search OR j.reference_type ILIKE :search OR j.reference_code ILIKE :search OR j.description ILIKE :search OR l.description ILIKE :search)",
        { search }
      );
    }

    const result = await paginateQuery(qb, params);
    const paginated = !Array.isArray(result);
    const lines = paginated ? result.items : result;
    let openingBalance = 0;
    const isNormalDebit = account.normal_balance === "DEBIT";

    if (params.startDate) {
      const opening = await this.lineRepo
        .createQueryBuilder("openingLine")
        .innerJoin("openingLine.journal", "openingJournal")
        .select("COALESCE(SUM(openingLine.debitAmount), 0)", "debit")
        .addSelect("COALESCE(SUM(openingLine.creditAmount), 0)", "credit")
        .where("openingLine.account_id = :accId", { accId: account.id })
        .andWhere("openingJournal.is_posted = TRUE")
        .andWhere("openingJournal.transaction_date < :startDate", {
          startDate: params.startDate,
        })
        .getRawOne();
      openingBalance = isNormalDebit
        ? Number(opening?.debit || 0) - Number(opening?.credit || 0)
        : Number(opening?.credit || 0) - Number(opening?.debit || 0);
    }

    let priorPageBalance = 0;
    if (paginated && lines.length > 0) {
      const first = lines[0];
      const previous = await balanceQb
        .clone()
        .orderBy()
        .select("COALESCE(SUM(l.debitAmount), 0)", "debit")
        .addSelect("COALESCE(SUM(l.creditAmount), 0)", "credit")
        .andWhere(
          "(j.transaction_date < :firstDate OR (j.transaction_date = :firstDate AND l.id < :firstId))",
          {
            firstDate: first.journal.transactionDate,
            firstId: first.id,
          }
        )
        .getRawOne();
      priorPageBalance = isNormalDebit
        ? Number(previous?.debit || 0) - Number(previous?.credit || 0)
        : Number(previous?.credit || 0) - Number(previous?.debit || 0);
    }

    let totalTransactions = lines.length;
    let endingBalance = openingBalance;
    let runningBalance = openingBalance + priorPageBalance;
    if (paginated) {
      totalTransactions = result.meta.total;
      const totals = await balanceQb
        .clone()
        .orderBy()
        .select("COALESCE(SUM(l.debitAmount), 0)", "debit")
        .addSelect("COALESCE(SUM(l.creditAmount), 0)", "credit")
        .getRawOne();
      const debit = Number(totals?.debit || 0);
      const credit = Number(totals?.credit || 0);
      const periodBalance = isNormalDebit ? debit - credit : credit - debit;
      endingBalance = openingBalance + periodBalance;
    }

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

    const response = {
      account: {
        code: account.account_code,
        name: account.account_name,
        type: account.account_type,
        normalBalance: account.normal_balance,
      },
      totalTransactions,
      endingBalance: paginated ? endingBalance : runningBalance,
    };

    return paginated
      ? { ...response, items: ledgerEntries, meta: result.meta }
      : { ...response, entries: ledgerEntries };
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
   * Agregasi mutasi stok per produk, batch, dan lokasi.
   */
  async getStockMovement(query: PaginationQueryDto) {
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
      .addSelect("t.freezer_location_id", "freezerLocationId")
      .addSelect("t.transaction_code", "transactionCode")
      .addSelect("t.transaction_type", "type")
      .addSelect("t.reference_doc", "refDoc")
      .addSelect("SUM(t.qty_in_base_uom)", "totalQtyBase")
      .groupBy("t.product_id")
      .addGroupBy("t.batch_id")
      .addGroupBy("t.freezer_location_id")
      .addGroupBy("t.transaction_code")
      .addGroupBy("t.transaction_type")
      .addGroupBy("t.reference_doc")
      .getRawMany();

    // Petakan transaksi per produk, batch, dan lokasi agar transfer tidak terduplikasi.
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
      const key = `${row.productId}_${row.batchId}_${row.freezerLocationId}`;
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
      const type = String(row.type || "");
      const transactionCode = String(row.transactionCode || "");
      const ref = String(row.refDoc || transactionCode || "");
      const addInflow = (description: string) => {
        item.inflowBase += Math.abs(qty);
        if (ref) item.inflowDocs.add(description);
      };
      const addOutflow = (description: string) => {
        item.outflowBase += Math.abs(qty);
        if (ref) item.outflowDocs.add(description);
      };

      if (type === "INBOUND" || type === "SUPPLIER_BONUS" || type === "RETURN_IN") {
        addInflow(
          type === "SUPPLIER_BONUS"
            ? `Bonus supplier ${ref}`
            : type === "RETURN_IN"
            ? `Retur masuk ${ref}`
            : `Penerimaan ${ref} (Inbound QC)`,
        );
      } else if (type === "OUTBOUND") {
        addOutflow(`Picking ${ref}`);
      } else if (type === "ADJUSTMENT" && transactionCode.endsWith("-IN")) {
        addInflow(`Transfer masuk ${ref}`);
      } else if (type === "ADJUSTMENT" && transactionCode.endsWith("-OUT")) {
        addOutflow(`Transfer keluar ${ref}`);
      } else if (type === "ADJUSTMENT" || type === "OPNAME_ADJUSTMENT") {
        if (qty > 0) addInflow(`Penyesuaian stok ${ref}`);
        if (qty < 0) addOutflow(`Penyesuaian stok ${ref}`);
      } else if (type === "WRITE_OFF" || type === "SUPPLIER_CLAIM") {
        addOutflow(
          type === "WRITE_OFF"
            ? `Pemusnahan ${ref}`
            : `Klaim supplier ${ref}`,
        );
      }
    });

    // 3. Gabungkan data stok fisik dan mutasi transaksi
    const records = stocks.map((s, idx) => {
      const key = `${s.productId}_${s.batchId}_${s.freezerLocationId}`;
      const txData = txMap.get(key) || {
        inflowBase: 0,
        inflowDocs: new Set<string>(),
        outflowBase: 0,
        outflowDocs: new Set<string>(),
      };

      const dusUom = s.product?.uoms?.find(
        (u) => u.uom_name === "DUS"
      );
      const factor = Number(dusUom?.conversion_factor) || 1;

      const endingPcs = Number(s.quantityInBaseUom || 0);
      const endingDus = Number((endingPcs / factor).toFixed(1));

      const inflowPcs = txData.inflowBase;
      const outflowPcs = txData.outflowBase;

      const initialPcs = endingPcs + outflowPcs - inflowPcs;
      const initialDus = Number((initialPcs / factor).toFixed(1));
      const inflowDus = Number((inflowPcs / factor).toFixed(1));
      const outflowDus = Number((outflowPcs / factor).toFixed(1));

      const hpp = Number(s.batch?.costPricePerBaseUom || 0);
      const expDate = s.batch?.expiredDate
        ? new Date(s.batch.expiredDate).toISOString().split("T")[0]
        : "2027-10-25";
      const loc = s.freezerLocation?.location_code || "-";

      const inflowDesc =
        txData.inflowDocs.size > 0
          ? Array.from(txData.inflowDocs).join(", ")
          : "-";
      const outflowDesc =
        txData.outflowDocs.size > 0
          ? Array.from(txData.outflowDocs).join(", ")
          : "-";

      return {
        id: s.id || idx + 1,
        productId: s.productId,
        productCode: s.product?.sku || `SKU-${s.productId}`,
        productName: s.product?.name || "Es Krim Korudo",
        batchNumber: s.batch?.batchNumber || `BATCH-${s.id}`,
        expiredDate: expDate,
        locationCode: loc,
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
        hppPerPcs: hpp,
        endingValuation: endingPcs * hpp,
      };
    });

    const filteredRecords = query.search?.trim()
      ? records.filter((record) => {
          const search = query.search!.trim().toLowerCase();
          return (
            record.productCode.toLowerCase().includes(search) ||
            record.productName.toLowerCase().includes(search) ||
            record.batchNumber.toLowerCase().includes(search) ||
            record.locationCode.toLowerCase().includes(search)
          );
        })
      : records;

    return paginateArray(filteredRecords, query);
  }

  /**
   * Laporan Penjualan (Sales Report)
   * Filter: Periode (startDate s/d endDate), Product (productId), Customer (customerId)
   */
  async getSalesReport(params: ReportListQueryDto) {
    const quantityPcsExpr = "item.orderedQty * COALESCE(productUom.conversion_factor, 1)";
    const subtotalExpr = `CASE
      WHEN COALESCE(item.subtotal, 0) <> 0 THEN item.subtotal
      WHEN item.discountType = 'PER_PCS' AND COALESCE(item.discountPerPcs, 0) > 0
        THEN GREATEST(0, item.orderedQty * item.unitPrice - ${quantityPcsExpr} * item.discountPerPcs)
      ELSE item.orderedQty * item.unitPrice * (1 - COALESCE(item.discountPct, 0) / 100)
    END`;
    const createFilteredQuery = () => {
      const query = this.dataSource
        .getRepository(SalesOrderItem)
        .createQueryBuilder("item")
        .innerJoin("item.salesOrder", "so")
        .leftJoin("so.customer", "customer")
        .leftJoin("customer.category", "customerCategory")
        .leftJoin("item.product", "product")
        .leftJoin("item.productUom", "productUom");

      if (params.startDate) {
        query.andWhere("so.orderDate >= :startDate", { startDate: params.startDate });
      }
      if (params.endDate) {
        query.andWhere("so.orderDate <= :endDate", { endDate: params.endDate });
      }
      if (params.customerId) {
        query.andWhere("so.customerId = :customerId", { customerId: params.customerId });
      }
      if (params.productId) {
        query.andWhere("item.productId = :productId", { productId: params.productId });
      }
      if (params.search?.trim()) {
        query.andWhere(
          "(so.soNumber ILIKE :search OR customer.name ILIKE :search OR product.sku ILIKE :search OR product.name ILIKE :search)",
          { search: `%${escapeLikeTerm(params.search.trim())}%` }
        );
      }

      return query;
    };

    const summaryQuery = createFilteredQuery();
    const summaryRaw = await summaryQuery
      .select(`COALESCE(SUM(${subtotalExpr}), 0)`, "totalRevenue")
      .addSelect("COALESCE(SUM(item.orderedQty), 0)", "totalVolumeDus")
      .addSelect(`COALESCE(SUM(${quantityPcsExpr}), 0)`, "totalVolumePcs")
      .addSelect("COUNT(DISTINCT so.id)", "totalOrders")
      .getRawOne();

    const totalRevenue = Number(summaryRaw?.totalRevenue || 0);
    const totalVolumeDus = Number(summaryRaw?.totalVolumeDus || 0);
    const totalVolumePcs = Number(summaryRaw?.totalVolumePcs || 0);
    const uniqueSoCount = Number(summaryRaw?.totalOrders || 0);
    const averageOrderValue = uniqueSoCount > 0 ? totalRevenue / uniqueSoCount : 0;

    const customerRows = await createFilteredQuery()
      .select("customer.id", "customerId")
      .addSelect("customer.name", "customerName")
      .addSelect("customer.customer_code", "customerCode")
      .addSelect("customerCategory.category_name", "customerCategory")
      .addSelect("COUNT(DISTINCT so.id)", "orderCount")
      .addSelect("COALESCE(SUM(item.orderedQty), 0)", "totalDus")
      .addSelect(`COALESCE(SUM(${quantityPcsExpr}), 0)`, "totalPcs")
      .addSelect(`COALESCE(SUM(${subtotalExpr}), 0)`, "totalAmount")
      .groupBy("customer.id")
      .addGroupBy("customer.name")
      .addGroupBy("customer.customer_code")
      .addGroupBy("customerCategory.category_name")
      .orderBy(`SUM(${subtotalExpr})`, "DESC")
      .getRawMany();
    const salesByCustomer = customerRows.map((row) => {
      const totalAmount = Number(row.totalAmount || 0);
      return {
        customerId: Number(row.customerId),
        customerName: row.customerName || "-",
        customerCode: row.customerCode || "-",
        customerCategory: row.customerCategory || "General Trade",
        orderCount: Number(row.orderCount || 0),
        totalDus: Number(row.totalDus || 0),
        totalPcs: Number(row.totalPcs || 0),
        totalAmount,
        revenueContributionPct: totalRevenue > 0 ? (totalAmount / totalRevenue) * 100 : 0,
      };
    });

    const productRows = await createFilteredQuery()
      .select("product.id", "productId")
      .addSelect("product.sku", "sku")
      .addSelect("product.name", "productName")
      .addSelect("MIN(productUom.uom_name)", "uom")
      .addSelect("COALESCE(SUM(item.orderedQty), 0)", "totalDus")
      .addSelect(`COALESCE(SUM(${quantityPcsExpr}), 0)`, "totalPcs")
      .addSelect(`COALESCE(SUM(${subtotalExpr}), 0)`, "totalRevenue")
      .groupBy("product.id")
      .addGroupBy("product.sku")
      .addGroupBy("product.name")
      .orderBy(`SUM(${subtotalExpr})`, "DESC")
      .getRawMany();
    const salesByProduct = productRows.map((row) => {
      const totalProductRevenue = Number(row.totalRevenue || 0);
      return {
        productId: Number(row.productId),
        sku: row.sku || "-",
        productName: row.productName || "-",
        uom: row.uom || "DUS",
        totalDus: Number(row.totalDus || 0),
        totalPcs: Number(row.totalPcs || 0),
        totalRevenue: totalProductRevenue,
        revenueContributionPct: totalRevenue > 0 ? (totalProductRevenue / totalRevenue) * 100 : 0,
      };
    });

    const customerProductRows = await createFilteredQuery()
      .select("customer.id", "customerId")
      .addSelect("customer.name", "customerName")
      .addSelect("customer.customer_code", "customerCode")
      .addSelect("customerCategory.category_name", "customerCategory")
      .addSelect("product.id", "productId")
      .addSelect("product.sku", "sku")
      .addSelect("product.name", "productName")
      .addSelect("MIN(productUom.uom_name)", "uom")
      .addSelect("COUNT(DISTINCT so.id)", "orderCount")
      .addSelect("COALESCE(SUM(item.orderedQty), 0)", "totalDus")
      .addSelect(`COALESCE(SUM(${quantityPcsExpr}), 0)`, "totalPcs")
      .addSelect(`COALESCE(SUM(${subtotalExpr}), 0)`, "totalRevenue")
      .groupBy("customer.id")
      .addGroupBy("customer.name")
      .addGroupBy("customer.customer_code")
      .addGroupBy("customerCategory.category_name")
      .addGroupBy("product.id")
      .addGroupBy("product.sku")
      .addGroupBy("product.name")
      .orderBy(`SUM(${subtotalExpr})`, "DESC")
      .addOrderBy("customer.name", "ASC")
      .addOrderBy("product.sku", "ASC")
      .getRawMany();
    const salesByCustomerProduct = customerProductRows.map((row) => ({
      customerId: Number(row.customerId),
      customerName: row.customerName || "-",
      customerCode: row.customerCode || "-",
      customerCategory: row.customerCategory || "General Trade",
      productId: Number(row.productId),
      sku: row.sku || "-",
      productName: row.productName || "-",
      uom: row.uom || "DUS",
      orderCount: Number(row.orderCount || 0),
      totalDus: Number(row.totalDus || 0),
      totalPcs: Number(row.totalPcs || 0),
      totalRevenue: Number(row.totalRevenue || 0),
    }));

    const itemQuery = createFilteredQuery()
      .select("so.id", "soId")
      .addSelect("so.soNumber", "soNumber")
      .addSelect("so.orderDate", "orderDate")
      .addSelect("so.dueDate", "dueDate")
      .addSelect("so.status", "status")
      .addSelect("so.paymentType", "paymentType")
      .addSelect("customer.id", "customerId")
      .addSelect("customer.name", "customerName")
      .addSelect("customer.customer_code", "customerCode")
      .addSelect("customerCategory.category_name", "customerCategory")
      .addSelect("item.id", "itemId")
      .addSelect("product.id", "productId")
      .addSelect("product.sku", "sku")
      .addSelect("product.name", "productName")
      .addSelect("productUom.uom_name", "uom")
      .addSelect("productUom.conversion_factor", "conversionFactor")
      .addSelect("item.orderedQty", "orderedQty")
      .addSelect(`(${quantityPcsExpr})`, "orderedQtyPcs")
      .addSelect("item.deliveredQty", "deliveredQty")
      .addSelect("item.unitPrice", "unitPrice")
      .addSelect("item.discountPct", "discountPct")
      .addSelect("item.discountType", "discountType")
      .addSelect("item.discountPerPcs", "discountPerPcs")
      .addSelect(`GREATEST(0, item.orderedQty * item.unitPrice - (${subtotalExpr}))`, "discountAmount")
      .addSelect(`(${subtotalExpr})`, "subtotal")
      .addOrderBy("so.orderDate", "DESC")
      .addOrderBy("so.id", "DESC")
      .addOrderBy("item.id", "ASC");

    let meta: { page: number; limit: number; total: number; totalPages: number } | undefined;
    if (isPaginationRequested(params)) {
      const page = params.page ?? 1;
      const limit = params.limit ?? 20;
      const count = await createFilteredQuery()
        .select("COUNT(item.id)", "total")
        .getRawOne();
      const total = Number(count?.total || 0);
      meta = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      };
      itemQuery.offset((page - 1) * limit).limit(limit);
    }

    const items = (await itemQuery.getRawMany()).map((row) => ({
      ...row,
      soId: Number(row.soId),
      customerId: Number(row.customerId),
      itemId: Number(row.itemId),
      productId: Number(row.productId),
      conversionFactor: Number(row.conversionFactor || 1),
      orderedQty: Number(row.orderedQty || 0),
      orderedQtyPcs: Number(row.orderedQtyPcs || 0),
      deliveredQty: Number(row.deliveredQty || 0),
      unitPrice: Number(row.unitPrice || 0),
      discountPct: Number(row.discountPct || 0),
      discountPerPcs: Number(row.discountPerPcs || 0),
      subtotal: Number(row.subtotal || 0),
    }));

    const response = {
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
      salesByCustomerProduct,
    };
    return meta ? { ...response, items, meta } : { ...response, items };
  }
}

import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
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
      .orderBy("j.transactionDate", "ASC")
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

    const createAggQb = () => {
      const agg = this.lineRepo
        .createQueryBuilder("l")
        .innerJoin("l.journal", "j")
        .where("l.account_id = :accId", { accId: account.id })
        .andWhere("j.is_posted = TRUE");
      if (params.startDate) {
        agg.andWhere("j.transaction_date >= :startDate", {
          startDate: params.startDate,
        });
      }
      if (params.endDate) {
        agg.andWhere("j.transaction_date <= :endDate", {
          endDate: params.endDate,
        });
      }
      return agg;
    };

    let priorPageBalance = 0;
    if (paginated && lines.length > 0) {
      const first = lines[0];
      const previous = await createAggQb()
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
    let totalPeriodDebit = lines.reduce((s, l) => s + Number(l.debitAmount || 0), 0);
    let totalPeriodCredit = lines.reduce((s, l) => s + Number(l.creditAmount || 0), 0);
    let runningBalance = openingBalance + priorPageBalance;
    if (paginated) {
      totalTransactions = result.meta.total;
      const totals = await createAggQb()
        .select("COALESCE(SUM(l.debitAmount), 0)", "debit")
        .addSelect("COALESCE(SUM(l.creditAmount), 0)", "credit")
        .getRawOne();
      const debit = Number(totals?.debit || 0);
      const credit = Number(totals?.credit || 0);
      totalPeriodDebit = debit;
      totalPeriodCredit = credit;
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
      openingBalance,
      totalDebit: totalPeriodDebit,
      totalCredit: totalPeriodCredit,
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

  /**
   * Ringkasan Eksekutif Bulanan untuk Pemilik & Pemodal
   * Menggabungkan Laporan Keuangan (Laba Rugi & Neraca), Stok Barang,
   * PO & Penerimaan, Penjualan, serta Hutang & Piutang berdasarkan bulan terpilih (YYYY-MM).
   */
  async getExecutiveSummary(monthParam?: string) {
    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const targetMonth = (monthParam || defaultMonth).trim();

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(targetMonth)) {
      throw new BadRequestException("Format parameter month harus YYYY-MM (contoh: 2026-11).");
    }

    const [yearStr, monthStr] = targetMonth.split("-");
    const yearNum = Number(yearStr);
    const monthNum = Number(monthStr);
    const lastDay = new Date(yearNum, monthNum, 0).getDate();
    const startDate = `${targetMonth}-01`;
    const endDate = `${targetMonth}-${String(lastDay).padStart(2, "0")}`;

    const monthNamesId = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember",
    ];
    const periodLabel = `${monthNamesId[monthNum - 1]} ${yearNum}`;

    // Pastikan auto-sync jurnal outbound berjalan terlebih dahulu
    await this.getTrialBalance();

    // 1. KEUANGAN BULAN TERPILIH (Income Statement periode startDate..endDate)
    const periodCoaRows: Array<{
      id: number;
      account_code: string;
      account_name: string;
      account_type: string;
      normal_balance: string;
      debit: string;
      credit: string;
    }> = await this.dataSource.query(
      `
      SELECT
        coa.id,
        coa.account_code,
        coa.account_name,
        coa.account_type,
        coa.normal_balance,
        COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.debit_amount ELSE 0 END), 0) AS debit,
        COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.credit_amount ELSE 0 END), 0) AS credit
      FROM chart_of_accounts coa
      LEFT JOIN journal_lines jl ON jl.account_id = coa.id
      LEFT JOIN journal_entries je ON je.id = jl.journal_id
        AND je.is_posted = true
        AND je.transaction_date >= $1
        AND je.transaction_date <= $2
      WHERE coa.is_deleted = false
        AND coa.account_type IN ('REVENUE', 'COGS', 'EXPENSE')
        AND NOT EXISTS (
          SELECT 1 FROM chart_of_accounts c2
          WHERE c2.parent_id = coa.id AND c2.is_deleted = false
        )
      GROUP BY coa.id, coa.account_code, coa.account_name, coa.account_type, coa.normal_balance
      ORDER BY coa.account_code ASC
      `,
      [startDate, endDate]
    );

    const mapPeriodAccount = (r: (typeof periodCoaRows)[0]) => {
      const debit = Number(r.debit || 0);
      const credit = Number(r.credit || 0);
      const amount = r.account_type === "REVENUE" ? credit - debit : debit - credit;
      return {
        accountCode: r.account_code,
        accountName: r.account_name,
        accountType: r.account_type,
        amount: Math.round(amount * 100) / 100,
      };
    };

    const revenueItems = periodCoaRows
      .filter((r) => r.account_type === "REVENUE")
      .map(mapPeriodAccount)
      .filter((r) => Math.abs(r.amount) > 0.001);
    const cogsItems = periodCoaRows
      .filter((r) => r.account_type === "COGS")
      .map(mapPeriodAccount)
      .filter((r) => Math.abs(r.amount) > 0.001);
    const expenseItems = periodCoaRows
      .filter((r) => r.account_type === "EXPENSE")
      .map(mapPeriodAccount)
      .filter((r) => Math.abs(r.amount) > 0.001);

    const totalRevenue = revenueItems.reduce((s, r) => s + r.amount, 0);
    const totalCogs = cogsItems.reduce((s, r) => s + r.amount, 0);
    const grossProfit = totalRevenue - totalCogs;
    const grossMarginPct = totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(2)) : 0;
    const totalExpense = expenseItems.reduce((s, r) => s + r.amount, 0);
    const netOperatingIncome = grossProfit - totalExpense;
    const netMarginPct = totalRevenue > 0 ? Number(((netOperatingIncome / totalRevenue) * 100).toFixed(2)) : 0;

    // 2. POSISI NERACA S/D AKHIR BULAN TERPILIH (As Of endDate)
    const bsRows: Array<{
      account_code: string;
      account_name: string;
      account_type: string;
      normal_balance: string;
      debit: string;
      credit: string;
    }> = await this.dataSource.query(
      `
      SELECT
        coa.account_code,
        coa.account_name,
        coa.account_type,
        coa.normal_balance,
        COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.debit_amount ELSE 0 END), 0) AS debit,
        COALESCE(SUM(CASE WHEN je.id IS NOT NULL THEN jl.credit_amount ELSE 0 END), 0) AS credit
      FROM chart_of_accounts coa
      LEFT JOIN journal_lines jl ON jl.account_id = coa.id
      LEFT JOIN journal_entries je ON je.id = jl.journal_id
        AND je.is_posted = true
        AND je.transaction_date <= $1
      WHERE coa.is_deleted = false
        AND NOT EXISTS (
          SELECT 1 FROM chart_of_accounts c2
          WHERE c2.parent_id = coa.id AND c2.is_deleted = false
        )
      GROUP BY coa.account_code, coa.account_name, coa.account_type, coa.normal_balance
      ORDER BY coa.account_code ASC
      `,
      [endDate]
    );

    const assets = bsRows
      .filter((r) => r.account_type === "ASSET")
      .map((r) => ({
        accountCode: r.account_code,
        accountName: r.account_name,
        balance: Number(r.debit || 0) - Number(r.credit || 0),
      }))
      .filter((r) => Math.abs(r.balance) > 0.001);

    const liabilities = bsRows
      .filter((r) => r.account_type === "LIABILITY")
      .map((r) => ({
        accountCode: r.account_code,
        accountName: r.account_name,
        balance: Number(r.credit || 0) - Number(r.debit || 0),
      }))
      .filter((r) => Math.abs(r.balance) > 0.001);

    const equities = bsRows
      .filter((r) => r.account_type === "EQUITY")
      .map((r) => ({
        accountCode: r.account_code,
        accountName: r.account_name,
        balance: Number(r.credit || 0) - Number(r.debit || 0),
      }))
      .filter((r) => Math.abs(r.balance) > 0.001);

    const cumRev = bsRows
      .filter((r) => r.account_type === "REVENUE")
      .reduce((s, r) => s + (Number(r.credit || 0) - Number(r.debit || 0)), 0);
    const cumCogs = bsRows
      .filter((r) => r.account_type === "COGS")
      .reduce((s, r) => s + (Number(r.debit || 0) - Number(r.credit || 0)), 0);
    const cumExp = bsRows
      .filter((r) => r.account_type === "EXPENSE")
      .reduce((s, r) => s + (Number(r.debit || 0) - Number(r.credit || 0)), 0);
    const cumulativeRetainedEarnings = cumRev - cumCogs - cumExp;

    const totalAssets = assets.reduce((s, r) => s + r.balance, 0);
    const totalLiabilities = liabilities.reduce((s, r) => s + r.balance, 0);
    const totalEquities = equities.reduce((s, r) => s + r.balance, 0) + cumulativeRetainedEarnings;
    const isBalanced = Math.abs(totalAssets - (totalLiabilities + totalEquities)) < 1.0;

    // Cash & Bank sum (akun 1-101* & 1-102*)
    const totalCashAndBank = assets
      .filter((a) => a.accountCode.startsWith("1-101") || a.accountCode.startsWith("1-102"))
      .reduce((s, a) => s + a.balance, 0);

    // 3. TREN KEUANGAN 6 BULAN TERAKHIR S/D BULAN TERPILIH
    const trendMonths: string[] = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(yearNum, monthNum - 1 - offset, 1);
      trendMonths.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    }
    const trendStartDate = `${trendMonths[0]}-01`;
    const trendRaw: Array<{
      ym: string;
      account_type: string;
      debit: string;
      credit: string;
    }> = await this.dataSource.query(
      `
      SELECT
        TO_CHAR(je.transaction_date, 'YYYY-MM') AS ym,
        coa.account_type,
        COALESCE(SUM(jl.debit_amount), 0) AS debit,
        COALESCE(SUM(jl.credit_amount), 0) AS credit
      FROM journal_lines jl
      JOIN journal_entries je ON je.id = jl.journal_id
      JOIN chart_of_accounts coa ON coa.id = jl.account_id
      WHERE je.is_posted = true
        AND je.transaction_date >= $1
        AND je.transaction_date <= $2
        AND coa.account_type IN ('REVENUE', 'COGS', 'EXPENSE')
      GROUP BY TO_CHAR(je.transaction_date, 'YYYY-MM'), coa.account_type
      `,
      [trendStartDate, endDate]
    );

    const financialTrend = trendMonths.map((ym) => {
      const [yStr, mStr] = ym.split("-");
      const label = `${monthNamesId[Number(mStr) - 1].slice(0, 3)} ${yStr.slice(2)}`;
      const rows = trendRaw.filter((r) => r.ym === ym);
      const rev = rows
        .filter((r) => r.account_type === "REVENUE")
        .reduce((s, r) => s + (Number(r.credit || 0) - Number(r.debit || 0)), 0);
      const cogsVal = rows
        .filter((r) => r.account_type === "COGS")
        .reduce((s, r) => s + (Number(r.debit || 0) - Number(r.credit || 0)), 0);
      const expVal = rows
        .filter((r) => r.account_type === "EXPENSE")
        .reduce((s, r) => s + (Number(r.debit || 0) - Number(r.credit || 0)), 0);
      return {
        month: ym,
        label,
        revenue: Math.round(rev),
        cogs: Math.round(cogsVal),
        expense: Math.round(expVal),
        grossProfit: Math.round(rev - cogsVal),
        netProfit: Math.round(rev - cogsVal - expVal),
      };
    });

    // 4. RINGKASAN STOK BARANG (Posisi s.d. Akhir Bulan Terpilih endDate)
    const stockRows: Array<{
      product_id: number;
      sku: string;
      product_name: string;
      zone_name: string;
      qty_pcs: string;
      dus_factor: string;
      valuation: string;
      min_days_to_expiry: string;
    }> = await this.dataSource.query(
      `
      WITH post_period_delta AS (
        SELECT
          it.product_id,
          it.batch_id,
          it.freezer_location_id,
          SUM(
            CASE
              WHEN it.transaction_type IN ('INBOUND', 'SUPPLIER_BONUS', 'RETURN_IN')
                OR (it.transaction_type = 'ADJUSTMENT' AND it.transaction_code LIKE '%-IN')
                THEN -ABS(it.qty_in_base_uom)
              WHEN it.transaction_type IN ('OUTBOUND', 'WRITE_OFF', 'SUPPLIER_CLAIM')
                OR (it.transaction_type = 'ADJUSTMENT' AND it.transaction_code LIKE '%-OUT')
                THEN ABS(it.qty_in_base_uom)
              ELSE -it.qty_in_base_uom
            END
          ) AS delta_pcs
        FROM inventory_transactions it
        WHERE it.created_at::date > $1
        GROUP BY it.product_id, it.batch_id, it.freezer_location_id
      ),
      as_of_stocks AS (
        SELECT
          COALESCE(ist.product_id, ppd.product_id) AS product_id,
          COALESCE(ist.batch_id, ppd.batch_id) AS batch_id,
          COALESCE(ist.freezer_location_id, ppd.freezer_location_id) AS freezer_location_id,
          GREATEST(0, COALESCE(ist.quantity_in_base_uom, 0) + COALESCE(ppd.delta_pcs, 0)) AS qty_pcs
        FROM inventory_stocks ist
        FULL OUTER JOIN post_period_delta ppd
          ON ppd.product_id = ist.product_id
          AND ppd.batch_id = ist.batch_id
          AND ppd.freezer_location_id = ist.freezer_location_id
      )
      SELECT
        p.id AS product_id,
        p.sku,
        p.name AS product_name,
        COALESCE(fl.location_code, 'LAINNYA') AS zone_name,
        SUM(aos.qty_pcs) AS qty_pcs,
        COALESCE(MAX(CASE WHEN UPPER(pu.uom_name) = 'DUS' THEN pu.conversion_factor END), 1) AS dus_factor,
        SUM(aos.qty_pcs * pb.cost_price_per_base_uom) AS valuation,
        MIN(pb.expired_date - $1::date) AS min_days_to_expiry
      FROM as_of_stocks aos
      JOIN products p ON p.id = aos.product_id
      JOIN product_batches pb ON pb.id = aos.batch_id
      LEFT JOIN freezer_locations fl ON fl.id = aos.freezer_location_id
      LEFT JOIN product_uoms pu ON pu.product_id = p.id AND pu.is_active = true
      WHERE aos.qty_pcs > 0 AND p.is_deleted = false
      GROUP BY p.id, p.sku, p.name, fl.location_code
      ORDER BY valuation DESC
      `,
      [endDate]
    );

    const stockProductMap = new Map<
      number,
      { sku: string; name: string; qtyPcs: number; qtyDus: number; dusFactor: number; valuation: number; minDaysToExpiry: number }
    >();
    const stockByZoneMap = new Map<string, { zone: string; qtyPcs: number; valuation: number }>();

    for (const r of stockRows) {
      const pid = Number(r.product_id);
      const qtyPcs = Number(r.qty_pcs || 0);
      const dusFactor = Math.max(1, Number(r.dus_factor || 1));
      const val = Number(r.valuation || 0);
      const minDays = Number(r.min_days_to_expiry ?? 999);

      const prevP = stockProductMap.get(pid);
      if (prevP) {
        prevP.qtyPcs += qtyPcs;
        prevP.qtyDus += qtyPcs / dusFactor;
        prevP.valuation += val;
        prevP.minDaysToExpiry = Math.min(prevP.minDaysToExpiry, minDays);
      } else {
        stockProductMap.set(pid, {
          sku: r.sku,
          name: r.product_name,
          qtyPcs,
          qtyDus: qtyPcs / dusFactor,
          dusFactor,
          valuation: val,
          minDaysToExpiry: minDays,
        });
      }

      const zoneKey = r.zone_name.startsWith("KRN")
        ? "Karantina"
        : r.zone_name.split("-")[0] || r.zone_name;
      const prevZ = stockByZoneMap.get(zoneKey);
      if (prevZ) {
        prevZ.qtyPcs += qtyPcs;
        prevZ.valuation += val;
      } else {
        stockByZoneMap.set(zoneKey, { zone: zoneKey, qtyPcs, valuation: val });
      }
    }

    const stockByProduct = Array.from(stockProductMap.values())
      .map((p) => ({
        ...p,
        qtyDus: Number(p.qtyDus.toFixed(2)),
        valuation: Math.round(p.valuation),
      }))
      .sort((a, b) => b.valuation - a.valuation);

    const totalStockPcs = stockByProduct.reduce((s, p) => s + p.qtyPcs, 0);
    const totalStockDus = Number(stockByProduct.reduce((s, p) => s + p.qtyDus, 0).toFixed(2));
    const totalStockValuation = stockByProduct.reduce((s, p) => s + p.valuation, 0);
    const nearExpirySkuCount = stockByProduct.filter((p) => p.minDaysToExpiry <= 30).length;

    // 5. RINGKASAN PO & PENERIMAAN (Periode Bulan Terpilih)
    const poRows: Array<{
      id: number;
      po_number: string;
      order_date: string;
      expected_date: string | null;
      status: string;
      supplier_name: string;
      total_amount: string;
      ordered_qty: string;
      received_qty: string;
    }> = await this.dataSource.query(
      `
      SELECT
        po.id,
        po.po_number,
        TO_CHAR(po.order_date, 'YYYY-MM-DD') AS order_date,
        TO_CHAR(po.expected_date, 'YYYY-MM-DD') AS expected_date,
        po.status,
        COALESCE(s.name, '-') AS supplier_name,
        po.total_amount,
        COALESCE(SUM(poi.ordered_qty), 0) AS ordered_qty,
        COALESCE(SUM(poi.received_qty), 0) AS received_qty
      FROM purchase_orders po
      LEFT JOIN suppliers s ON s.id = po.supplier_id
      LEFT JOIN purchase_order_items poi ON poi.po_id = po.id
      WHERE po.status <> 'CANCELLED'
        AND po.order_date >= $1
        AND po.order_date <= $2
      GROUP BY po.id, po.po_number, po.order_date, po.expected_date, po.status, s.name, po.total_amount
      ORDER BY po.order_date ASC, po.id ASC
      `,
      [startDate, endDate]
    );

    const poList = poRows.map((r) => ({
      id: Number(r.id),
      poNumber: r.po_number,
      orderDate: r.order_date,
      expectedDate: r.expected_date,
      status: r.status,
      supplierName: r.supplier_name,
      totalAmount: Number(r.total_amount || 0),
      orderedQty: Number(r.ordered_qty || 0),
      receivedQty: Number(r.received_qty || 0),
    }));

    const poSummary = {
      totalPoCount: poList.length,
      totalPoAmount: poList.reduce((s, p) => s + p.totalAmount, 0),
      totalOrderedQty: poList.reduce((s, p) => s + p.orderedQty, 0),
      totalReceivedQty: poList.reduce((s, p) => s + p.receivedQty, 0),
      receivedPoCount: poList.filter((p) => p.status === "RECEIVED").length,
      items: poList,
    };

    // 6. RINGKASAN PENJUALAN (Periode Bulan Terpilih)
    const salesOrderRows: Array<{
      id: number;
      so_number: string;
      order_date: string;
      status: string;
      customer_name: string;
      category_name: string;
      subtotal: string;
      discount_amount: string;
      total_amount: string;
    }> = await this.dataSource.query(
      `
      SELECT
        so.id,
        so.so_number,
        TO_CHAR(so.order_date, 'YYYY-MM-DD') AS order_date,
        so.status,
        COALESCE(c.name, '-') AS customer_name,
        COALESCE(cc.category_name, 'Umum') AS category_name,
        so.subtotal,
        so.discount_amount,
        so.total_amount
      FROM sales_orders so
      LEFT JOIN customers c ON c.id = so.customer_id
      LEFT JOIN customer_categories cc ON cc.id = c.category_id
      WHERE so.status <> 'CANCELLED'
        AND so.status <> 'DRAFT'
        AND so.order_date >= $1
        AND so.order_date <= $2
      ORDER BY so.order_date ASC, so.id ASC
      `,
      [startDate, endDate]
    );

    const dailySalesMap = new Map<string, { date: string; orders: number; totalAmount: number }>();
    const segmentSalesMap = new Map<string, { segment: string; orders: number; totalAmount: number }>();

    for (const s of salesOrderRows) {
      const amt = Number(s.total_amount || 0);
      const day = dailySalesMap.get(s.order_date);
      if (day) {
        day.orders += 1;
        day.totalAmount += amt;
      } else {
        dailySalesMap.set(s.order_date, { date: s.order_date, orders: 1, totalAmount: amt });
      }

      const seg = segmentSalesMap.get(s.category_name);
      if (seg) {
        seg.orders += 1;
        seg.totalAmount += amt;
      } else {
        segmentSalesMap.set(s.category_name, { segment: s.category_name, orders: 1, totalAmount: amt });
      }
    }

    const topProductSalesRows: Array<{
      sku: string;
      product_name: string;
      qty_pcs: string;
      total_sales: string;
    }> = await this.dataSource.query(
      `
      SELECT
        p.sku,
        p.name AS product_name,
        COALESCE(SUM(soi.ordered_qty * COALESCE(pu.conversion_factor, 1)), 0) AS qty_pcs,
        COALESCE(SUM(soi.subtotal), 0) AS total_sales
      FROM sales_order_items soi
      JOIN sales_orders so ON so.id = soi.so_id
      JOIN products p ON p.id = soi.product_id
      LEFT JOIN product_uoms pu ON pu.id = soi.product_uom_id
      WHERE so.status NOT IN ('CANCELLED', 'DRAFT')
        AND so.order_date >= $1
        AND so.order_date <= $2
      GROUP BY p.sku, p.name
      ORDER BY total_sales DESC
      LIMIT 10
      `,
      [startDate, endDate]
    );

    const salesSummary = {
      totalOrders: salesOrderRows.length,
      totalGrossSales: salesOrderRows.reduce((s, r) => s + Number(r.subtotal || 0), 0),
      totalDiscount: salesOrderRows.reduce((s, r) => s + Number(r.discount_amount || 0), 0),
      totalNetSales: salesOrderRows.reduce((s, r) => s + Number(r.total_amount || 0), 0),
      paidOrders: salesOrderRows.filter((r) => r.status === "PAID").length,
      dailySales: Array.from(dailySalesMap.values()),
      bySegment: Array.from(segmentSalesMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
      topProducts: topProductSalesRows.map((p) => ({
        sku: p.sku,
        productName: p.product_name,
        qtyPcs: Number(p.qty_pcs || 0),
        totalSales: Number(p.total_sales || 0),
      })),
    };

    // 7. HUTANG & PIUTANG (Posisi s/d Akhir Bulan Terpilih + Pembayaran di Bulan Terpilih)
    const arRows: Array<{
      so_number: string;
      order_date: string;
      due_date: string;
      customer_name: string;
      remaining_amount: string;
      status: string;
    }> = await this.dataSource.query(
      `
      SELECT
        so.so_number,
        TO_CHAR(so.order_date, 'YYYY-MM-DD') AS order_date,
        TO_CHAR(so.order_date + (COALESCE(c.payment_term_days, 0) * INTERVAL '1 day'), 'YYYY-MM-DD') AS due_date,
        COALESCE(c.name, '-') AS customer_name,
        GREATEST(
          0,
          so.total_amount - COALESCE(
            NULLIF(SUM(cp.amount), 0),
            CASE WHEN so.status = 'PAID' THEN so.total_amount ELSE COALESCE(so.paid_amount, 0) END
          )
        ) AS remaining_amount,
        so.status
      FROM sales_orders so
      LEFT JOIN customers c ON c.id = so.customer_id
      LEFT JOIN customer_payments cp ON cp.so_id = so.id AND cp.payment_date <= $1
      WHERE so.status NOT IN ('DRAFT', 'CANCELLED')
        AND so.order_date <= $1
      GROUP BY so.id, so.so_number, so.order_date, c.payment_term_days, c.name, so.total_amount, so.paid_amount, so.status
      HAVING GREATEST(
        0,
        so.total_amount - COALESCE(
          NULLIF(SUM(cp.amount), 0),
          CASE WHEN so.status = 'PAID' THEN so.total_amount ELSE COALESCE(so.paid_amount, 0) END
        )
      ) > 0.01
      ORDER BY due_date ASC
      `,
      [endDate]
    );

    const apRows: Array<{
      po_number: string;
      order_date: string;
      supplier_name: string;
      total_amount: string;
      paid_amount: string;
    }> = await this.dataSource.query(
      `
      SELECT
        po.po_number,
        TO_CHAR(po.order_date, 'YYYY-MM-DD') AS order_date,
        COALESCE(s.name, '-') AS supplier_name,
        po.total_amount,
        COALESCE(SUM(sp.amount), 0) AS paid_amount
      FROM purchase_orders po
      LEFT JOIN suppliers s ON s.id = po.supplier_id
      LEFT JOIN supplier_payments sp ON sp.po_id = po.id AND sp.payment_date <= $1
      WHERE po.status NOT IN ('DRAFT', 'CANCELLED')
        AND po.order_date <= $1
      GROUP BY po.id, po.po_number, po.order_date, s.name, po.total_amount
      HAVING po.total_amount - COALESCE(SUM(sp.amount), 0) > 0.01
      ORDER BY po.order_date ASC
      `,
      [endDate]
    );

    const loanRows: Array<{
      loan_code: string;
      facility_name: string;
      creditor_name: string;
      remaining_principal: string;
      status: string;
    }> = await this.dataSource.query(
      `
      SELECT loan_code, facility_name, creditor_name, remaining_principal, status
      FROM loans
      WHERE status = 'AKTIF' AND disbursement_date <= $1
      ORDER BY id ASC
      `,
      [endDate]
    );

    const arLedgerAccount = assets.find((a) => a.accountCode === "1-10300");
    const apLedgerAccount = liabilities.find((l) => l.accountCode === "2-10200");

    const openReceivables = arRows.map((r) => ({
      soNumber: r.so_number,
      orderDate: r.order_date,
      dueDate: r.due_date,
      customerName: r.customer_name,
      amount: Number(r.remaining_amount || 0),
      status: r.status,
      isOverdue: r.due_date < endDate,
    }));

    const openPayables = apRows.map((r) => ({
      poNumber: r.po_number,
      orderDate: r.order_date,
      supplierName: r.supplier_name,
      totalAmount: Number(r.total_amount || 0),
      paidAmount: Number(r.paid_amount || 0),
      remainingAmount: Number(r.total_amount || 0) - Number(r.paid_amount || 0),
    }));

    const activeLoans = loanRows.map((l) => ({
      loanCode: l.loan_code,
      facilityName: l.facility_name,
      creditorName: l.creditor_name,
      remainingPrincipal: Number(l.remaining_principal || 0),
      status: l.status,
    }));

    return {
      period: {
        month: targetMonth,
        label: periodLabel,
        startDate,
        endDate,
        generatedAt: new Date().toISOString(),
      },
      financial: {
        incomeStatement: {
          totalRevenue,
          totalCogs,
          grossProfit,
          grossMarginPct,
          totalExpense,
          netOperatingIncome,
          netMarginPct,
          revenueItems,
          cogsItems,
          expenseItems,
        },
        balanceSheet: {
          asOfDate: endDate,
          isBalanced,
          totalCashAndBank,
          totalAssets,
          totalLiabilities,
          totalEquities,
          cumulativeRetainedEarnings,
          assets,
          liabilities,
          equities,
        },
        trend: financialTrend,
      },
      inventory: {
        totalSku: stockByProduct.length,
        totalPcs: totalStockPcs,
        totalDus: totalStockDus,
        totalValuation: totalStockValuation,
        nearExpirySkuCount,
        byZone: Array.from(stockByZoneMap.values()).map((z) => ({
          ...z,
          valuation: Math.round(z.valuation),
        })),
        topProducts: stockByProduct.slice(0, 15),
        items: stockByProduct,
      },
      purchasing: poSummary,
      sales: salesSummary,
      receivablesAndPayables: {
        receivableLedgerBalance: arLedgerAccount ? arLedgerAccount.balance : 0,
        openReceivableTotal: openReceivables.reduce((s, r) => s + r.amount, 0),
        openReceivableCount: openReceivables.length,
        overdueReceivableCount: openReceivables.filter((r) => r.isOverdue).length,
        openReceivables,
        payableLedgerBalance: apLedgerAccount ? apLedgerAccount.balance : 0,
        openPayableTotal: openPayables.reduce((s, p) => s + p.remainingAmount, 0),
        openPayableCount: openPayables.length,
        openPayables,
        totalActiveLoans: activeLoans.reduce((s, l) => s + l.remainingPrincipal, 0),
        activeLoans,
      },
    };
  }
}

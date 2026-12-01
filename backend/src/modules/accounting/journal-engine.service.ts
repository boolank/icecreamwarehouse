import { Injectable, BadRequestException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource, QueryRunner } from "typeorm";
import { JournalEntry } from "./entities/journal-entry.entity";
import { JournalLine } from "./entities/journal-line.entity";
import { ChartOfAccount } from "./entities/chart-of-account.entity";

@Injectable()
export class JournalEngineService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
    @InjectRepository(JournalLine)
    private readonly lineRepo: Repository<JournalLine>,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    private readonly dataSource: DataSource
  ) {}

  /**
   * Menghasilkan nomor jurnal otomatis: JV-YYYYMM-XXXX
   */
  async generateEntryNumber(queryRunner?: QueryRunner): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `JV-${yearMonth}-`;

    const repo = queryRunner ? queryRunner.manager.getRepository(JournalEntry) : this.journalRepo;
    const lastEntry = await repo
      .createQueryBuilder("j")
      .where("j.entry_number LIKE :prefix", { prefix: `${prefix}%` })
      .orderBy("j.id", "DESC")
      .getOne();

    let seq = 1;
    if (lastEntry) {
      const parts = lastEntry.entryNumber.split("-");
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, "0")}`;
  }

  /**
   * Menemukan akun COA berdasarkan kode akun unik
   */
  async getAccountByNumber(accountNumber: string, queryRunner?: QueryRunner): Promise<ChartOfAccount> {
    const repo = queryRunner ? queryRunner.manager.getRepository(ChartOfAccount) : this.coaRepo;
    const aliases: Record<string, string[]> = {
      "1130": ["1-10400", "1130", "1104"],
      "1-10600": ["1-10600", "1160"],
      "1160": ["1-10600", "1160"],
      "2101": ["2-10200", "2101", "2100"],
      "2-10200": ["2-10200", "2101", "2100"],
      "1110": ["1-10100", "1110", "1101"],
      "1112": ["1-10200", "1112", "1102", "1103"],
      "1101": ["1-10100", "1101", "1110"],
      "1102": ["1-10200", "1102", "1112", "1103"],
      "1103": ["1-10200", "1103", "1102", "1112"],
      "1-10100": ["1-10100", "1101", "1110"],
      "1-10200": ["1-10200", "1102", "1103", "1112"],
      "1120": ["1-10300", "1120", "1103"],
      "1-10300": ["1-10300", "1120", "1103"],
      "5101": ["5-10100", "5101", "5000"],
      "4101": ["4-10100", "4101", "4000"],
      "4102": ["4-10100", "4102", "4101", "4000"],
      "4103": ["4-10100", "4103", "4101", "4000"],
      "4104": ["4-10100", "4104", "4101", "4000"],
      "4-10100": ["4-10100", "4101", "4102", "4103", "4104", "4000"],
      "5201": ["6-10500", "5201"],
      "5203": ["6-10500", "5203"],
    };
    const candidates = aliases[accountNumber] || [accountNumber];
    for (const code of candidates) {
      const acc = await repo.findOne({ where: { account_code: code, is_active: true } });
      if (acc) return acc;
    }

    // Fallback cerdas: cari akun yang cocok berdasarkan tipe atau nama
    const cleanNumber = accountNumber.replace(/[^0-9]/g, "");
    const allAccounts = await repo.find({ where: { is_active: true, is_header: false } });
    const match = allAccounts.find(
      (a) => a.account_code.replace(/[^0-9]/g, "").includes(cleanNumber) || cleanNumber.includes(a.account_code.replace(/[^0-9]/g, ""))
    );
    if (match) return match;

    throw new BadRequestException(`Akun COA '${accountNumber}' tidak ditemukan atau non-aktif.`);
  }

  /**
   * Otomasi Jurnal Penjualan / Tagihan Faktur SO (Invoice Recognition):
   * Debit: 1-10300 Piutang Usaha / Dagang
   * Kredit: 4-10100 Pendapatan Penjualan Es Krim
   */
  async createSalesInvoiceJournal(params: {
    soNumber: string;
    customerName: string;
    categoryCode?: string;
    totalAmount: number;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry | null> {
    const { soNumber, customerName, categoryCode, totalAmount, userId, queryRunner } = params;
    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      // Cek apakah jurnal tagihan untuk SO ini sudah pernah dibuat
      const existing = await runner.manager.findOne(JournalEntry, {
        where: { referenceCode: soNumber, referenceType: "OUTBOUND_INVOICE" },
      });
      if (existing) {
        if (isLocalRunner) await runner.release();
        return existing;
      }

      // Juga cek jika sudah ada OUTBOUND biasa dengan deskripsi penjualan
      const existingOutbound = await runner.manager.findOne(JournalEntry, {
        where: { referenceCode: soNumber, referenceType: "OUTBOUND" },
      });
      if (existingOutbound && existingOutbound.description?.includes("Penjualan")) {
        if (isLocalRunner) await runner.release();
        return existingOutbound;
      }

      const accReceivable = await this.getAccountByNumber("1120", runner);
      const accRevenue = await this.getAccountByNumber("4101", runner);

      const entryNumber = await this.generateEntryNumber(runner);
      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: new Date().toISOString().split("T")[0],
        referenceType: "OUTBOUND_INVOICE",
        referenceId: 0,
        referenceCode: soNumber,
        description: `Pengakuan Pendapatan & Piutang Penjualan SO ${soNumber} - ${customerName}`,
        totalDebit: totalAmount,
        totalCredit: totalAmount,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });
      const savedJournal = await runner.manager.save(journal);

      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accReceivable.id,
        description: `Piutang Usaha Penjualan SO ${soNumber} (${customerName})`,
        debitAmount: totalAmount,
        creditAmount: 0,
      });

      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accRevenue.id,
        description: `Pendapatan Penjualan Es Krim SO ${soNumber} (${categoryCode || "GT"})`,
        debitAmount: 0,
        creditAmount: totalAmount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }
      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      console.warn("createSalesInvoiceJournal fallback:", err);
      return null;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pembelian Inbound:
   * Debit: 1130 Persediaan Barang Dagang Es Krim
   * Kredit: 2101 Utang Usaha (Trade Payables)
   */
  async createInboundJournal(params: {
    poNumber: string;
    supplierName: string;
    totalAmount: number;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const { poNumber, supplierName, totalAmount, userId, queryRunner } = params;

    if (totalAmount <= 0) {
      throw new BadRequestException("Total nilai moneter jurnal pembelian harus lebih dari nol.");
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accInventory = await this.getAccountByNumber("1130", runner); // Persediaan Es Krim
      const accPayable = await this.getAccountByNumber("2101", runner);   // Utang Usaha
      let accPpn: ChartOfAccount | null = null;
      try {
        accPpn = await this.getAccountByNumber("1-10600", runner); // PPN Masukan
      } catch {
        accPpn = null;
      }

      // Hitung DPP dan PPN Masukan 11% (Dibulatkan ke atas sesuai faktur pemasok)
      const dppAmount = totalAmount;
      const ppnAmount = Math.ceil(dppAmount * 0.11);
      const invoiceTotal = accPpn ? dppAmount + ppnAmount : dppAmount;

      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: new Date().toISOString().split("T")[0],
        referenceType: "INBOUND",
        referenceCode: poNumber,
        description: `Penerimaan Pasokan PO ${poNumber} dari ${supplierName} (Faktur termasuk PPN 11%)`,
        totalDebit: invoiceTotal,
        totalCredit: invoiceTotal,
        isPosted: true,
        createdBy: userId,
        postedBy: userId,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);
      const lines: JournalLine[] = [];

      // Line 1: Debit Persediaan (DPP)
      lines.push(
        runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accInventory.id,
          description: `Persediaan Es Krim (DPP) - Inbound PO ${poNumber}`,
          debitAmount: dppAmount,
          creditAmount: 0,
        })
      );

      // Line 2: Debit PPN Masukan (PPN 11%) jika akun tersedia
      if (accPpn && ppnAmount > 0) {
        lines.push(
          runner.manager.create(JournalLine, {
            journalId: savedJournal.id,
            accountId: accPpn.id,
            description: `PPN Masukan 11% - Inbound PO ${poNumber}`,
            debitAmount: ppnAmount,
            creditAmount: 0,
          })
        );
      }

      // Line 3: Kredit Utang Usaha (Total Faktur Tagihan Supplier)
      lines.push(
        runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accPayable.id,
          description: `Utang Tagihan Pembelian (DPP + PPN) kepada ${supplierName}`,
          debitAmount: 0,
          creditAmount: invoiceTotal,
        })
      );

      await runner.manager.save(lines);

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      savedJournal.lines = lines;
      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  async createSupplierBonusAllocationJournal(params: {
    receiptNumber: string;
    supplierName: string;
    transactionDate: string;
    totalCost: number;
    inventoryCostReduction: number;
    cogsCostReduction: number;
    userId?: number;
    queryRunner: QueryRunner;
  }): Promise<JournalEntry> {
    const {
      receiptNumber,
      supplierName,
      transactionDate,
      totalCost,
      inventoryCostReduction,
      cogsCostReduction,
      userId,
      queryRunner,
    } = params;
    const roundedTotal = Math.round(totalCost * 100) / 100;
    const roundedInventoryReduction =
      Math.round(inventoryCostReduction * 100) / 100;
    const roundedCogsReduction = Math.round(cogsCostReduction * 100) / 100;

    if (
      roundedTotal <= 0 ||
      roundedInventoryReduction < 0 ||
      roundedCogsReduction < 0 ||
      Math.abs(
        roundedInventoryReduction + roundedCogsReduction - roundedTotal,
      ) >= 0.01
    ) {
      throw new BadRequestException(
        "Alokasi biaya bonus harus seimbang dan bernilai positif.",
      );
    }

    const entryNumber = await this.generateEntryNumber(queryRunner);
    const inventoryAccount = await this.getAccountByNumber("1130", queryRunner);
    const cogsAccount = await this.getAccountByNumber("5101", queryRunner);
    const journal = queryRunner.manager.create(JournalEntry, {
      entryNumber,
      transactionDate,
      referenceType: "SUPPLIER_BONUS",
      referenceCode: receiptNumber,
      description: `Alokasi biaya rebate bonus supplier ${supplierName} (${receiptNumber})`,
      totalDebit: roundedTotal,
      totalCredit: roundedTotal,
      isPosted: true,
      createdBy: userId,
      postedBy: userId,
      postedAt: new Date(),
    });
    const savedJournal = await queryRunner.manager.save(journal);
    const lines: JournalLine[] = [
      queryRunner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: inventoryAccount.id,
        description: `Persediaan barang bonus supplier ${receiptNumber}`,
        debitAmount: roundedTotal,
        creditAmount: 0,
      }),
    ];

    if (roundedInventoryReduction > 0) {
      lines.push(
        queryRunner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: inventoryAccount.id,
          description: `Pengurangan biaya persediaan barang eligible ${receiptNumber}`,
          debitAmount: 0,
          creditAmount: roundedInventoryReduction,
        }),
      );
    }

    if (roundedCogsReduction > 0) {
      lines.push(
        queryRunner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: cogsAccount.id,
          description: `Pengurangan HPP rebate supplier ${receiptNumber}`,
          debitAmount: 0,
          creditAmount: roundedCogsReduction,
        }),
      );
    }

    await queryRunner.manager.save(lines);
    savedJournal.lines = lines;
    return savedJournal;
  }

  /**
   * Otomasi Jurnal Penjualan Ganda Outbound:
   * Jurnal 1: Pendapatan & Piutang Usaha
   *   Debit: 1120 Piutang Usaha
   *   Kredit: 4101-4104 Pendapatan Penjualan Es Krim
   * Jurnal 2: Pengakuan HPP Berbasis FEFO
   *   Debit: 5101 Beban Pokok Penjualan (HPP)
   *   Kredit: 1130 Persediaan Barang Dagang Es Krim
   */
  async createOutboundJournals(params: {
    soNumber: string;
    customerName: string;
    categoryCode: string; // 'MT' | 'GT' | 'HOREKA' | 'AGEN'
    revenueAmount: number;
    cogsAmount: number;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<{ revenueJournal: JournalEntry; cogsJournal: JournalEntry }> {
    const { soNumber, customerName, categoryCode, revenueAmount, cogsAmount, userId, queryRunner } = params;

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      // Tentukan kode akun pendapatan berdasarkan segmen
      let revenueAccountCode = "4102"; // default General Trade
      if (categoryCode === "MT") revenueAccountCode = "4101";
      else if (categoryCode === "HOREKA") revenueAccountCode = "4103";
      else if (categoryCode === "AGEN") revenueAccountCode = "4104";

      const accReceivable = await this.getAccountByNumber("1120", runner);
      const accRevenue = await this.getAccountByNumber(revenueAccountCode, runner);
      const accCogs = await this.getAccountByNumber("5101", runner);
      const accInventory = await this.getAccountByNumber("1130", runner);

      // --- 1. JURNAL PENDAPATAN & PIUTANG ---
      let savedRevJournal: JournalEntry;
      const existingRev = await runner.manager.findOne(JournalEntry, {
        where: [
          { referenceCode: soNumber, referenceType: "OUTBOUND_INVOICE" },
          { referenceCode: soNumber, referenceType: "OUTBOUND" },
        ],
      });

      if (existingRev && existingRev.description?.includes("Penjualan")) {
        savedRevJournal = existingRev;
      } else {
        const entryNumRev = await this.generateEntryNumber(runner);
        const revJournal = runner.manager.create(JournalEntry, {
          entryNumber: entryNumRev,
          transactionDate: new Date().toISOString().split("T")[0],
          referenceType: "OUTBOUND",
          referenceCode: soNumber,
          description: `Penjualan Es Krim SO ${soNumber} kepada ${customerName}`,
          totalDebit: revenueAmount,
          totalCredit: revenueAmount,
          isPosted: true,
          createdBy: userId,
          postedBy: userId,
          postedAt: new Date(),
        });
        savedRevJournal = await runner.manager.save(revJournal);

        const lineRec = runner.manager.create(JournalLine, {
          journalId: savedRevJournal.id,
          accountId: accReceivable.id,
          description: `Piutang Usaha Penjualan - ${customerName}`,
          debitAmount: revenueAmount,
          creditAmount: 0,
        });

        const lineRev = runner.manager.create(JournalLine, {
          journalId: savedRevJournal.id,
          accountId: accRevenue.id,
          description: `Pendapatan Penjualan Segmen ${categoryCode}`,
          debitAmount: 0,
          creditAmount: revenueAmount,
        });
        await runner.manager.save([lineRec, lineRev]);
        savedRevJournal.lines = [lineRec, lineRev];
      }

      // --- 2. JURNAL BEBAN POKOK PENJUALAN (HPP FEFO) ---
      const entryNumCogs = await this.generateEntryNumber(runner);
      const cogsJournal = runner.manager.create(JournalEntry, {
        entryNumber: entryNumCogs,
        transactionDate: new Date().toISOString().split("T")[0],
        referenceType: "OUTBOUND",
        referenceCode: soNumber,
        description: `Pengakuan HPP FEFO Pengeluaran Stok SO ${soNumber}`,
        totalDebit: cogsAmount,
        totalCredit: cogsAmount,
        isPosted: true,
        createdBy: userId,
        postedBy: userId,
        postedAt: new Date(),
      });
      const savedCogsJournal = await runner.manager.save(cogsJournal);

      const lineCogs = runner.manager.create(JournalLine, {
        journalId: savedCogsJournal.id,
        accountId: accCogs.id,
        description: `Beban Pokok Penjualan (HPP) FEFO SO ${soNumber}`,
        debitAmount: cogsAmount,
        creditAmount: 0,
      });

      const lineInv = runner.manager.create(JournalLine, {
        journalId: savedCogsJournal.id,
        accountId: accInventory.id,
        description: `Pengurangan Persediaan Es Krim Gudang SO ${soNumber}`,
        debitAmount: 0,
        creditAmount: cogsAmount,
      });
      await runner.manager.save([lineCogs, lineInv]);
      savedCogsJournal.lines = [lineCogs, lineInv];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return {
        revenueJournal: savedRevJournal,
        cogsJournal: savedCogsJournal,
      };
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pemusnahan Es Krim Rusak / Meleleh (Spoilage Write-Off):
   * Debit: 5201 Beban Kerugian Barang Rusak / Meleleh
   * Kredit: 1130 Persediaan Barang Dagang Es Krim
   */
  async createSpoilageJournal(params: {
    returnNumber: string;
    totalLossAmount: number;
    reason?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const { returnNumber, totalLossAmount, reason, userId, queryRunner } = params;

    if (totalLossAmount <= 0) {
      throw new BadRequestException("Total nilai moneter pemusnahan barang harus lebih dari nol.");
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);

      const accSpoilageLoss = await this.getAccountByNumber("5201", runner);
      const accInventory = await this.getAccountByNumber("1130", runner);

      const today = new Date().toISOString().split("T")[0];
      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: today,
        referenceType: "SPOILAGE_WRITEOFF",
        referenceId: 0,
        referenceCode: returnNumber,
        description: `Pemusnahan Es Krim Rusak / Meleleh Ref ${returnNumber}${reason ? ` (${reason})` : ""}`,
        totalDebit: totalLossAmount,
        totalCredit: totalLossAmount,
        isPosted: true,
        createdBy: userId || 1,
      });

      const savedJournal = await runner.manager.save(journal);

      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accSpoilageLoss.id,
        description: `Pengakuan Kerugian Es Krim Rusak / Spoilage ${returnNumber}`,
        debitAmount: totalLossAmount,
        creditAmount: 0,
      });

      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accInventory.id,
        description: `Pengurangan Persediaan Es Krim Rusak ${returnNumber}`,
        debitAmount: 0,
        creditAmount: totalLossAmount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Penyesuaian Stock Opname:
   * Jika Susut/Defisit:
   *   Debit: 5203 Beban Selisih Stok (Susut Opname)
   *   Kredit: 1130 Persediaan Barang Dagang Es Krim
   * Jika Surplus/Lebih:
   *   Debit: 1130 Persediaan Barang Dagang Es Krim
   *   Kredit: 5203 Beban Selisih Stok (Susut Opname)
   */
  async createOpnameAdjustmentJournal(params: {
    opnameCode: string;
    varianceAmount: number; // Positif jika surplus, negatif jika susut
    notes?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry | null> {
    const { opnameCode, varianceAmount, notes, userId, queryRunner } = params;

    if (Math.abs(varianceAmount) === 0) {
      return null; // Tidak ada selisih, tidak perlu jurnal
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accOpnameLoss = await this.getAccountByNumber("5203", runner);
      const accInventory = await this.getAccountByNumber("1130", runner);

      const isShortage = varianceAmount < 0;
      const absoluteAmount = Math.abs(varianceAmount);

      const today = new Date().toISOString().split("T")[0];
      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: today,
        referenceType: "OPNAME_ADJUSTMENT",
        referenceId: 0,
        referenceCode: opnameCode,
        description: `Penyesuaian Stock Opname ${opnameCode} (${isShortage ? "Selisih Kurang/Susut" : "Selisih Lebih/Surplus"})${notes ? ` - ${notes}` : ""}`,
        totalDebit: absoluteAmount,
        totalCredit: absoluteAmount,
        isPosted: true,
        createdBy: userId || 1,
      });

      const savedJournal = await runner.manager.save(journal);

      let lineDebit: JournalLine;
      let lineCredit: JournalLine;

      if (isShortage) {
        // Susut: Beban Bertambah (Debit 5203), Persediaan Berkurang (Kredit 1130)
        lineDebit = runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accOpnameLoss.id,
          description: `Pengakuan Beban Selisih Kurang Opname ${opnameCode}`,
          debitAmount: absoluteAmount,
          creditAmount: 0,
        });

        lineCredit = runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accInventory.id,
          description: `Penyesuaian Pengurangan Persediaan Opname ${opnameCode}`,
          debitAmount: 0,
          creditAmount: absoluteAmount,
        });
      } else {
        // Surplus: Persediaan Bertambah (Debit 1130), Beban Berkurang (Kredit 5203)
        lineDebit = runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accInventory.id,
          description: `Penyesuaian Penambahan Persediaan Opname ${opnameCode}`,
          debitAmount: absoluteAmount,
          creditAmount: 0,
        });

        lineCredit = runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accOpnameLoss.id,
          description: `Pengakuan Pemulihan/Surplus Stok Opname ${opnameCode}`,
          debitAmount: 0,
          creditAmount: absoluteAmount,
        });
      }

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Penerimaan Pembayaran dari Pelanggan (Pelunasan Piutang Usaha)
   * Debit: 1-10200 Bank BCA / 1-10100 Kas Operasional
   * Kredit: 1-10300 Piutang Usaha
   */
  async createCustomerPaymentJournal(params: {
    soNumber: string;
    customerName: string;
    paymentAmount: number;
    paymentMethod: "CASH" | "BANK";
    paymentDate?: string;
    bankAccountCode?: string;
    referenceNo?: string;
    notes?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const { soNumber, customerName, paymentAmount, paymentMethod, paymentDate, bankAccountCode, referenceNo, notes, userId, queryRunner } = params;

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accCashOrBank = await this.getAccountByNumber(
        bankAccountCode || (paymentMethod === "CASH" ? "1-10100" : "1-10200"),
        runner
      );
      const accReceivable = await this.getAccountByNumber("1120", runner);

      const today = paymentDate || new Date().toISOString().split("T")[0];
      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: today,
        referenceType: "PAYMENT_RECEIPT",
        referenceId: 0,
        referenceCode: soNumber,
        description: `Penerimaan Pembayaran SO ${soNumber} dari ${customerName}${referenceNo ? ` [Ref: ${referenceNo}]` : ""}${notes ? ` - ${notes}` : ""}`,
        totalDebit: paymentAmount,
        totalCredit: paymentAmount,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);

      // Debit Kas / Bank (Aset Bertambah)
      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accCashOrBank.id,
        description: `Penerimaan Kas/Bank dari ${customerName} atas SO ${soNumber}`,
        debitAmount: paymentAmount,
        creditAmount: 0,
      });

      // Kredit Piutang Usaha (Aset Piutang Berkurang/Lunas)
      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accReceivable.id,
        description: `Pelunasan Piutang Usaha atas SO ${soNumber}`,
        debitAmount: 0,
        creditAmount: paymentAmount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pelunasan Hutang Usaha Supplier (Accounts Payable):
   * Debit: 2-10200 / 2101 Utang Usaha (Liabilitas berkurang)
   * Kredit: 1-10100 (Kas) atau 1-10200 (Bank BCA) (Aset berkurang)
   */
  async createSupplierPaymentJournal(params: {
    poNumber: string;
    supplierName: string;
    paymentAmount: number;
    paymentMethod: "CASH" | "BANK";
    paymentDate?: string;
    bankAccountCode?: string;
    referenceNo?: string;
    notes?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const {
      poNumber,
      supplierName,
      paymentAmount,
      paymentMethod,
      paymentDate,
      bankAccountCode,
      referenceNo,
      notes,
      userId,
      queryRunner,
    } = params;

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      // Utang Usaha (Liabilitas berkurang di Debit)
      const accPayable = await this.getAccountByNumber("2101", runner);

      // Kas / Bank (Aset berkurang di Kredit)
      const cashOrBankCode =
        bankAccountCode || (paymentMethod === "CASH" ? "1-10100" : "1-10200");
      const accCashOrBank = await this.getAccountByNumber(cashOrBankCode, runner);

      const today = paymentDate || new Date().toISOString().split("T")[0];
      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: today,
        referenceType: "SUPPLIER_PAYMENT",
        referenceId: 0,
        referenceCode: poNumber,
        description: `Pelunasan Utang Usaha PO ${poNumber} kepada ${supplierName}${
          referenceNo ? ` [Ref: ${referenceNo}]` : ""
        }${notes ? ` - ${notes}` : ""}`,
        totalDebit: paymentAmount,
        totalCredit: paymentAmount,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);

      // Debit Utang Usaha (Liabilitas Berkurang)
      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accPayable.id,
        description: `Pelunasan Utang Usaha Supplier ${supplierName} atas PO ${poNumber}`,
        debitAmount: paymentAmount,
        creditAmount: 0,
      });

      // Kredit Kas / Bank (Kas/Bank Berkurang)
      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accCashOrBank.id,
        description: `Pengeluaran ${accCashOrBank.account_name} untuk pembayaran PO ${poNumber}`,
        debitAmount: 0,
        creditAmount: paymentAmount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pengeluaran Operasional / Kas Keluar:
   * Debit: Akun Beban (6xxx) dari kategori beban
   * Kredit: Akun Kas (1-10100) atau Bank (1-10200)
   */
  async createExpenseJournal(params: {
    expenseNumber: string;
    expenseDate: string;
    expenseCategoryName: string;
    expenseAccountCode: string;
    amount: number;
    paymentMethod: "CASH" | "BANK";
    cashBankAccountCode?: string;
    payee: string;
    referenceNo?: string;
    notes?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const {
      expenseNumber,
      expenseDate,
      expenseCategoryName,
      expenseAccountCode,
      amount,
      paymentMethod,
      cashBankAccountCode,
      payee,
      referenceNo,
      notes,
      userId,
      queryRunner,
    } = params;

    if (amount <= 0) {
      throw new BadRequestException("Nominal pengeluaran operasional harus lebih dari nol.");
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accExpense = await this.getAccountByNumber(expenseAccountCode, runner);
      const accCashOrBank = await this.getAccountByNumber(
        cashBankAccountCode || (paymentMethod === "CASH" ? "1-10100" : "1-10200"),
        runner
      );

      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: expenseDate || new Date().toISOString().split("T")[0],
        referenceType: "EXPENSE",
        referenceId: 0,
        referenceCode: expenseNumber,
        description: `Pengeluaran Operasional: ${expenseCategoryName} kpd ${payee}${referenceNo ? ` [Ref: ${referenceNo}]` : ""}${notes ? ` - ${notes}` : ""}`,
        totalDebit: amount,
        totalCredit: amount,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);

      // Debit Beban Operasional (Beban Bertambah di sisi Debit)
      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accExpense.id,
        description: `Beban ${expenseCategoryName} - ${payee}`,
        debitAmount: amount,
        creditAmount: 0,
      });

      // Kredit Kas / Bank (Aset Berkurang di sisi Kredit)
      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accCashOrBank.id,
        description: `Pembayaran ${paymentMethod} Pengeluaran ${expenseNumber}`,
        debitAmount: 0,
        creditAmount: amount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pencairan Pinjaman / Modal Awal:
   * Debit: 1-10100 Kas Operasional / 1-10200 Bank BCA (Aset Kas Bertambah)
   * Kredit: 2-10100 Pinjaman Perorangan (Kas Awal) / Utang Pinjaman (Liabilitas Bertambah)
   */
  async createLoanDisbursementJournal(params: {
    loanCode: string;
    facilityName: string;
    creditorName: string;
    principalAmount: number;
    disbursementDate: string;
    disbursementAccountCode?: string;
    liabilityAccountCode?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const {
      loanCode,
      facilityName,
      creditorName,
      principalAmount,
      disbursementDate,
      disbursementAccountCode,
      liabilityAccountCode,
      userId,
      queryRunner,
    } = params;

    if (principalAmount <= 0) {
      throw new BadRequestException("Pokok pinjaman harus lebih dari nol.");
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accCashOrBank = await this.getAccountByNumber(
        disbursementAccountCode || "1-10100",
        runner
      );
      const accLiability = await this.getAccountByNumber(
        liabilityAccountCode || "2-10100",
        runner
      );

      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: disbursementDate || new Date().toISOString().split("T")[0],
        referenceType: "LOAN_DISBURSEMENT",
        referenceId: 0,
        referenceCode: loanCode,
        description: `Pencairan ${facilityName} dari ${creditorName} (Ref: ${loanCode})`,
        totalDebit: principalAmount,
        totalCredit: principalAmount,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);

      // Debit Kas / Bank (Aset Bertambah)
      const lineDebit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accCashOrBank.id,
        description: `Penerimaan Kas/Bank dari ${facilityName} (${creditorName})`,
        debitAmount: principalAmount,
        creditAmount: 0,
      });

      // Kredit Utang Pinjaman (Liabilitas Bertambah)
      const lineCredit = runner.manager.create(JournalLine, {
        journalId: savedJournal.id,
        accountId: accLiability.id,
        description: `Kewajiban Pinjaman ${facilityName} - ${creditorName}`,
        debitAmount: 0,
        creditAmount: principalAmount,
      });

      await runner.manager.save([lineDebit, lineCredit]);
      savedJournal.lines = [lineDebit, lineCredit];

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Otomasi Jurnal Pembayaran Angsuran Pinjaman:
   * Debit: 2-10100 Pinjaman Perorangan (Liabilitas Berkurang)
   * Debit: 6-10800 Beban Bunga (Bila ada bunga)
   * Kredit: 1-10100 Kas Operasional / 1-10200 Bank BCA (Aset Kas Berkurang)
   */
  async createLoanPaymentJournal(params: {
    loanCode: string;
    facilityName: string;
    creditorName: string;
    installmentNo: number;
    principalAmount: number;
    interestAmount: number;
    paymentDate: string;
    bankAccountCode?: string;
    liabilityAccountCode?: string;
    referenceNo?: string;
    notes?: string;
    userId?: number;
    queryRunner?: QueryRunner;
  }): Promise<JournalEntry> {
    const {
      loanCode,
      facilityName,
      creditorName,
      installmentNo,
      principalAmount,
      interestAmount,
      paymentDate,
      bankAccountCode,
      liabilityAccountCode,
      referenceNo,
      notes,
      userId,
      queryRunner,
    } = params;

    const totalPaid = principalAmount + interestAmount;
    if (totalPaid <= 0) {
      throw new BadRequestException("Jumlah pembayaran angsuran harus lebih dari nol.");
    }

    const runner = queryRunner || this.dataSource.createQueryRunner();
    const isLocalRunner = !queryRunner;

    if (isLocalRunner) {
      await runner.connect();
      await runner.startTransaction();
    }

    try {
      const entryNumber = await this.generateEntryNumber(runner);
      const accLiability = await this.getAccountByNumber(
        liabilityAccountCode || "2-10100",
        runner
      );
      const accCashOrBank = await this.getAccountByNumber(
        bankAccountCode || "1-10100",
        runner
      );

      const journal = runner.manager.create(JournalEntry, {
        entryNumber,
        transactionDate: paymentDate || new Date().toISOString().split("T")[0],
        referenceType: "LOAN_INSTALLMENT",
        referenceId: 0,
        referenceCode: loanCode,
        description: `Pembayaran Angsuran ke-${installmentNo} ${facilityName} (${creditorName})${referenceNo ? ` [Ref: ${referenceNo}]` : ""}${notes ? ` - ${notes}` : ""}`,
        totalDebit: totalPaid,
        totalCredit: totalPaid,
        isPosted: true,
        createdBy: userId || 1,
        postedBy: userId || 1,
        postedAt: new Date(),
      });

      const savedJournal = await runner.manager.save(journal);
      const lines: JournalLine[] = [];

      // Line 1: Debit Pokok Pinjaman (Utang Berkurang)
      if (principalAmount > 0) {
        lines.push(
          runner.manager.create(JournalLine, {
            journalId: savedJournal.id,
            accountId: accLiability.id,
            description: `Pelunasan Pokok Angsuran ke-${installmentNo} ${loanCode}`,
            debitAmount: principalAmount,
            creditAmount: 0,
          })
        );
      }

      // Line 2: Debit Bunga Pinjaman (Bila ada)
      if (interestAmount > 0) {
        let accInterest: ChartOfAccount;
        try {
          accInterest = await this.getAccountByNumber("6-10800", runner);
        } catch {
          accInterest = accLiability;
        }
        lines.push(
          runner.manager.create(JournalLine, {
            journalId: savedJournal.id,
            accountId: accInterest.id,
            description: `Beban Bunga Angsuran ke-${installmentNo} ${loanCode}`,
            debitAmount: interestAmount,
            creditAmount: 0,
          })
        );
      }

      // Line 3: Kredit Kas/Bank (Kas Keluar)
      lines.push(
        runner.manager.create(JournalLine, {
          journalId: savedJournal.id,
          accountId: accCashOrBank.id,
          description: `Pembayaran Kas/Bank Angsuran ke-${installmentNo} ${loanCode}`,
          debitAmount: 0,
          creditAmount: totalPaid,
        })
      );

      await runner.manager.save(lines);
      savedJournal.lines = lines;

      if (isLocalRunner) {
        await runner.commitTransaction();
      }

      return savedJournal;
    } catch (err) {
      if (isLocalRunner) {
        await runner.rollbackTransaction();
      }
      throw err;
    } finally {
      if (isLocalRunner) {
        await runner.release();
      }
    }
  }

  /**
   * Mengambil daftar seluruh jurnal beserta baris akunnya
   */
  async findAllJournals(): Promise<JournalEntry[]> {
    return this.journalRepo.find({
      relations: ["lines", "lines.account"],
      order: { id: "DESC" },
      take: 50,
    });
  }
}

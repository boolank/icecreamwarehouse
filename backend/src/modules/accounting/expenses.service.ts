import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, Between } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { ExpenseCategory } from './entities/expense-category.entity';
import { OperationalExpense } from './entities/operational-expense.entity';
import { OperationalExpenseAttachment } from './entities/operational-expense-attachment.entity';
import { ChartOfAccount } from './entities/chart-of-account.entity';
import { JournalEngineService } from './journal-engine.service';
import { ExpenseListQueryDto } from './dto/expense-list-query.dto';
import {
  escapeLikeTerm,
  paginateQuery,
} from '../../common/utils/pagination';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export interface UploadedProofFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(ExpenseCategory)
    private readonly categoryRepo: Repository<ExpenseCategory>,
    @InjectRepository(OperationalExpense)
    private readonly expenseRepo: Repository<OperationalExpense>,
    @InjectRepository(OperationalExpenseAttachment)
    private readonly attachmentRepo: Repository<OperationalExpenseAttachment>,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    private readonly journalEngine: JournalEngineService,
    private readonly dataSource: DataSource
  ) {}

  private readonly uploadRootDir = path.resolve(process.cwd(), 'uploads', 'expenses');

  /**
   * Identifikasi otomatis tipe bukti pembayaran dari magic bytes & ekstensi file.
   * Hanya mengizinkan PDF, PNG, JPG, dan JPEG.
   */
  private detectAndValidateProofFile(file: UploadedProofFile): {
    fileType: 'PDF' | 'IMAGE';
    mimeType: string;
    extension: string;
  } {
    const buf = file?.buffer;
    if (!buf || buf.length < 5) {
      throw new BadRequestException(
        `File '${file?.originalname || 'lampiran'}' kosong atau tidak valid.`,
      );
    }

    // PDF: %PDF-
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { fileType: 'PDF', mimeType: 'application/pdf', extension: 'pdf' };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { fileType: 'IMAGE', mimeType: 'image/png', extension: 'png' };
    }

    // JPEG/JPG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      const origExt = path.extname(file.originalname || '').toLowerCase();
      return {
        fileType: 'IMAGE',
        mimeType: 'image/jpeg',
        extension: origExt === '.jpeg' ? 'jpeg' : 'jpg',
      };
    }

    throw new BadRequestException(
      `Format file '${file.originalname}' tidak didukung. Hanya file PDF, PNG, JPG, atau JPEG yang diperbolehkan.`,
    );
  }

  // ==========================================
  // 1. MASTER DATA EXPENSE CATEGORIES & COA
  // ==========================================

  async getExpenseAccounts() {
    return this.coaRepo.find({
      where: { account_type: 'EXPENSE', is_deleted: false, is_header: false },
      order: { account_code: 'ASC' },
    });
  }

  async findAllCategories(query: PaginationQueryDto = {}, group?: string) {
    const qb = this.categoryRepo
      .createQueryBuilder('category')
      .leftJoinAndSelect('category.account', 'account')
      .where('category.is_deleted = false')
      .orderBy('category.category_group', 'ASC')
      .addOrderBy('category.name', 'ASC');

    if (group) {
      qb.andWhere('category.category_group = :group', { group });
    }

    if (query.search?.trim()) {
      const search = `%${escapeLikeTerm(query.search.trim())}%`;
      qb.andWhere(
        '(category.code ILIKE :search OR category.name ILIKE :search OR category.category_group ILIKE :search)',
        { search }
      );
    }

    const result = await paginateQuery(qb, query);
    if (Array.isArray(result)) {
      return result;
    }

    const groupCounts = await this.categoryRepo
      .createQueryBuilder('category')
      .select('category.category_group', 'group')
      .addSelect('COUNT(*)', 'count')
      .where('category.is_deleted = false')
      .groupBy('category.category_group')
      .getRawMany<{ group: string; count: string }>();

    return {
      ...result,
      summary: {
        totalActive: await this.categoryRepo.count({
          where: { is_deleted: false, is_active: true },
        }),
        groups: Object.fromEntries(
          groupCounts.map(({ group: groupName, count }) => [
            groupName,
            Number(count),
          ])
        ),
      },
    };
  }

  async findOneCategory(id: number) {
    const cat = await this.categoryRepo.findOne({
      where: { id, is_deleted: false },
      relations: ['account'],
    });
    if (!cat) {
      throw new NotFoundException(`Kategori pengeluaran ID ${id} tidak ditemukan.`);
    }
    return cat;
  }

  async createCategory(
    data: {
      code: string;
      name: string;
      category_group: string;
      account_code: string;
      default_payment_method?: 'CASH' | 'BANK';
      requires_vehicle?: boolean;
      requires_freezer?: boolean;
      description?: string;
    },
    userId?: number
  ) {
    const acc = await this.coaRepo.findOne({
      where: { account_code: data.account_code, is_deleted: false },
    });
    if (!acc) {
      throw new BadRequestException(`Akun COA '${data.account_code}' tidak ditemukan.`);
    }

    const existing = await this.categoryRepo.findOne({
      where: { code: data.code, is_deleted: false },
    });
    if (existing) {
      throw new BadRequestException(`Kode kategori '${data.code}' sudah terdaftar.`);
    }

    const cat = this.categoryRepo.create({
      ...data,
      account_id: acc.id,
      created_by: userId || 1,
      updated_by: userId || 1,
    });
    return this.categoryRepo.save(cat);
  }

  async updateCategory(
    id: number,
    data: Partial<{
      name: string;
      category_group: string;
      account_code: string;
      default_payment_method: 'CASH' | 'BANK';
      requires_vehicle: boolean;
      requires_freezer: boolean;
      is_active: boolean;
      description: string;
    }>,
    userId?: number
  ) {
    const cat = await this.findOneCategory(id);

    if (data.account_code && data.account_code !== cat.account_code) {
      const acc = await this.coaRepo.findOne({
        where: { account_code: data.account_code, is_deleted: false },
      });
      if (!acc) {
        throw new BadRequestException(`Akun COA '${data.account_code}' tidak ditemukan.`);
      }
      cat.account_id = acc.id;
      cat.account_code = data.account_code;
    }

    Object.assign(cat, data);
    cat.updated_by = userId || 1;
    return this.categoryRepo.save(cat);
  }

  async deleteCategory(id: number, userId?: number) {
    const cat = await this.findOneCategory(id);
    cat.is_deleted = true;
    cat.updated_by = userId || 1;
    return this.categoryRepo.save(cat);
  }

  // ==========================================
  // 2. OPERATIONAL EXPENSES (TRANSAKSI KAS KELUAR)
  // ==========================================

  private async generateExpenseNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prefix = `BKK-${yearMonth}-`;

    const last = await this.expenseRepo
      .createQueryBuilder('e')
      .where('e.expense_number LIKE :prefix', { prefix: `${prefix}%` })
      .orderBy('e.id', 'DESC')
      .getOne();

    let seq = 1;
    if (last) {
      const parts = last.expense_number.split('-');
      if (parts.length === 3) {
        seq = parseInt(parts[2], 10) + 1;
      }
    }
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  async findAllExpenses(params: ExpenseListQueryDto) {
    let qb = this.expenseRepo
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.category', 'cat')
      .leftJoinAndSelect('cat.account', 'acc')
      .leftJoinAndSelect('e.freezer_location', 'frz')
      .leftJoinAndSelect('e.journal_entry', 'je')
      .leftJoinAndSelect('e.attachments', 'att')
      .where('e.is_deleted = FALSE')
      .orderBy('e.expense_date', 'DESC')
      .addOrderBy('e.id', 'DESC')
      .addOrderBy('att.sequence_no', 'ASC');

    if (params.startDate) {
      qb = qb.andWhere('e.expense_date >= :startDate', {
        startDate: params.startDate,
      });
    }

    if (params.endDate) {
      qb = qb.andWhere('e.expense_date <= :endDate', {
        endDate: params.endDate,
      });
    }

    if (params?.categoryId) {
      qb = qb.andWhere('e.category_id = :catId', { catId: params.categoryId });
    }

    if (params?.paymentMethod) {
      qb = qb.andWhere('e.payment_method = :pm', { pm: params.paymentMethod });
    }

    if (params.search?.trim()) {
      const search = `%${escapeLikeTerm(params.search.trim())}%`;
      qb = qb.andWhere(
        '(e.expense_number ILIKE :search OR e.payee ILIKE :search OR e.reference_no ILIKE :search OR e.notes ILIKE :search OR cat.name ILIKE :search)',
        { search }
      );
    }

    return paginateQuery(qb, params);
  }

  async createExpense(
    data: {
      expenseDate?: string;
      categoryId: number;
      amount: number;
      paymentMethod: 'CASH' | 'BANK';
      cashBankAccountCode?: string;
      payee: string;
      vehicleNumber?: string;
      freezerLocationId?: number;
      referenceNo?: string;
      notes?: string;
      isDraft?: boolean | string;
      status?: 'DRAFT' | 'CONFIRMED';
    },
    userId?: number,
    files: UploadedProofFile[] = [],
  ) {
    const amountNum = Number(data.amount);
    const categoryIdNum = Number(data.categoryId);
    const freezerLocationIdNum = data.freezerLocationId ? Number(data.freezerLocationId) : null;

    if (!amountNum || amountNum <= 0) {
      throw new BadRequestException('Jumlah pengeluaran harus lebih besar dari 0.');
    }

    if (!files || files.length === 0) {
      throw new BadRequestException(
        'Bukti pembayaran wajib dilampirkan (format PDF, PNG, JPG, atau JPEG).',
      );
    }

    const validatedFiles = files.map((file) => ({
      file,
      meta: this.detectAndValidateProofFile(file),
    }));

    const category = await this.findOneCategory(categoryIdNum);
    if (!category.is_active) {
      throw new BadRequestException(`Kategori biaya '${category.name}' berstatus non-aktif.`);
    }

    const expenseNumber = await this.generateExpenseNumber();
    const expenseDate = data.expenseDate || new Date().toISOString().split('T')[0];
    const cashBankCode = data.cashBankAccountCode || (data.paymentMethod === 'CASH' ? '1-10100' : '1-10200');
    const isDraft = data.isDraft === true || data.isDraft === 'true' || data.status === 'DRAFT';

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    const writtenDiskPaths: string[] = [];

    try {
      let journal: any = null;
      if (!isDraft) {
        // 1. Buat Jurnal Umum Otomatis jika langsung diposting
        journal = await this.journalEngine.createExpenseJournal({
          expenseNumber,
          expenseDate,
          expenseCategoryName: category.name,
          expenseAccountCode: category.account_code,
          amount: amountNum,
          paymentMethod: data.paymentMethod,
          cashBankAccountCode: cashBankCode,
          payee: data.payee,
          referenceNo: data.referenceNo,
          notes: data.notes,
          userId: userId || 1,
          queryRunner: runner,
        });
      }

      // 2. Simpan Bukti Pengeluaran Kas Keluar (BKK)
      const expense = runner.manager.create(OperationalExpense, {
        expense_number: expenseNumber,
        expense_date: expenseDate,
        category_id: category.id,
        amount: amountNum,
        payment_method: data.paymentMethod,
        cash_bank_account_code: cashBankCode,
        payee: data.payee,
        vehicle_number: data.vehicleNumber || null,
        freezer_location_id: freezerLocationIdNum,
        reference_no: data.referenceNo || null,
        notes: data.notes || null,
        journal_entry_id: journal ? journal.id : null,
        status: isDraft ? 'DRAFT' : 'CONFIRMED',
        created_by: userId || 1,
        updated_by: userId || 1,
      });

      const savedExpense = await runner.manager.save(expense);

      // 3. Simpan File Bukti Pembayaran dengan penamaan Nomor BKK (atau Nomor BKK-running number jika > 1)
      fs.mkdirSync(this.uploadRootDir, { recursive: true });
      const totalFiles = validatedFiles.length;
      const savedAttachments: OperationalExpenseAttachment[] = [];

      for (let i = 0; i < totalFiles; i++) {
        const { file, meta } = validatedFiles[i];
        const sequenceNo = i + 1;
        const storedFileName =
          totalFiles === 1
            ? `${expenseNumber}.${meta.extension}`
            : `${expenseNumber}-${sequenceNo}.${meta.extension}`;
        const absolutePath = path.join(this.uploadRootDir, storedFileName);
        fs.writeFileSync(absolutePath, file.buffer);
        writtenDiskPaths.push(absolutePath);

        const attachment = runner.manager.create(OperationalExpenseAttachment, {
          expense_id: savedExpense.id,
          file_name: storedFileName,
          original_name: file.originalname || storedFileName,
          file_type: meta.fileType,
          mime_type: meta.mimeType,
          file_extension: meta.extension,
          file_size: file.size || file.buffer.length,
          storage_path: path.posix.join('uploads', 'expenses', storedFileName),
          sequence_no: sequenceNo,
          created_by: userId || 1,
        });
        savedAttachments.push(await runner.manager.save(attachment));
      }

      await runner.commitTransaction();

      return {
        success: true,
        message: isDraft
          ? `Pengeluaran ${expenseNumber} senilai Rp ${amountNum.toLocaleString('id-ID')} berhasil dicatat sebagai DRAFT (belum diposting).`
          : `Pengeluaran ${expenseNumber} senilai Rp ${amountNum.toLocaleString('id-ID')} berhasil dicatat & dibukukan ke jurnal.`,
        data: { ...savedExpense, attachments: savedAttachments },
        journalNumber: journal ? journal.entryNumber : null,
      };
    } catch (err) {
      await runner.rollbackTransaction();
      for (const filePath of writtenDiskPaths) {
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {}
      }
      throw err;
    } finally {
      await runner.release();
    }
  }

  async getExpenseAttachments(expenseId: number) {
    return this.attachmentRepo.find({
      where: { expense_id: expenseId },
      order: { sequence_no: 'ASC' },
    });
  }

  async getAttachmentFile(attachmentId: number) {
    const attachment = await this.attachmentRepo.findOne({
      where: { id: attachmentId },
    });
    if (!attachment) {
      throw new NotFoundException(`Lampiran bukti ID ${attachmentId} tidak ditemukan.`);
    }
    const absolutePath = path.resolve(process.cwd(), attachment.storage_path);
    if (!fs.existsSync(absolutePath)) {
      throw new NotFoundException(`File bukti '${attachment.file_name}' tidak ditemukan di server.`);
    }
    return { attachment, absolutePath };
  }

  async postExpense(id: number, userId?: number) {
    const expense = await this.expenseRepo.findOne({
      where: { id },
      relations: ['category', 'journal_entry'],
    });

    if (!expense) {
      throw new NotFoundException(`Pengeluaran ID ${id} tidak ditemukan.`);
    }

    if (expense.status === 'CONFIRMED' && expense.journal_entry_id) {
      return {
        success: true,
        message: `Pengeluaran ${expense.expense_number} telah diposting sebelumnya.`,
        data: expense,
      };
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      const journal = await this.journalEngine.createExpenseJournal({
        expenseNumber: expense.expense_number,
        expenseDate: expense.expense_date,
        expenseCategoryName: expense.category.name,
        expenseAccountCode: expense.category.account_code,
        amount: Number(expense.amount),
        paymentMethod: expense.payment_method,
        cashBankAccountCode: expense.cash_bank_account_code,
        payee: expense.payee,
        referenceNo: expense.reference_no,
        notes: expense.notes,
        userId: userId || 1,
        queryRunner: runner,
      });

      expense.journal_entry_id = journal.id;
      expense.status = 'CONFIRMED';
      expense.updated_by = userId || 1;

      const saved = await runner.manager.save(expense);
      await runner.commitTransaction();

      return {
        success: true,
        message: `Pengeluaran ${expense.expense_number} berhasil diposting ke Buku Besar (${journal.entryNumber}).`,
        data: saved,
        journalNumber: journal.entryNumber,
      };
    } catch (err) {
      await runner.rollbackTransaction();
      throw err;
    } finally {
      await runner.release();
    }
  }

  async getExpenseSummary() {
    const all = await this.expenseRepo
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.category', 'cat')
      .where('e.is_deleted = FALSE AND e.status = :status', { status: 'CONFIRMED' })
      .getMany();

    const totalExpense = all.reduce((sum, e) => sum + Number(e.amount), 0);
    const coldStorageEnergy = all
      .filter((e) => e.category?.category_group === 'COLD_CHAIN_ENERGY')
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const logisticsFleet = all
      .filter((e) => e.category?.category_group === 'LOGISTICS_FLEET')
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const maintenance = all
      .filter((e) => e.category?.category_group === 'MAINTENANCE')
      .reduce((sum, e) => sum + Number(e.amount), 0);
    const general = all
      .filter((e) => e.category?.category_group === 'GENERAL' || e.category?.category_group === 'SUPPLIES')
      .reduce((sum, e) => sum + Number(e.amount), 0);

    return {
      totalExpense,
      coldStorageEnergy,
      logisticsFleet,
      maintenance,
      general,
      totalCount: all.length,
    };
  }
}

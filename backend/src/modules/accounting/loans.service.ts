import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Loan } from './entities/loan.entity';
import { LoanPayment } from './entities/loan-payment.entity';
import { JournalEntry } from './entities/journal-entry.entity';
import { JournalEngineService } from './journal-engine.service';

export interface CreateLoanDto {
  loanCode: string;
  facilityName: string;
  creditorName: string;
  loanType: string;
  principalAmount: number;
  interestRatePct?: number;
  tenorMonths: number;
  disbursementDate: string;
  liabilityAccount?: string;
  disbursementAccount?: string;
  notes?: string;
}

export interface PayInstallmentDto {
  paymentDate: string;
  principalAmount: number;
  interestAmount?: number;
  bankAccount?: string;
  referenceNo?: string;
  paidBy?: string;
  notes?: string;
}

@Injectable()
export class LoansService {
  constructor(
    @InjectRepository(Loan)
    private readonly loanRepo: Repository<Loan>,
    @InjectRepository(LoanPayment)
    private readonly paymentRepo: Repository<LoanPayment>,
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
    private readonly journalEngine: JournalEngineService,
    private readonly dataSource: DataSource,
  ) {}

  async getAllLoans(): Promise<Loan[]> {
    return this.loanRepo.find({
      relations: ['payments'],
      order: { id: 'DESC' },
    });
  }

  async getLoanById(id: number): Promise<Loan> {
    const loan = await this.loanRepo.findOne({
      where: { id },
      relations: ['payments'],
    });
    if (!loan) {
      throw new NotFoundException(`Fasilitas pinjaman ID ${id} tidak ditemukan.`);
    }
    return loan;
  }

  async createLoan(dto: CreateLoanDto, userId?: number): Promise<Loan> {
    const principal = Number(dto.principalAmount);
    const months = Number(dto.tenorMonths);
    const rate = Number(dto.interestRatePct || 0);

    if (principal <= 0 || months <= 0) {
      throw new BadRequestException('Pokok pinjaman dan tenor bulan harus lebih dari 0.');
    }

    const cleanCode = (dto.loanCode || `LOAN-${Date.now()}`).trim().toUpperCase();

    // Check duplicate code
    const existing = await this.loanRepo.findOne({ where: { loanCode: cleanCode } });
    if (existing) {
      throw new BadRequestException(`Kode pinjaman '${cleanCode}' sudah digunakan.`);
    }

    const mPrincipal = Math.round(principal / months);
    const mInterest = rate > 0 ? Math.round((principal * (rate / 100)) / 12) : 0;
    const mTotal = mPrincipal + mInterest;

    const disDate = new Date(dto.disbursementDate || new Date().toISOString().split('T')[0]);
    const matDate = new Date(disDate);
    matDate.setMonth(matDate.getMonth() + months);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Buat Jurnal Pencairan Modal Pinjaman (Debit Kas, Kredit Utang)
      const journal = await this.journalEngine.createLoanDisbursementJournal({
        loanCode: cleanCode,
        facilityName: dto.facilityName.trim(),
        creditorName: dto.creditorName.trim(),
        principalAmount: principal,
        disbursementDate: dto.disbursementDate,
        disbursementAccountCode: dto.disbursementAccount || '1-10100',
        liabilityAccountCode: dto.liabilityAccount || '2-10100',
        userId: userId || 1,
        queryRunner,
      });

      // 2. Simpan Fasilitas Pinjaman
      const loan = queryRunner.manager.create(Loan, {
        loanCode: cleanCode,
        facilityName: dto.facilityName.trim(),
        creditorName: dto.creditorName.trim(),
        loanType: dto.loanType,
        principalAmount: principal,
        interestRatePct: rate,
        tenorMonths: months,
        disbursementDate: dto.disbursementDate,
        maturityDate: matDate.toISOString().split('T')[0],
        monthlyPrincipal: mPrincipal,
        monthlyInterest: mInterest,
        monthlyTotal: mTotal,
        remainingPrincipal: principal,
        liabilityAccountCode: dto.liabilityAccount || '2-10100',
        disbursementAccountCode: dto.disbursementAccount || '1-10100',
        status: 'AKTIF',
        notes: dto.notes,
        journalId: journal.id,
      });

      const savedLoan = await queryRunner.manager.save(loan);
      await queryRunner.commitTransaction();

      return this.getLoanById(savedLoan.id);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async payInstallment(loanId: number, dto: PayInstallmentDto, userId?: number): Promise<Loan> {
    const loan = await this.getLoanById(loanId);

    const pAmt = Number(dto.principalAmount || 0);
    const iAmt = Number(dto.interestAmount || 0);
    const totalPaid = pAmt + iAmt;

    if (pAmt <= 0) {
      throw new BadRequestException('Porsi pokok angsuran harus lebih dari 0.');
    }

    if (pAmt > Number(loan.remainingPrincipal)) {
      throw new BadRequestException(
        `Pembayaran pokok (Rp ${pAmt.toLocaleString('id-ID')}) melebihi sisa pokok pinjaman (Rp ${Number(loan.remainingPrincipal).toLocaleString('id-ID')}).`
      );
    }

    const nextInstallmentNo = (loan.payments?.length || 0) + 1;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Buat Jurnal Pembayaran Angsuran
      const journal = await this.journalEngine.createLoanPaymentJournal({
        loanCode: loan.loanCode,
        facilityName: loan.facilityName,
        creditorName: loan.creditorName,
        installmentNo: nextInstallmentNo,
        principalAmount: pAmt,
        interestAmount: iAmt,
        paymentDate: dto.paymentDate,
        bankAccountCode: dto.bankAccount || '1-10100',
        liabilityAccountCode: loan.liabilityAccountCode || '2-10100',
        referenceNo: dto.referenceNo,
        notes: dto.notes,
        userId: userId || 1,
        queryRunner,
      });

      // 2. Simpan Rekam Pembayaran
      const payment = queryRunner.manager.create(LoanPayment, {
        loanId: loan.id,
        paymentDate: dto.paymentDate,
        installmentNo: nextInstallmentNo,
        principalAmount: pAmt,
        interestAmount: iAmt,
        totalPaid,
        bankAccountCode: dto.bankAccount || '1-10100',
        referenceNo: dto.referenceNo,
        paidBy: dto.paidBy || 'Kasir / Staf Keuangan',
        notes: dto.notes,
        journalId: journal.id,
      });
      await queryRunner.manager.save(payment);

      // 3. Update Sisa Pokok & Status Pinjaman
      const newRemaining = Math.max(0, Number(loan.remainingPrincipal) - pAmt);
      loan.remainingPrincipal = newRemaining;
      if (newRemaining <= 0) {
        loan.status = 'LUNAS';
      }
      await queryRunner.manager.save(loan);

      await queryRunner.commitTransaction();
      return this.getLoanById(loan.id);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async deleteLoan(id: number): Promise<{ message: string }> {
    const loan = await this.getLoanById(id);

    // Kumpulkan journal IDs yang terkait dengan pinjaman dan pembayarannya
    const journalIds: number[] = [];
    if (loan.journalId) journalIds.push(loan.journalId);
    if (loan.payments && loan.payments.length > 0) {
      loan.payments.forEach((p) => {
        if (p.journalId) journalIds.push(p.journalId);
      });
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Hapus data pinjaman (cascade akan menghapus payments)
      await queryRunner.manager.delete(Loan, { id });

      // Hapus jurnal terkait jika ada
      if (journalIds.length > 0) {
        await queryRunner.manager
          .createQueryBuilder()
          .delete()
          .from('journal_lines')
          .where('journal_id IN (:...ids)', { ids: journalIds })
          .execute();

        await queryRunner.manager
          .createQueryBuilder()
          .delete()
          .from('journal_entries')
          .where('id IN (:...ids)', { ids: journalIds })
          .execute();
      }

      await queryRunner.commitTransaction();
      return { message: `Fasilitas pinjaman ${loan.loanCode} berhasil dihapus beserta seluruh jurnalnya.` };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async resetAllLoans(): Promise<{ message: string }> {
    const loans = await this.loanRepo.find({ relations: ['payments'] });
    const journalIds: number[] = [];

    loans.forEach((l) => {
      if (l.journalId) journalIds.push(l.journalId);
      l.payments?.forEach((p) => {
        if (p.journalId) journalIds.push(p.journalId);
      });
    });

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.manager.createQueryBuilder().delete().from(LoanPayment).execute();
      await queryRunner.manager.createQueryBuilder().delete().from(Loan).execute();

      if (journalIds.length > 0) {
        await queryRunner.manager
          .createQueryBuilder()
          .delete()
          .from('journal_lines')
          .where('journal_id IN (:...ids)', { ids: journalIds })
          .execute();

        await queryRunner.manager
          .createQueryBuilder()
          .delete()
          .from('journal_entries')
          .where('id IN (:...ids)', { ids: journalIds })
          .execute();
      }

      await queryRunner.commitTransaction();
      return { message: 'Seluruh data pinjaman dan jurnal terkait telah berhasil dikosongkan.' };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }
}

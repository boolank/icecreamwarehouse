"use client";

import React, { useState, useEffect } from "react";
import {
  BookMarked,
  Search,
  Filter,
  Calendar,
  Scale,
  Printer,
  ChevronDown,
  DollarSign,
  TrendingUp,
  RefreshCw,
  Building2,
} from "lucide-react";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { COMPANY_INFO } from "@/lib/company";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import Pagination from "@/components/ui/pagination";
import { generateGeneralLedgerPdf } from "@/lib/pdf-generator";

interface LedgerRow {
  id: number | string;
  entryDate: string;
  entryNumber: string;
  referenceType: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface CoaOption {
  code: string;
  name: string;
  type: string;
  normal: string;
}

export default function GeneralLedgerPage() {
  const [accounts, setAccounts] = useState<CoaOption[]>([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [ledgerEntries, setLedgerEntries] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [accountInfo, setAccountInfo] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalItems, setTotalItems] = useState(0);
  const [summaryTotals, setSummaryTotals] = useState({
    openingBalance: 0,
    totalDebit: 0,
    totalCredit: 0,
    endingBalance: 0,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  // 1. Fetch COA List
  useEffect(() => {
    const fetchCoa = async () => {
      setLoadingAccounts(true);
      try {
        const list = await api.accounting.getCoaOrThrow("flat");
        if (list.length > 0) {
          const mapped: CoaOption[] = list
            .filter((c: any) => !c.is_header)
            .map((c: any) => ({
              code: c.account_code,
              name: c.account_name,
              type: c.account_type,
              normal: c.normal_balance,
            }));
          setAccounts(mapped);
          setSelectedAccount(mapped[0]?.code || "");
        } else {
          setAccounts([]);
        }
      } catch (e) {
        console.error("Failed fetching COA for GL:", e);
        setLoadError("Gagal memuat daftar akun dari database.");
      } finally {
        setLoadingAccounts(false);
      }
    };
    void fetchCoa();
  }, []);

  // 2. Fetch General Ledger (Server-Side Pagination & Filter)
  const fetchLedger = async () => {
    if (!selectedAccount) return;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await api.accounting.getGeneralLedgerPage({
        accountCode: selectedAccount,
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setLedgerEntries(response.items || []);
      setTotalItems(response.meta.total);
      const raw = response as any;
      setAccountInfo(raw.account || null);
      setSummaryTotals({
        openingBalance: Number(raw.openingBalance || 0),
        totalDebit: Number(raw.totalDebit || 0),
        totalCredit: Number(raw.totalCredit || 0),
        endingBalance: Number(raw.endingBalance || 0),
      });
    } catch (e) {
      console.error("Failed fetching ledger:", e);
      setLedgerEntries([]);
      setTotalItems(0);
      setLoadError("Gagal memuat buku besar dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedAccount) {
      void fetchLedger();
    }
  }, [selectedAccount, currentPage, pageSize, debouncedSearch, startDate, endDate]);

  const currentAcc =
    accounts.find((a) => a.code === selectedAccount) ||
    accountInfo || { code: selectedAccount, name: "Akun Buku Besar", type: "ASSET", normal: "DEBIT" };

  const totalDebit = summaryTotals.totalDebit;
  const totalCredit = summaryTotals.totalCredit;
  const endingBalance = summaryTotals.endingBalance;

  return (
    <div className="space-y-6">
      {loadError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">{loadError}</div>}
      {/* Kop Cetak Formal (Print Only) */}
      <div className="hidden print:flex items-end justify-between border-b-2 border-slate-900 pb-4 mb-4">
        <CompanyIdentity compact />
        <p className="text-xs text-slate-600">Laporan Buku Besar Akun: {currentAcc.code} - {currentAcc.name}</p>
      </div>

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Buku Besar (General Ledger)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
              {COMPANY_INFO.name}
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Riwayat kronologis mutasi debit dan kredit riil per akun buku besar beserta perhitungan saldo berjalan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchLedger}
            disabled={!selectedAccount || loading}
            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-500" : ""}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={async () => {
              const full = await api.accounting.getGeneralLedgerOrThrow(selectedAccount, {
                startDate: startDate || undefined,
                endDate: endDate || undefined,
                search: debouncedSearch || undefined,
              });
              const entries = full?.entries || ledgerEntries;
              await generateGeneralLedgerPdf({
                accountCode: currentAcc.code || "GL",
                accountName: currentAcc.name || "Buku Besar",
                periodLabel:
                  startDate || endDate
                    ? `${startDate || "Awal"} s.d. ${endDate || "Sekarang"}`
                    : `Tahun ${new Date().getFullYear()}`,
                startingBalance: Number(full?.openingBalance ?? summaryTotals.openingBalance ?? 0),
                endingBalance: Number(full?.endingBalance ?? endingBalance ?? 0),
                transactions: entries.map((it: any) => ({
                  date: it.entryDate || "",
                  ref: it.entryNumber || it.referenceType || "",
                  description: it.description || "",
                  debit: Number(it.debit || 0),
                  credit: Number(it.credit || 0),
                  balance: Number(it.runningBalance || 0),
                })),
              });
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold transition shadow-sm cursor-pointer"
            title="Download Buku Besar Resmi PDF"
          >
            <Printer className="w-4 h-4" />
            Cetak Buku Besar (PDF)
          </button>
        </div>
      </div>

      {/* Account Selector Card */}
      <div className="p-5 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 max-w-md">
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
            Pilih Akun Buku Besar:
          </label>
          <SearchableSelect
            options={accounts.map((a) => ({
              value: a.code,
              label: `${a.code} - ${a.name}`,
              sublabel: a.normal ? `Saldo Normal: ${a.normal}` : undefined,
              badge: a.type,
              data: a,
            }))}
            value={selectedAccount}
            onChange={(val) => {
              setSelectedAccount(String(val || ""));
              setCurrentPage(1);
            }}
            placeholder={loadingAccounts ? "Memuat akun COA..." : "-- Pilih Akun Buku Besar --"}
            searchPlaceholder="Cari nomor atau nama akun COA..."
            className="w-full text-xs font-mono font-bold"
          />
        </div>

        <div className="flex items-center gap-6 text-xs">
          <div>
            <span className="text-gray-500">Tipe Akun:</span>
            <p className="font-bold text-gray-900 dark:text-white mt-0.5">
              {currentAcc.type}
            </p>
          </div>
          <div>
            <span className="text-gray-500">Saldo Normal:</span>
            <p className="font-bold text-blue-600 dark:text-blue-400 mt-0.5">
              {currentAcc.normal}
            </p>
          </div>
          <div>
            <span className="text-gray-500">Saldo Akhir Berjalan:</span>
            <p className="font-bold text-emerald-600 dark:text-emerald-400 text-sm font-mono mt-0.5">
              Rp {endingBalance.toLocaleString("id-ID")}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Bar Server-Side (Pencarian & Rentang Tanggal) */}
      <div className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm grid grid-cols-1 md:grid-cols-12 gap-3 items-end print:hidden">
        <div className="md:col-span-6">
          <label className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">
            Cari No. Jurnal / Referensi / Keterangan
          </label>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Cari JV-202612, SO-..., PO-..., atau keterangan..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
        </div>
        <div className="md:col-span-3">
          <label className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">
            Dari Tanggal
          </label>
          <input
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(e) => {
              setStartDate(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-xs text-gray-900 dark:text-white"
          />
        </div>
        <div className="md:col-span-3">
          <label className="block text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">
            Sampai Tanggal
          </label>
          <input
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => {
              setEndDate(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-xs text-gray-900 dark:text-white"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
              <tr>
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">No. Bukti Jurnal</th>
                <th className="py-3 px-4">Ref. Transaksi</th>
                <th className="py-3 px-4">Keterangan Transaksi</th>
                <th className="py-3 px-4 text-right">Debit (Rp)</th>
                <th className="py-3 px-4 text-right">Kredit (Rp)</th>
                <th className="py-3 px-4 text-right">Saldo Berjalan (Rp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-blue-500 mb-2" />
                    Memuat data mutasi buku besar real...
                  </td>
                </tr>
              ) : ledgerEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-400">
                    Belum ada mutasi transaksi untuk akun {currentAcc.code} - {currentAcc.name}.
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {row.entryDate}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-blue-600 dark:text-blue-400">
                      {row.entryNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {row.referenceType || "-"}
                    </td>
                    <td className="py-3 px-4 text-gray-900 dark:text-white font-medium">
                      {row.description}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-900 dark:text-white">
                      {Number(row.debit) > 0 ? Number(row.debit).toLocaleString("id-ID") : "-"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-900 dark:text-white">
                      {Number(row.credit) > 0 ? Number(row.credit).toLocaleString("id-ID") : "-"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                      Rp {Number(row.runningBalance).toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {/* Totals */}
            <tfoot className="bg-slate-100 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 font-bold border-t-2 border-slate-300 dark:border-slate-700">
              <tr>
                <td colSpan={4} className="py-3 px-4 text-right uppercase text-xs text-slate-700 dark:text-slate-200">
                  Total Mutasi & Saldo Akhir:
                </td>
                <td className="py-3 px-4 text-right font-mono text-slate-900 dark:text-white">
                  Rp {totalDebit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-slate-900 dark:text-white">
                  Rp {totalCredit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  Rp {endingBalance.toLocaleString("id-ID")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <Pagination
          currentPage={currentPage}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>
  );
}


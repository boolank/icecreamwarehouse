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
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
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

const DEFAULT_ACCOUNTS: CoaOption[] = [
  { code: "1-10100", name: "Kas Operasional", type: "ASSET", normal: "DEBIT" },
  { code: "1-10200", name: "Bank BCA", type: "ASSET", normal: "DEBIT" },
  { code: "1-10300", name: "Piutang Usaha / Dagang", type: "ASSET", normal: "DEBIT" },
  { code: "1-10400", name: "Persediaan Es Krim", type: "ASSET", normal: "DEBIT" },
  { code: "2-10100", name: "Pinjaman Perorangan (Kas Awal)", type: "LIABILITY", normal: "CREDIT" },
  { code: "2-10200", name: "Utang Usaha / Dagang", type: "LIABILITY", normal: "CREDIT" },
  { code: "3-10100", name: "Modal Pemilik", type: "EQUITY", normal: "CREDIT" },
  { code: "4-10100", name: "Pendapatan Penjualan Es Krim", type: "REVENUE", normal: "CREDIT" },
  { code: "5-10100", name: "Beban Pokok Penjualan (HPP)", type: "COGS", normal: "DEBIT" },
  { code: "6-10100", name: "Beban Listrik Cold Storage", type: "EXPENSE", normal: "DEBIT" },
  { code: "6-10300", name: "Beban Transportasi & Bahan Bakar", type: "EXPENSE", normal: "DEBIT" },
  { code: "6-10400", name: "Beban Pemeliharaan & Servis Freezer", type: "EXPENSE", normal: "DEBIT" },
];

export default function GeneralLedgerPage() {
  const [accounts, setAccounts] = useState<CoaOption[]>(DEFAULT_ACCOUNTS);
  const [selectedAccount, setSelectedAccount] = useState("1-10100");
  const [ledgerEntries, setLedgerEntries] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [accountInfo, setAccountInfo] = useState<any>(null);

  // 1. Fetch COA List
  useEffect(() => {
    const fetchCoa = async () => {
      try {
        const res = await api.accounting.getCoa("flat");
        const list = Array.isArray(res) ? res : (res?.data || []);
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
          if (!mapped.some((a) => a.code === selectedAccount) && mapped[0]) {
            setSelectedAccount(mapped[0].code);
          }
        }
      } catch (e) {
        console.warn("Using default COA for GL:", e);
      }
    };
    fetchCoa();
  }, []);

  // 2. Fetch General Ledger for selected account
  const fetchLedger = async () => {
    setLoading(true);
    try {
      const res = await api.accounting.getGeneralLedger(selectedAccount);
      const data = res?.data || res;
      if (data && data.entries) {
        setLedgerEntries(data.entries);
        setAccountInfo(data.account);
      } else {
        setLedgerEntries([]);
      }
    } catch (e) {
      console.warn("Failed fetching ledger:", e);
      setLedgerEntries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedAccount) {
      fetchLedger();
    }
  }, [selectedAccount]);

  const currentAcc =
    accounts.find((a) => a.code === selectedAccount) ||
    accountInfo || { code: selectedAccount, name: "Akun Buku Besar", type: "ASSET", normal: "DEBIT" };

  const totalDebit = ledgerEntries.reduce((s, r) => s + Number(r.debit || 0), 0);
  const totalCredit = ledgerEntries.reduce((s, r) => s + Number(r.credit || 0), 0);
  const endingBalance =
    ledgerEntries.length > 0 ? Number(ledgerEntries[ledgerEntries.length - 1].runningBalance || 0) : 0;

  return (
    <div className="space-y-6">
      {/* Kop Cetak Formal (Print Only) */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <h2 className="text-xl font-black uppercase text-slate-900">PT. Pesat Jaya Barokah</h2>
        <p className="text-xs text-slate-600">Distributor Resmi Es Krim & Pergudangan Rantai Dingin Terpadu</p>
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
              PT. Pesat Jaya Barokah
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
            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-500" : ""}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={() => {
              generateGeneralLedgerPdf({
                accountCode: currentAcc.code || "GL",
                accountName: currentAcc.name || "Buku Besar",
                periodLabel: `Tahun ${new Date().getFullYear()}`,
                startingBalance: 0,
                endingBalance: endingBalance || 0,
                transactions: ledgerEntries.map((it: any) => ({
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
            onChange={(val) => setSelectedAccount(String(val || ""))}
            placeholder="-- Pilih Akun Buku Besar --"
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
            <tfoot className="bg-gray-100 dark:bg-gray-750 font-bold border-t-2 border-gray-300 dark:border-gray-600">
              <tr>
                <td colSpan={4} className="py-3 px-4 text-right uppercase text-xs">
                  Total Mutasi & Saldo Akhir:
                </td>
                <td className="py-3 px-4 text-right font-mono text-gray-900 dark:text-white">
                  Rp {totalDebit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-gray-900 dark:text-white">
                  Rp {totalCredit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  Rp {endingBalance.toLocaleString("id-ID")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}


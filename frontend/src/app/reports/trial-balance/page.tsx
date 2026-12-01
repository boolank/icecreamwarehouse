"use client";

import React, { useState, useEffect } from "react";
import {
  Scale,
  Search,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Download,
  Printer,
  Filter,
  ArrowUpDown,
  BookOpen,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { generateTrialBalancePdf } from "@/lib/pdf-generator";

interface TrialBalanceRow {
  id: number;
  accountCode: string;
  accountName: string;
  accountType: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "COGS" | "EXPENSE";
  normalBalance: "DEBIT" | "CREDIT";
  debit: number;
  credit: number;
}

export default function TrialBalancePage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().split("T")[0]);
  const [liveRows, setLiveRows] = useState<TrialBalanceRow[]>([]);
  const [isBalancedLive, setIsBalancedLive] = useState(true);
  const [grandDebit, setGrandDebit] = useState(0);
  const [grandCredit, setGrandCredit] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchTrialBalance = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.accounting.getTrialBalanceOrThrow();
      const data = res?.data || res;
      if (data && Array.isArray(data.rows)) {
        setLiveRows(data.rows);
        setIsBalancedLive(data.isBalanced !== false);
        setGrandDebit(Number(data.grandTotalDebit || 0));
        setGrandCredit(Number(data.grandTotalCredit || 0));
        if (data.asOfDate) setAsOfDate(data.asOfDate);
      }
    } catch (e) {
      console.error("Failed fetching trial balance:", e);
      setLoadError("Gagal memuat neraca saldo dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTrialBalance();
  }, []);

  const filteredRows = liveRows.filter((r) => {
    const matchesSearch =
      r.accountCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.accountName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === "ALL" || r.accountType === typeFilter;
    return matchesSearch && matchesType;
  });

  const getTypeBadge = (type: string) => {
    switch (type) {
      case "ASSET":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">ASET</span>;
      case "LIABILITY":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">LIABILITAS</span>;
      case "EQUITY":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300">EKUITAS</span>;
      case "REVENUE":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">PENDAPATAN</span>;
      case "COGS":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">HPP</span>;
      case "EXPENSE":
        return <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">BEBAN OPERASIONAL</span>;
      default:
        return null;
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {loadError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">{loadError}</div>}
      {/* Kop Cetak Formal */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <h2 className="text-xl font-black uppercase text-slate-900">PT. Pesat Jaya Barokah</h2>
        <p className="text-xs text-slate-600">Pergudangan Rantai Dingin Terpadu & Distributor Es Krim</p>
        <p className="text-xs text-slate-600 font-bold mt-1">Laporan Neraca Saldo (Trial Balance) per {asOfDate}</p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Neraca Saldo (Trial Balance)
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                  PT. Pesat Jaya Barokah
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verifikasi Keseimbangan Saldo Akhir Debit & Kredit Akun Buku Besar (COA) Real-Time dari Database
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchTrialBalance}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-500" : ""}`} />
            Segarkan
          </button>
          <button
            onClick={() => {
              generateTrialBalancePdf({
                asOfDate,
                accounts: liveRows.map((r) => ({
                  code: r.accountCode,
                  name: r.accountName,
                  debit: Number(r.debit || 0),
                  credit: Number(r.credit || 0),
                })),
                totalDebit: grandDebit,
                totalCredit: grandCredit,
                isBalanced: isBalancedLive,
              });
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition cursor-pointer"
            title="Download Neraca Saldo Resmi PDF"
          >
            <Printer className="w-4 h-4" />
            Cetak Neraca Saldo (PDF)
          </button>
        </div>
      </div>

      {/* Status Bar Keseimbangan */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isBalancedLive
            ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800/60"
            : "bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-800/60"
        }`}
      >
        <div className="flex items-center gap-3">
          {isBalancedLive ? (
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/60 rounded-lg text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          ) : (
            <div className="p-2 bg-rose-100 dark:bg-rose-900/60 rounded-lg text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
          )}
          <div>
            <h3
              className={`text-sm font-bold ${
                isBalancedLive
                  ? "text-emerald-900 dark:text-emerald-200"
                  : "text-rose-900 dark:text-rose-200"
              }`}
            >
              {isBalancedLive
                ? "STATUS: BUKU BESAR SEIMBANG (BALANCED)"
                : "STATUS: BUKU BESAR TIDAK SEIMBANG (OUT OF BALANCE)"}
            </h3>
            <p
              className={`text-xs ${
                isBalancedLive
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              Total Debit (Rp {grandDebit.toLocaleString("id-ID")}) = Total Kredit (Rp{" "}
              {grandCredit.toLocaleString("id-ID")})
            </p>
          </div>
        </div>

        <div className="text-right">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Posisi per Tanggal:</span>
          <span className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200">
            {asOfDate}
          </span>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row gap-3 items-center justify-between print:hidden">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari kode akun atau nama akun..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          {[
            { id: "ALL", label: "Semua Akun" },
            { id: "ASSET", label: "Aset" },
            { id: "LIABILITY", label: "Liabilitas" },
            { id: "EQUITY", label: "Ekuitas" },
            { id: "REVENUE", label: "Pendapatan" },
            { id: "COGS", label: "HPP" },
            { id: "EXPENSE", label: "Beban Ops" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setTypeFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                typeFilter === tab.id
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Trial Balance Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Kode Akun</th>
                <th className="py-3 px-4">Nama Akun Buku Besar</th>
                <th className="py-3 px-4">Kategori Akun</th>
                <th className="py-3 px-4 text-center">Saldo Normal</th>
                <th className="py-3 px-4 text-right">Debit (Rp)</th>
                <th className="py-3 px-4 text-right">Kredit (Rp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-indigo-500 mb-2" />
                    Memuat data neraca saldo dari database...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Tidak ada akun yang sesuai kriteria pencarian.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {row.accountCode}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                      {row.accountName}
                    </td>
                    <td className="py-2.5 px-4">{getTypeBadge(row.accountType)}</td>
                    <td className="py-2.5 px-4 text-center">
                      <span className="font-mono text-[11px] text-slate-500">
                        {row.normalBalance}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900 dark:text-white">
                      {Number(row.debit) > 0 ? Number(row.debit).toLocaleString("id-ID") : "-"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-medium text-slate-900 dark:text-white">
                      {Number(row.credit) > 0 ? Number(row.credit).toLocaleString("id-ID") : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {/* Grand Total */}
            <tfoot className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-slate-300 dark:border-slate-700">
              <tr>
                <td colSpan={4} className="py-3 px-4 text-right uppercase text-xs tracking-wider text-slate-900 dark:text-white">
                  Total Neraca Saldo (Debit &amp; Kredit):
                </td>
                <td className="py-3 px-4 text-right font-mono text-sm text-slate-900 dark:text-white">
                  Rp {grandDebit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-sm text-slate-900 dark:text-white">
                  Rp {grandCredit.toLocaleString("id-ID")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}


"use client";

import React, { useState, useEffect } from "react";
import {
  PieChart,
  Calendar,
  Download,
  Printer,
  TrendingUp,
  TrendingDown,
  DollarSign,
  AlertTriangle,
  Zap,
  Snowflake,
  ShieldCheck,
  RefreshCw,
  Building2,
} from "lucide-react";
import { api } from "@/lib/api";
import { generateIncomeStatementPdf } from "@/lib/pdf-generator";

export default function IncomeStatementPage() {
  const [period, setPeriod] = useState("Tahun Berjalan 2026");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Live Data State
  const [revenueData, setRevenueData] = useState<{ items: any[]; total: number }>({ items: [], total: 0 });
  const [cogsData, setCogsData] = useState<{ items: any[]; total: number }>({ items: [], total: 0 });
  const [expensesData, setExpensesData] = useState<{ items: any[]; total: number }>({ items: [], total: 0 });
  const [grossProfit, setGrossProfit] = useState(0);
  const [grossMarginPct, setGrossMarginPct] = useState(0);
  const [netOperatingIncome, setNetOperatingIncome] = useState(0);
  const [netMarginPct, setNetMarginPct] = useState(0);

  const fetchIncomeStatement = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.accounting.getIncomeStatementOrThrow();
      const data = res?.data || res;
      if (data) {
        setRevenueData(data.revenue || { items: [], total: 0 });
        setCogsData(data.cogs || { items: [], total: 0 });
        setExpensesData(data.expenses || { items: [], total: 0 });
        setGrossProfit(Number(data.grossProfit || 0));
        setGrossMarginPct(Number(data.grossMarginPct || 0));
        setNetOperatingIncome(Number(data.netOperatingIncome || 0));
        setNetMarginPct(Number(data.netMarginPct || 0));
        if (data.period) setPeriod(data.period);
      }
    } catch (e) {
      console.error("Failed fetching income statement:", e);
      setLoadError("Gagal memuat laporan laba rugi dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchIncomeStatement();
  }, []);

  // Filter Beban Rantai Dingin vs Beban Operasional Umum
  const coldChainExpenses = expensesData.items.filter(
    (i) => i.accountCode === "6-10100" || i.accountCode === "6-10400" || i.accountCode === "6-10600"
  );
  const otherExpenses = expensesData.items.filter(
    (i) => !(i.accountCode === "6-10100" || i.accountCode === "6-10400" || i.accountCode === "6-10600")
  );

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {loadError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">{loadError}</div>}
      {/* Kop Cetak Formal */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <h2 className="text-xl font-black uppercase text-slate-900">PT. Pesat Jaya Barokah</h2>
        <p className="text-xs text-slate-600">Pergudangan Rantai Dingin Terpadu & Distributor Es Krim</p>
        <p className="text-xs text-slate-600 font-bold mt-1">Laporan Laba Rugi (Income Statement) Periode: {period}</p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg text-emerald-600 dark:text-emerald-400">
              <PieChart className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Laporan Laba Rugi (Income Statement)
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  PT. Pesat Jaya Barokah
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kinerja Penjualan, Margin HPP FEFO, Efisiensi Energi Listrik & Beban Operasional Real-Time
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchIncomeStatement}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-emerald-500" : ""}`} />
            Segarkan
          </button>
          <button
            onClick={() => {
              generateIncomeStatementPdf({
                periodLabel: period,
                revenues: revenueData.items.map((it: any) => ({
                  code: it.account_code || it.code || "",
                  name: it.account_name || it.name || "",
                  balance: Number(it.balance || 0),
                })),
                cogs: cogsData.items.map((it: any) => ({
                  code: it.account_code || it.code || "",
                  name: it.account_name || it.name || "",
                  balance: Number(it.balance || 0),
                })),
                expenses: expensesData.items.map((it: any) => ({
                  code: it.account_code || it.code || "",
                  name: it.account_name || it.name || "",
                  balance: Number(it.balance || 0),
                })),
                totalRevenue: revenueData.total || 0,
                totalCogs: cogsData.total || 0,
                grossProfit: grossProfit || 0,
                totalExpenses: expensesData.total || 0,
                netIncome: netOperatingIncome || 0,
              });
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition cursor-pointer"
            title="Download Laporan Laba Rugi Resmi PDF"
          >
            <Printer className="w-4 h-4" />
            Cetak Laba Rugi (PDF)
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">Total Pendapatan Bersih</span>
          <p className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">
            Rp {revenueData.total.toLocaleString("id-ID")}
          </p>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 inline-block">
            Penjualan Es Krim Berjalan
          </span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">Laba Kotor (Gross Profit)</span>
          <p className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400 mt-1">
            Rp {grossProfit.toLocaleString("id-ID")}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Margin: {grossMarginPct.toFixed(1)}%
          </span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">Beban Operasional (Opex)</span>
          <p className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-1">
            Rp {expensesData.total.toLocaleString("id-ID")}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Listrik, BBM, Servis & Umum
          </span>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">Laba Bersih Operasional</span>
          <p
            className={`text-xl font-bold font-mono mt-1 ${
              netOperatingIncome >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            Rp {netOperatingIncome.toLocaleString("id-ID")}
          </p>
          <span
            className={`text-[11px] font-medium mt-1 inline-block ${
              netOperatingIncome >= 0 ? "text-emerald-600" : "text-rose-500"
            }`}
          >
            Net Margin: {netMarginPct.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Main Income Statement Ledger Sheet */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6 space-y-6">
        {/* 1. Pendapatan Penjualan */}
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex justify-between">
            <span>1. PENDAPATAN USAHA (REVENUE)</span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400">
              Rp {revenueData.total.toLocaleString("id-ID")}
            </span>
          </h3>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
            {revenueData.items.length === 0 ? (
              <div className="py-2 text-slate-400 italic">Belum ada pendapatan penjualan tercatat pada periode ini.</div>
            ) : (
              revenueData.items.map((item, idx) => (
                <div key={idx} className="py-2 flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span className="font-medium">
                    <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                    {item.accountName}
                  </span>
                  <span className="font-mono font-medium">
                    Rp {Number(item.credit - item.debit || item.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2. Beban Pokok Penjualan (HPP FEFO) */}
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex justify-between">
            <span>2. BEBAN POKOK PENJUALAN (HPP FEFO)</span>
            <span className="font-mono text-rose-600 dark:text-rose-400">
              (Rp {cogsData.total.toLocaleString("id-ID")})
            </span>
          </h3>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
            {cogsData.items.length === 0 ? (
              <div className="py-2 text-slate-400 italic">Belum ada pengeluaran stok HPP pada periode ini.</div>
            ) : (
              cogsData.items.map((item, idx) => (
                <div key={idx} className="py-2 flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span className="font-medium">
                    <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                    {item.accountName}
                  </span>
                  <span className="font-mono font-medium">
                    Rp {Number(item.debit - item.credit || item.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Subtotal Laba Kotor */}
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl flex justify-between items-center text-sm font-bold text-slate-900 dark:text-white">
          <span>LABA KOTOR (GROSS PROFIT)</span>
          <span className="font-mono text-base text-blue-600 dark:text-blue-400">
            Rp {grossProfit.toLocaleString("id-ID")}
          </span>
        </div>

        {/* 3. Beban Operasional Cold Chain & Umum */}
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 flex justify-between">
            <span>3. BEBAN OPERASIONAL (OPERATING EXPENSES)</span>
            <span className="font-mono text-rose-600 dark:text-rose-400">
              (Rp {expensesData.total.toLocaleString("id-ID")})
            </span>
          </h3>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
            {expensesData.items.length === 0 ? (
              <div className="py-2 text-slate-400 italic">Belum ada beban operasional tercatat pada periode ini.</div>
            ) : (
              expensesData.items.map((item, idx) => (
                <div key={idx} className="py-2 flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span className="font-medium">
                    <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                    {item.accountName}
                  </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-white">
                    Rp {Number(item.debit - item.credit || item.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Grand Total Laba Bersih Operasional */}
        <div
          className={`p-4 rounded-xl flex justify-between items-center text-base font-bold border ${
            netOperatingIncome >= 0
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            <span>LABA BERSIH OPERASIONAL (NET OPERATING PROFIT / LOSS)</span>
          </div>
          <span className="font-mono text-lg font-black">
            Rp {netOperatingIncome.toLocaleString("id-ID")}
          </span>
        </div>
      </div>
    </div>
  );
}


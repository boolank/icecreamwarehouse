"use client";

import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  generateExecutiveSummaryPdf,
  type ExecutiveSummaryPdfData,
} from "@/lib/pdf-generator";
import { showAlert } from "@/lib/dialogs";
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
} from "recharts";
import {
  FileText,
  Printer,
  Calendar,
  TrendingUp,
  TrendingDown,
  Wallet,
  Boxes,
  ShoppingCart,
  Inbox,
  CreditCard,
  Receipt,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

type ExecutiveSummaryData = ExecutiveSummaryPdfData & {
  period: {
    month: string;
    label: string;
    startDate: string;
    endDate: string;
    generatedAt: string;
  };
  sales: ExecutiveSummaryPdfData["sales"] & {
    dailySales: Array<{ date: string; orders: number; totalAmount: number }>;
  };
};

const formatRp = (val: number) =>
  `Rp ${Math.round(Number(val || 0)).toLocaleString("id-ID")}`;

const formatShortRp = (val: number) => {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}M`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}Jt`;
  if (abs >= 1_000) return `${(val / 1_000).toFixed(0)}Rb`;
  return String(val);
};

const SEGMENT_COLORS = ["#0891b2", "#2563eb", "#10b981", "#f59e0b", "#8b5cf6"];

export default function ExecutiveSummaryPage() {
  const defaultMonth = (() => {
    const now = new Date();
    // Default ke bulan berjalan; user bisa pilih bulan manapun (mis. 2026-11)
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  })();

  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [data, setData] = useState<ExecutiveSummaryData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [printing, setPrinting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async (month: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.accounting.getExecutiveSummary(month);
      setData(res);
    } catch (err: any) {
      console.error("Gagal memuat ringkasan eksekutif:", err);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          "Gagal memuat laporan ringkasan eksekutif."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary(selectedMonth);
  }, [selectedMonth]);

  const setPreviousMonth = () => {
    const [y, m] = selectedMonth.split("-").map(Number);
    const prev = new Date(y, m - 2, 1);
    setSelectedMonth(
      `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`
    );
  };

  const handlePrintPdf = async () => {
    if (!data) return;
    setPrinting(true);
    try {
      await generateExecutiveSummaryPdf(data);
    } catch (err: any) {
      console.error("Gagal mencetak PDF:", err);
      await showAlert("Gagal membuat PDF laporan eksekutif. Silakan coba lagi.");
    } finally {
      setPrinting(false);
    }
  };

  const inc = data?.financial.incomeStatement;
  const bs = data?.financial.balanceSheet;
  const rp = data?.receivablesAndPayables;

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Filter Periode */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Ringkasan Eksekutif (Laporan Pemilik & Pemodal)
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Konsolidasi Laporan Keuangan, Penjualan, PO & Penerimaan, Stok Barang, serta Hutang & Piutang per periode bulan.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Periode:
            </span>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={setPreviousMonth}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Bulan Sebelumnya
          </button>

          <button
            type="button"
            onClick={() => loadSummary(selectedMonth)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Muat Ulang
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={!data || loading || printing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            {printing ? "Menyiapkan PDF..." : "Cetak PDF Pemilik & Pemodal"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
            />
          ))}
        </div>
      ) : (
        data &&
        inc &&
        bs &&
        rp && (
          <>
            {/* Banner Periode */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-cyan-400">
                  Periode Aktif: {data.period.label}
                </span>
                <span className="text-slate-400">
                  ({data.period.startDate} s.d. {data.period.endDate})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {bs.isBalanced ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Neraca Seimbang
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Neraca Perlu Rekonsiliasi
                  </span>
                )}
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Pendapatan Penjualan</span>
                  <TrendingUp className="w-4 h-4 text-cyan-500" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 font-mono">
                  {formatRp(inc.totalRevenue)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {data.sales.totalOrders} Sales Order aktif bulan ini
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Laba Kotor (Gross Profit)</span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono">
                  {formatRp(inc.grossProfit)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Gross Margin: <span className="font-semibold">{inc.grossMarginPct}%</span> · HPP {formatRp(inc.totalCogs)}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Laba Bersih Operasional</span>
                  {inc.netOperatingIncome >= 0 ? (
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-rose-500" />
                  )}
                </div>
                <p
                  className={`text-xl font-bold mt-1.5 font-mono ${
                    inc.netOperatingIncome >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatRp(inc.netOperatingIncome)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Net Margin: <span className="font-semibold">{inc.netMarginPct}%</span> · Beban {formatRp(inc.totalExpense)}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Kas & Bank (s.d. Akhir Bulan)</span>
                  <Wallet className="w-4 h-4 text-blue-500" />
                </div>
                <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1.5 font-mono">
                  {formatRp(bs.totalCashAndBank)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Total Aset: {formatRp(bs.totalAssets)}
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Valuasi Stok (s.d. Akhir Bulan)</span>
                  <Boxes className="w-4 h-4 text-violet-500" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 font-mono">
                  {formatRp(data.inventory.totalValuation)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {data.inventory.totalDus.toLocaleString("id-ID")} Dus ({data.inventory.totalPcs.toLocaleString("id-ID")} Pcs) · {data.inventory.totalSku} SKU
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Total PO Bulan Ini</span>
                  <Inbox className="w-4 h-4 text-indigo-500" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 font-mono">
                  {formatRp(data.purchasing.totalPoAmount)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {data.purchasing.totalPoCount} PO · Diterima {data.purchasing.totalReceivedQty}/{data.purchasing.totalOrderedQty} Dus
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Piutang Usaha Terbuka</span>
                  <CreditCard className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 font-mono">
                  {formatRp(rp.openReceivableTotal)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {rp.openReceivableCount} faktur terbuka ({rp.overdueReceivableCount} jatuh tempo)
                </p>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Hutang Supplier & Pinjaman</span>
                  <Receipt className="w-4 h-4 text-rose-500" />
                </div>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1.5 font-mono">
                  {formatRp(rp.openPayableTotal + rp.totalActiveLoans)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  AP: {formatRp(rp.openPayableTotal)} · Pinjaman: {formatRp(rp.totalActiveLoans)}
                </p>
              </div>
            </div>

            {/* Grafik Eksekutif */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Chart 1: Tren Keuangan 6 Bulan */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Tren Kinerja Keuangan (6 Bulan Terakhir)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Perbandingan Pendapatan, HPP, Beban Operasional, dan Laba Bersih
                </p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.financial.trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={formatShortRp} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: any) => formatRp(Number(value || 0))}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="revenue" name="Pendapatan" fill="#0891b2" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="cogs" name="HPP" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expense" name="Beban" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="netProfit" name="Laba Bersih" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2: Penjualan Harian di Bulan Terpilih */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Grafik Penjualan Harian ({data.period.label})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Pergerakan omzet harian Sales Order pada periode terpilih
                </p>
                <div className="h-72">
                  {data.sales.dailySales.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.sales.dailySales}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(d) => String(d).slice(8, 10)}
                          tick={{ fontSize: 11 }}
                        />
                        <YAxis tickFormatter={formatShortRp} tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value: any) => formatRp(Number(value || 0))}
                          labelFormatter={(label) => `Tanggal: ${label}`}
                        />
                        <Area
                          type="monotone"
                          dataKey="totalAmount"
                          name="Omzet Penjualan"
                          stroke="#0891b2"
                          fill="#0891b2"
                          fillOpacity={0.2}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Belum ada transaksi penjualan pada periode {data.period.label}.
                    </div>
                  )}
                </div>
              </div>

              {/* Chart 3: Penjualan per Segmen Pelanggan */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Komposisi Penjualan per Segmen Pelanggan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Kontribusi omzet per kanal distribusi pada {data.period.label}
                </p>
                <div className="h-64">
                  {data.sales.bySegment.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsPieChart>
                        <Pie
                          data={data.sales.bySegment}
                          dataKey="totalAmount"
                          nameKey="segment"
                          cx="50%"
                          cy="50%"
                          outerRadius={85}
                          label={({ segment, percent }) =>
                            `${segment} (${(percent * 100).toFixed(0)}%)`
                          }
                        >
                          {data.sales.bySegment.map((_, idx) => (
                            <Cell
                              key={idx}
                              fill={SEGMENT_COLORS[idx % SEGMENT_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value: any) => formatRp(Number(value || 0))}
                        />
                      </RechartsPieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Tidak ada data segmen penjualan pada periode ini.
                    </div>
                  )}
                </div>
              </div>

              {/* Chart 4: Valuasi Stok per Zona Freezer */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Distribusi Valuasi Stok per Zona Freezer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Nilai persediaan es krim aktif di gudang rantai dingin saat ini
                </p>
                <div className="h-64">
                  {data.inventory.byZone.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.inventory.byZone}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                        <XAxis dataKey="zone" tick={{ fontSize: 11 }} />
                        <YAxis tickFormatter={formatShortRp} tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value: any) => formatRp(Number(value || 0))}
                        />
                        <Bar
                          dataKey="valuation"
                          name="Valuasi Stok"
                          fill="#7c3aed"
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Belum ada stok aktif di freezer.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tabel Ringkasan Laporan Keuangan */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                  Ringkasan Laba Rugi ({data.period.label})
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Pendapatan Penjualan</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatRp(inc.totalRevenue)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Beban Pokok Penjualan (HPP)</span>
                    <span className="font-mono text-amber-600 dark:text-amber-400">
                      ({formatRp(inc.totalCogs)})
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between font-semibold bg-slate-50 dark:bg-slate-800/40 px-2 rounded-lg">
                    <span>Laba Kotor ({inc.grossMarginPct}%)</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      {formatRp(inc.grossProfit)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Beban Operasional</span>
                    <span className="font-mono text-rose-600 dark:text-rose-400">
                      ({formatRp(inc.totalExpense)})
                    </span>
                  </div>
                  <div className="py-3 flex justify-between font-bold text-sm bg-cyan-50/70 dark:bg-cyan-950/30 px-2 rounded-lg">
                    <span>Laba Bersih Operasional ({inc.netMarginPct}%)</span>
                    <span
                      className={`font-mono ${
                        inc.netOperatingIncome >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatRp(inc.netOperatingIncome)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
                  Posisi Neraca Keuangan (s.d. {bs.asOfDate})
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Total Aset (Kas, Bank, Piutang, Persediaan)</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatRp(bs.totalAssets)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Total Kewajiban / Utang</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatRp(bs.totalLiabilities)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Laba Tahun Berjalan (Kumulatif)</span>
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatRp(bs.cumulativeRetainedEarnings)}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between font-bold bg-slate-50 dark:bg-slate-800/40 px-2 rounded-lg">
                    <span>Total Ekuitas & Laba Ditahan</span>
                    <span className="font-mono text-slate-900 dark:text-white">
                      {formatRp(bs.totalEquities)}
                    </span>
                  </div>
                  <div className="py-3 flex justify-between font-bold text-sm px-2">
                    <span>Total Kewajiban + Ekuitas</span>
                    <span className="font-mono text-cyan-600 dark:text-cyan-400">
                      {formatRp(bs.totalLiabilities + bs.totalEquities)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabel PO & Penjualan Produk Terlaris */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Inbox className="w-4 h-4 text-blue-500" />
                    PO & Penerimaan Barang ({data.period.label})
                  </h3>
                  <span className="text-xs text-slate-500">
                    {data.purchasing.totalPoCount} PO
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 pr-2">No. PO</th>
                        <th className="py-2 pr-2">Tanggal</th>
                        <th className="py-2 pr-2">Dipesan / Terima</th>
                        <th className="py-2 text-right">Nilai PO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.purchasing.items.length > 0 ? (
                        data.purchasing.items.map((po) => (
                          <tr key={po.poNumber}>
                            <td className="py-2 pr-2 font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                              {po.poNumber}
                            </td>
                            <td className="py-2 pr-2 text-slate-500">{po.orderDate}</td>
                            <td className="py-2 pr-2">
                              {po.orderedQty} / {po.receivedQty} Dus
                            </td>
                            <td className="py-2 text-right font-mono font-semibold">
                              {formatRp(po.totalAmount)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            Tidak ada PO pada periode {data.period.label}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-cyan-500" />
                    Produk Terlaris ({data.period.label})
                  </h3>
                  <span className="text-xs text-slate-500">
                    Total: {formatRp(data.sales.totalNetSales)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 pr-2">SKU</th>
                        <th className="py-2 pr-2">Nama Produk</th>
                        <th className="py-2 pr-2 text-right">Qty (Pcs)</th>
                        <th className="py-2 text-right">Penjualan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.sales.topProducts.length > 0 ? (
                        data.sales.topProducts.map((p) => (
                          <tr key={p.sku}>
                            <td className="py-2 pr-2 font-mono text-slate-500">{p.sku}</td>
                            <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                              {p.productName}
                            </td>
                            <td className="py-2 pr-2 text-right font-mono">
                              {p.qtyPcs.toLocaleString("id-ID")}
                            </td>
                            <td className="py-2 text-right font-mono font-semibold">
                              {formatRp(p.totalSales)}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            Belum ada penjualan pada periode {data.period.label}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Tabel Posisi Stok Global Akhir Periode */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-violet-500" />
                    Posisi Stok Global Akhir Periode (s.d. {data.period.endDate})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Total Global:{" "}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {data.inventory.totalDus.toLocaleString("id-ID")} Dus
                    </strong>{" "}
                    ({" "}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {data.inventory.totalPcs.toLocaleString("id-ID")} Pcs
                    </strong>{" "}
                    ) · {data.inventory.totalSku} SKU Aktif
                  </p>
                </div>
                <span className="text-xs text-slate-500">
                  SKU Kritis (&le; 30 hari):{" "}
                  <strong className="text-rose-500">{data.inventory.nearExpirySkuCount}</strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2">SKU</th>
                      <th className="py-2 pr-2">Nama Produk</th>
                      <th className="py-2 pr-2 text-right">Stok (Dus)</th>
                      <th className="py-2 pr-2 text-right">Stok (Pcs)</th>
                      <th className="py-2 pr-2 text-center">Sisa ED Min</th>
                      <th className="py-2 text-right">Valuasi Persediaan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(data.inventory.items && data.inventory.items.length > 0
                      ? data.inventory.items
                      : data.inventory.topProducts
                    ).length > 0 ? (
                      (data.inventory.items && data.inventory.items.length > 0
                        ? data.inventory.items
                        : data.inventory.topProducts
                      ).map((item) => (
                        <tr key={item.sku}>
                          <td className="py-2 pr-2 font-mono text-slate-500">{item.sku}</td>
                          <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                            {item.name}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">
                            {item.qtyDus.toLocaleString("id-ID")} Dus
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">
                            {item.qtyPcs.toLocaleString("id-ID")} Pcs
                          </td>
                          <td className="py-2 pr-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                item.minDaysToExpiry <= 30
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              }`}
                            >
                              {item.minDaysToExpiry <= 900 ? `${item.minDaysToExpiry} Hr` : "-"}
                            </span>
                          </td>
                          <td className="py-2 text-right font-mono font-semibold">
                            {formatRp(item.valuation)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          Tidak ada posisi stok aktif pada akhir periode {data.period.label}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 font-bold text-slate-900 dark:text-white">
                      <td className="py-2.5 pr-2" colSpan={2}>
                        TOTAL STOK GLOBAL ({data.inventory.totalSku} SKU)
                      </td>
                      <td className="py-2.5 pr-2 text-right font-mono">
                        {data.inventory.totalDus.toLocaleString("id-ID")} Dus
                      </td>
                      <td className="py-2.5 pr-2 text-right font-mono">
                        {data.inventory.totalPcs.toLocaleString("id-ID")} Pcs
                      </td>
                      <td className="py-2.5 pr-2 text-center">-</td>
                      <td className="py-2.5 text-right font-mono text-violet-600 dark:text-violet-400">
                        {formatRp(data.inventory.totalValuation)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}

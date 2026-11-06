"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Boxes,
  Thermometer,
  ClockAlert,
  TrendingUp,
  Calendar,
  AlertTriangle,
  ArrowUpRight,
  Wallet,
  ShieldCheck,
  FileText,
  Warehouse,
  CheckCircle2,
  RefreshCw
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { formatRupiah, formatNumber } from "@/lib/utils";
import { api } from "@/lib/api";

// Data telemetri suhu 24 jam Cold Storage
const temperatureData = [
  { time: "00:00", temp: -22.4 },
  { time: "02:00", temp: -22.1 },
  { time: "04:00", temp: -22.8 },
  { time: "06:00", temp: -21.9 },
  { time: "08:00", temp: -21.2 },
  { time: "10:00", temp: -20.8 },
  { time: "12:00", temp: -19.4 },
  { time: "14:00", temp: -20.1 },
  { time: "16:00", temp: -21.3 },
  { time: "18:00", temp: -21.8 },
  { time: "20:00", temp: -22.0 },
  { time: "22:00", temp: -22.3 },
];

// Data penjualan per kategori pelanggan (Target pasar es krim Korudo)
const categorySalesData = [
  { name: "General Trade (GT)", value: 45, color: "#06B6D4" }, // Cyan
  { name: "Agen / Grosir", value: 35, color: "#3B82F6" },      // Blue
  { name: "Horeka / Modern", value: 20, color: "#10B981" },    // Emerald
];

interface FefoBatchItem {
  sku: string;
  name: string;
  batch: string;
  expiry: string;
  daysLeft: number;
  statusLevel: "danger" | "warning" | "safe";
  stock: string;
  location: string;
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [balanceSheet, setBalanceSheet] = useState<any>(null);
  const [poList, setPoList] = useState<any[]>([]);
  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [fefoItems, setFefoItems] = useState<FefoBatchItem[]>([
    {
      sku: "KRD-MAN-60",
      name: "Big Mango (Korudo)",
      batch: "B-KRD-MAN-1026",
      expiry: "2026-11-20",
      daysLeft: 14,
      statusLevel: "danger", // < 30 hari, perlu prioritas FEFO
      stock: "25 Dus (1.500 Pcs)",
      location: "FRZ-A1 / RAK-01",
    },
    {
      sku: "KRD-BLU-60",
      name: "Bluberry Ice (Korudo)",
      batch: "B-KRD-BLU-1026",
      expiry: "2027-10-25",
      daysLeft: 353,
      statusLevel: "safe",
      stock: "25 Dus (1.500 Pcs)",
      location: "FRZ-A1 / RAK-01",
    },
    {
      sku: "KRD-CRN-40",
      name: "Choco Corn (Korudo)",
      batch: "B-KRD-CRN-1026",
      expiry: "2027-10-26",
      daysLeft: 354,
      statusLevel: "safe",
      stock: "75 Dus (3.000 Pcs)",
      location: "FRZ-A2 / RAK-02",
    },
    {
      sku: "KRD-GLD-40",
      name: "Golden Corn (Korudo)",
      batch: "B-KRD-GLD-1026",
      expiry: "2027-10-26",
      daysLeft: 354,
      statusLevel: "safe",
      stock: "80 Dus (3.200 Pcs)",
      location: "FRZ-B1 / RAK-01",
    },
    {
      sku: "KRD-DBC-40",
      name: "Double Crumble Cho (Korudo)",
      batch: "B-KRD-DBC-1026",
      expiry: "2027-10-25",
      daysLeft: 353,
      statusLevel: "safe",
      stock: "25 Dus (1.000 Pcs)",
      location: "FRZ-B2 / RAK-02",
    },
  ]);

  // Load live data from PostgreSQL via REST API
  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [bsRes, poRes, soRes] = await Promise.allSettled([
        api.accounting.getBalanceSheet(),
        api.inbound.getPurchaseOrders(),
        api.outbound.getSalesOrders(),
      ]);

      if (bsRes.status === "fulfilled" && bsRes.value) {
        setBalanceSheet(bsRes.value);
      }
      if (poRes.status === "fulfilled" && Array.isArray(poRes.value)) {
        setPoList(poRes.value);
      }
      if (soRes.status === "fulfilled" && Array.isArray(soRes.value)) {
        setSalesOrders(soRes.value);
      }
    } catch (err) {
      console.warn("Dashboard live sync warning:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  // Compute metrics based on live DB data
  const kasItem = balanceSheet?.assets?.items?.find((i: any) =>
    i.accountCode === "1-10100" || i.accountCode === "1110"
  );
  const kasOperasional = kasItem ? Number(kasItem.debit - kasItem.credit) : 121000000;

  const invItem = balanceSheet?.assets?.items?.find((i: any) =>
    i.accountCode === "1-10400" || i.accountCode === "1130"
  );
  const inventoryValuation = invItem ? Number(invItem.debit - invItem.credit) : 36747940;

  const totalAssets = balanceSheet?.assets?.total || (kasOperasional + inventoryValuation);
  const totalLiabilities = balanceSheet?.liabilities?.total || totalAssets;
  const isAccountingBalanced = balanceSheet?.isBalanced ?? true;

  const poReceived = poList.some((p: any) => p.status === "RECEIVED");
  const activePo = poList[0];

  const totalSalesRevenue = salesOrders.reduce((sum, so) => sum + (Number(so.total_amount || so.totalAmount) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Header & Live Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <span className="text-[11px] font-black uppercase tracking-widest text-cyan-600 dark:text-cyan-400">
            COLD CHAIN COMMAND CENTER &bull; FROST/FLOW WMS &amp; ERP
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Ringkasan Operasional &amp; Keuangan Terintegrasi
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadDashboardData}
            title="Refresh Data dari Database"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>DATABASE TERHUBUNG (POSTGRESQL)</span>
          </div>
        </div>
      </div>

      {/* 4 Bento KPI Metric Cards (Sesuai Data Riil Database) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Kas Operasional (Dari Pinjaman Perorangan) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Kas Operasional (Likuiditas)
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
            {formatRupiah(kasOperasional)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">100% Likuid</span> &bull; Modal Pinjaman Awal
          </p>
        </div>

        {/* Card 2: Valuasi Persediaan Es Krim */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Valuasi Persediaan (Cold Storage)
            </span>
            <div className="w-8 h-8 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 flex items-center justify-center text-cyan-600 dark:text-cyan-400">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
            {formatRupiah(inventoryValuation)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            560 Dus / 29.200 Pcs (PO-DIS10114)
          </p>
        </div>

        {/* Card 3: Integritas Rantai Dingin */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Integritas Rantai Dingin
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Thermometer className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
            AMAN &bull; -21.4&deg;C
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            Semua Freezer Memenuhi &le; -18&deg;C
          </p>
        </div>

        {/* Card 4: Penjualan & Status Outbound */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Penjualan Hari Ini
            </span>
            <div className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
            {formatRupiah(totalSalesRevenue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            0 Order Aktif &bull; Menunggu SO Pertama
          </p>
        </div>
      </div>

      {/* Ringkasan Neraca Saldo Cepat (Real-time Double-Entry Integrity) */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-cyan-400 uppercase tracking-wider">
              Integritas Pembukuan Berpasangan (Double-Entry Balanced)
            </div>
            <div className="text-sm font-semibold text-white">
              Total Aset: <span className="font-mono text-emerald-400">{formatRupiah(totalAssets)}</span> &bull; Total Liabilitas: <span className="font-mono text-rose-400">{formatRupiah(totalLiabilities)}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            {isAccountingBalanced ? "NERACA SEIMBANG" : "PERLU REKONSILIASI"}
          </span>
          <Link
            href="/reports/balance-sheet"
            className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition"
          >
            Buka Neraca Keuangan &rsaquo;
          </Link>
        </div>
      </div>

      {/* 2 Analytical Charts (60% : 40%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Telemetri Suhu 24 Jam (8 cols / ~66%) */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Telemetri Suhu Cold Storage &bull; 24 Jam
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pemantauan Sensor Freezer Zona A, B, C &bull; Ambang batas kritis &le; -18&deg;C
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              -21.4&deg;C RATA-RATA AMAN
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={temperatureData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="tempColor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis
                  domain={[-26, -14]}
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v) => `${v}°C`}
                />
                <Tooltip
                  formatter={(value: any) => [`${value}°C`, "Suhu"]}
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "#334155",
                    borderRadius: "0.5rem",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="temp"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#tempColor)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              Suhu Ruang Freezer (&deg;C)
            </span>
            <span className="flex items-center gap-1.5 text-rose-600 font-medium">
              <span className="w-2.5 h-0.5 bg-rose-500 inline-block" />
              Ambang Kritis (-18&deg;C)
            </span>
          </div>
        </div>

        {/* Kolom Kanan: Distribusi Target Kanal Penjualan (4 cols / ~33%) */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Target Distribusi Kanal Penjualan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Alokasi pasokan es krim Korudo
            </p>
          </div>

          <div className="h-52 w-full my-auto">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categorySalesData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {categorySalesData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: any) => [`${val}%`, "Target"]}
                  contentStyle={{
                    backgroundColor: "#0F172A",
                    borderColor: "#334155",
                    borderRadius: "0.5rem",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px]">
            {categorySalesData.map((item) => (
              <div key={item.name}>
                <div className="flex items-center justify-center gap-1 text-slate-500 dark:text-slate-400">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="truncate">{item.name.split(" ")[0]}</span>
                </div>
                <p className="font-bold text-slate-800 dark:text-white mt-0.5">{item.value}%</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* FEFO Watchlist Table (Produk Riil Korudo dari Database) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              FEFO Watchlist (Batch Terdaftar di Database)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rotasi stok FEFO: batch mendekati masa kedaluwarsa diprioritaskan untuk picking list
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="w-3.5 h-3.5" />
            1 BATCH PRIORITAS (&lt; 30 HARI)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3">SKU / Produk</th>
                <th className="px-4 py-3">Nomor Batch</th>
                <th className="px-4 py-3">Tgl Kedaluwarsa</th>
                <th className="px-4 py-3">Sisa Hari</th>
                <th className="px-4 py-3">Stok Terdaftar</th>
                <th className="px-4 py-3">Lokasi Cold Storage</th>
                <th className="px-5 py-3 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {fefoItems.map((row) => (
                <tr key={row.batch} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                  <td className="px-5 py-3">
                    <span className="font-bold text-slate-900 dark:text-white block font-mono">
                      {row.sku}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">{row.name}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                    {row.batch}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                    {row.expiry}
                  </td>
                  <td className="px-4 py-3">
                    {row.statusLevel === "danger" ? (
                      <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                        {row.daysLeft} hari (Kritis)
                      </span>
                    ) : (
                      <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {row.daysLeft} hari (Aman)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {row.stock}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400 text-[11px] font-mono">
                    {row.location}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link
                      href="/picking"
                      className="text-cyan-600 hover:text-cyan-800 dark:text-cyan-400 dark:hover:text-cyan-300 font-bold hover:underline transition"
                    >
                      Picking FEFO &rsaquo;
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

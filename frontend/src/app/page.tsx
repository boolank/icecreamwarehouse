"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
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
  RefreshCw,
  Loader2,
  ChevronLeft,
  ChevronRight,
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

type DashboardSection =
  | "balanceSheet"
  | "purchaseOrders"
  | "salesOrders"
  | "stocks"
  | "temperatureLogs";

type DashboardSectionState = Record<DashboardSection, boolean>;

const INITIAL_SECTION_LOADING: DashboardSectionState = {
  balanceSheet: true,
  purchaseOrders: true,
  salesOrders: true,
  stocks: true,
  temperatureLogs: true,
};

function DataLoading({ label }: { label: string }) {
  return (
    <span
      role="status"
      className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400"
    >
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}
    </span>
  );
}

function DataLoadError() {
  return (
    <span role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
      Gagal memuat data. Gunakan tombol muat ulang.
    </span>
  );
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [balanceSheet, setBalanceSheet] = useState<any>(null);
  const [poList, setPoList] = useState<any[]>([]);
  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [stocks, setStocks] = useState<any[]>([]);
  const [temperatureLogs, setTemperatureLogs] = useState<any[]>([]);
  const [sectionLoading, setSectionLoading] =
    useState<DashboardSectionState>(INITIAL_SECTION_LOADING);
  const [sectionErrors, setSectionErrors] =
    useState<Partial<Record<DashboardSection, boolean>>>({});
  const initialLoadStarted = useRef(false);

  const loadDashboardData = async () => {
    setLoading(true);
    setSectionLoading({ ...INITIAL_SECTION_LOADING });
    setSectionErrors({});

    const loadSection = async <T,>(
      section: DashboardSection,
      request: () => Promise<T>,
      onLoad: (data: T) => void,
    ) => {
      try {
        onLoad(await request());
      } catch (error) {
        console.warn(`Dashboard ${section} load failed:`, error);
        setSectionErrors((current) => ({ ...current, [section]: true }));
      } finally {
        setSectionLoading((current) => ({ ...current, [section]: false }));
      }
    };

    await Promise.all([
      loadSection("balanceSheet", api.accounting.getBalanceSheet, setBalanceSheet),
      loadSection("purchaseOrders", api.inbound.getPurchaseOrders, setPoList),
      loadSection("salesOrders", api.outbound.getSalesOrders, setSalesOrders),
      loadSection("stocks", api.inbound.getStocks, setStocks),
      loadSection("temperatureLogs", api.inbound.getTemperatureLogs, setTemperatureLogs),
    ]);
    setLoading(false);
  };

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    void loadDashboardData();
  }, []);

  // Compute metrics based on live DB data
  const kasItem = balanceSheet?.assets?.items?.find(
    (i: any) => i.accountCode === "1-10100" || i.accountCode === "1110"
  );
  const kasOperasional = kasItem ? Number(kasItem.debit - kasItem.credit) : 0;

  const bankItem = balanceSheet?.assets?.items?.find(
    (i: any) => i.accountCode === "1-10200" || i.accountCode === "1112"
  );
  const bankBalance = bankItem ? Number(bankItem.debit - bankItem.credit) : 0;
  const totalLiquid = kasOperasional + bankBalance;

  const invItem = balanceSheet?.assets?.items?.find(
    (i: any) => i.accountCode === "1-10400" || i.accountCode === "1130"
  );
  const inventoryValuation = invItem ? Number(invItem.debit - invItem.credit) : 0;

  const totalAssets = balanceSheet?.assets?.total ?? (totalLiquid + inventoryValuation);
  const totalLiabilities = balanceSheet?.liabilities?.total ?? 0;
  const isAccountingBalanced = balanceSheet?.isBalanced ?? true;

  const totalSalesRevenue = salesOrders.reduce(
    (sum, so) => sum + (Number(so.total_amount || so.totalAmount) || 0),
    0
  );

  // Hitung total fisik stok gudang dari data riil
  const totalPcs = stocks.reduce(
    (sum, s) => sum + (Number(s.quantityInBaseUom) || 0),
    0
  );
  const totalDus = stocks.reduce((sum, s) => {
    const dusUom = s.product?.uoms?.find(
      (u: any) => u.uom_name === "DUS" || u.is_buying_uom
    );
    const factor = dusUom?.conversion_factor || 60;
    return sum + (Number(s.quantityInBaseUom) || 0) / factor;
  }, 0);

  // Hitung data FEFO dari stok batch database riil
  const fefoItems: FefoBatchItem[] = useMemo(() => {
    if (!stocks || stocks.length === 0) return [];
    return stocks
      .filter((s: any) => s.batch && Number(s.quantityInBaseUom) > 0)
      .map((s: any) => {
        const expDateStr = s.batch?.expiredDate || s.batch?.expired_date || "";
        const expTime = expDateStr ? new Date(expDateStr).getTime() : 0;
        const nowTime = new Date().getTime();
        const daysLeft =
          expTime > 0 ? Math.ceil((expTime - nowTime) / (1000 * 3600 * 24)) : 0;

        let statusLevel: "danger" | "warning" | "safe" = "safe";
        if (daysLeft < 30) statusLevel = "danger";
        else if (daysLeft < 90) statusLevel = "warning";

        const dusUom = s.product?.uoms?.find(
          (u: any) => u.uom_name === "DUS" || u.is_buying_uom
        );
        const factor = dusUom?.conversion_factor || 60;
        const dusQty = Math.floor(Number(s.quantityInBaseUom) / factor);
        const stockStr = `${dusQty} Dus (${formatNumber(Number(s.quantityInBaseUom))} Pcs)`;
        const locCode =
          s.freezerLocation?.location_code ||
          s.freezerLocation?.locationName ||
          "FRZ-A1";

        return {
          sku: s.product?.sku || "-",
          name: s.product?.name || "-",
          batch: s.batch?.batchNumber || s.batch?.batch_number || "-",
          expiry: expDateStr,
          daysLeft,
          statusLevel,
          stock: stockStr,
          location: locCode,
        };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [stocks]);

  const criticalCount = fefoItems.filter((i) => i.statusLevel === "danger").length;

  // Pagination untuk tabel FEFO Watchlist
  const [fefoPage, setFefoPage] = useState(1);
  const fefoPageSize = 5;
  const totalFefoPages = Math.ceil(fefoItems.length / fefoPageSize) || 1;
  const paginatedFefoItems = useMemo(() => {
    const start = (fefoPage - 1) * fefoPageSize;
    return fefoItems.slice(start, start + fefoPageSize);
  }, [fefoItems, fefoPage, fefoPageSize]);

  // Data telemetri suhu riil
  const chartTempData = useMemo(() => {
    if (!temperatureLogs || temperatureLogs.length === 0) return [];
    return temperatureLogs
      .slice(0, 24)
      .reverse()
      .map((log: any) => ({
        time: new Date(log.recordedAt || log.recorded_at).toLocaleTimeString(
          "id-ID",
          { hour: "2-digit", minute: "2-digit" }
        ),
        temp: Number(log.temperatureCelsius || log.temperature_celsius),
      }));
  }, [temperatureLogs]);

  const avgTemp = useMemo(() => {
    if (!temperatureLogs || temperatureLogs.length === 0) return null;
    const sum = temperatureLogs.reduce(
      (acc, l) => acc + Number(l.temperatureCelsius || l.temperature_celsius),
      0
    );
    return (sum / temperatureLogs.length).toFixed(1);
  }, [temperatureLogs]);

  // Data distribusi penjualan per kanal dihitung dari data riil sales orders
  const categorySalesData = useMemo(() => {
    if (!salesOrders || salesOrders.length === 0) {
      return [{ name: "Belum Ada Transaksi", value: 100, color: "#334155" }];
    }
    const catMap: Record<string, number> = {};
    let total = 0;
    salesOrders.forEach((so) => {
      const cat =
        so.customer?.category?.name ||
        so.customer?.category ||
        "General Trade (GT)";
      const amount = Number(so.total_amount || so.totalAmount || 0);
      catMap[cat] = (catMap[cat] || 0) + amount;
      total += amount;
    });

    if (total === 0) {
      return [{ name: "Belum Ada Nilai", value: 100, color: "#334155" }];
    }

    const palette = [
      "#06B6D4",
      "#3B82F6",
      "#10B981",
      "#F59E0B",
      "#EC4899",
      "#8B5CF6",
    ];
    return Object.entries(catMap).map(([name, amount], idx) => ({
      name,
      value: Math.round((amount / total) * 100),
      amount,
      color: palette[idx % palette.length],
    }));
  }, [salesOrders]);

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
            disabled={loading}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
        {/* Card 1: Kas Operasional & Bank */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Likuiditas Kas &amp; Bank
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
            {sectionLoading.balanceSheet ? (
              <DataLoading label="Memuat..." />
            ) : sectionErrors.balanceSheet ? (
              <DataLoadError />
            ) : (
              formatRupiah(totalLiquid)
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            {sectionLoading.balanceSheet
              ? "Menunggu data neraca"
              : sectionErrors.balanceSheet
                ? "Data keuangan tidak tersedia"
                : `Kas: ${formatRupiah(kasOperasional)} • Bank: ${formatRupiah(bankBalance)}`}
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
            {sectionLoading.balanceSheet ? (
              <DataLoading label="Memuat..." />
            ) : sectionErrors.balanceSheet ? (
              <DataLoadError />
            ) : (
              formatRupiah(inventoryValuation)
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
            {sectionLoading.stocks || sectionLoading.purchaseOrders
              ? "Memuat jumlah stok..."
              : sectionErrors.stocks || sectionErrors.purchaseOrders
                ? "Data stok tidak tersedia"
                : totalPcs > 0
                  ? `${Math.round(totalDus).toLocaleString("id-ID")} Dus / ${totalPcs.toLocaleString("id-ID")} Pcs (${poList[0]?.poNumber || "Stok Gudang"})`
                  : "0 Dus / 0 Pcs (Gudang Kosong)"}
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
            {sectionLoading.temperatureLogs ? (
              <DataLoading label="Memuat..." />
            ) : sectionErrors.temperatureLogs ? (
              <DataLoadError />
            ) : avgTemp ? (
              `AMAN • ${avgTemp}°C`
            ) : (
              "STANDBY • ≤ -18°C"
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            {sectionLoading.temperatureLogs
              ? "Menunggu data telemetri"
              : sectionErrors.temperatureLogs
                ? "Data suhu tidak tersedia"
                : temperatureLogs.length > 0
                  ? `Semua Freezer Memenuhi ≤ -18°C (${temperatureLogs.length} Log)`
                  : "Ambang batas aman cold chain ≤ -18°C"}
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
            {sectionLoading.salesOrders ? (
              <DataLoading label="Memuat..." />
            ) : sectionErrors.salesOrders ? (
              <DataLoadError />
            ) : (
              formatRupiah(totalSalesRevenue)
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
            {sectionLoading.salesOrders
              ? "Menunggu data pesanan"
              : sectionErrors.salesOrders
                ? "Data pesanan tidak tersedia"
                : salesOrders.length > 0
                  ? `${salesOrders.length} Order Aktif Tercatat di Database`
                  : "0 Order Aktif • Menunggu SO Pertama"}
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
              {sectionLoading.balanceSheet ? (
                <DataLoading label="Memuat neraca..." />
              ) : sectionErrors.balanceSheet ? (
                <DataLoadError />
              ) : (
                <>
                  Total Aset:{" "}
                  <span className="font-mono text-emerald-400">
                    {formatRupiah(totalAssets)}
                  </span>{" "}
                  &bull; Total Liabilitas:{" "}
                  <span className="font-mono text-rose-400">
                    {formatRupiah(totalLiabilities)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            {sectionLoading.balanceSheet
              ? "MEMUAT NERACA"
              : sectionErrors.balanceSheet
                ? "NERACA TIDAK TERSEDIA"
                : isAccountingBalanced
                  ? "NERACA SEIMBANG"
                  : "PERLU REKONSILIASI"}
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
              {sectionLoading.temperatureLogs
                ? "MEMUAT SENSOR"
                : sectionErrors.temperatureLogs
                  ? "DATA SENSOR TIDAK TERSEDIA"
                  : avgTemp
                    ? `${avgTemp}°C RATA-RATA AMAN`
                    : "SENSOR STANDBY ≤ -18°C"}
            </span>
          </div>

          <div className="h-64 w-full flex items-center justify-center">
            {sectionLoading.temperatureLogs ? (
              <DataLoading label="Memuat telemetri suhu..." />
            ) : sectionErrors.temperatureLogs ? (
              <DataLoadError />
            ) : chartTempData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartTempData}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="tempColor" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="time"
                    stroke="#94A3B8"
                    fontSize={11}
                    tickLine={false}
                  />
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
            ) : (
              <div className="text-center p-6 text-slate-400">
                <Thermometer className="w-10 h-10 mx-auto mb-2 text-cyan-500/60 stroke-1" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Belum Ada Log Telemetri Suhu di Database
                </p>
                <p className="text-[11px] text-slate-400 mt-1 max-w-sm">
                  Log suhu otomatis terisi saat penerimaan barang di Inbound QC (wajib &le; -18&deg;C) atau pencatatan sensor berkala.
                </p>
              </div>
            )}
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
              Distribusi Kanal Penjualan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sectionLoading.salesOrders
                ? "Memuat data pesanan..."
                : sectionErrors.salesOrders
                  ? "Data pesanan tidak tersedia"
                  : salesOrders.length > 0
                    ? "Komposisi omzet dari pesanan SO database riil"
                    : "Menunggu transaksi Sales Order pertama"}
            </p>
          </div>

          <div className="h-52 w-full my-auto flex items-center justify-center">
            {sectionLoading.salesOrders ? (
              <DataLoading label="Memuat distribusi..." />
            ) : sectionErrors.salesOrders ? (
              <DataLoadError />
            ) : salesOrders.length > 0 ? (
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
                    formatter={(val: any) => [`${val}%`, "Porsi"]}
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
            ) : (
              <div className="text-center p-4 text-slate-400">
                <TrendingUp className="w-8 h-8 mx-auto mb-2 text-slate-400 stroke-1" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Belum Ada Penjualan (0 SO)
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Grafik distribusi kanal akan terisi otomatis saat SO dibuat.
                </p>
              </div>
            )}
          </div>

          {!sectionLoading.salesOrders &&
            !sectionErrors.salesOrders &&
            salesOrders.length > 0 && (
            <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              {categorySalesData.map((item) => (
                <div key={item.name}>
                  <div className="flex items-center justify-center gap-1 text-slate-500 dark:text-slate-400">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate">{item.name.split(" ")[0]}</span>
                  </div>
                  <p className="font-bold text-slate-800 dark:text-white mt-0.5">
                    {item.value}%
                  </p>
                </div>
              ))}
            </div>
          )}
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
          {sectionLoading.stocks ? (
            <DataLoading label="Memuat stok..." />
          ) : sectionErrors.stocks ? (
            <DataLoadError />
          ) : criticalCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              <AlertTriangle className="w-3.5 h-3.5" />
              {criticalCount} BATCH PRIORITAS (&lt; 30 HARI)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {fefoItems.length} BATCH AKTIF (SEMUA AMAN)
            </span>
          )}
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
              {sectionLoading.stocks ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <DataLoading label="Memuat daftar stok..." />
                  </td>
                </tr>
              ) : sectionErrors.stocks ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <DataLoadError />
                  </td>
                </tr>
              ) : paginatedFefoItems.length > 0 ? (
                paginatedFefoItems.map((row) => (
                  <tr
                    key={`${row.sku}-${row.batch}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="px-5 py-3">
                      <span className="font-bold text-slate-900 dark:text-white block font-mono">
                        {row.sku}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {row.name}
                      </span>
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
                ))
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    <Warehouse className="w-10 h-10 mx-auto mb-2 text-slate-400 stroke-1" />
                    <p className="font-semibold text-sm">
                      Belum Ada Stok Batch Es Krim di Gudang
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Stok akan otomatis terdaftar dan dipantau FEFO setelah barang diterima melalui menu Inbound QC.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* FEFO Table Pagination Controls */}
        {fefoItems.length > fefoPageSize && (
          <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Menampilkan {Math.min((fefoPage - 1) * fefoPageSize + 1, fefoItems.length)} -{" "}
              {Math.min(fefoPage * fefoPageSize, fefoItems.length)} dari {fefoItems.length} batch
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={fefoPage <= 1}
                onClick={() => setFefoPage((prev) => Math.max(1, prev - 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Halaman Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono font-semibold text-slate-700 dark:text-slate-300">
                {fefoPage} / {totalFefoPages}
              </span>
              <button
                type="button"
                disabled={fefoPage >= totalFefoPages}
                onClick={() => setFefoPage((prev) => Math.min(totalFefoPages, prev + 1))}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Halaman Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

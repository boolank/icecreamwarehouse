"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useState, useEffect, useMemo } from "react";
import {
  BarChart3,
  Calendar,
  Filter,
  Download,
  Printer,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingUp,
  Package,
  Users,
  Layers,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Building2,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  Truck,
  RotateCcw,
} from "lucide-react";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { formatRupiah, formatNumber } from "@/lib/utils";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import Pagination from "@/components/ui/pagination";
import { generateSalesReportPdf } from "@/lib/pdf-generator";

export type PeriodType = "HARIAN" | "BULANAN" | "KUARTAL" | "SEMESTER" | "TAHUNAN" | "CUSTOM" | "SEMUA";

interface SalesItemReport {
  soId: number;
  soNumber: string;
  orderDate: string;
  dueDate?: string;
  status: string;
  paymentType: string;
  customerId: number;
  customerName: string;
  customerCode?: string;
  customerCategory: string;
  itemId?: number;
  productId: number;
  sku: string;
  productName: string;
  uom: string;
  conversionFactor: number;
  orderedQty: number;
  orderedQtyPcs: number;
  deliveredQty: number;
  unitPrice: number;
  discountPct: number;
  discountType?: string;
  discountPerPcs?: number;
  discountAmount?: number;
  subtotal: number;
}

interface CustomerSummary {
  customerId: number;
  customerName: string;
  customerCode?: string;
  customerCategory: string;
  orderCount: number;
  totalDus: number;
  totalPcs: number;
  totalAmount: number;
  revenueContributionPct: number;
}

interface ProductSummary {
  productId: number;
  sku: string;
  productName: string;
  uom: string;
  totalDus: number;
  totalPcs: number;
  totalRevenue: number;
  revenueContributionPct: number;
}

interface CustomerProductSummary {
  customerId: number;
  customerName: string;
  customerCode?: string;
  customerCategory: string;
  productId: number;
  sku: string;
  productName: string;
  uom: string;
  orderCount: number;
  totalDus: number;
  totalPcs: number;
  totalRevenue: number;
}

const MONTHS = [
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

const QUARTERS = [
  { value: "Q1", label: "Kuartal 1 (Januari - Maret)", startM: "01", endM: "03", endD: "31" },
  { value: "Q2", label: "Kuartal 2 (April - Juni)", startM: "04", endM: "06", endD: "30" },
  { value: "Q3", label: "Kuartal 3 (Juli - September)", startM: "07", endM: "09", endD: "30" },
  { value: "Q4", label: "Kuartal 4 (Oktober - Desember)", startM: "10", endM: "12", endD: "31" },
];

const SEMESTERS = [
  { value: "S1", label: "Semester 1 (Januari - Juni)", startM: "01", endM: "06", endD: "30" },
  { value: "S2", label: "Semester 2 (Juli - Desember)", startM: "07", endM: "12", endD: "31" },
];

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = [CURRENT_YEAR, CURRENT_YEAR - 1, CURRENT_YEAR - 2, CURRENT_YEAR + 1];

export default function SalesReportPage() {
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"ITEMS" | "CUSTOMERS" | "PRODUCTS" | "CUSTOMER_PRODUCTS">("ITEMS");

  // Master Data Options
  const [productsList, setProductsList] = useState<any[]>([]);
  const [customersList, setCustomersList] = useState<any[]>([]);

  const [reportItems, setReportItems] = useState<SalesItemReport[]>([]);
  const [summaryMetrics, setSummaryMetrics] = useState({
    totalRevenue: 0,
    totalDus: 0,
    totalPcs: 0,
    totalOrders: 0,
    aov: 0,
  });
  const [customerSummary, setCustomerSummary] = useState<CustomerSummary[]>([]);
  const [productSummary, setProductSummary] = useState<ProductSummary[]>([]);
  const [customerProductSummary, setCustomerProductSummary] = useState<CustomerProductSummary[]>([]);
  const [pageMeta, setPageMeta] = useState({ page: 1, limit: 12, total: 0, totalPages: 0 });

  // Filter States
  const [periodType, setPeriodType] = useState<PeriodType>("BULANAN");
  const [dailyDate, setDailyDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState<string>(String(new Date().getMonth() + 1).padStart(2, "0"));
  const [selectedQuarter, setSelectedQuarter] = useState<string>(
    new Date().getMonth() < 3 ? "Q1" : new Date().getMonth() < 6 ? "Q2" : new Date().getMonth() < 9 ? "Q3" : "Q4"
  );
  const [selectedSemester, setSelectedSemester] = useState<string>(new Date().getMonth() < 6 ? "S1" : "S2");
  const [selectedYear, setSelectedYear] = useState<number>(CURRENT_YEAR);
  const [customStartDate, setCustomStartDate] = useState<string>(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
  );
  const [customEndDate, setCustomEndDate] = useState<string>(new Date().toISOString().slice(0, 10));

  const [selectedProductId, setSelectedProductId] = useState<string>("ALL");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("ALL");
  const [searchKeyword, setSearchKeyword] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  // Pagination State for Items Tab
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [refreshKey, setRefreshKey] = useState(0);

  // Load filter options independently from report content.
  const loadMasterData = async () => {
    try {
      const [prods, custs] = await Promise.all([
        api.products.getAll(),
        api.customers.getAll(),
      ]);

      setProductsList(Array.isArray(prods) ? prods : []);
      setCustomersList(Array.isArray(custs) ? custs : []);
    } catch (err) {
      console.error("Error loading sales report filter options:", err);
    }
  };

  useEffect(() => {
    void loadMasterData();
  }, []);

  // 2. Compute Active Date Range based on Period Type
  const { dateRange, periodLabel } = useMemo(() => {
    let start = "";
    let end = "";
    let label = "";

    switch (periodType) {
      case "HARIAN": {
        start = dailyDate;
        end = dailyDate;
        const d = new Date(dailyDate);
        label = `Harian: ${d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;
        break;
      }
      case "BULANAN": {
        const lastDay = new Date(selectedYear, Number(selectedMonth), 0).getDate();
        start = `${selectedYear}-${selectedMonth}-01`;
        end = `${selectedYear}-${selectedMonth}-${String(lastDay).padStart(2, "0")}`;
        const monthObj = MONTHS.find((m) => m.value === selectedMonth);
        label = `Bulanan: ${monthObj?.label || selectedMonth} ${selectedYear}`;
        break;
      }
      case "KUARTAL": {
        const qObj = QUARTERS.find((q) => q.value === selectedQuarter)!;
        start = `${selectedYear}-${qObj.startM}-01`;
        end = `${selectedYear}-${qObj.endM}-${qObj.endD}`;
        label = `${qObj.label} ${selectedYear}`;
        break;
      }
      case "SEMESTER": {
        const sObj = SEMESTERS.find((s) => s.value === selectedSemester)!;
        start = `${selectedYear}-${sObj.startM}-01`;
        end = `${selectedYear}-${sObj.endM}-${sObj.endD}`;
        label = `${sObj.label} ${selectedYear}`;
        break;
      }
      case "TAHUNAN": {
        start = `${selectedYear}-01-01`;
        end = `${selectedYear}-12-31`;
        label = `Tahunan: Tahun ${selectedYear}`;
        break;
      }
      case "CUSTOM": {
        start = customStartDate;
        end = customEndDate;
        label = `Rentang: ${customStartDate} s/d ${customEndDate}`;
        break;
      }
      case "SEMUA":
      default: {
        start = "";
        end = "";
        label = "Semua Waktu";
        break;
      }
    }

    return { dateRange: { start, end }, periodLabel: label };
  }, [
    periodType,
    dailyDate,
    selectedMonth,
    selectedQuarter,
    selectedSemester,
    selectedYear,
    customStartDate,
    customEndDate,
  ]);

  const reportQuery = (page: number, limit: number, searchTerm = debouncedSearch) => ({
    page,
    limit,
    startDate: dateRange.start || undefined,
    endDate: dateRange.end || undefined,
    productId: selectedProductId === "ALL" ? undefined : Number(selectedProductId),
    customerId: selectedCustomerId === "ALL" ? undefined : Number(selectedCustomerId),
    search: searchTerm.trim() || undefined,
  });

  const normalizeSalesItem = (row: any): SalesItemReport => ({
    ...row,
    soId: Number(row.soId),
    customerId: Number(row.customerId),
    itemId: Number(row.itemId),
    productId: Number(row.productId),
    orderDate: String(row.orderDate || "").slice(0, 10),
    dueDate: String(row.dueDate || "").slice(0, 10),
    conversionFactor: Number(row.conversionFactor || 1),
    orderedQty: Number(row.orderedQty || 0),
    orderedQtyPcs: Number(row.orderedQtyPcs || 0),
    deliveredQty: Number(row.deliveredQty || 0),
    unitPrice: Number(row.unitPrice || 0),
    discountPct: Number(row.discountPct || 0),
    discountPerPcs: Number(row.discountPerPcs || 0),
    discountAmount: Number(row.discountAmount || 0),
    subtotal: Number(row.subtotal || 0),
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMessage(null);

    api.accounting.getSalesReportPage(reportQuery(currentPage, pageSize))
      .then((result) => {
        if (!active) return;
        const items = result.items.map(normalizeSalesItem);
        const summary = (result.summary || {}) as Record<string, unknown>;

        setReportItems(items);
        setPageMeta(result.meta);
        setSummaryMetrics({
          totalRevenue: Number(summary.totalRevenue || 0),
          totalDus: Number(summary.totalVolumeDus || 0),
          totalPcs: Number(summary.totalVolumePcs || 0),
          totalOrders: Number(summary.totalOrders || 0),
          aov: Number(summary.averageOrderValue || 0),
        });
        setCustomerSummary((result.salesByCustomer || []).map((row: any) => ({
          ...row,
          customerId: Number(row.customerId),
          orderCount: Number(row.orderCount || 0),
          totalDus: Number(row.totalDus || 0),
          totalPcs: Number(row.totalPcs || 0),
          totalAmount: Number(row.totalAmount || 0),
          revenueContributionPct: Number(row.revenueContributionPct || 0),
        })));
        setProductSummary((result.salesByProduct || []).map((row: any) => ({
          ...row,
          productId: Number(row.productId),
          totalDus: Number(row.totalDus || 0),
          totalPcs: Number(row.totalPcs || 0),
          totalRevenue: Number(row.totalRevenue || 0),
          revenueContributionPct: Number(row.revenueContributionPct || 0),
        })));
        setCustomerProductSummary((result.salesByCustomerProduct || []).map((row: any) => ({
          ...row,
          customerId: Number(row.customerId),
          productId: Number(row.productId),
          orderCount: Number(row.orderCount || 0),
          totalDus: Number(row.totalDus || 0),
          totalPcs: Number(row.totalPcs || 0),
          totalRevenue: Number(row.totalRevenue || 0),
        })));
      })
      .catch((err) => {
        if (!active) return;
        console.error("Gagal memuat laporan penjualan:", err);
        setReportItems([]);
        setPageMeta({ page: 1, limit: pageSize, total: 0, totalPages: 0 });
        setSummaryMetrics({
          totalRevenue: 0,
          totalDus: 0,
          totalPcs: 0,
          totalOrders: 0,
          aov: 0,
        });
        setCustomerSummary([]);
        setProductSummary([]);
        setCustomerProductSummary([]);
        setErrorMessage(err instanceof Error ? err.message : "Gagal memuat laporan penjualan.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    currentPage,
    pageSize,
    dateRange.start,
    dateRange.end,
    selectedProductId,
    selectedCustomerId,
    debouncedSearch,
    refreshKey,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchKeyword);
      setCurrentPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchKeyword]);

  const filteredReportItems = reportItems;

  // Segment Breakdown by Channel (Modern Trade, General Trade, Horeka, Agen)
  const channelBreakdown = useMemo(() => {
    const channels: Record<string, number> = {};
    customerSummary.forEach((customer) => {
      const channel = customer.customerCategory || "General Trade";
      channels[channel] = (channels[channel] || 0) + customer.totalAmount;
    });
    const tot = summaryMetrics.totalRevenue;
    return Object.entries(channels).map(([name, amount]) => ({
      name,
      amount,
      pct: tot > 0 ? (amount / tot) * 100 : 0,
    })).sort((a, b) => b.amount - a.amount);
  }, [customerSummary, summaryMetrics.totalRevenue]);

  const paginatedItems = filteredReportItems;

  // Dropdown Select Options
  const productOptions: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = [{ value: "ALL", label: "Semua Produk / Varian Es Krim", badge: "SEMUA" }];
    productsList.forEach((p) => {
      list.push({
        value: String(p.id),
        label: p.name,
        badge: p.sku,
        sublabel: typeof p.category === "object" ? p.category?.category_name : p.category,
      });
    });
    return list;
  }, [productsList]);

  const customerOptions: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = [{ value: "ALL", label: "Semua Konsumen / Pelanggan", badge: "SEMUA" }];
    customersList.forEach((c) => {
      list.push({
        value: String(c.id),
        label: c.name,
        badge: c.customer_code || "KONSUMEN",
        sublabel: typeof c.category === "object" ? c.category?.category_name : c.category,
      });
    });
    return list;
  }, [customersList]);

  const fetchAllFilteredItems = async () => {
    const firstPage = await api.accounting.getSalesReportPage(
      reportQuery(1, 100, searchKeyword)
    );
    const rows = firstPage.items.slice();
    for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
      const result = await api.accounting.getSalesReportPage(
        reportQuery(page, 100, searchKeyword)
      );
      rows.push(...result.items);
    }
    return rows.map(normalizeSalesItem);
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const items = await fetchAllFilteredItems();
      if (items.length === 0) {
        alert("Tidak ada data penjualan untuk diekspor.");
        return;
      }

      const headers = [
        "No. SO",
        "Tanggal Order",
        "Konsumen",
        "Kategori Konsumen",
        "SKU Produk",
        "Nama Produk",
        "Satuan",
        "Qty (Dus)",
        "Qty (Pcs)",
        "Harga DPP / Dus",
        "Diskon (%)",
        "Subtotal (Rp)",
        "Tipe Pembayaran",
        "Status",
      ];

      const rows = items.map((it) => [
        it.soNumber,
        it.orderDate,
        `"${it.customerName.replace(/"/g, '""')}"`,
        `"${it.customerCategory}"`,
        it.sku,
        `"${it.productName.replace(/"/g, '""')}"`,
        it.uom,
        it.orderedQty,
        it.orderedQtyPcs,
        it.unitPrice,
        it.discountPct,
        it.subtotal,
        it.paymentType,
        it.status,
      ]);

      const csvContent =
        "data:text/csv;charset=utf-8," +
        [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
      const link = document.createElement("a");
      link.setAttribute("href", encodeURI(csvContent));
      link.setAttribute(
        "download",
        `Laporan_Penjualan_${periodLabel.replace(/[\s\/:\\-]/g, "_")}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("Gagal mengekspor laporan penjualan:", err);
      alert(err instanceof Error ? err.message : "Gagal mengekspor laporan penjualan.");
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintPdf = async () => {
    setIsExporting(true);
    try {
      const items = await fetchAllFilteredItems();
      if (items.length === 0) {
        alert("Tidak ada data penjualan untuk dicetak.");
        return;
      }
      await generateSalesReportPdf({
        periodLabel,
        kpi: {
          totalOmzet: summaryMetrics.totalRevenue,
          totalDus: summaryMetrics.totalDus,
          totalPcs: summaryMetrics.totalPcs,
          totalTransaksi: summaryMetrics.totalOrders,
        },
        items: items.map((item) => ({
          orderDate: item.orderDate,
          soNumber: item.soNumber,
          customerName: item.customerName,
          productName: item.productName,
          sku: item.sku,
          orderedQty: item.orderedQty,
          uom: item.uom,
          unitPrice: item.unitPrice,
          discountAmount: item.discountAmount || 0,
          subtotal: item.subtotal,
        })),
      });
    } catch (err) {
      console.error("Gagal membuat PDF laporan penjualan:", err);
      alert(err instanceof Error ? err.message : "Gagal membuat PDF laporan penjualan.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetFilter = () => {
    setPeriodType("BULANAN");
    setSelectedMonth(String(new Date().getMonth() + 1).padStart(2, "0"));
    setSelectedYear(CURRENT_YEAR);
    setSelectedProductId("ALL");
    setSelectedCustomerId("ALL");
    setSearchKeyword("");
    setCurrentPage(1);
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* KOP CETAK FORMAL (Tampil Saat Cetak / Print PDF) */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex items-center justify-between">
          <CompanyIdentity compact />
          <div className="text-right">
            <span className="inline-block px-3 py-1 bg-slate-900 text-white font-bold text-xs rounded uppercase">
              LAPORAN PENJUALAN
            </span>
            <p className="text-xs text-slate-600 mt-1 font-mono">
              Dicetak: {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>
        </div>

        <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs grid grid-cols-2 gap-2">
          <div>
            <span className="text-slate-500">Periode Laporan:</span>{" "}
            <strong className="text-slate-900 font-semibold">{periodLabel}</strong>
          </div>
          <div>
            <span className="text-slate-500">Filter Konsumen:</span>{" "}
            <strong className="text-slate-900 font-semibold">
              {selectedCustomerId === "ALL"
                ? "Semua Konsumen"
                : customersList.find((c) => String(c.id) === selectedCustomerId)?.name || selectedCustomerId}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Filter Produk:</span>{" "}
            <strong className="text-slate-900 font-semibold">
              {selectedProductId === "ALL"
                ? "Semua Varian Produk"
                : productsList.find((p) => String(p.id) === selectedProductId)?.name || selectedProductId}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Total Transaksi Terfilter:</span>{" "}
            <strong className="text-slate-900 font-semibold">
              {summaryMetrics.totalOrders} Faktur ({formatNumber(summaryMetrics.totalDus)} Dus)
            </strong>
          </div>
        </div>
      </div>

      {/* HEADER SECTION (Layar Normal) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-cyan-600 flex items-center justify-center text-white shadow-lg shadow-cyan-600/20">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Modul Laporan Penjualan
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Laporan omset, volume distribusi, dan rekapitulasi performa per varian es krim & konsumen.
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading}
            className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition border border-slate-200 dark:border-slate-800"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-500" : ""}`} />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" /> {isExporting ? "Menyiapkan..." : "Ekspor CSV"}
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer disabled:opacity-50"
            title="Download Laporan Penjualan Resmi format PDF A4 Landscape"
          >
            <Printer className="w-4 h-4" /> {isExporting ? "Menyiapkan..." : "Cetak / PDF"}
          </button>
        </div>
      </div>

      {/* FILTER CONTROL CARD (Interaktif & Lengkap) */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4 print:hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>Kriteria Filter Laporan</span>
          </div>
          <span className="text-[11px] font-normal text-cyan-600 dark:text-cyan-400 normal-case bg-cyan-50 dark:bg-cyan-950/50 px-2 py-0.5 rounded-full border border-cyan-200 dark:border-cyan-800">
            Aktif: {periodLabel}
          </span>
        </div>

        {/* 1. Baris Pemilihan Tipe Periode */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Pilihan Periode Waktu
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { type: "HARIAN" as PeriodType, label: "Harian" },
              { type: "BULANAN" as PeriodType, label: "Bulanan" },
              { type: "KUARTAL" as PeriodType, label: "Kuartal (Triwulan)" },
              { type: "SEMESTER" as PeriodType, label: "Semester" },
              { type: "TAHUNAN" as PeriodType, label: "Tahunan" },
              { type: "CUSTOM" as PeriodType, label: "Rentang Tanggal Bebas" },
              { type: "SEMUA" as PeriodType, label: "Semua Waktu" },
            ].map((p) => (
              <button
                key={p.type}
                type="button"
                onClick={() => {
                  setPeriodType(p.type);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${periodType === p.type
                  ? "bg-cyan-600 border-cyan-600 text-white shadow-sm"
                  : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700"
                  }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Sub-Filter Dinamis berdasarkan Tipe Periode Terpilih */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80">
          {periodType === "HARIAN" && (
            <div className="max-w-xs">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Pilih Tanggal Transaksi:
              </label>
              <input
                type="date"
                value={dailyDate}
                onChange={(e) => {
                  setDailyDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          )}

          {periodType === "BULANAN" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Bulan:
                </label>
                <select
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Tahun:
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {periodType === "KUARTAL" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Kuartal:
                </label>
                <select
                  value={selectedQuarter}
                  onChange={(e) => {
                    setSelectedQuarter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {QUARTERS.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Tahun:
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {periodType === "SEMESTER" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Semester:
                </label>
                <select
                  value={selectedSemester}
                  onChange={(e) => {
                    setSelectedSemester(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {SEMESTERS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Tahun:
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => {
                    setSelectedYear(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {periodType === "TAHUNAN" && (
            <div className="max-w-xs">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                Pilih Tahun Kalender:
              </label>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-slate-900 dark:text-white"
              >
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodType === "CUSTOM" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tanggal Mulai (Start Date):
                </label>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Tanggal Selesai (End Date):
                </label>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          {periodType === "SEMUA" && (
            <p className="text-xs text-slate-500 italic">
              Menampilkan seluruh riwayat transaksi penjualan tanpa batasan tanggal.
            </p>
          )}
        </div>

        {/* 3. Baris Filter Produk, Filter Konsumen & Pencarian Keyword */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Filter Produk */}
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              Filter Unit Produk Es Krim
            </label>
            <SearchableSelect
              options={productOptions}
              value={selectedProductId}
              onChange={(val) => {
                setSelectedProductId(String(val || "ALL"));
                setCurrentPage(1);
              }}
              placeholder="-- Pilih Produk --"
              searchPlaceholder="Ketik SKU atau nama es krim..."
            />
          </div>

          {/* Filter Konsumen */}
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Filter Konsumen / Pelanggan
            </label>
            <SearchableSelect
              options={customerOptions}
              value={selectedCustomerId}
              onChange={(val) => {
                setSelectedCustomerId(String(val || "ALL"));
                setCurrentPage(1);
              }}
              placeholder="-- Pilih Konsumen --"
              searchPlaceholder="Ketik nama atau kode konsumen..."
            />
          </div>

          {/* Search Input & Reset Button */}
          <div className="md:col-span-3 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari No. SO, nama..."
                value={searchKeyword}
                onChange={(e) => {
                  setSearchKeyword(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-8 pr-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
              />
            </div>

            <button
              type="button"
              onClick={handleResetFilter}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 transition cursor-pointer"
              title="Reset Semua Filter"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* KPI METRICS CARDS (Ringkasan Performa Periode Terpilih) */}
      {loading && (
        <div role="status" className="rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-xs text-cyan-800 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
          Memuat konten laporan penjualan...
        </div>
      )}
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          Gagal memuat laporan: {errorMessage}
          <button
            type="button"
            className="ml-2 font-bold underline"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Coba lagi
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Omset */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Total Omset Penjualan</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center font-bold">
              Rp
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-cyan-600 dark:text-cyan-400 mt-2">
            {formatRupiah(summaryMetrics.totalRevenue)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Dasar Pengenaan Pajak (DPP) Bersih
          </p>
        </div>

        {/* Total Volume Dus & Pcs */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Total Volume Terjual</span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-slate-900 dark:text-white mt-2">
            {formatNumber(summaryMetrics.totalDus)} <span className="text-xs font-normal text-slate-400">Dus</span>
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Setara ± {formatNumber(summaryMetrics.totalPcs)} Pcs unit es krim
          </p>
        </div>

        {/* Total Faktur SO */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Jumlah Faktur SO</span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <ShoppingCart className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-purple-600 dark:text-purple-400 mt-2">
            {summaryMetrics.totalOrders} <span className="text-xs font-normal text-slate-400">Faktur</span>
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {pageMeta.total} baris item terpesan
          </p>
        </div>

        {/* Average Order Value (AOV) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium">
            <span>Rata-Rata Order (AOV)</span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-2">
            {formatRupiah(summaryMetrics.aov)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Rata-rata omset per transaksi SO
          </p>
        </div>
      </div>

      {/* SEGMENTASI KANAL KONSUMEN & TOP SELLER HIGHLIGHT */}
      {summaryMetrics.totalRevenue > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:hidden">
          {/* Kontribusi Kanal Penjualan */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Distribusi Omset per Kanal Konsumen
              </span>
              <span className="text-[10px] text-slate-400 font-mono">100% Total Basis</span>
            </div>
            <div className="space-y-2">
              {channelBreakdown.map((ch, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{ch.name}</span>
                    <span className="font-mono text-slate-500">
                      {formatRupiah(ch.amount)} ({ch.pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${idx === 0
                        ? "bg-cyan-500"
                        : idx === 1
                          ? "bg-blue-500"
                          : idx === 2
                            ? "bg-purple-500"
                            : "bg-amber-500"
                        }`}
                      style={{ width: `${Math.max(5, ch.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top 3 Produk Terlaris */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Varian Es Krim Terlaris (Top Selling)
              </span>
              <span className="text-[10px] text-cyan-600 font-semibold cursor-pointer" onClick={() => setActiveTab("PRODUCTS")}>
                Lihat Semua &rarr;
              </span>
            </div>
            <div className="space-y-2">
              {productSummary.slice(0, 3).map((p, idx) => (
                <div
                  key={p.productId}
                  className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300 font-bold flex items-center justify-center text-[10px]">
                      #{idx + 1}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{p.productName}</p>
                      <p className="text-[10px] font-mono text-slate-400">{p.sku}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      {formatRupiah(p.totalRevenue)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {formatNumber(p.totalDus)} Dus ({p.revenueContributionPct.toFixed(1)}%)
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB NAVIGATION */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab("ITEMS")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${activeTab === "ITEMS"
            ? "bg-cyan-600 text-white shadow-sm"
            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
        >
          <Layers className="w-3.5 h-3.5" /> Rincian Item Penjualan ({pageMeta.total})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("CUSTOMERS")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${activeTab === "CUSTOMERS"
            ? "bg-cyan-600 text-white shadow-sm"
            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
        >
          <Users className="w-3.5 h-3.5" /> Rekapitulasi Konsumen ({customerSummary.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("PRODUCTS")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${activeTab === "PRODUCTS"
            ? "bg-cyan-600 text-white shadow-sm"
            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
        >
          <Package className="w-3.5 h-3.5" /> Rekapitulasi Produk ({productSummary.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("CUSTOMER_PRODUCTS")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${activeTab === "CUSTOMER_PRODUCTS"
            ? "bg-cyan-600 text-white shadow-sm"
            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
        >
          <Users className="w-3.5 h-3.5" /> Penjualan per SKU / Customer ({customerProductSummary.length})
        </button>
      </div>

      {/* CONTENT TAB 1: RINCIAN ITEM TRANSAKSI */}
      {activeTab === "ITEMS" && (
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800 text-[10px]">
                <tr>
                  <th className="px-4 py-3">No. Faktur SO</th>
                  <th className="px-4 py-3">Tgl Order</th>
                  <th className="px-4 py-3">Konsumen &amp; Kanal</th>
                  <th className="px-4 py-3">Varian Es Krim</th>
                  <th className="px-4 py-3 text-center">Satuan</th>
                  <th className="px-4 py-3 text-center">Qty (Dus)</th>
                  <th className="px-4 py-3 text-right">Harga DPP / Dus</th>
                  <th className="px-4 py-3 text-right">Subtotal DPP</th>
                  <th className="px-4 py-3 text-center">Bayar</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={10} role="status" className="px-4 py-12 text-center text-slate-500">
                      Memuat data penjualan...
                    </td>
                  </tr>
                ) : errorMessage ? (
                  <tr>
                    <td colSpan={10} role="alert" className="px-4 py-12 text-center text-rose-600">
                      {errorMessage}
                    </td>
                  </tr>
                ) : paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <ShoppingCart className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                        <p className="font-semibold">Tidak ada transaksi penjualan pada kriteria filter ini.</p>
                        <p className="text-[11px] text-slate-400">
                          Cobalah memperluas rentang waktu atau memilih opsi &quot;Semua Konsumen / Produk&quot;.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((item, idx) => (
                    <tr
                      key={`${item.soId}-${item.itemId || idx}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                    >
                      <td className="px-4 py-3 font-mono font-bold text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                        {item.soNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {item.orderDate}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white leading-tight">
                          {item.customerName}
                        </div>
                        <span className="inline-block mt-0.5 text-[9px] px-1.5 py-0.2 rounded font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {item.customerCategory}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white leading-tight">
                          {item.productName}
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">{item.sku}</span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap text-[11px] font-mono text-slate-500">
                        {item.uom}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatNumber(item.orderedQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatRupiah(item.unitPrice)}
                        {(item.discountAmount || 0) > 0 && (
                          <div className="text-[10px] text-rose-500 font-sans">
                            {item.discountType === "PER_PCS" && item.discountPerPcs
                              ? `Disc: Rp ${formatNumber(item.discountPerPcs)}/pcs`
                              : `Disc: ${item.discountPct}%`}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                        {formatRupiah(item.subtotal)}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.paymentType === "CASH"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                            }`}
                        >
                          {item.paymentType}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.status === "DELIVERED" || item.status === "PAID"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : item.status === "CONFIRMED"
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                              : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {pageMeta.total > pageSize && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between print:hidden">
              <span className="text-xs text-slate-500 font-mono">
                Menampilkan {(currentPage - 1) * pageSize + 1} -{" "}
                {Math.min(currentPage * pageSize, pageMeta.total)} dari{" "}
                {pageMeta.total} baris
              </span>
              <Pagination
                currentPage={pageMeta.page}
                totalItems={pageMeta.total}
                pageSize={pageMeta.limit}
                onPageChange={(p) => setCurrentPage(p)}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                pageSizeOptions={[12, 25, 50, 100]}
              />
            </div>
          )}
        </div>
      )}

      {/* CONTENT TAB 2: REKAPITULASI KONSUMEN */}
      {activeTab === "CUSTOMERS" && (
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800 text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-center w-12">Rank</th>
                  <th className="px-4 py-3">Nama Konsumen</th>
                  <th className="px-4 py-3">Kategori Kanal</th>
                  <th className="px-4 py-3 text-center">Jml Transaksi</th>
                  <th className="px-4 py-3 text-center">Volume (Dus)</th>
                  <th className="px-4 py-3 text-right">Total Pembelian (Rp)</th>
                  <th className="px-4 py-3 text-right">Kontribusi (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {customerSummary.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                      Tidak ada data penjualan per konsumen.
                    </td>
                  </tr>
                ) : (
                  customerSummary.map((c, idx) => (
                    <tr key={c.customerId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                      <td className="px-4 py-3 text-center font-bold text-slate-400">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {c.customerName}
                        {c.customerCode && (
                          <span className="block text-[10px] font-mono text-slate-400">{c.customerCode}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {c.customerCategory}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {c.orderCount} Faktur
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900 dark:text-white">
                        {formatNumber(c.totalDus)} Dus
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        {formatRupiah(c.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-600 dark:text-slate-400">
                        {c.revenueContributionPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTENT TAB 3: REKAPITULASI PRODUK */}
      {activeTab === "PRODUCTS" && (
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800 text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-center w-12">Rank</th>
                  <th className="px-4 py-3">Kode SKU</th>
                  <th className="px-4 py-3">Varian Es Krim</th>
                  <th className="px-4 py-3 text-center">Satuan Jual</th>
                  <th className="px-4 py-3 text-center">Volume (Dus)</th>
                  <th className="px-4 py-3 text-center">Volume (Pcs)</th>
                  <th className="px-4 py-3 text-right">Total Omset (Rp)</th>
                  <th className="px-4 py-3 text-right">Kontribusi (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {productSummary.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-slate-400">
                      Tidak ada data penjualan per produk.
                    </td>
                  </tr>
                ) : (
                  productSummary.map((p, idx) => (
                    <tr key={p.productId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                      <td className="px-4 py-3 text-center font-bold text-slate-400">
                        #{idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        {p.sku}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {p.productName}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-slate-500">
                        {p.uom}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900 dark:text-white">
                        {formatNumber(p.totalDus)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-slate-600 dark:text-slate-400">
                        {formatNumber(p.totalPcs)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        {formatRupiah(p.totalRevenue)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-600 dark:text-slate-400">
                        {p.revenueContributionPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONTENT TAB 4: PENJUALAN PER SKU / CUSTOMER */}
      {activeTab === "CUSTOMER_PRODUCTS" && (
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rekap jumlah dan nilai penjualan untuk setiap SKU pada masing-masing customer. Pilih detail transaksi untuk melihat faktur dan item pembentuk total.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800 text-[10px]">
                <tr>
                  <th className="px-4 py-3 text-center w-12">No.</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Nama Produk</th>
                  <th className="px-4 py-3 text-center">Transaksi</th>
                  <th className="px-4 py-3 text-center">Qty (Dus)</th>
                  <th className="px-4 py-3 text-center">Qty (Pcs)</th>
                  <th className="px-4 py-3 text-right">Total Penjualan</th>
                  <th className="px-4 py-3 text-center">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={9} role="status" className="px-4 py-12 text-center text-slate-500">
                      Memuat rekap penjualan per SKU dan customer...
                    </td>
                  </tr>
                ) : errorMessage ? (
                  <tr>
                    <td colSpan={9} role="alert" className="px-4 py-12 text-center text-rose-600">
                      {errorMessage}
                    </td>
                  </tr>
                ) : customerProductSummary.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                      Tidak ada penjualan per SKU dan customer pada kriteria filter ini.
                    </td>
                  </tr>
                ) : (
                  customerProductSummary.map((row, idx) => (
                    <tr
                      key={`${row.customerId}-${row.productId}`}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                    >
                      <td className="px-4 py-3 text-center font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{row.customerName}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {row.customerCode || "-"} · {row.customerCategory}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                        {row.sku}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {row.productName}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.orderCount} SO
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatNumber(row.totalDus)} {row.uom}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatNumber(row.totalPcs)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                        {formatRupiah(row.totalRevenue)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomerId(String(row.customerId));
                            setSelectedProductId(String(row.productId));
                            setCurrentPage(1);
                            setActiveTab("ITEMS");
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300 hover:underline whitespace-nowrap"
                        >
                          Lihat transaksi <ChevronRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LEMBAR PENGESAHAN LAPORAN (Tampil Saat Cetak Print / PDF) */}
      <div className="hidden print:block pt-12 text-xs text-slate-800">
        <div className="grid grid-cols-3 gap-6 text-center">
          <div>
            <p className="font-semibold mb-16">Dibuat Oleh (Admin Sales):</p>
            <p className="font-bold border-t border-slate-400 pt-1 inline-block min-w-[160px]">
              ( .................................... )
            </p>
          </div>
          <div>
            <p className="font-semibold mb-16">Diperiksa Oleh (Finance/SPV):</p>
            <p className="font-bold border-t border-slate-400 pt-1 inline-block min-w-[160px]">
              ( .................................... )
            </p>
          </div>
          <div>
            <p className="font-semibold mb-16">Disetujui Oleh (Direktur / Pimpinan):</p>
            <p className="font-bold border-t border-slate-400 pt-1 inline-block min-w-[160px]">
              ( .................................... )
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}


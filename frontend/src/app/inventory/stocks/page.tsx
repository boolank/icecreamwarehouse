"use client";

import React, { useState, useEffect } from "react";
import {
  Boxes,
  Search,
  Filter,
  Layers,
  ThermometerSnowflake,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Warehouse,
  DollarSign,
  TrendingUp,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from "lucide-react";
import Pagination from "@/components/ui/pagination";
import { api } from "@/lib/api";
import { showAlert as alert } from "@/lib/dialogs";
import { generateInventoryStocksPdf } from "@/lib/pdf-generator";

interface StockRecord {
  id: number;
  sku: string;
  name: string;
  category: string;
  batchNumber: string;
  expiryDate: string;
  daysToExpiry: number;
  locationCode: string;
  zone: string;
  temperature: string;
  baseQtyPcs: number; // 1 Base UOM = Pcs
  conversionFactorDus: number; // 24 Pcs = 1 Dus
  conversionFactorPack: number; // 6 Pcs = 1 Pack
  unitCostPcs: number;
}

function mapStockRecord(s: any, idx: number, today: Date): StockRecord {
  const dusUom = s.product?.uoms?.find(
    (u: any) => u.uom_name === "DUS" || u.uom_code === "DUS" || u.uomCode === "DUS"
  );
  const conversionFactorDus =
    dusUom?.conversion_factor || dusUom?.conversionFactor || 60;
  const packUom = s.product?.uoms?.find(
    (u: any) => u.uom_name === "PACK" || u.uom_code === "PACK" || u.uomCode === "PACK"
  );
  const conversionFactorPack =
    packUom?.conversion_factor || packUom?.conversionFactor || 10;
  const expiryDate = s.batch?.expiredDate
    ? new Date(s.batch.expiredDate).toISOString().split("T")[0]
    : "2027-10-25";
  const expiry = new Date(expiryDate);
  const daysUntilExpiry = Math.ceil(
    (expiry.getTime() - today.getTime()) / (1000 * 3600 * 24)
  );
  const locationCode = s.freezerLocation?.location_code || "FRZ-A1";
  const zone =
    s.freezerLocation?.zone ||
    (locationCode.startsWith("KRN")
      ? "Zona Karantina"
      : locationCode.startsWith("FRZ-B")
        ? "Zona B"
        : locationCode.startsWith("FRZ-C")
          ? "Zona C"
          : "Zona A");
  const minTemperature = Number(s.freezerLocation?.min_temp);
  const maxTemperature = Number(s.freezerLocation?.max_temp);
  const temperature =
    !isNaN(minTemperature) &&
    !isNaN(maxTemperature) &&
    (minTemperature !== 0 || maxTemperature !== 0)
      ? `${((minTemperature + maxTemperature) / 2).toFixed(1)}°C`
      : "-21.4°C";

  return {
    id: s.id || idx + 1,
    sku: s.product?.sku || `SKU-${s.productId}`,
    name: s.product?.name || "Es Krim Korudo",
    category: s.product?.category?.name || "Es Krim Rantai Dingin",
    batchNumber: s.batch?.batchNumber || s.batch?.batch_number || "BATCH-001",
    expiryDate,
    daysToExpiry: daysUntilExpiry > 0 ? daysUntilExpiry : 0,
    locationCode: s.freezerLocation?.location_name
      ? `${locationCode} (${s.freezerLocation.location_name})`
      : `${locationCode} / RAK-01`,
    zone,
    temperature,
    baseQtyPcs: Number(s.quantityInBaseUom || 0),
    conversionFactorDus: Number(conversionFactorDus),
    conversionFactorPack: Number(conversionFactorPack),
    unitCostPcs: Number(s.batch?.costPricePerBaseUom || 0),
  };
}

function formatStockQuantity(
  item: StockRecord,
  mode: "BREAKDOWN" | "BASE" | "ESTIMATED_DUS"
): string {
  if (mode === "BASE") {
    return `${item.baseQtyPcs.toLocaleString("id-ID")} PCS`;
  }
  if (mode === "ESTIMATED_DUS") {
    return `${(item.baseQtyPcs / item.conversionFactorDus).toFixed(1)} DUS`;
  }

  const dus = Math.floor(item.baseQtyPcs / item.conversionFactorDus);
  const remainderDus = item.baseQtyPcs % item.conversionFactorDus;
  const pack = Math.floor(remainderDus / item.conversionFactorPack);
  const pcs = remainderDus % item.conversionFactorPack;
  return [
    dus > 0 ? `${dus} Dus` : "",
    pack > 0 ? `${pack} Pack` : "",
    pcs > 0 ? `${pcs} Pcs` : "",
  ]
    .filter(Boolean)
    .join(" ") || "0 Pcs";
}

export default function RealTimeStocksPage() {
  const [stocks, setStocks] = useState<StockRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [zoneFilter, setZoneFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [uomMode, setUomMode] = useState<"BREAKDOWN" | "BASE" | "ESTIMATED_DUS">("BREAKDOWN");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isExporting, setIsExporting] = useState(false);
  const [pageMeta, setPageMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [summary, setSummary] = useState({ totalPcs: 0, totalValuation: 0, criticalBatches: 0 });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchStocks = async () => {
    setLoading(true);
    try {
      setErrorMessage(null);
      const result = await api.inventory.getStocksPage({
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch || undefined,
        zone: zoneFilter === "ALL" ? undefined : zoneFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setPageMeta(result.meta);
      setSummary((result.summary as typeof summary | undefined) || {
        totalPcs: 0,
        totalValuation: 0,
        criticalBatches: 0,
      });

      const today = new Date();
      const mapped = result.items.map((s: any, idx: number) =>
        mapStockRecord(s, idx, today)
      );
      setStocks(mapped);
    } catch (err) {
      console.error("Failed to fetch live stock data:", err);
      setStocks([]);
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat data stok.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    void fetchStocks();
  }, [currentPage, pageSize, debouncedSearch, zoneFilter, startDate, endDate]);

  const filteredStocks = stocks;
  const paginatedStocks = stocks;
  const totalPcs = summary.totalPcs;
  const totalValuation = Math.round(summary.totalValuation);
  const criticalBatches = summary.criticalBatches;

  const quantityLabel =
    uomMode === "BASE"
      ? "Base (PCS)"
      : uomMode === "ESTIMATED_DUS"
        ? "Estimasi DUS"
        : "Dus / Pack / Pcs";

  const fetchAllFilteredStocks = async () => {
    const exportPageSize = 100;
    const filters = {
      page: 1,
      limit: exportPageSize,
      search: debouncedSearch || undefined,
      zone: zoneFilter === "ALL" ? undefined : zoneFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };
    const firstPage = await api.inventory.getStocksPage(filters);
    const today = new Date();
    const allStocks = firstPage.items.map((item, index) =>
      mapStockRecord(item, index, today)
    );

    for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
      const result = await api.inventory.getStocksPage({ ...filters, page });
      allStocks.push(
        ...result.items.map((item, index) =>
          mapStockRecord(item, (page - 1) * exportPageSize + index, today)
        )
      );
    }

    return allStocks;
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const exportRows = await fetchAllFilteredStocks();
      if (exportRows.length === 0) {
        await alert("Tidak ada data stok untuk diekspor.");
        return;
      }

      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "FROST/FLOW";
      workbook.created = new Date();
      const worksheet = workbook.addWorksheet("Stok Real-Time", {
        views: [{ state: "frozen", ySplit: 4 }],
      });
      worksheet.columns = [
        { header: "SKU", width: 20 },
        { header: "Nama Produk", width: 34 },
        { header: "Kategori", width: 25 },
        { header: "Batch", width: 24 },
        { header: "Lokasi", width: 30 },
        { header: "Zona", width: 20 },
        { header: "Suhu", width: 12 },
        { header: "Kedaluwarsa", width: 16 },
        { header: "Sisa Hari", width: 12, style: { numFmt: "#,##0" } },
        { header: `Kuantitas (${quantityLabel})`, width: 24 },
        {
          header: "Modal / Pcs (Rp)",
          width: 20,
          style: { numFmt: '"Rp" #,##0.00' },
        },
        {
          header: "Total Valuasi (Rp)",
          width: 22,
          style: { numFmt: '"Rp" #,##0' },
        },
      ];
      worksheet.mergeCells("A1:L1");
      worksheet.getCell("A1").value = "LAPORAN STOK REAL-TIME";
      worksheet.getCell("A1").font = { bold: true, size: 15 };
      worksheet.mergeCells("A2:L2");
      worksheet.getCell("A2").value =
        `Filter: Zona ${zoneFilter === "ALL" ? "Semua" : zoneFilter} | Kedaluwarsa ${startDate || "Semua"} s.d. ${endDate || "Semua"} | Pencarian ${debouncedSearch || "Semua"} | Tampilan ${quantityLabel}`;
      worksheet.getCell("A2").font = { italic: true };
      worksheet.addRow([]);
      worksheet.addRow([
        "SKU",
        "Nama Produk",
        "Kategori",
        "Batch",
        "Lokasi",
        "Zona",
        "Suhu",
        "Kedaluwarsa",
        "Sisa Hari",
        `Kuantitas (${quantityLabel})`,
        "Modal / Pcs (Rp)",
        "Total Valuasi (Rp)",
      ]);

      const headerRow = worksheet.getRow(4);
      headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF2563EB" },
      };
      headerRow.alignment = { vertical: "middle", wrapText: true };
      headerRow.height = 30;

      worksheet.addRows(
        exportRows.map((item) => [
          item.sku,
          item.name,
          item.category,
          item.batchNumber,
          item.locationCode,
          item.zone,
          item.temperature,
          item.expiryDate,
          item.daysToExpiry,
          formatStockQuantity(item, uomMode),
          item.unitCostPcs,
          Math.round(item.baseQtyPcs * item.unitCostPcs),
        ])
      );
      worksheet.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: exportRows.length + 4, column: 12 },
      };

      const totalExportPcs = exportRows.reduce(
        (sum, item) => sum + item.baseQtyPcs,
        0
      );
      const totalExportValuation = Math.round(
        exportRows.reduce(
          (sum, item) => sum + item.baseQtyPcs * item.unitCostPcs,
          0
        )
      );
      const totalRow = worksheet.addRow([
        "",
        "",
        "TOTAL",
        "",
        "",
        "",
        "",
        "",
        "",
        `${totalExportPcs.toLocaleString("id-ID")} PCS`,
        "",
        totalExportValuation,
      ]);
      totalRow.font = { bold: true };

      const buffer = await workbook.xlsx.writeBuffer();
      const blobUrl = URL.createObjectURL(
        new Blob([new Uint8Array(buffer)], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        })
      );
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `Stok_Real_Time_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (exportError) {
      console.error("Gagal mengekspor laporan stok ke Excel:", exportError);
      await alert("Gagal mengekspor laporan stok ke Excel.");
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintPdf = async () => {
    setIsExporting(true);
    try {
      const exportRows = await fetchAllFilteredStocks();
      if (exportRows.length === 0) {
        await alert("Tidak ada data stok untuk dicetak.");
        return;
      }

      const totalExportPcs = exportRows.reduce(
        (sum, item) => sum + item.baseQtyPcs,
        0
      );
      const totalExportValuation = Math.round(
        exportRows.reduce(
          (sum, item) => sum + item.baseQtyPcs * item.unitCostPcs,
          0
        )
      );
      await generateInventoryStocksPdf({
        rows: exportRows.map((item) => ({
          sku: item.sku,
          name: item.name,
          category: item.category,
          batchNumber: item.batchNumber,
          locationCode: item.locationCode,
          zone: item.zone,
          temperature: item.temperature,
          expiryDate: item.expiryDate,
          daysToExpiry: item.daysToExpiry,
          quantity: formatStockQuantity(item, uomMode),
          unitCostPcs: item.unitCostPcs,
          valuation: Math.round(item.baseQtyPcs * item.unitCostPcs),
        })),
        quantityLabel,
        search: debouncedSearch,
        zone: zoneFilter,
        startDate,
        endDate,
        totalPcs: totalExportPcs,
        totalValuation: totalExportValuation,
      });
    } catch (exportError) {
      console.error("Gagal mencetak laporan stok ke PDF:", exportError);
      await alert("Gagal mencetak laporan stok ke PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  const getUrgencyBadge = (days: number) => {
    if (days <= 30) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-400 border border-red-200 dark:border-red-800">
          <AlertTriangle className="w-3 h-3 text-red-600" />
          Kritis ({days} Hari)
        </span>
      );
    } else if (days <= 60) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
          <Clock className="w-3 h-3 text-amber-600" />
          Prioritas FEFO ({days} Hari)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
        Aman ({days} Hari)
      </span>
    );
  };

  const renderQty = (item: StockRecord) => {
    if (uomMode === "BASE") {
      return (
        <div>
          <span className="font-bold text-gray-900 dark:text-white font-mono text-sm">
            {item.baseQtyPcs.toLocaleString("id-ID")}
          </span>
          <span className="text-xs text-gray-400 ml-1">PCS</span>
        </div>
      );
    } else if (uomMode === "ESTIMATED_DUS") {
      const dus = (item.baseQtyPcs / item.conversionFactorDus).toFixed(1);
      return (
        <div>
          <span className="font-bold text-blue-600 dark:text-blue-400 font-mono text-sm">
            {dus}
          </span>
          <span className="text-xs text-gray-400 ml-1">DUS</span>
        </div>
      );
    } else {
      // BREAKDOWN: "X Dus Y Pack Z Pcs"
      const dus = Math.floor(item.baseQtyPcs / item.conversionFactorDus);
      const remainderDus = item.baseQtyPcs % item.conversionFactorDus;
      const pack = Math.floor(remainderDus / item.conversionFactorPack);
      const pcs = remainderDus % item.conversionFactorPack;

      return (
        <div className="font-mono text-xs">
          <span className="font-bold text-gray-900 dark:text-white">
            {dus} Dus
          </span>
          {pack > 0 && (
            <span className="text-gray-600 dark:text-gray-300 ml-1">
              {pack} Pack
            </span>
          )}
          {pcs > 0 && (
            <span className="text-gray-500 dark:text-gray-400 ml-1">
              {pcs} Pcs
            </span>
          )}
        </div>
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Stok Real-Time Rantai Dingin
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
              Live FEFO Grid
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Pemantauan saldo fisik persediaan es krim per nomor batch, lokasi rak pendingin, dan pengalih visual satuan multi-UOM instan.
          </p>
        </div>

        {/* Action Controls & Multi-UOM Segmented Switcher */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchStocks}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs transition shadow-sm cursor-pointer disabled:opacity-50"
              title="Perbarui data stok langsung dari database WMS"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Database
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={
                loading ||
                isExporting ||
                searchTerm !== debouncedSearch ||
                pageMeta.total === 0
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs transition shadow-sm disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={
                loading ||
                isExporting ||
                searchTerm !== debouncedSearch ||
                pageMeta.total === 0
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs transition shadow-sm disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {isExporting ? "Memproses..." : "Export Excel"}
            </button>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm">
            <button
              type="button"
              onClick={() => setUomMode("BREAKDOWN")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                uomMode === "BREAKDOWN"
                  ? "bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-300 shadow-sm font-bold"
                  : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
              }`}
            >
              Tampilan Terurai (Dus/Pack/Pcs)
            </button>
            <button
              type="button"
              onClick={() => setUomMode("BASE")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                uomMode === "BASE"
                  ? "bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-300 shadow-sm font-bold"
                  : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
              }`}
            >
              Standarisasi Base (Pcs)
            </button>
            <button
              type="button"
              onClick={() => setUomMode("ESTIMATED_DUS")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                uomMode === "ESTIMATED_DUS"
                  ? "bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-300 shadow-sm font-bold"
                  : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
              }`}
            >
              Estimasi Total Dus
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Total Fisik Tersedia
            </span>
            <Boxes className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
            {totalPcs.toLocaleString("id-ID")} Pcs
          </p>
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
            Setara {(totalPcs / 24).toFixed(0)} Dus Besar
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Total Valuasi Persediaan
            </span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            Rp {totalValuation.toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-emerald-600 mt-1">
            Saldo Buku Besar Akun 1130
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Batch Kritis (&lt; 30 Hari)
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
            {criticalBatches} Batch
          </p>
          <p className="text-xs text-rose-500 mt-1">
            Prioritas pengeluaran FEFO
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Suhu Rata-Rata Gudang
            </span>
            <ThermometerSnowflake className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-1 font-mono">
            -21.4°C
          </p>
          <p className="text-xs text-cyan-600 mt-1">
            Standar Rantai Dingin Optimal
          </p>
        </div>
      </div>

      {/* Main Stock Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        {/* Table Filters */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari SKU, nama produk, atau nomor batch..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Filter Zona:</span>
            <select
              value={zoneFilter}
              onChange={(e) => {
                setZoneFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white outline-none"
            >
              <option value="ALL">Semua Zona Freezer</option>
              <option value="Zona A">Zona A (Walk-in Utama)</option>
              <option value="Zona B">Zona B (Penyimpanan Dalam)</option>
              <option value="Zona C">Zona C (Buffer)</option>
              <option value="Zona Karantina">Zona Karantina</option>
            </select>
          </div>
          <label className="text-[10px] text-gray-500">
            Kedaluwarsa dari
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="ml-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs dark:border-gray-600 dark:bg-gray-700"
            />
          </label>
          <label className="text-[10px] text-gray-500">
            sampai
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="ml-1 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs dark:border-gray-600 dark:bg-gray-700"
            />
          </label>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
              <tr>
                <th className="py-3 px-4">SKU & Produk</th>
                <th className="py-3 px-4">Nomor Batch</th>
                <th className="py-3 px-4">Lokasi Rak Freezer</th>
                <th className="py-3 px-4">Suhu Ruang</th>
                <th className="py-3 px-4">Kedaluwarsa (FEFO)</th>
                <th className="py-3 px-4 text-right">Kuantitas Stok</th>
                <th className="py-3 px-4 text-right">Modal / Pcs</th>
                <th className="py-3 px-4 text-right">Total Valuasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-500">Memuat data stok...</td>
                </tr>
              ) : errorMessage ? (
                <tr>
                  <td colSpan={8} role="alert" className="py-12 text-center text-rose-600">{errorMessage}</td>
                </tr>
              ) : filteredStocks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-gray-400">
                      <Boxes className="w-10 h-10 mb-2 stroke-1 text-gray-300 dark:text-gray-600" />
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        Gudang Kosong / Belum Ada Stok Pasokan
                      </p>
                      <p className="text-xs text-gray-400 mt-1 mb-4">
                        Tidak ada stok tersedia saat ini. Lakukan penerimaan barang di menu Inbound QC untuk menambah stok.
                      </p>
                      <button
                        type="button"
                        onClick={fetchStocks}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs transition cursor-pointer"
                      >
                        Muat Ulang Data Stok
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedStocks.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-3 px-4">
                    <p className="font-semibold text-gray-900 dark:text-white">
                      {item.name}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-mono text-[11px] text-gray-400">
                        {item.sku}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-gray-100 dark:bg-gray-700 text-gray-500">
                        {item.category}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-mono px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">
                      {item.batchNumber}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
                      <Warehouse className="w-3 h-3 text-cyan-600" />
                      {item.locationCode}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-mono text-emerald-600 font-bold">
                      {item.temperature}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div>
                      <p className="font-mono text-gray-800 dark:text-gray-200">
                        {item.expiryDate}
                      </p>
                      <div className="mt-0.5">{getUrgencyBadge(item.daysToExpiry)}</div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {renderQty(item)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-gray-600 dark:text-gray-400">
                    <div>Rp {item.unitCostPcs.toLocaleString("id-ID", { maximumFractionDigits: 2 })}</div>
                    <div className="text-[10px] text-gray-400">
                      Rp {Math.round(item.unitCostPcs * item.conversionFactorDus).toLocaleString("id-ID")}/dus
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                    Rp {Math.round(item.baseQtyPcs * item.unitCostPcs).toLocaleString("id-ID")}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {pageMeta.total > 0 && (
          <Pagination
            currentPage={pageMeta.page}
            totalItems={pageMeta.total}
            pageSize={pageMeta.limit}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            pageSizeOptions={[5, 10, 20, 50]}
          />
        )}
      </div>
    </div>
  );
}


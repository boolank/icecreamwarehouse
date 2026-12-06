"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  Layers,
  Search,
  Filter,
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  Package,
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw,
  Warehouse,
  ThermometerSnowflake,
  Database,
} from "lucide-react";
import Pagination from "@/components/ui/pagination";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { COMPANY_INFO } from "@/lib/company";

interface StockMutationRecord {
  id: number;
  productCode: string;
  productName: string;
  batchNumber: string;
  expiredDate: string;
  locationCode: string;
  initialStockDus: number;
  initialStockPcs: number;
  inflowDus: number;
  inflowPcs: number;
  inflowDesc: string;
  outflowDus: number;
  outflowPcs: number;
  outflowDesc: string;
  endingStockDus: number;
  endingStockPcs: number;
  hppPerPcs: number;
  endingValuation: number;
}

const DEMO_MUTATION_RECORDS: StockMutationRecord[] = [
  {
    id: 1,
    productCode: "MIA-BLU-60",
    productName: "Blueberry Ice 60/114 (Miami)",
    batchNumber: "B-IVH-BLU-1026",
    expiredDate: "2027-10-25",
    locationCode: "FRZ-A/RAK-01",
    initialStockDus: 0,
    initialStockPcs: 0,
    inflowDus: 25,
    inflowPcs: 1500,
    inflowDesc: "Penerimaan PO-DIS10114 (Inbound QC)",
    outflowDus: 0,
    outflowPcs: 0,
    outflowDesc: "-",
    endingStockDus: 25,
    endingStockPcs: 1500,
    hppPerPcs: 1081,
    endingValuation: 1621625,
  },
  {
    id: 2,
    productCode: "MIA-CRN-40",
    productName: "Choco Corn 40/140 (Miami)",
    batchNumber: "B-IVH-CRN-1026",
    expiredDate: "2027-10-26",
    locationCode: "FRZ-A/RAK-02",
    initialStockDus: 0,
    initialStockPcs: 0,
    inflowDus: 75,
    inflowPcs: 3000,
    inflowDesc: "Penerimaan PO-DIS10114 (Inbound QC)",
    outflowDus: 0,
    outflowPcs: 0,
    outflowDesc: "-",
    endingStockDus: 75,
    endingStockPcs: 3000,
    hppPerPcs: 1441,
    endingValuation: 4324350,
  },
  {
    id: 3,
    productCode: "MIA-DUR-60",
    productName: "King Durian 60 (Miami - Kritis FEFO)",
    batchNumber: "B-IVH-DUR-1026",
    expiredDate: "2026-11-20",
    locationCode: "FRZ-A/RAK-03",
    initialStockDus: 0,
    initialStockPcs: 0,
    inflowDus: 25,
    inflowPcs: 1500,
    inflowDesc: "Penerimaan PO-DIS10114 (Inbound QC)",
    outflowDus: 0,
    outflowPcs: 0,
    outflowDesc: "-",
    endingStockDus: 25,
    endingStockPcs: 1500,
    hppPerPcs: 991,
    endingValuation: 1486500,
  },
];

export default function StockMutationPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [locationFilter, setLocationFilter] = useState("ALL");
  const [uomMode, setUomMode] = useState<"MULTI" | "BASE">("MULTI");
  const [liveRecords, setLiveRecords] = useState<StockMutationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isExporting, setIsExporting] = useState(false);

  const fetchStockMutation = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await api.accounting.getStockMovementOrThrow();
      const items = Array.isArray(result) ? result : result?.items || result?.data;
      if (!Array.isArray(items)) throw new Error("Respons mutasi stok tidak valid.");
      setLiveRecords(items);
    } catch (e) {
      console.error("Failed fetching stock mutation:", e);
      setLiveRecords([]);
      setLoadError("Gagal memuat laporan mutasi stok dari database.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStockMutation();
  }, []);

  const records: StockMutationRecord[] = liveRecords;
  const locationOptions = Array.from(
    new Set(records.map((record) => record.locationCode).filter(Boolean)),
  ).sort();

  const filteredRecords = records.filter((r) => {
    const matchesSearch =
      r.productCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.batchNumber.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLoc = locationFilter === "ALL" || r.locationCode === locationFilter;
    return matchesSearch && matchesLoc;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedRecords = filteredRecords.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  const totalEndingValuation = filteredRecords.reduce((s, r) => s + r.endingValuation, 0);
  const totalEndingPcs = filteredRecords.reduce((s, r) => s + r.endingStockPcs, 0);
  const exportHeaders = [
    "SKU",
    "Nama Produk",
    "Nomor Batch",
    "Kedaluwarsa",
    "Lokasi",
    "Saldo Awal (Pcs)",
    "Masuk (Pcs)",
    "Rincian Masuk",
    "Keluar (Pcs)",
    "Rincian Keluar",
    "Saldo Akhir (Dus)",
    "Saldo Akhir (Pcs)",
    "HPP per Pcs (Rp)",
    "Valuasi Akhir (Rp)",
  ];
  const exportRows = filteredRecords.map((record) => [
    record.productCode,
    record.productName,
    record.batchNumber,
    record.expiredDate,
    record.locationCode,
    record.initialStockPcs,
    record.inflowPcs,
    record.inflowDesc,
    record.outflowPcs,
    record.outflowDesc,
    record.endingStockDus,
    record.endingStockPcs,
    record.hppPerPcs,
    Math.round(record.endingValuation),
  ]);
  const exportSummaryRow = [
    "TOTAL",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    totalEndingPcs,
    "",
    Math.round(totalEndingValuation),
  ];

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      alert("Tidak ada data mutasi stok untuk diekspor.");
      return;
    }

    const escapeCsvValue = (value: string | number) => {
      let text = String(value);
      if (typeof value === "string" && /^[=+\-@]/.test(text)) {
        text = `'${text}`;
      }
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csvRows = [
      exportHeaders,
      ...exportRows,
      exportSummaryRow,
    ].map((row) => row.map(escapeCsvValue).join(","));
    const csvContent = `\uFEFF${csvRows.join("\r\n")}`;
    const filename = `Laporan_Mutasi_Stok_${new Date().toISOString().slice(0, 10)}.csv`;
    downloadBlob(
      new Blob([csvContent], { type: "text/csv;charset=utf-8;" }),
      filename,
    );
  };

  const handleExportExcel = async () => {
    if (filteredRecords.length === 0) {
      alert("Tidak ada data mutasi stok untuk diekspor.");
      return;
    }

    setIsExporting(true);
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "FROST/FLOW";
      workbook.created = new Date();

      const worksheet = workbook.addWorksheet("Mutasi Stok", {
        views: [{ state: "frozen", ySplit: 1 }],
      });
      worksheet.columns = [
        { header: exportHeaders[0], width: 18 },
        { header: exportHeaders[1], width: 32 },
        { header: exportHeaders[2], width: 22 },
        { header: exportHeaders[3], width: 16 },
        { header: exportHeaders[4], width: 14 },
        { header: exportHeaders[5], width: 18, style: { numFmt: "#,##0" } },
        { header: exportHeaders[6], width: 16, style: { numFmt: "#,##0" } },
        { header: exportHeaders[7], width: 40 },
        { header: exportHeaders[8], width: 16, style: { numFmt: "#,##0" } },
        { header: exportHeaders[9], width: 40 },
        { header: exportHeaders[10], width: 18, style: { numFmt: "#,##0.0" } },
        { header: exportHeaders[11], width: 18, style: { numFmt: "#,##0" } },
        { header: exportHeaders[12], width: 20, style: { numFmt: '"Rp" #,##0.00' } },
        { header: exportHeaders[13], width: 22, style: { numFmt: '"Rp" #,##0' } },
      ];
      worksheet.addRows(exportRows);
      worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: exportRows.length + 1, column: exportHeaders.length },
      };
      worksheet.addRow(exportSummaryRow);

      const headerRow = worksheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF4F46E5" },
      };
      headerRow.alignment = { vertical: "middle", wrapText: true };
      headerRow.height = 30;
      worksheet.getRow(worksheet.rowCount).font = { bold: true };

      const buffer = await workbook.xlsx.writeBuffer();
      const filename = `Laporan_Mutasi_Stok_${new Date().toISOString().slice(0, 10)}.xlsx`;
      downloadBlob(
        new Blob([new Uint8Array(buffer)], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        filename,
      );
    } catch (error) {
      console.error("Gagal mengekspor laporan mutasi stok ke Excel:", error);
      alert("Gagal mengekspor laporan mutasi stok ke Excel.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Kop Cetak Formal */}
      <div className="hidden print:flex items-end justify-between border-b-2 border-slate-900 pb-4 mb-4">
        <CompanyIdentity compact />
        <p className="text-xs text-slate-600 font-bold mt-1">Laporan Mutasi Persediaan & Kartu Stok</p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Laporan Mutasi Persediaan &amp; Kartu Stok
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                  {COMPANY_INFO.name}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Riwayat Arus Masuk, Keluar, Saldo Akhir & Valuasi Stok Es Krim Per Batch FEFO
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchStockMutation}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
            title="Sinkronisasi Data Mutasi Stok dari Database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Sinkron Real
          </button>
          {/* Multi-UOM Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
            <button
              onClick={() => setUomMode("MULTI")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                uomMode === "MULTI"
                  ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                  : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Multi-UOM (Dus)
            </button>
            <button
              onClick={() => setUomMode("BASE")}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                uomMode === "BASE"
                  ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                  : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Base Unit (Pcs)
            </button>
          </div>

          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <Printer className="w-4 h-4" />
            Cetak
          </button>
          <button
            onClick={handleExportCsv}
            disabled={isLoading || filteredRecords.length === 0 || isExporting}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            title="Ekspor seluruh data mutasi yang sedang difilter ke CSV"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            onClick={handleExportExcel}
            disabled={isLoading || filteredRecords.length === 0 || isExporting}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            title="Ekspor seluruh data mutasi yang sedang difilter ke Excel"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {isExporting ? "Menyiapkan..." : "Export Excel"}
          </button>
        </div>
      </div>

      {/* Status Notice Banner */}
      {loadError ? (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">{loadError}</div>
      ) : !isLoading && records.length === 0 ? (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-center justify-between text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <Warehouse className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Belum ada data mutasi stok</strong> untuk ditampilkan dari database.
            </span>
          </div>
        </div>
      ) : null}

      {/* Summary Valuation Card */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/60 rounded-xl text-indigo-600 dark:text-indigo-400">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Total Unit Tersedia
            </p>
            <p className="text-xl font-black font-mono text-slate-900 dark:text-white">
              {totalEndingPcs.toLocaleString("id-ID")}{" "}
              <span className="text-xs font-normal text-slate-500">PCS</span>
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 rounded-xl text-emerald-600 dark:text-emerald-400">
            <Warehouse className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Valuasi Persediaan (COA 1130)
            </p>
            <p className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
              Rp {Math.round(totalEndingValuation).toLocaleString("id-ID")}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
          <div className="p-3 bg-cyan-50 dark:bg-cyan-950/60 rounded-xl text-cyan-600 dark:text-cyan-400">
            <ThermometerSnowflake className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Integritas Cold Chain
            </p>
            <p className="text-sm font-bold text-cyan-700 dark:text-cyan-300">
              Suhu Gudang: -22.4&deg;C (Aman &le; -18&deg;C)
            </p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari SKU, nama produk, batch..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Semua Lokasi Rak / Freezer</option>
              {locationOptions.map((locationCode) => (
                <option key={locationCode} value={locationCode}>
                  {locationCode}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          Formula: <span className="font-semibold text-slate-800 dark:text-slate-200">Awal + Masuk - Keluar = Akhir</span>
        </div>
      </div>

      {/* Main Stock Mutation Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-3">Produk & Batch</th>
                <th className="py-3 px-3 w-28">Lokasi Rak</th>
                <th className="py-3 px-3 w-28 text-right">Saldo Awal</th>
                <th className="py-3 px-3 w-40 text-right">Masuk (Inflow)</th>
                <th className="py-3 px-3 w-40 text-right">Keluar (Outflow)</th>
                <th className="py-3 px-3 w-32 text-right">Saldo Akhir</th>
                <th className="py-3 px-3 w-32 text-right">Valuasi (Rp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr><td colSpan={7} className="py-12 text-center text-slate-500">Memuat mutasi stok dari database...</td></tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Package className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-semibold text-slate-600 dark:text-slate-300">
                      Belum Ada Mutasi Persediaan
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Barang belum masuk ke gudang karena PO-DIS10114 masih berstatus DRAFT (belum diterima di Inbound QC).
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {row.productName}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono text-[10px] text-slate-400">{row.productCode}</span>
                        <span className="text-[10px] text-slate-300 dark:text-slate-700">&bull;</span>
                        <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold">
                          {row.batchNumber}
                        </span>
                        <span className="text-[10px] text-slate-300 dark:text-slate-700">&bull;</span>
                        <span className="text-[10px] text-slate-500">Exp: {row.expiredDate}</span>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.locationCode === "KRN-01"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {row.locationCode}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {uomMode === "MULTI"
                        ? `${row.initialStockDus.toLocaleString("id-ID", { maximumFractionDigits: 1 })} Dus`
                        : `${row.initialStockPcs} Pcs`}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-end gap-1">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        {uomMode === "MULTI"
                          ? `+${row.inflowDus.toLocaleString("id-ID", { maximumFractionDigits: 1 })} Dus`
                          : `+${row.inflowPcs} Pcs`}
                      </div>
                      <p className="text-[10px] text-slate-400 truncate max-w-[150px] ml-auto">
                        {row.inflowDesc}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="font-mono font-bold text-rose-600 dark:text-rose-400 flex items-center justify-end gap-1">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        {uomMode === "MULTI"
                          ? `-${row.outflowDus.toLocaleString("id-ID", { maximumFractionDigits: 1 })} Dus`
                          : `-${row.outflowPcs} Pcs`}
                      </div>
                      <p className="text-[10px] text-slate-400 truncate max-w-[150px] ml-auto">
                        {row.outflowDesc}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-black text-slate-900 dark:text-white tabular-nums">
                      {uomMode === "MULTI"
                        ? `${row.endingStockDus.toLocaleString("id-ID", { maximumFractionDigits: 1 })} Dus (${row.endingStockPcs} Pcs)`
                        : `${row.endingStockPcs} Pcs`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      Rp {Math.round(row.endingValuation).toLocaleString("id-ID")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100/80 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 text-xs font-bold">
                <td colSpan={5} className="py-3.5 px-3 text-slate-900 dark:text-white uppercase tracking-wider text-right">
                  Total Nilai Buku Persediaan Gudang (FEFO):
                </td>
                <td className="py-3.5 px-3 text-right font-mono text-sm text-slate-900 dark:text-white font-black">
                  {totalEndingPcs.toLocaleString("id-ID")} PCS
                </td>
                <td className="py-3.5 px-3 text-right font-mono text-sm text-emerald-600 dark:text-emerald-400 font-black">
                  Rp {Math.round(totalEndingValuation).toLocaleString("id-ID")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Pagination Bar */}
        {filteredRecords.length > 0 && (
          <Pagination
            currentPage={safeCurrentPage}
            totalItems={filteredRecords.length}
            pageSize={pageSize}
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



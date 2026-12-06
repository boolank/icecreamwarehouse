"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  CalendarDays,
  Download,
  FileSpreadsheet,
  Package,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import { showAlert as alert } from "@/lib/dialogs";
import { api, InboundPoItemSummaryRow } from "@/lib/api";
import { generateInboundPoItemReportPdf } from "@/lib/pdf-generator";

interface SupplierOption {
  id: number;
  supplier_code: string;
  name: string;
}

const formatQuantity = (value: number) =>
  value.toLocaleString("id-ID", { maximumFractionDigits: 2 });

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function InboundReportPage() {
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [rows, setRows] = useState<InboundPoItemSummaryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.suppliers
      .getAllOrThrow()
      .then((data) => {
        if (active) setSuppliers(data);
      })
      .catch((loadError) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Gagal memuat daftar supplier."
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      if (startDate && endDate && startDate > endDate) {
        setRows([]);
        setError("Tanggal mulai tidak boleh setelah tanggal akhir.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        const reportRows = await api.inbound.getPoItemSummary({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          supplierId: supplierId ? Number(supplierId) : undefined,
        });
        if (active) setRows(reportRows);
      } catch (loadError) {
        if (active) {
          setRows([]);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Gagal memuat laporan PO dan penerimaan."
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadReport();
    return () => {
      active = false;
    };
  }, [startDate, endDate, supplierId, reloadKey]);

  const selectedSupplier = useMemo(
    () => suppliers.find((supplier) => supplier.id === Number(supplierId)),
    [suppliers, supplierId]
  );
  const supplierLabel = selectedSupplier
    ? `${selectedSupplier.supplier_code} - ${selectedSupplier.name}`
    : "Semua supplier";
  const filteredRows = useMemo(() => {
    const searchTerm = itemSearch.trim().toLocaleLowerCase("id-ID");
    if (!searchTerm) return rows;
    return rows.filter(
      (row) =>
        row.sku.toLocaleLowerCase("id-ID").includes(searchTerm) ||
        row.productName.toLocaleLowerCase("id-ID").includes(searchTerm)
    );
  }, [itemSearch, rows]);
  const totals = useMemo(
    () =>
      filteredRows.reduce(
        (sum, row) => ({
          ordered: sum.ordered + row.orderedQty,
          received: sum.received + row.receivedQty,
          outstanding: sum.outstanding + row.outstandingQty,
        }),
        { ordered: 0, received: 0, outstanding: 0 }
      ),
    [filteredRows]
  );

  const handleExportExcel = async () => {
    if (filteredRows.length === 0) {
      await alert("Tidak ada data laporan untuk diekspor.");
      return;
    }

    setIsExporting(true);
    try {
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "FROST/FLOW";
      workbook.created = new Date();

      const worksheet = workbook.addWorksheet("PO & Penerimaan", {
        views: [{ state: "frozen", ySplit: 4 }],
      });
      worksheet.columns = [
        { header: "Tanggal PO", width: 16 },
        { header: "Supplier", width: 38 },
        { header: "SKU", width: 20 },
        { header: "Nama Produk", width: 36 },
        { header: "UOM", width: 14 },
        { header: "Qty di PO", width: 16, style: { numFmt: "#,##0.##" } },
        { header: "Qty Diterima", width: 18, style: { numFmt: "#,##0.##" } },
        {
          header: "Belum Diterima",
          width: 20,
          style: { numFmt: "#,##0.##" },
        },
      ];
      worksheet.mergeCells("A1:H1");
      worksheet.getCell("A1").value = "LAPORAN ITEM PO DAN PENERIMAAN";
      worksheet.getCell("A1").font = { bold: true, size: 15 };
      worksheet.mergeCells("A2:H2");
      worksheet.getCell("A2").value =
        `Periode tanggal PO: ${startDate || "Semua"} s.d. ${endDate || "Semua"} | ${supplierLabel} | Item/SKU: ${itemSearch.trim() || "Semua"}`;
      worksheet.getCell("A2").font = { italic: true };
      worksheet.addRow([]);
      worksheet.addRow([
        "Tanggal PO",
        "Supplier",
        "SKU",
        "Nama Produk",
        "UOM",
        "Qty di PO",
        "Qty Diterima",
        "Belum Diterima",
      ]);

      const headerRow = worksheet.getRow(4);
      headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF4F46E5" },
      };
      headerRow.alignment = { vertical: "middle", wrapText: true };
      headerRow.height = 28;

      worksheet.addRows(
        filteredRows.map((row) => [
          row.orderDate,
          row.supplierName,
          row.sku,
          row.productName,
          row.uom,
          row.orderedQty,
          row.receivedQty,
          row.outstandingQty,
        ])
      );
      worksheet.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: filteredRows.length + 4, column: 8 },
      };
      const summaryRow = worksheet.addRow([
        "",
        "TOTAL",
        "",
        "",
        "",
        totals.ordered,
        totals.received,
        totals.outstanding,
      ]);
      summaryRow.font = { bold: true };

      const buffer = await workbook.xlsx.writeBuffer();
      downloadBlob(
        new Blob([new Uint8Array(buffer)], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `Laporan_PO_Penerimaan_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (exportError) {
      console.error("Gagal mengekspor laporan PO dan penerimaan:", exportError);
      await alert("Gagal mengekspor laporan PO dan penerimaan ke Excel.");
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintPdf = async () => {
    if (filteredRows.length === 0) {
      await alert("Tidak ada data laporan untuk dicetak.");
      return;
    }

    try {
      await generateInboundPoItemReportPdf({
        rows: filteredRows.map((row) => ({
          orderDate: row.orderDate,
          supplierName: row.supplierName,
          sku: row.sku,
          productName: row.productName,
          uom: row.uom,
          orderedQty: row.orderedQty,
          receivedQty: row.receivedQty,
          outstandingQty: row.outstandingQty,
        })),
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        supplierName: supplierLabel,
        itemSearch: itemSearch.trim(),
      });
    } catch (exportError) {
      console.error("Gagal membuat PDF laporan PO dan penerimaan:", exportError);
      await alert("Gagal membuat PDF laporan PO dan penerimaan.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Package className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Laporan PO &amp; Penerimaan
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Rekap kuantitas SKU yang dipesan dan diterima per supplier dan
            tanggal PO. PO draf dan batal tidak disertakan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={isLoading || filteredRows.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Cetak PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isLoading || isExporting || filteredRows.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {isExporting ? (
              <Download className="h-4 w-4 animate-pulse" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            {isExporting ? "Mengekspor..." : "Export Excel"}
          </button>
        </div>
      </div>

      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-1.5 text-sm">
          <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
            <Building2 className="h-4 w-4 text-slate-400" />
            Supplier
          </span>
          <select
            value={supplierId}
            onChange={(event) => setSupplierId(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Semua supplier</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.supplier_code} - {supplier.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
            <CalendarDays className="h-4 w-4 text-slate-400" />
            Dari tanggal PO
          </span>
          <input
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(event) => setStartDate(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
            <Search className="h-4 w-4 text-slate-400" />
            Item / SKU
          </span>
          <input
            type="search"
            value={itemSearch}
            onChange={(event) => setItemSearch(event.target.value)}
            placeholder="Cari SKU atau nama produk..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
            <CalendarDays className="h-4 w-4 text-slate-400" />
            Sampai tanggal PO
          </span>
          <input
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Total Qty di PO", value: totals.ordered, color: "text-indigo-600" },
          { label: "Total Qty Diterima", value: totals.received, color: "text-emerald-600" },
          { label: "Belum Diterima", value: totals.outstanding, color: "text-amber-600" },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-sm text-slate-500">{item.label}</p>
            <p className={`mt-2 text-2xl font-bold ${item.color}`}>
              {formatQuantity(item.value)}
            </p>
          </div>
        ))}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">
              Rincian SKU per Supplier dan Tanggal PO
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Kuantitas dijumlahkan dalam UOM yang tercantum pada PO.
            </p>
          </div>
          <span className="text-sm text-slate-500">
            {isLoading ? "Memuat..." : `${filteredRows.length} baris`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3">Tanggal PO</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Nama Produk</th>
                <th className="px-4 py-3">UOM</th>
                <th className="px-4 py-3 text-right">Qty di PO</th>
                <th className="px-4 py-3 text-right">Qty Diterima</th>
                <th className="px-4 py-3 text-right">Belum Diterima</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    Memuat laporan...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    {error
                      ? "Laporan belum dapat dimuat."
                      : "Tidak ada data untuk filter ini."}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={`${row.orderDate}-${row.supplierId}-${row.sku}-${row.uom}`}
                    className="text-slate-700 dark:text-slate-200"
                  >
                    <td className="whitespace-nowrap px-4 py-3">{row.orderDate}</td>
                    <td className="min-w-52 px-4 py-3">
                      <div className="font-medium">{row.supplierName}</div>
                      <div className="text-xs text-slate-500">{row.supplierCode}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold">
                      {row.sku}
                    </td>
                    <td className="min-w-48 px-4 py-3">{row.productName}</td>
                    <td className="px-4 py-3">{row.uom}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatQuantity(row.orderedQty)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-600 tabular-nums">
                      {formatQuantity(row.receivedQty)}
                    </td>
                    <td className="px-4 py-3 text-right text-amber-600 tabular-nums">
                      {formatQuantity(row.outstandingQty)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredRows.length > 0 && !isLoading && (
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                <tr>
                  <td colSpan={5} className="px-4 py-3">
                    TOTAL
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatQuantity(totals.ordered)}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-600 tabular-nums">
                    {formatQuantity(totals.received)}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-600 tabular-nums">
                    {formatQuantity(totals.outstanding)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}

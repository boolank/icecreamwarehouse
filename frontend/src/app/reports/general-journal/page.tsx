"use client";

import React, { useState, useEffect } from "react";
import {
  FileText,
  Search,
  Filter,
  Calendar,
  Scale,
  CheckCircle2,
  Download,
  Printer,
  ChevronDown,
} from "lucide-react";
import { api } from "@/lib/api";
import { generateGeneralJournalPdf } from "@/lib/pdf-generator";
import Pagination from "@/components/ui/pagination";

interface JournalLineItem {
  id: number;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
}

interface JournalEntryRecord {
  id: number;
  entryNumber: string;
  entryDate: string;
  referenceType: string;
  referenceCode: string;
  description: string;
  lines: JournalLineItem[];
}

export default function GeneralJournalPage() {
  const [entries, setEntries] = useState<JournalEntryRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [refFilter, setRefFilter] = useState("ALL");
  const startDate = "";
  const endDate = "";
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalEntries, setTotalEntries] = useState(0);
  const [summary, setSummary] = useState({ totalDebit: 0, totalCredit: 0 });

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const result = await api.accounting.getGeneralJournalPage({
          page: currentPage,
          limit: pageSize,
          search: searchTerm.trim() || undefined,
          referenceType: refFilter === "ALL" ? undefined : refFilter,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        });
        if (!active) return;
        const mapped: JournalEntryRecord[] = result.items.map((e: any) => ({
          id: e.id,
          entryNumber: e.entry_number || e.entryNumber || `JV-${e.id}`,
          entryDate: String(e.transaction_date || e.transactionDate || e.entry_date || e.entryDate || "").substring(0, 10),
          referenceType: e.reference_type || e.referenceType || "MANUAL",
          referenceCode: e.reference_code || e.referenceCode || "-",
          description: e.description || "",
          lines: (e.lines || []).map((l: any, idx: number) => ({
            id: Number(l.id || idx + 1),
            accountCode: l.account?.account_code || l.accountCode || "",
            accountName: l.account?.account_name || l.accountName || "",
            description: l.description || "",
            debit: Number(l.debitAmount ?? l.debit ?? 0),
            credit: Number(l.creditAmount ?? l.credit ?? 0),
          })),
        }));
        setEntries(mapped);
        setTotalEntries(result.meta.total);
        const totals = result.summary as { totalDebit?: number; totalCredit?: number } | undefined;
        setSummary({
          totalDebit: Number(totals?.totalDebit || 0),
          totalCredit: Number(totals?.totalCredit || 0),
        });
      } catch (error) {
        if (!active) return;
        console.error("Gagal memuat jurnal umum:", error);
        setEntries([]);
        setTotalEntries(0);
        setSummary({ totalDebit: 0, totalCredit: 0 });
        setLoadError("Gagal memuat jurnal umum dari database.");
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [currentPage, pageSize, searchTerm, refFilter, startDate, endDate, refreshKey]);

  const filtered = entries;
  const grandTotalDebit = summary.totalDebit;
  const grandTotalCredit = summary.totalCredit;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Jurnal Umum (General Journal)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
              Double-Entry Balanced
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Buku catatan kronologis seluruh ayat jurnal akuntansi terotomasi dari transaksi gudang, pengadaan, penjualan, dan penyesuaian susut.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-400 font-medium text-xs transition cursor-pointer disabled:opacity-50"
            title="Muat ulang jurnal dari database"
          >
            {loading ? "Memuat..." : "Segarkan Jurnal"}
          </button>
          <button
            type="button"
            onClick={async () => {
              const flatRows: any[] = [];
              filtered.forEach((e) => {
                (e.lines || []).forEach((l) => {
                  flatRows.push({
                    date: e.entryDate,
                    refNumber: e.entryNumber || e.referenceCode || "",
                    description: l.description || e.description || "",
                    accountCode: l.accountCode || "",
                    accountName: l.accountName || "",
                    debit: Number(l.debit || 0),
                    credit: Number(l.credit || 0),
                  });
                });
              });
              await generateGeneralJournalPdf({
                periodLabel: "Semua Ayat Jurnal Terfilter",
                entries: flatRows,
              });
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition cursor-pointer"
            title="Download Jurnal Umum Resmi PDF"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Jurnal (PDF)</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari No. Bukti, Ref, atau Keterangan..."
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">Jenis Transaksi:</span>
          <select
            value={refFilter}
            onChange={(e) => {
              setRefFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white outline-none"
          >
            <option value="ALL">Semua Transaksi</option>
            <option value="INBOUND">Penerimaan Pasokan (PO)</option>
            <option value="SUPPLIER_BONUS">Alokasi Biaya Bonus Supplier</option>
            <option value="OUTBOUND_REV">Penjualan (Sales Order)</option>
            <option value="OUTBOUND_COGS">Beban Pokok Penjualan (HPP)</option>
            <option value="SPOILAGE_WRITEOFF">Pemusnahan (Spoilage)</option>
            <option value="OPNAME_ADJUSTMENT">Penyesuaian Opname</option>
          </select>
        </div>
      </div>

      {/* Journal Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
              <tr>
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">No. Bukti & Referensi</th>
                <th className="py-3 px-4">Kode Akun</th>
                <th className="py-3 px-4">Nama Akun & Keterangan</th>
                <th className="py-3 px-4 text-right">Debit (Rp)</th>
                <th className="py-3 px-4 text-right">Kredit (Rp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {loading ? (
                <tr><td colSpan={6} className="py-12 text-center text-gray-500">Memuat jurnal dari database...</td></tr>
              ) : loadError ? (
                <tr><td colSpan={6} role="alert" className="py-12 text-center text-rose-500">{loadError}</td></tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-gray-400">
                      <FileText className="w-10 h-10 mb-2 stroke-1 text-gray-300 dark:text-gray-600" />
                      <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        Belum Ada Ayat Jurnal Umum
                      </p>
                      <p className="text-xs text-gray-400 mt-1 mb-4">
                        Buku jurnal bersih untuk memverifikasi otomatisasi pembukuan dari transaksi alur bisnis nyata.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                <React.Fragment key={entry.id}>
                  {entry.lines.map((line, idx) => (
                    <tr
                      key={line.id}
                      className={
                        idx === 0
                          ? "bg-gray-50/40 dark:bg-gray-750/30 font-medium"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      }
                    >
                      <td className="py-2.5 px-4 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                        {idx === 0 ? entry.entryDate : ""}
                      </td>
                      <td className="py-2.5 px-4 font-mono">
                        {idx === 0 ? (
                          <div>
                            <span className="font-bold text-blue-600 dark:text-blue-400">
                              {entry.entryNumber}
                            </span>
                            <p className="text-[10px] text-gray-400">
                              Ref: {entry.referenceCode}
                            </p>
                          </div>
                        ) : (
                          ""
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-gray-700 dark:text-gray-300">
                        {line.accountCode}
                      </td>
                      <td
                        className={`py-2.5 px-4 ${
                          line.credit > 0 ? "pl-8 text-gray-600 dark:text-gray-400" : "text-gray-900 dark:text-white"
                        }`}
                      >
                        <p className="font-semibold">{line.accountName}</p>
                        <p className="text-[11px] text-gray-400 font-normal">
                          {line.description}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                        {line.debit > 0
                          ? line.debit.toLocaleString("id-ID")
                          : "-"}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                        {line.credit > 0
                          ? line.credit.toLocaleString("id-ID")
                          : "-"}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              )))}
            </tbody>
            {/* Grand Total Footer */}
            <tfoot className="bg-gray-100 dark:bg-gray-750 font-bold border-t-2 border-gray-300 dark:border-gray-600">
              <tr>
                <td colSpan={4} className="py-3 px-4 text-right uppercase text-xs">
                  Total Saldo Jurnal (Balance Check):
                </td>
                <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  Rp {grandTotalDebit.toLocaleString("id-ID")}
                </td>
                <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  Rp {grandTotalCredit.toLocaleString("id-ID")}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <Pagination
          currentPage={currentPage}
          totalItems={totalEntries}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          pageSizeOptions={[5, 10, 20, 50]}
        />
      </div>
    </div>
  );
}


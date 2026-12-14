"use client";

import React, { useState, useEffect } from "react";
import {
  CreditCard,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Building2,
  ArrowRight,
  DollarSign,
  Calendar,
  History,
  X,
  FileText,
  Printer,
  ShieldCheck,
  Check,
  Coins,
  Wallet,
  Scale,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Download,
} from "lucide-react";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { generateCustomerReceiptPdf } from "@/lib/pdf-generator";
import Pagination from "@/components/ui/pagination";

interface ReceivableItem {
  id: number;
  soNumber: string;
  customerName: string;
  customerCode?: string;
  orderDate: string;
  dueDate: string;
  paymentType: "CASH" | "CREDIT";
  deliveryStatus: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: "LUNAS" | "PARTIAL" | "BELUM_LUNAS" | "JATUH_TEMPO";
  paymentReference?: string;
  paidAt?: string;
  payments?: Array<{
    id: number;
    paymentNumber: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    referenceNo?: string | null;
  }>;
}

export default function AccountsReceivablePage() {
  const [receivables, setReceivables] = useState<ReceivableItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("Semua");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalReceivableItems, setTotalReceivableItems] = useState(0);
  const [summary, setSummary] = useState({
    totalReceivables: 0,
    totalOutstanding: 0,
    totalPaid: 0,
    totalOverdue: 0,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal Pembayaran
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [selectedReceivable, setSelectedReceivable] = useState<ReceivableItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State
  const [payFormData, setPayFormData] = useState({
    amount: 0,
    paymentDate: new Date().toISOString().split("T")[0],
    paymentMethod: "BANK" as "BANK" | "CASH",
    bankAccountCode: "1-10200", // Bank BCA
    referenceNo: "",
    notes: "",
  });

  // Modal Bukti Kwitansi
  const [receiptVoucher, setReceiptVoucher] = useState<{
    item: ReceivableItem;
    journalNumber?: string;
    paidAmount: number;
    paymentDate: string;
    method: string;
    referenceNo: string;
  } | null>(null);

  const fetchReceivables = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const response = await api.outbound.getSalesOrdersPage({
        page: currentPage,
        limit: pageSize,
        search: searchTerm.trim() || undefined,
        status: selectedStatus === "Semua" ? undefined : selectedStatus,
      });
      const mapped: ReceivableItem[] = response.items.map((so: any) => {
          const total = Number(so.totalAmount || so.subtotal || 0);
          const paid = so.status === "PAID" ? total : Number(so.paidAmount || 0);
          const balance = Math.max(0, total - paid);
          const isPaid = so.status === "PAID" || balance <= 0.01;

          // Hitung estimasi jatuh tempo jika kredit (14 hari)
          const orderD = so.orderDate || new Date().toISOString().split("T")[0];
          const due = so.dueDate || new Date(new Date(orderD).getTime() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
          const isOverdue = !isPaid && new Date(due) < new Date();

          let status: "LUNAS" | "PARTIAL" | "BELUM_LUNAS" | "JATUH_TEMPO" = "BELUM_LUNAS";
          if (isPaid) status = "LUNAS";
          else if (isOverdue) status = "JATUH_TEMPO";
          else if (paid > 0) status = "PARTIAL";

          return {
            id: so.id,
            soNumber: so.soNumber || `SO-${so.id}`,
            customerName: so.customer?.name || "Pelanggan Mitra",
            customerCode: so.customer?.customer_code || "CUST-001",
            orderDate: orderD,
            dueDate: due,
            paymentType: (so.paymentType || "CREDIT") as "CASH" | "CREDIT",
            deliveryStatus: so.status,
            totalAmount: total,
            paidAmount: paid,
            balanceDue: balance,
            status,
            paidAt: isPaid ? so.updatedAt : undefined,
            payments: Array.isArray(so.payments) ? so.payments : [],
          };
        });
      setReceivables(mapped);
      setTotalReceivableItems(response.meta.total);
      const totals = response.summary as (Partial<typeof summary> & { totalAmount?: number }) | undefined;
      setSummary({
        totalReceivables: Number(totals?.totalReceivables || totals?.totalAmount || 0),
        totalOutstanding: Number(totals?.totalOutstanding || 0),
        totalPaid: Number(totals?.totalPaid || 0),
        totalOverdue: Number(totals?.totalOverdue || 0),
      });
    } catch (err: any) {
      console.error("Gagal memuat piutang:", err);
      setErrorMsg("Gagal memuat piutang dari database: " + (err.message || String(err)));
      setReceivables([]);
      setTotalReceivableItems(0);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchReceivables();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [currentPage, pageSize, searchTerm, selectedStatus]);

  const openPaymentModal = (item: ReceivableItem) => {
    setSelectedReceivable(item);
    setPayFormData({
      amount: item.balanceDue,
      paymentDate: new Date().toISOString().split("T")[0],
      paymentMethod: item.paymentType === "CASH" ? "CASH" : "BANK",
      bankAccountCode: item.paymentType === "CASH" ? "1-10100" : "1-10200",
      referenceNo: `TRF-${Date.now().toString().slice(-6)}`,
      notes: `Pelunasan piutang atas faktur ${item.soNumber}`,
    });
    setIsPayModalOpen(true);
  };

  const handleProcessPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceivable) return;
    const amountNum = Number(payFormData.amount);
    if (!amountNum || amountNum <= 0) {
      setErrorMsg("Nominal pembayaran harus lebih besar dari Rp 0.");
      return;
    }
    if (amountNum > selectedReceivable.balanceDue + 0.01) {
      setErrorMsg(
        `Nominal pembayaran (Rp ${amountNum.toLocaleString("id-ID")}) melebihi sisa tagihan (Rp ${selectedReceivable.balanceDue.toLocaleString("id-ID")}).`
      );
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await api.outbound.recordPayment(selectedReceivable.id, {
        paymentDate: payFormData.paymentDate,
        amount: amountNum,
        paymentMethod: payFormData.paymentMethod,
        bankAccountCode: payFormData.bankAccountCode,
        referenceNo: payFormData.referenceNo,
        notes: payFormData.notes,
      });

      setIsPayModalOpen(false);
      setToastMsg(
        res?.message ||
          `Pembayaran Rp ${amountNum.toLocaleString("id-ID")} untuk ${selectedReceivable.soNumber} BERHASIL DICATAT! Jurnal ${res?.journalNumber || ""} telah diposting.`
      );

      // Siapkan Bukti Kwitansi
      setReceiptVoucher({
        item: selectedReceivable,
        journalNumber: res?.journalNumber || "JV-REV-PAY",
        paidAmount: Number(payFormData.amount),
        paymentDate: payFormData.paymentDate,
        method: payFormData.paymentMethod === "BANK" ? "Transfer Bank BCA" : "Kas Tunai (COD)",
        referenceNo: payFormData.referenceNo,
      });

      await fetchReceivables();
    } catch (err: any) {
      console.error("Gagal mencatat pembayaran:", err);
      setErrorMsg("Gagal memproses pembayaran: " + (err.message || String(err)));
    } finally {
      setIsSubmitting(false);
    }
  };

  // KPI Calculations
  const totalReceivables = summary.totalReceivables;
  const totalOutstanding = summary.totalOutstanding;
  const totalPaid = summary.totalPaid;
  const totalOverdue = summary.totalOverdue;
  const filteredItems = receivables;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Buku Pembantu Piutang Usaha & Pelunasan Pelanggan
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
              <CreditCard className="w-3 h-3" /> Akun 1120 (1-10300)
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Pencatatan tagihan faktur es krim, penerimaan kas / transfer bank dari pelanggan, dan otomatisasi jurnal kas masuk (Double-Entry).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchReceivables}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-medium transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Notifications */}
      {toastMsg && (
        <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
          <div>
            <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Penerimaan Pembayaran Berhasil
            </h4>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
              {toastMsg}
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <h4 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
              Terjadi Kesalahan
            </h4>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              {errorMsg}
            </p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Total Tagihan Penjualan
            </span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold font-mono text-gray-900 dark:text-white mt-1">
            Rp {totalReceivables.toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-gray-500 mt-1">{totalReceivableItems} Faktur Penjualan</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Sisa Piutang Berjalan (Outstanding)
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-1">
            Rp {totalOutstanding.toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-amber-500 mt-1">Menunggu Pelunasan Mitra</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Total Pembayaran Diterima (Lunas)
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            Rp {totalPaid.toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-emerald-500 mt-1">Kas Masuk Akun 1111/1112</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Piutang Lewat Jatuh Tempo
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400 mt-1">
            Rp {totalOverdue.toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-rose-500 mt-1">Perlu Follow-up Tim Sales</p>
        </div>
      </div>

      {/* Main Table: Accounts Receivable List */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-sm text-gray-900 dark:text-white">
              Daftar Tagihan & Status Pelunasan Konsumen
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Faktur yang telah dikirim ke pelanggan dapat langsung dicatat pelunasannya saat kas atau bukti transfer diterima.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Cari No. SO, Pelanggan..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white w-48 sm:w-60 focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <Filter className="w-3.5 h-3.5 text-gray-400" />
              <select
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-medium text-xs focus:ring-2 focus:ring-blue-500"
              >
                <option value="Semua">Semua Status</option>
                <option value="BELUM_LUNAS">Belum Lunas</option>
                <option value="LUNAS">Sudah Lunas</option>
                <option value="JATUH_TEMPO">Lewat Jatuh Tempo</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
              <tr>
                <th className="py-3 px-4">No. Faktur SO</th>
                <th className="py-3 px-4">Nama Pelanggan</th>
                <th className="py-3 px-4">Tanggal & Jatuh Tempo</th>
                <th className="py-3 px-4">Syarat Bayar</th>
                <th className="py-3 px-4 text-right">Nilai Tagihan</th>
                <th className="py-3 px-4 text-right">Sisa Piutang</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-500 dark:text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600 mb-2" />
                    Memuat data piutang pelanggan dari database...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-gray-500 dark:text-gray-400">
                    Tidak ada data piutang pelanggan yang ditemukan.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-gray-900 dark:text-white">
                      {item.soNumber}
                      <span className="block text-[10px] text-gray-400 font-sans font-normal">
                        Kirim: {item.deliveryStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {item.customerName}
                      </p>
                      <p className="text-[11px] text-gray-400 font-mono">
                        {item.customerCode}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-gray-900 dark:text-white block font-mono">
                        {item.orderDate}
                      </span>
                      <span className="text-[10px] text-gray-400 block font-mono">
                        Jatuh Tempo: {item.dueDate}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${item.paymentType === "CREDIT"
                          ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200"
                          : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200"
                          }`}
                      >
                        {item.paymentType === "CREDIT" ? "Kredit (TOP 14 Hari)" : "Tunai (C.O.D)"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                      Rp {item.totalAmount.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      <span
                        className={
                          item.status === "LUNAS"
                            ? "text-gray-400"
                            : item.status === "JATUH_TEMPO"
                              ? "text-rose-600"
                              : "text-amber-600"
                        }
                      >
                        Rp {item.balanceDue.toLocaleString("id-ID")}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.status === "LUNAS" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" /> Lunas
                        </span>
                      ) : item.status === "PARTIAL" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300 border border-cyan-300">
                          <Clock className="w-3 h-3" /> Bayar Sebagian
                        </span>
                      ) : item.status === "JATUH_TEMPO" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300">
                          <AlertTriangle className="w-3 h-3" /> Lewat Tempo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300">
                          <Clock className="w-3 h-3" /> Menunggu Bayar
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {item.status !== "LUNAS" ? (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition"
                          title="Input Pembayaran dari Konsumen"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          Catat Bayar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptVoucher({
                              item,
                              journalNumber: "JV-202611-LUNAS",
                              paidAmount: item.totalAmount,
                              paymentDate: item.paidAt ? new Date(item.paidAt).toISOString().split("T")[0] : item.orderDate,
                              method: (item.paymentType as string) === "BANK" ? "Transfer Bank BCA" : "Kas Tunai",
                              referenceNo: "PAID-VERIFIED",
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                        >
                          <Printer className="w-3 h-3" /> Kwitansi
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={currentPage}
          totalItems={totalReceivableItems}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          pageSizeOptions={[5, 10, 20, 50]}
        />
      </div>

      {/* Modal Input Pembayaran Konsumen */}
      {isPayModalOpen && selectedReceivable && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 space-y-4 my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Input Penerimaan Pembayaran Konsumen
                </h3>
              </div>
              <button
                onClick={() => setIsPayModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-sm"
              >
                ✕
              </button>
            </div>

            {/* Ringkasan Tagihan */}
            <div className="p-3 bg-slate-50 dark:bg-gray-750 rounded-lg border border-gray-200 dark:border-gray-700 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500">No. Faktur SO:</span>
                <span className="font-mono font-bold text-gray-900 dark:text-white">
                  {selectedReceivable.soNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Pelanggan:</span>
                <span className="font-semibold text-gray-900 dark:text-white">
                  {selectedReceivable.customerName}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1 border-gray-200 dark:border-gray-600">
                <span className="text-gray-500">Total Tagihan:</span>
                <span className="font-mono font-bold text-gray-900 dark:text-white">
                  Rp {selectedReceivable.totalAmount.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Sudah Dibayar:</span>
                <span className="font-mono font-semibold text-emerald-600">
                  Rp {selectedReceivable.paidAmount.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1 border-gray-200 dark:border-gray-600">
                <span className="text-gray-600 dark:text-gray-300 font-semibold">Sisa Tagihan:</span>
                <span className="font-mono font-bold text-blue-600">
                  Rp {selectedReceivable.balanceDue.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            <form onSubmit={handleProcessPayment} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Tanggal Penerimaan Kas
                  </label>
                  <input
                    type="date"
                    required
                    value={payFormData.paymentDate}
                    onChange={(e) =>
                      setPayFormData({ ...payFormData, paymentDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={payFormData.paymentMethod}
                    onChange={(e) => {
                      const m = e.target.value as "BANK" | "CASH";
                      setPayFormData({
                        ...payFormData,
                        paymentMethod: m,
                        bankAccountCode: m === "BANK" ? "1-10200" : "1-10100",
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="BANK">Transfer Bank (BCA)</option>
                    <option value="CASH">Tunai / Kas (C.O.D)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Akun Rekening Tujuan
                  </label>
                  <select
                    value={payFormData.bankAccountCode}
                    onChange={(e) =>
                      setPayFormData({ ...payFormData, bankAccountCode: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono"
                  >
                    <option value="1-10200">1-10200 Bank BCA (Operasional)</option>
                    <option value="1-10100">1-10100 Kas Operasional Gudang</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                    No. Ref Transfer / Bukti Setor
                  </label>
                  <input
                    type="text"
                    value={payFormData.referenceNo}
                    onChange={(e) =>
                      setPayFormData({ ...payFormData, referenceNo: e.target.value })
                    }
                    placeholder="Contoh: TRF-BCA-98214"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-medium text-gray-700 dark:text-gray-300">
                    Jumlah Pembayaran (Rp)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPayFormData({ ...payFormData, amount: selectedReceivable.balanceDue })
                    }
                    className="text-[11px] text-cyan-600 hover:underline font-medium"
                  >
                    Lunasi Sisa (Rp {selectedReceivable.balanceDue.toLocaleString("id-ID")})
                  </button>
                </div>
                <input
                  type="number"
                  min="1"
                  max={selectedReceivable.balanceDue}
                  required
                  value={payFormData.amount}
                  onChange={(e) =>
                    setPayFormData({ ...payFormData, amount: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm font-bold font-mono rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
                {payFormData.amount > 0 && payFormData.amount < selectedReceivable.balanceDue && (
                  <p className="mt-1 text-[11px] text-cyan-600 dark:text-cyan-400 font-medium">
                    Pembayaran sebagian (cicilan). Sisa piutang setelah bayar:{" "}
                    <span className="font-mono font-bold">
                      Rp {(selectedReceivable.balanceDue - payFormData.amount).toLocaleString("id-ID")}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Catatan Transaksi
                </label>
                <input
                  type="text"
                  value={payFormData.notes}
                  onChange={(e) =>
                    setPayFormData({ ...payFormData, notes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>

              {/* Jurnal Otomatis Preview */}
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg border border-emerald-200 dark:border-emerald-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                  <Scale className="w-3.5 h-3.5" />
                  Ayat Jurnal Kas Masuk Otomatis:
                </div>
                <div className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300 pl-2">
                  <p>(D) {payFormData.bankAccountCode === "1-10200" ? "1-10200 Bank BCA" : "1-10100 Kas Operasional"}: Rp {Number(payFormData.amount).toLocaleString("id-ID")}</p>
                  <p className="pl-4">(K) 1-10300 Piutang Usaha: Rp {Number(payFormData.amount).toLocaleString("id-ID")}</p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium shadow-sm transition"
                >
                  {isSubmitting ? "Memproses..." : "Konfirmasi & Terbitkan Jurnal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Kwitansi Lunas Pelanggan */}
      {receiptVoucher && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start print:p-0 print:bg-white">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 space-y-4 print:border-none print:shadow-none text-gray-900 my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 print:hidden">
              <span className="font-bold text-sm text-gray-700">Bukti Kwitansi Kas Masuk</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await generateCustomerReceiptPdf({
                      soNumber: receiptVoucher.item.soNumber,
                      customerName: receiptVoucher.item.customerName,
                      amount: Number(receiptVoucher.paidAmount || 0),
                      paymentDate: receiptVoucher.paymentDate,
                      paymentMethod: receiptVoucher.method,
                      notes: receiptVoucher.referenceNo,
                    });
                  }}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  title="Download Kwitansi Resmi PDF"
                >
                  <Download className="w-3.5 h-3.5" /> Cetak PDF Resmi
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Browser
                </button>
                <button
                  onClick={() => setReceiptVoucher(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Voucher Body */}
            <div className="border-2 border-gray-800 rounded-xl p-5 space-y-4 bg-white font-sans text-xs">
              <div className="flex justify-between items-start border-b-2 border-gray-800 pb-3">
                <CompanyIdentity compact />
                <div className="text-right">
                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-900 font-extrabold text-xs rounded border border-emerald-300">
                    LUNAS / PAID
                  </span>
                  <p className="text-[10px] font-mono mt-1 text-gray-500">
                    Ref: {receiptVoucher.journalNumber}
                  </p>
                </div>
              </div>

              <div className="text-center py-1">
                <h3 className="font-bold text-sm tracking-widest uppercase">
                  KWITANSI PENERIMAAN PEMBAYARAN
                </h3>
              </div>

              <div className="space-y-2 border-t border-b border-gray-200 py-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Telah Diterima Dari:</span>
                  <span className="font-bold">{receiptVoucher.item.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Untuk Pembayaran:</span>
                  <span className="font-semibold">Pelunasan Faktur {receiptVoucher.item.soNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Tanggal Transaksi:</span>
                  <span className="font-mono">{receiptVoucher.paymentDate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Metode & Referensi:</span>
                  <span className="font-mono">{receiptVoucher.method} ({receiptVoucher.referenceNo})</span>
                </div>
                <div className="flex justify-between text-sm font-bold pt-2 border-t border-gray-300">
                  <span>JUMLAH DITERIMA:</span>
                  <span className="text-emerald-700 font-mono text-base">
                    Rp {receiptVoucher.paidAmount.toLocaleString("id-ID")}
                  </span>
                </div>
              </div>

              <div className="flex justify-between pt-4 text-center">
                <div>
                  <p className="text-[10px] text-gray-500 mb-8">Penyetor / Pelanggan</p>
                  <p className="font-semibold text-xs border-t border-gray-400 pt-1">
                    ( {receiptVoucher.item.customerName} )
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-gray-500 mb-8">Kasir / Finance WMS</p>
                  <p className="font-semibold text-xs border-t border-gray-400 pt-1">
                    ( Bagian Keuangan )
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



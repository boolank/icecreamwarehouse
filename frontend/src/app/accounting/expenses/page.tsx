"use client";
import { showAlert as alert, showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  Wallet,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Truck,
  Wrench,
  Package,
  FileText,
  Calendar,
  CreditCard,
  Building2,
  Printer,
  Eye,
  X,
  Save,
  Check,
  RefreshCw,
  ArrowUpRight,
  Receipt,
  Download,
  Info,
  Clock,
  Send,
  Paperclip,
  Image as ImageIcon,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import { CurrencyInput } from "@/components/ui/currency-input";
import Pagination from "@/components/ui/pagination";
import { generateBkkVoucherPdf, generateExpenseListPdf } from "@/lib/pdf-generator";

interface ExpenseAttachment {
  id: number;
  file_name: string;
  original_name: string;
  file_type: "PDF" | "IMAGE";
  mime_type: string;
  file_extension: string;
  file_size: number;
  sequence_no: number;
}

interface ExpenseItem {
  id: number;
  expense_number: string;
  expense_date: string;
  category_id: number;
  amount: number;
  payment_method: "CASH" | "BANK";
  cash_bank_account_code: string;
  payee: string;
  vehicle_number: string | null;
  freezer_location_id: number | null;
  reference_no: string | null;
  notes: string | null;
  journal_entry_id: number | null;
  status: "CONFIRMED" | "VOID" | "DRAFT";
  created_at: string;
  attachments?: ExpenseAttachment[];
  category?: {
    id: number;
    code: string;
    name: string;
    category_group: string;
    account_code: string;
    account?: {
      account_code: string;
      account_name: string;
    };
  };
  journal_entry?: {
    id: number;
    entry_number: string;
    transaction_date: string;
  };
  freezer_location?: {
    id: number;
    code: string;
    name: string;
  };
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [freezers, setFreezers] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalExpenses, setTotalExpenses] = useState(0);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [selectedMethod, setSelectedMethod] = useState<string>("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modal State
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [showPrintListModal, setShowPrintListModal] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewExpense, setPreviewExpense] = useState<ExpenseItem | null>(null);
  const [activeAttachment, setActiveAttachment] = useState<ExpenseAttachment | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedExpenseForPrint, setSelectedExpenseForPrint] = useState<ExpenseItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    expenseDate: new Date().toISOString().split("T")[0],
    categoryId: 0,
    amount: "",
    paymentMethod: "CASH" as "CASH" | "BANK",
    cashBankAccountCode: "1-10100",
    payee: "",
    vehicleNumber: "",
    freezerLocationId: "",
    referenceNo: "",
    notes: "",
  });

  const fetchData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [expensePage, catList, sumData, frzList] = await Promise.all([
        api.accounting.getExpensesPage({
          page: currentPage,
          limit: pageSize,
          search: searchTerm.trim() || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          categoryId: selectedCategoryId !== "ALL" ? Number(selectedCategoryId) : undefined,
          paymentMethod: selectedMethod !== "ALL" ? selectedMethod : undefined,
        }),
        api.accounting.getExpenseCategoriesOrThrow(),
        api.accounting.getExpenseSummary(),
        api.freezers.getAll(),
      ]);
      setExpenses(expensePage.items);
      setTotalExpenses(expensePage.meta.total);
      setCategories((catList || []).filter((c: any) => c.is_active));
      setSummary(sumData);
      setFreezers(frzList || []);
    } catch (err) {
      console.error("Gagal memuat data pengeluaran:", err);
      setExpenses([]);
      setTotalExpenses(0);
      setLoadError("Gagal memuat pengeluaran dari database. Coba muat ulang.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchData();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [currentPage, pageSize, searchTerm, selectedCategoryId, selectedMethod, startDate, endDate]);

  const openRecordModal = () => {
    const firstCat = categories[0];
    setFormData({
      expenseDate: new Date().toISOString().split("T")[0],
      categoryId: firstCat?.id || 0,
      amount: "",
      paymentMethod: firstCat?.default_payment_method || "CASH",
      cashBankAccountCode: firstCat?.default_payment_method === "BANK" ? "1-10200" : "1-10100",
      payee: "",
      vehicleNumber: "",
      freezerLocationId: "",
      referenceNo: "",
      notes: "",
    });
    setSelectedFiles([]);
    setIsRecordModalOpen(true);
  };

  const detectClientFileType = (file: File): "PDF" | "IMAGE" | null => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (file.type === "application/pdf" || ext === "pdf") return "PDF";
    if (
      ["image/png", "image/jpeg", "image/jpg"].includes(file.type) ||
      ["png", "jpg", "jpeg"].includes(ext)
    ) {
      return "IMAGE";
    }
    return null;
  };

  const handleProofFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const validFiles: File[] = [];
    const rejected: string[] = [];

    Array.from(fileList).forEach((f) => {
      if (detectClientFileType(f)) {
        validFiles.push(f);
      } else {
        rejected.push(f.name);
      }
    });

    if (rejected.length > 0) {
      await alert(
        `Format file tidak didukung (${rejected.join(", ")}). Hanya file PDF, PNG, JPG, atau JPEG yang diperbolehkan.`
      );
    }

    if (validFiles.length > 0) {
      setSelectedFiles((prev) => [...prev, ...validFiles]);
    }
    e.target.value = "";
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const loadAttachmentPreview = async (att: ExpenseAttachment) => {
    setActiveAttachment(att);
    setPreviewLoading(true);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    try {
      const blob = await api.accounting.getExpenseAttachmentBlob(att.id);
      const typedBlob = new Blob([blob], { type: att.mime_type });
      setPreviewBlobUrl(URL.createObjectURL(typedBlob));
    } catch (err) {
      console.error("Gagal memuat bukti pembayaran:", err);
      await alert("Gagal memuat file bukti pembayaran dari server.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const openAttachmentPreviewModal = async (expense: ExpenseItem) => {
    const list = expense.attachments || [];
    if (list.length === 0) return;
    setPreviewExpense(expense);
    await loadAttachmentPreview(list[0]);
  };

  const closeAttachmentPreviewModal = () => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setActiveAttachment(null);
    setPreviewExpense(null);
  };

  const handleCategoryChange = (catId: number) => {
    const cat = categories.find((c) => c.id === catId);
    if (cat) {
      setFormData((prev) => ({
        ...prev,
        categoryId: cat.id,
        paymentMethod: cat.default_payment_method || "CASH",
        cashBankAccountCode: cat.default_payment_method === "BANK" ? "1-10200" : "1-10100",
      }));
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.amount || Number(formData.amount) <= 0) {
      await alert("Masukkan nominal pengeluaran yang valid.");
      return;
    }
    if (selectedFiles.length === 0) {
      await alert("Bukti pembayaran wajib dilampirkan (format PDF, PNG, JPG, atau JPEG).");
      return;
    }
    setSaving(true);
    try {
      const payload = new FormData();
      payload.append("expenseDate", formData.expenseDate);
      payload.append("categoryId", String(Number(formData.categoryId)));
      payload.append("amount", String(Number(formData.amount)));
      payload.append("paymentMethod", formData.paymentMethod);
      payload.append("cashBankAccountCode", formData.cashBankAccountCode);
      payload.append("payee", formData.payee);
      if (formData.vehicleNumber) payload.append("vehicleNumber", formData.vehicleNumber);
      if (formData.freezerLocationId) payload.append("freezerLocationId", String(Number(formData.freezerLocationId)));
      if (formData.referenceNo) payload.append("referenceNo", formData.referenceNo);
      if (formData.notes) payload.append("notes", formData.notes);
      selectedFiles.forEach((file) => payload.append("attachments", file));

      const res = await api.accounting.createExpense(payload);

      setNotification({
        type: "success",
        message: res.message || "Pengeluaran berhasil dicatat & dibukukan ke jurnal umum.",
      });
      setSelectedFiles([]);
      setIsRecordModalOpen(false);
      await fetchData();
    } catch (err: any) {
      setNotification({
        type: "error",
        message: err.response?.data?.message || err.message || "Gagal mencatat pengeluaran.",
      });
    } finally {
      setSaving(false);
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const openPrintVoucher = (expense: ExpenseItem) => {
    setSelectedExpenseForPrint(expense);
    setIsPrintModalOpen(true);
  };

  const handlePostExpense = async (id: number) => {
    if (!await confirm("Posting pengeluaran ini ke Jurnal Umum & Buku Besar sekarang?")) return;
    try {
      const res = await api.accounting.postExpense(id);
      setNotification({
        type: "success",
        message: res?.message || "Pengeluaran berhasil diposting ke Buku Besar!",
      });
      await fetchData();
    } catch (err: any) {
      console.error("Gagal posting pengeluaran:", err);
      setNotification({
        type: "error",
        message: err.response?.data?.message || err.message || "Gagal memposting pengeluaran.",
      });
    }
  };

  const selectedCategoryObj = categories.find((c) => c.id === Number(formData.categoryId));

  const filteredExpenses = expenses;

  const handleExportExpensesCsv = () => {
    if (filteredExpenses.length === 0) {
      alert("Tidak ada data pengeluaran kas untuk diexport!");
      return;
    }
    const headers = [
      "No",
      "No Voucher BKK",
      "Tanggal",
      "Kategori Pos Biaya",
      "Kode Akun",
      "Nama Akun Beban",
      "Penerima Dana",
      "Metode Pembayaran",
      "Armada / No Polisi",
      "Freezer / Lokasi",
      "No Referensi",
      "Catatan Keperluan",
      "Jumlah Pengeluaran (Rp)",
      "Status",
    ];

    const rows = filteredExpenses.map((exp, idx) => [
      idx + 1,
      `"${exp.expense_number}"`,
      `"${exp.expense_date}"`,
      `"${exp.category?.name || "Beban Operasional"}"`,
      `"${exp.category?.account_code || ""}"`,
      `"${exp.category?.account?.account_name || ""}"`,
      `"${(exp.payee || "").replace(/"/g, '""')}"`,
      `"${exp.payment_method === "BANK" ? "Transfer Bank" : "Kas Tunai"}"`,
      `"${exp.vehicle_number || "-"}"`,
      `"${exp.freezer_location?.name || "-"}"`,
      `"${exp.reference_no || "-"}"`,
      `"${(exp.notes || "").replace(/"/g, '""')}"`,
      Number(exp.amount) || 0,
      `"${exp.status}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `Daftar_Pengeluaran_Kas_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Toast Notification */}
      {notification && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between transition-all ${
            notification.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
              : "bg-red-500/10 border-red-500/30 text-red-400"
          }`}
        >
          <div className="flex items-center gap-3">
            {notification.type === "success" ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
            <span className="font-medium text-sm">{notification.message}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Beban Operasional & Kas Keluar</h1>
              <p className="text-sm text-slate-400">
                Pencatatan pengeluaran non-PO (listrik cold storage, BBM truk pendingin, servis), cetak Bukti Kas Keluar (BKK), dan otomasi jurnal.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchData}
            className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-emerald-400" : ""}`} />
          </button>
          <button
            onClick={handleExportExpensesCsv}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-850 border border-slate-700/80 text-slate-200 text-xs font-semibold shadow-sm transition cursor-pointer"
            title="Export Rekap Pengeluaran Kas ke CSV"
          >
            <Download className="w-4 h-4 text-emerald-400" /> Export CSV
          </button>
          <button
            onClick={() => setShowPrintListModal(true)}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-850 border border-slate-700/80 text-slate-200 text-xs font-semibold shadow-sm transition cursor-pointer"
            title="Cetak Rekapitulasi Daftar Pengeluaran Kas"
          >
            <Printer className="w-4 h-4 text-indigo-400" /> Cetak Daftar Pengeluaran
          </button>
          <button
            onClick={openRecordModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-medium shadow-lg shadow-emerald-500/20 transition-all text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Catat Kas Keluar
          </button>
        </div>
      </div>

      {/* KPI Cards Ringkasan Beban */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Kas Keluar (Bulan Ini)</span>
            <Receipt className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">
            Rp {(summary?.totalExpense || 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1">{summary?.totalCount || 0} Transaksi Kas Keluar Terkonfirmasi</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Listrik & Energi Cold Storage</span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-400 mt-2">
            Rp {(summary?.coldStorageEnergy || 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1">Tagihan PLN & Solar Genset Cold Storage</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Logistik & BBM Armada</span>
            <Truck className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-blue-400 mt-2">
            Rp {(summary?.logisticsFleet || 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1">BBM Solar Truk Pendingin, Tol & Parkir</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Servis & Pemeliharaan</span>
            <Wrench className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-purple-400 mt-2">
            Rp {(summary?.maintenance || 0).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-slate-500 mt-1">Servis Kompresor, Freon, & Freezer Mitra</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari No. BKK, penerima, struk..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition"
            />
          </div>

          <div>
            <select
              value={selectedCategoryId}
              onChange={(e) => {
                setSelectedCategoryId(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-emerald-500 transition"
            >
              <option value="ALL">Semua Kategori Pos Biaya</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={selectedMethod}
              onChange={(e) => {
                setSelectedMethod(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-emerald-500 transition"
            >
              <option value="ALL">Semua Metode Pembayaran</option>
              <option value="CASH">Kas Tunai (Kas Kecil)</option>
              <option value="BANK">Transfer Bank (BCA)</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="w-1/2 px-2.5 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-200 focus:outline-none"
              title="Tanggal Mulai"
            />
            <span className="text-slate-500">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="w-1/2 px-2.5 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-200 focus:outline-none"
              title="Tanggal Akhir"
            />
          </div>
        </div>
      </div>

      {/* Table Data Transaksi Kas Keluar */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden shadow-xl backdrop-blur-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400 text-xs uppercase tracking-wider">
                <th className="py-3.5 px-4 font-semibold">No. Voucher BKK</th>
                <th className="py-3.5 px-4 font-semibold">Tanggal</th>
                <th className="py-3.5 px-4 font-semibold">Pos Biaya & Akun Beban</th>
                <th className="py-3.5 px-4 font-semibold">Penerima Dana</th>
                <th className="py-3.5 px-4 font-semibold">Metode / Akun Kas</th>
                <th className="py-3.5 px-4 font-semibold">Jumlah (Rp)</th>
                <th className="py-3.5 px-4 font-semibold">No. Ref & Catatan</th>
                <th className="py-3.5 px-4 font-semibold text-center">Jurnal</th>
                <th className="py-3.5 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-400 mb-2" />
                    Memuat riwayat transaksi kas keluar...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={9} role="alert" className="py-12 text-center text-rose-400">
                    {loadError}
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Wallet className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                    Belum ada riwayat pengeluaran kas operasional. Klik tombol "Catat Kas Keluar" untuk memulai.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-emerald-400">
                      {exp.expense_number}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {new Date(exp.expense_date).toLocaleDateString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-white">{exp.category?.name || "Beban Operasional"}</div>
                      <div className="text-xs text-amber-300 font-mono mt-0.5">
                        {exp.category?.account_code} • {exp.category?.account?.account_name || "Beban"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-medium text-slate-200">{exp.payee}</span>
                      {exp.vehicle_number && (
                        <span className="block text-[11px] text-blue-400">Armada: {exp.vehicle_number}</span>
                      )}
                      {exp.freezer_location && (
                        <span className="block text-[11px] text-purple-400">Freezer: {exp.freezer_location.name}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                          exp.payment_method === "BANK"
                            ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                            : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        }`}
                      >
                        {exp.payment_method === "BANK" ? "Bank BCA (1-10200)" : "Kas Gudang (1-10100)"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-white">
                      Rp {Number(exp.amount).toLocaleString("id-ID")}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400 max-w-[200px]">
                      {exp.reference_no && (
                        <div className="font-mono text-slate-300">Ref: {exp.reference_no}</div>
                      )}
                      <div className="truncate">{exp.notes || "-"}</div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {exp.status === "DRAFT" || !exp.journal_entry ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          <Clock className="w-3 h-3" /> DRAFT
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <Check className="w-3 h-3" /> {exp.journal_entry?.entry_number || "POSTED"}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {exp.status === "DRAFT" && (
                          <button
                            onClick={() => handlePostExpense(exp.id)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs font-medium border border-amber-500/30 transition cursor-pointer"
                            title="Posting ke Jurnal Umum & Buku Besar"
                          >
                            <Send className="w-3 h-3" /> Posting
                          </button>
                        )}
                        {exp.attachments && exp.attachments.length > 0 && (
                          <button
                            onClick={() => openAttachmentPreviewModal(exp)}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 text-xs font-medium border border-cyan-500/30 transition cursor-pointer"
                            title="Lihat Bukti Pembayaran (PDF / Gambar)"
                          >
                            <Paperclip className="w-3.5 h-3.5" /> Bukti ({exp.attachments.length})
                          </button>
                        )}
                        <button
                          onClick={() => openPrintVoucher(exp)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-xs font-medium border border-slate-700 transition"
                          title="Cetak Bukti Kas Keluar"
                        >
                          <Printer className="w-3.5 h-3.5 text-emerald-400" /> BKK
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={currentPage}
          totalItems={totalExpenses}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          pageSizeOptions={[5, 10, 20, 50]}
        />
      </div>

      {/* Modal Form Catat Kas Keluar */}
      {isRecordModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-400" />
                Catat Pengeluaran Operasional / Kas Keluar
              </h2>
              <button
                onClick={() => setIsRecordModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-6 space-y-4 flex-1 overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Tanggal Transaksi *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.expenseDate}
                    onChange={(e) => setFormData({ ...formData, expenseDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Pos Biaya (Master Expense) *
                  </label>
                  <SearchableSelect
                    options={categories.map((c) => ({
                      value: c.id,
                      label: c.name,
                      sublabel: `${c.category_code} • ${c.account_code}`,
                      badge: c.category_group,
                      data: c,
                    }))}
                    value={formData.categoryId}
                    onChange={(val) => handleCategoryChange(Number(val))}
                    placeholder="-- Pilih Pos Biaya --"
                    searchPlaceholder="Cari nama pos biaya atau kode COA..."
                    className="w-full text-sm"
                  />
                </div>
              </div>

              {/* Informational Box Mapping Jurnal Otomatis */}
              {selectedCategoryObj && (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 flex items-center justify-between">
                  <div>
                    <span className="text-slate-500 block">Jurnal Otomatis (Debit):</span>
                    <span className="font-mono text-amber-300 font-medium">
                      {selectedCategoryObj.account_code} - {selectedCategoryObj.account?.account_name || "Beban Operasional"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block">Kelompok:</span>
                    <span className="text-slate-300 font-medium">{selectedCategoryObj.category_group}</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Jumlah Pengeluaran (Rp) *
                  </label>
                  <CurrencyInput
                    value={Number(formData.amount) || 0}
                    required
                    placeholder="Contoh: 350.000"
                    onChange={(val) => setFormData({ ...formData, amount: String(val) })}
                    className="text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Metode Pembayaran *
                  </label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => {
                      const method = e.target.value as "CASH" | "BANK";
                      setFormData({
                        ...formData,
                        paymentMethod: method,
                        cashBankAccountCode: method === "BANK" ? "1-10200" : "1-10100",
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="CASH">Kas Tunai (Kas Gudang 1-10100)</option>
                    <option value="BANK">Transfer Bank (Bank BCA 1-10200)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Penerima Uang / Rekanan (Payee) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Misal: PLN Persero / SPBU Pertamina 34-401 / Teknisi Service AC"
                  value={formData.payee}
                  onChange={(e) => setFormData({ ...formData, payee: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* Field Tambahan Khusus Armada atau Freezer */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Plat No. Kendaraan {selectedCategoryObj?.requires_vehicle && <span className="text-amber-400">*</span>}
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: B 9241 KRD"
                    value={formData.vehicleNumber}
                    onChange={(e) => setFormData({ ...formData, vehicleNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono focus:border-emerald-500 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Unit / Lokasi Freezer {selectedCategoryObj?.requires_freezer && <span className="text-amber-400">*</span>}
                  </label>
                  <SearchableSelect
                    options={freezers.map((f) => ({
                      value: String(f.id),
                      label: f.name,
                      sublabel: f.code,
                      badge: f.current_temperature_celsius ? `${f.current_temperature_celsius}°C` : undefined,
                    }))}
                    value={formData.freezerLocationId}
                    onChange={(val) => setFormData({ ...formData, freezerLocationId: String(val || "") })}
                    placeholder="-- Pilih Freezer (Opsional) --"
                    searchPlaceholder="Cari nama freezer / kode..."
                    isClearable={true}
                    className="w-full text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    No. Referensi / Struk / Token
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: STR-98124 / Token Listrik"
                    value={formData.referenceNo}
                    onChange={(e) => setFormData({ ...formData, referenceNo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Keterangan Keperluan
                  </label>
                  <input
                    type="text"
                    placeholder="Catatan rincian biaya..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Upload Bukti Pembayaran (Wajib PDF atau Image) */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Bukti Pembayaran (PDF / PNG / JPG / JPEG) <span className="text-rose-400">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Otomatis disimpan sebagai{" "}
                    <span className="font-mono text-emerald-400">
                      {selectedFiles.length > 1 ? "NomorBKK-1, NomorBKK-2..." : "NomorBKK"}
                    </span>
                  </span>
                </div>

                <label className="flex flex-col items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-900/50 cursor-pointer transition">
                  <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
                    <Paperclip className="w-4 h-4 text-emerald-400" />
                    Pilih File Bukti Pembayaran (bisa lebih dari 1 file)
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Hanya format PDF, PNG, JPG, JPEG (Maks. 10 MB per file)
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                    onChange={handleProofFileSelect}
                    className="hidden"
                  />
                </label>

                {selectedFiles.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {selectedFiles.map((file, idx) => {
                      const detected = detectClientFileType(file);
                      const ext = file.name.split(".").pop()?.toLowerCase() || "pdf";
                      const previewTargetName =
                        selectedFiles.length === 1
                          ? `BKK-XXXXXX.${ext}`
                          : `BKK-XXXXXX-${idx + 1}.${ext}`;
                      return (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {detected === "PDF" ? (
                              <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-slate-200 truncate font-medium">{file.name}</div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {detected} • {(file.size / 1024).toFixed(1)} KB →{" "}
                                <span className="text-emerald-400">{previewTargetName}</span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeSelectedFile(idx)}
                            className="p-1 text-slate-400 hover:text-rose-400 transition"
                            title="Hapus file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium shadow-lg shadow-emerald-500/20 transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Membukukan..." : "Konfirmasi & Bukukan Kas Keluar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Bukti Kas Keluar (BKK / Voucher) */}
      {isPrintModalOpen && selectedExpenseForPrint && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl p-8 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <button
              onClick={() => setIsPrintModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 p-1.5 rounded-lg border border-slate-200 transition print:hidden"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header Voucher */}
            <div className="border-b-2 border-slate-900 pb-4 mb-6">
              <div className="flex justify-between items-start">
                <CompanyIdentity compact />
                <div className="text-right">
                  <div className="inline-block border-2 border-slate-900 px-3 py-1 font-bold text-sm tracking-wider uppercase bg-slate-100">
                    BUKTI KAS KELUAR (BKK)
                  </div>
                  <p className="text-xs font-mono font-bold mt-1 text-slate-800">
                    No: {selectedExpenseForPrint.expense_number}
                  </p>
                  <p className="text-xs text-slate-600">
                    Tgl: {new Date(selectedExpenseForPrint.expense_date).toLocaleDateString("id-ID", {
                      day: "2-digit",
                      month: "long",
                      year: "numeric",
                    })}
                  </p>
                </div>
              </div>
            </div>

            {/* Detail Isi Voucher */}
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                <span className="font-semibold text-slate-600">Dibayarkan Kepada:</span>
                <span className="col-span-2 font-bold text-slate-900">{selectedExpenseForPrint.payee}</span>
              </div>

              <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                <span className="font-semibold text-slate-600">Pos Pengeluaran:</span>
                <span className="col-span-2 font-semibold text-slate-900">
                  {selectedExpenseForPrint.category?.name} ({selectedExpenseForPrint.category?.account_code})
                </span>
              </div>

              <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                <span className="font-semibold text-slate-600">Metode / Sumber Dana:</span>
                <span className="col-span-2 text-slate-800 font-medium">
                  {selectedExpenseForPrint.payment_method === "BANK"
                    ? "Transfer Bank BCA (1-10200)"
                    : "Kas Operasional Gudang (1-10100)"}
                </span>
              </div>

              {selectedExpenseForPrint.vehicle_number && (
                <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                  <span className="font-semibold text-slate-600">Kendaraan / Armada:</span>
                  <span className="col-span-2 font-mono font-bold text-blue-800">
                    {selectedExpenseForPrint.vehicle_number}
                  </span>
                </div>
              )}

              {selectedExpenseForPrint.reference_no && (
                <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                  <span className="font-semibold text-slate-600">No. Ref / Struk:</span>
                  <span className="col-span-2 font-mono text-slate-800">
                    {selectedExpenseForPrint.reference_no}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 border-b border-slate-200 py-1.5">
                <span className="font-semibold text-slate-600">Untuk Keperluan:</span>
                <span className="col-span-2 text-slate-800">
                  {selectedExpenseForPrint.notes || selectedExpenseForPrint.category?.name}
                </span>
              </div>

              {/* Total Box */}
              <div className="mt-4 p-4 rounded-xl bg-slate-100 border border-slate-300 flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-500 uppercase block">Jumlah Uang:</span>
                  <span className="text-xl font-black text-slate-900 font-mono">
                    Rp {Number(selectedExpenseForPrint.amount).toLocaleString("id-ID")},-
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-xs font-mono font-semibold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded border border-emerald-300">
                    STATUS: LUNAS & DIBUKUKAN
                  </span>
                </div>
              </div>
            </div>

            {/* Kolom Tanda Tangan */}
            <div className="grid grid-cols-3 gap-6 pt-10 text-center text-xs">
              <div>
                <p className="text-slate-500">Diserahkan Oleh (Kasir),</p>
                <div className="h-16 border-b border-dashed border-slate-400 mt-2"></div>
                <p className="mt-1 font-semibold text-slate-800">( Staf Keuangan )</p>
              </div>
              <div>
                <p className="text-slate-500">Diterima Oleh,</p>
                <div className="h-16 border-b border-dashed border-slate-400 mt-2"></div>
                <p className="mt-1 font-semibold text-slate-800">
                  ( {selectedExpenseForPrint.payee.slice(0, 20)} )
                </p>
              </div>
              <div>
                <p className="text-slate-500">Disetujui Oleh,</p>
                <div className="h-16 border-b border-dashed border-slate-400 mt-2"></div>
                <p className="mt-1 font-semibold text-slate-800">( Manajer Keuangan )</p>
              </div>
            </div>

            {/* Action Bar Modal */}
            <div className="mt-8 pt-4 border-t border-slate-200 flex justify-end gap-3 print:hidden">
              <button
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-sm font-medium transition cursor-pointer"
              >
                Tutup
              </button>
              <button
                onClick={async () => {
                  await generateBkkVoucherPdf({
                    expenseNumber: selectedExpenseForPrint.expense_number,
                    expenseDate: selectedExpenseForPrint.expense_date,
                    categoryName: selectedExpenseForPrint.category?.name || "Beban Operasional",
                    accountCode: selectedExpenseForPrint.category?.account_code || "6-100",
                    accountName: selectedExpenseForPrint.category?.name,
                    payee: selectedExpenseForPrint.payee,
                    paymentMethod: selectedExpenseForPrint.payment_method,
                    amount: Number(selectedExpenseForPrint.amount) || 0,
                    vehicleNumber: selectedExpenseForPrint.vehicle_number,
                    referenceNo: selectedExpenseForPrint.reference_no,
                    notes: selectedExpenseForPrint.notes,
                  });
                }}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-md transition cursor-pointer"
                title="Download / Cetak Dokumen BKK Resmi format A4 Vektor"
              >
                <Download className="w-4 h-4" /> Download / Cetak PDF Resmi
              </button>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Browser
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cetak Rekapitulasi Daftar Pengeluaran Kas */}
      {showPrintListModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-5xl overflow-hidden shadow-2xl p-6 sm:p-8 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <button
              onClick={() => setShowPrintListModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 p-1.5 rounded-lg border border-slate-200 transition print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="overflow-y-auto flex-1 pr-1">
              {/* Header Rekap Pengeluaran */}
              <div className="border-b-2 border-slate-900 pb-4 mb-5">
                <div className="flex justify-between items-start">
                  <CompanyIdentity compact />
                  <div className="text-right">
                    <div className="inline-block border-2 border-slate-900 px-3 py-1 font-black text-sm tracking-wider uppercase bg-slate-100">
                      REKAPITULASI PENGELUARAN KAS & BEBAN OPERASIONAL
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Tanggal Cetak: {new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })}
                    </p>
                    <p className="text-xs text-slate-500">
                      Periode: {startDate || "Awal"} s/d {endDate || "Sekarang"} • Total {filteredExpenses.length} Transaksi
                    </p>
                  </div>
                </div>
              </div>

              {/* Tabel Rekap Pengeluaran */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-5">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-8">NO</th>
                    <th className="p-2 border-r border-slate-300 text-left">NO. VOUCHER BKK</th>
                    <th className="p-2 border-r border-slate-300 text-center">TANGGAL</th>
                    <th className="p-2 border-r border-slate-300 text-left">POS BIAYA & AKUN</th>
                    <th className="p-2 border-r border-slate-300 text-left">DIBAYARKAN KEPADA</th>
                    <th className="p-2 border-r border-slate-300 text-center">METODE</th>
                    <th className="p-2 border-r border-slate-300 text-left">KEPERLUAN / CATATAN</th>
                    <th className="p-2 text-right">JUMLAH (RP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredExpenses.length > 0 ? (
                    filteredExpenses.map((exp, idx) => (
                      <tr key={exp.id} className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-200 text-center font-mono">{idx + 1}</td>
                        <td className="p-2 border-r border-slate-200 font-mono font-bold text-slate-900">{exp.expense_number}</td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono whitespace-nowrap">
                          {new Date(exp.expense_date).toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" })}
                        </td>
                        <td className="p-2 border-r border-slate-200">
                          <p className="font-semibold text-slate-900">{exp.category?.name || "Beban Operasional"}</p>
                          <p className="text-[10px] font-mono text-slate-500">{exp.category?.account_code} - {exp.category?.account?.account_name}</p>
                        </td>
                        <td className="p-2 border-r border-slate-200 font-medium">{exp.payee}</td>
                        <td className="p-2 border-r border-slate-200 text-center font-semibold text-[10px]">
                          {exp.payment_method === "BANK" ? "Transfer Bank" : "Kas Tunai"}
                        </td>
                        <td className="p-2 border-r border-slate-200 text-slate-700">
                          {exp.notes || exp.reference_no || "-"}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">
                          Rp {Number(exp.amount).toLocaleString("id-ID")}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="p-4 text-center text-slate-400">
                        Tidak ada riwayat pengeluaran kas untuk kriteria filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <td colSpan={7} className="p-2.5 text-right border-r border-slate-300 text-slate-900 uppercase">
                      TOTAL PENGELUARAN KAS OPERASIONAL:
                    </td>
                    <td className="p-2.5 text-right font-mono font-black text-slate-900 text-sm">
                      Rp {filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0).toLocaleString("id-ID")}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Lembar Tanda Tangan */}
              <div className="grid grid-cols-3 gap-6 text-center text-xs pt-4 border-t border-slate-200">
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Dibuat Oleh (Kasir),</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Staf Keuangan / Kasir</p>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Diperiksa Oleh,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Supervisor Akuntansi</p>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Disetujui Oleh,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Manajer Keuangan / Direktur</p>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex justify-end gap-3 print:hidden shrink-0">
              <button
                onClick={() => setShowPrintListModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                onClick={async () => {
                  await generateExpenseListPdf(
                    filteredExpenses.map((exp) => ({
                      expenseNumber: exp.expense_number,
                      expenseDate: exp.expense_date,
                      categoryName: exp.category?.name || "Beban Operasional",
                      accountCode: exp.category?.account_code || "6-100",
                      accountName: exp.category?.name,
                      payee: exp.payee,
                      paymentMethod: exp.payment_method,
                      amount: Number(exp.amount) || 0,
                      notes: exp.notes,
                    })),
                    `${startDate || "Awal"} s/d ${endDate || "Sekarang"}`
                  );
                }}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer transition"
                title="Download / Cetak Dokumen Rekapitulasi Kas Resmi format A4 Vektor"
              >
                <Download className="w-4 h-4" /> Download / Cetak PDF Resmi
              </button>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Browser
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview Bukti Pembayaran (PDF / Image) */}
      {previewExpense && activeAttachment && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl my-auto">
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-cyan-400" />
                  Bukti Pembayaran {previewExpense.expense_number}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  File tersimpan:{" "}
                  <span className="font-mono text-emerald-400">{activeAttachment.file_name}</span>{" "}
                  ({activeAttachment.file_type} · {(Number(activeAttachment.file_size) / 1024).toFixed(1)} KB)
                </p>
              </div>
              <div className="flex items-center gap-2">
                {previewBlobUrl && (
                  <>
                    <a
                      href={previewBlobUrl}
                      download={activeAttachment.file_name}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition"
                    >
                      <Download className="w-3.5 h-3.5" /> Unduh
                    </a>
                    <a
                      href={previewBlobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Tab Baru
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={closeAttachmentPreviewModal}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {previewExpense.attachments && previewExpense.attachments.length > 1 && (
              <div className="px-4 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-2">
                {previewExpense.attachments.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => loadAttachmentPreview(att)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono transition ${
                      activeAttachment.id === att.id
                        ? "bg-cyan-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {att.file_type === "PDF" ? (
                      <FileText className="w-3.5 h-3.5" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    {att.file_name}
                  </button>
                ))}
              </div>
            )}

            <div className="p-4 sm:p-6 bg-slate-950/70 min-h-[320px] flex items-center justify-center">
              {previewLoading ? (
                <div className="text-center text-slate-400 text-xs">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto text-cyan-400 mb-2" />
                  Memuat bukti pembayaran...
                </div>
              ) : previewBlobUrl ? (
                activeAttachment.file_type === "PDF" ? (
                  <iframe
                    src={previewBlobUrl}
                    title={activeAttachment.file_name}
                    className="w-full h-[65vh] rounded-xl border border-slate-800 bg-white"
                  />
                ) : (
                  <img
                    src={previewBlobUrl}
                    alt={activeAttachment.file_name}
                    className="max-h-[65vh] max-w-full rounded-xl object-contain shadow-lg"
                  />
                )
              ) : (
                <p className="text-xs text-rose-400">Gagal menampilkan pratinjau file.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


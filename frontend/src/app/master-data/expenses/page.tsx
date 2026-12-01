"use client";
import { showAlert as alert, showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  Tags,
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
  Edit2,
  Trash2,
  X,
  Save,
  Check,
  RefreshCw,
  Info,
} from "lucide-react";
import { api } from "@/lib/api";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import Pagination from "@/components/ui/pagination";

interface ExpenseCategoryItem {
  id: number;
  code: string;
  name: string;
  category_group: string;
  account_id: number;
  account_code: string;
  default_payment_method: "CASH" | "BANK";
  requires_vehicle: boolean;
  requires_freezer: boolean;
  is_active: boolean;
  description: string | null;
  account?: {
    id: number;
    account_code: string;
    account_name: string;
  };
}

const DEFAULT_EXPENSE_COAS = [
  { account_code: "6-10100", account_name: "Beban Listrik Cold Storage", account_type: "EXPENSE" },
  { account_code: "6-10200", account_name: "Beban Gaji Karyawan", account_type: "EXPENSE" },
  { account_code: "6-10300", account_name: "Beban Transportasi & Bahan Bakar", account_type: "EXPENSE" },
  { account_code: "6-10400", account_name: "Beban Pemeliharaan & Servis Freezer", account_type: "EXPENSE" },
  { account_code: "6-10500", account_name: "Beban Kerusakan / Spoilage Barang", account_type: "EXPENSE" },
  { account_code: "6-10600", account_name: "Beban Perlengkapan & Dry Ice Pengiriman", account_type: "EXPENSE" },
  { account_code: "6-10700", account_name: "Beban Tol, Parkir & Retribusi Delivery", account_type: "EXPENSE" },
  { account_code: "6-10800", account_name: "Beban Operasional Kantor & Konsumsi", account_type: "EXPENSE" },
];

export default function MasterExpensesPage() {
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>([]);
  const [coaList, setCoaList] = useState<any[]>(DEFAULT_EXPENSE_COAS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalCategories, setTotalCategories] = useState(0);
  const [categorySummary, setCategorySummary] = useState<{
    totalActive: number;
    groups: Record<string, number>;
  }>({ totalActive: 0, groups: {} });

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExpenseCategoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    code: "",
    name: "",
    category_group: "COLD_CHAIN_ENERGY",
    account_code: "6-10100",
    default_payment_method: "CASH" as "CASH" | "BANK",
    requires_vehicle: false,
    requires_freezer: false,
    description: "",
    is_active: true,
  });

  const fetchData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [categoryPage, expAccounts] = await Promise.all([
        api.accounting.getExpenseCategoriesPage({
          page: currentPage,
          limit: pageSize,
          search: searchTerm.trim() || undefined,
          group: selectedGroup === "ALL" ? undefined : selectedGroup,
        }),
        api.accounting.getExpenseAccounts(),
      ]);
      setCategories(categoryPage.items);
      setTotalCategories(categoryPage.meta.total);
      setCategorySummary(
        (categoryPage.summary as typeof categorySummary | undefined) || {
          totalActive: 0,
          groups: {},
        },
      );

      if (Array.isArray(expAccounts) && expAccounts.length > 0) {
        setCoaList(expAccounts.filter((c: any) => !c.is_header));
      } else {
        const coas = await api.accounting.getCoa("flat");
        const list = Array.isArray(coas) ? coas : (coas?.data || []);
        const expenseCoas = list.filter(
          (c: any) =>
            !c.is_header && (c.account_type === "EXPENSE" || c.account_code?.startsWith("6"))
        );
        if (expenseCoas.length > 0) {
          setCoaList(expenseCoas);
        } else {
          setCoaList(DEFAULT_EXPENSE_COAS);
        }
      }
    } catch (err) {
      console.error("Gagal memuat master expense:", err);
      setCoaList(DEFAULT_EXPENSE_COAS);
      setCategories([]);
      setTotalCategories(0);
      setLoadError("Gagal memuat master pos biaya dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchData();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [currentPage, pageSize, searchTerm, selectedGroup]);

  const openAddModal = () => {
    setEditingItem(null);
    setFormData({
      code: `EXP-${Date.now().toString().slice(-4)}`,
      name: "",
      category_group: "COLD_CHAIN_ENERGY",
      account_code: coaList[0]?.account_code || "6-10100",
      default_payment_method: "CASH",
      requires_vehicle: false,
      requires_freezer: false,
      description: "",
      is_active: true,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: ExpenseCategoryItem) => {
    setEditingItem(item);
    setFormData({
      code: item.code,
      name: item.name,
      category_group: item.category_group,
      account_code: item.account_code,
      default_payment_method: item.default_payment_method,
      requires_vehicle: item.requires_vehicle,
      requires_freezer: item.requires_freezer,
      description: item.description || "",
      is_active: item.is_active,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingItem) {
        await api.accounting.updateExpenseCategory(editingItem.id, formData);
        setNotification({ type: "success", message: `Pos Biaya ${formData.name} berhasil diperbarui.` });
      } else {
        await api.accounting.createExpenseCategory(formData);
        setNotification({ type: "success", message: `Pos Biaya ${formData.name} berhasil ditambahkan.` });
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err: any) {
      setNotification({
        type: "error",
        message: err.response?.data?.message || err.message || "Gagal menyimpan pos biaya.",
      });
    } finally {
      setSaving(false);
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const handleDelete = async (item: ExpenseCategoryItem) => {
    if (!await confirm(`Yakin ingin menonaktifkan/menghapus pos biaya '${item.name}'?`)) return;
    try {
      await api.accounting.deleteExpenseCategory(item.id);
      setNotification({ type: "success", message: `Pos Biaya ${item.name} berhasil dihapus.` });
      await fetchData();
    } catch (err: any) {
      setNotification({ type: "error", message: "Gagal menghapus pos biaya." });
    } finally {
      setTimeout(() => setNotification(null), 4000);
    }
  };

  // Filter Data
  const filtered = categories;

  const getGroupBadge = (group: string) => {
    switch (group) {
      case "COLD_CHAIN_ENERGY":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <Zap className="w-3 h-3" /> Energi & Cold Chain
          </span>
        );
      case "LOGISTICS_FLEET":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <Truck className="w-3 h-3" /> Armada & Pengiriman
          </span>
        );
      case "MAINTENANCE":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20">
            <Wrench className="w-3 h-3" /> Servis & Pemeliharaan
          </span>
        );
      case "SUPPLIES":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-teal-500/10 text-teal-400 border border-teal-500/20">
            <Package className="w-3 h-3" /> Dry Ice & Bahan
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-500/10 text-slate-300 border border-slate-500/20">
            <FileText className="w-3 h-3" /> Umum & Operasional
          </span>
        );
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Alert Notification */}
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
            <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Tags className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Master Pos Biaya (Expenses)</h1>
              <p className="text-sm text-slate-400">
                Standardisasi kategori biaya operasional gudang es krim, listrik cold storage, armada BBM, dan mapping akun COA otomatis.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchData}
            className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition"
            title="Refresh Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-400" : ""}`} />
          </button>
          <button
            onClick={openAddModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-medium shadow-lg shadow-blue-500/20 transition-all text-sm"
          >
            <Plus className="w-4 h-4" /> Tambah Pos Biaya
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Pos Biaya</span>
            <Tags className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{totalCategories}</p>
          <p className="text-xs text-slate-500 mt-1">{categorySummary.totalActive} Pos Biaya Aktif Digunakan</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Energi & Cold Chain</span>
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-400 mt-2">
            {categorySummary.groups.COLD_CHAIN_ENERGY || 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">Listrik PLN, Genset, & Suhu Dingin</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Logistik & Armada</span>
            <Truck className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-blue-400 mt-2">
            {categorySummary.groups.LOGISTICS_FLEET || 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">BBM Solar Truk, Tol, & Parkir</p>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Servis & Pemeliharaan</span>
            <Wrench className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-purple-400 mt-2">
            {categorySummary.groups.MAINTENANCE || 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">Kompresor, Freon, & Freezer Mitra</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari pos biaya, kode, akun COA..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          {[
            { id: "ALL", label: "Semua Kelompok" },
            { id: "COLD_CHAIN_ENERGY", label: "Energi Cold Chain" },
            { id: "LOGISTICS_FLEET", label: "Logistik & Armada" },
            { id: "MAINTENANCE", label: "Servis Freezer" },
            { id: "SUPPLIES", label: "Dry Ice & Bahan" },
            { id: "GENERAL", label: "Umum & Ops" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setSelectedGroup(tab.id);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                selectedGroup === tab.id
                  ? "bg-blue-600 text-white shadow-md shadow-blue-500/20"
                  : "bg-slate-800/60 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/60"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table Data */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden shadow-xl backdrop-blur-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-slate-400 text-xs uppercase tracking-wider">
                <th className="py-3.5 px-4 font-semibold">Kode Pos</th>
                <th className="py-3.5 px-4 font-semibold">Nama Pos Pengeluaran</th>
                <th className="py-3.5 px-4 font-semibold">Kelompok Biaya</th>
                <th className="py-3.5 px-4 font-semibold">Akun Beban (COA)</th>
                <th className="py-3.5 px-4 font-semibold">Default Metode</th>
                <th className="py-3.5 px-4 font-semibold">Ketentuan Khusus</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-400 mb-2" />
                    Memuat daftar master pos biaya...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={8} role="alert" className="py-12 text-center text-rose-400">
                    {loadError}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Tags className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                    Tidak ada pos biaya yang sesuai dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                filtered.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-blue-400">
                      {cat.code}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-white">{cat.name}</div>
                      {cat.description && (
                        <div className="text-xs text-slate-400 line-clamp-1">{cat.description}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">{getGroupBadge(cat.category_group)}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs bg-slate-800 px-2 py-0.5 rounded border border-slate-700 text-amber-300">
                          {cat.account_code}
                        </span>
                        <span className="text-xs text-slate-400 truncate max-w-[150px]">
                          {cat.account?.account_name || "Beban Operasional"}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                          cat.default_payment_method === "BANK"
                            ? "bg-indigo-500/10 text-indigo-400 border border-indigo-500/20"
                            : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        }`}
                      >
                        {cat.default_payment_method === "BANK" ? "Transfer Bank" : "Kas Tunai"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        {cat.requires_vehicle && (
                          <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">
                            Wajib No. Plat Truk
                          </span>
                        )}
                        {cat.requires_freezer && (
                          <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                            Wajib ID Freezer
                          </span>
                        )}
                        {!cat.requires_vehicle && !cat.requires_freezer && (
                          <span className="text-slate-500">-</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {cat.is_active ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                          <Check className="w-3.5 h-3.5" /> Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <X className="w-3.5 h-3.5" /> Non-Aktif
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => openEditModal(cat)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                          title="Ubah Pos Biaya"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(cat)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition"
                          title="Hapus / Nonaktifkan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
          totalItems={totalCategories}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          pageSizeOptions={[5, 10, 20, 50]}
        />
      </div>

      {/* Modal Tambah / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Tags className="w-5 h-5 text-blue-400" />
                {editingItem ? "Ubah Pos Biaya Operasional" : "Tambah Pos Biaya Operasional"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 flex-1 overflow-y-auto">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Kode Pos Biaya *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono focus:border-blue-500 focus:outline-none"
                    placeholder="Contoh: EXP-PLN-01"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Kelompok Biaya *
                  </label>
                  <select
                    value={formData.category_group}
                    onChange={(e) => setFormData({ ...formData, category_group: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="COLD_CHAIN_ENERGY">⚡ Energi & Cold Chain</option>
                    <option value="LOGISTICS_FLEET">🚚 Armada & Pengiriman</option>
                    <option value="MAINTENANCE">🔧 Servis & Pemeliharaan</option>
                    <option value="SUPPLIES">📦 Dry Ice & Bahan</option>
                    <option value="GENERAL">📋 Umum & Operasional</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Nama Pos Pengeluaran *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-blue-500 focus:outline-none"
                  placeholder="Misal: Tagihan Listrik Cold Storage Utama"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Mapping Akun Beban (COA) *
                  </label>
                  <SearchableSelect
                    options={coaList.map((c) => ({
                      value: c.account_code,
                      label: `${c.account_code} - ${c.account_name}`,
                      sublabel: c.account_type || "Beban Operasional",
                      badge: c.account_code,
                      data: c,
                    }))}
                    value={formData.account_code}
                    onChange={(val) => setFormData({ ...formData, account_code: String(val || "") })}
                    placeholder="-- Pilih Akun Beban (COA) --"
                    searchPlaceholder="Cari nomor atau nama akun COA..."
                    className="w-full text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Default Metode Bayar *
                  </label>
                  <select
                    value={formData.default_payment_method}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        default_payment_method: e.target.value as "CASH" | "BANK",
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="CASH">Kas Tunai (Kas Kecil)</option>
                    <option value="BANK">Transfer Bank (BCA)</option>
                  </select>
                </div>
              </div>

              {/* Ketentuan Khusus Cold Chain */}
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                <span className="text-xs font-semibold text-slate-300 block mb-1">
                  Ketentuan Tambahan Saat Input Transaksi:
                </span>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={formData.requires_vehicle}
                    onChange={(e) => setFormData({ ...formData, requires_vehicle: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <span>Wajib input Plat Nomor Armada (misal untuk BBM/Servis truk)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={formData.requires_freezer}
                    onChange={(e) => setFormData({ ...formData, requires_freezer: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <span>Wajib pilih Lokasi Freezer (misal untuk servis/freon gudang)</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Deskripsi / Petunjuk Penggunaan
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-blue-500 focus:outline-none"
                  placeholder="Catatan petunjuk peruntukan biaya ini..."
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <span>Status Aktif (dapat dipilih di form pencatatan kas keluar)</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium shadow-lg shadow-blue-500/20 transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "Menyimpan..." : "Simpan Pos Biaya"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

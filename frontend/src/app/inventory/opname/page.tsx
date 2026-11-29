"use client";
import { showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  ClipboardList,
  Search,
  Filter,
  Plus,
  Scale,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  RotateCcw,
  Warehouse,
  Save,
  Check,
  RefreshCw,
  Database,
  Calendar,
  Layers,
  FileText,
  Clock,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import { api } from "@/lib/api";

interface OpnameItem {
  id: number;
  productId: number;
  productCode: string;
  productName: string;
  batchNumber: string;
  expiredDate?: string;
  locationCode: string;
  locationName?: string;
  systemQtyPcs: number;
  physicalQtyPcs: number;
  differencePcs: number;
  unitCost: number;
}

interface OpnameDoc {
  id: number;
  opnameCode: string;
  opnameDate: string;
  status: "DRAFT" | "COUNTING" | "APPROVED" | "POSTED" | "CANCELLED";
  notes?: string;
  created_at: string;
  approvedAt?: string;
  items: any[];
}

export default function StockOpnamePage() {
  const [opnameList, setOpnameList] = useState<OpnameDoc[]>([]);
  const [selectedOpnameId, setSelectedOpnameId] = useState<number | null>(null);
  const [activeDoc, setActiveDoc] = useState<OpnameDoc | null>(null);
  const [items, setItems] = useState<OpnameItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("ALL");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newOpnameNotes, setNewOpnameNotes] = useState("Stock Opname Fisik Rutin Cold Storage");
  const [newOpnameDate, setNewOpnameDate] = useState(new Date().toISOString().split("T")[0]);

  // Load list of opnames or initialize if empty
  const fetchOpnames = async (selectId?: number) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await api.opname.getAll();
      const list: OpnameDoc[] = Array.isArray(data) ? data : [];
      setOpnameList(list);

      if (list.length > 0) {
        // Pilih ID spesifik, atau ID yang sedang terpilih, atau opname terbaru
        const targetId = selectId || selectedOpnameId || list[0].id;
        setSelectedOpnameId(targetId);
        await loadOpnameDetail(targetId);
      } else {
        // Jika belum ada dokumen opname, coba buat secara otomatis dari snapshot stok database
        await handleCreateInitialOpname();
      }
    } catch (err: any) {
      console.error("Gagal memuat daftar opname:", err);
      setErrorMessage("Gagal memuat dokumen opname dari database: " + (err.message || String(err)));
    } finally {
      setIsLoading(false);
    }
  };

  const loadOpnameDetail = async (id: number) => {
    try {
      const doc = await api.opname.getById(id);
      if (doc) {
        setActiveDoc(doc);
        const mappedItems: OpnameItem[] = (doc.items || []).map((i: any) => {
          const sys = Number(i.systemQtyBaseUom ?? i.system_qty_base_uom ?? 0);
          const phys = Number(i.physicalQtyBaseUom ?? i.physical_qty_base_uom ?? sys);
          const diff = Number(i.differenceBaseUom ?? i.difference_base_uom ?? (phys - sys));
          const cost = Number(i.unitCost ?? i.unit_cost ?? i.batch?.costPricePerBaseUom ?? 1000);

          return {
            id: i.id,
            productId: i.productId ?? i.product_id,
            productCode: i.product?.sku || "SKU-UNKNOWN",
            productName: i.product?.name || "Produk Es Krim",
            batchNumber: i.batch?.batchNumber || i.batch?.batch_number || "BATCH-REG",
            expiredDate: i.batch?.expiredDate || i.batch?.expired_date,
            locationCode: i.freezerLocation?.location_code || i.freezerLocation?.locationCode || "FRZ-A1",
            locationName: i.freezerLocation?.location_name || i.freezerLocation?.locationName || "",
            systemQtyPcs: sys,
            physicalQtyPcs: phys,
            differencePcs: diff,
            unitCost: cost,
          };
        });
        setItems(mappedItems);
      }
    } catch (err: any) {
      console.error("Gagal memuat detail opname:", err);
      setErrorMessage("Gagal mengambil detail opname: " + (err.message || String(err)));
    }
  };

  const handleCreateInitialOpname = async () => {
    try {
      const today = new Date().toISOString().split("T")[0];
      const res = await api.opname.create({
        opnameDate: today,
        notes: "Inisialisasi Stock Opname Real Gudang Es Krim",
      });
      if (res && res.id) {
        await fetchOpnames(res.id);
        setSuccessMessage(`Dokumen opname baru ${res.opnameCode} berhasil diinisialisasi dari database.`);
      }
    } catch (err: any) {
      console.error("Gagal inisialisasi opname:", err);
      setErrorMessage("Gagal membuat opname otomatis: " + (err.message || String(err)));
    }
  };

  useEffect(() => {
    fetchOpnames();
  }, []);

  const handlePhysicalQtyChange = (id: number, val: number) => {
    if (activeDoc?.status === "POSTED") return;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const phys = Math.max(0, isNaN(val) ? 0 : val);
          return {
            ...item,
            physicalQtyPcs: phys,
            differencePcs: phys - item.systemQtyPcs,
          };
        }
        return item;
      })
    );
  };

  const handleSaveDraftCount = async () => {
    if (!activeDoc) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const payload = items.map((i) => ({
        itemId: i.id,
        physicalQtyBaseUom: i.physicalQtyPcs,
      }));
      await api.opname.submitCount(activeDoc.id, payload);
      setSuccessMessage("Hitungan fisik berhasil disimpan ke database!");
      await loadOpnameDetail(activeDoc.id);
      setTimeout(() => setSuccessMessage(null), 4000);
    } catch (err: any) {
      console.error("Gagal menyimpan hitungan:", err);
      setErrorMessage("Gagal menyimpan hitungan: " + (err.message || String(err)));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePostOpname = async () => {
    if (!activeDoc) return;
    const confirmPost = await confirm(
      `Apakah Anda yakin ingin memposting Stock Opname ${activeDoc.opnameCode}?\n\n` +
      `Sistem akan memperbarui saldo stok fisik di gudang dan otomatis menerbitkan Jurnal Penyesuaian Selisih Stok ke Akun 1130 & 5203.`
    );
    if (!confirmPost) return;

    setIsPosting(true);
    setErrorMessage(null);
    try {
      // Pastikan hitungan terbaru tersimpan terlebih dahulu
      const payload = items.map((i) => ({
        itemId: i.id,
        physicalQtyBaseUom: i.physicalQtyPcs,
      }));
      await api.opname.submitCount(activeDoc.id, payload);

      // Jalankan approve & posting transaksi
      const updated = await api.opname.approveAndPost(activeDoc.id);
      setSuccessMessage(
        `Stock Opname ${activeDoc.opnameCode} BERHASIL DIPOSTING! ` +
        `Saldo stok fisik telah diperbarui di database dan Jurnal Penyesuaian Selisih telah diterbitkan ke Buku Besar.`
      );
      await fetchOpnames(activeDoc.id);
      setTimeout(() => setSuccessMessage(null), 8000);
    } catch (err: any) {
      console.error("Gagal posting opname:", err);
      setErrorMessage("Gagal memposting stock opname: " + (err.message || String(err)));
    } finally {
      setIsPosting(false);
    }
  };

  const handleCreateNewDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setShowNewModal(false);
    try {
      const res = await api.opname.create({
        opnameDate: newOpnameDate,
        notes: newOpnameNotes,
      });
      if (res && res.id) {
        setSuccessMessage(`Dokumen Opname ${res.opnameCode} berhasil dibuat.`);
        await fetchOpnames(res.id);
      }
    } catch (err: any) {
      console.error("Gagal membuat dokumen baru:", err);
      setErrorMessage("Gagal membuat dokumen opname: " + (err.message || String(err)));
      setIsLoading(false);
    }
  };

  // Kalkulasi KPI
  const totalVarianceValue = items.reduce(
    (sum, item) => sum + item.differencePcs * item.unitCost,
    0
  );

  const totalShortagePcs = items
    .filter((i) => i.differencePcs < 0)
    .reduce((s, i) => s + Math.abs(i.differencePcs), 0);

  const totalSurplusPcs = items
    .filter((i) => i.differencePcs > 0)
    .reduce((s, i) => s + i.differencePcs, 0);

  const totalSystemPcs = items.reduce((s, i) => s + i.systemQtyPcs, 0);
  const totalPhysicalPcs = items.reduce((s, i) => s + i.physicalQtyPcs, 0);

  // Filter items
  const uniqueLocations = Array.from(new Set(items.map((i) => i.locationCode))).sort();

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.productCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.batchNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.locationCode.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesLoc =
      selectedLocation === "ALL" || item.locationCode === selectedLocation;

    return matchesSearch && matchesLoc;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Stock Opname & Rekonsiliasi Fisik
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-200">
              <Database className="w-3 h-3" /> Live Database
            </span>
            {activeDoc && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  activeDoc.status === "POSTED"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse border border-amber-300"
                }`}
              >
                {activeDoc.status === "POSTED"
                  ? "DIPOSTING KE BUKU BESAR"
                  : "PROSES PENGHITUNGAN (COUNTING)"}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Pencocokan saldo stok sistem dengan hasil hitung fisik di freezer walk-in cold storage es krim beserta jurnal penyesuaian otomatis.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchOpnames(selectedOpnameId || undefined)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-xs font-medium transition-colors"
            title="Sinkronisasi Ulang Data Real"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Sinkron Real
          </button>

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Opname Baru
          </button>

          {activeDoc?.status === "COUNTING" && (
            <>
              <button
                type="button"
                onClick={handleSaveDraftCount}
                disabled={isSaving || isPosting}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-medium transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? "Menyimpan..." : "Simpan Hitungan"}
              </button>

              <button
                type="button"
                onClick={handlePostOpname}
                disabled={isPosting || isSaving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-xs shadow transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPosting ? "Memposting..." : "Posting & Terbitkan Jurnal"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Notifications */}
      {successMessage && (
        <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
          <div>
            <h4 className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Operasi Berhasil
            </h4>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
              {successMessage}
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <h4 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
              Terjadi Kesalahan
            </h4>
            <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
              {errorMessage}
            </p>
          </div>
        </div>
      )}

      {/* Opname Document Selector Bar */}
      {opnameList.length > 0 && (
        <div className="bg-slate-50 dark:bg-gray-800/60 p-3 rounded-xl border border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-blue-600" />
            <span className="font-semibold text-gray-700 dark:text-gray-300">Pilih Dokumen Opname:</span>
            <select
              value={selectedOpnameId || ""}
              onChange={(e) => {
                const id = Number(e.target.value);
                setSelectedOpnameId(id);
                loadOpnameDetail(id);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono font-medium focus:ring-2 focus:ring-blue-500"
            >
              {opnameList.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.opnameCode} ({doc.opnameDate}) - {doc.status}
                </option>
              ))}
            </select>
          </div>

          {activeDoc && (
            <div className="flex items-center gap-4 text-gray-500 dark:text-gray-400">
              <span>Catatan: <strong className="text-gray-800 dark:text-gray-200">{activeDoc.notes || "Tanpa catatan"}</strong></span>
              <span>Total Item: <strong className="text-gray-800 dark:text-gray-200">{items.length} Baris Stok</strong></span>
            </div>
          )}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Dokumen Opname Aktif
            </span>
            <ClipboardList className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 dark:text-white mt-1">
            {activeDoc?.opnameCode || "Memuat..."}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            Tanggal: {activeDoc?.opnameDate || "-"} | {items.length} Item
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Selisih Kurang (Susut)
            </span>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1 font-mono">
            {totalShortagePcs > 0 ? `-${totalShortagePcs.toLocaleString("id-ID")}` : "0"} Pcs
          </p>
          <p className="text-xs text-rose-500 mt-1">Diakui sebagai Beban Susut (Akun 5203)</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Selisih Lebih (Surplus)
            </span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 font-mono">
            {totalSurplusPcs > 0 ? `+${totalSurplusPcs.toLocaleString("id-ID")}` : "0"} Pcs
          </p>
          <p className="text-xs text-blue-500 mt-1">Penambahan Persediaan (Akun 1130)</p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Netto Valuasi Selisih
            </span>
            <Scale className="w-4 h-4 text-purple-600" />
          </div>
          <p
            className={`text-2xl font-bold font-mono mt-1 ${
              totalVarianceValue < 0
                ? "text-rose-600 dark:text-rose-400"
                : totalVarianceValue > 0
                ? "text-blue-600 dark:text-blue-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {totalVarianceValue !== 0 ? (totalVarianceValue < 0 ? "-" : "+") : ""}Rp{" "}
            {Math.abs(totalVarianceValue).toLocaleString("id-ID", {
              maximumFractionDigits: 0,
            })}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {totalVarianceValue < 0
              ? "Beban Susut Netto"
              : totalVarianceValue > 0
              ? "Surplus Persediaan Netto"
              : "Stok Fisik & Sistem 100% Cocok"}
          </p>
        </div>
      </div>

      {/* Main Table: Reconciliation Sheet */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-sm text-gray-900 dark:text-white">
              Lembar Rekonsiliasi Kuantitas Fisik vs Sistem
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Data stok diambil langsung dari tabel <code className="text-blue-600 font-mono">inventory_stocks</code> database PostgreSQL. Ketikkan hasil hitung fisik es krim di kolom input.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Cari SKU, Nama, Batch, Rak..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white w-48 sm:w-60 focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Location Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <Filter className="w-3.5 h-3.5 text-gray-400" />
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono text-xs focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">Semua Lokasi Freezer ({uniqueLocations.length})</option>
                {uniqueLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Legend */}
            <div className="flex items-center gap-3 border-l pl-3 border-gray-200 dark:border-gray-700">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Cocok
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span> Susut
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span> Surplus
              </span>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
              <tr>
                <th className="py-3 px-4">SKU & Nama Produk</th>
                <th className="py-3 px-4">Nomor Batch</th>
                <th className="py-3 px-4">Lokasi Rak Freezer</th>
                <th className="py-3 px-4 text-right">Stok Sistem (Pcs)</th>
                <th className="py-3 px-4 text-center">Hitung Fisik (Pcs)</th>
                <th className="py-3 px-4 text-right">Selisih (Pcs)</th>
                <th className="py-3 px-4 text-right">Nilai Selisih (Rp)</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-gray-500 dark:text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600 mb-2" />
                    Memuat data stok real dari database PostgreSQL...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-gray-500 dark:text-gray-400">
                    Tidak ada item stok yang cocok dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isMatch = item.differencePcs === 0;
                  const isDeficit = item.differencePcs < 0;
                  const varianceCost = item.differencePcs * item.unitCost;

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isMatch
                          ? "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          : isDeficit
                          ? "bg-rose-50/40 dark:bg-rose-950/20 hover:bg-rose-50/60"
                          : "bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50/60"
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-gray-900 dark:text-white">
                          {item.productName}
                        </p>
                        <p className="text-[11px] text-gray-400 font-mono">
                          {item.productCode}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">
                          {item.batchNumber}
                        </span>
                        {item.expiredDate && (
                          <span className="block text-[10px] text-gray-400 mt-0.5">
                            Exp: {new Date(item.expiredDate).toISOString().split("T")[0]}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300 font-bold">
                          {item.locationCode}
                        </span>
                        {item.locationName && (
                          <span className="block text-[10px] text-gray-400 mt-0.5 truncate max-w-[140px]">
                            {item.locationName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-gray-900 dark:text-white">
                        {item.systemQtyPcs.toLocaleString("id-ID")}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="number"
                          min="0"
                          disabled={activeDoc?.status === "POSTED"}
                          value={item.physicalQtyPcs}
                          onChange={(e) =>
                            handlePhysicalQtyChange(item.id, parseInt(e.target.value, 10))
                          }
                          className="w-24 px-2.5 py-1 text-center font-mono font-bold text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 dark:disabled:bg-gray-800"
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold">
                        <span
                          className={
                            isMatch
                              ? "text-emerald-600"
                              : isDeficit
                              ? "text-rose-600"
                              : "text-blue-600"
                          }
                        >
                          {item.differencePcs > 0
                            ? `+${item.differencePcs.toLocaleString("id-ID")}`
                            : item.differencePcs.toLocaleString("id-ID")}{" "}
                          Pcs
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        <span
                          className={
                            isMatch
                              ? "text-gray-400"
                              : isDeficit
                              ? "text-rose-600 font-bold"
                              : "text-blue-600 font-bold"
                          }
                        >
                          {isMatch
                            ? "Rp 0"
                            : `${varianceCost > 0 ? "+" : "-"}Rp ${Math.abs(varianceCost).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`}
                        </span>
                        <span className="block text-[10px] text-gray-400 font-normal">
                          @Rp {Number(item.unitCost).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isMatch ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Cocok
                          </span>
                        ) : isDeficit ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                            Susut
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            Surplus
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {/* Table Footer Summary */}
            <tfoot className="bg-gray-50 dark:bg-gray-800/80 font-bold border-t border-gray-200 dark:border-gray-700">
              <tr>
                <td colSpan={3} className="py-3 px-4 text-gray-900 dark:text-white">
                  Total Ringkasan ({filteredItems.length} Baris Terpilih)
                </td>
                <td className="py-3 px-4 text-right font-mono text-gray-900 dark:text-white">
                  {totalSystemPcs.toLocaleString("id-ID")} Pcs
                </td>
                <td className="py-3 px-4 text-center font-mono text-gray-900 dark:text-white">
                  {totalPhysicalPcs.toLocaleString("id-ID")} Pcs
                </td>
                <td className="py-3 px-4 text-right font-mono">
                  <span
                    className={
                      totalPhysicalPcs === totalSystemPcs
                        ? "text-emerald-600"
                        : totalPhysicalPcs < totalSystemPcs
                        ? "text-rose-600"
                        : "text-blue-600"
                    }
                  >
                    {totalPhysicalPcs - totalSystemPcs > 0 ? "+" : ""}
                    {(totalPhysicalPcs - totalSystemPcs).toLocaleString("id-ID")} Pcs
                  </span>
                </td>
                <td className="py-3 px-4 text-right font-mono">
                  <span
                    className={
                      totalVarianceValue < 0
                        ? "text-rose-600"
                        : totalVarianceValue > 0
                        ? "text-blue-600"
                        : "text-emerald-600"
                    }
                  >
                    {totalVarianceValue !== 0 ? (totalVarianceValue < 0 ? "-" : "+") : ""}Rp{" "}
                    {Math.abs(totalVarianceValue).toLocaleString("id-ID", {
                      maximumFractionDigits: 0,
                    })}
                  </span>
                </td>
                <td className="py-3 px-4 text-center">
                  <span className="text-[11px] text-gray-400">
                    {activeDoc?.status || "-"}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Balanced Adjustment Journal Preview Card */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 pb-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-purple-600" />
            <h4 className="font-bold text-sm text-gray-900 dark:text-white">
              Ayat Jurnal Penyesuaian Otomatis (Balanced Opname Adjustment Double-Entry)
            </h4>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
            Seimbang / Balanced (Debit = Kredit)
          </span>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
          Posting stock opname ini otomatis memicu engine akuntansi untuk menyesuaikan saldo buku besar akun Persediaan (1130) dan mengakui selisih fisik ke akun Beban Selisih Stok (5203).
        </p>

        <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-750 rounded-lg border border-gray-200 dark:border-gray-700 space-y-2">
          {totalVarianceValue < 0 ? (
            <>
              <div className="flex justify-between items-center text-xs font-mono">
                <span className="text-gray-800 dark:text-gray-200">
                  (D) 5203 - Beban Selisih Stok (Susut Opname Fisik Gudang)
                </span>
                <span className="font-bold text-rose-600">
                  Rp {Math.abs(totalVarianceValue).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs font-mono pl-4">
                <span className="text-gray-800 dark:text-gray-200">
                  (K) 1130 - Persediaan Barang Dagang Es Krim
                </span>
                <span className="font-bold text-rose-600">
                  Rp {Math.abs(totalVarianceValue).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                </span>
              </div>
            </>
          ) : totalVarianceValue > 0 ? (
            <>
              <div className="flex justify-between items-center text-xs font-mono">
                <span className="text-gray-800 dark:text-gray-200">
                  (D) 1130 - Persediaan Barang Dagang Es Krim (Penambahan Surplus)
                </span>
                <span className="font-bold text-blue-600">
                  Rp {Math.abs(totalVarianceValue).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs font-mono pl-4">
                <span className="text-gray-800 dark:text-gray-200">
                  (K) 5203 - Beban Selisih Stok (Penyesuaian Surplus Persediaan)
                </span>
                <span className="font-bold text-blue-600">
                  Rp {Math.abs(totalVarianceValue).toLocaleString("id-ID", { maximumFractionDigits: 0 })}
                </span>
              </div>
            </>
          ) : (
            <div className="text-center py-2 text-xs text-emerald-600 font-semibold">
              Tidak ada selisih moneter antara saldo fisik dan catatan sistem. Selisih = Rp 0 (Tidak ada ayat jurnal yang perlu diterbitkan).
            </div>
          )}
        </div>
      </div>

      {/* Modal Buat Dokumen Opname Baru */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-xl max-w-md w-full p-6 shadow-xl border border-gray-200 dark:border-gray-700 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-gray-100 dark:border-gray-700">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-blue-600" />
                Mulai Dokumen Stock Opname Baru
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="text-gray-400 hover:text-gray-600 text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNewDoc} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Tanggal Opname
                </label>
                <input
                  type="date"
                  required
                  value={newOpnameDate}
                  onChange={(e) => setNewOpnameDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Catatan / Keterangan Dokumen
                </label>
                <textarea
                  rows={3}
                  value={newOpnameNotes}
                  onChange={(e) => setNewOpnameNotes(e.target.value)}
                  placeholder="Contoh: Stock Opname Bulanan Cold Storage Es Krim"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                />
              </div>

              <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-lg text-blue-800 dark:text-blue-300">
                <p className="font-semibold">Snapshot Otomatis</p>
                <p className="mt-0.5">
                  Sistem akan mengambil snapshot seluruh stok es krim aktif dari seluruh rak freezer di cold storage sebagai basis penghitungan fisik.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium shadow-sm"
                >
                  Buat Dokumen Sekarang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

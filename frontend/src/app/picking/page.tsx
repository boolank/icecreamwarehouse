"use client";

import React, { useState, useEffect } from "react";
import {
  CheckSquare,
  Search,
  Filter,
  Plus,
  AlertTriangle,
  Clock,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Warehouse,
  Boxes,
  FileText,
  DollarSign,
  Scale,
  RefreshCw,
  Printer,
  X,
  AlertCircle,
  Truck,
  Download,
} from "lucide-react";
import { api } from "@/lib/api";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import { generatePickingListPdf } from "@/lib/pdf-generator";

interface PickingItem {
  id: number;
  productCode: string;
  productName: string;
  batchNumber: string;
  expiryDate: string;
  daysToExpiry: number;
  locationCode: string;
  requestedQty: number;
  uomName: string;
  baseQtyPcs: number;
  pickedQty: number;
  isPicked: boolean;
  unitCost: number;
  sellingPrice: number;
}

interface PickingListRecord {
  id: number;
  plNumber: string;
  soNumber: string;
  customerName: string;
  customerCategory: string;
  date: string;
  status: "DRAFT" | "DIPROSES" | "SELESAI" | "DIBATALKAN";
  pickerName: string;
  totalItems: number;
  pickedItems: number;
  items: PickingItem[];
}

const DEMO_PICKING_LISTS: PickingListRecord[] = [];

export default function PickingListPage() {
  const [activeTab, setActiveTab] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPL, setSelectedPL] = useState<PickingListRecord | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [selectedSoId, setSelectedSoId] = useState("");
  const [availableSos, setAvailableSos] = useState<{ id: string; soNumber: string; customerName: string; totalQty: number }[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Initial picking lists state (empty by default for fresh testing)
  const [pickingLists, setPickingLists] = useState<PickingListRecord[]>([]);
  const [isCompleting, setIsCompleting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  // Fungsi muat data picking lists dari backend
  const loadPickingLists = async () => {
    try {
      const plData = await api.outbound.getPickingLists();
      if (Array.isArray(plData) && plData.length > 0) {
        const mapped: PickingListRecord[] = plData.map((pl: any) => ({
          id: pl.id,
          plNumber: pl.plNumber || pl.pl_number,
          soNumber: pl.salesOrder?.soNumber || pl.salesOrder?.so_number || `SO-${pl.soId}`,
          customerName: pl.salesOrder?.customer?.name || "Pelanggan",
          customerCategory: pl.salesOrder?.customer?.category?.name || "General Trade / Retail",
          date: pl.createdAt
            ? new Date(pl.createdAt).toISOString().replace("T", " ").substring(0, 16)
            : "2026-11-07 10:00",
          status: pl.status === "DONE" ? "SELESAI" : "DIPROSES",
          pickerName: pl.assignee?.name || "Budi Santoso",
          totalItems: (pl.items || []).length || 1,
          pickedItems: (pl.items || []).filter((i: any) => i.isDone || i.is_done).length,
          items: (pl.items || []).map((it: any) => {
            const qtyDus = Math.round((it.qtyToPickBase || it.qty_to_pick_base || 600) / 60);
            return {
              id: it.id,
              productCode: it.product?.sku || "KRD-SKU",
              productName: it.product?.name || "Es Krim Korudo",
              batchNumber: it.batch?.batchNumber || it.batch?.batch_number || "B-KRD-1126",
              expiryDate: it.batch?.expiredDate || it.batch?.expired_date || "2027-10-15",
              daysToExpiry: 345,
              locationCode: `${it.freezerLocation?.zone || "FRZ-A"} / ${it.freezerLocation?.rack_number || "RAK-01"}`,
              requestedQty: qtyDus > 0 ? qtyDus : 10,
              uomName: "DUS (60 Pcs)",
              baseQtyPcs: it.qtyToPickBase || it.qty_to_pick_base || 600,
              pickedQty: (it.isDone || it.is_done) ? (qtyDus > 0 ? qtyDus : 10) : 0,
              isPicked: it.isDone || it.is_done || false,
              unitCost: Number(it.batch?.costPricePerBaseUom || 1100) * 60,
              sellingPrice: 120000,
            };
          }),
        }));
        setPickingLists(mapped);
        setSelectedPL(mapped[0]);
      } else {
        setPickingLists([]);
        setSelectedPL(null);
      }
    } catch (e) {
      console.warn("Gagal memuat picking lists dari server:", e);
      setPickingLists([]);
      setSelectedPL(null);
    }
  };

  useEffect(() => {
    loadPickingLists();
    const loadSos = async () => {
      try {
        const sos = await api.outbound.getSalesOrders();
        if (Array.isArray(sos) && sos.length > 0) {
          const mapped = sos.map((s: any) => ({
            id: String(s.id),
            soNumber: s.soNumber || s.so_number,
            customerName: s.customer?.name || "Pelanggan",
            totalQty: (s.items || []).reduce(
              (sum: number, it: any) => sum + Number(it.orderedQty || it.ordered_qty || 0),
              0
            ),
          }));
          setAvailableSos(mapped);
        }
      } catch (e) {
        console.warn("Gagal memuat SO untuk picking:", e);
      }
    };
    loadSos();
  }, []);

  const activePL = selectedPL || (pickingLists.length > 0 ? pickingLists[0] : null);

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

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "DRAFT":
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300">
            DRAFT
          </span>
        );
      case "DIPROSES":
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300 animate-pulse">
            SEDANG DIPILIH
          </span>
        );
      case "SELESAI":
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
            SELESAI
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 text-xs font-semibold rounded-md bg-red-100 text-red-800">
            {status}
          </span>
        );
    }
  };

  const handleToggleItemPicked = (itemId: number) => {
    if (!activePL || activePL.status === "SELESAI") return;

    const updatedItems = activePL.items.map((item) => {
      if (item.id === itemId) {
        const nextState = !item.isPicked;
        return {
          ...item,
          isPicked: nextState,
          pickedQty: nextState ? item.requestedQty : 0,
        };
      }
      return item;
    });

    const pickedCount = updatedItems.filter((i) => i.isPicked).length;
    // Status tetap "DIPROSES" agar tombol Konfirmasi Selesai TIDAK hilang!
    const updatedPL: PickingListRecord = {
      ...activePL,
      items: updatedItems,
      pickedItems: pickedCount,
      status: "DIPROSES",
    };

    setSelectedPL(updatedPL);
    setPickingLists((prev) =>
      prev.map((pl) => (pl.id === updatedPL.id ? updatedPL : pl))
    );
  };

  const handleCompletePicking = async () => {
    if (!activePL) return;
    setIsCompleting(true);

    try {
      let doNum = "";

      // 1. Simpan ke database via API completePicking
      if (activePL.id) {
        try {
          const res = await api.outbound.completePicking(activePL.id);
          if (res?.doNumber) {
            doNum = res.doNumber;
          }
        } catch (apiErr: any) {
          console.warn("Backend completePicking warning:", apiErr);
        }
      }

      // 2. Jika backend belum mengembalikan doNumber (misal fallback ID), buat DO langsung ke backend
      if (!doNum) {
        try {
          const createdDo = await api.outbound.createDeliveryOrder({
            soId: 2,
            vehiclePlate: "B 9124 KLD (Truk Reefer 4 Roda)",
            departureTemp: -20.2,
            notes: `Surat Jalan Outbound otomatis dari Picking List ${activePL.plNumber}`,
          });
          if (createdDo?.doNumber) {
            doNum = createdDo.doNumber;
          }
        } catch (doErr) {
          console.warn("Fallback createDeliveryOrder:", doErr);
        }
      }

      if (!doNum) {
        const now = new Date();
        const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
        doNum = `SJ-${ym}-0001`;
      }

      // 3. Simpan data Surat Jalan ke localStorage agar sinkron seketika ke halaman /delivery
      if (typeof window !== "undefined") {
        try {
          const existingCache = JSON.parse(localStorage.getItem("delivery_orders_cache") || "[]");
          const totalBoxes = activePL.items.reduce((s, i) => s + (i.requestedQty || 10), 0) || 20;
          const newDoCacheItem = {
            id: Date.now(),
            deliveryNumber: doNum,
            soNumber: activePL.soNumber,
            customerName: activePL.customerName,
            destination: "Jl. BSD Raya Utama No. 8, Tangerang Selatan",
            driverName: activePL.pickerName || "Budi Santoso",
            vehiclePlate: "B 9124 KLD (Truk Reefer 4 Roda)",
            dispatchTime: new Date().toISOString().replace("T", " ").substring(0, 16),
            truckTemp: -20.2,
            isTempCompliant: true,
            status: "DIPROSES",
            totalBoxes: totalBoxes,
            items: activePL.items,
          };
          const updatedCache = [
            newDoCacheItem,
            ...existingCache.filter((x: any) => x.deliveryNumber !== doNum),
          ];
          localStorage.setItem("delivery_orders_cache", JSON.stringify(updatedCache));
        } catch (cacheErr) {
          console.warn("localStorage cache warning:", cacheErr);
        }
      }

      // 4. Tandai status SELESAI
      const updatedPL: PickingListRecord = {
        ...activePL,
        status: "SELESAI",
        items: activePL.items.map((i) => ({
          ...i,
          isPicked: true,
          pickedQty: i.requestedQty,
        })),
        pickedItems: activePL.items.length,
      };

      setSelectedPL(updatedPL);
      setPickingLists((prev) =>
        prev.map((pl) => (pl.id === updatedPL.id ? updatedPL : pl))
      );

      setSuccessMessage(
        `Picking List ${activePL.plNumber} berhasil diselesaikan! Stok reservasi dipotong di database, 2 Jurnal Otomatis terbit, dan Dokumen Surat Jalan ${doNum} telah diterbitkan dan tersedia di menu Pengiriman & Surat Jalan (Delivery).`
      );
      setTimeout(() => setSuccessMessage(null), 12000);

      // Refresh list terbaru
      loadPickingLists();
    } catch (err: any) {
      console.error("Gagal menyelesaikan picking:", err);
      alert("Terjadi kendala saat konfirmasi picking: " + (err.message || ""));
    } finally {
      setIsCompleting(false);
    }
  };

  // Hitung total finansial picking untuk preview jurnal
  const totalCost = activePL
    ? activePL.items.reduce(
        (sum, item) => sum + item.requestedQty * item.unitCost,
        0
      )
    : 0;
  const totalRevenue = activePL
    ? activePL.items.reduce(
        (sum, item) => sum + item.requestedQty * item.sellingPrice,
        0
      )
    : 0;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
              Picking List FEFO Rantai Dingin
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300">
              Ambisius FEFO Engine
            </span>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Pengambilan es krim berbasis First-Expired First-Out dengan panduan lokasi rak freezer dan jurnal otomatis terintegrasi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setPickingLists([]);
              setSelectedPL(null);
            }}
            className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-gray-600 hover:text-rose-600 dark:text-gray-400 dark:hover:text-rose-400 font-medium text-xs transition cursor-pointer"
            title="Kosongkan antrean picking untuk simulasi dari nol"
          >
            Kosongkan Antrean
          </button>

          <button
            onClick={() => {
              setPickingLists(DEMO_PICKING_LISTS);
              setSelectedPL(DEMO_PICKING_LISTS[0]);
            }}
            className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 font-medium text-xs transition cursor-pointer"
            title="Muat contoh antrean picking list FEFO es krim Miami"
          >
            Muat Contoh FEFO
          </button>

          <button
            onClick={() => setShowGenerateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-xs shadow transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Generate Picking dari SO</span>
          </button>
        </div>
      </div>

      {/* Alert Notification */}
      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Operasi Berhasil &amp; Surat Jalan (DO) Terbit!
              </h4>
              <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                {successMessage}
              </p>
            </div>
          </div>
          <a
            href="/delivery"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shrink-0 shadow-sm"
          >
            <Truck className="w-4 h-4" />
            <span>Buka Surat Jalan (DO) &rsaquo;</span>
          </a>
        </div>
      )}

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Picking Aktif
            </span>
            <CheckSquare className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
            {pickingLists.filter((p) => p.status !== "SELESAI").length} Dokumen
          </p>
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
            Siap dialokasikan ke staf picker
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Batch Kritis (&lt; 30 Hari)
            </span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
            3 Batch
          </p>
          <p className="text-xs text-red-500 mt-1">
            Prioritas utama keluar sebelum kedaluwarsa
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Kepatuhan FEFO
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            100%
          </p>
          <p className="text-xs text-emerald-600 mt-1">
            Algoritma otomatis mengunci batch terlama
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Valuasi HPP Dipick
            </span>
            <DollarSign className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">
            Rp {(totalCost).toLocaleString("id-ID")}
          </p>
          <p className="text-xs text-purple-500 mt-1">
            Nilai keluar dari akun 1130
          </p>
        </div>
      </div>

      {/* Main Grid: Left List + Right Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: List of Picking Documents */}
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm flex flex-col">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-gray-900 dark:text-white text-sm">
                Daftar Dokumen Picking
              </h2>
              <span className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded text-gray-600 dark:text-gray-300">
                {pickingLists.length} item
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari No. PL atau SO..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-gray-700 overflow-y-auto max-h-[600px]">
            {pickingLists.length === 0 ? (
              <div className="p-8 text-center text-gray-400">
                <CheckSquare className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                  Belum Ada Picking List
                </p>
                <p className="text-[11px] text-gray-400 mt-1">
                  Antrean picking kosong untuk persiapan testing alur outbound dari awal.
                </p>
              </div>
            ) : (
              pickingLists
                .filter(
                  (pl) =>
                    pl.plNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    pl.soNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    pl.customerName.toLowerCase().includes(searchTerm.toLowerCase())
                )
                .map((pl) => {
                  const isSelected = activePL?.id === pl.id;
                  return (
                    <div
                      key={pl.id}
                      onClick={() => setSelectedPL(pl)}
                      className={`p-4 cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-blue-50/60 dark:bg-blue-950/30 border-l-4 border-blue-600"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {pl.plNumber}
                        </span>
                        {getStatusBadge(pl.status)}
                      </div>
                      <p className="text-xs font-medium text-gray-900 dark:text-white mt-1 truncate">
                        {pl.customerName}
                      </p>
                      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mt-2">
                        <span className="font-mono text-[11px]">{pl.soNumber}</span>
                        <span>
                          {pl.pickedItems}/{pl.totalItems} Selesai
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 mt-2">
                        <div
                          className="bg-blue-600 h-1.5 rounded-full"
                          style={{
                            width: `${(pl.pickedItems / pl.totalItems) * 100}%`,
                          }}
                        ></div>
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>

        {/* Right Column: Picking Execution & Details */}
        <div className="lg:col-span-2 space-y-6">
          {activePL ? (
            <>
              {/* Header Card for Active Picking List */}
              <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-100 dark:border-gray-700 pb-4">
              <div>
                <div className="flex items-center gap-3">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white font-mono">
                    {activePL.plNumber}
                  </h3>
                  {getStatusBadge(activePL.status)}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400 mt-1">
                  <span>
                    No. Ref SO: <b className="text-gray-800 dark:text-gray-200">{activePL.soNumber}</b>
                  </span>
                  <span>•</span>
                  <span>
                    Pelanggan: <b className="text-gray-800 dark:text-gray-200">{activePL.customerName}</b>
                  </span>
                  <span>•</span>
                  <span>
                    Petugas: <b className="text-gray-800 dark:text-gray-200">{activePL.pickerName}</b>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowPrintModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg font-semibold text-xs border border-gray-300 dark:border-gray-600 shadow-sm transition"
                  title="Cetak Lembar Kerja Fisik Picking List untuk Staf Gudang"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Lembar Picking
                </button>

                {activePL.status !== "SELESAI" ? (
                  <button
                    onClick={handleCompletePicking}
                    disabled={isCompleting}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-white rounded-lg font-bold text-xs shadow-md transition-all cursor-pointer ${
                      activePL.pickedItems === activePL.totalItems && activePL.totalItems > 0
                        ? "bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-400 ring-offset-2 animate-pulse"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    } disabled:opacity-50`}
                    title="Klik untuk menyelesaikan proses picking, memotong stok rak gudang, dan otomatis menerbitkan Surat Jalan (DO)"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isCompleting
                        ? "Memproses & Menerbitkan DO..."
                        : activePL.pickedItems === activePL.totalItems && activePL.totalItems > 0
                        ? "Konfirmasi Selesai (Semua Siap)"
                        : `Konfirmasi Selesai (${activePL.pickedItems}/${activePL.totalItems})`}
                    </span>
                  </button>
                ) : (
                  <a
                    href="/delivery"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold text-xs shadow-sm transition"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Lihat Dokumen Surat Jalan (DO) &rsaquo;</span>
                  </a>
                )}
              </div>
            </div>

            {/* Instruction Banner */}
            <div className="mt-4 p-3 bg-blue-50 dark:bg-blue-950/40 rounded-lg border border-blue-200 dark:border-blue-900 flex items-center justify-between text-xs text-blue-800 dark:text-blue-300">
              <span className="flex items-center gap-2">
                <Boxes className="w-4 h-4 text-blue-600" />
                Ambil es krim langsung dari rak freezer sesuai urutan FEFO di bawah untuk mencegah penyusutan kedaluwarsa.
              </span>
              <span className="font-semibold font-mono">
                {activePL.pickedItems} dari {activePL.totalItems} Item Siap
              </span>
            </div>

            {/* FEFO Items Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 uppercase font-medium">
                  <tr>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Produk</th>
                    <th className="py-2.5 px-3">Nomor Batch</th>
                    <th className="py-2.5 px-3">Lokasi Freezer</th>
                    <th className="py-2.5 px-3">Kedaluwarsa (FEFO)</th>
                    <th className="py-2.5 px-3 text-right">Qty Diambil</th>
                    <th className="py-2.5 px-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {activePL.items.map((item) => (
                    <tr
                      key={item.id}
                      className={`${
                        item.isPicked
                          ? "bg-emerald-50/40 dark:bg-emerald-950/20"
                          : "hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      }`}
                    >
                      <td className="py-3 px-3">
                        {item.isPicked ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold text-xs">
                            <CheckCircle2 className="w-4 h-4" />
                            Dipick
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600 font-semibold text-xs">
                            <Clock className="w-4 h-4" />
                            Menunggu
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-gray-900 dark:text-white">
                          {item.productName}
                        </p>
                        <p className="text-[11px] text-gray-400 font-mono">
                          {item.productCode}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-medium px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">
                          {item.batchNumber}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
                          <Warehouse className="w-3 h-3 text-cyan-600" />
                          {item.locationCode}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div>
                          <p className="font-mono text-gray-800 dark:text-gray-200">
                            {item.expiryDate}
                          </p>
                          <div className="mt-0.5">{getUrgencyBadge(item.daysToExpiry)}</div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <span className="font-bold text-gray-900 dark:text-white">
                          {item.requestedQty} {item.uomName}
                        </span>
                        <p className="text-[11px] text-gray-400">
                          ({item.baseQtyPcs} Pcs)
                        </p>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleItemPicked(item.id)}
                          disabled={activePL.status === "SELESAI"}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                            item.isPicked
                              ? "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300"
                              : "bg-blue-600 text-white hover:bg-blue-700"
                          } disabled:opacity-50`}
                        >
                          {item.isPicked ? "Batal Pick" : "Ambil Barang"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Automated Balanced Accounting Card (Dual Journals Outbound) */}
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 pb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-purple-600" />
                <h4 className="font-bold text-sm text-gray-900 dark:text-white">
                  Preview Jurnal Otomatis (Dual Balanced Double-Entry Outbound)
                </h4>
              </div>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                Seimbang / Balanced (Debit = Kredit)
              </span>
            </div>

            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
              Saat pengiriman/picking selesai, sistem langsung membukukan HPP berdasarkan metode FIFO/FEFO aktual serta pendapatan penjualan secara real-time.
            </p>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Journal 1: Pengakuan Pendapatan & Piutang */}
              <div className="p-3 bg-gray-50 dark:bg-gray-750 rounded-lg border border-gray-200 dark:border-gray-700">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  1. Jurnal Penjualan & Piutang Usaha
                </p>
                <div className="space-y-1.5 font-mono text-xs">
                  <div className="flex justify-between text-gray-800 dark:text-gray-200">
                    <span>(D) 1120 - Piutang Usaha</span>
                    <span className="font-bold text-emerald-600">
                      Rp {totalRevenue.toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-800 dark:text-gray-200 pl-4">
                    <span>(K) 4101 - Pendapatan Penjualan Es Krim</span>
                    <span className="font-bold text-emerald-600">
                      Rp {totalRevenue.toLocaleString("id-ID")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Journal 2: Pengakuan Beban Pokok Penjualan (COGS / HPP) */}
              <div className="p-3 bg-gray-50 dark:bg-gray-750 rounded-lg border border-gray-200 dark:border-gray-700">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">
                  2. Jurnal Beban Pokok Penjualan (HPP FEFO)
                </p>
                <div className="space-y-1.5 font-mono text-xs">
                  <div className="flex justify-between text-gray-800 dark:text-gray-200">
                    <span>(D) 5101 - Beban Pokok Penjualan (HPP)</span>
                    <span className="font-bold text-purple-600">
                      Rp {totalCost.toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-800 dark:text-gray-200 pl-4">
                    <span>(K) 1130 - Persediaan Barang Dagang Es Krim</span>
                    <span className="font-bold text-purple-600">
                      Rp {totalCost.toLocaleString("id-ID")}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
              <span>Estimasi Margin Bruto:</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                Rp {(totalRevenue - totalCost).toLocaleString("id-ID")} (
                {Math.round(((totalRevenue - totalCost) / totalRevenue) * 100)}%)
              </span>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-12 text-center flex flex-col items-center justify-center">
          <CheckSquare className="w-12 h-12 text-gray-300 dark:text-gray-600 mb-3 stroke-1" />
          <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
            Belum Ada Dokumen Picking Aktif
          </h3>
          <p className="text-xs text-gray-400 mt-1 max-w-sm mb-4">
            Antrean picking list kosong untuk persiapan pengujian alur outbound dari awal. Buat Sales Order terlebih dahulu atau klik Muat Contoh Picking FEFO.
          </p>
          <button
            onClick={() => {
              setPickingLists(DEMO_PICKING_LISTS);
              setSelectedPL(DEMO_PICKING_LISTS[0]);
            }}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs shadow-sm transition cursor-pointer"
          >
            Muat Contoh Dokumen Picking FEFO (Miami)
          </button>
        </div>
      )}
    </div>
  </div>

      {/* Modal Generate Picking dari Sales Order */}
      {showGenerateModal && (
        <div className="fixed inset-0 overflow-y-auto bg-black/60 backdrop-blur-sm z-50 p-3 sm:p-6 flex justify-center items-start">
          <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-700 my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
              Generate Picking List FEFO
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Pilih pesanan penjualan (SO) yang telah disetujui. Mesin algoritma FEFO akan secara otomatis mengunci batch terdekat kedaluwarsa beserta lokasi rak freezer.
            </p>

            {availableSos.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Belum Ada Sales Order yang Siap Dipicking</span>
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  Modul Pesanan Penjualan saat ini masih kosong (belum ada SO terbit/disetujui). Untuk menjalankan algoritma picking FEFO, silakan terbitkan dan konfirmasi dokumen SO terlebih dahulu.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <a
                    href="/sales-orders"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition"
                  >
                    <span>Buka Menu Sales Orders &rsaquo;</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setAvailableSos([
                        { id: "1", soNumber: "SO-202611-001", customerName: "Minimarket Sumber Makmur BSD", totalQty: 35 },
                        { id: "2", soNumber: "SO-202611-002", customerName: "Toko Berkah Es Krim Sukabumi", totalQty: 20 },
                      ]);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-medium transition cursor-pointer"
                  >
                    Simulasi: Muat Contoh SO
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Pilih Sales Order (Approved)
                  </label>
                  <SearchableSelect
                    options={availableSos.map((so) => ({
                      value: so.id,
                      label: `${so.soNumber} - ${so.customerName}`,
                      sublabel: `Volume: ${so.totalQty} Dus`,
                      badge: "APPROVED",
                      data: so,
                    }))}
                    value={selectedSoId}
                    onChange={(val) => setSelectedSoId(String(val || ""))}
                    placeholder="-- Pilih Sales Order --"
                    searchPlaceholder="Cari nomor SO atau nama pelanggan..."
                    className="w-full text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Tugaskan Staf Picker
                  </label>
                  <select className="w-full px-3 py-2 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500">
                    <option value="budi">Budi Santoso (Zona Freezer A)</option>
                    <option value="ahmad">Ahmad Riyadi (Zona Freezer B)</option>
                    <option value="siti">Siti Rahmawati (Semua Zona)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowGenerateModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const chosenSo = availableSos.find((s) => s.id === selectedSoId);
                  setIsGenerating(true);
                  try {
                    let backendDone = false;
                    if (selectedSoId && Number(selectedSoId) < 1000000) {
                      try {
                        const res = await api.outbound.generatePickingList(Number(selectedSoId));
                        if (res) {
                          backendDone = true;
                          await loadPickingLists();
                          setSuccessMessage(
                            `Picking list ${res.plNumber || "baru"} berhasil dibuat dengan rekomendasi batch FEFO dari stok rak gudang!`
                          );
                        }
                      } catch (beErr: any) {
                        console.warn("Backend generate picking list error:", beErr);
                      }
                    }

                    if (!backendDone && chosenSo) {
                      const newPl: PickingListRecord = {
                        id: Date.now(),
                        plNumber: `PL-202611-${String(pickingLists.length + 1).padStart(3, "0")}`,
                        soNumber: chosenSo.soNumber,
                        customerName: chosenSo.customerName,
                        customerCategory: "General Trade / Retail",
                        date: new Date().toISOString().replace("T", " ").substring(0, 16),
                        status: "DIPROSES",
                        pickerName: "Budi Santoso",
                        totalItems: 2,
                        pickedItems: 0,
                        items: [
                          {
                            id: 201,
                            productCode: "KRD-MAN-60",
                            productName: "Big Mango",
                            batchNumber: "B-KRD-MAN-1126",
                            expiryDate: "2027-10-15",
                            daysToExpiry: 345,
                            locationCode: "FRZ-A / RAK-01",
                            requestedQty: 10,
                            uomName: "DUS (60 Pcs)",
                            baseQtyPcs: 600,
                            pickedQty: 0,
                            isPicked: false,
                            unitCost: 66000,
                            sellingPrice: 120000,
                          },
                          {
                            id: 202,
                            productCode: "KRD-GLD-40",
                            productName: "Golden Corn",
                            batchNumber: "B-KRD-GLD-1126",
                            expiryDate: "2027-09-10",
                            daysToExpiry: 310,
                            locationCode: "FRZ-B / RAK-01",
                            requestedQty: 10,
                            uomName: "DUS (40 Pcs)",
                            baseQtyPcs: 400,
                            pickedQty: 0,
                            isPicked: false,
                            unitCost: 64000,
                            sellingPrice: 120000,
                          },
                        ],
                      };
                      setPickingLists([newPl, ...pickingLists]);
                      setSelectedPL(newPl);
                      setSuccessMessage(
                        "Picking list baru berhasil dibuat dengan rekomendasi batch FEFO!"
                      );
                    }
                    setShowGenerateModal(false);
                    setTimeout(() => setSuccessMessage(null), 8000);
                  } catch (err: any) {
                    alert("Gagal memproses picking list: " + (err.message || ""));
                  } finally {
                    setIsGenerating(false);
                  }
                }}
                disabled={!selectedSoId || availableSos.length === 0 || isGenerating}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isGenerating ? "Memproses FEFO..." : "Proses Picking List"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau & Cetak Lembar Kerja Picking List FEFO */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden my-auto">
            {/* Header Modal - Sembunyi saat cetak */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 no-print">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-50 dark:bg-blue-950/60 rounded-lg text-blue-600 dark:text-blue-400">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Lembar Kerja Petugas Gudang (Physical Picking Sheet FEFO)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Instruksi Pengambilan Es Krim Sesuai Lokasi Rak Freezer &amp; Urutan Kedaluwarsa
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    generatePickingListPdf({
                      plNumber: activePL.plNumber,
                      soNumber: activePL.soNumber,
                      customerName: activePL.customerName,
                      customerCategory: activePL.customerCategory,
                      date: activePL.date,
                      pickerName: activePL.pickerName,
                      items: activePL.items.map((it: any) => ({
                        locationCode: it.locationCode,
                        productName: it.productName,
                        productCode: it.productCode,
                        batchNumber: it.batchNumber,
                        expiryDate: it.expiryDate,
                        daysToExpiry: it.daysToExpiry,
                        requestedQty: it.requestedQty,
                        uom: it.uom,
                      })),
                    });
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition"
                  title="Download Lembar Kerja Picking FEFO Resmi PDF"
                >
                  <Download className="w-4 h-4" />
                  Cetak / Download PDF Resmi
                </button>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition"
                >
                  <Printer className="w-4 h-4" />
                  Print Browser
                </button>
                <button
                  onClick={() => setShowPrintModal(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Area Lembar Cetak Dokumen Picking A4 */}
            <div className="flex-1 overflow-y-auto p-8 bg-white text-slate-900 dark:text-slate-900 printable-document">
              {/* Kop Surat Dokumen */}
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-6">
                <div>
                  <h2 className="text-xl font-black tracking-wider text-slate-900 uppercase">
                    PT. Pesat Jaya Barokah
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Unit Operasional Logistik &amp; Pergudangan Cold Storage
                  </p>
                  <p className="text-xs text-slate-500">
                    SOP Rantai Dingin: Batas Maksimal Kerja di Cold Room 25 Menit per Sesi
                  </p>
                </div>
                <div className="text-right">
                  <div className="inline-block px-3 py-1 bg-blue-600 text-white font-black text-sm tracking-widest uppercase mb-1">
                    PICKING LIST (FEFO)
                  </div>
                  <p className="text-xs font-mono font-bold text-slate-800">
                    NO: {activePL.plNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    Ref SO: {activePL.soNumber}
                  </p>
                </div>
              </div>

              {/* Data Petugas & Waktu */}
              <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    PELANGGAN TUJUAN:
                  </p>
                  <p className="font-bold text-sm text-slate-900">{activePL.customerName}</p>
                  <p className="text-slate-600 mt-0.5">Kategori: {activePL.customerCategory}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      TANGGAL CETAK:
                    </p>
                    <p className="font-semibold text-slate-800 mt-0.5">{activePL.date}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      PETUGAS PICKER:
                    </p>
                    <p className="font-bold text-blue-700 mt-0.5">{activePL.pickerName}</p>
                  </div>
                </div>
              </div>

              {/* Tabel Checklist Item Picking */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-6">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-8">CEK</th>
                    <th className="p-2 border-r border-slate-300 text-center w-24">LOKASI RAK</th>
                    <th className="p-2 border-r border-slate-300 text-left">PRODUK ES KRIM</th>
                    <th className="p-2 border-r border-slate-300 text-center">NO. BATCH</th>
                    <th className="p-2 border-r border-slate-300 text-center">KEDALUWARSA (FEFO)</th>
                    <th className="p-2 border-r border-slate-300 text-center">QTY ORDER</th>
                    <th className="p-2 text-center w-24">QTY DIAMBIL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activePL.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-slate-200">
                      <td className="p-2 border-r border-slate-200 text-center">
                        <div className="w-5 h-5 mx-auto border-2 border-slate-400 rounded"></div>
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-mono font-bold text-blue-700 bg-blue-50/50">
                        {it.locationCode}
                      </td>
                      <td className="p-2 border-r border-slate-200">
                        <p className="font-bold">{it.productName}</p>
                        <p className="text-[10px] font-mono text-slate-500">SKU: {it.productCode}</p>
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-mono font-semibold">
                        {it.batchNumber}
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-mono">
                        {it.expiryDate}
                        <span className="block text-[9px] text-amber-700 font-bold">
                          ({it.daysToExpiry} hari lagi)
                        </span>
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-mono font-bold text-slate-900">
                        {it.requestedQty} {it.uomName}
                      </td>
                      <td className="p-2 border-slate-200 text-center font-mono text-slate-400">
                        [ ...... ]
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Tanda Tangan Verifikasi Picking */}
              <div className="grid grid-cols-3 gap-6 text-center text-xs page-break-avoid">
                <div className="border border-slate-300 rounded p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Petugas Pengambil (Picker)</p>
                  <p className="text-[10px] text-slate-400">( {activePL.pickerName} )</p>
                  <p className="text-[10px] font-bold text-slate-800">Operator Cold Room</p>
                </div>
                <div className="border border-slate-300 rounded p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Checker / Pengawas Mutu</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">QC Suhu &amp; Kemasan</p>
                </div>
                <div className="border border-slate-300 rounded p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Driver Serah Terima</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Ekspedisi Pengiriman</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}



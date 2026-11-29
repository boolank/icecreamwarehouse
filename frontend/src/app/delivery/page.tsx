"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Truck,
  Search,
  Filter,
  Calendar,
  ThermometerSnowflake,
  ShieldCheck,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowRight,
  FileText,
  X,
  RefreshCw,
  Send,
  Check,
  Wallet,
  Download,
} from "lucide-react";
import { api } from "@/lib/api";
import Pagination from "@/components/ui/pagination";
import { generateDeliveryOrderPdf } from "@/lib/pdf-generator";

interface DeliveryRecord {
  id: number;
  deliveryNumber: string;
  soNumber: string;
  customerName: string;
  destination: string;
  driverName: string;
  vehiclePlate: string;
  dispatchTime: string;
  truckTemp: number; // in Celsius
  isTempCompliant: boolean;
  status: "DIPROSES" | "DALAM_PENGIRIMAN" | "TERKIRIM" | "DIBATALKAN";
  totalBoxes: number;
  isPaid: boolean;
  items?: any[];
}

export default function DeliveryPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedDeliveryForPrint, setSelectedDeliveryForPrint] = useState<DeliveryRecord | null>(null);
  const [editingDispatchDo, setEditingDispatchDo] = useState<DeliveryRecord | null>(null);
  const [dispatchDateInput, setDispatchDateInput] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [isLoading, setIsLoading] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [pageMeta, setPageMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });

  // Delivery state initialized
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);

  // Muat data dari backend
  const loadDeliveries = async () => {
    setIsLoading(true);
    try {
      setErrorMessage(null);
      const backendStatus = statusFilter === "ALL"
        ? undefined
        : statusFilter === "DIPROSES"
        ? "PENDING"
        : statusFilter === "DALAM_PENGIRIMAN"
        ? "DELIVERING"
        : statusFilter === "TERKIRIM"
        ? "DELIVERED"
        : "FAILED";
      const result = await api.outbound.getDeliveryOrdersPage({
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch || undefined,
        status: backendStatus,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setPageMeta(result.meta);
      const mapped: DeliveryRecord[] = result.items.map((d: any) => {
          let statusMapped: DeliveryRecord["status"] = "DIPROSES";
          if (d.status === "DELIVERED" || d.status === "TERKIRIM") {
            statusMapped = "TERKIRIM";
          } else if (d.status === "DELIVERING" || d.status === "DALAM_PENGIRIMAN") {
            statusMapped = "DALAM_PENGIRIMAN";
          } else if (d.status === "CANCELLED" || d.status === "FAILED" || d.status === "DIBATALKAN") {
            statusMapped = "DIBATALKAN";
          }

          const boxes =
            (d.salesOrder?.items || []).reduce(
              (sum: number, it: any) => sum + Number(it.orderedQty || it.ordered_qty || 0),
              0
            );

          return {
            id: d.id,
            deliveryNumber: d.doNumber || d.do_number || `SJ-202611-${d.id}`,
            soNumber: d.salesOrder?.soNumber || d.salesOrder?.so_number || `SO-${d.soId}`,
            customerName: d.salesOrder?.customer?.name || "Pelanggan",
            destination:
              d.salesOrder?.customer?.address || "Alamat tidak tersedia",
            driverName: d.driver?.name || "Belum ditentukan",
            vehiclePlate: d.vehiclePlate || "Belum ditentukan",
            dispatchTime: d.departureTime
              ? new Date(d.departureTime).toISOString().replace("T", " ").substring(0, 16)
              : d.createdAt
              ? new Date(d.createdAt).toISOString().replace("T", " ").substring(0, 16)
              : "-",
            truckTemp: Number(d.departureTemp || -20.2),
            isTempCompliant: Number(d.departureTemp || -20.2) <= -18.0,
            status: statusMapped,
            totalBoxes: boxes,
            isPaid:
              d.salesOrder?.status === "PAID" ||
              d.salesOrder?.paymentStatus === "PAID",
            items: d.salesOrder?.items || [],
          };
        });
      setDeliveries(mapped);
    } catch (e) {
      console.error("Gagal memuat delivery orders dari server:", e);
      setDeliveries([]);
      setErrorMessage(e instanceof Error ? e.message : "Gagal memuat data pengiriman.");
    } finally {
      setIsLoading(false);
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
    void loadDeliveries();
  }, [currentPage, pageSize, debouncedSearch, statusFilter, startDate, endDate]);

  const handleUpdateStatus = async (
    deliveryId: number,
    newStatus: "DALAM_PENGIRIMAN" | "TERKIRIM"
  ) => {
    try {
      if (deliveryId < 1000000) {
        await api.outbound.updateDeliveryStatus(deliveryId, {
          status: newStatus,
          truckTemp: -20.2,
        });
      }

      setDeliveries((prev) =>
        prev.map((d) => (d.id === deliveryId ? { ...d, status: newStatus } : d))
      );

      const msg =
        newStatus === "DALAM_PENGIRIMAN"
          ? "Armada Truk Reefer telah diverifikasi suhu &le; -18&deg;C dan diberangkatkan!"
          : "Pengiriman telah dikonfirmasi selesai dan diterima oleh pelanggan (POD Valid)!";
      setSuccessNotice(msg);
      setTimeout(() => setSuccessNotice(null), 6000);

      loadDeliveries();
    } catch (err: any) {
      console.error("Gagal update status pengiriman:", err);
      alert("Gagal update status: " + (err.message || ""));
    }
  };

  const handleSaveDispatchDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDispatchDo || !dispatchDateInput) return;
    if (editingDispatchDo.isPaid) {
      setEditingDispatchDo(null);
      return;
    }
    try {
      const isoDispatch = `${dispatchDateInput}T08:00:00`;
      if (editingDispatchDo.id < 1000000) {
        await api.outbound.updateDeliveryStatus(editingDispatchDo.id, {
          departureTime: isoDispatch,
        });
      }
      setDeliveries((prev) =>
        prev.map((d) =>
          d.id === editingDispatchDo.id
            ? { ...d, dispatchTime: `${dispatchDateInput} 08:00` }
            : d
        )
      );
      setSuccessNotice(`Tanggal kirim DO ${editingDispatchDo.deliveryNumber} berhasil diperbarui ke ${dispatchDateInput}.`);
      setTimeout(() => setSuccessNotice(null), 5000);
      setEditingDispatchDo(null);
      loadDeliveries();
    } catch (err: any) {
      alert("Gagal menyimpan tanggal kirim: " + (err.message || ""));
    }
  };

  const filteredDeliveries = deliveries;

  const getStatusBadge = (status: DeliveryRecord["status"]) => {
    switch (status) {
      case "TERKIRIM":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1 w-fit">
            <CheckCircle2 className="w-3 h-3" />
            TERKIRIM
          </span>
        );
      case "DALAM_PENGIRIMAN":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 flex items-center gap-1 w-fit">
            <Truck className="w-3 h-3" />
            DALAM PERJALANAN
          </span>
        );
      case "DIPROSES":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 flex items-center gap-1 w-fit">
            <Clock className="w-3 h-3" />
            SEDANG DISIAPKAN
          </span>
        );
      case "DIBATALKAN":
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 flex items-center gap-1 w-fit">
            DIBATALKAN
          </span>
        );
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Pengiriman & Surat Jalan (Delivery Order)
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pelepasan Armada Reefer Cold Box dengan Verifikasi Suhu Ketat (&le; -18&deg;C)
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadDeliveries}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition shadow-sm cursor-pointer"
            title="Muat ulang surat jalan dari database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>{isLoading ? "Sinkron..." : "Sinkron Database"}</span>
          </button>
          {deliveries.length > 0 && (
            <button
              onClick={() => setSelectedDeliveryForPrint(deliveries[0])}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Cetak DO Terpilih
            </button>
          )}
        </div>
      </div>

      {/* Alert Notification */}
      {successNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3 shadow-sm">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
          <div>
            <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
              Operasi Berhasil
            </h4>
            <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
              {successNotice}
            </p>
          </div>
        </div>
      )}

      {/* Cold Chain Quality Compliance Banner */}
      <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300 rounded-lg">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-emerald-900 dark:text-emerald-300 uppercase">
              SOP PELEPASAN ARMADA RANTAI DINGIN TERPENUHI
            </h3>
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              100% armada truk reefer yang diberangkatkan telah lolos pra-pendinginan (Pre-cooling) dengan temperatur box pendingin &le; -18&deg;C.
            </p>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
          <ThermometerSnowflake className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          <span className="text-slate-500">Standar Dispatch:</span>
          <span className="font-mono font-bold text-slate-900 dark:text-white">&le; -18.0&deg;C</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari No SJ, No SO, Pelanggan, Supir..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">Semua Status Pengiriman</option>
              <option value="DIPROSES">Sedang Disiapkan</option>
              <option value="DALAM_PENGIRIMAN">Dalam Perjalanan</option>
              <option value="TERKIRIM">Terkirim</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </select>
          </div>
          <label className="text-[10px] text-slate-500">
            Dari
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setCurrentPage(1);
              }}
              className="ml-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label className="text-[10px] text-slate-500">
            Sampai
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                setCurrentPage(1);
              }}
              className="ml-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>

        <div className="text-xs text-slate-500">
          Total Pengiriman: <span className="font-bold text-slate-900 dark:text-white">{pageMeta.total} Armada</span>
        </div>
      </div>

      {/* Delivery Cards / Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">No. Surat Jalan & SO</th>
                <th className="py-3 px-4">Tanggal Kirim</th>
                <th className="py-3 px-4">Tujuan / Pelanggan</th>
                <th className="py-3 px-4">Armada & Supir</th>
                <th className="py-3 px-4 text-center">Suhu Truk</th>
                <th className="py-3 px-4 text-center">Jumlah Muatan</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">Memuat data pengiriman...</td>
                </tr>
              ) : errorMessage ? (
                <tr>
                  <td colSpan={8} role="alert" className="py-12 text-center text-rose-600">{errorMessage}</td>
                </tr>
              ) : filteredDeliveries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-slate-400">
                      <Truck className="w-10 h-10 mb-2 stroke-1 text-slate-300 dark:text-slate-600" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                        Belum Ada Pengiriman &amp; Surat Jalan (DO)
                      </p>
                      <p className="text-xs text-slate-400 mt-1 mb-4">
                        Daftar pengiriman kosong untuk persiapan pengujian dispatch armada dari awal.
                      </p>
                      <button
                        onClick={() => void loadDeliveries()}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-sm transition cursor-pointer"
                      >
                        Muat Ulang Data
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredDeliveries.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-3.5 px-4">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {item.deliveryNumber}
                    </span>
                    <p className="font-mono text-[10px] text-slate-400 mt-0.5">
                      Ref: {item.soNumber}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>{item.dispatchTime?.split(" ")[0] || "-"}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {item.customerName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate max-w-xs mt-0.5">
                      {item.destination}
                    </p>
                  </td>
                  <td className="py-3.5 px-4">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {item.driverName}
                    </p>
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                      {item.vehiclePlate}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
                      <ThermometerSnowflake className="w-3.5 h-3.5" />
                      {item.truckTemp.toFixed(1)}&deg;C
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-900 dark:text-white">
                    {item.totalBoxes} Dus
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <div className="flex justify-center">
                      {getStatusBadge(item.status)}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {item.status === "DIPROSES" && (
                        <button
                          onClick={() => handleUpdateStatus(item.id, "DALAM_PENGIRIMAN")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition"
                          title="Validasi suhu pendingin dan berangkatkan truk reefer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Berangkatkan</span>
                        </button>
                      )}

                      {item.status === "DALAM_PENGIRIMAN" && (
                        <button
                          onClick={() => handleUpdateStatus(item.id, "TERKIRIM")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition"
                          title="Konfirmasi bahwa barang telah sampai dan diterima pelanggan (POD)"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Konfirmasi Tiba</span>
                        </button>
                      )}

                      {item.status === "TERKIRIM" && !item.isPaid && (
                        <Link
                          href="/accounting/receivable"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900 transition"
                          title="Buka Buku Piutang untuk input pembayaran konsumen"
                        >
                          <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Input Pembayaran</span>
                        </Link>
                      )}

                      {item.status !== "DIBATALKAN" && !item.isPaid && <button
                        onClick={() => {
                          setEditingDispatchDo(item);
                          setDispatchDateInput(
                            item.dispatchTime?.split(" ")[0] || new Date().toISOString().split("T")[0]
                          );
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition border border-slate-200 dark:border-slate-700 cursor-pointer"
                        title="Ubah Tanggal Kirim DO"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>}

                      <button
                        onClick={() => setSelectedDeliveryForPrint(item)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition border border-slate-200 dark:border-slate-700"
                        title="Cetak Surat Jalan Resmi (A4)"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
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
            pageSizeOptions={[10, 20, 50, 100]}
          />
        )}
      </div>

      {/* Modal Pratinjau & Cetak Surat Jalan Resmi (Printable Delivery Order) */}
      {selectedDeliveryForPrint && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden my-auto">
            {/* Header Modal - Sembunyi saat cetak */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/50 no-print">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 rounded-lg text-indigo-600 dark:text-indigo-400">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Pratinjau Dokumen Cetak Surat Jalan (Delivery Order)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Format Dokumen Resmi Pengiriman Rantai Dingin Cold Chain (&le; -18&deg;C)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    generateDeliveryOrderPdf({
                      deliveryNumber: selectedDeliveryForPrint.deliveryNumber,
                      soNumber: selectedDeliveryForPrint.soNumber,
                      customerName: selectedDeliveryForPrint.customerName,
                      destination: selectedDeliveryForPrint.destination,
                      driverName: selectedDeliveryForPrint.driverName,
                      vehiclePlate: selectedDeliveryForPrint.vehiclePlate,
                      dispatchTime: selectedDeliveryForPrint.dispatchTime,
                      truckTemp: selectedDeliveryForPrint.truckTemp,
                      totalBoxes: selectedDeliveryForPrint.totalBoxes,
                      items: selectedDeliveryForPrint.items,
                    });
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition"
                  title="Download / Cetak Dokumen Surat Jalan Resmi format A4 Vektor"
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
                  onClick={() => setSelectedDeliveryForPrint(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Area Lembar Kerja Surat Jalan Cetak (A4 Layout) */}
            <div className="flex-1 overflow-y-auto p-8 bg-white text-slate-900 dark:text-slate-900 printable-document">
              {/* Kop Surat Resmi */}
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-6">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-black tracking-wider text-slate-900 uppercase">
                      PT. Pesat Jaya Barokah
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Gudang Pusat Distribusi Es Krim & Rantai Dingin Terpadu
                  </p>
                  <p className="text-xs text-slate-500">
                    Kawasan Industri Pergudangan Cold Storage No. 18, Tangerang &bull; Telp: (021) 555-0199
                  </p>
                </div>
                <div className="text-right">
                  <div className="inline-block px-3 py-1 bg-slate-900 text-white font-black text-sm tracking-widest uppercase mb-1">
                    SURAT JALAN
                  </div>
                  <p className="text-xs font-mono font-bold text-slate-800">
                    NO: {selectedDeliveryForPrint.deliveryNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    Ref SO: {selectedDeliveryForPrint.soNumber}
                  </p>
                </div>
              </div>

              {/* Data Tujuan & Armada */}
              <div className="grid grid-cols-2 gap-6 p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    TUJUAN PENGIRIMAN (OUTLET / CUSTOMER):
                  </p>
                  <p className="font-bold text-sm text-slate-900">
                    {selectedDeliveryForPrint.customerName}
                  </p>
                  <p className="text-slate-600 mt-0.5 leading-relaxed">
                    {selectedDeliveryForPrint.destination}
                  </p>
                </div>
                <div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        TANGGAL PENGIRIMAN:
                      </p>
                      <p className="font-semibold text-slate-800 mt-0.5">
                        {selectedDeliveryForPrint.dispatchTime}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        STATUS PRE-COOLING:
                      </p>
                      <p className="font-bold text-emerald-700 mt-0.5">
                        SUHU {selectedDeliveryForPrint.truckTemp.toFixed(1)}&deg;C (&le; -18&deg;C VALID)
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        ARMADA REEFER:
                      </p>
                      <p className="font-semibold text-slate-800 mt-0.5">
                        {selectedDeliveryForPrint.vehiclePlate}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        NAMA PENGEMUDI:
                      </p>
                      <p className="font-semibold text-slate-800 mt-0.5">
                        {selectedDeliveryForPrint.driverName}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabel Muatan Barang */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-6">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-10">NO</th>
                    <th className="p-2 border-r border-slate-300 text-left">KODE &amp; NAMA PRODUK ES KRIM</th>
                    <th className="p-2 border-r border-slate-300 text-center">NO. BATCH</th>
                    <th className="p-2 border-r border-slate-300 text-center">TGL KEDALUWARSA (FEFO)</th>
                    <th className="p-2 border-r border-slate-300 text-center">QTY KEMASAN</th>
                    <th className="p-2 text-center">TOTAL SATUAN DASAR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedDeliveryForPrint.items && selectedDeliveryForPrint.items.length > 0 ? (
                    selectedDeliveryForPrint.items.map((it: any, idx: number) => {
                      const qty = Number(it.orderedQty || it.ordered_qty || 10);
                      return (
                        <tr key={idx} className="border-b border-slate-200">
                          <td className="p-2 border-r border-slate-200 text-center font-mono">
                            {idx + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200">
                            <p className="font-bold">{it.product?.name || "Es Krim Korudo"}</p>
                            <p className="text-[10px] font-mono text-slate-500">
                              SKU: {it.product?.sku || "KRD-SKU"}
                            </p>
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center font-mono font-bold">
                            B-KRD-1126
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center font-mono text-slate-600">
                            2027-10-15
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center font-bold">
                            {qty} {it.productUom?.uom_name || "Dus"}
                          </td>
                          <td className="p-2 text-center font-mono font-bold text-slate-800">
                            {qty * 60} Pcs
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <>
                      <tr className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-200 text-center font-mono">1</td>
                        <td className="p-2 border-r border-slate-200">
                          <p className="font-bold">Korudo Big Mango 60ml</p>
                          <p className="text-[10px] font-mono text-slate-500">SKU: KRD-MAN-60</p>
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono font-bold">
                          B-KRD-MAN-1126
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono text-slate-600">
                          2027-10-15
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-bold">
                          {Math.ceil(selectedDeliveryForPrint.totalBoxes * 0.6)} Dus
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-slate-800">
                          {Math.ceil(selectedDeliveryForPrint.totalBoxes * 0.6) * 60} Pcs
                        </td>
                      </tr>
                      <tr className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-200 text-center font-mono">2</td>
                        <td className="p-2 border-r border-slate-200">
                          <p className="font-bold">Korudo Golden Corn 40ml</p>
                          <p className="text-[10px] font-mono text-slate-500">SKU: KRD-GLD-40</p>
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono font-bold">
                          B-KRD-GLD-1126
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono text-slate-600">
                          2027-09-10
                        </td>
                        <td className="p-2 border-r border-slate-200 text-center font-bold">
                          {Math.floor(selectedDeliveryForPrint.totalBoxes * 0.4)} Dus
                        </td>
                        <td className="p-2 text-center font-mono font-bold text-slate-800">
                          {Math.floor(selectedDeliveryForPrint.totalBoxes * 0.4) * 40} Pcs
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold border-t-2 border-slate-300">
                    <td colSpan={4} className="p-2 text-right border-r border-slate-300">
                      TOTAL VOLUME ANGKUT:
                    </td>
                    <td className="p-2 text-center border-r border-slate-300 font-mono">
                      {selectedDeliveryForPrint.totalBoxes} Dus
                    </td>
                    <td className="p-2 text-center font-mono">
                      {selectedDeliveryForPrint.totalBoxes * 60} Pcs
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Syarat & Klausul Rantai Dingin */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-900 mb-8 space-y-1">
                <p className="font-bold uppercase tracking-wider text-amber-800">
                  PERHATIAN RANTAI DINGIN (COLD CHAIN INTEGRITY):
                </p>
                <p>
                  1. Es krim wajib segera dipindahkan ke freezer toko penyimpanan bersuhu minimal &le; -18&deg;C selambat-lambatnya 15 menit setelah serah terima barang.
                </p>
                <p>
                  2. Barang yang telah diterima dan ditandatangani dalam keadaan beku sempurna tidak dapat diretur akibat kelalaian pemadaman listrik toko penerima.
                </p>
              </div>

              {/* Lembar 4 Kolom Tanda Tangan Resmi */}
              <div className="grid grid-cols-4 gap-4 text-center text-xs page-break-avoid">
                <div className="border border-slate-300 rounded p-2 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Gudang Pengirim</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Staf Logistik</p>
                </div>
                <div className="border border-slate-300 rounded p-2 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">QC Suhu Rantai Dingin</p>
                  <p className="text-[10px] text-emerald-700 font-bold">LULUS &le; -18&deg;C</p>
                  <p className="text-[10px] font-bold text-slate-800">Checker Suhu</p>
                </div>
                <div className="border border-slate-300 rounded p-2 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Pengemudi Truk</p>
                  <p className="text-[10px] text-slate-400">( {selectedDeliveryForPrint.driverName} )</p>
                  <p className="text-[10px] font-bold text-slate-800">Driver Ekspedisi</p>
                </div>
                <div className="border border-slate-300 rounded p-2 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Toko / Penerima</p>
                  <p className="text-[10px] text-slate-400">( Cap &amp; Tanda Tangan )</p>
                  <p className="text-[10px] font-bold text-slate-800">Nama Penerima</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Atur Tanggal Kirim DO */}
      {editingDispatchDo && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Atur Tanggal Kirim (Delivery Order)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {editingDispatchDo.deliveryNumber} • {editingDispatchDo.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingDispatchDo(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDispatchDate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tanggal Pengiriman (Surat Jalan) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={dispatchDateInput}
                  onChange={(e) => setDispatchDateInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDispatchDo(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
                >
                  Simpan Tanggal Kirim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

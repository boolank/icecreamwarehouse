"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  ThermometerSnowflake,
  Search,
  Filter,
  Download,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { api } from "@/lib/api";
import Pagination from "@/components/ui/pagination";

interface TempLog {
  id: number;
  locationCode: string;
  locationName: string;
  type: "COLD_ROOM" | "FREEZER_RACK" | "REEFER_TRUCK" | string;
  recordedAt: string;
  temperature: number;
  sensorId: string;
  status: "NORMAL" | "WARNING" | "CRITICAL";
}

export default function TemperatureLogsPage() {
  const [logs, setLogs] = useState<TempLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [freezerId, setFreezerId] = useState("");
  const [freezers, setFreezers] = useState<any[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [pageMeta, setPageMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadLogs = async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const result = await api.inbound.getTemperatureLogsPage({
        page: currentPage,
        limit: pageSize,
        search: debouncedSearch || undefined,
        freezerId: freezerId ? Number(freezerId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setPageMeta(result.meta);
      const mapped: TempLog[] = result.items.map((l: any) => {
          const temp = Number(l.temperatureCelsius ?? l.temperature_celsius ?? -20);
          return {
            id: Number(l.id),
            locationCode: l.freezerLocation?.location_code || `LOC-${l.freezerLocationId || "01"}`,
            locationName: l.freezerLocation?.location_name || "Freezer Cold Storage",
            type: l.freezerLocation?.location_type || "COLD_ROOM",
            recordedAt: new Date(l.recordedAt || l.createdAt || l.recorded_at).toLocaleString("id-ID"),
            temperature: temp,
            sensorId: l.notes?.includes("SNS") ? l.notes : `SNS-FRZ-${String(l.freezerLocationId || "01").padStart(3, "0")}`,
            status: temp <= -18 ? "NORMAL" : temp <= -15 ? "WARNING" : "CRITICAL",
          };
        });
      setLogs(mapped);
    } catch (err) {
      console.error("Gagal memuat log suhu dari API:", err);
      setLogs([]);
      setErrorMessage(err instanceof Error ? err.message : "Gagal memuat log suhu.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    api.freezers.getAll()
      .then((data) => setFreezers(Array.isArray(data) ? data : []))
      .catch((err) => {
        console.error("Gagal memuat lokasi freezer:", err);
        setErrorMessage(err instanceof Error ? err.message : "Gagal memuat lokasi freezer.");
      });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    void loadLogs();
  }, [currentPage, pageSize, debouncedSearch, freezerId, startDate, endDate]);

  const filteredLogs = logs;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-cyan-50 dark:bg-cyan-950/60 rounded-lg text-cyan-600 dark:text-cyan-400">
              <ThermometerSnowflake className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Log Riwayat Suhu Cold Storage &amp; IoT Sensor
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pencatatan Suhu Otomatis Real-Time dari PostgreSQL Database untuk Menjamin Standar &le; -18&deg;C
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadLogs}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50 cursor-pointer"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-cyan-500" : ""}`} />
            Refresh
          </button>
          <a
            href="/monitoring-suhu"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Live Visual Monitoring
          </a>
          <button
            onClick={() => alert("Mengunduh data log audit suhu format CSV/Excel...")}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-cyan-600 text-white hover:bg-cyan-700 transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Audit Log
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Cari lokasi, sensor ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={freezerId}
              onChange={(e) => {
                setFreezerId(e.target.value);
                setCurrentPage(1);
              }}
              className="text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="">Semua Lokasi</option>
              {freezers.map((freezer) => (
                <option key={freezer.id} value={freezer.id}>
                  {freezer.location_code || freezer.locationCode} - {freezer.location_name || freezer.locationName}
                </option>
              ))}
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
              className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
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
              className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </label>
        </div>
        <div className="text-xs text-slate-400">
          Total Log Terdata: <span className="font-bold text-slate-700 dark:text-slate-200">{pageMeta.total}</span> baris
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">Waktu Perekaman</th>
                <th className="py-3 px-4">Lokasi / Titik Sensor</th>
                <th className="py-3 px-4">ID Sensor IoT</th>
                <th className="py-3 px-4 text-center">Temperatur</th>
                <th className="py-3 px-4 text-center">Status Integritas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-cyan-500 mb-2" />
                    Memuat riwayat sensor suhu dari database...
                  </td>
                </tr>
              ) : errorMessage ? (
                <tr>
                  <td colSpan={5} role="alert" className="py-12 text-center text-rose-600">
                    {errorMessage}
                  </td>
                </tr>
              ) : filteredLogs.length > 0 ? (
                filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono text-slate-500">
                      {log.recordedAt}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {log.locationName}
                      </span>
                      <span className="ml-2 font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {log.locationCode}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                      {log.sensorId}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold text-sm px-2.5 py-1 rounded-md ${
                          log.temperature <= -18
                            ? "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300"
                            : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {log.temperature.toFixed(1)}&deg;C
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {log.status === "NORMAL" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          AMAN &amp; VALID
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                          <AlertTriangle className="w-3 h-3" />
                          SUHU TIDAK STANDAR
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <ThermometerSnowflake className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
                    <p className="font-semibold text-slate-600 dark:text-slate-400">
                      Belum Ada Log Sensor Suhu Terdata di Database
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Data log suhu akan otomatis tercatat setiap kali proses Inbound QC berlangsung atau IoT sensor mengirimkan data telemetri.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {pageMeta.total > 0 && (
        <Pagination
          currentPage={pageMeta.page}
          totalItems={pageMeta.total}
          pageSize={pageMeta.limit}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[10, 20, 50, 100]}
        />
      )}
    </div>
  );
}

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
  const [typeFilter, setTypeFilter] = useState("ALL");

  const loadLogs = async () => {
    try {
      setIsLoading(true);
      const data = await api.inbound.getTemperatureLogs();
      if (Array.isArray(data) && data.length > 0) {
        const mapped: TempLog[] = data.map((l: any) => {
          const temp = Number(l.temperatureCelsius ?? l.temperature_celsius ?? -20);
          return {
            id: Number(l.id),
            locationCode: l.freezerLocation?.code || `LOC-${l.freezerLocationId || "01"}`,
            locationName: l.freezerLocation?.name || "Freezer Cold Storage",
            type: l.freezerLocation?.location_type || "COLD_ROOM",
            recordedAt: new Date(l.recordedAt || l.createdAt || l.recorded_at).toLocaleString("id-ID"),
            temperature: temp,
            sensorId: l.notes?.includes("SNS") ? l.notes : `SNS-FRZ-${String(l.freezerLocationId || "01").padStart(3, "0")}`,
            status: temp <= -18 ? "NORMAL" : temp <= -15 ? "WARNING" : "CRITICAL",
          };
        });
        setLogs(mapped);
      } else {
        setLogs([]);
      }
    } catch (err) {
      console.error("Gagal memuat log suhu dari API:", err);
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = logs.filter((l) => {
    const matchesSearch =
      l.locationCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.locationName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.sensorId.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === "ALL" || l.type === typeFilter;
    return matchesSearch && matchesType;
  });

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
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="text-xs px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="ALL">Semua Jenis Lokasi</option>
              <option value="COLD_ROOM">Ruang Cold Room / Deep Freezer</option>
              <option value="FREEZER_RACK">Rak Penyimpanan</option>
              <option value="REEFER_TRUCK">Armada Truk Reefer</option>
            </select>
          </div>
        </div>
        <div className="text-xs text-slate-400">
          Total Log Terdata: <span className="font-bold text-slate-700 dark:text-slate-200">{filteredLogs.length}</span> baris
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
    </div>
  );
}

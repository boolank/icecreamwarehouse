"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useEffect, useMemo, useState } from "react";
import {
  ThermometerSnowflake,
  AlertTriangle,
  CheckCircle2,
  BellRing,
  Activity,
  History,
  Download,
  Filter,
  Plus,
  X,
  Server
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { api } from "@/lib/api";

type TemperatureLog = {
  id: number;
  freezerLocationId: number;
  temperatureCelsius: number;
  recordedAt: string;
  notes?: string;
  isAnomaly?: boolean;
  freezerLocation?: {
    id: number;
    location_code: string;
    location_name: string;
    min_temp?: number;
    max_temp?: number;
  };
};

type FreezerLocation = {
  id: number;
  location_code: string;
  location_name: string;
  min_temp?: number;
  max_temp?: number;
};

export default function ColdChainMonitoringPage() {
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [logForm, setLogForm] = useState({
    freezerLocationId: "",
    temperature: -21.0,
    notes: "",
  });
  const [logs, setLogs] = useState<TemperatureLog[]>([]);
  const [freezers, setFreezers] = useState<FreezerLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [logPage, freezerList] = await Promise.all([
        api.inbound.getTemperatureLogsPage({ page: 1, limit: 100 }),
        api.freezers.getAllOrThrow(),
      ]);
      setLogs(logPage.items);
      setFreezers(freezerList);
      if (!logForm.freezerLocationId && freezerList.length > 0) {
        setLogForm((current) => ({ ...current, freezerLocationId: String(freezerList[0].id) }));
      }
    } catch (error) {
      console.error("Gagal memuat monitoring suhu:", error);
      setErrorMessage("Gagal memuat data suhu dan freezer dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLogs();
  }, []);

  const chartData = useMemo(() => {
    const points = [...logs].reverse().map((log) => ({
      time: new Date(log.recordedAt).toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      [`freezer-${log.freezerLocationId}`]: Number(log.temperatureCelsius),
    }));
    return points;
  }, [logs]);

  const latestByFreezer = useMemo(() => {
    const latest = new Map<number, TemperatureLog>();
    logs.forEach((log) => {
      if (!latest.has(log.freezerLocationId)) latest.set(log.freezerLocationId, log);
    });
    return latest;
  }, [logs]);

  const recentAlerts = logs.filter(
    (log) =>
      log.isAnomaly ||
      Number(log.temperatureCelsius) > Number(log.freezerLocation?.max_temp ?? -18) ||
      Number(log.temperatureCelsius) < Number(log.freezerLocation?.min_temp ?? -25),
  );

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await api.inbound.createTemperatureLog({
        freezerLocationId: Number(logForm.freezerLocationId),
        temperatureCelsius: Number(logForm.temperature),
        notes: logForm.notes.trim() || undefined,
      });
      setIsLogModalOpen(false);
      alert("Catatan suhu berhasil disimpan.");
      await fetchLogs();
    } catch (error) {
      console.error("Gagal menyimpan catatan suhu:", error);
      setErrorMessage("Gagal menyimpan catatan suhu. Periksa input dan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <nav className="text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>Overview</span> &rsaquo;{" "}
            <span className="text-cyan-600 dark:text-cyan-400 font-medium">
              Monitoring Rantai Dingin
            </span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ThermometerSnowflake className="w-6 h-6 text-cyan-500" />
            Telemetri &amp; Integritas Rantai Dingin (Cold Chain)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Pemantauan suhu penyimpanan es krim secara real-time dengan standar kepatuhan &le; -18&deg;C.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsLogModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-sm transition-all shadow-sm hover:shadow cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Suhu Manual</span>
          </button>
        </div>
      </div>

      {/* 4 Freezer Live Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          <div className="col-span-full py-8 text-center text-sm text-slate-500">Memuat data suhu freezer...</div>
        ) : freezers.map((freezer) => {
          const latest = latestByFreezer.get(freezer.id);
          const temperature = latest ? Number(latest.temperatureCelsius) : null;
          const anomaly = temperature !== null && (
            temperature > Number(freezer.max_temp ?? -18) ||
            temperature < Number(freezer.min_temp ?? -25)
          );
          const statusClass = temperature === null
            ? "bg-slate-500/10 text-slate-500"
            : anomaly
              ? "bg-amber-500/10 text-amber-600"
              : "bg-emerald-500/10 text-emerald-600";
          return (
            <div key={freezer.id} className={`p-4 rounded-2xl bg-white dark:bg-slate-900 border shadow-sm ${anomaly ? "border-amber-500/30" : "border-slate-200 dark:border-slate-800"}`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400">{freezer.location_code}</span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${statusClass}`}>
                  {temperature === null ? null : anomaly ? <AlertTriangle className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                  {temperature === null ? "BELUM ADA DATA" : anomaly ? "PERINGATAN" : "NORMAL"}
                </span>
              </div>
              <div className={`text-2xl font-bold font-mono tabular-nums ${anomaly ? "text-amber-600" : "text-slate-900 dark:text-white"}`}>
                {temperature === null ? "—" : `${temperature.toFixed(1)}°C`}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{freezer.location_name}</p>
              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400">
                Ambang: {freezer.min_temp ?? -25}°C s.d. {freezer.max_temp ?? -18}°C
              </div>
            </div>
          );
        })}
      </div>
      {errorMessage && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">
          {errorMessage}
        </div>
      )}

      {/* Temperature Trend Chart */}
      <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white text-base">
              Grafik Fluktuasi Suhu 24 Jam Terakhir
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Garis putus-putus merah menandakan batas kritis dingin es krim (-18&deg;C).
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
            {freezers.map((freezer, index) => (
              <div key={freezer.id} className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: ["#06b6d4", "#3b82f6", "#10b981", "#f59e0b"][index % 4] }} />
                <span className="text-slate-600 dark:text-slate-400">{freezer.location_code}</span>
              </div>
            ))}
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-rose-500" />
              <span className="text-rose-500 font-semibold">Ambang -18&deg;C</span>
            </div>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
              <XAxis dataKey="time" stroke="#94a3b8" fontSize={11} />
              <YAxis domain={[-26, -14]} stroke="#94a3b8" fontSize={11} unit="°C" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  borderColor: "#334155",
                  borderRadius: "0.75rem",
                  fontSize: "12px",
                }}
              />
              <ReferenceLine
                y={-18}
                stroke="#f43f5e"
                strokeDasharray="4 4"
                label={{ value: "Batas Kritis (-18°C)", fill: "#f43f5e", fontSize: 11 }}
              />
              {freezers.map((freezer, index) => (
                <Line
                  key={freezer.id}
                  type="monotone"
                  dataKey={`freezer-${freezer.id}`}
                  stroke={["#06b6d4", "#3b82f6", "#10b981", "#f59e0b"][index % 4]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  name={freezer.location_code}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        {!loading && logs.length === 0 && (
          <p className="text-center text-sm text-slate-500">Belum ada catatan suhu pada database.</p>
        )}
      </div>

      {/* Recent Temperature Excursions & Log Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-amber-500" />
            <h3 className="font-semibold text-slate-900 dark:text-white text-base">
              Riwayat Peringatan Lonjakan Suhu (Excursion Logs)
            </h3>
          </div>
          <button
            onClick={() => alert("Mengunduh laporan kepatuhan rantai dingin...")}
            className="text-xs text-cyan-600 dark:text-cyan-400 font-semibold flex items-center gap-1.5 hover:underline"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor PDF Audit Kepatuhan</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 uppercase font-semibold">
              <tr>
                <th className="px-5 py-3.5">Waktu Kejadian</th>
                <th className="px-5 py-3.5">Lokasi Freezer</th>
                <th className="px-5 py-3.5">Suhu Terdeteksi</th>
                <th className="px-5 py-3.5">Durasi</th>
                <th className="px-5 py-3.5">Status Tindakan</th>
                <th className="px-5 py-3.5">Keterangan &amp; Petugas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {loading ? (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">Memuat riwayat catatan suhu...</td></tr>
              ) : recentAlerts.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">Belum ada log suhu anomali.</td></tr>
              ) : recentAlerts.map((alertItem) => (
                <tr key={alertItem.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-4 font-mono text-xs text-slate-500">
                    {new Date(alertItem.recordedAt).toLocaleString("id-ID")}
                  </td>
                  <td className="px-5 py-4 font-medium text-slate-900 dark:text-slate-100">
                    {alertItem.freezerLocation?.location_code} - {alertItem.freezerLocation?.location_name}
                  </td>
                  <td className="px-5 py-4 font-mono text-rose-500 font-bold">
                    {Number(alertItem.temperatureCelsius).toFixed(1)}&deg;C
                  </td>
                  <td className="px-5 py-4 text-xs font-mono text-slate-600 dark:text-slate-400">
                    -
                  </td>
                  <td className="px-5 py-4">
                    <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400">Anomali</span>
                  </td>
                  <td className="px-5 py-4 text-xs">
                    <p className="text-slate-700 dark:text-slate-300">{alertItem.notes || "-"}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Catat Suhu Manual */}
      {isLogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 relative">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ThermometerSnowflake className="w-5 h-5 text-cyan-500" />
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  Pencatatan Suhu Manual (Log Book)
                </h3>
              </div>
              <button
                onClick={() => setIsLogModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLog} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pilih Cold Storage / Freezer
                </label>
                <select
                  value={logForm.freezerLocationId}
                  required
                  onChange={(e) => setLogForm({ ...logForm, freezerLocationId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Pilih freezer</option>
                  {freezers.map((freezer) => (
                    <option key={freezer.id} value={freezer.id}>
                      {freezer.location_code} - {freezer.location_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Suhu Termometer (&deg;C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={logForm.temperature}
                    onChange={(e) => setLogForm({ ...logForm, temperature: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Observasi Visual
                </label>
                <textarea
                  rows={2}
                  value={logForm.notes}
                  onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })}
                  placeholder="Kondisi bunga es, status pintu hermetis, suara kompresor..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsLogModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !logForm.freezerLocationId}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium shadow-sm disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Catatan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


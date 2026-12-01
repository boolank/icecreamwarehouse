"use client";

import React, { useState, useEffect } from "react";
import {
  Landmark,
  Calendar,
  Download,
  Printer,
  CheckCircle2,
  AlertCircle,
  Building,
  CreditCard,
  Wallet,
  ShieldCheck,
  RefreshCw,
  Building2,
} from "lucide-react";
import { api } from "@/lib/api";
import { generateBalanceSheetPdf } from "@/lib/pdf-generator";

export default function BalanceSheetPage() {
  const [asOfDate, setAsOfDate] = useState(new Date().toISOString().split("T")[0]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Live Data State
  const [assetsData, setAssetsData] = useState<{ items: any[]; total: number }>({ items: [], total: 0 });
  const [liabilitiesData, setLiabilitiesData] = useState<{ items: any[]; total: number }>({ items: [], total: 0 });
  const [equityData, setEquityData] = useState<{ items: any[]; retainedEarnings?: number; total: number }>({
    items: [],
    retainedEarnings: 0,
    total: 0,
  });
  const [totalLiabilitiesAndEquity, setTotalLiabilitiesAndEquity] = useState(0);
  const [isBalanced, setIsBalanced] = useState(true);

  const fetchBalanceSheet = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.accounting.getBalanceSheetOrThrow();
      const data = res?.data || res;
      if (data) {
        setAssetsData(data.assets || { items: [], total: 0 });
        setLiabilitiesData(data.liabilities || { items: [], total: 0 });
        setEquityData(data.equity || { items: [], retainedEarnings: 0, total: 0 });
        setTotalLiabilitiesAndEquity(Number(data.totalLiabilitiesAndEquity || 0));
        setIsBalanced(data.isBalanced !== false);
        if (data.asOfDate) setAsOfDate(data.asOfDate);
      }
    } catch (e) {
      console.error("Failed fetching balance sheet:", e);
      setLoadError("Gagal memuat laporan neraca dari database.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchBalanceSheet();
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {loadError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">{loadError}</div>}
      {/* Kop Cetak Formal */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-4">
        <h2 className="text-xl font-black uppercase text-slate-900">PT. Pesat Jaya Barokah</h2>
        <p className="text-xs text-slate-600">Pergudangan Rantai Dingin Terpadu & Distributor Es Krim</p>
        <p className="text-xs text-slate-600 font-bold mt-1">Laporan Neraca Keuangan (Balance Sheet) per {asOfDate}</p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-purple-50 dark:bg-purple-950/60 rounded-lg text-purple-600 dark:text-purple-400">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Laporan Neraca (Balance Sheet)
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
                  PT. Pesat Jaya Barokah
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Posisi Keuangan Nyata: Total Aset, Kewajiban & Ekuitas Bersih Distributor Es Krim
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchBalanceSheet}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-purple-500" : ""}`} />
            Segarkan
          </button>
          <button
            onClick={() => {
              generateBalanceSheetPdf({
                asOfDate,
                assets: assetsData.items.map((it: any) => ({
                  code: it.accountCode || it.account_code || it.code || "",
                  name: it.accountName || it.account_name || it.name || "Akun Aset",
                  balance: Number(it.balance || 0),
                })),
                liabilities: liabilitiesData.items.map((it: any) => ({
                  code: it.accountCode || it.account_code || it.code || "",
                  name: it.accountName || it.account_name || it.name || "Kewajiban",
                  balance: Number(it.balance || 0),
                })),
                equity: equityData.items.map((it: any) => ({
                  code: it.accountCode || it.account_code || it.code || "",
                  name: it.accountName || it.account_name || it.name || "Ekuitas",
                  balance: Number(it.balance || 0),
                })),
                totalAssets: assetsData.total || 0,
                totalLiabilities: liabilitiesData.total || 0,
                totalEquity: equityData.total || 0,
                totalLiabilitiesAndEquity: totalLiabilitiesAndEquity || 0,
                isBalanced: !!isBalanced,
              });
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition cursor-pointer"
            title="Download Dokumen Neraca Resmi PDF"
          >
            <Printer className="w-4 h-4" />
            Cetak Neraca (PDF)
          </button>
        </div>
      </div>

      {/* Balance Verification Banner */}
      <div
        className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isBalanced
            ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800/60"
            : "bg-rose-50 border-rose-200 dark:bg-rose-950/30 dark:border-rose-800/60"
        }`}
      >
        <div className="flex items-center gap-3">
          {isBalanced ? (
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/60 rounded-lg text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          ) : (
            <div className="p-2 bg-rose-100 dark:bg-rose-900/60 rounded-lg text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-5 h-5" />
            </div>
          )}
          <div>
            <h3
              className={`text-sm font-bold ${
                isBalanced
                  ? "text-emerald-900 dark:text-emerald-200"
                  : "text-rose-900 dark:text-rose-200"
              }`}
            >
              {isBalanced
                ? "PERSAMAAN AKUNTANSI TEPAT & SEIMBANG"
                : "NERACA BELUM SEIMBANG"}
            </h3>
            <p
              className={`text-xs ${
                isBalanced
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
              }`}
            >
              Total Aset (Rp {assetsData.total.toLocaleString("id-ID")}) = Total Liabilitas & Ekuitas (Rp{" "}
              {totalLiabilitiesAndEquity.toLocaleString("id-ID")})
            </p>
          </div>
        </div>

        <div className="text-right">
          <span className="text-xs text-slate-500 dark:text-slate-400 block">Posisi per Tanggal:</span>
          <span className="font-mono text-sm font-bold text-slate-800 dark:text-slate-200">
            {asOfDate}
          </span>
        </div>
      </div>

      {/* Two Column Layout: Assets vs Liabilities & Equity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* LEFT COLUMN: ASSETS */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              AKTIVA (ASSETS)
            </h2>
            <span className="font-mono text-base font-bold text-blue-600 dark:text-blue-400">
              Rp {assetsData.total.toLocaleString("id-ID")}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {assetsData.items.length === 0 ? (
              <div className="py-4 text-slate-400 text-center">Belum ada akun aset tercatat.</div>
            ) : (
              assetsData.items.map((item, idx) => (
                <div key={idx} className="py-2.5 flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span className="font-medium">
                    <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                    {item.accountName}
                  </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-white">
                    Rp {Number(item.debit - item.credit || item.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl flex justify-between items-center text-sm font-bold text-blue-900 dark:text-blue-200 border border-blue-200 dark:border-blue-900/60">
            <span>TOTAL AKTIVA / ASET</span>
            <span className="font-mono text-base">
              Rp {assetsData.total.toLocaleString("id-ID")}
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN: LIABILITIES & EQUITY */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden p-6 space-y-6">
          {/* Liabilities Section */}
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                KEWAJIBAN (LIABILITIES)
              </h2>
              <span className="font-mono text-base font-bold text-amber-600 dark:text-amber-400">
                Rp {liabilitiesData.total.toLocaleString("id-ID")}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs mt-2">
              {liabilitiesData.items.length === 0 ? (
                <div className="py-2 text-slate-400 text-center">Belum ada kewajiban tercatat.</div>
              ) : (
                liabilitiesData.items.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex justify-between items-center text-slate-700 dark:text-slate-300">
                    <span className="font-medium">
                      <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                      {item.accountName}
                    </span>
                    <span className="font-mono font-medium text-slate-900 dark:text-white">
                      Rp {Number(item.credit - item.debit || item.amount || 0).toLocaleString("id-ID")}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Equity Section */}
          <div>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                EKUITAS (EQUITY)
              </h2>
              <span className="font-mono text-base font-bold text-purple-600 dark:text-purple-400">
                Rp {equityData.total.toLocaleString("id-ID")}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs mt-2">
              {equityData.items.map((item, idx) => (
                <div key={idx} className="py-2.5 flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span className="font-medium">
                    <span className="font-mono text-slate-400 mr-2">{item.accountCode}</span>
                    {item.accountName}
                  </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-white">
                    Rp {Number(item.credit - item.debit || item.amount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))}
              {equityData.retainedEarnings !== undefined && equityData.retainedEarnings !== 0 && (
                <div className="py-2.5 flex justify-between items-center text-slate-700 dark:text-slate-300 font-semibold">
                  <span className="font-medium text-purple-600 dark:text-purple-400">
                    Laba / (Rugi) Bersih Berjalan
                  </span>
                  <span className="font-mono font-bold">
                    Rp {Number(equityData.retainedEarnings).toLocaleString("id-ID")}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl flex justify-between items-center text-sm font-bold text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-900/60">
            <span>TOTAL PASIVA (KEWAJIBAN &amp; EKUITAS)</span>
            <span className="font-mono text-base">
              Rp {totalLiabilitiesAndEquity.toLocaleString("id-ID")}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}


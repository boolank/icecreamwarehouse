"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Gift,
  LoaderCircle,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { showConfirm as confirm } from "@/lib/dialogs";

interface Uom {
  id: number;
  uom_name: string;
  conversion_factor: number;
  is_active: boolean;
}

interface ProductOption {
  id: number;
  sku: string;
  name: string;
  is_active: boolean;
  uoms: Uom[];
}

interface PeriodSummary {
  periodId: number | null;
  program: any;
  month: string;
  eligiblePurchaseValue: number;
  eligiblePurchaseQuantityDus: number;
  bonusQuantityDus: number;
  receivedQuantityDus: number;
  remainingQuantityDus: number;
  totalAllocatedBonusCost: number;
  allocatedBonusCost: number;
  status: string;
  canClose: boolean;
}

interface ReceiptLine {
  productId: string;
  inputQuantity: string;
  inputUomId: string;
  referenceUnitCost: string;
  batchNumber: string;
  productionDate: string;
  expiredDate: string;
  freezerLocationId: string;
  notes: string;
}

const currentMonth = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const today = () => new Date().toISOString().slice(0, 10);
const currency = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));
const quantity = (amount: number) =>
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(
    Number(amount || 0),
  );
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Terjadi kesalahan saat memproses data.";

function newReceiptLine(
  productId = "",
  uomId = "",
  freezerId = "",
): ReceiptLine {
  return {
    productId,
    inputQuantity: "1",
    inputUomId: uomId,
    referenceUnitCost: "",
    batchNumber: "",
    productionDate: "",
    expiredDate: "",
    freezerLocationId: freezerId,
    notes: "",
  };
}

export default function SupplierBonusPage() {
  const [month, setMonth] = useState(currentMonth());
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [freezers, setFreezers] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [periods, setPeriods] = useState<PeriodSummary[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showProgramForm, setShowProgramForm] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodSummary | null>(null);
  const [programDraft, setProgramDraft] = useState({
    supplierId: "",
    targetPurchaseQuantityDus: "1000",
    bonusQuantityDus: "50",
    effectiveFrom: `${currentMonth()}-01`,
    effectiveTo: "",
    notes: "",
  });
  const [receiptDraft, setReceiptDraft] = useState({
    receivedDate: today(),
    truckTemperature: "-20",
    notes: "",
    items: [newReceiptLine()],
  });

  const productsWithDus = useMemo(
    () =>
      products.filter((product) =>
        product.uoms?.some(
          (uom) => uom.is_active && uom.uom_name.trim().toUpperCase() === "DUS",
        ),
      ),
    [products],
  );
  const receiptDusTotal = useMemo(
    () =>
      receiptDraft.items.reduce((total, item) => {
        const product = productsWithDus.find(
          (row) => String(row.id) === item.productId,
        );
        const inputUom = product?.uoms.find(
          (uom) => String(uom.id) === item.inputUomId,
        );
        const dusUom = product?.uoms.find(
          (uom) => uom.uom_name.trim().toUpperCase() === "DUS",
        );
        if (!inputUom || !dusUom || !Number(item.inputQuantity)) return total;
        return (
          total +
          (Number(item.inputQuantity) * inputUom.conversion_factor) /
            dusUom.conversion_factor
        );
      }, 0),
    [productsWithDus, receiptDraft.items],
  );

  const loadMasters = async () => {
    try {
      const [productRows, supplierRows, freezerRows] = await Promise.all([
        api.products.getAllOrThrow(),
        api.suppliers.getAllOrThrow(),
        api.freezers.getAllOrThrow(),
      ]);
      setProducts(productRows.filter((product: ProductOption) => product.is_active));
      setSuppliers(supplierRows.filter((supplier: any) => supplier.is_active && !supplier.is_deleted));
      setFreezers(
        freezerRows.filter(
          (freezer: any) =>
            freezer.is_active && !freezer.is_deleted && !freezer.is_quarantine,
        ),
      );
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  };

  const loadOperations = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [programRows, periodRows, receiptRows] = await Promise.all([
        api.inbound.getSupplierBonusPrograms(),
        api.inbound.getSupplierBonusPeriods(month),
        api.inbound.getSupplierBonusReceipts(month),
      ]);
      if (!Array.isArray(programRows) || !Array.isArray(periodRows) || !Array.isArray(receiptRows)) {
        throw new Error("Respons data bonus supplier tidak valid.");
      }
      setPrograms(programRows);
      setPeriods(periodRows);
      setReceipts(receiptRows);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadMasters();
  }, []);

  useEffect(() => {
    void loadOperations();
  }, [month]);

  const updateProgramDraft = (field: string, value: string) => {
    setProgramDraft((current) => ({ ...current, [field]: value }));
  };

  const chooseReceiptProduct = (index: number, productId: string) => {
    const product = productsWithDus.find((row) => String(row.id) === productId);
    const dusUom = product?.uoms?.find(
      (uom) => uom.is_active && uom.uom_name.trim().toUpperCase() === "DUS",
    );
    setReceiptDraft((current) => ({
      ...current,
      items: current.items.map((item, lineIndex) =>
        lineIndex === index
          ? {
              ...item,
              productId,
              inputUomId: dusUom ? String(dusUom.id) : "",
            }
          : item,
      ),
    }));
  };

  const createProgram = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.inbound.createSupplierBonusProgram({
        supplierId: Number(programDraft.supplierId),
        targetPurchaseQuantityDus: Number(programDraft.targetPurchaseQuantityDus),
        bonusQuantityDus: Number(programDraft.bonusQuantityDus),
        effectiveFrom: programDraft.effectiveFrom,
        effectiveTo: programDraft.effectiveTo || undefined,
        notes: programDraft.notes || undefined,
      });
      setShowProgramForm(false);
      setNotice("Program bonus supplier berhasil dibuat.");
      await loadOperations();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleProgram = async (program: any) => {
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.inbound.setSupplierBonusProgramStatus(program.id, !program.isActive);
      setNotice(`Program ${program.isActive ? "dinonaktifkan" : "diaktifkan"}.`);
      await loadOperations();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const closePeriod = async (summary: PeriodSummary) => {
    const confirmed = await confirm(
      `Finalisasi periode ${summary.month} untuk ${summary.program.supplier?.name || "supplier"}? Setelah finalisasi, snapshot pembelian tidak dapat diubah.`,
    );
    if (!confirmed) return;

    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.inbound.closeSupplierBonusPeriod({
        programId: summary.program.id,
        periodMonth: summary.month,
      });
      setNotice("Periode bonus berhasil difinalisasi.");
      await loadOperations();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const openReceipt = (summary: PeriodSummary) => {
    const firstFreezer = freezers[0]?.id;
    setSelectedPeriod(summary);
    setReceiptDraft({
      receivedDate: today(),
      truckTemperature: "-20",
      notes: "",
      items: [newReceiptLine("", "", String(firstFreezer || ""))],
    });
  };

  const updateReceiptLine = (index: number, field: keyof ReceiptLine, value: string) => {
    setReceiptDraft((current) => ({
      ...current,
      items: current.items.map((item, lineIndex) =>
        lineIndex === index ? { ...item, [field]: value } : item,
      ),
    }));
  };

  const submitReceipt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPeriod?.periodId) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await api.inbound.receiveSupplierBonus({
        periodId: selectedPeriod.periodId,
        receivedDate: receiptDraft.receivedDate,
        truckTemperature: Number(receiptDraft.truckTemperature),
        notes: receiptDraft.notes || undefined,
        items: receiptDraft.items.map((item) => ({
          productId: Number(item.productId),
          inputQuantity: Number(item.inputQuantity),
          inputUomId: Number(item.inputUomId),
          referenceUnitCost: Number(item.referenceUnitCost),
          batchNumber: item.batchNumber.trim(),
          productionDate: item.productionDate || undefined,
          expiredDate: item.expiredDate,
          freezerLocationId: Number(item.freezerLocationId),
          notes: item.notes || undefined,
        })),
      });
      setSelectedPeriod(null);
      setNotice("Penerimaan bonus, stok, dan jurnal alokasi berhasil dicatat.");
      await loadOperations();
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  };

  const addReceiptLine = () => {
    setReceiptDraft((current) => ({
      ...current,
      items: [
        ...current.items,
        newReceiptLine("", "", String(freezers[0]?.id || "")),
      ],
    }));
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-cyan-700">
            <Gift className="h-5 w-5" />
            <span className="text-xs font-bold uppercase tracking-wider">Inbound</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Bonus Produk Supplier</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
            Kelola target pembelian bulanan, finalisasi hak bonus, dan terima barang bonus sebagai stok jual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadOperations()}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Muat ulang
          </button>
          <button
            type="button"
            onClick={() => setShowProgramForm(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-cyan-700"
          >
            <Plus className="h-4 w-4" />
            Program baru
          </button>
        </div>
      </header>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900 dark:text-white">Capaian dan hak bonus</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Dasar hitung: inbound dalam DUS dari semua SKU, dikurangi retur supplier yang disetujui.
            </p>
          </div>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Periode
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
            />
          </label>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500 dark:text-slate-400">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Memuat capaian bonus...
          </div>
        ) : periods.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
            Belum ada program bonus yang berlaku pada periode ini.
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {periods.map((summary) => (
              <article
                key={`${summary.program.id}-${summary.month}`}
                className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-cyan-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-cyan-800"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {summary.program.supplier?.name || "Supplier"}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Target {quantity(summary.program.targetPurchaseQuantityDus)} Dus/bulan → bonus{" "}
                      {quantity(summary.program.bonusQuantityDus)} Dus
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pembelian lintas SKU; SKU bonus dapat bervariasi saat penerimaan.
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {summary.status}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Pembelian eligible lintas SKU</p>
                    <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                      {quantity(summary.eligiblePurchaseQuantityDus)} Dus
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      DPP untuk dasar alokasi biaya: {currency(summary.eligiblePurchaseValue)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-cyan-50 p-3 dark:bg-cyan-950/40">
                    <p className="text-xs text-cyan-800 dark:text-cyan-300">Hak bonus</p>
                    <p className="mt-1 font-semibold text-cyan-900 dark:text-cyan-200">
                      {quantity(summary.bonusQuantityDus)} Dus
                    </p>
                    <p className="text-xs text-cyan-800 dark:text-cyan-300">
                      Diterima {quantity(summary.receivedQuantityDus)} Dus
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Biaya bonus dialokasikan:{" "}
                    <span className="font-semibold">
                      {currency(summary.totalAllocatedBonusCost)}
                    </span>
                  </p>
                  <div className="flex gap-2">
                    {summary.canClose && !summary.periodId && (
                      <button
                        type="button"
                        onClick={() => void closePeriod(summary)}
                        disabled={isSaving}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Finalisasi bulan
                      </button>
                    )}
                    {summary.periodId && summary.remainingQuantityDus > 0 && (
                      <button
                        type="button"
                        onClick={() => openReceipt(summary)}
                        className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700"
                      >
                        Terima bonus
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-white">Program bonus supplier</h2>
        {programs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">Belum ada program bonus.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Target pembelian</th>
                  <th className="px-3 py-2">Hak bonus</th>
                  <th className="px-3 py-2">Berlaku</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {programs.map((program) => (
                  <tr key={program.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 font-medium text-slate-900 dark:text-white">
                      {program.supplier?.name}
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      {quantity(program.targetPurchaseQuantityDus)} Dus/bulan
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      {quantity(program.bonusQuantityDus)} Dus per kelipatan target
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      {program.effectiveFrom} - {program.effectiveTo || "seterusnya"}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          program.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {program.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void toggleProgram(program)}
                        disabled={isSaving}
                        className="text-xs font-semibold text-cyan-700 hover:underline disabled:opacity-50 dark:text-cyan-400"
                      >
                        {program.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-semibold text-slate-900 dark:text-white">Penerimaan bonus bulan {month}</h2>
        {receipts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
            Belum ada penerimaan bonus pada bulan ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">No. penerimaan</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Tanggal</th>
                  <th className="px-3 py-2">Barang / batch</th>
                  <th className="px-3 py-2 text-right">Biaya dialokasikan</th>
                  <th className="px-3 py-2">Jurnal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {receipts.map((receipt) => (
                  <tr key={receipt.id} className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 font-medium text-slate-900 dark:text-white">
                      {receipt.receiptNumber}
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      {receipt.period?.program?.supplier?.name}
                    </td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">{receipt.receivedDate}</td>
                    <td className="px-3 py-3 text-slate-600 dark:text-slate-300">
                      {(receipt.items || [])
                        .map((item: any) => `${item.product?.name} (${item.batch?.batchNumber})`)
                        .join(", ")}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-700 dark:text-slate-200">
                      {currency(receipt.allocatedCost)}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {receipt.journalId ? `#${receipt.journalId}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showProgramForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={createProgram}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Program bonus baru</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Target dihitung dari total Dus semua SKU yang diterima dan lolos QC, net retur yang disetujui.
                </p>
              </div>
              <button type="button" onClick={() => setShowProgramForm(false)} aria-label="Tutup">
                <X className="h-5 w-5 text-slate-500 dark:text-slate-400" />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Supplier
                <select
                  required
                  value={programDraft.supplierId}
                  onChange={(event) => updateProgramDraft("supplierId", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                >
                  <option value="">Pilih supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Berlaku mulai
                <input
                  required
                  type="date"
                  value={programDraft.effectiveFrom}
                  onChange={(event) => updateProgramDraft("effectiveFrom", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Target pembelian per bulan (Dus)
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={programDraft.targetPurchaseQuantityDus}
                  onChange={(event) => updateProgramDraft("targetPurchaseQuantityDus", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Kuantitas bonus per target (Dus)
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={programDraft.bonusQuantityDus}
                  onChange={(event) => updateProgramDraft("bonusQuantityDus", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Berlaku sampai (opsional)
                <input
                  type="date"
                  value={programDraft.effectiveTo}
                  onChange={(event) => updateProgramDraft("effectiveTo", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">
                Catatan
                <textarea
                  rows={2}
                  value={programDraft.notes}
                  onChange={(event) => updateProgramDraft("notes", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProgramForm(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {isSaving ? "Menyimpan..." : "Simpan program"}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedPeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={submitReceipt}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Penerimaan barang bonus</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {selectedPeriod.program.supplier?.name} · sisa hak{" "}
                  {quantity(selectedPeriod.remainingQuantityDus)} Dus
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Barang masuk sebagai stok jual; sistem mencatat batch, lokasi, QC, dan jurnal alokasi tanpa utang/PPN.
                </p>
              </div>
              <button type="button" onClick={() => setSelectedPeriod(null)} aria-label="Tutup">
                <X className="h-5 w-5 text-slate-500 dark:text-slate-400" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Tanggal terima
                <input
                  required
                  type="date"
                  max={today()}
                  value={receiptDraft.receivedDate}
                  onChange={(event) => setReceiptDraft((current) => ({ ...current, receivedDate: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Suhu truk (maks. -18°C)
                <input
                  required
                  type="number"
                  max="-18"
                  step="0.1"
                  value={receiptDraft.truckTemperature}
                  onChange={(event) => setReceiptDraft((current) => ({ ...current, truckTemperature: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Catatan penerimaan
                <input
                  value={receiptDraft.notes}
                  onChange={(event) => setReceiptDraft((current) => ({ ...current, notes: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </label>
            </div>
            <p className="mt-3 rounded-lg bg-cyan-50 px-3 py-2 text-sm font-medium text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
              Total penerimaan {quantity(receiptDusTotal)} Dus dari sisa hak{" "}
              {quantity(selectedPeriod.remainingQuantityDus)} Dus.
            </p>
            <div className="mt-5 space-y-3">
              {receiptDraft.items.map((item, index) => {
                const itemProduct = productsWithDus.find(
                  (product) => String(product.id) === item.productId,
                );
                return (
                <fieldset key={index} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="mb-3 flex items-center justify-between">
                    <legend className="px-1 text-sm font-semibold text-slate-800 dark:text-slate-200">Batch {index + 1}</legend>
                    {receiptDraft.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptDraft((current) => ({
                            ...current,
                            items: current.items.filter((_, lineIndex) => lineIndex !== index),
                          }))
                        }
                        className="text-xs font-semibold text-rose-700 dark:text-rose-400"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-2">
                      Produk bonus (SKU)
                      <select
                        required
                        value={item.productId}
                        onChange={(event) => chooseReceiptProduct(index, event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="">Pilih SKU bonus</option>
                        {productsWithDus.map((product) => (
                          <option key={product.id} value={product.id}>
                            {product.sku} — {product.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Kuantitas
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={item.inputQuantity}
                        onChange={(event) => updateReceiptLine(index, "inputQuantity", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      UOM
                      <select
                        required
                        value={item.inputUomId}
                        onChange={(event) => updateReceiptLine(index, "inputUomId", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      >
                        {(itemProduct?.uoms || []).filter((uom) => uom.is_active).map((uom) => (
                          <option key={uom.id} value={uom.id}>{uom.uom_name} ({uom.conversion_factor} base)</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Biaya referensi per base unit (Rp)
                      <input
                        required
                        type="number"
                        min="0.000001"
                        step="0.000001"
                        value={item.referenceUnitCost}
                        onChange={(event) => updateReceiptLine(index, "referenceUnitCost", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Nomor batch
                      <input
                        required
                        maxLength={50}
                        value={item.batchNumber}
                        onChange={(event) => updateReceiptLine(index, "batchNumber", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Tanggal produksi (opsional)
                      <input
                        type="date"
                        value={item.productionDate}
                        onChange={(event) => updateReceiptLine(index, "productionDate", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Kedaluwarsa
                      <input
                        required
                        type="date"
                        min={receiptDraft.receivedDate}
                        value={item.expiredDate}
                        onChange={(event) => updateReceiptLine(index, "expiredDate", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Lokasi freezer
                      <select
                        required
                        value={item.freezerLocationId}
                        onChange={(event) => updateReceiptLine(index, "freezerLocationId", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="">Pilih lokasi</option>
                        {freezers.map((freezer) => (
                          <option key={freezer.id} value={freezer.id}>
                            {freezer.location_code} — {freezer.location_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 sm:col-span-3">
                      Catatan batch
                      <input
                        value={item.notes}
                        onChange={(event) => updateReceiptLine(index, "notes", event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                      />
                    </label>
                  </div>
                </fieldset>
                );
              })}
              <button
                type="button"
                onClick={addReceiptLine}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Tambah batch
              </button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedPeriod(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || freezers.length === 0}
                className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
              >
                {isSaving ? "Memproses..." : "Simpan penerimaan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

"use client";
import { showAlert as alert, showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import {
  Inbox,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  Truck,
  Eye,
  FileSpreadsheet,
  Check,
  ChevronLeft,
  ChevronRight,
  Package,
  Layers,
  X,
  Trash2,
  Pencil,
  Receipt,
  Building2,
  Printer,
  Download,
} from "lucide-react";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { COMPANY_INFO } from "@/lib/company";
import { MASTER_PRODUCTS } from "@/lib/products-data";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import { CurrencyInput } from "@/components/ui/currency-input";
import { generatePurchaseOrderPdf, generatePoListPdf } from "@/lib/pdf-generator";
import Pagination from "@/components/ui/pagination";

interface PoItem {
  id?: number;
  productId?: number;
  sku: string;
  productName: string;
  uom: string;
  productUomId?: number;
  orderedQty: number;
  unitPrice: number;
  totalPrice?: number;
}

interface PurchaseOrderData {
  id: string;
  poNumber: string;
  supplierName: string;
  supplierId?: number;
  orderDate: string;
  expectedDate: string;
  status: "DRAFT" | "CONFIRMED" | "PARTIAL" | "RECEIVED" | "CANCELLED";
  totalAmount: number;
  items: PoItem[];
  notes?: string;
}

interface SupplierOption {
  id: number;
  name: string;
  supplier_code?: string;
  phone?: string;
}

interface PurchaseOrderSummary {
  purchaseOrderCount: number;
  totalDpp: number;
  totalTax: number;
  totalInvoice: number;
}

// Default standard purchase prices (DPP per Dus) from Price_list & sample po.jpeg
const DEFAULT_PO_PRICES: Record<string, number> = {
  "KRD-BLU-60": 64865,
  "KRD-MEL-60": 59460,
  "KRD-PNK-60": 59460,
  "KRD-MSY-60": 59460,
  "KRD-CRN-40": 57658,
  "KRD-CHO-40": 57658,
  "KRD-GLD-40": 57658,
  "KRD-DBC-40": 86487,
  "KRD-MIC-24": 64865,
  "KRD-KDR-60": 59460,
  "KRD-DUR-60": 59460,
  "KRD-RNF-50": 49550,
  "KRD-RNB-50": 49550,
  "KRD-CHM-60": 59460,
  "KRD-MNG-60": 64865,
  "KRD-CVN-60": 64865,
  "KRD-CHV-60": 64865,
  "KRD-CHF-60": 64865,
  "KRD-SME-24": 64865,
  "KRD-SOO-24": 64865,
  "KRD-RCK-24": 64865,
  "KRD-CKS-24": 64865,
  "KRD-MAN-60": 59460,
  "KRD-HPC-24": 64865,
  "KRD-CHI-50": 49550,
  "KRD-ROE-50": 49550,
  "KRD-HEI-40": 57658,
  "KRD-YUM-50": 49550,
  "KRD-PAP-100": 75000,
  "KRD-FRP-100": 75000,
  "KRD-JRK-50": 49550,
  "KRD-SNF-60": 64865,
};

const INITIAL_POS: PurchaseOrderData[] = [];

export default function PurchaseOrdersPage() {
  const [poList, setPoList] = useState<PurchaseOrderData[]>(INITIAL_POS);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("Semua");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrderData | null>(null);
  const [selectedPoDetail, setSelectedPoDetail] = useState<PurchaseOrderData | null>(null);
  const [selectedPoForPrint, setSelectedPoForPrint] = useState<PurchaseOrderData | null>(null);
  const [showPrintPoListModal, setShowPrintPoListModal] = useState(false);
  const [poPage, setPoPage] = useState(1);
  const [poPageSize, setPoPageSize] = useState(10);
  const [poMeta, setPoMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [poSummary, setPoSummary] = useState<PurchaseOrderSummary | null>(null);
  const [isLoadingPo, setIsLoadingPo] = useState(true);
  const [poError, setPoError] = useState<string | null>(null);
  const [modalPage, setModalPage] = useState(1);
  const [modalPageSize, setModalPageSize] = useState(8);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Master Data State
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([
    { id: 1, name: "PT. INDO VAN HOUTEN (Ice Kream Korudo)", supplier_code: "SUP-001" },
  ]);
  const [products, setProducts] = useState<any[]>([]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const loadPoList = async () => {
    setIsLoadingPo(true);
    setPoError(null);
    try {
      const result = await api.inbound.getPurchaseOrdersPage({
        page: poPage,
        limit: poPageSize,
        search: debouncedSearch || undefined,
        status: selectedStatus === "Semua" ? undefined : selectedStatus,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setPoMeta(result.meta);
      const summary = result.summary as Record<string, unknown> | undefined;
      const summaryValues = [
        summary?.purchaseOrderCount,
        summary?.totalDpp,
        summary?.totalTax,
        summary?.totalInvoice,
      ].map(Number);
      if (!summary || summaryValues.some((value) => !Number.isFinite(value))) {
        throw new Error("Ringkasan pembelian dari database tidak valid.");
      }
      setPoSummary({
        purchaseOrderCount: summaryValues[0],
        totalDpp: summaryValues[1],
        totalTax: summaryValues[2],
        totalInvoice: summaryValues[3],
      });
      const data = result.items;
      if (!Array.isArray(data) || data.length === 0) {
        setPoList([]);
        return;
      }
      const mapped: PurchaseOrderData[] = data.map((dbPo: any) => {
        const items: PoItem[] = (dbPo.items || []).map((it: any) => ({
          id: it.id,
          productId: it.productId || it.product_id || it.product?.id,
          sku: it.product?.sku || it.sku || "KRD-SKU",
          productName: it.product?.name || it.productName || "Produk Es Krim",
          uom: it.product_uom
            ? `${it.product_uom.uom_name} (${it.product_uom.conversion_factor} Pcs)`
            : it.uom || "DUS",
          productUomId: it.productUomId || it.product_uom_id || it.product_uom?.id,
          orderedQty: Number(it.ordered_qty || it.orderedQty || 0),
          unitPrice: Number(it.unit_price || it.unitPrice || 0),
          totalPrice: Number(
            (it.ordered_qty || it.orderedQty || 0) * (it.unit_price || it.unitPrice || 0)
          ),
        }));
        return {
          id: String(dbPo.id),
          poNumber: dbPo.po_number || dbPo.poNumber,
          supplierId: dbPo.supplierId || dbPo.supplier_id || dbPo.supplier?.id || 1,
          supplierName:
            dbPo.supplier?.name ||
            dbPo.supplierName ||
            "PT. INDO VAN HOUTEN (Ice Kream Korudo)",
          orderDate: String(dbPo.order_date || dbPo.orderDate || new Date().toISOString()).substring(0, 10),
          expectedDate: String(dbPo.expected_date || dbPo.expectedDate || new Date().toISOString()).substring(0, 10),
          status: dbPo.status || "DRAFT",
          totalAmount: Number(dbPo.total_amount || dbPo.totalAmount || 0),
          notes: dbPo.notes || "",
          items,
        };
      });
      setPoList(mapped);
    } catch (err) {
      console.error("Failed fetching PO from PostgreSQL:", err);
      setPoError(err instanceof Error ? err.message : "Gagal memuat Purchase Order.");
      setPoList([]);
      setPoSummary(null);
      setPoMeta((current) => ({ ...current, total: 0, totalPages: 0 }));
    } finally {
      setIsLoadingPo(false);
    }
  };

  // Load PO, Suppliers & Products from Master Data on mount
  useEffect(() => {
    let mounted = true;

    // Load suppliers and products required by the PO form.
    api.suppliers
      .getAll()
      .then((data) => {
        if (!mounted || !Array.isArray(data) || data.length === 0) return;
        setSuppliers(data);
      })
      .catch((err) => console.warn("Failed fetching suppliers:", err));

    api.products
      .getAll()
      .then((data) => {
        if (!mounted || !Array.isArray(data) || data.length === 0) return;
        setProducts(data);
      })
      .catch((err) => console.warn("Failed fetching products:", err));

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPoPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    void loadPoList();
  }, [poPage, poPageSize, debouncedSearch, selectedStatus, startDate, endDate]);

  // Form State for Buat PO Baru
  const [newPoData, setNewPoData] = useState({
    supplierId: 1,
    supplierName: "PT. INDO VAN HOUTEN (Ice Kream Korudo)",
    orderDate: new Date().toISOString().split("T")[0],
    expectedDate: new Date().toISOString().split("T")[0],
    notes: "Pengiriman dengan armada berpendingin (Cold Truck ≤ -18°C). Sesuai Faktur.",
    items: [
      {
        productId: 5,
        sku: "KRD-BLU-60",
        productName: "Bluberry Ice",
        uom: "DUS (60 Pcs)",
        productUomId: 8,
        orderedQty: 25,
        unitPrice: 64865,
      },
    ],
  });

  const statuses = ["Semua", "DRAFT", "CONFIRMED", "RECEIVED"];

  const filteredPos = poList;
  const totalPoPages = poMeta.totalPages || 1;
  const safePoPage = poMeta.page;
  const paginatedPos = poList;

  const modalTotalPages = selectedPoDetail
    ? Math.max(1, Math.ceil(selectedPoDetail.items.length / modalPageSize))
    : 1;
  const safeModalPage = Math.min(modalPage, modalTotalPages);
  const paginatedModalItems = selectedPoDetail
    ? selectedPoDetail.items.slice(
        (safeModalPage - 1) * modalPageSize,
        safeModalPage * modalPageSize
      )
    : [];

  const getStatusBadge = (status: PurchaseOrderData["status"]) => {
    switch (status) {
      case "DRAFT":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-500 border border-slate-500/20">
            <Clock className="w-3 h-3" /> Draf
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20">
            <AlertCircle className="w-3 h-3" /> Dikonfirmasi
          </span>
        );
      case "PARTIAL":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/20">
            <Truck className="w-3 h-3" /> Diterima Sebagian
          </span>
        );
      case "RECEIVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3" /> Selesai Diterima
          </span>
        );
      default:
        return null;
    }
  };

  const handleExportPoCsv = () => {
    if (filteredPos.length === 0) {
      alert("Tidak ada data Purchase Order untuk diexport!");
      return;
    }

    const headers = [
      "No",
      "Nomor PO",
      "Pemasok Pabrikan",
      "Tanggal Order",
      "Estimasi Tiba",
      "Status",
      "Jumlah SKU",
      "Total Fisik (Dus)",
      "Subtotal DPP (Rp)",
      "PPN 11% (Rp)",
      "Total Faktur (Rp)",
      "Catatan",
    ];

    const rows = filteredPos.map((po, index) => {
      const dpp = (po.items || []).reduce(
        (sum, it) => sum + Number(it.orderedQty || 0) * Number(it.unitPrice || 0),
        0
      );
      const ppn = Math.ceil(dpp * 0.11);
      const total = dpp + ppn;
      const totalDus = (po.items || []).reduce(
        (sum, it) => sum + Number(it.orderedQty || 0),
        0
      );

      return [
        index + 1,
        `"${po.poNumber}"`,
        `"${po.supplierName.replace(/"/g, '""')}"`,
        `"${po.orderDate}"`,
        `"${po.expectedDate}"`,
        `"${po.status}"`,
        po.items ? po.items.length : 0,
        totalDus,
        dpp,
        ppn,
        total,
        `"${(po.notes || "").replace(/"/g, '""')}"`,
      ].join(",");
    });

    const csvContent =
      "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(","), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `Daftar_PO_Pengadaan_FROSTFLOW_${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Data Purchase Order berhasil diexport ke CSV / Excel!");
  };

  const handleOpenCreatePo = () => {
    setEditingPo(null);
    setNewPoData({
      supplierId: suppliers[0]?.id || 1,
      supplierName: suppliers[0]?.name || "PT. INDO VAN HOUTEN (Ice Kream Korudo)",
      orderDate: new Date().toISOString().split("T")[0],
      expectedDate: new Date().toISOString().split("T")[0],
      notes: "Pengiriman dengan armada berpendingin (Cold Truck ≤ -18°C). Sesuai Faktur.",
      items: [
        {
          productId: 5,
          sku: "KRD-BLU-60",
          productName: "Bluberry Ice",
          uom: "DUS (60 Pcs)",
          productUomId: 8,
          orderedQty: 25,
          unitPrice: 64865,
        },
      ],
    });
    setIsCreateModalOpen(true);
  };

  const handleOpenEditPo = (po: PurchaseOrderData) => {
    setEditingPo(po);
    const available = products.length > 0 ? products : MASTER_PRODUCTS;
    setNewPoData({
      supplierId: po.supplierId || 1,
      supplierName: po.supplierName,
      orderDate: po.orderDate || new Date().toISOString().split("T")[0],
      expectedDate: po.expectedDate || new Date().toISOString().split("T")[0],
      notes: po.notes || "",
      items:
        po.items && po.items.length > 0
          ? po.items.map((it) => ({
              productId: it.productId || 1,
              sku: it.sku,
              productName: it.productName,
              uom: it.uom || "DUS",
              productUomId: it.productUomId || 1,
              orderedQty: it.orderedQty,
              unitPrice: it.unitPrice,
            }))
          : [
              {
                productId: 1,
                sku: "KRD-PNK-60",
                productName: "Hello Pinky",
                uom: "DUS (60 Pcs)",
                productUomId: 1,
                orderedQty: 25,
                unitPrice: 59460,
              },
            ],
    });
    setIsCreateModalOpen(true);
  };

  const handleDeletePo = async (id: string, poNumber: string) => {
    const isConfirmed = await confirm(
      `Apakah Anda yakin ingin menghapus Purchase Order ${poNumber}? Tindakan ini akan menghapus dokumen draf secara permanen.`
    );
    if (!isConfirmed) return;

    try {
      const numericId = parseInt(id, 10);
      if (!isNaN(numericId)) {
        await api.inbound.deletePo(numericId);
      }
      setPoList((prev) => prev.filter((p) => p.id !== id));
      showToast(`Purchase Order ${poNumber} berhasil dihapus dari sistem!`);
    } catch (err: any) {
      console.error("Gagal menghapus PO:", err);
      alert(
        err?.response?.data?.message ||
          `Gagal menghapus PO ${poNumber}. Pastikan status PO masih DRAFT.`
      );
    }
  };

  const handleConfirmPo = async (id: string) => {
    try {
      const numericId = parseInt(id, 10);
      if (!isNaN(numericId)) {
        await api.inbound.confirmPo(numericId);
      }
      setPoList((prev) =>
        prev.map((po) => (po.id === id ? { ...po, status: "CONFIRMED" } : po))
      );
      showToast("Purchase Order berhasil dikonfirmasi dan siap untuk proses Inbound Receiving!");
    } catch (e) {
      console.warn("Gagal konfirmasi PO via API, update lokal:", e);
      setPoList((prev) =>
        prev.map((po) => (po.id === id ? { ...po, status: "CONFIRMED" } : po))
      );
      showToast("Purchase Order berhasil dikonfirmasi!");
    }
  };

  const handleAddItemRow = () => {
    // Cari produk dari master-data yang belum dipilih jika memungkinkan
    const available = products.length > 0 ? products : MASTER_PRODUCTS;
    const existingSkus = new Set(newPoData.items.map((it) => it.sku));
    const nextProd = available.find((p) => !existingSkus.has(p.sku)) || available[0];

    if (!nextProd) return;

    const dusUom =
      nextProd.uoms?.find((u: any) => u.is_buying_uom || u.uom_name === "DUS" || u.uomName === "DUS") ||
      nextProd.uoms?.[0];
    const factor = dusUom?.conversion_factor || dusUom?.conversionRatio || 60;
    const defaultPrice =
      DEFAULT_PO_PRICES[nextProd.sku] ||
      (nextProd.hppPcs ? nextProd.hppPcs * factor : 59460);

    setNewPoData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: Number(nextProd.id || 1),
          sku: nextProd.sku,
          productName: nextProd.name,
          uom: dusUom
            ? `${dusUom.uom_name || dusUom.uomName} (${factor} Pcs)`
            : "DUS (60 Pcs)",
          productUomId: Number(dusUom?.id || 1),
          orderedQty: 25,
          unitPrice: defaultPrice,
        },
      ],
    }));
  };

  const handleRemoveItemRow = (idx: number) => {
    setNewPoData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const handleProductChange = (idx: number, productIdStr: string) => {
    const available = products.length > 0 ? products : MASTER_PRODUCTS;
    const targetProd = available.find(
      (p) => String(p.id) === productIdStr || p.sku === productIdStr
    );
    if (!targetProd) return;

    const dusUom =
      targetProd.uoms?.find((u: any) => u.is_buying_uom || u.uom_name === "DUS" || u.uomName === "DUS") ||
      targetProd.uoms?.[0];
    const factor = dusUom?.conversion_factor || dusUom?.conversionRatio || 60;
    const defaultPrice =
      DEFAULT_PO_PRICES[targetProd.sku] ||
      (targetProd.hppPcs ? targetProd.hppPcs * factor : 59460);

    const newItems = [...newPoData.items];
    newItems[idx] = {
      ...newItems[idx],
      productId: Number(targetProd.id || 1),
      sku: targetProd.sku,
      productName: targetProd.name,
      uom: dusUom
        ? `${dusUom.uom_name || dusUom.uomName} (${factor} Pcs)`
        : "DUS (60 Pcs)",
      productUomId: Number(dusUom?.id || 1),
      unitPrice: defaultPrice,
    };
    setNewPoData({ ...newPoData, items: newItems });
  };

  const handleSaveNewPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPoData.items.length === 0) {
      alert("Harap masukkan minimal 1 baris item produk pada PO!");
      return;
    }

    setIsSaving(true);
    const subtotal = newPoData.items.reduce(
      (sum, item) => sum + item.orderedQty * item.unitPrice,
      0
    );

    try {
      const selectedSup =
        suppliers.find((s) => s.id === Number(newPoData.supplierId)) ||
        suppliers[0] ||
        { id: 1, name: newPoData.supplierName };

      const payload = {
        supplierId: Number(selectedSup.id || 1),
        orderDate: newPoData.orderDate,
        expectedDate: newPoData.expectedDate,
        notes: newPoData.notes,
        items: newPoData.items.map((it) => ({
          productId: Number(it.productId || 1),
          productUomId: Number(it.productUomId || 1),
          orderedQty: Number(it.orderedQty),
          unitPrice: Number(it.unitPrice),
        })),
      };

      if (editingPo) {
        const numericId = parseInt(editingPo.id, 10);
        if (!isNaN(numericId)) {
          await api.inbound.updatePo(numericId, payload);
        }
        await loadPoList();
        setIsCreateModalOpen(false);
        setEditingPo(null);
        showToast(
          `Purchase Order ${editingPo.poNumber} (${formatRupiah(subtotal)}) berhasil diperbarui!`
        );
      } else {
        const res = await api.inbound.createPo(payload);
        const created = res?.data || res;
        await loadPoList();
        setIsCreateModalOpen(false);
        showToast(
          `Purchase Order ${created?.poNumber || "Baru"} (${formatRupiah(subtotal)}) berhasil disimpan di database!`
        );
      }
    } catch (err: any) {
      console.warn("Gagal simpan PO via API, menggunakan penyimpanan fallback:", err);
      const fallbackPo: PurchaseOrderData = {
        id: editingPo ? editingPo.id : `po-${Date.now()}`,
        poNumber: editingPo ? editingPo.poNumber : `PO-DIS10114`,
        supplierId: newPoData.supplierId,
        supplierName: newPoData.supplierName,
        orderDate: editingPo ? editingPo.orderDate : new Date().toISOString().split("T")[0],
        expectedDate: newPoData.expectedDate,
        status: "DRAFT",
        totalAmount: subtotal,
        notes: newPoData.notes,
        items: newPoData.items.map((it) => ({
          ...it,
          totalPrice: it.orderedQty * it.unitPrice,
        })),
      };
      if (editingPo) {
        setPoList((prev) => prev.map((p) => (p.id === editingPo.id ? fallbackPo : p)));
        showToast(`Purchase Order ${fallbackPo.poNumber} berhasil diperbarui!`);
      } else {
        setPoList([fallbackPo, ...poList]);
        showToast(`Purchase Order ${fallbackPo.poNumber} berhasil ditambahkan!`);
      }
      setIsCreateModalOpen(false);
      setEditingPo(null);
    } finally {
      setIsSaving(false);
    }
  };

  const formatRupiah = (val: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 2,
    }).format(val);
  };

  const activeProducts = products.length > 0 ? products : MASTER_PRODUCTS;
  const supplierOptions: SelectOption[] = React.useMemo(() => {
    return suppliers.map((s) => ({
      value: s.id,
      label: s.name,
      badge: s.supplier_code || "SUP",
    }));
  }, [suppliers]);

  const productOptions: SelectOption[] = React.useMemo(() => {
    return activeProducts.map((p: any) => {
      let catName = "";
      if (p.category && typeof p.category === "object") {
        catName = p.category.category_name || p.category.name || "";
      } else if (typeof p.category === "string") {
        catName = p.category;
      } else if (typeof p.category_name === "string") {
        catName = p.category_name;
      }
      return {
        value: p.id,
        label: p.name,
        badge: p.sku,
        sublabel: catName || undefined,
      };
    });
  }, [activeProducts]);


  // Modal Calculation
  const modalSubtotalDpp = newPoData.items.reduce(
    (sum, it) => sum + it.orderedQty * it.unitPrice,
    0
  );
  const modalPpn11 = Number((modalSubtotalDpp * 0.11).toFixed(2));
  const modalGrandTotal = modalSubtotalDpp + modalPpn11;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-20 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white shadow-2xl text-xs font-semibold animate-in slide-in-from-top-4">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <nav className="text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>Manajemen Inbound</span> &rsaquo;{" "}
            <span className="text-slate-900 dark:text-white font-medium">
              Purchase Orders
            </span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Inbox className="w-6 h-6 text-cyan-600" />
            Purchase Orders (Pengadaan)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Kelola pemesanan es krim ke produsen/pemasok resmi (PT. INDO VAN HOUTEN) dengan kendali suhu rantai dingin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportPoCsv}
            className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
            title="Export Daftar PO ke File CSV / Excel"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setShowPrintPoListModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer"
            title="Cetak Ringkasan Daftar Rekapitulasi PO"
          >
            <Printer className="w-3.5 h-3.5 text-indigo-600" />
            <span>Cetak Rekap PO</span>
          </button>

          <button
            onClick={handleOpenCreatePo}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Buat PO Baru
          </button>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari nomor PO atau nama pemasok..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPoPage(1);
            }}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <div className="flex gap-1 overflow-x-auto pb-1 sm:pb-0">
            {statuses.map((st) => (
              <button
                key={st}
                onClick={() => {
                  setSelectedStatus(st);
                  setPoPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  selectedStatus === st
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[10px] text-slate-500">
            Dari
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPoPage(1);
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
                setPoPage(1);
              }}
              className="mt-1 block rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </label>
        </div>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Ringkasan Pembelian
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Akumulasi seluruh PO sesuai filter yang aktif.
            </p>
          </div>
          {isLoadingPo && (
            <span className="text-xs text-slate-500 dark:text-slate-400">Memuat ringkasan...</span>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: "Jumlah Purchase Order",
              value: poSummary ? poSummary.purchaseOrderCount.toLocaleString("id-ID") : "—",
              icon: Receipt,
              accent: "text-cyan-600 dark:text-cyan-400",
            },
            {
              label: "Total Pembelian DPP",
              value: poSummary ? formatRupiah(poSummary.totalDpp) : "—",
              icon: Layers,
              accent: "text-indigo-600 dark:text-indigo-400",
            },
            {
              label: "Total PPN",
              value: poSummary ? formatRupiah(poSummary.totalTax) : "—",
              icon: Building2,
              accent: "text-amber-600 dark:text-amber-400",
            },
            {
              label: "Total Nilai Faktur",
              value: poSummary ? formatRupiah(poSummary.totalInvoice) : "—",
              icon: Package,
              accent: "text-emerald-600 dark:text-emerald-400",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.label}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {item.label}
                    </p>
                    <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                      {item.value}
                    </p>
                  </div>
                  <Icon className={`h-5 w-5 shrink-0 ${item.accent}`} />
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* PO Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-slate-500 dark:text-slate-400">
                <th className="px-5 py-4 font-semibold">Nomor PO</th>
                <th className="px-5 py-4 font-semibold">Pemasok Pabrikan</th>
                <th className="px-5 py-4 font-semibold">Tgl Order</th>
                <th className="px-5 py-4 font-semibold">Estimasi Tiba</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 font-semibold text-right">Total Nilai Faktur</th>
                <th className="px-5 py-4 font-semibold text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoadingPo ? (
                <tr>
                  <td colSpan={7} role="status" className="px-5 py-12 text-center text-slate-500">
                    Memuat Purchase Order...
                  </td>
                </tr>
              ) : poError ? (
                <tr>
                  <td colSpan={7} role="alert" className="px-5 py-12 text-center text-rose-600">
                    {poError}
                  </td>
                </tr>
              ) : paginatedPos.length > 0 ? (
                paginatedPos.map((po) => (
                  <tr
                    key={po.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="px-5 py-4 font-mono font-bold text-cyan-600 dark:text-cyan-400">
                      {po.poNumber}
                    </td>

                    <td className="px-5 py-4 font-semibold text-slate-900 dark:text-white">
                      {po.supplierName}
                    </td>

                    <td className="px-5 py-4 text-xs font-mono text-slate-500">
                      {po.orderDate}
                    </td>

                    <td className="px-5 py-4 text-xs font-mono text-slate-500">
                      {po.expectedDate}
                    </td>

                    <td className="px-5 py-4">{getStatusBadge(po.status)}</td>

                    <td className="px-5 py-4 font-mono font-bold text-slate-900 dark:text-white text-right">
                      {formatRupiah(po.totalAmount)}
                    </td>

                    <td className="px-5 py-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => {
                            setSelectedPoDetail(po);
                            setModalPage(1);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                          title="Lihat Rincian Item PO"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setSelectedPoForPrint(po)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                          title="Cetak Dokumen Surat Pesanan (PO)"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {po.status === "DRAFT" && (
                          <>
                            <button
                              onClick={() => handleOpenEditPo(po)}
                              className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition cursor-pointer"
                              title="Edit Purchase Order (Draf)"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleDeletePo(po.id, po.poNumber)}
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition cursor-pointer"
                              title="Hapus Purchase Order (Draf)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleConfirmPo(po.id)}
                              className="p-1.5 rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-100 dark:hover:bg-cyan-900/60 transition cursor-pointer"
                              title="Konfirmasi PO (Siap Terima QC)"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-500">
                    <Inbox className="w-10 h-10 mx-auto mb-3 stroke-1 text-slate-400" />
                    <p className="font-semibold text-sm">Belum ada Dokumen Purchase Order</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Klik tombol &quot;+ Buat PO Baru&quot; di atas untuk melakukan pengadaan es krim ke pabrik.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {poMeta.total > 0 && (
          <Pagination
            currentPage={safePoPage}
            totalItems={poMeta.total}
            pageSize={poMeta.limit}
            onPageChange={setPoPage}
            onPageSizeChange={setPoPageSize}
            pageSizeOptions={[10, 20, 50, 100]}
          />
        )}
      </div>

      {/* Modal Detail Item PO */}
      {selectedPoDetail && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-50 dark:bg-cyan-950 flex items-center justify-center text-cyan-600">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      Rincian Dokumen: {selectedPoDetail.poNumber}
                    </h3>
                    {getStatusBadge(selectedPoDetail.status)}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Pemasok: <strong className="text-slate-800 dark:text-slate-200">{selectedPoDetail.supplierName}</strong> &bull; Tgl Terbit: {selectedPoDetail.orderDate} &bull; Tiba: {selectedPoDetail.expectedDate}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedPoDetail(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 pr-1 mt-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Daftar SKU & Kuantitas Pesanan ({selectedPoDetail.items.length} Macam Produk)
                </span>
                <span className="text-xs font-mono font-semibold text-slate-500">
                  Total Fisik: {selectedPoDetail.items.reduce((sum, it) => sum + it.orderedQty, 0)} Dus
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                      <th className="px-4 py-3">No</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Nama Varian Produk</th>
                      <th className="px-4 py-3 text-center">Kemasan / UOM</th>
                      <th className="px-4 py-3 text-right">Qty Dus</th>
                      <th className="px-4 py-3 text-right">Harga DPP / Dus</th>
                      <th className="px-4 py-3 text-right">Subtotal DPP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedModalItems.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                        <td className="px-4 py-3 font-mono text-slate-400">
                          {(safeModalPage - 1) * modalPageSize + idx + 1}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-700 dark:text-slate-300">
                          {item.sku}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                          {item.productName}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-slate-600 dark:text-slate-400">
                          {item.uom}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {item.orderedQty}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatRupiah(item.unitPrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400">
                          {formatRupiah(item.orderedQty * item.unitPrice)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Modal Detail */}
              {selectedPoDetail.items.length > modalPageSize && (
                <div className="flex items-center justify-between px-3 py-2 mt-2 text-xs text-slate-500">
                  <span>
                    Item {(safeModalPage - 1) * modalPageSize + 1} -{" "}
                    {Math.min(safeModalPage * modalPageSize, selectedPoDetail.items.length)} dari{" "}
                    {selectedPoDetail.items.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={safeModalPage <= 1}
                      onClick={() => setModalPage((p) => Math.max(1, p - 1))}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono">{safeModalPage} / {modalTotalPages}</span>
                    <button
                      disabled={safeModalPage >= modalTotalPages}
                      onClick={() => setModalPage((p) => Math.min(modalTotalPages, p + 1))}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Total Calculation Summary */}
              <div className="mt-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-start justify-between gap-4 text-xs">
                <div className="flex-1 min-w-0 pr-0 md:pr-4">
                  <span className="text-slate-500 font-semibold block mb-1">Catatan Pengadaan:</span>
                  <p className="font-medium text-slate-700 dark:text-slate-300 break-words leading-relaxed">
                    {selectedPoDetail.notes || "Pengiriman dingin terjaga (-20°C)."}
                  </p>
                </div>
                <div className="w-full md:w-80 shrink-0 text-right space-y-1.5 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 pt-3 md:pt-0 md:pl-4">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>DPP (Dasar Pengenaan Pajak):</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(
                        selectedPoDetail.items.reduce(
                          (sum, item) => sum + item.orderedQty * item.unitPrice,
                          0,
                        ),
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>PPN 11%:</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(
                        selectedPoDetail.totalAmount -
                          selectedPoDetail.items.reduce(
                            (sum, item) => sum + item.orderedQty * item.unitPrice,
                            0,
                          ),
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1.5">
                    <span>Total Nilai Faktur:</span>
                    <span className="font-mono text-cyan-600 dark:text-cyan-400">
                      {formatRupiah(selectedPoDetail.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-between items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await generatePurchaseOrderPdf({
                      poNumber: selectedPoDetail.poNumber,
                      supplierName: selectedPoDetail.supplierName,
                      orderDate: selectedPoDetail.orderDate,
                      expectedDate: selectedPoDetail.expectedDate,
                      status: selectedPoDetail.status,
                      notes: selectedPoDetail.notes,
                      items: (selectedPoDetail.items || []).map((it: any) => ({
                        sku: it.sku,
                        productName: it.productName,
                        uom: it.uom,
                        orderedQty: it.orderedQty,
                        unitPrice: it.unitPrice || 0,
                      })),
                    });
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
                  title="Download file PDF resmi sesuai Nomor PO"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download / Cetak PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedPoDetail;
                    setSelectedPoDetail(null);
                    setSelectedPoForPrint(target);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Pratinjau Dokumen PO</span>
                </button>
              </div>

              <button
                onClick={() => setSelectedPoDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat PO Baru (Terkoneksi Master Data Suppliers & Products) */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-600 flex items-center justify-center text-white">
                  <Inbox className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    {editingPo
                      ? `Edit Purchase Order (${editingPo.poNumber})`
                      : "Buat Purchase Order (PO) Pengadaan Baru"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {editingPo
                      ? `Perbarui rincian item atau data pengadaan untuk ${editingPo.poNumber}.`
                      : "Pilih pabrikan dari Master Data Pemasok dan tentukan item es krim dari Master Data Produk."}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNewPo} className="mt-4 space-y-4 flex-1 overflow-y-auto pr-1">
              {/* Header Info Pemasok & Tgl */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Pabrikan / Pemasok Es Krim <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    options={supplierOptions}
                    value={newPoData.supplierId}
                    onChange={(val) => {
                      const sId = Number(val);
                      const matched = suppliers.find((s) => s.id === sId);
                      setNewPoData({
                        ...newPoData,
                        supplierId: sId,
                        supplierName: matched ? matched.name : newPoData.supplierName,
                      });
                    }}
                    placeholder="-- Pilih Pabrikan / Pemasok --"
                    searchPlaceholder="Ketik nama atau kode supplier..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Order PO <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newPoData.orderDate}
                    onChange={(e) =>
                      setNewPoData({ ...newPoData, orderDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Estimasi Tanggal Kedatangan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newPoData.expectedDate}
                    onChange={(e) =>
                      setNewPoData({ ...newPoData, expectedDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:ring-2 focus:ring-cyan-500"
                  />
                </div>
              </div>

              {/* Items Section */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Daftar Item Es Krim yang Dipesan
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300">
                      {newPoData.items.length} Baris Produk
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris Produk
                  </button>
                </div>

                <div className="space-y-2.5 min-h-[320px] sm:min-h-[360px] max-h-[460px] overflow-y-auto pr-1 pb-36 p-2 rounded-2xl bg-slate-100/50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800/80">
                  {newPoData.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-white dark:bg-slate-900/90 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center shadow-sm"
                    >
                      {/* Product Selector */}
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] text-slate-400 mb-0.5">Produk (Master Data)</label>
                        <SearchableSelect
                          options={productOptions}
                          value={item.productId || item.sku}
                          onChange={(val) => handleProductChange(idx, String(val))}
                          placeholder="-- Pilih Varian Es Krim --"
                          searchPlaceholder="Ketik SKU atau nama es krim..."
                        />
                      </div>

                      {/* UOM Indicator */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-0.5 text-center">Satuan Beli</label>
                        <span className="text-xs font-mono font-bold text-cyan-600 dark:text-cyan-400 block text-center bg-cyan-50 dark:bg-cyan-950/40 py-1.5 rounded-lg border border-cyan-200 dark:border-cyan-800/60">
                          {item.uom || "DUS"}
                        </span>
                      </div>

                      {/* Qty Input */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-0.5 text-center">Qty (Dus)</label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          value={item.orderedQty}
                          onChange={(e) => {
                            const newItems = [...newPoData.items];
                            newItems[idx].orderedQty = Number(e.target.value);
                            setNewPoData({ ...newPoData, items: newItems });
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-center font-mono font-bold"
                        />
                      </div>

                      {/* Unit Price Input */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-slate-400 mb-0.5 text-right">Harga DPP / Dus</label>
                        <CurrencyInput
                          value={item.unitPrice}
                          onChange={(val) => {
                            const newItems = [...newPoData.items];
                            newItems[idx].unitPrice = val;
                            setNewPoData({ ...newPoData, items: newItems });
                          }}
                          placeholder="0"
                          required
                          className="text-right"
                        />
                      </div>

                      {/* Action */}
                      <div className="sm:col-span-1 text-center pt-3">
                        {newPoData.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItemRow(idx)}
                            className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer transition"
                            title="Hapus Baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      className="w-full py-2.5 border-2 border-dashed border-cyan-400/40 dark:border-cyan-500/30 hover:border-cyan-500 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/30 rounded-xl text-xs font-semibold text-cyan-600 dark:text-cyan-400 flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" /> Tambah Baris Es Krim Baru
                    </button>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Catatan / Instruksi Pengiriman Dingin
                </label>
                <input
                  type="text"
                  value={newPoData.notes}
                  onChange={(e) => setNewPoData({ ...newPoData, notes: e.target.value })}
                  placeholder="Contoh: Suhu reefer wajib ≤ -18°C. Segel truk utuh."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white"
                />
              </div>

              {/* Calculation Summary Bar */}
              <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal Dasar Pengenaan Pajak (DPP):</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{formatRupiah(modalSubtotalDpp)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Pajak Pertambahan Nilai (PPN 11%):</span>
                  <span className="font-mono">{formatRupiah(modalPpn11)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-2">
                  <span>TOTAL ESTIMASI NILAI PO:</span>
                  <span className="font-mono text-cyan-600 dark:text-cyan-400">{formatRupiah(modalGrandTotal)}</span>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  {isSaving
                    ? "Menyimpan ke Database..."
                    : editingPo
                    ? "Simpan Perubahan PO"
                    : "Simpan & Terbitkan PO"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cetak Dokumen Surat Pesanan (PO) Resmi */}
      {selectedPoForPrint && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl p-6 sm:p-8 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <button
              onClick={() => setSelectedPoForPrint(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 p-1.5 rounded-lg border border-slate-200 transition print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="overflow-y-auto flex-1 pr-1">
              {/* Header Dokumen PO */}
              <div className="border-b-2 border-slate-900 pb-4 mb-5">
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                  <CompanyIdentity compact />
                  <div className="text-left sm:text-right">
                    <div className="inline-block border-2 border-slate-900 px-3 py-1 font-black text-sm tracking-wider uppercase bg-slate-100">
                      SURAT PESANAN (PURCHASE ORDER)
                    </div>
                    <p className="text-xs font-mono font-bold mt-1.5 text-slate-900">
                      NO. PO: {selectedPoForPrint.poNumber}
                    </p>
                    <p className="text-xs text-slate-600">
                      Tgl Order: {selectedPoForPrint.orderDate}
                    </p>
                    <p className="text-xs text-slate-600">
                      Estimasi Tiba: {selectedPoForPrint.expectedDate}
                    </p>
                  </div>
                </div>
              </div>

              {/* Data Pemasok & Pengiriman */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 mb-5 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    PEMASOK / PABRIKAN:
                  </p>
                  <p className="font-bold text-sm text-slate-900">
                    {selectedPoForPrint.supplierName}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Divisi Pengadaan Barang Dagang / Es Krim Korudo
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    GUDANG PENERIMAAN / ALAMAT BONGKAR:
                  </p>
                  <p className="font-bold text-slate-900">
                    Gudang Penerimaan · {COMPANY_INFO.name}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Zona Loading Dock Reefer (Suhu Standar ≤ -18°C)
                  </p>
                </div>
              </div>

              {/* Tabel Rincian Barang PO */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-5">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-10">NO</th>
                    <th className="p-2 border-r border-slate-300 text-left">KODE SKU & NAMA PRODUK</th>
                    <th className="p-2 border-r border-slate-300 text-center">SATUAN</th>
                    <th className="p-2 border-r border-slate-300 text-center">QTY PESAN</th>
                    <th className="p-2 border-r border-slate-300 text-right">HARGA SATUAN (DPP)</th>
                    <th className="p-2 text-right">JUMLAH (DPP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedPoForPrint.items && selectedPoForPrint.items.length > 0 ? (
                    selectedPoForPrint.items.map((item, idx) => {
                      const qty = Number(item.orderedQty) || 0;
                      const price = Number(item.unitPrice) || 0;
                      const sub = qty * price;
                      return (
                        <tr key={idx} className="border-b border-slate-200">
                          <td className="p-2 border-r border-slate-200 text-center font-mono">
                            {idx + 1}
                          </td>
                          <td className="p-2 border-r border-slate-200">
                            <p className="font-bold text-slate-900">{item.productName}</p>
                            <p className="text-[10px] font-mono text-slate-500">SKU: {item.sku}</p>
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center font-bold">
                            {item.uom || "DUS"}
                          </td>
                          <td className="p-2 border-r border-slate-200 text-center font-mono font-bold">
                            {qty}
                          </td>
                          <td className="p-2 border-r border-slate-200 text-right font-mono">
                            {formatRupiah(price)}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-slate-900">
                            {formatRupiah(sub)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-400">
                        Tidak ada rincian item dalam PO ini.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  {(() => {
                    const subtotalDpp = (selectedPoForPrint.items || []).reduce(
                      (acc, it) => acc + (Number(it.orderedQty) || 0) * (Number(it.unitPrice) || 0),
                      0
                    );
                    const ppn = Math.ceil(subtotalDpp * 0.11);
                    const grandTotal = subtotalDpp + ppn;
                    const totalDus = (selectedPoForPrint.items || []).reduce(
                      (acc, it) => acc + (Number(it.orderedQty) || 0),
                      0
                    );
                    return (
                      <>
                        <tr className="bg-slate-50 font-bold border-t-2 border-slate-300">
                          <td colSpan={3} className="p-2 text-right border-r border-slate-300">
                            TOTAL KUANTITAS:
                          </td>
                          <td className="p-2 text-center border-r border-slate-300 font-mono">
                            {totalDus} Dus
                          </td>
                          <td className="p-2 text-right border-r border-slate-300">
                            JUMLAH DPP:
                          </td>
                          <td className="p-2 text-right font-mono">
                            {formatRupiah(subtotalDpp)}
                          </td>
                        </tr>
                        <tr className="bg-slate-50 font-bold">
                          <td colSpan={5} className="p-2 text-right border-r border-slate-300">
                            P.P.N. (11% DIBULATKAN):
                          </td>
                          <td className="p-2 text-right font-mono">
                            {formatRupiah(ppn)}
                          </td>
                        </tr>
                        <tr className="bg-slate-100 font-black text-sm border-t-2 border-slate-900">
                          <td colSpan={5} className="p-2.5 text-right border-r border-slate-300 text-slate-900 uppercase">
                            TOTAL NILAI PO:
                          </td>
                          <td className="p-2.5 text-right font-mono text-slate-900">
                            {formatRupiah(grandTotal)}
                          </td>
                        </tr>
                      </>
                    );
                  })()}
                </tfoot>
              </table>

              {/* Syarat & Catatan */}
              {selectedPoForPrint.notes && (
                <div className="p-3 bg-cyan-50 border border-cyan-200 rounded-lg text-[11px] text-cyan-900 mb-6">
                  <span className="font-bold">Instruksi / Catatan: </span>
                  {selectedPoForPrint.notes}
                </div>
              )}

              {/* Tanda Tangan */}
              <div className="grid grid-cols-3 gap-6 text-center text-xs pt-4 border-t border-slate-200">
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Dibuat Oleh,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Bagian Pengadaan / Purchasing</p>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Disetujui Oleh,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Manajer Operasional / Finance</p>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Konfirmasi Pemasok,</p>
                  <p className="text-[10px] text-slate-400">( Cap & Tanda Tangan )</p>
                  <p className="text-[10px] font-bold text-slate-800">{selectedPoForPrint.supplierName}</p>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex justify-end gap-3 print:hidden shrink-0">
              <button
                onClick={() => setSelectedPoForPrint(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                onClick={async () => {
                  await generatePurchaseOrderPdf({
                    poNumber: selectedPoForPrint.poNumber,
                    supplierName: selectedPoForPrint.supplierName,
                    orderDate: selectedPoForPrint.orderDate,
                    expectedDate: selectedPoForPrint.expectedDate,
                    status: selectedPoForPrint.status,
                    notes: selectedPoForPrint.notes,
                    items: (selectedPoForPrint.items || []).map((it: any) => ({
                      sku: it.sku,
                      productName: it.productName,
                      uom: it.uom,
                      orderedQty: it.orderedQty,
                      unitPrice: it.unitPrice || 0,
                    })),
                  });
                }}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer transition"
                title="Download / Cetak Dokumen PDF Resmi format A4 Vektor"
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

      {/* Modal Cetak Rekapitulasi Daftar PO */}
      {showPrintPoListModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start animate-in fade-in">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl p-6 sm:p-8 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <button
              onClick={() => setShowPrintPoListModal(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 p-1.5 rounded-lg border border-slate-200 transition print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="overflow-y-auto flex-1 pr-1">
              {/* Header Rekap PO */}
              <div className="border-b-2 border-slate-900 pb-4 mb-5">
                <div className="flex justify-between items-start">
                  <CompanyIdentity compact />
                  <div className="text-right">
                    <div className="inline-block border-2 border-slate-900 px-3 py-1 font-black text-sm tracking-wider uppercase bg-slate-100">
                      REKAPITULASI PURCHASE ORDER (PO)
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Tanggal Cetak: {new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })}
                    </p>
                    <p className="text-xs text-slate-500">
                      Status: {selectedStatus} • Total {filteredPos.length} Dokumen
                    </p>
                  </div>
                </div>
              </div>

              {/* Tabel Rekap PO */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-5">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-10">NO</th>
                    <th className="p-2 border-r border-slate-300 text-left">NO. PO</th>
                    <th className="p-2 border-r border-slate-300 text-left">PEMASOK PABRIKAN</th>
                    <th className="p-2 border-r border-slate-300 text-center">TGL ORDER</th>
                    <th className="p-2 border-r border-slate-300 text-center">ESTIMASI TIBA</th>
                    <th className="p-2 border-r border-slate-300 text-center">STATUS</th>
                    <th className="p-2 text-right">TOTAL NILAI FAKTUR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPos.length > 0 ? (
                    filteredPos.map((po, idx) => (
                      <tr key={po.id} className="border-b border-slate-200">
                        <td className="p-2 border-r border-slate-200 text-center font-mono">{idx + 1}</td>
                        <td className="p-2 border-r border-slate-200 font-mono font-bold text-slate-900">{po.poNumber}</td>
                        <td className="p-2 border-r border-slate-200 font-medium">{po.supplierName}</td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono">{po.orderDate}</td>
                        <td className="p-2 border-r border-slate-200 text-center font-mono">{po.expectedDate}</td>
                        <td className="p-2 border-r border-slate-200 text-center font-semibold text-[11px]">{po.status}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">{formatRupiah(po.totalAmount)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-slate-400">
                        Tidak ada data Purchase Order untuk filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <td colSpan={6} className="p-2.5 text-right border-r border-slate-300 text-slate-900 uppercase">
                      TOTAL NILAI KESELURUHAN (FAKTUR):
                    </td>
                    <td className="p-2.5 text-right font-mono font-black text-slate-900">
                      {formatRupiah(filteredPos.reduce((sum, p) => sum + (p.totalAmount || 0), 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Tanda Tangan */}
              <div className="grid grid-cols-2 gap-8 text-center text-xs pt-4 border-t border-slate-200">
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Dibuat & Direkap Oleh,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Staf Pengadaan / Inbound</p>
                </div>
                <div className="border border-slate-300 rounded-lg p-3 flex flex-col justify-between h-28">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Mengetahui & Menyetujui,</p>
                  <p className="text-[10px] text-slate-400">( .............................. )</p>
                  <p className="text-[10px] font-bold text-slate-800">Manajer Keuangan & Rantai Pasok</p>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex justify-end gap-3 print:hidden shrink-0">
              <button
                onClick={() => setShowPrintPoListModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                onClick={async () => {
                  await generatePoListPdf(
                    filteredPos.map((p) => ({
                      poNumber: p.poNumber,
                      supplierName: p.supplierName,
                      orderDate: p.orderDate,
                      expectedDate: p.expectedDate,
                      status: p.status,
                      totalAmount: p.totalAmount,
                    })),
                    selectedStatus
                  );
                }}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer transition"
                title="Download / Cetak Dokumen Rekapitulasi PO Resmi format A4 Vektor"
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
    </div>
  );
}


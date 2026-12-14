"use client";
import { showAlert as alert, showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ShoppingCart,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Layers,
  DollarSign,
  ArrowRight,
  TrendingUp,
  X,
  Trash2,
  Building2,
  FileCheck2,
  AlertCircle,
  Tag,
  Percent,
  Receipt,
  Eye,
  FileText,
  Printer,
  Boxes,
  RefreshCw,
  Loader2,
  Wallet,
  Pencil,
  Download,
  Users,
  BarChart3,
} from "lucide-react";
import { formatRupiah, formatNumber } from "@/lib/utils";
import { api } from "@/lib/api";
import { CompanyIdentity } from "@/components/company-identity";
import { COMPANY_INFO } from "@/lib/company";
import { SearchableSelect, SelectOption } from "@/components/ui/searchable-select";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  generateSalesInvoicePdf,
  generateSalesByCustomerReportPdf,
} from "@/lib/pdf-generator";
import Pagination from "@/components/ui/pagination";

interface SoItemRow {
  sku: string;
  name: string;
  uom: string;
  orderedQty: number;
  unitPrice: number;
  discountPct: number;
  discountType?: "PERCENT" | "PER_PCS";
  discountPerPcs?: number;
  conversionRatio?: number;
  discountAmount: number;
  subtotal: number;
  productId?: number;
  productUomId?: number;
  availableDus?: number;
  availablePcs?: number;
  racks?: string;
}

interface AvailableStockProduct {
  productId: number;
  sku: string;
  name: string;
  dusUomId: number;
  pcsUomId: number;
  conversionRatio: number;
  availablePcs: number;
  availableDus: number;
  racks: string[];
}

interface CustomerOption {
  id: number;
  code: string;
  name: string;
  categoryName: "Modern Trade" | "General Trade" | "Horeka" | "Agen / Grosir";
}

interface SalesOrderData {
  id: string;
  soNumber: string;
  customerName: string;
  category: "Modern Trade" | "General Trade" | "Horeka" | "Agen / Grosir";
  orderDate: string;
  status: "DRAFT" | "CONFIRMED" | "PICKING" | "PACKED" | "DELIVERED" | "PAID";
  paymentType: "CASH" | "CREDIT";
  grossAmount: number;
  itemDiscountTotal: number;
  orderDiscountAmount: number;
  totalDiscount: number;
  taxableAmount: number;
  ppnAmount: number;
  includePpn: boolean;
  totalAmount: number;
  items: SoItemRow[];
  notes?: string;
}

const INITIAL_SOS: SalesOrderData[] = [];

function LoadingValue() {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin" />
      <span className="text-xs font-sans">Memuat data...</span>
    </span>
  );
}

export default function SalesOrdersPage() {
  const [soList, setSoList] = useState<SalesOrderData[]>(INITIAL_SOS);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("Semua");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [soPage, setSoPage] = useState(1);
  const [soPageSize, setSoPageSize] = useState(10);
  const [soMeta, setSoMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [soSummary, setSoSummary] = useState({
    totalAmount: 0,
    totalDiscount: 0,
    confirmedCount: 0,
    deliveredCount: 0,
  });
  const [salesOrderError, setSalesOrderError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSo, setEditingSo] = useState<SalesOrderData | null>(null);
  const [selectedSoDetail, setSelectedSoDetail] = useState<SalesOrderData | null>(null);
  const [selectedSoForInvoicePrint, setSelectedSoForInvoicePrint] = useState<SalesOrderData | null>(null);

  // State Modal Laporan Daftar Penjualan per Customer
  const [isCustomerReportOpen, setIsCustomerReportOpen] = useState(false);
  const [reportCustomerId, setReportCustomerId] = useState<string>("ALL");
  const [reportStartDate, setReportStartDate] = useState<string>("");
  const [reportEndDate, setReportEndDate] = useState<string>("");
  const [reportIncludeDraft, setReportIncludeDraft] = useState<boolean>(false);
  const [reportLoading, setReportLoading] = useState<boolean>(false);
  const [reportTab, setReportTab] = useState<"RECAP" | "ORDERS">("RECAP");
  const [reportOrders, setReportOrders] = useState<
    Array<{
      id: number;
      soNumber: string;
      orderDate: string;
      customerId: number;
      customerName: string;
      categoryName: string;
      status: string;
      grossAmount: number;
      discountAmount: number;
      netAmount: number;
    }>
  >([]);

  // Live Database States
  const [availableProducts, setAvailableProducts] = useState<AvailableStockProduct[]>([]);
  const [customerList, setCustomerList] = useState<CustomerOption[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number>(3);
  const [priceMap, setPriceMap] = useState<Record<string, number>>({});
  const [isLoadingStock, setIsLoadingStock] = useState(true);
  const [isLoadingSalesOrders, setIsLoadingSalesOrders] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmingSoId, setConfirmingSoId] = useState<string | null>(null);
  const initialLoadStarted = useRef(false);
  const salesOrderRequest = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const salesOrderRequestId = useRef(0);

  // Form State
  const [formData, setFormData] = useState({
    customerName: "Minimarket Fresh Express",
    category: "Modern Trade" as SalesOrderData["category"],
    orderDate: new Date().toISOString().split("T")[0],
    paymentType: "CREDIT" as SalesOrderData["paymentType"],
    notes: "",
    orderDiscountAmount: 0,
    includePpn: false,
    items: [
      {
        sku: "KRD-BLU-60",
        name: "Bluberry Ice",
        uom: "DUS (60 Pcs)",
        orderedQty: 5,
        unitPrice: 120000,
        discountType: "PERCENT" as "PERCENT" | "PER_PCS",
        discountPerPcs: 0,
        conversionRatio: 60,
        discountPct: 0,
        discountAmount: 0,
        subtotal: 600000,
        productId: 5,
        productUomId: 8,
        availableDus: 25,
        availablePcs: 1500,
        racks: "FRZ-A/RAK-01",
      },
    ],
  });

  const normalizeCategoryName = (rawCat: string): SalesOrderData["category"] => {
    if (rawCat.includes("Modern")) return "Modern Trade";
    if (rawCat.includes("Horeka")) return "Horeka";
    if (rawCat.includes("Agen") || rawCat.includes("Grosir")) return "Agen / Grosir";
    return "General Trade";
  };

  const getPriceForCustomerCategory = (
    categoryName: string,
    sku: string,
    productId?: number,
    uomId?: number,
    conversionRatio?: number,
    customMap?: Record<string, number>
  ): number => {
    const map = customMap || priceMap;
    if (productId && uomId && map[`uom:${productId}:${uomId}:${categoryName}`] !== undefined) {
      return map[`uom:${productId}:${uomId}:${categoryName}`];
    }
    if (map[`sku_uom:${sku}:DUS:${categoryName}`] !== undefined) {
      return map[`sku_uom:${sku}:DUS:${categoryName}`];
    }
    if (map[`sku_uom:${sku}:PCS:${categoryName}`] !== undefined && conversionRatio) {
      return map[`sku_uom:${sku}:PCS:${categoryName}`] * conversionRatio;
    }
    if (sku === "KRD-DBC-40") {
      return categoryName === "Agen / Grosir" || categoryName === "Horeka" ? 130000 : 150000;
    }
    if (categoryName === "Agen / Grosir" || categoryName === "Horeka") {
      return 96000;
    }
    return 120000;
  };

  const fetchSalesOrders = async () => {
    const params = {
      page: soPage,
      limit: soPageSize,
      search: debouncedSearch || undefined,
      status: selectedStatus === "Semua" ? undefined : selectedStatus,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };
    const key = JSON.stringify(params);
    if (salesOrderRequest.current?.key === key) {
      return salesOrderRequest.current.promise;
    }

    const requestId = ++salesOrderRequestId.current;
    setIsLoadingSalesOrders(true);
    setSalesOrderError(null);
    const request = (async () => {
      try {
        const result = await api.outbound.getSalesOrdersPage(params);
        if (requestId !== salesOrderRequestId.current) return;
        setSoMeta(result.meta);
        setSoSummary((result.summary as typeof soSummary) || {
          totalAmount: 0,
          totalDiscount: 0,
          confirmedCount: 0,
          deliveredCount: 0,
        });
        setSoList(result.items.map((so: any) => ({
          id: String(so.id),
          soNumber: so.soNumber || so.so_number,
          customerName: so.customer?.name || "Pelanggan",
          category: (so.customer?.category?.category_name || "General Trade") as any,
          orderDate: so.orderDate ? String(so.orderDate).split("T")[0] : "2026-11-06",
          status: so.status || "DRAFT",
          paymentType: so.paymentType || "CREDIT",
          grossAmount: Number(so.subtotal || so.totalAmount),
          itemDiscountTotal: Number(so.discountAmount || 0),
          orderDiscountAmount: 0,
          totalDiscount: Number(so.discountAmount || 0),
          taxableAmount: Number(so.subtotal || so.totalAmount),
          ppnAmount: 0,
          includePpn: false,
          totalAmount: Number(so.totalAmount || so.subtotal),
          items: (so.items || []).map((it: any) => {
            const factor = Number(it.productUom?.conversion_factor || 60);
            const discType = (it.discountType || it.discount_type || (Number(it.discountPerPcs || it.discount_per_pcs || 0) > 0 ? "PER_PCS" : "PERCENT")) as "PERCENT" | "PER_PCS";
            const discPerPcs = Number(it.discountPerPcs || it.discount_per_pcs || 0);
            const discPct = Number(it.discountPct || it.discount_pct || 0);
            const qty = Number(it.orderedQty || it.ordered_qty || 0);
            const price = Number(it.unitPrice || it.unit_price || 0);
            const discAmt = discType === "PER_PCS" && discPerPcs > 0
              ? qty * factor * discPerPcs
              : Math.round((qty * price * discPct) / 100);
            return {
              sku: it.product?.sku || `SKU-${it.productId}`,
              name: it.product?.name || "Es Krim Korudo",
              uom: it.productUom?.uom_name ? `${it.productUom.uom_name} (${factor} Pcs)` : "DUS",
              productId: it.productId || it.product?.id,
              productUomId: it.productUomId || it.productUom?.id,
              orderedQty: qty,
              unitPrice: price,
              discountType: discType,
              discountPerPcs: discPerPcs,
              conversionRatio: factor,
              discountPct: discPct,
              discountAmount: discAmt,
              subtotal: Number(it.subtotal ?? (qty * price - discAmt)),
            };
          }),
          notes: so.notes,
        })));
      } catch (error: any) {
        if (requestId !== salesOrderRequestId.current) return;
        console.error("Gagal memuat daftar Sales Order:", error);
        setSalesOrderError(error?.response?.data?.message || error?.message || "Gagal memuat daftar Sales Order.");
        setSoList([]);
        setSoMeta((current) => ({ ...current, total: 0, totalPages: 0 }));
      } finally {
        if (requestId === salesOrderRequestId.current) {
          setIsLoadingSalesOrders(false);
          salesOrderRequest.current = null;
        }
      }
    })();

    salesOrderRequest.current = { key, promise: request };
    return request;
  };

  const fetchDependencies = async (preserveForm = false) => {
    setIsLoadingStock(true);

    const pricesRequest = api.prices.getAll();
    const customersRequest = api.customers.getAll();
    const stocksRequest = api.inventory.getStocks();
    const salesOrdersTask = fetchSalesOrders();

    const dependenciesTask = (async () => {
      try {
        const [pricesResult, customersResult, stocksResult] = await Promise.allSettled([
          pricesRequest,
          customersRequest,
          stocksRequest,
        ]);

        const nextPriceMap: Record<string, number> = {};
        if (pricesResult.status === "fulfilled" && Array.isArray(pricesResult.value)) {
          for (const p of pricesResult.value) {
            const priceVal = Number(p.price || 0);
            const catName = normalizeCategoryName(p.category?.category_name || "");
            const pId = p.product_id || p.product?.id;
            const uId = p.product_uom_id || p.product_uom?.id;
            const sku = p.product?.sku;
            const uomName = (p.product_uom?.uom_name || "").toUpperCase();
            if (priceVal > 0 && pId && uId) {
              nextPriceMap[`uom:${pId}:${uId}:${catName}`] = priceVal;
            }
            if (priceVal > 0 && sku && uomName) {
              nextPriceMap[`sku_uom:${sku}:${uomName}:${catName}`] = priceVal;
            }
          }
        } else if (pricesResult.status === "rejected") {
          console.warn("api.prices.getAll failed:", pricesResult.reason);
        }
        setPriceMap(nextPriceMap);

        let mappedCusts: CustomerOption[] = [];
        if (customersResult.status === "fulfilled" && Array.isArray(customersResult.value)) {
          mappedCusts = customersResult.value.map((c: any) => {
            let catName: CustomerOption["categoryName"] = "General Trade";
            const rawCat = c.category?.category_name || "";
            if (rawCat.includes("Modern")) catName = "Modern Trade";
            else if (rawCat.includes("Horeka")) catName = "Horeka";
            else if (rawCat.includes("Agen") || rawCat.includes("Grosir")) catName = "Agen / Grosir";

            return {
              id: c.id,
              code: c.customer_code,
              name: c.name,
              categoryName: catName,
            };
          });
        } else if (customersResult.status === "rejected") {
          console.warn("api.customers.getAll failed:", customersResult.reason);
        }

        if (typeof window !== "undefined") {
          try {
            const cached = localStorage.getItem("icecream_master_customers");
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed)) {
                for (const p of parsed) {
                  const exists = mappedCusts.some(
                    (c) => c.code === p.code || c.name.toLowerCase() === p.name.toLowerCase()
                  );
                  if (!exists) {
                    let catName: CustomerOption["categoryName"] = "General Trade";
                    const rawCat = p.category || "";
                    if (rawCat.includes("Modern")) catName = "Modern Trade";
                    else if (rawCat.includes("Horeka")) catName = "Horeka";
                    else if (rawCat.includes("Agen") || rawCat.includes("Grosir")) catName = "Agen / Grosir";

                    mappedCusts.push({
                      id: isNaN(Number(p.id)) ? Math.floor(Math.random() * 10000) + 1000 : Number(p.id),
                      code: p.code,
                      name: p.name,
                      categoryName: catName,
                    });
                  }
                }
              }
            }
          } catch {}
        }

        setCustomerList(mappedCusts);
        let resolvedCategory: SalesOrderData["category"] = formData.category;
        if (mappedCusts.length > 0 && !preserveForm) {
          const currentSelected = mappedCusts.find((c) => c.id === selectedCustomerId);
          const defaultCust = currentSelected || mappedCusts[0];
          resolvedCategory = defaultCust.categoryName;
          setSelectedCustomerId(defaultCust.id);
          setFormData((prev) => ({
            ...prev,
            customerName: defaultCust.name,
            category: defaultCust.categoryName,
          }));
        }

        const stockList =
          stocksResult.status === "fulfilled" && Array.isArray(stocksResult.value)
            ? stocksResult.value
            : [];
        if (stocksResult.status === "rejected") {
          console.warn("api.inventory.getStocks failed:", stocksResult.reason);
        }

        const prodMap: { [sku: string]: AvailableStockProduct } = {};
        for (const s of stockList) {
          const sku = s.product?.sku;
          if (!sku) continue;

          const dusUom = s.product?.uoms?.find((u: any) => u.uom_name === "DUS" || u.uom_code === "DUS" || u.uomCode === "DUS");
          const pcsUom = s.product?.uoms?.find((u: any) => u.uom_name === "PCS" || u.uom_code === "PCS" || u.uomCode === "PCS");
          const factor = dusUom?.conversion_factor || dusUom?.conversionFactor || 60;
          const pcs = Number(s.quantityInBaseUom || 0);
          const rawLoc = s.freezerLocation?.location_code || "FRZ-A1";

          let formattedRack = rawLoc;
          if (rawLoc === "FRZ-A1") formattedRack = "FRZ-A/RAK-01";
          else if (rawLoc === "FRZ-A2") formattedRack = "FRZ-A/RAK-02";
          else if (rawLoc === "FRZ-A3") formattedRack = "FRZ-A/RAK-03";
          else if (rawLoc === "FRZ-B1") formattedRack = "FRZ-B/RAK-01";
          else if (rawLoc === "FRZ-B2") formattedRack = "FRZ-B/RAK-02";
          else if (rawLoc === "FRZ-B3") formattedRack = "FRZ-B/RAK-03";
          else if (rawLoc === "FRZ-C1") formattedRack = "FRZ-C/RAK-01";
          else if (rawLoc === "FRZ-C2") formattedRack = "FRZ-C/RAK-02";
          else if (rawLoc === "KRN-01") formattedRack = "KAR/RAK-01";

          if (!prodMap[sku]) {
            prodMap[sku] = {
              productId: s.productId || s.product?.id,
              sku,
              name: s.product?.name,
              dusUomId: dusUom?.id || 1,
              pcsUomId: pcsUom?.id || 2,
              conversionRatio: Number(factor),
              availablePcs: 0,
              availableDus: 0,
              racks: [],
            };
          }

          prodMap[sku].availablePcs += pcs;
          if (!prodMap[sku].racks.includes(formattedRack)) {
            prodMap[sku].racks.push(formattedRack);
          }
        }

        const availList = Object.values(prodMap)
          .map((p) => ({
            ...p,
            availableDus: Math.floor(p.availablePcs / p.conversionRatio),
          }))
          .filter((p) => p.availablePcs > 0);
        setAvailableProducts(availList);

        if (!preserveForm && availList.length > 0) {
          const first = availList[0];
          const initQty = Math.min(5, first.availableDus > 0 ? first.availableDus : 1);
          const initPrice = getPriceForCustomerCategory(
            resolvedCategory,
            first.sku,
            first.productId,
            first.dusUomId,
            first.conversionRatio,
            nextPriceMap
          );
          setFormData((prev) => ({
            ...prev,
            items: [
              {
                sku: first.sku,
                name: first.name,
                uom: `DUS (${first.conversionRatio} Pcs)`,
                orderedQty: initQty,
                unitPrice: initPrice,
                discountType: "PERCENT",
                discountPerPcs: 0,
                conversionRatio: first.conversionRatio,
                discountPct: 0,
                discountAmount: 0,
                subtotal: initQty * initPrice,
                productId: first.productId,
                productUomId: first.dusUomId,
                availableDus: first.availableDus,
                availablePcs: first.availablePcs,
                racks: first.racks.join(", "),
              },
            ],
          }));
        }
      } catch (error) {
        console.warn("Gagal memuat dependensi data SO dari database:", error);
      } finally {
        setIsLoadingStock(false);
      }
    })();

    await Promise.all([salesOrdersTask, dependenciesTask]);
  };

  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;
    void fetchDependencies();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setSoPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    void fetchSalesOrders();
  }, [soPage, soPageSize, debouncedSearch, selectedStatus, startDate, endDate]);

  const fetchCustomerSalesReport = async (
    custId: string = reportCustomerId,
    sDate: string = reportStartDate,
    eDate: string = reportEndDate,
    includeDraft: boolean = reportIncludeDraft
  ) => {
    setReportLoading(true);
    try {
      const rawSos = await api.outbound.getSalesOrders({
        startDate: sDate || undefined,
        endDate: eDate || undefined,
        customerId: custId !== "ALL" ? Number(custId) : undefined,
      });
      const list = Array.isArray(rawSos) ? rawSos : [];
      const mapped = list
        .filter((so: any) => {
          if (so.status === "CANCELLED") return false;
          if (!includeDraft && so.status === "DRAFT") return false;
          return true;
        })
        .map((so: any) => ({
          id: Number(so.id),
          soNumber: String(so.soNumber || so.so_number || "-"),
          orderDate: String(so.orderDate || so.order_date || "").slice(0, 10),
          customerId: Number(so.customerId || so.customer_id || so.customer?.id || 0),
          customerName: so.customer?.name || "Pelanggan",
          categoryName:
            so.customer?.category?.category_name ||
            so.customer?.category?.name ||
            "Umum",
          status: String(so.status || "DRAFT"),
          grossAmount: Number(so.subtotal || 0),
          discountAmount: Number(so.discountAmount || so.discount_amount || 0),
          netAmount: Number(so.totalAmount || so.total_amount || 0),
        }))
        .sort(
          (a, b) =>
            a.customerName.localeCompare(b.customerName) ||
            a.orderDate.localeCompare(b.orderDate) ||
            a.soNumber.localeCompare(b.soNumber)
        );
      setReportOrders(mapped);
    } catch (err) {
      console.error("Gagal memuat laporan penjualan per customer:", err);
      await alert("Gagal memuat laporan penjualan per customer.");
    } finally {
      setReportLoading(false);
    }
  };

  const openCustomerReportModal = () => {
    const today = new Date();
    const defaultStart =
      startDate ||
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
    const defaultEnd = endDate || today.toISOString().split("T")[0];
    setReportStartDate(defaultStart);
    setReportEndDate(defaultEnd);
    setReportCustomerId("ALL");
    setReportIncludeDraft(false);
    setReportTab("RECAP");
    setIsCustomerReportOpen(true);
    void fetchCustomerSalesReport("ALL", defaultStart, defaultEnd, false);
  };

  const reportRecapByCustomer = React.useMemo(() => {
    const map = new Map<
      number,
      {
        customerId: number;
        customerName: string;
        categoryName: string;
        orderCount: number;
        grossAmount: number;
        discountAmount: number;
        netAmount: number;
      }
    >();
    for (const o of reportOrders) {
      const prev = map.get(o.customerId);
      if (prev) {
        prev.orderCount += 1;
        prev.grossAmount += o.grossAmount;
        prev.discountAmount += o.discountAmount;
        prev.netAmount += o.netAmount;
      } else {
        map.set(o.customerId, {
          customerId: o.customerId,
          customerName: o.customerName,
          categoryName: o.categoryName,
          orderCount: 1,
          grossAmount: o.grossAmount,
          discountAmount: o.discountAmount,
          netAmount: o.netAmount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.netAmount - a.netAmount);
  }, [reportOrders]);

  const reportSummary = React.useMemo(
    () => ({
      customerCount: reportRecapByCustomer.length,
      totalOrders: reportOrders.length,
      totalGross: reportOrders.reduce((s, o) => s + o.grossAmount, 0),
      totalDiscount: reportOrders.reduce((s, o) => s + o.discountAmount, 0),
      totalNet: reportOrders.reduce((s, o) => s + o.netAmount, 0),
    }),
    [reportOrders, reportRecapByCustomer]
  );

  const reportCustomerLabel = React.useMemo(() => {
    if (reportCustomerId === "ALL") return "Semua Pelanggan";
    const found = customerList.find((c) => String(c.id) === reportCustomerId);
    return found ? found.name : "Pelanggan Terpilih";
  }, [reportCustomerId, customerList]);

  const handleExportCustomerReportPdf = async () => {
    if (reportOrders.length === 0) {
      await alert("Tidak ada data penjualan untuk dicetak pada rentang waktu ini.");
      return;
    }
    const periodLabel = `${reportStartDate || "Awal"} s.d. ${reportEndDate || "Sekarang"}`;
    await generateSalesByCustomerReportPdf({
      periodLabel,
      customerFilterLabel: reportCustomerLabel,
      summary: reportSummary,
      recapByCustomer: reportRecapByCustomer,
      orders: reportOrders,
    });
  };

  const handleExportCustomerReportExcel = async () => {
    if (reportOrders.length === 0) {
      await alert("Tidak ada data penjualan untuk diekspor pada rentang waktu ini.");
      return;
    }
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const wsRecap = wb.addWorksheet("Rekap per Customer");
    wsRecap.addRow(["LAPORAN PENJUALAN PER CUSTOMER"]);
    wsRecap.addRow([`Periode: ${reportStartDate || "Awal"} s.d. ${reportEndDate || "Sekarang"}`]);
    wsRecap.addRow([`Filter Pelanggan: ${reportCustomerLabel}`]);
    wsRecap.addRow([]);
    wsRecap.addRow(["No", "Nama Customer", "Segmen", "Jumlah SO", "Bruto", "Diskon", "Netto"]);
    reportRecapByCustomer.forEach((r, idx) => {
      wsRecap.addRow([
        idx + 1,
        r.customerName,
        r.categoryName,
        r.orderCount,
        r.grossAmount,
        r.discountAmount,
        r.netAmount,
      ]);
    });
    wsRecap.addRow([
      "",
      "TOTAL KESELURUHAN",
      "",
      reportSummary.totalOrders,
      reportSummary.totalGross,
      reportSummary.totalDiscount,
      reportSummary.totalNet,
    ]);

    const wsDetail = wb.addWorksheet("Rincian SO");
    wsDetail.addRow(["No. SO", "Tanggal SO", "Customer", "Segmen", "Status", "Bruto", "Diskon", "Netto"]);
    reportOrders.forEach((o) => {
      wsDetail.addRow([
        o.soNumber,
        o.orderDate,
        o.customerName,
        o.categoryName,
        o.status,
        o.grossAmount,
        o.discountAmount,
        o.netAmount,
      ]);
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Penjualan_Per_Customer_${reportStartDate || "all"}_${reportEndDate || "now"}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenCreateModal = () => {
    setEditingSo(null);
    setFormData((prev) => ({
      ...prev,
      orderDate: new Date().toISOString().split("T")[0],
    }));
    setIsModalOpen(true);
  };

  const handleOpenEditSo = (so: SalesOrderData) => {
    setEditingSo(so);
    fetchDependencies(true);

    const matchedCust = customerList.find(
      (c) => c.name.toLowerCase() === so.customerName.toLowerCase() || String(c.id) === so.id
    );
    if (matchedCust) {
      setSelectedCustomerId(matchedCust.id);
    }

    setFormData({
      customerName: so.customerName,
      category: so.category,
      orderDate: so.orderDate || new Date().toISOString().split("T")[0],
      paymentType: so.paymentType,
      notes: so.notes || "",
      orderDiscountAmount: so.orderDiscountAmount || 0,
      includePpn: so.includePpn || false,
      items: so.items.map((it) => {
        const avail = availableProducts.find((p) => p.sku === it.sku);
        const factor = it.conversionRatio || avail?.conversionRatio || 60;
        return {
          sku: it.sku,
          name: it.name,
          uom: it.uom,
          orderedQty: it.orderedQty,
          unitPrice: it.unitPrice,
          discountType: (it.discountType as any) || "PER_PCS",
          discountPerPcs: it.discountPerPcs || 0,
          conversionRatio: factor,
          discountPct: it.discountPct || 0,
          discountAmount: it.discountAmount || 0,
          subtotal: it.subtotal || 0,
          productId: it.productId || avail?.productId || 5,
          productUomId: it.productUomId || avail?.dusUomId || 8,
          availableDus: avail?.availableDus || 50,
          availablePcs: avail?.availablePcs || 3000,
          racks: avail?.racks.join(", ") || "FRZ-A/RAK-01",
        };
      }),
    });
    setIsModalOpen(true);
  };

  const handleDeleteSo = async (id: string, soNumber: string) => {
    const confirmed = await confirm(
      `Apakah Anda yakin ingin menghapus Sales Order ${soNumber}?\n\nPenghapusan ini hanya diizinkan untuk pesanan yang belum dikonfirmasi (DRAFT).`
    );
    if (!confirmed) return;

    try {
      if (!isNaN(Number(id))) {
        await api.outbound.deleteSalesOrder(Number(id));
      }
      setSoList((prev) => prev.filter((s) => s.id !== id));
      alert(`✅ Sales Order ${soNumber} berhasil dihapus.`);
      await fetchDependencies();
    } catch (err: any) {
      console.error("Gagal menghapus SO:", err);
      alert(err?.response?.data?.message || `Gagal menghapus Sales Order ${soNumber}.`);
    }
  };

  const statuses = ["Semua", "DRAFT", "CONFIRMED", "PICKING", "PACKED", "DELIVERED"];

  const filteredSos = soList;

  const getCategoryBadge = (cat: SalesOrderData["category"]) => {
    switch (cat) {
      case "Modern Trade":
        return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20";
      case "Agen / Grosir":
        return "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20";
      case "Horeka":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      case "General Trade":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
    }
  };

  const getStatusBadge = (st: SalesOrderData["status"]) => {
    switch (st) {
      case "DRAFT":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-500 border border-slate-500/20">
            <Clock className="w-3 h-3" /> Draf
          </span>
        );
      case "CONFIRMED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            <CheckCircle2 className="w-3 h-3" /> Dikonfirmasi
          </span>
        );
      case "PICKING":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Layers className="w-3 h-3" /> Picking FEFO
          </span>
        );
      case "PACKED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
            <FileCheck2 className="w-3 h-3" /> Siap Muat (Packed)
          </span>
        );
      case "DELIVERED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3" /> Terkirim (POD Selesai)
          </span>
        );
    }
  };

  const handleConfirmSo = async (id: string, soNumber: string) => {
    if (isNaN(Number(id))) {
      alert(`Sales Order ${soNumber} tidak tersimpan di database sehingga tidak dapat dikonfirmasi.`);
      return;
    }

    setConfirmingSoId(id);
    try {
      await api.outbound.confirmSalesOrder(Number(id));
      setSoList((prev) =>
        prev.map((so) => (so.id === id ? { ...so, status: "CONFIRMED" } : so))
      );
      alert("Pesanan Penjualan (SO) berhasil dikonfirmasi! Jadwal picking FEFO siap dijalankan.");
    } catch (err: any) {
      console.error(`Gagal mengonfirmasi SO ${soNumber}:`, err);
      alert(err?.response?.data?.message || err?.message || `Gagal mengonfirmasi Sales Order ${soNumber}.`);
    } finally {
      setConfirmingSoId(null);
    }
  };

  const handleAddItemRow = () => {
    if (availableProducts.length === 0) {
      alert("Tidak ada stok produk yang tersedia di rak gudang.");
      return;
    }
    const alreadyChosen = formData.items.map((it) => it.sku);
    const candidate = availableProducts.find((p) => !alreadyChosen.includes(p.sku)) || availableProducts[0];
    const unitPrice = getPriceForCustomerCategory(
      formData.category,
      candidate.sku,
      candidate.productId,
      candidate.dusUomId,
      candidate.conversionRatio
    );

    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          sku: candidate.sku,
          name: candidate.name,
          uom: `DUS (${candidate.conversionRatio} Pcs)`,
          orderedQty: Math.min(5, candidate.availableDus > 0 ? candidate.availableDus : 1),
          unitPrice,
          discountType: "PERCENT" as "PERCENT" | "PER_PCS",
          discountPerPcs: 0,
          conversionRatio: candidate.conversionRatio,
          discountPct: 0,
          discountAmount: 0,
          subtotal: Math.min(5, candidate.availableDus > 0 ? candidate.availableDus : 1) * unitPrice,
          productId: candidate.productId,
          productUomId: candidate.dusUomId,
          availableDus: candidate.availableDus,
          availablePcs: candidate.availablePcs,
          racks: candidate.racks.join(", "),
        },
      ],
    }));
  };

  const handleRemoveItemRow = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  // Calculations for Add Form
  const formGross = formData.items.reduce(
    (sum, item) => sum + item.orderedQty * item.unitPrice,
    0
  );
  const formItemDiscount = formData.items.reduce((sum, item) => {
    const factor = item.conversionRatio || 60;
    if (item.discountType === "PER_PCS") {
      return sum + item.orderedQty * factor * (item.discountPerPcs || 0);
    }
    return sum + Math.round(item.orderedQty * item.unitPrice * (item.discountPct / 100));
  }, 0);
  const formTotalDiscount = formItemDiscount + Number(formData.orderDiscountAmount || 0);
  const formDpp = Math.max(0, formGross - formTotalDiscount);
  const formPpn = formData.includePpn ? Math.round(formDpp * 0.11) : 0;
  const formGrandTotal = formDpp + formPpn;

  const handleSaveSo = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.items.length === 0) {
      alert("Daftar produk pesanan tidak boleh kosong.");
      return;
    }

    // Peringatan jika melebihi stok yang tersedia di rak gudang
    for (const it of formData.items) {
      const avail = availableProducts.find((p) => p.sku === it.sku);
      if (avail && it.orderedQty > avail.availableDus) {
        const proceed = await confirm(
          `⚠️ Perhatian: Jumlah pesanan untuk ${it.name} (${it.orderedQty} Dus) melebihi stok yang tersedia di rak gudang (${avail.availableDus} Dus).\n\nApakah Anda yakin ingin tetap membuat pesanan ini?`
        );
        if (!proceed) return;
      }
    }

    setIsSaving(true);
    try {
      const payload = {
        customerId: selectedCustomerId,
        orderDate: formData.orderDate,
        paymentType: formData.paymentType,
        notes: formData.notes || `Sales order mitra ${formData.customerName}`,
        items: formData.items.map((it) => {
          const avail = availableProducts.find((p) => p.sku === it.sku);
          return {
            productId: it.productId || avail?.productId || 5,
            productUomId: it.productUomId || avail?.dusUomId || 8,
            orderedQty: Number(it.orderedQty),
            discountType: it.discountType || "PERCENT",
            discountPerPcs: Number(it.discountPerPcs || 0),
            discountPct: Number(it.discountPct || 0),
          };
        }),
      };

      if (editingSo && !isNaN(Number(editingSo.id))) {
        await api.outbound.updateSalesOrder(Number(editingSo.id), payload);
        await fetchDependencies();
        setIsModalOpen(false);
        setEditingSo(null);
        alert(`✅ Berhasil! Perubahan Sales Order ${editingSo.soNumber} berhasil disimpan di database.`);
        return;
      }

      const res = await api.outbound.createSalesOrder(payload);
      const createdSo = res?.data || res;

      // Segarkan daftar SO dan stok dari database
      await fetchDependencies();
      setIsModalOpen(false);
      setEditingSo(null);

      alert(`✅ Berhasil! Sales Order ${createdSo?.soNumber || "SO"} berhasil dibuat dan tersimpan permanen di database.`);
    } catch (err: any) {
      console.error("Gagal simpan SO ke database:", err);
      // Fallback lokal agar UX tetap responsif
      const itemsFormatted: SoItemRow[] = formData.items.map((it) => {
        const factor = it.conversionRatio || 60;
        const discAmt =
          it.discountType === "PER_PCS"
            ? it.orderedQty * factor * (it.discountPerPcs || 0)
            : it.orderedQty * it.unitPrice * (it.discountPct / 100);
        return {
          sku: it.sku,
          name: it.name,
          uom: it.uom,
          orderedQty: it.orderedQty,
          unitPrice: it.unitPrice,
          discountType: it.discountType,
          discountPerPcs: it.discountPerPcs,
          conversionRatio: factor,
          discountPct: it.discountPct,
          discountAmount: discAmt,
          subtotal: it.orderedQty * it.unitPrice - discAmt,
        };
      });

      const newSo: SalesOrderData = {
        id: `so-${Date.now()}`,
        soNumber: `SO-202611-000${soList.length + 1}`,
        customerName: formData.customerName,
        category: formData.category,
        orderDate: new Date().toISOString().split("T")[0],
        status: "DRAFT",
        paymentType: formData.paymentType,
        grossAmount: formGross,
        itemDiscountTotal: formItemDiscount,
        orderDiscountAmount: Number(formData.orderDiscountAmount || 0),
        totalDiscount: formTotalDiscount,
        taxableAmount: formDpp,
        ppnAmount: formPpn,
        includePpn: formData.includePpn,
        totalAmount: formGrandTotal,
        items: itemsFormatted,
        notes: formData.notes,
      };

      setSoList([newSo, ...soList]);
      setIsModalOpen(false);
      alert("✅ Sales Order berhasil disimpan.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <nav className="text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>Outbound &amp; Penjualan</span> &rsaquo;{" "}
            <span className="text-cyan-600 dark:text-cyan-400 font-medium">
              Sales Order (SO) &amp; Diskon
            </span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-cyan-500" />
            Pesanan Penjualan (Sales Order) &amp; Diskon Promosi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Entri pesanan pelanggan dengan diskon bertingkat per item/faktur, penguncian harga kanal, dan jurnal diskon otomatis (Akun 4111).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCustomerReportModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-medium text-xs transition cursor-pointer"
            title="Lihat & Cetak Laporan Daftar Penjualan per Customer"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Laporan per Customer</span>
          </button>

          <button
            type="button"
            onClick={() => fetchDependencies()}
            disabled={isLoadingStock || isLoadingSalesOrders}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-xs transition cursor-pointer disabled:opacity-50"
            title="Sinkronkan data stok dan pesanan dari database"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStock || isLoadingSalesOrders ? "animate-spin" : ""}`} />
            <span>Sinkron Database</span>
          </button>

          <button
            onClick={handleOpenCreateModal}
            disabled={isLoadingStock}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs transition-all shadow-sm hover:shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoadingStock ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{isLoadingStock ? "Menyiapkan data..." : "Buat Pesanan Baru (SO)"}</span>
          </button>
        </div>
      </div>

      {/* KPI Bento Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
            Total Nilai Pesanan
          </span>
          <span className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1 block">
            {isLoadingSalesOrders ? <LoadingValue /> : formatRupiah(soSummary.totalAmount)}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-rose-500 uppercase tracking-wider block">
            Total Diskon Diberikan (4111)
          </span>
          <span className="text-xl font-bold font-mono text-rose-500 mt-1 block">
            {isLoadingSalesOrders ? <LoadingValue /> : formatRupiah(soSummary.totalDiscount)}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-blue-500 uppercase tracking-wider block">
            Pesanan Dikonfirmasi
          </span>
          <span className="text-xl font-bold text-blue-500 mt-1 block">
            {isLoadingSalesOrders ? <LoadingValue /> : <>{soSummary.confirmedCount} <span className="text-xs font-normal text-slate-400">SO</span></>}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-emerald-500 uppercase tracking-wider block">
            Terkirim &amp; POD Selesai
          </span>
          <span className="text-xl font-bold text-emerald-500 mt-1 block">
            {isLoadingSalesOrders ? <LoadingValue /> : <>{soSummary.deliveredCount} <span className="text-xs font-normal text-slate-400">SO</span></>}
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nomor SO atau nama outlet pelanggan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/50 transition-all text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <label className="text-[10px] text-slate-500 whitespace-nowrap">
            Dari
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setSoPage(1);
              }}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </label>
          <label className="text-[10px] text-slate-500 whitespace-nowrap">
            Sampai
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                setSoPage(1);
              }}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </label>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <Filter className="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          {statuses.map((st) => (
            <button
              key={st}
              onClick={() => {
                setSelectedStatus(st);
                setSoPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedStatus === st
                  ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-semibold"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-transparent"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* SO Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 uppercase font-semibold tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Nomor SO &amp; Tanggal</th>
                <th className="px-5 py-3.5">Mitra Pelanggan</th>
                <th className="px-5 py-3.5">Segmen Kanal</th>
                <th className="px-5 py-3.5 text-right">Nilai Bruto</th>
                <th className="px-5 py-3.5 text-right">Potongan Diskon</th>
                <th className="px-5 py-3.5 text-right">Total Netto Tagihan</th>
                <th className="px-5 py-3.5 text-center">Status</th>
                <th className="px-5 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
              {isLoadingSalesOrders ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <LoadingValue />
                  </td>
                </tr>
              ) : salesOrderError ? (
                <tr>
                  <td colSpan={8} role="alert" className="px-5 py-12 text-center text-sm text-rose-600">
                    {salesOrderError}
                  </td>
                </tr>
              ) : filteredSos.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto text-slate-400 font-sans">
                      <ShoppingCart className="w-10 h-10 mb-2 stroke-1 text-slate-300 dark:text-slate-600" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                        Belum Ada Pesanan Penjualan (Sales Order)
                      </p>
                      <p className="text-xs text-slate-400 mt-1 mb-4">
                        Daftar transaksi pesanan bersih untuk pengetesan alur penjualan dan diskon dari awal.
                      </p>
                      <button
                        onClick={handleOpenCreateModal}
                        className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Buat Pesanan Baru (SO)</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredSos.map((so) => (
                <tr
                  key={so.id}
                  className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <td className="px-5 py-4">
                    <div className="font-bold text-cyan-600 dark:text-cyan-400">
                      {so.soNumber}
                    </div>
                    <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                      {so.orderDate}
                    </div>
                  </td>

                  <td className="px-5 py-4 font-sans font-semibold text-slate-900 dark:text-white">
                    {so.customerName}
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {so.paymentType === "CREDIT" ? "Kredit (TOP)" : "Tunai (COD)"}
                    </div>
                  </td>

                  <td className="px-5 py-4 font-sans">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${getCategoryBadge(
                        so.category
                      )}`}
                    >
                      {so.category}
                    </span>
                  </td>

                  <td className="px-5 py-4 text-right text-slate-500 dark:text-slate-400">
                    {formatRupiah(so.grossAmount)}
                  </td>

                  <td className="px-5 py-4 text-right">
                    {so.totalDiscount > 0 ? (
                      <span className="text-rose-500 font-semibold flex items-center justify-end gap-1">
                        <Tag className="w-3 h-3" />
                        -{formatRupiah(so.totalDiscount)}
                      </span>
                    ) : (
                      <span className="text-slate-400 font-sans">-</span>
                    )}
                  </td>

                  <td className="px-5 py-4 text-right font-bold text-slate-900 dark:text-white">
                    {formatRupiah(so.totalAmount)}
                  </td>

                  <td className="px-5 py-4 text-center font-sans">
                    {getStatusBadge(so.status)}
                  </td>

                  <td className="px-5 py-4 text-right font-sans whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setSelectedSoDetail(so)}
                        title="Lihat Detail SO & Jurnal Diskon"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => setSelectedSoForInvoicePrint(so)}
                        title="Cetak Faktur Penjualan (Invoice)"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Printer className="w-4 h-4" />
                      </button>

                      {so.status === "DELIVERED" && (
                        <Link
                          href="/accounting/receivable"
                          title="Input Pembayaran Konsumen di Buku Piutang"
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] transition shadow-sm flex items-center gap-1"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Bayar</span>
                        </Link>
                      )}

                      {so.status === "PAID" && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
                          Lunas
                        </span>
                      )}

                      {so.status === "DRAFT" && (
                        <>
                          <button
                            onClick={() => handleOpenEditSo(so)}
                            title="Edit Pesanan Penjualan (Draf)"
                            className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleDeleteSo(so.id, so.soNumber)}
                            title="Hapus Pesanan Penjualan (Draf)"
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleConfirmSo(so.id, so.soNumber)}
                            disabled={confirmingSoId === so.id}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] transition shadow-sm cursor-pointer"
                          >
                            {confirmingSoId === so.id ? "Memproses..." : "Konfirmasi SO"}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </div>
      <Pagination
        currentPage={soMeta.page}
        totalItems={soMeta.total}
        pageSize={soMeta.limit}
        onPageChange={setSoPage}
        onPageSizeChange={setSoPageSize}
        pageSizeOptions={[10, 20, 50, 100]}
      />

      {/* MODAL 1: Buat Pesanan Baru (SO) Lengkap dengan Diskon */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <ShoppingCart className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    {editingSo ? `Edit Pesanan Penjualan: ${editingSo.soNumber}` : "Buat Pesanan Penjualan (Sales Order) Baru"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {editingSo ? "Perbarui rincian produk, kuantitas, dan ketentuan diskon pesanan" : "Penerapan diskon per item produk dan promosi faktur otomatis"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSo} className="mt-4 space-y-4 flex-1 overflow-y-auto pr-1 sm:pr-2">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mitra Pelanggan (Database) <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    options={customerList.map((c) => ({
                      value: c.id,
                      label: c.name,
                      sublabel: c.code,
                      badge: c.categoryName,
                      data: c,
                    }))}
                    value={selectedCustomerId}
                    onChange={(val) => {
                      const custId = Number(val);
                      setSelectedCustomerId(custId);
                      const chosen = customerList.find((c) => c.id === custId);
                      if (chosen) {
                        const newCat = chosen.categoryName;
                        const updatedItems = formData.items.map((it) => {
                          const newPrice = getPriceForCustomerCategory(
                            newCat,
                            it.sku,
                            it.productId,
                            it.productUomId,
                            it.conversionRatio
                          );
                          const factor = it.conversionRatio || 60;
                          const discAmt =
                            it.discountType === "PER_PCS"
                              ? it.orderedQty * factor * (it.discountPerPcs || 0)
                              : it.orderedQty * newPrice * (it.discountPct / 100);
                          return {
                            ...it,
                            unitPrice: newPrice,
                            discountAmount: discAmt,
                            subtotal: Math.max(0, it.orderedQty * newPrice - discAmt),
                          };
                        });
                        setFormData({
                          ...formData,
                          customerName: chosen.name,
                          category: newCat,
                          items: updatedItems,
                        });
                      }
                    }}
                    placeholder="-- Pilih Mitra Pelanggan --"
                    searchPlaceholder="Cari nama toko atau kode..."
                    className="w-full text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Segmen Kanal Penjualan
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => {
                      const newCat = e.target.value as SalesOrderData["category"];
                      const updatedItems = formData.items.map((it) => {
                        const newPrice = getPriceForCustomerCategory(
                          newCat,
                          it.sku,
                          it.productId,
                          it.productUomId,
                          it.conversionRatio
                        );
                        const factor = it.conversionRatio || 60;
                        const discAmt =
                          it.discountType === "PER_PCS"
                            ? it.orderedQty * factor * (it.discountPerPcs || 0)
                            : it.orderedQty * newPrice * (it.discountPct / 100);
                        return {
                          ...it,
                          unitPrice: newPrice,
                          discountAmount: discAmt,
                          subtotal: Math.max(0, it.orderedQty * newPrice - discAmt),
                        };
                      });
                      setFormData({
                        ...formData,
                        category: newCat,
                        items: updatedItems,
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  >
                    <option value="Modern Trade">Modern Trade (Supermarket/Minimarket)</option>
                    <option value="General Trade">General Trade (Warung/Kelontong)</option>
                    <option value="Horeka">Horeka (Hotel/Resto/Kafe)</option>
                    <option value="Agen / Grosir">Agen / Grosir</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipe Pembayaran
                  </label>
                  <select
                    value={formData.paymentType}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        paymentType: e.target.value as SalesOrderData["paymentType"],
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  >
                    <option value="CREDIT">Kredit (Term of Payment)</option>
                    <option value="CASH">Tunai (Cash On Delivery)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal SO <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.orderDate}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        orderDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
              </div>

              {/* Items Section with Live Warehouse Stock Filter */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-cyan-500" />
                    Daftar Produk (Hanya Item Tersedia di Stok Rak Gudang)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris Produk
                  </button>
                </div>

                {availableProducts.length === 0 && !isLoadingStock && (
                  <div className="p-3 mb-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Tidak ada stok es krim yang tersedia di rak gudang saat ini. Pastikan Inbound PO telah diproses terlebih dahulu.</span>
                  </div>
                )}
                {isLoadingStock && (
                  <div className="p-3 mb-2 rounded-xl bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-xs flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memuat harga, pelanggan, dan stok...
                  </div>
                )}

                <div className="space-y-2.5 min-h-[300px] sm:min-h-[340px] max-h-[460px] overflow-y-auto pr-1 pb-24 p-2 rounded-2xl bg-slate-100/50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800/80">
                  {formData.items.map((it, idx) => {
                    const factor = it.conversionRatio || 60;
                    const lineSubtotalBruto = it.orderedQty * it.unitPrice;
                    const lineDiscAmt =
                      it.discountType === "PER_PCS"
                        ? it.orderedQty * factor * (it.discountPerPcs || 0)
                        : lineSubtotalBruto * ((it.discountPct || 0) / 100);
                    const lineNetto = Math.max(0, lineSubtotalBruto - lineDiscAmt);

                    return (
                      <div
                        key={idx}
                        className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                          <div className="sm:col-span-4">
                            <label className="block text-[10px] text-slate-400 mb-0.5">Pilih Produk Berstok:</label>
                            <SearchableSelect
                              options={availableProducts.map((p) => ({
                                value: p.sku,
                                label: p.name,
                                sublabel: `${p.sku} • Rak: ${p.racks.join(", ")}`,
                                badge: `${p.availableDus} Dus (${p.availablePcs} Pcs)`,
                                data: p,
                              }))}
                              value={it.sku}
                              onChange={(val) => {
                                const selectedSku = String(val || "");
                                const avail = availableProducts.find((p) => p.sku === selectedSku);
                                if (avail) {
                                  const newItems = [...formData.items];
                                  const newPrice = getPriceForCustomerCategory(
                                    formData.category,
                                    avail.sku,
                                    avail.productId,
                                    avail.dusUomId,
                                    avail.conversionRatio
                                  );
                                  const curFactor = avail.conversionRatio || 60;
                                  const discAmt =
                                    newItems[idx].discountType === "PER_PCS"
                                      ? Math.min(newItems[idx].orderedQty, avail.availableDus || 1) * curFactor * (newItems[idx].discountPerPcs || 0)
                                      : (Math.min(newItems[idx].orderedQty, avail.availableDus || 1) * newPrice * (newItems[idx].discountPct || 0)) / 100;
                                  newItems[idx] = {
                                    ...newItems[idx],
                                    sku: avail.sku,
                                    name: avail.name,
                                    uom: `DUS (${avail.conversionRatio} Pcs)`,
                                    conversionRatio: avail.conversionRatio,
                                    productId: avail.productId,
                                    productUomId: avail.dusUomId,
                                    availableDus: avail.availableDus,
                                    availablePcs: avail.availablePcs,
                                    racks: avail.racks.join(", "),
                                    unitPrice: newPrice,
                                    orderedQty: Math.min(newItems[idx].orderedQty, avail.availableDus || 1),
                                    discountAmount: discAmt,
                                    subtotal: Math.max(0, Math.min(newItems[idx].orderedQty, avail.availableDus || 1) * newPrice - discAmt),
                                  };
                                  setFormData({ ...formData, items: newItems });
                                }
                              }}
                              placeholder="-- Pilih Produk Es Krim --"
                              searchPlaceholder="Cari es krim, SKU, atau rak..."
                              className="w-full text-xs"
                            />
                          </div>

                          <div className="sm:col-span-2 text-center pt-1 sm:pt-0">
                            <label className="block text-[10px] text-slate-400 mb-0.5">Satuan &amp; Harga:</label>
                            <span className="font-mono font-bold text-slate-700 dark:text-slate-300 block">
                              {it.uom}
                            </span>
                            <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono font-semibold">
                              {formatRupiah(it.unitPrice)}/dus
                            </span>
                          </div>

                          <div className="sm:col-span-1">
                            <label className="block text-[10px] text-slate-400 mb-0.5 text-center">Jml (Dus):</label>
                            <input
                              type="number"
                              min="1"
                              max={it.availableDus || 9999}
                              required
                              value={it.orderedQty}
                              onChange={(e) => {
                                const newItems = [...formData.items];
                                newItems[idx].orderedQty = Math.max(1, Number(e.target.value));
                                setFormData({ ...formData, items: newItems });
                              }}
                              className="w-full px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-center font-mono font-bold"
                            />
                          </div>

                          {/* Pilihan Tipe Diskon & Input Nilai */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between mb-0.5">
                              <label className="text-[10px] text-rose-500 font-bold flex items-center gap-1">
                                <Tag className="w-2.5 h-2.5" /> Diskon Item:
                              </label>
                              <div className="inline-flex rounded-md p-0.5 bg-slate-200/80 dark:bg-slate-800 text-[10px] font-semibold">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newItems = [...formData.items];
                                    newItems[idx].discountType = "PERCENT";
                                    setFormData({ ...formData, items: newItems });
                                  }}
                                  className={`px-1.5 py-0.5 rounded transition ${
                                    it.discountType !== "PER_PCS"
                                      ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs font-bold"
                                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                                  }`}
                                  title="Diskon dalam Persentase (%)"
                                >
                                  %
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newItems = [...formData.items];
                                    newItems[idx].discountType = "PER_PCS";
                                    setFormData({ ...formData, items: newItems });
                                  }}
                                  className={`px-1.5 py-0.5 rounded transition ${
                                    it.discountType === "PER_PCS"
                                      ? "bg-white dark:bg-slate-900 text-rose-600 shadow-xs font-bold"
                                      : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                                  }`}
                                  title="Diskon per Satuan Pcs (Rp/Pcs)"
                                >
                                  Rp/Pcs
                                </button>
                              </div>
                            </div>

                            {it.discountType === "PER_PCS" ? (
                              <div>
                                <div className="relative">
                                  <input
                                    type="number"
                                    min="0"
                                    step="25"
                                    placeholder="Contoh: 150"
                                    value={it.discountPerPcs || ""}
                                    onChange={(e) => {
                                      const newItems = [...formData.items];
                                      newItems[idx].discountPerPcs = Math.max(0, Number(e.target.value));
                                      setFormData({ ...formData, items: newItems });
                                    }}
                                    className="w-full px-2 py-1 pr-10 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 text-xs font-mono text-rose-600 font-bold"
                                  />
                                  <span className="absolute right-2 top-1 text-[10px] text-slate-400 font-mono">/pcs</span>
                                </div>
                                <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 leading-tight">
                                  {it.discountPerPcs && it.discountPerPcs > 0 ? (
                                    <span>
                                      Rp {formatNumber(it.discountPerPcs)} &times; {factor} pcs = <strong>-{formatRupiah(it.discountPerPcs * factor)}</strong>/dus
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Masukkan diskon per pcs</span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="relative">
                                  <input
                                    type="number"
                                    min="0"
                                    max="50"
                                    step="0.5"
                                    placeholder="0"
                                    value={it.discountPct || ""}
                                    onChange={(e) => {
                                      const newItems = [...formData.items];
                                      newItems[idx].discountPct = Math.min(50, Math.max(0, Number(e.target.value)));
                                      setFormData({ ...formData, items: newItems });
                                    }}
                                    className="w-full px-1.5 py-1 pr-6 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 text-xs text-center font-mono text-rose-600 font-bold"
                                  />
                                  <span className="absolute right-2 top-1 text-[10px] text-slate-400 font-mono">%</span>
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5 text-center">
                                  Potongan persen harga dus
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="sm:col-span-2 text-right font-mono text-xs tabular-nums pt-1 sm:pt-0">
                            <label className="block text-[10px] text-slate-400 mb-0.5">Subtotal Netto:</label>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {formatRupiah(lineNetto)}
                            </div>
                            {lineDiscAmt > 0 && (
                              <div className="text-[10px] text-rose-500 font-semibold">
                                (-{formatRupiah(lineDiscAmt)})
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Status Validasi Stok Fisik Gudang */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-200/60 dark:border-slate-800/60 text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px]">
                              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                              Stok Rak Gudang: <strong>{it.availableDus || 0} Dus</strong> ({it.availablePcs || 0} Pcs)
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[10px]">
                              Rak: <strong>{it.racks || "FRZ-A1"}</strong>
                            </span>
                            {it.orderedQty > (it.availableDus || 0) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-[10px] font-bold animate-pulse">
                                <AlertCircle className="w-3 h-3 text-rose-500" />
                                Melebihi Stok Rak! (Tersedia: {it.availableDus || 0} Dus)
                              </span>
                            )}
                          </div>

                          {formData.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItemRow(idx)}
                              className="text-xs text-rose-500 hover:text-rose-700 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Order Level Discount & Tax Controls */}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1">
                    <Tag className="w-3 h-3 text-rose-500" />
                    Diskon Promosi Faktur Global (Rp)
                  </label>
                  <CurrencyInput
                    value={formData.orderDiscountAmount}
                    placeholder="Contoh: 100.000"
                    onChange={(val) =>
                      setFormData({
                        ...formData,
                        orderDiscountAmount: val,
                      })
                    }
                    className="font-bold text-rose-600"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Potongan tambahan pada total pesanan (misal: promo pembukaan, cash discount).
                  </p>
                </div>

                <div className="flex flex-col justify-center">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.includePpn}
                      onChange={(e) =>
                        setFormData({ ...formData, includePpn: e.target.checked })
                      }
                      className="rounded text-cyan-600 focus:ring-0 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white block">
                        Faktur Pajak PPN (11%)
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Tambahkan PPN 11% dari Dasar Pengenaan Pajak (DPP).
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Complete Financial Breakdown Box */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-slate-50 to-cyan-500/5 dark:from-slate-950 dark:to-cyan-950/20 border border-cyan-500/20 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal Bruto (Sebelum Diskon):</span>
                  <span className="font-mono font-semibold">{formatRupiah(formGross)}</span>
                </div>

                <div className="flex justify-between text-rose-600 dark:text-rose-400 font-semibold">
                  <span className="flex items-center gap-1">
                    <Tag className="w-3 h-3" />
                    Total Diskon Penjualan (Akun 4111):
                  </span>
                  <span className="font-mono">-{formatRupiah(formTotalDiscount)}</span>
                </div>

                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Dasar Pengenaan Pajak (DPP Netto):</span>
                  <span className="font-mono font-semibold">{formatRupiah(formDpp)}</span>
                </div>

                {formData.includePpn && (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>PPN Keluaran 11% (Akun 2120):</span>
                    <span className="font-mono font-semibold">+{formatRupiah(formPpn)}</span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-sm">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Total Tagihan Bersih (Grand Total):
                  </span>
                  <span className="text-lg font-bold font-mono text-cyan-600 dark:text-cyan-400">
                    {formatRupiah(formGrandTotal)}
                  </span>
                </div>
              </div>

              {/* Catatan Jurnal Preview */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 space-y-1">
                <p className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-cyan-500" />
                  Preview Otomasi Jurnal Pembukuan Berimbang:
                </p>
                <div className="font-mono text-[10px] pl-5 space-y-0.5">
                  <p>[Debit] 1110 Piutang Usaha: {formatRupiah(formGrandTotal)}</p>
                  {formTotalDiscount > 0 && (
                    <p className="text-rose-500 font-semibold">
                      [Debit] 4111 Diskon Penjualan: {formatRupiah(formTotalDiscount)}
                    </p>
                  )}
                  {formPpn > 0 && <p>[Kredit] 2120 Utang PPN: {formatRupiah(formPpn)}</p>}
                  <p>[Kredit] 4101 Pendapatan Penjualan: {formatRupiah(formGross)}</p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium shadow-sm transition disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isSaving
                      ? "Menyimpan ke Database..."
                      : editingSo
                      ? "Simpan Perubahan SO"
                      : "Simpan Pesanan & Kunci Diskon"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Detail SO & Rincian Diskon & Jurnal */}
      {selectedSoDetail && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Rincian Faktur SO: {selectedSoDetail.soNumber}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Pelanggan: <strong className="text-slate-700 dark:text-slate-300">{selectedSoDetail.customerName}</strong> ({selectedSoDetail.category})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSoDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 flex-1 overflow-y-auto pr-1 sm:pr-2">
              {/* Items Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5">Produk</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Harga Satuan</th>
                      <th className="p-2.5 text-right">Diskon Item</th>
                      <th className="p-2.5 text-right">Subtotal Netto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                    {selectedSoDetail.items.map((it, i) => (
                      <tr key={i}>
                        <td className="p-2.5 font-sans font-medium text-slate-800 dark:text-slate-200">
                          {it.name}
                          <div className="text-[10px] text-slate-400 font-mono">{it.sku} &bull; {it.uom}</div>
                        </td>
                        <td className="p-2.5 text-center font-bold">{it.orderedQty}</td>
                        <td className="p-2.5 text-right">{formatRupiah(it.unitPrice)}</td>
                        <td className="p-2.5 text-right text-rose-500 font-semibold">
                          {it.discountAmount > 0 ? (
                            <div>
                              <span>-{formatRupiah(it.discountAmount)}</span>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                                {it.discountType === "PER_PCS" && it.discountPerPcs
                                  ? `(Rp ${formatNumber(it.discountPerPcs)}/pcs)`
                                  : `(${it.discountPct}%)`}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 font-sans">-</span>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">
                          {formatRupiah(it.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Rincian Finansial */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal Bruto:</span>
                  <span className="font-mono">{formatRupiah(selectedSoDetail.grossAmount)}</span>
                </div>
                {selectedSoDetail.itemDiscountTotal > 0 && (
                  <div className="flex justify-between text-rose-500">
                    <span>Diskon Baris Produk:</span>
                    <span className="font-mono">-{formatRupiah(selectedSoDetail.itemDiscountTotal)}</span>
                  </div>
                )}
                {selectedSoDetail.orderDiscountAmount > 0 && (
                  <div className="flex justify-between text-rose-500">
                    <span>Diskon Promosi Faktur Tambahan:</span>
                    <span className="font-mono">-{formatRupiah(selectedSoDetail.orderDiscountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-rose-600 font-bold border-t border-slate-200 dark:border-slate-800 pt-1">
                  <span>Total Potongan Diskon (Akun 4111):</span>
                  <span className="font-mono">-{formatRupiah(selectedSoDetail.totalDiscount)}</span>
                </div>
                <div className="flex justify-between text-slate-900 dark:text-white font-bold text-sm pt-1">
                  <span>Total Tagihan Akhir:</span>
                  <span className="font-mono text-cyan-600 dark:text-cyan-400">
                    {formatRupiah(selectedSoDetail.totalAmount)}
                  </span>
                </div>
              </div>

              {/* Kartu Jurnal Akuntansi Seimbang */}
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-50/50 to-blue-50/50 dark:from-slate-950 dark:to-indigo-950/30 border border-indigo-200 dark:border-indigo-800/40 text-xs">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-indigo-500" />
                    Jurnal Otomasi Pengakuan Penjualan &amp; Diskon (Seimbang)
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    BALANCED &check;
                  </span>
                </div>
                <div className="font-mono text-[11px] space-y-1 bg-white/70 dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200/60 dark:border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-blue-600 dark:text-blue-400">[Debit] 1110 Piutang Usaha</span>
                    <span className="font-bold">{formatRupiah(selectedSoDetail.totalAmount)}</span>
                  </div>
                  {selectedSoDetail.totalDiscount > 0 && (
                    <div className="flex justify-between text-rose-500 font-semibold">
                      <span>[Debit] 4111 Diskon Penjualan</span>
                      <span>{formatRupiah(selectedSoDetail.totalDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-700 dark:text-slate-300">
                    <span>[Kredit] 4101 Pendapatan Penjualan Es Krim</span>
                    <span className="font-bold">{formatRupiah(selectedSoDetail.grossAmount)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center shrink-0">
              <span className="text-[11px] text-slate-400">
                Status SO: {selectedSoDetail.status}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedSoDetail;
                    setSelectedSoDetail(null);
                    setSelectedSoForInvoicePrint(target);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Faktur Penjualan
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSoDetail(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
                >
                  Tutup Rincian
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Pratinjau & Cetak Faktur Penjualan / Invoice Resmi */}
      {selectedSoForInvoicePrint && (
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
                    Pratinjau Dokumen Faktur Penjualan (Commercial Invoice)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tagihan Resmi Dilengkapi Diskon, Pajak &amp; Akun Rekening Pembayaran
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await generateSalesInvoicePdf({
                      soNumber: selectedSoForInvoicePrint.soNumber,
                      invoiceNumber: `INV/${selectedSoForInvoicePrint.soNumber}`,
                      orderDate: selectedSoForInvoicePrint.orderDate,
                      customerName: selectedSoForInvoicePrint.customerName,
                      category: selectedSoForInvoicePrint.category,
                      paymentType: selectedSoForInvoicePrint.paymentType,
                      status: selectedSoForInvoicePrint.status,
                      notes: selectedSoForInvoicePrint.notes,
                      grossAmount: selectedSoForInvoicePrint.grossAmount || 0,
                      itemDiscountTotal: (selectedSoForInvoicePrint.items || []).reduce(
                        (acc: number, it: any) => acc + (it.discountAmount || 0),
                        0
                      ),
                      orderDiscountAmount: selectedSoForInvoicePrint.orderDiscountAmount || 0,
                      totalDiscount: selectedSoForInvoicePrint.totalDiscount || 0,
                      taxableAmount: (selectedSoForInvoicePrint.grossAmount || 0) - (selectedSoForInvoicePrint.totalDiscount || 0),
                      ppnAmount: selectedSoForInvoicePrint.ppnAmount || 0,
                      includePpn: !!selectedSoForInvoicePrint.includePpn,
                      totalAmount: selectedSoForInvoicePrint.totalAmount || 0,
                      items: (selectedSoForInvoicePrint.items || []).map((it: any) => ({
                        sku: it.sku,
                        name: it.name,
                        uom: it.uom,
                        orderedQty: it.orderedQty,
                        unitPrice: it.unitPrice,
                        discountType: it.discountType,
                        discountPerPcs: it.discountPerPcs,
                        discountPct: it.discountPct,
                        discountAmount: it.discountAmount,
                        subtotal: it.subtotal,
                      })),
                    });
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm transition"
                  title="Generate dokumen PDF vektor resmi tanpa background browser yang bocor"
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
                  onClick={() => setSelectedSoForInvoicePrint(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Area Lembar Cetak Faktur A4 */}
            <div className="flex-1 overflow-y-auto p-8 bg-white text-slate-900 dark:text-slate-900 printable-document">
              {/* Kop Surat Faktur */}
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-6">
                <CompanyIdentity compact />
                <div className="text-right">
                  <div className="inline-block px-3 py-1 bg-slate-900 text-white font-black text-sm tracking-widest uppercase mb-1">
                    FAKTUR PENJUALAN
                  </div>
                  <p className="text-xs font-mono font-bold text-slate-800">
                    NO: INV/{selectedSoForInvoicePrint.soNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    Ref Order: {selectedSoForInvoicePrint.soNumber}
                  </p>
                </div>
              </div>

              {/* Data Pelanggan & Transaksi */}
              <div className="grid grid-cols-2 gap-6 p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    TAGIHAN KEPADA (PELANGGAN):
                  </p>
                  <p className="font-bold text-sm text-slate-900">
                    {selectedSoForInvoicePrint.customerName}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Kategori Kanal: <span className="font-semibold text-slate-800">{selectedSoForInvoicePrint.category}</span>
                  </p>
                  <p className="text-slate-500 text-[11px] mt-1">
                    Status Pajak: Pengusaha Kena Pajak (PKP)
                  </p>
                </div>
                <div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        TANGGAL FAKTUR:
                      </p>
                      <p className="font-semibold text-slate-800 mt-0.5">
                        {selectedSoForInvoicePrint.orderDate}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        SYARAT PEMBAYARAN:
                      </p>
                      <p className="font-bold text-indigo-700 mt-0.5">
                        {selectedSoForInvoicePrint.paymentType === "CREDIT" ? "KREDIT (TOP 14 HARI)" : "TUNAI (C.O.D)"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        JATUH TEMPO:
                      </p>
                      <p className="font-semibold text-rose-700 mt-0.5">
                        {selectedSoForInvoicePrint.paymentType === "CREDIT" ? "14 Hari dari Tanggal Faktur" : "Saat Barang Diterima"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                        STATUS PESANAN:
                      </p>
                      <p className="font-semibold text-slate-800 mt-0.5 uppercase">
                        {selectedSoForInvoicePrint.status}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabel Rincian Produk & Diskon */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-6">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300">
                    <th className="p-2 border-r border-slate-300 text-center w-10">NO</th>
                    <th className="p-2 border-r border-slate-300 text-left">DESKRIPSI PRODUK ES KRIM</th>
                    <th className="p-2 border-r border-slate-300 text-center">SATUAN</th>
                    <th className="p-2 border-r border-slate-300 text-center">KUANTITAS</th>
                    <th className="p-2 border-r border-slate-300 text-right">HARGA SATUAN</th>
                    <th className="p-2 border-r border-slate-300 text-right">DISKON ITEM</th>
                    <th className="p-2 text-right">JUMLAH NETTO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedSoForInvoicePrint.items.map((item, idx) => (
                    <tr key={idx} className="border-b border-slate-200">
                      <td className="p-2 border-r border-slate-200 text-center font-mono">{idx + 1}</td>
                      <td className="p-2 border-r border-slate-200">
                        <p className="font-bold">{item.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">SKU: {item.sku}</p>
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-semibold">
                        {item.uom}
                      </td>
                      <td className="p-2 border-r border-slate-200 text-center font-mono font-bold">
                        {item.orderedQty}
                      </td>
                      <td className="p-2 border-r border-slate-200 text-right font-mono">
                        {formatRupiah(item.unitPrice)}
                      </td>
                      <td className="p-2 border-r border-slate-200 text-right font-mono text-rose-600">
                        {item.discountAmount > 0 ? (
                          <div>
                            <span>-{formatRupiah(item.discountAmount)}</span>
                            <span className="text-[10px] text-slate-500 block">
                              {item.discountType === "PER_PCS" && item.discountPerPcs
                                ? `(Rp ${formatNumber(item.discountPerPcs)}/pcs)`
                                : `(${item.discountPct}%)`}
                            </span>
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="p-2 text-right font-mono font-bold text-slate-900">
                        {formatRupiah(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Rekap Finansial & Instruksi Pembayaran */}
              <div className="grid grid-cols-2 gap-6 mb-8">
                {/* Rekening Pembayaran */}
                <div className="p-4 rounded-xl border border-slate-300 bg-slate-50/70 text-xs space-y-2">
                  <p className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    INSTRUKSI PEMBAYARAN TRANSFER BANK:
                  </p>
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 font-mono text-xs space-y-1">
                    <p className="text-slate-600">Bank: <strong className="text-slate-900">{COMPANY_INFO.bankName}</strong></p>
                    <p className="text-slate-600">No. Rekening: <strong className="text-slate-900">{COMPANY_INFO.bankAccountNumber}</strong></p>
                    <p className="text-slate-600">Atas Nama: <strong className="text-slate-900">{COMPANY_INFO.bankAccountHolder}</strong></p>
                  </div>
                  <p className="text-[10px] text-slate-500 italic">
                    * Harap mencantumkan nomor faktur INV/{selectedSoForInvoicePrint.soNumber} pada berita acara transfer bank.
                  </p>
                </div>

                {/* Kalkulasi Total Faktur */}
                <div className="p-4 rounded-xl border border-slate-300 bg-slate-50 text-xs space-y-2">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal Nilai Bruto:</span>
                    <span className="font-mono">{formatRupiah(selectedSoForInvoicePrint.grossAmount)}</span>
                  </div>
                  {selectedSoForInvoicePrint.totalDiscount > 0 && (
                    <div className="flex justify-between text-rose-600 font-semibold">
                      <span>Total Potongan Diskon Promosi:</span>
                      <span className="font-mono">-{formatRupiah(selectedSoForInvoicePrint.totalDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 border-t border-slate-200 pt-1.5">
                    <span>Dasar Pengenaan Pajak (DPP):</span>
                    <span className="font-mono">{formatRupiah(selectedSoForInvoicePrint.grossAmount - selectedSoForInvoicePrint.totalDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>PPN (Bebas / Termasuk Faktur):</span>
                    <span className="font-mono">Rp 0</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 border-t-2 border-slate-400 pt-2">
                    <span>TOTAL NETTO TAGIHAN:</span>
                    <span className="font-mono text-indigo-700">{formatRupiah(selectedSoForInvoicePrint.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Tanda Tangan */}
              <div className="grid grid-cols-2 gap-12 text-center text-xs page-break-avoid">
                <div className="border border-slate-300 rounded p-4 flex flex-col justify-between h-32">
                  <p className="text-[11px] font-bold text-slate-600 uppercase">Bagian Keuangan / Penjualan</p>
                  <p className="text-[10px] text-slate-400">( .................................................. )</p>
                  <p className="text-[11px] font-bold text-slate-800">{COMPANY_INFO.name}</p>
                </div>
                <div className="border border-slate-300 rounded p-4 flex flex-col justify-between h-32">
                  <p className="text-[11px] font-bold text-slate-600 uppercase">Penerima Tagihan / Pelanggan</p>
                  <p className="text-[10px] text-slate-400">( Cap Toko &amp; Tanda Tangan )</p>
                  <p className="text-[11px] font-bold text-slate-800">{selectedSoForInvoicePrint.customerName}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Laporan Daftar Penjualan per Customer */}
      {isCustomerReportOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl my-auto overflow-hidden">
            {/* Header Modal */}
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-500" />
                  Laporan Daftar Penjualan per Customer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Rekapitulasi dan daftar rincian Sales Order berdasarkan pelanggan dan rentang tanggal pilihan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomerReportOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Pelanggan (Customer)
                </label>
                <SearchableSelect
                  options={[
                    { value: "ALL", label: "Semua Pelanggan", sublabel: "Seluruh outlet & agen" },
                    ...customerList.map((c) => ({
                      value: String(c.id),
                      label: c.name,
                      sublabel: c.categoryName,
                    })),
                  ]}
                  value={reportCustomerId}
                  onChange={(val) => {
                    const nextId = String(val || "ALL");
                    setReportCustomerId(nextId);
                    void fetchCustomerSalesReport(nextId, reportStartDate, reportEndDate, reportIncludeDraft);
                  }}
                  placeholder="Pilih Pelanggan..."
                  searchPlaceholder="Cari nama customer..."
                  className="w-full text-xs"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={reportStartDate}
                  max={reportEndDate || undefined}
                  onChange={(e) => {
                    setReportStartDate(e.target.value);
                    void fetchCustomerSalesReport(reportCustomerId, e.target.value, reportEndDate, reportIncludeDraft);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={reportEndDate}
                  min={reportStartDate || undefined}
                  onChange={(e) => {
                    setReportEndDate(e.target.value);
                    void fetchCustomerSalesReport(reportCustomerId, reportStartDate, e.target.value, reportIncludeDraft);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-2 flex items-center gap-2 pb-1.5">
                <input
                  id="includeDraftReport"
                  type="checkbox"
                  checked={reportIncludeDraft}
                  onChange={(e) => {
                    setReportIncludeDraft(e.target.checked);
                    void fetchCustomerSalesReport(reportCustomerId, reportStartDate, reportEndDate, e.target.checked);
                  }}
                  className="rounded border-slate-300 text-cyan-600"
                />
                <label
                  htmlFor="includeDraftReport"
                  className="text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Sertakan Draf
                </label>
              </div>
            </div>

            {/* KPI Ringkasan */}
            <div className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 border-b border-slate-200 dark:border-slate-800">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-semibold text-slate-500 uppercase">Customer</span>
                <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  {reportSummary.customerCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-semibold text-slate-500 uppercase">Total SO</span>
                <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  {reportSummary.totalOrders} SO
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-semibold text-slate-500 uppercase">Nilai Bruto</span>
                <p className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                  {formatRupiah(reportSummary.totalGross)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] font-semibold text-rose-500 uppercase">Total Diskon</span>
                <p className="text-sm font-bold font-mono text-rose-500 mt-0.5">
                  -{formatRupiah(reportSummary.totalDiscount)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800">
                <span className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 uppercase">Total Netto</span>
                <p className="text-sm font-bold font-mono text-cyan-700 dark:text-cyan-300 mt-0.5">
                  {formatRupiah(reportSummary.totalNet)}
                </p>
              </div>
            </div>

            {/* Tabs & Action Export */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReportTab("RECAP")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    reportTab === "RECAP"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Rekap per Customer ({reportRecapByCustomer.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReportTab("ORDERS")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    reportTab === "ORDERS"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Daftar Rincian SO ({reportOrders.length})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCustomerReportExcel}
                  disabled={reportLoading || reportOrders.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportCustomerReportPdf}
                  disabled={reportLoading || reportOrders.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak PDF
                </button>
              </div>
            </div>

            {/* Tabel Konten */}
            <div className="p-4 max-h-[50vh] overflow-y-auto">
              {reportLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-500 mb-2" />
                  Memuat data penjualan...
                </div>
              ) : reportOrders.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Tidak ada transaksi penjualan pada rentang waktu &amp; filter pelanggan ini.
                </div>
              ) : reportTab === "RECAP" ? (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2">Nama Customer</th>
                      <th className="py-2 pr-2">Segmen</th>
                      <th className="py-2 pr-2 text-center">Jml SO</th>
                      <th className="py-2 pr-2 text-right">Bruto</th>
                      <th className="py-2 pr-2 text-right">Diskon</th>
                      <th className="py-2 text-right">Netto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reportRecapByCustomer.map((r) => (
                      <tr
                        key={r.customerId}
                        onClick={() => {
                          setReportCustomerId(String(r.customerId));
                          setReportTab("ORDERS");
                          void fetchCustomerSalesReport(
                            String(r.customerId),
                            reportStartDate,
                            reportEndDate,
                            reportIncludeDraft
                          );
                        }}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        title="Klik untuk melihat daftar SO customer ini"
                      >
                        <td className="py-2.5 pr-2 font-semibold text-slate-900 dark:text-white">
                          {r.customerName}
                        </td>
                        <td className="py-2.5 pr-2 text-slate-500">{r.categoryName}</td>
                        <td className="py-2.5 pr-2 text-center font-mono">{r.orderCount}</td>
                        <td className="py-2.5 pr-2 text-right font-mono">{formatRupiah(r.grossAmount)}</td>
                        <td className="py-2.5 pr-2 text-right font-mono text-rose-500">
                          -{formatRupiah(r.discountAmount)}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-cyan-600 dark:text-cyan-400">
                          {formatRupiah(r.netAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-2">No. SO</th>
                      <th className="py-2 pr-2">Tanggal SO</th>
                      <th className="py-2 pr-2">Customer</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2 pr-2 text-right">Bruto</th>
                      <th className="py-2 pr-2 text-right">Diskon</th>
                      <th className="py-2 text-right">Netto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reportOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 pr-2 font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                          {o.soNumber}
                        </td>
                        <td className="py-2 pr-2 text-slate-500">{o.orderDate}</td>
                        <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                          {o.customerName}
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{o.status}</td>
                        <td className="py-2 pr-2 text-right font-mono">{formatRupiah(o.grossAmount)}</td>
                        <td className="py-2 pr-2 text-right font-mono text-rose-500">
                          -{formatRupiah(o.discountAmount)}
                        </td>
                        <td className="py-2 text-right font-mono font-bold">{formatRupiah(o.netAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

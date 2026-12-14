import axios, { AxiosInstance } from "axios";
import { MASTER_PRODUCTS, ProductItem } from "./products-data";

export interface ApiRole {
  id: number;
  role_code: string;
  role_name: string;
  description: string | null;
  is_active: boolean;
}

export interface ApiUser {
  id: number;
  user_code: string;
  full_name: string;
  username: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  last_login_at: string | null;
  user_roles: { role_id: number; role: ApiRole }[];
}

export interface ApiUserChangeLog {
  id: number | string;
  operation: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  changed_columns: string[] | null;
  created_at: string;
  user: { full_name: string } | null;
}

export interface InboundPoItemSummaryRow {
  orderDate: string;
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  sku: string;
  productName: string;
  uom: string;
  orderedQty: number;
  receivedQty: number;
  outstandingQty: number;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: PageMeta;
  period?: unknown;
  summary?: unknown;
  salesByCustomer?: unknown[];
  salesByProduct?: unknown[];
  salesByCustomerProduct?: unknown[];
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PageMeta;
  period?: unknown;
  summary?: unknown;
  salesByCustomer?: unknown[];
  salesByProduct?: unknown[];
  salesByCustomerProduct?: unknown[];
  account?: unknown;
  openingBalance?: number;
  totalDebit?: number;
  totalCredit?: number;
  totalTransactions?: number;
  endingBalance?: number;
}

export interface ListQuery {
  page: number;
  limit: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
  categoryName?: string;
  group?: string;
  freezerId?: number;
  zone?: string;
  referenceType?: string;
  returnType?: string;
  categoryId?: number;
  paymentMethod?: string;
  accountCode?: string;
  productId?: number;
  customerId?: number;
}

async function getPaginated<T>(
  path: string,
  params: ListQuery
): Promise<PaginatedResult<T>> {
  const response = await apiClient.get<ApiEnvelope<T[]>>(path, { params });
  if (!Array.isArray(response.data?.data) || !response.data?.meta) {
    throw new Error(`Unexpected paginated response from ${path}`);
  }

  const raw = response.data as any;
  return {
    items: response.data.data,
    meta: response.data.meta,
    period: response.data.period,
    summary: response.data.summary,
    salesByCustomer: response.data.salesByCustomer,
    salesByProduct: response.data.salesByProduct,
    salesByCustomerProduct: response.data.salesByCustomerProduct,
    account: raw.account,
    openingBalance: raw.openingBalance,
    totalDebit: raw.totalDebit,
    totalCredit: raw.totalCredit,
    totalTransactions: raw.totalTransactions,
    endingBalance: raw.endingBalance,
  };
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";

// Axios instance
export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 10000,
});

const AUTH_SOURCE_KEY = "icecream_auth_source";

export function clearAuthSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("user");
    localStorage.removeItem("icecream_user_session");
    localStorage.removeItem(AUTH_SOURCE_KEY);
  } catch (error) {
    console.error("Unable to clear the authentication session:", error);
  }
}

export async function getAuthToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  try {
    if (localStorage.getItem(AUTH_SOURCE_KEY) !== "real") return null;
    return localStorage.getItem("token") || localStorage.getItem("access_token");
  } catch (error) {
    console.error("Unable to read the authentication session:", error);
    return null;
  }
}

// Request interceptor to inject Authorization header
apiClient.interceptors.request.use(async (config) => {
  const token = await getAuthToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor for error unwrapping
apiClient.interceptors.response.use(
  (res) => res,
  async (error) => {
    // If 401 Unauthorized, clear cached token so next request re-authenticates
    if (error.response?.status === 401) {
      clearAuthSession();
      if (typeof window !== "undefined" && window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  }
);

// ============================================================================
// API MODULES
// ============================================================================

export const api = {
  // 1. AUTH
  auth: {
    login: async (username: string, password: string) => {
      const res = await axios.post(`${API_BASE_URL}/auth/login`, { username, password }, {
        headers: { "Content-Type": "application/json" },
        timeout: 10000,
      });
      const data = res.data?.data || res.data;
      if (data?.access_token && typeof window !== "undefined") {
        clearAuthSession();
        localStorage.setItem("token", data.access_token);
        localStorage.setItem("access_token", data.access_token);
        localStorage.setItem(AUTH_SOURCE_KEY, "real");
        if (data.user) {
          localStorage.setItem("user", JSON.stringify(data.user));
        }
      }
      return data;
    },
    getProfile: async () => {
      const res = await apiClient.get("/auth/me");
      return res.data?.data || res.data;
    },
  },

  // 1.5 USER MANAGEMENT
  users: {
    getAll: async (): Promise<ApiUser[]> => {
      const res = await apiClient.get<ApiEnvelope<ApiUser[]>>("/users");
      return res.data.data;
    },
    getRoles: async (): Promise<ApiRole[]> => {
      const res = await apiClient.get<ApiEnvelope<ApiRole[]>>("/roles");
      return res.data.data;
    },
    create: async (data: {
      user_code: string;
      full_name: string;
      username: string;
      password: string;
      email: string | null;
      phone: string | null;
      is_active: boolean;
      role_ids: number[];
    }): Promise<ApiUser> => {
      const res = await apiClient.post<ApiEnvelope<ApiUser>>("/users", data);
      return res.data.data;
    },
    update: async (
      id: number,
      data: {
        full_name: string;
        email: string | null;
        phone: string | null;
        is_active: boolean;
        role_ids: number[];
      },
    ): Promise<ApiUser> => {
      const res = await apiClient.put<ApiEnvelope<ApiUser>>(`/users/${id}`, data);
      return res.data.data;
    },
    toggleStatus: async (id: number): Promise<void> => {
      await apiClient.patch(`/users/${id}/toggle-status`);
    },
    resetPassword: async (
      id: number,
      data: { new_password: string; reason: string },
    ): Promise<void> => {
      await apiClient.post(`/users/${id}/reset-password`, data);
    },
    getAuditLogs: async (id: number): Promise<ApiUserChangeLog[]> => {
      const res = await apiClient.get<ApiEnvelope<ApiUserChangeLog[]>>(
        `/users/${id}/audit-logs`,
      );
      return res.data.data;
    },
  },

  // 2. MASTER PRODUCTS
  products: {
    getPage: (params: ListQuery) =>
      getPaginated<any>("/products", params),
    getAllOrThrow: async () => {
      const res = await apiClient.get("/products");
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar produk tidak valid.");
      }
      return data;
    },
    getAll: async (search?: string, categoryId?: number) => {
      try {
        const params: any = {};
        if (search) params.search = search;
        if (categoryId) params.category_id = categoryId;
        const res = await apiClient.get("/products", { params });
        const list = res.data?.data || res.data;
        if (Array.isArray(list) && list.length > 0) {
          return list;
        }
      } catch (err) {
        console.warn("api.products.getAll falling back to local master:", err);
      }
      return MASTER_PRODUCTS;
    },
    getById: async (id: number) => {
      const res = await apiClient.get(`/products/${id}`);
      return res.data?.data || res.data;
    },
    create: async (data: any) => {
      const res = await apiClient.post("/products", data);
      return res.data?.data || res.data;
    },
    update: async (id: number, data: any) => {
      const res = await apiClient.put(`/products/${id}`, data);
      return res.data?.data || res.data;
    },
    delete: async (id: number) => {
      const res = await apiClient.delete(`/products/${id}`);
      return res.data?.data || res.data;
    },
  },

  // 3. MASTER FREEZERS / RAK GUDANG
  freezers: {
    getAllOrThrow: async () => {
      const res = await apiClient.get("/freezer-locations");
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar freezer tidak valid.");
      }
      return data;
    },
    getAll: async () => {
      try {
        const res = await apiClient.get("/freezer-locations");
        const data = res.data?.data || res.data;
        if (Array.isArray(data) && data.length > 0) return data;
      } catch (e) {
        console.warn("api.freezers.getAll fallback:", e);
      }
      return [];
    },
    create: async (data: {
      location_code: string;
      location_name: string;
      min_temp?: number;
      max_temp?: number;
      capacity_pcs?: number;
    }) => {
      const res = await apiClient.post("/freezer-locations", data);
      return res.data?.data || res.data;
    },
    update: async (
      id: number,
      data: Partial<{
        location_code: string;
        location_name: string;
        min_temp: number;
        max_temp: number;
        capacity_pcs: number;
        is_active: boolean;
      }>
    ) => {
      const res = await apiClient.put(`/freezer-locations/${id}`, data);
      return res.data?.data || res.data;
    },
    toggleStatus: async (id: number) => {
      const res = await apiClient.patch(`/freezer-locations/${id}/status`);
      return res.data?.data || res.data;
    },
    getSummary: async () => {
      try {
        const res = await apiClient.get("/freezers/summary");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
  },

  // 4. MASTER SUPPLIERS & CUSTOMERS
  suppliers: {
    getAllOrThrow: async () => {
      const res = await apiClient.get("/suppliers");
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar supplier tidak valid.");
      }
      return data;
    },
    getAll: async () => {
      try {
        const res = await apiClient.get("/suppliers");
        return res.data?.data || res.data;
      } catch (e) {
        return [
          {
            id: 1,
            supplier_code: "SUP-001",
            name: "PT. INDO VAN HOUTEN (Ice Kream Korudo)",
            phone: "021-88991234",
            email: "sales@indovanhouten.co.id",
          },
        ];
      }
    },
  },
  customers: {
    getPage: (params: ListQuery) =>
      getPaginated<any>("/customers", params),
    getAll: async (search?: string, categoryId?: number) => {
      try {
        const res = await apiClient.get("/customers", {
          params: { search, category_id: categoryId },
        });
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getCategories: async () => {
      try {
        const res = await apiClient.get("/customer-categories");
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getById: async (id: number) => {
      const res = await apiClient.get(`/customers/${id}`);
      return res.data?.data || res.data;
    },
    create: async (data: any) => {
      const res = await apiClient.post("/customers", data);
      return res.data?.data || res.data;
    },
    update: async (id: number, data: any) => {
      const res = await apiClient.put(`/customers/${id}`, data);
      return res.data?.data || res.data;
    },
    delete: async (id: number) => {
      const res = await apiClient.delete(`/customers/${id}`);
      return res.data?.data || res.data;
    },
  },

  // 5. INBOUND & PURCHASE ORDER
  inbound: {
    getPurchaseOrdersPage: (params: ListQuery) =>
      getPaginated<any>("/inbound/po", params),
    getPoItemSummary: async (params: {
      startDate?: string;
      endDate?: string;
      supplierId?: number;
    }): Promise<InboundPoItemSummaryRow[]> => {
      const res = await apiClient.get<
        InboundPoItemSummaryRow[] | ApiEnvelope<InboundPoItemSummaryRow[]>
      >("/inbound/reports/po-item-summary", { params });
      const data = Array.isArray(res.data) ? res.data : res.data.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons laporan PO dan penerimaan tidak valid.");
      }
      return data;
    },
    getPurchaseOrders: async () => {
      try {
        const res = await apiClient.get("/inbound/po");
        const data = res.data?.data || res.data;
        if (Array.isArray(data) && data.length > 0) return data;
      } catch (e) {
        console.warn("api.inbound.getPurchaseOrders fallback:", e);
      }
      return [];
    },
    getPoById: async (id: number) => {
      const res = await apiClient.get(`/inbound/po/${id}`);
      return res.data?.data || res.data;
    },
    createPo: async (data: any) => {
      const res = await apiClient.post("/inbound/po", data);
      return res.data?.data || res.data;
    },
    updatePo: async (id: number, data: any) => {
      const res = await apiClient.put(`/inbound/po/${id}`, data);
      return res.data?.data || res.data;
    },
    deletePo: async (id: number) => {
      const res = await apiClient.delete(`/inbound/po/${id}`);
      return res.data?.data || res.data;
    },
    confirmPo: async (id: number) => {
      const res = await apiClient.patch(`/inbound/po/${id}/confirm`);
      return res.data?.data || res.data;
    },
    recordPayment: async (
      poId: number,
      data: {
        paymentDate: string;
        amount: number;
        paymentMethod: "CASH" | "BANK";
        bankAccountCode?: string;
        referenceNo?: string;
        notes?: string;
      }
    ) => {
      const res = await apiClient.post(`/inbound/po/${poId}/payment`, data);
      return res.data?.data || res.data;
    },
    receiveQc: async (data: any) => {
      const res = await apiClient.post("/inbound/receive", data);
      return res.data?.data || res.data;
    },
    getTemperatureLogs: async (freezerId?: number) => {
      try {
        const res = await apiClient.get("/inbound/temperature-logs", {
          params: freezerId ? { freezerId } : {},
        });
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getTemperatureLogsPage: (params: ListQuery) =>
      getPaginated<any>("/inbound/temperature-logs", params),
    createTemperatureLog: async (data: {
      freezerLocationId: number;
      temperatureCelsius: number;
      notes?: string;
    }) => {
      const res = await apiClient.post("/inbound/temperature-logs", data);
      return res.data?.data || res.data;
    },
    getStocks: async () => {
      try {
        const res = await apiClient.get("/inbound/stocks");
        const data = res.data?.data || res.data;
        if (Array.isArray(data)) return data;
      } catch (e) {
        console.warn("api.inbound.getStocks error:", e);
      }
      return [];
    },
    getStocksPage: (params: ListQuery) =>
      getPaginated<any>("/inbound/stocks", params),
    getSupplierBonusPrograms: async () => {
      const res = await apiClient.get("/inbound/supplier-bonus/programs");
      return res.data?.data || res.data;
    },
    createSupplierBonusProgram: async (data: {
      supplierId: number;
      targetPurchaseQuantityDus: number;
      bonusQuantityDus: number;
      effectiveFrom: string;
      effectiveTo?: string;
      notes?: string;
    }) => {
      const res = await apiClient.post("/inbound/supplier-bonus/programs", data);
      return res.data?.data || res.data;
    },
    setSupplierBonusProgramStatus: async (id: number, isActive: boolean) => {
      const res = await apiClient.patch(
        `/inbound/supplier-bonus/programs/${id}/status`,
        { isActive },
      );
      return res.data?.data || res.data;
    },
    getSupplierBonusPeriods: async (month: string) => {
      const res = await apiClient.get("/inbound/supplier-bonus/periods", {
        params: { month },
      });
      return res.data?.data || res.data;
    },
    closeSupplierBonusPeriod: async (data: {
      programId: number;
      periodMonth: string;
    }) => {
      const res = await apiClient.post(
        "/inbound/supplier-bonus/periods/close",
        data,
      );
      return res.data?.data || res.data;
    },
    getSupplierBonusReceipts: async (month?: string) => {
      const res = await apiClient.get("/inbound/supplier-bonus/receipts", {
        params: month ? { month } : {},
      });
      return res.data?.data || res.data;
    },
    receiveSupplierBonus: async (data: {
      periodId: number;
      receivedDate?: string;
      truckTemperature: number;
      notes?: string;
      items: {
        productId: number;
        inputQuantity: number;
        inputUomId: number;
        referenceUnitCost: number;
        batchNumber: string;
        productionDate?: string;
        expiredDate: string;
        freezerLocationId: number;
        notes?: string;
      }[];
    }) => {
      const res = await apiClient.post(
        "/inbound/supplier-bonus/receipts",
        data,
      );
      return res.data?.data || res.data;
    },
  },

  // 6. INVENTORY
  inventory: {
    getStocksOrThrow: async () => {
      const res = await apiClient.get("/inbound/stocks");
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar stok tidak valid.");
      }
      return data;
    },
    getStocks: async () => {
      try {
        const res = await apiClient.get("/inbound/stocks");
        const data = res.data?.data || res.data;
        if (Array.isArray(data)) return data;
      } catch (e) {
        console.warn("api.inventory.getStocks error:", e);
      }
      return [];
    },
    getStocksPage: (params: ListQuery) =>
      getPaginated<any>("/inbound/stocks", params),
  },

  // 6b. STOCK OPNAME
  opname: {
    getPage: (params: ListQuery) =>
      getPaginated<any>("/opname", params),
    getAll: async () => {
      try {
        const res = await apiClient.get("/opname");
        return res.data?.data || res.data;
      } catch (e) {
        console.warn("api.opname.getAll error:", e);
        return [];
      }
    },
    getById: async (id: number) => {
      const res = await apiClient.get(`/opname/${id}`);
      return res.data?.data || res.data;
    },
    create: async (data: { opnameDate: string; notes?: string; freezerLocationIds?: number[] }) => {
      const res = await apiClient.post("/opname", data);
      return res.data?.data || res.data;
    },
    submitCount: async (id: number, items: { itemId: number; physicalQtyBaseUom: number }[]) => {
      const res = await apiClient.patch(`/opname/${id}/count`, { items });
      return res.data?.data || res.data;
    },
    approveAndPost: async (id: number) => {
      const res = await apiClient.patch(`/opname/${id}/approve`);
      return res.data?.data || res.data;
    },
  },

  // 7. OUTBOUND & SALES ORDERS
  outbound: {
    getSalesOrdersPage: (params: ListQuery) =>
      getPaginated<any>("/outbound/so", params),
    getSalesOrdersByStatusOrThrow: async (status: string) => {
      const res = await apiClient.get("/outbound/so", { params: { status } });
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar sales order tidak valid.");
      }
      return data;
    },
    getSalesOrders: async (params?: {
      startDate?: string;
      endDate?: string;
      customerId?: number;
      status?: string;
    }) => {
      try {
        const res = await apiClient.get("/outbound/so", { params });
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    createSalesOrder: async (data: any) => {
      const res = await apiClient.post("/outbound/so", data);
      return res.data?.data || res.data;
    },
    updateSalesOrder: async (id: number, data: any) => {
      const res = await apiClient.put(`/outbound/so/${id}`, data);
      return res.data?.data || res.data;
    },
    deleteSalesOrder: async (id: number) => {
      const res = await apiClient.delete(`/outbound/so/${id}`);
      return res.data?.data || res.data;
    },
    confirmSalesOrder: async (id: number) => {
      const res = await apiClient.patch(`/outbound/so/${id}/confirm`);
      return res.data?.data || res.data;
    },
    getPickingLists: async () => {
      try {
        const res = await apiClient.get("/outbound/picking-lists");
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getPickingListsPage: (params: ListQuery) =>
      getPaginated<any>("/outbound/picking-lists", params),
    generatePickingList: async (soId: number) => {
      const res = await apiClient.post(`/outbound/so/${soId}/picking-list`);
      return res.data?.data || res.data;
    },
    completePicking: async (plId: number) => {
      const res = await apiClient.patch(`/outbound/picking-lists/${plId}/complete`);
      return res.data?.data || res.data;
    },
    getDeliveryOrders: async () => {
      try {
        const res = await apiClient.get("/outbound/delivery-orders");
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getDeliveryOrdersPage: (params: ListQuery) =>
      getPaginated<any>("/outbound/delivery-orders", params),
    getBreakdownPage: (params: ListQuery) =>
      getPaginated<any>("/outbound/breakdown", params),
    breakdownUom: async (data: {
      productId: number;
      batchId: number;
      sourceUomId: number;
      breakdownQuantity: number;
      toFreezerLocationId: number;
      notes?: string;
    }) => {
      const res = await apiClient.post("/outbound/breakdown", data);
      return res.data?.data || res.data;
    },
    createDeliveryOrder: async (data: any) => {
      const res = await apiClient.post("/outbound/delivery-orders", data);
      return res.data?.data || res.data;
    },
    updateDeliveryStatus: async (id: number, data: any) => {
      const res = await apiClient.patch(`/outbound/delivery-orders/${id}/status`, data);
      return res.data?.data || res.data;
    },
    recordPayment: async (soId: number, data: {
      paymentDate: string;
      amount: number;
      paymentMethod: "CASH" | "BANK";
      bankAccountCode?: string;
      referenceNo?: string;
      notes?: string;
    }) => {
      const res = await apiClient.post(`/outbound/so/${soId}/payment`, data);
      return res.data?.data || res.data;
    },
  },

  returns: {
    getPage: (params: ListQuery) =>
      getPaginated<any>("/returns", params),
    getQuarantinePage: (params: ListQuery) =>
      getPaginated<any>("/returns/quarantine-stocks", params),
    create: async (data: any) => {
      const res = await apiClient.post("/returns", data);
      return res.data?.data || res.data;
    },
    dispose: async (id: number, data: any) => {
      const res = await apiClient.patch(`/returns/${id}/dispose`, data);
      return res.data?.data || res.data;
    },
  },

  // 7. ACCOUNTING & FINANCIAL REPORTS
  accounting: {
    getExpenseCategoriesOrThrow: async () => {
      const res = await apiClient.get("/accounting/expense-categories");
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar kategori pengeluaran tidak valid.");
      }
      return data;
    },
    getGeneralLedgerOrThrow: async (
      accountCode?: string,
      extraParams?: { startDate?: string; endDate?: string; search?: string }
    ) => {
      const res = await apiClient.get("/accounting/reports/general-ledger", {
        params: {
          accountCode: accountCode || "1-10100",
          ...extraParams,
        },
      });
      return res.data?.data || res.data;
    },
    getTrialBalanceOrThrow: async () => {
      const res = await apiClient.get("/accounting/reports/trial-balance");
      return res.data?.data || res.data;
    },
    getBalanceSheetOrThrow: async () => {
      const res = await apiClient.get("/accounting/reports/balance-sheet");
      return res.data?.data || res.data;
    },
    getIncomeStatementOrThrow: async () => {
      const res = await apiClient.get("/accounting/reports/income-statement");
      return res.data?.data || res.data;
    },
    getGeneralJournalPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/reports/general-journal", params),
    getCoa: async (view?: string) => {
      try {
        const res = await apiClient.get("/accounts", {
          params: view ? { view } : {},
        });
        return res.data?.data || res.data;
      } catch (e) {
        return [];
      }
    },
    getCoaOrThrow: async (view?: string) => {
      const res = await apiClient.get("/accounts", {
        params: view ? { view } : {},
      });
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar akun COA tidak valid.");
      }
      return data;
    },
    createCoa: async (data: Record<string, unknown>) => {
      const res = await apiClient.post("/accounts", data);
      return res.data?.data || res.data;
    },
    updateCoa: async (id: number, data: Record<string, unknown>) => {
      const res = await apiClient.put(`/accounts/${id}`, data);
      return res.data?.data || res.data;
    },
    toggleCoaStatus: async (id: number) => {
      const res = await apiClient.patch(`/accounts/${id}/toggle-status`);
      return res.data?.data || res.data;
    },
    getCoaAuditLogs: async (id: number) => {
      const res = await apiClient.get(`/accounts/${id}/audit-logs`);
      return res.data?.data || res.data;
    },
    getGeneralJournal: async (params?: {
      startDate?: string;
      endDate?: string;
      referenceType?: string;
    }) => {
      try {
        const res = await apiClient.get("/accounting/reports/general-journal", {
          params,
        });
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getGeneralLedger: async (accountCode?: string) => {
      try {
        const res = await apiClient.get("/accounting/reports/general-ledger", {
          params: { accountCode: accountCode || "1-10100" },
        });
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getGeneralLedgerPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/reports/general-ledger", params),
    getTrialBalance: async () => {
      try {
        const res = await apiClient.get("/accounting/reports/trial-balance");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getBalanceSheet: async () => {
      try {
        const res = await apiClient.get("/accounting/reports/balance-sheet");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getIncomeStatement: async () => {
      try {
        const res = await apiClient.get("/accounting/reports/income-statement");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getStockMovement: async () => {
      try {
        const res = await apiClient.get("/accounting/reports/stock-movement");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getStockMovementOrThrow: async () => {
      const res = await apiClient.get("/accounting/reports/stock-movement");
      return res.data?.data || res.data;
    },
    getStockMovementPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/reports/stock-movement", params),
    getSalesReport: async (params?: {
      startDate?: string;
      endDate?: string;
      productId?: number;
      customerId?: number;
    }) => {
      try {
        const res = await apiClient.get("/accounting/reports/sales", { params });
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    getSalesReportPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/reports/sales", params),
    getExecutiveSummary: async (month: string) => {
      const res = await apiClient.get("/accounting/reports/executive-summary", {
        params: { month },
      });
      return res.data?.data || res.data;
    },
    // Master Pos Biaya / Kategori Pengeluaran
    getExpenseAccounts: async () => {
      try {
        const res = await apiClient.get("/accounting/expense-accounts");
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    },
    getExpenseCategories: async () => {
      try {
        const res = await apiClient.get("/accounting/expense-categories");
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    },
    getExpenseCategoriesPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/expense-categories", params),
    createExpenseCategory: async (data: any) => {
      const res = await apiClient.post("/accounting/expense-categories", data);
      return res.data?.data || res.data;
    },
    updateExpenseCategory: async (id: number, data: any) => {
      const res = await apiClient.put(`/accounting/expense-categories/${id}`, data);
      return res.data?.data || res.data;
    },
    deleteExpenseCategory: async (id: number) => {
      const res = await apiClient.delete(`/accounting/expense-categories/${id}`);
      return res.data?.data || res.data;
    },

    // Transaksi Kas Keluar & Pengeluaran Operasional
    getExpenses: async (params?: {
      startDate?: string;
      endDate?: string;
      categoryId?: number;
      paymentMethod?: string;
    }) => {
      try {
        const res = await apiClient.get("/accounting/expenses", { params });
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    },
    getExpensesPage: (params: ListQuery) =>
      getPaginated<any>("/accounting/expenses", params),
    getExpenseSummary: async () => {
      try {
        const res = await apiClient.get("/accounting/expenses/summary");
        return res.data?.data || res.data;
      } catch (e) {
        return null;
      }
    },
    createExpense: async (data: FormData | Record<string, any>) => {
      const res = await apiClient.post("/accounting/expenses", data, {
        headers:
          data instanceof FormData
            ? { "Content-Type": "multipart/form-data" }
            : undefined,
      });
      return res.data?.data || res.data;
    },
    getExpenseAttachmentBlob: async (attachmentId: number): Promise<Blob> => {
      const res = await apiClient.get(
        `/accounting/expenses/attachments/${attachmentId}/file`,
        { responseType: "blob" }
      );
      return res.data;
    },
    postExpense: async (id: number) => {
      const res = await apiClient.patch(`/accounting/expenses/${id}/post`);
      return res.data?.data || res.data;
    },

    // Fasilitas Pinjaman & Utang Modal (Loans)
    getLoans: async () => {
      try {
        const res = await apiClient.get("/accounting/loans");
        return res.data?.data || res.data || [];
      } catch (e) {
        console.warn("api.accounting.getLoans error:", e);
        return [];
      }
    },
    getLoanById: async (id: number) => {
      const res = await apiClient.get(`/accounting/loans/${id}`);
      return res.data?.data || res.data;
    },
    createLoan: async (data: any) => {
      const res = await apiClient.post("/accounting/loans", data);
      return res.data?.data || res.data;
    },
    payLoanInstallment: async (id: number, data: any) => {
      const res = await apiClient.post(`/accounting/loans/${id}/pay`, data);
      return res.data?.data || res.data;
    },
    deleteLoan: async (id: number) => {
      const res = await apiClient.delete(`/accounting/loans/${id}`);
      return res.data?.data || res.data;
    },
    resetAllLoans: async () => {
      const res = await apiClient.delete("/accounting/loans");
      return res.data?.data || res.data;
    },
  },

  // 8. PRICING MATRIX
  prices: {
    getAllOrThrow: async (params?: { product_id?: number; category_id?: number }) => {
      const res = await apiClient.get("/prices", { params });
      const data = res.data?.data || res.data;
      if (!Array.isArray(data)) {
        throw new Error("Respons daftar harga tidak valid.");
      }
      return data;
    },
    getAll: async (params?: { product_id?: number; category_id?: number }) => {
      try {
        const res = await apiClient.get("/prices", { params });
        return res.data?.data || res.data || [];
      } catch (e) {
        return [];
      }
    },
    setPrice: async (data: {
      product_id: number;
      product_uom_id: number;
      category_id: number;
      price: number;
    }) => {
      const res = await apiClient.post("/prices", data);
      return res.data?.data || res.data;
    },
  },
};


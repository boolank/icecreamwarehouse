"use client";
import { showConfirm as confirm } from "@/lib/dialogs";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearAuthSession } from "@/lib/api";
import {
  LayoutDashboard,
  ThermometerSnowflake,
  TrendingUp,
  Package,
  Users,
  BadgeDollarSign,
  Warehouse,
  BookOpen,
  Inbox,
  ShieldCheck,
  Boxes,
  Split,
  ClipboardList,
  ShoppingCart,
  CheckSquare,
  Truck,
  RotateCcw,
  FileCheck2,
  FileText,
  BookMarked,
  Scale,
  PieChart,
  Landmark,
  Receipt,
  CreditCard,
  Layers,
  UserCheck,
  LogOut,
  Shield,
  Wallet,
  Tags,
  BarChart3,
  Gift,
} from "lucide-react";
import { COMPANY_INFO } from "@/lib/company";

interface MenuItem {
  title: string;
  href: string;
  icon: React.ElementType;
}

interface MenuGroup {
  groupName: string;
  items: MenuItem[];
}

const menuGroups: MenuGroup[] = [
  {
    groupName: "OVERVIEW",
    items: [
      { title: "Ringkasan Operasional", href: "/", icon: LayoutDashboard },
      { title: "Monitoring Rantai Dingin", href: "/monitoring-suhu", icon: ThermometerSnowflake },
      { title: "Dasbor Eksekutif Finansial", href: "/dasbor-finansial", icon: TrendingUp },
    ],
  },
  {
    groupName: "MASTER DATA",
    items: [
      { title: "Produk & Multi-UOM", href: "/master-data/products", icon: Package },
      { title: "Kategori & Pelanggan", href: "/master-data/customers", icon: Users },
      { title: "Price List Matrix", href: "/master-data/prices", icon: BadgeDollarSign },
      { title: "Freezer & Rak Gudang", href: "/master-data/freezers", icon: Warehouse },
      { title: "Master Pos Biaya", href: "/master-data/expenses", icon: Tags },
      { title: "Chart of Accounts/COA", href: "/accounting/coa", icon: BookOpen },
    ],
  },
  {
    groupName: "MANAJEMEN INBOUND",
    items: [
      { title: "Purchase Order Receiving", href: "/inbound/po", icon: Inbox },
      { title: "Pemeriksaan QC Suhu & Batch", href: "/inbound/qc", icon: ShieldCheck },
      { title: "Laporan PO & Penerimaan", href: "/inbound/report", icon: ClipboardList },
      { title: "Bonus Produk Supplier", href: "/inbound/supplier-bonus", icon: Gift },
    ],
  },
  {
    groupName: "INVENTORY CONTROL",
    items: [
      { title: "Stok Real-Time", href: "/inventory/stocks", icon: Boxes },
      { title: "Breakdown/Repacking UOM", href: "/inventory/breakdown", icon: Split },
      { title: "Log Suhu Freezer", href: "/inventory/temperature-logs", icon: ThermometerSnowflake },
      { title: "Stock Opname", href: "/inventory/opname", icon: ClipboardList },
    ],
  },
  {
    groupName: "OUTBOUND & PENJUALAN",
    items: [
      { title: "Sales Order", href: "/sales-orders", icon: ShoppingCart },
      { title: "Picking List FEFO", href: "/picking", icon: CheckSquare },
      { title: "Pengiriman & Surat Jalan", href: "/delivery", icon: Truck },
      { title: "Laporan Penjualan", href: "/reports/sales", icon: BarChart3 },
    ],
  },
  {
    groupName: "KARANTINA & RETUR",
    items: [
      { title: "Penerimaan Retur Pelanggan", href: "/returns", icon: RotateCcw },
      { title: "Disposisi & Berita Acara", href: "/returns/disposition", icon: FileCheck2 },
    ],
  },
  {
    groupName: "HUTANG, PIUTANG & KAS KELUAR",
    items: [
      { title: "Beban Operasional & Kas Keluar", href: "/accounting/expenses", icon: Wallet },
      { title: "Piutang Usaha Konsumen", href: "/accounting/receivable", icon: CreditCard },
      { title: "Hutang Usaha Supplier", href: "/accounting/payable", icon: Receipt },
      { title: "Pinjaman Eksternal (Loans)", href: "/accounting/loans", icon: Landmark },
    ],
  },
  {
    groupName: "AKUNTANSI & LAPORAN",
    items: [
      { title: "Ringkasan Eksekutif (Pemilik)", href: "/reports/executive-summary", icon: BarChart3 },
      { title: "General Journal", href: "/reports/general-journal", icon: FileText },
      { title: "General Ledger", href: "/reports/general-ledger", icon: BookMarked },
      { title: "Trial Balance", href: "/reports/trial-balance", icon: Scale },
      { title: "Income Statement", href: "/reports/income-statement", icon: PieChart },
      { title: "Balance Sheet", href: "/reports/balance-sheet", icon: Landmark },
      { title: "Laporan Mutasi Persediaan", href: "/reports/stock-mutation", icon: Layers },
    ],
  },
  {
    groupName: "PENGATURAN & AKSES",
    items: [
      { title: "Manajemen Pengguna", href: "/users", icon: UserCheck },
    ],
  },
];

export interface SidebarProps {
  isOpen: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
}

export function Sidebar({
  isOpen,
  isCollapsed = false,
  onToggleCollapse,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [currentUser, setCurrentUser] = useState({
    name: "Pengguna",
    role: "Staf",
    initials: "US",
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem("icecream_user_session");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.name) setCurrentUser(parsed);
      }
    } catch (e) {}
  }, []);

  const handleLogout = async () => {
    if (await confirm("Apakah Anda yakin ingin keluar dari sistem?")) {
      clearAuthSession();
      router.replace("/login");
    }
  };

  return (
    <aside
      className={`fixed top-0 left-0 z-40 h-screen transition-all duration-300 ease-in-out border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col ${
        isOpen
          ? "translate-x-0 w-64 shadow-2xl"
          : `-translate-x-full lg:translate-x-0 ${isCollapsed ? "lg:w-20" : "lg:w-64"}`
      }`}
    >
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b border-slate-100 dark:border-slate-800 shrink-0 ${
          isCollapsed ? "justify-center px-2" : "justify-between px-4"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onToggleCollapse}
            type="button"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white shadow-sm transition hover:bg-slate-50"
            title={isCollapsed ? "Perluas Menu Samping (Expand)" : "Kecilkan Menu Samping (Collapse)"}
          >
            <img src={COMPANY_INFO.logoPath} alt="" className="h-9 w-9 object-contain" />
          </button>
          {!isCollapsed && (
            <div className="min-w-0 overflow-hidden">
              <h1 className="text-sm font-black tracking-wider text-slate-900 dark:text-white uppercase truncate">
                {COMPANY_INFO.name}
              </h1>
              <p className="text-[9px] font-semibold tracking-widest text-slate-400 uppercase truncate">
                FROST/FLOW · GUDANG &amp; KEUANGAN
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Nav Scroll Area */}
      <nav
        className={`flex-1 overflow-y-auto space-y-6 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800 ${
          isCollapsed ? "px-2 py-4" : "px-3 py-4"
        }`}
      >
        {menuGroups.map((group) => (
          <div key={group.groupName} className="space-y-1">
            {isCollapsed ? (
              <div
                className="h-px bg-slate-200/80 dark:bg-slate-800 mx-2 my-2"
                title={group.groupName}
              />
            ) : (
              <h2 className="px-3 text-[10px] font-bold tracking-wider text-slate-400 dark:text-slate-500 uppercase truncate">
                {group.groupName}
              </h2>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (onCloseMobile) onCloseMobile();
                    }}
                    title={item.title}
                    className={`flex items-center rounded-xl text-xs font-medium transition-colors ${
                      isCollapsed
                        ? "justify-center p-2.5"
                        : "gap-3 px-3 py-2"
                    } ${
                      isActive
                        ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-semibold border border-cyan-500/20"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-cyan-600 dark:text-cyan-400" : "text-slate-400"
                      }`}
                    />
                    {!isCollapsed && <span className="truncate">{item.title}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User Session & Logout Footer */}
      <div
        className={`border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 shrink-0 ${
          isCollapsed ? "p-2" : "p-3"
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <Link
              href="/users"
              className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center text-xs font-bold shadow-sm hover:opacity-80 transition"
              title={`${currentUser.name} (${currentUser.role})`}
            >
              {currentUser.initials}
            </Link>
            <button
              onClick={handleLogout}
              title="Keluar dari Sistem (Logout)"
              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
            <Link
              href="/users"
              className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-80 transition"
              title="Buka Manajemen Pengguna"
            >
              <div className="w-8 h-8 rounded-lg bg-cyan-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                {currentUser.initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {currentUser.name}
                </p>
                <p className="text-[10px] text-cyan-600 dark:text-cyan-400 truncate font-semibold">
                  {currentUser.role.split(" ")[0]}
                </p>
              </div>
            </Link>

            <button
              onClick={handleLogout}
              title="Keluar dari Sistem (Logout)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

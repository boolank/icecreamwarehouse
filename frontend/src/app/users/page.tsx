"use client";
import { showAlert as alert } from "@/lib/dialogs";

import React, { useEffect, useState } from "react";
import axios from "axios";
import { api, ApiRole, ApiUser, ApiUserChangeLog } from "@/lib/api";
import {
  Users,
  Plus,
  Search,
  Filter,
  UserCheck,
  Shield,
  Key,
  Edit2,
  CheckCircle2,
  X,
  History,
  Lock,
  Mail,
  Phone,
  Power,
  User,
  Clock,
  ArrowRight,
  ShieldCheck,
  Check,
  AlertCircle
} from "lucide-react";

interface UserAccount {
  id: number;
  userCode: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  roles: ApiRole[];
  lastLoginAt: string;
  isActive: boolean;
}

interface UserAuditLog {
  id: string;
  userCode: string;
  fullName: string;
  action: string;
  changedBy: string;
  changedAt: string;
  notes: string;
  changes: {
    field: string;
    oldValue: string;
    newValue: string;
  }[];
}

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("id-ID");
};

const getRequestErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ error?: { message?: string }; message?: string }>(error)) {
    return error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      "Permintaan ke server gagal.";
  }
  return error instanceof Error ? error.message : "Permintaan ke server gagal.";
};

const mapApiUser = (user: ApiUser): UserAccount => ({
  id: user.id,
  userCode: user.user_code,
  fullName: user.full_name,
  username: user.username,
  email: user.email || "",
  phone: user.phone || "",
  roles: user.user_roles.map((userRole) => userRole.role),
  lastLoginAt: formatDateTime(user.last_login_at),
  isActive: user.is_active,
});

const formatAuditValue = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Aktif" : "Nonaktif";
  return typeof value === "string" ? value : JSON.stringify(value) || String(value);
};

const mapAuditLog = (log: ApiUserChangeLog, user: UserAccount): UserAuditLog => {
  const changedColumns = log.changed_columns || [];
  const action = log.operation === "INSERT"
    ? "TAMBAH_PENGGUNA"
    : changedColumns.includes("password_hash")
      ? "RESET_PASSWORD"
      : changedColumns.includes("is_active") && changedColumns.length === 1
        ? "UBAH_STATUS"
    : changedColumns.some((field) => field.includes("role"))
      ? "UBAH_ROLE"
      : "UPDATE_DATA";

  return {
    id: String(log.id),
    userCode: user.userCode,
    fullName: user.fullName,
    action,
    changedBy: log.user?.full_name || "Sistem",
    changedAt: formatDateTime(log.created_at),
    notes: changedColumns.length
      ? `${log.operation}: ${changedColumns.join(", ")}`
      : log.operation,
    changes: changedColumns.map((field) => ({
      field,
      oldValue: formatAuditValue(log.old_data?.[field]),
      newValue: formatAuditValue(log.new_data?.[field]),
    })),
  };
};

export default function UserManagementPage() {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [roles, setRoles] = useState<ApiRole[]>([]);
  const [auditLogs, setAuditLogs] = useState<UserAuditLog[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("SEMUA");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isAuditLoading, setIsAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  // Active User for Modal Actions
  const [activeUser, setActiveUser] = useState<UserAccount | null>(null);

  // Add Form State
  const [newUserData, setNewUserData] = useState({
    userCode: "",
    fullName: "",
    username: "",
    password: "",
    email: "",
    phone: "",
    roles: [] as number[],
    isActive: true,
  });

  // Edit Form State
  const [editUserData, setEditUserData] = useState({
    fullName: "",
    email: "",
    phone: "",
    roles: [] as number[],
    isActive: true,
  });

  // Reset Password State
  const [resetPasswordData, setResetPasswordData] = useState({
    newPassword: "",
    confirmPassword: "",
    reason: "",
  });

  const loadData = React.useCallback(async () => {
    setIsLoading(true);
    setRequestError(null);
    try {
      const [apiRoles, apiUsers] = await Promise.all([
        api.users.getRoles(),
        api.users.getAll(),
      ]);
      setUsers(apiUsers.map(mapApiUser));
      setRoles(apiRoles);
    } catch (error) {
      setRequestError(getRequestErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const getRoleBadge = (roleCode: string) => {
    switch (roleCode) {
      case "ADMIN_SISTEM":
        return "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20";
      case "MANAJER_GUDANG":
      case "OWNER":
        return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20";
      case "OPERATOR_INBOUND":
        return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
      case "OPERATOR_OUTBOUND":
      case "PETUGAS_GUDANG":
        return "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20";
      case "DRIVER":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      case "STAF_FINANCE":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      default:
        return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700";
    }
  };

  const getRoleLabel = (role: ApiRole) => role.role_name;

  const toggleRoleSelection = (roleIds: number[], roleId: number) =>
    roleIds.includes(roleId)
      ? roleIds.filter((selectedRoleId) => selectedRoleId !== roleId)
      : [...roleIds, roleId];

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.userCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === "SEMUA" ||
      u.roles.some((role) => role.role_code === roleFilter);
    return matchesSearch && matchesRole;
  });

  // Open Add Modal
  const openAddModal = () => {
    const lastCode = users.reduce((maxCode, user) => {
      const match = user.userCode.match(/(\d+)$/);
      return Math.max(maxCode, match ? Number(match[1]) : 0);
    }, 0);
    const nextNum = String(lastCode + 1).padStart(4, "0");
    setNewUserData({
      userCode: `USR-${nextNum}`,
      fullName: "",
      username: "",
      password: "",
      email: "",
      phone: "",
      roles: [],
      isActive: true,
    });
    setRequestError(null);
    setIsAddModalOpen(true);
  };

  // Save Add Modal
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserData.fullName.trim() || !newUserData.username.trim()) {
      alert("Nama lengkap dan username wajib diisi!");
      return;
    }

    if (newUserData.roles.length === 0) {
      alert("Pilih minimal satu peran / hak akses!");
      return;
    }

    setIsSaving(true);
    setRequestError(null);
    try {
      const created = await api.users.create({
        user_code: newUserData.userCode.trim().toUpperCase(),
        full_name: newUserData.fullName.trim(),
        username: newUserData.username.trim().toLowerCase(),
        password: newUserData.password,
        email: newUserData.email.trim() || null,
        phone: newUserData.phone.trim() || null,
        is_active: newUserData.isActive,
        role_ids: newUserData.roles,
      });
      const createdUser = mapApiUser(created);
      setUsers((currentUsers) => [...currentUsers, createdUser]);
      setIsAddModalOpen(false);
      showToast(`Pengguna ${createdUser.fullName} berhasil ditambahkan!`);
    } catch (error) {
      setRequestError(getRequestErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (user: UserAccount) => {
    setActiveUser(user);
    setEditUserData({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      roles: user.roles.map((role) => role.id),
      isActive: user.isActive,
    });
    setRequestError(null);
    setIsEditModalOpen(true);
  };

  // Save Edit Modal
  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;

    if (editUserData.roles.length === 0) {
      alert("Pilih minimal satu peran / hak akses!");
      return;
    }

    setIsSaving(true);
    setRequestError(null);
    try {
      const updated = await api.users.update(activeUser.id, {
        full_name: editUserData.fullName.trim(),
        email: editUserData.email.trim() || null,
        phone: editUserData.phone.trim() || null,
        role_ids: editUserData.roles,
        is_active: editUserData.isActive,
      });
      const updatedUser = mapApiUser(updated);
      setUsers((currentUsers) =>
        currentUsers.map((user) => user.id === updatedUser.id ? updatedUser : user),
      );
      setIsEditModalOpen(false);
      showToast(`Data pengguna ${updatedUser.fullName} berhasil diperbarui!`);
    } catch (error) {
      setRequestError(getRequestErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle User Active Status
  const handleToggleStatus = async (user: UserAccount) => {
    if (user.roles.some((role) => role.role_code === "ADMIN_SISTEM") && user.isActive) {
      alert("Administrator Sistem utama tidak dapat dinonaktifkan demi keselamatan operasional server!");
      return;
    }

    const nextStatus = !user.isActive;
    setRequestError(null);
    setIsSaving(true);
    try {
      await api.users.toggleStatus(user.id);
      setUsers((currentUsers) =>
        currentUsers.map((currentUser) =>
          currentUser.id === user.id
            ? { ...currentUser, isActive: nextStatus }
            : currentUser,
        ),
      );
      showToast(`Status pengguna ${user.fullName} diubah menjadi ${nextStatus ? "AKTIF" : "NON-AKTIF"}`);
    } catch (error) {
      setRequestError(getRequestErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  // Open Reset Password Modal
  const openResetPasswordModal = (user: UserAccount) => {
    setActiveUser(user);
    setResetPasswordData({
      newPassword: "",
      confirmPassword: "",
      reason: "Permintaan staf operasional atau reset berkala",
    });
    setIsResetPasswordModalOpen(true);
  };

  // Save Reset Password Modal
  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;

    if (resetPasswordData.newPassword.length < 6) {
      alert("Kata sandi baru minimal harus 6 karakter!");
      return;
    }

    if (resetPasswordData.newPassword !== resetPasswordData.confirmPassword) {
      alert("Konfirmasi kata sandi tidak cocok dengan kata sandi baru!");
      return;
    }

    setIsSaving(true);
    setRequestError(null);
    try {
      await api.users.resetPassword(activeUser.id, {
        new_password: resetPasswordData.newPassword,
        reason: resetPasswordData.reason.trim(),
      });
      setIsResetPasswordModalOpen(false);
      showToast(`Kata sandi pengguna ${activeUser.fullName} berhasil direset!`);
    } catch (error) {
      setRequestError(getRequestErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  // Open Audit Modal
  const openAuditModal = async (user: UserAccount) => {
    setActiveUser(user);
    setIsAuditModalOpen(true);
    setAuditLogs([]);
    setAuditError(null);
    setIsAuditLoading(true);
    try {
      const records = await api.users.getAuditLogs(user.id);
      setAuditLogs(records.map((record) => mapAuditLog(record, user)));
    } catch (error) {
      setAuditError(getRequestErrorMessage(error));
    } finally {
      setIsAuditLoading(false);
    }
  };

  const getActionBadgeClass = (action: UserAuditLog["action"]) => {
    switch (action) {
      case "TAMBAH_PENGGUNA":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
      case "UPDATE_DATA":
      case "UBAH_ROLE":
        return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20";
      case "RESET_PASSWORD":
        return "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20";
      case "UBAH_STATUS":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
      default:
        return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
    }
  };

  const activeAuditRecords = auditLogs;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 bg-emerald-600 text-white rounded-xl shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMsg}</span>
        </div>
      )}
      {requestError && (
        <div role="alert" className="fixed top-5 right-5 z-[60] flex max-w-lg items-center gap-2.5 px-4 py-3 bg-rose-600 text-white rounded-xl shadow-lg text-xs font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{requestError}</span>
          <button type="button" onClick={() => setRequestError(null)} aria-label="Tutup pesan error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <nav className="text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>Pengaturan &amp; Akses</span> &rsaquo;{" "}
            <span className="text-cyan-600 dark:text-cyan-400 font-medium">
              Manajemen Pengguna
            </span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-cyan-500" />
            Manajemen Pengguna &amp; Hak Akses Gudang
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dikelola oleh Admin / Manajer Gudang untuk mengatur akun staf operasional, peran hak akses, reset sandi, dan status keaktifan login.
          </p>
        </div>

        <button
          onClick={openAddModal}
          disabled={isLoading || roles.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-xs transition-all shadow-sm hover:shadow cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Pengguna Baru</span>
        </button>
      </div>

      {/* Metric Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
            Total Pengguna
          </span>
          <span className="text-2xl font-bold text-slate-900 dark:text-white mt-1 block">
            {users.length} <span className="text-xs font-normal text-slate-400">Akun</span>
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
            Pengguna Aktif
          </span>
          <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 block">
            {users.filter((u) => u.isActive).length} <span className="text-xs font-normal text-slate-400">Staf</span>
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider block">
            Operasional Cold Chain
          </span>
          <span className="text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-1 block">
            {users.filter((u) => u.roles.some((role) => role.role_code.includes("OPERATOR") || role.role_code.includes("GUDANG"))).length} <span className="text-xs font-normal text-slate-400">Personel</span>
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider block">
            Finance &amp; Logistik
          </span>
          <span className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 mt-1 block">
            {users.filter((u) => u.roles.some((role) => role.role_code === "STAF_FINANCE" || role.role_code === "DRIVER")).length} <span className="text-xs font-normal text-slate-400">Personel</span>
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama lengkap, username, kode user, atau email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-cyan-500/50 transition-all text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <Filter className="w-4 h-4 text-slate-400 shrink-0 mr-1" />
          <button
            onClick={() => setRoleFilter("SEMUA")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              roleFilter === "SEMUA"
                ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-semibold"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-transparent"
            }`}
          >
            Semua Peran
          </button>
          {roles.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setRoleFilter(opt.role_code)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                roleFilter === opt.role_code
                  ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 font-semibold"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-transparent"
              }`}
            >
              {opt.role_name}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 uppercase font-semibold tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Kode &amp; Nama Lengkap</th>
                <th className="px-5 py-3.5">Username Login</th>
                <th className="px-5 py-3.5">Peran / Hak Akses</th>
                <th className="px-5 py-3.5">Kontak Staf</th>
                <th className="px-5 py-3.5">Terakhir Masuk</th>
                <th className="px-5 py-3.5 text-center">Status</th>
                <th className="px-5 py-3.5 text-right">Aksi Kelola</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Memuat data pengguna dari database...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    Tidak ada pengguna yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : filteredUsers.map((user) => (
                <tr
                  key={user.id}
                  className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors ${
                    !user.isActive ? "opacity-60 bg-slate-50/30 dark:bg-slate-950/30" : ""
                  }`}
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center font-bold text-xs uppercase shrink-0 border border-cyan-500/20">
                        {user.fullName.substring(0, 2)}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {user.fullName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                          {user.userCode}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-5 py-3.5 font-mono text-slate-800 dark:text-slate-200">
                    <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-[11px]">
                      @{user.username}
                    </span>
                  </td>

                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <span
                          key={role.id}
                          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold border ${getRoleBadge(role.role_code)}`}
                        >
                          {getRoleLabel(role)}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <Mail className="w-3 h-3 text-slate-400" />
                      <span>{user.email}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px]">
                      <Phone className="w-3 h-3 text-slate-400" />
                      <span>{user.phone}</span>
                    </div>
                  </td>

                  <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {user.lastLoginAt}
                  </td>

                  <td className="px-5 py-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(user)}
                      disabled={isSaving}
                      title={user.isActive ? "Klik untuk nonaktifkan" : "Klik untuk aktifkan"}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium transition cursor-pointer disabled:opacity-60 ${
                        user.isActive
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-300 dark:border-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{user.isActive ? "Aktif" : "Non-Aktif"}</span>
                    </button>
                  </td>

                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => openEditModal(user)}
                        title="Ubah Profil Pengguna"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openResetPasswordModal(user)}
                        title="Reset Kata Sandi"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Key className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openAuditModal(user)}
                        title="Riwayat Jejak Audit Perubahan"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Tambah Pengguna Baru */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Tambah Akun Staf Pengguna Baru
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Otorisasi kredensial login dan penugasan peran hak akses gudang
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kode Pengguna <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserData.userCode}
                    onChange={(e) => setNewUserData({ ...newUserData, userCode: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Peran / Hak Akses <span className="text-rose-500">*</span>
                  </label>
                  <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                    {roles.map((r) => (
                      <label key={r.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newUserData.roles.includes(r.id)}
                          onChange={() => setNewUserData({
                            ...newUserData,
                            roles: toggleRoleSelection(newUserData.roles, r.id),
                          })}
                          className="rounded text-cyan-600 focus:ring-0 cursor-pointer"
                        />
                        {r.role_name}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">Pilih satu atau lebih peran.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap Staf <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Budi Santoso"
                  value={newUserData.fullName}
                  onChange={(e) => setNewUserData({ ...newUserData, fullName: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Username Login <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: budi_santoso"
                    value={newUserData.username}
                    onChange={(e) => setNewUserData({ ...newUserData, username: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kata Sandi Awal <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={newUserData.password}
                    onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Staf
                  </label>
                  <input
                    type="email"
                    placeholder="budi@frostflow.id"
                    value={newUserData.email}
                    onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nomor WhatsApp / HP
                  </label>
                  <input
                    type="tel"
                    placeholder="0812-xxxx-xxxx"
                    value={newUserData.phone}
                    onChange={(e) => setNewUserData({ ...newUserData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUserData.isActive}
                    onChange={(e) => setNewUserData({ ...newUserData, isActive: e.target.checked })}
                    className="rounded text-cyan-600 focus:ring-0 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white block">
                      Status Akun Aktif
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Pengguna langsung dapat masuk ke sistem menggunakan kredensial ini.
                    </span>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-xs font-medium shadow-sm transition"
                >
                  {isSaving ? "Menyimpan..." : "Simpan Pengguna"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Profil Pengguna */}
      {isEditModalOpen && activeUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Ubah Data Pengguna: {activeUser.fullName}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Kode: <span className="font-mono font-bold text-indigo-500">{activeUser.userCode}</span> | Username: <span className="font-mono">@{activeUser.username}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nama Lengkap Staf <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editUserData.fullName}
                  onChange={(e) => setEditUserData({ ...editUserData, fullName: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Peran / Hak Akses
                </label>
                <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                  {roles.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                      checked={editUserData.roles.includes(r.id)}
                        onChange={() => setEditUserData({
                          ...editUserData,
                        roles: toggleRoleSelection(editUserData.roles, r.id),
                        })}
                        className="rounded text-indigo-600 focus:ring-0 cursor-pointer"
                      />
                    {r.role_name}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">Pilih satu atau lebih peran.</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Staf
                  </label>
                  <input
                    type="email"
                    value={editUserData.email}
                    onChange={(e) => setEditUserData({ ...editUserData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nomor WhatsApp / HP
                  </label>
                  <input
                    type="tel"
                    value={editUserData.phone}
                    onChange={(e) => setEditUserData({ ...editUserData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">
                    Status Keaktifan Akun
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Akun non-aktif diblokir dari proses login sistem
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditUserData({ ...editUserData, isActive: !editUserData.isActive })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    editUserData.isActive
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {editUserData.isActive ? "AKTIF" : "NON-AKTIF"}
                </button>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-medium shadow-sm transition"
                >
                  {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Reset Kata Sandi */}
      {isResetPasswordModalOpen && activeUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Reset Kata Sandi Pengguna
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Pengguna: <span className="font-semibold text-purple-600">{activeUser.fullName}</span> (@{activeUser.username})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsResetPasswordModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveResetPassword} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kata Sandi Baru <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="Minimal 6 karakter..."
                  value={resetPasswordData.newPassword}
                  onChange={(e) =>
                    setResetPasswordData({ ...resetPasswordData, newPassword: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Konfirmasi Kata Sandi Baru <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  placeholder="Ulangi kata sandi baru..."
                  value={resetPasswordData.confirmPassword}
                  onChange={(e) =>
                    setResetPasswordData({ ...resetPasswordData, confirmPassword: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Alasan / Catatan Audit Reset
                </label>
                <input
                  type="text"
                  value={resetPasswordData.reason}
                  onChange={(e) =>
                    setResetPasswordData({ ...resetPasswordData, reason: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsResetPasswordModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-medium shadow-sm transition"
                >
                  {isSaving ? "Menyimpan..." : "Simpan Kata Sandi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Riwayat Perubahan (Audit Trail) */}
      {isAuditModalOpen && activeUser && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-start">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Riwayat Jejak Audit Akun Pengguna
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Pengguna: <span className="font-mono font-bold text-amber-600">{activeUser.userCode}</span> - {activeUser.fullName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAuditModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] overflow-y-auto space-y-3 pr-1">
              {isAuditLoading ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Memuat riwayat audit...
                </div>
              ) : auditError ? (
                <div role="alert" className="p-8 text-center text-rose-500 text-xs">
                  {auditError}
                </div>
              ) : activeAuditRecords.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Belum ada catatan riwayat perubahan untuk akun ini.
                </div>
              ) : (
                activeAuditRecords.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-950/40 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getActionBadgeClass(
                            log.action
                          )}`}
                        >
                          {log.action.replace(/_/g, " ")}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {log.notes}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          {log.changedBy}
                        </span>
                        <span className="flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3" />
                          {log.changedAt}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      {log.changes.map((ch, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs py-1 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800"
                        >
                          <span className="font-semibold text-slate-600 dark:text-slate-400">
                            {ch.field}:
                          </span>
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="line-through text-rose-500 bg-rose-50 dark:bg-rose-950/40 px-1.5 py-0.5 rounded">
                              {ch.oldValue}
                            </span>
                            <ArrowRight className="w-3 h-3 text-slate-400" />
                            <span className="font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                              {ch.newValue}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setIsAuditModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              >
                Tutup Riwayat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


import Swal, { type SweetAlertIcon } from "sweetalert2";

const popupColors = () => {
  const isDark = typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  return {
    background: isDark ? "#0f172a" : "#ffffff",
    color: isDark ? "#f1f5f9" : "#0f172a",
  };
};

const inferIcon = (message: string): SweetAlertIcon => {
  if (/(berhasil|sukses|tersimpan)/i.test(message)) return "success";
  if (/(gagal|error|tidak valid)/i.test(message)) return "error";
  if (/(wajib|tidak boleh|harus|perhatian|peringatan|kosong|tidak ada)/i.test(message)) {
    return "warning";
  }
  return "info";
};

export function showAlert(message: string) {
  return Swal.fire({
    ...popupColors(),
    title: "Informasi",
    text: message,
    icon: inferIcon(message),
    confirmButtonText: "Mengerti",
    confirmButtonColor: "#0891b2",
    customClass: {
      popup: "rounded-2xl",
      confirmButton: "rounded-lg px-5 py-2",
    },
  });
}

export async function showConfirm(message: string): Promise<boolean> {
  const result = await Swal.fire({
    ...popupColors(),
    title: "Konfirmasi",
    text: message,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Ya, lanjutkan",
    cancelButtonText: "Batal",
    confirmButtonColor: "#0891b2",
    cancelButtonColor: "#64748b",
    reverseButtons: true,
    focusCancel: true,
    customClass: {
      popup: "rounded-2xl",
      confirmButton: "rounded-lg px-5 py-2",
      cancelButton: "rounded-lg px-5 py-2",
    },
  });

  return result.isConfirmed;
}

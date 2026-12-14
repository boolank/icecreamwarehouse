import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { COMPANY_INFO } from "./company";

let companyLogoDataUrlPromise: Promise<string> | undefined;

function getCompanyLogoDataUrl(): Promise<string> {
  if (!companyLogoDataUrlPromise) {
    companyLogoDataUrlPromise = fetch(COMPANY_INFO.logoPath).then(async (response) => {
      if (!response.ok) {
        throw new Error(`Gagal memuat logo perusahaan (${response.status}).`);
      }

      const blob = await response.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            resolve(reader.result);
          } else {
            reject(new Error("Format logo perusahaan tidak dapat dibaca."));
          }
        };
        reader.onerror = () => reject(new Error("Gagal membaca logo perusahaan."));
        reader.readAsDataURL(blob);
      });
    });
  }

  return companyLogoDataUrlPromise;
}

async function addCompanyLogo(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  height: number
) {
  doc.addImage(await getCompanyLogoDataUrl(), "PNG", x, y, width, height);
}

// Format mata uang Rupiah standar
export function formatRupiahPdf(val: number | string): string {
  const num = Number(val) || 0;
  return "Rp " + num.toLocaleString("id-ID");
}

// Format timestamp yyyyMMddHis
export function formatTimestampYmdHis(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const MM = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const HH = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}${MM}${dd}${HH}${mm}${ss}`;
}

// Bersihkan karakter ilegal untuk nama file
export function cleanFilename(val: string): string {
  if (!val) return "";
  return val.replace(/[\/\\?%*:|"<>]/g, "-").replace(/\s+/g, "_").trim();
}

// Buka dokumen PDF di tab baru atau unduh
export function openOrDownloadPdf(doc: jsPDF, filename: string) {
  try {
    const blobUrl = doc.output("bloburl");
    window.open(blobUrl, "_blank");
  } catch (e) {
    doc.save(filename);
  }
}

// Tambahkan kop surat dan identitas resmi perusahaan.
async function addCompanyHeader(
  doc: jsPDF,
  title: string,
  docNumber: string,
  extraSubTitle?: string
): Promise<void> {
  // Garis Header Perusahaan
  await addCompanyLogo(doc, 14, 12, 22, 12.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(COMPANY_INFO.name, 40, 17);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105); // slate-600
  const addressLines = doc.splitTextToSize(COMPANY_INFO.address, 82);
  doc.text(addressLines, 40, 22);
  const contactY = 22 + addressLines.length * 3.2;
  doc.text(`${COMPANY_INFO.phone} · ${COMPANY_INFO.email}`, 40, contactY);

  // Kotak Judul Dokumen di Kanan
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.rect(pageWidth - 85, 13, 71, 11);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(title, pageWidth - 49.5, 20.5, { align: "center" });

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text(`NO: ${docNumber}`, pageWidth - 14, 30, { align: "right" });

  if (extraSubTitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(extraSubTitle, pageWidth - 14, 34.5, { align: "right" });
  }

  // Garis Pembatas
  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.5);
  doc.line(14, 38, pageWidth - 14, 38);
}

// Tambahkan Nomor Halaman & Footer
function addPageFooters(doc: jsPDF) {
  const pageCount = (doc as any).internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(
      `Dokumen Resmi ${COMPANY_INFO.name}`,
      14,
      pageHeight - 8
    );
    doc.text(`Halaman ${i} dari ${pageCount}`, pageWidth - 14, pageHeight - 8, {
      align: "right",
    });
  }
}

// ============================================================================
// 1. GENERATE FAKTUR PENJUALAN (COMMERCIAL INVOICE) PDF
// ============================================================================
export interface SalesInvoicePdfData {
  soNumber: string;
  invoiceNumber?: string;
  orderDate: string;
  customerName: string;
  category: string;
  paymentType: string;
  status: string;
  dueDateText?: string;
  notes?: string;
  grossAmount: number;
  itemDiscountTotal: number;
  orderDiscountAmount: number;
  totalDiscount: number;
  taxableAmount: number;
  ppnAmount: number;
  includePpn: boolean;
  totalAmount: number;
  items: Array<{
    sku: string;
    name: string;
    uom: string;
    orderedQty: number;
    unitPrice: number;
    discountType?: string;
    discountPerPcs?: number;
    discountPct?: number;
    discountAmount?: number;
    subtotal: number;
  }>;
}

export async function generateSalesInvoicePdf(data: SalesInvoicePdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const invNumber = data.invoiceNumber || `INV/${data.soNumber}`;

  await addCompanyHeader(
    doc,
    "FAKTUR PENJUALAN",
    invNumber,
    `Ref Order: ${data.soNumber}`
  );

  // Informasi Pelanggan & Pembayaran (Box Meta)
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.rect(14, 42, 182, 22, "FD");

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(100, 116, 139);
  doc.text("TAGIHAN KEPADA (PELANGGAN):", 18, 47);
  doc.text("TANGGAL FAKTUR:", 105, 47);
  doc.text("SYARAT PEMBAYARAN:", 145, 47);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(data.customerName, 18, 52);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(`Kategori: ${data.category}`, 18, 56);
  doc.text("Status: Pengusaha Kena Pajak (PKP)", 18, 60);

  doc.setFont("helvetica", "bold");
  doc.text(data.orderDate, 105, 52);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("Jatuh Tempo:", 105, 56);
  doc.text(data.dueDateText || "14 Hari dari Tanggal Faktur", 105, 60);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(2, 132, 199);
  doc.text(data.paymentType === "CREDIT" ? "KREDIT (TOP 14 HARI)" : "TUNAI (COD)", 145, 52);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text(`Status: ${data.status}`, 145, 56);

  // Tabel Rincian Produk Es Krim
  const tableRows = data.items.map((it, idx) => {
    let discText = "-";
    if ((it.discountAmount || 0) > 0) {
      if (it.discountType === "PER_PCS" && (it.discountPerPcs || 0) > 0) {
        discText = `-${formatRupiahPdf(it.discountAmount || 0)}\n(Rp ${it.discountPerPcs}/pcs)`;
      } else {
        discText = `-${formatRupiahPdf(it.discountAmount || 0)}\n(${it.discountPct || 0}%)`;
      }
    }
    return [
      idx + 1,
      `${it.name}\nSKU: ${it.sku}`,
      it.uom,
      it.orderedQty,
      formatRupiahPdf(it.unitPrice),
      discText,
      formatRupiahPdf(it.subtotal),
    ];
  });

  autoTable(doc, {
    startY: 68,
    margin: { left: 14, right: 14 },
    head: [
      [
        "NO",
        "DESKRIPSI PRODUK ES KRIM",
        "SATUAN",
        "KUANTITAS",
        "HARGA SATUAN",
        "DISKON ITEM",
        "JUMLAH NETTO",
      ],
    ],
    body: tableRows,
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 54 },
      2: { cellWidth: 24, halign: "center" },
      3: { cellWidth: 20, halign: "center" },
      4: { cellWidth: 24, halign: "right" },
      5: { cellWidth: 24, halign: "right", textColor: [225, 29, 72] },
      6: { cellWidth: 26, halign: "right", fontStyle: "bold" },
    },
    styles: {
      overflow: "linebreak",
    },
  });

  let currentY = (doc as any).lastAutoTable.finalY + 4;
  const pageHeight = doc.internal.pageSize.getHeight();

  // Jika posisi Y mendekati bawah, buat halaman baru
  if (currentY > pageHeight - 65) {
    doc.addPage();
    currentY = 20;
  }

  // Rekapitulasi Pembayaran (Sebelah Kanan)
  const rightX = 115;
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);

  doc.text("Subtotal Bruto (Katalog):", rightX, currentY);
  doc.text(formatRupiahPdf(data.grossAmount), 196, currentY, { align: "right" });

  currentY += 4.5;
  doc.setTextColor(225, 29, 72);
  doc.text("Total Diskon Promosi (Akun 4111):", rightX, currentY);
  doc.text(`-${formatRupiahPdf(data.totalDiscount)}`, 196, currentY, { align: "right" });

  currentY += 4.5;
  doc.setTextColor(71, 85, 105);
  doc.text("Dasar Pengenaan Pajak (DPP):", rightX, currentY);
  doc.text(formatRupiahPdf(data.taxableAmount), 196, currentY, { align: "right" });

  if (data.includePpn && data.ppnAmount > 0) {
    currentY += 4.5;
    doc.text("PPN 11% (Keluaran):", rightX, currentY);
    doc.text(`+${formatRupiahPdf(data.ppnAmount)}`, 196, currentY, { align: "right" });
  }

  currentY += 3;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(rightX, currentY, 196, currentY);

  currentY += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("TOTAL NETTO TAGIHAN:", rightX, currentY);
  doc.setTextColor(2, 132, 199);
  doc.text(formatRupiahPdf(data.totalAmount), 196, currentY, { align: "right" });

  // Informasi Rekening Pembayaran (Sebelah Kiri)
  const leftBoxY = currentY - 20;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, leftBoxY, 90, 26, "FD");

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text("REKENING RESMI PEMBAYARAN:", 18, leftBoxY + 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(COMPANY_INFO.bankName, 18, leftBoxY + 10);
  doc.text(`No. Rekening : ${COMPANY_INFO.bankAccountNumber}`, 18, leftBoxY + 14.5);
  doc.text(`Atas Nama    : ${COMPANY_INFO.bankAccountHolder}`, 18, leftBoxY + 19);
  doc.text("* Bukti transfer wajib mencantumkan No. Faktur", 18, leftBoxY + 23.5);

  // Lembar Tanda Tangan
  currentY += 12;
  if (currentY > pageHeight - 35) {
    doc.addPage();
    currentY = 20;
  }

  const signWidth = 55;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);

  // Kolom 1
  doc.text("Diterima Oleh (Pelanggan),", 14 + signWidth / 2, currentY, { align: "center" });
  doc.line(18, currentY + 16, 14 + signWidth - 4, currentY + 16);
  doc.text("( Stempel & Tanda Tangan )", 14 + signWidth / 2, currentY + 20, { align: "center" });

  // Kolom 2
  doc.text("Bagian Penjualan & Distribusi,", 14 + signWidth + 10 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth + 14, currentY + 16, 14 + signWidth * 2 + 6, currentY + 16);
  doc.text("Admin Sales", 14 + signWidth + 10 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  // Kolom 3
  doc.text("Disetujui Oleh (Finance),", 14 + signWidth * 2 + 20 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 2 + 24, currentY + 16, 196, currentY + 16);
  doc.text("Manajer Keuangan", 14 + signWidth * 2 + 20 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  addPageFooters(doc);
  const cleanInv = cleanFilename(invNumber);
  const cleanSo = cleanFilename(data.soNumber);
  openOrDownloadPdf(doc, `${cleanInv} - ${cleanSo}.pdf`);
}

// ============================================================================
// 2. GENERATE SURAT PESANAN (PURCHASE ORDER) PDF
// ============================================================================
export interface PoPrintPdfData {
  poNumber: string;
  supplierName: string;
  orderDate: string;
  expectedDate: string;
  status: string;
  notes?: string;
  items: Array<{
    sku: string;
    productName: string;
    uom: string;
    orderedQty: number;
    unitPrice: number;
  }>;
}

export async function generatePurchaseOrderPdf(data: PoPrintPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "SURAT PESANAN (PO)",
    data.poNumber,
    `Tgl Order: ${data.orderDate}`
  );

  // Box Informasi Pemasok & Penerimaan
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(14, 42, 182, 22, "FD");

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(100, 116, 139);
  doc.text("PEMASOK / PABRIKAN:", 18, 47);
  doc.text("GUDANG PENERIMAAN / ALAMAT BONGKAR:", 105, 47);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(data.supplierName, 18, 52);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("Divisi Pengadaan Barang Dagang / Es Krim Korudo", 18, 56);
  doc.text(`Estimasi Kedatangan: ${data.expectedDate}`, 18, 60);

  doc.setFont("helvetica", "bold");
  doc.text(`Gudang Penerimaan ${COMPANY_INFO.name}`, 105, 52);
  doc.setFont("helvetica", "normal");
  doc.text("Zona Loading Dock Reefer (Suhu Standar <= -18°C)", 105, 56);
  doc.text(`Status Dokumen: ${data.status}`, 105, 60);

  let subtotalDpp = 0;
  let totalDus = 0;

  const tableRows = (data.items || []).map((it, idx) => {
    const qty = Number(it.orderedQty) || 0;
    const price = Number(it.unitPrice) || 0;
    const sub = qty * price;
    subtotalDpp += sub;
    totalDus += qty;

    return [
      idx + 1,
      `${it.productName}\nSKU: ${it.sku}`,
      it.uom || "DUS",
      qty,
      formatRupiahPdf(price),
      formatRupiahPdf(sub),
    ];
  });

  const ppn = Math.ceil(subtotalDpp * 0.11);
  const grandTotal = subtotalDpp + ppn;

  autoTable(doc, {
    startY: 68,
    margin: { left: 14, right: 14 },
    head: [
      [
        "NO",
        "KODE SKU & NAMA PRODUK ES KRIM",
        "SATUAN",
        "QTY PESAN",
        "HARGA SATUAN (DPP)",
        "JUMLAH (DPP)",
      ],
    ],
    body: tableRows,
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 70 },
      2: { cellWidth: 20, halign: "center" },
      3: { cellWidth: 22, halign: "center", fontStyle: "bold" },
      4: { cellWidth: 30, halign: "right" },
      5: { cellWidth: 30, halign: "right", fontStyle: "bold" },
    },
  });

  let currentY = (doc as any).lastAutoTable.finalY + 4;
  const pageHeight = doc.internal.pageSize.getHeight();

  if (currentY > pageHeight - 65) {
    doc.addPage();
    currentY = 20;
  }

  // Ringkasan DPP, PPN, Grand Total
  const rightX = 115;
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);

  doc.text(`Total Kuantitas: ${totalDus} Dus`, 18, currentY);
  doc.text("Jumlah Dasar Pengenaan Pajak (DPP):", rightX, currentY);
  doc.text(formatRupiahPdf(subtotalDpp), 196, currentY, { align: "right" });

  currentY += 4.5;
  doc.text("P.P.N. (11% Dibulatkan):", rightX, currentY);
  doc.text(formatRupiahPdf(ppn), 196, currentY, { align: "right" });

  currentY += 3;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(rightX, currentY, 196, currentY);

  currentY += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("TOTAL NILAI PO:", rightX, currentY);
  doc.setTextColor(2, 132, 199);
  doc.text(formatRupiahPdf(grandTotal), 196, currentY, { align: "right" });

  if (data.notes) {
    currentY += 8;
    doc.setFontSize(5.5);
    doc.setFont("helvetica", "bold");
    const noteLines = doc.splitTextToSize(
      `Instruksi Pengiriman Rantai Dingin: ${data.notes}`,
      174
    );
    const notesBoxHeight = Math.max(9, noteLines.length * 3.5 + 4);

    doc.setFillColor(236, 254, 255); // cyan-50
    doc.setDrawColor(165, 243, 252);
    doc.rect(14, currentY, 182, notesBoxHeight, "FD");
    doc.setTextColor(14, 116, 144);
    doc.text(noteLines, 18, currentY + 5.5);
    currentY += notesBoxHeight;
  }

  // Tanda Tangan
  currentY += 10;
  if (currentY > pageHeight - 35) {
    doc.addPage();
    currentY = 20;
  }

  const signWidth = 55;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);

  doc.text("Dibuat Oleh (Pengadaan),", 14 + signWidth / 2, currentY, { align: "center" });
  doc.line(18, currentY + 16, 14 + signWidth - 4, currentY + 16);
  doc.text("Staf Purchasing", 14 + signWidth / 2, currentY + 20, { align: "center" });

  doc.text("Disetujui Oleh (Finance),", 14 + signWidth + 10 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth + 14, currentY + 16, 14 + signWidth * 2 + 6, currentY + 16);
  doc.text("Manajer Keuangan", 14 + signWidth + 10 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  doc.text("Konfirmasi Pemasok Pabrikan,", 14 + signWidth * 2 + 20 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 2 + 24, currentY + 16, 196, currentY + 16);
  doc.text(data.supplierName.slice(0, 24), 14 + signWidth * 2 + 20 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  addPageFooters(doc);
  const cleanPo = cleanFilename(data.poNumber || "PO");
  openOrDownloadPdf(doc, `${cleanPo}.pdf`);
}

// ============================================================================
// 3. GENERATE REKAPITULASI PURCHASE ORDER PDF
// ============================================================================
export interface PoListPdfRow {
  poNumber: string;
  supplierName: string;
  orderDate: string;
  expectedDate: string;
  status: string;
  totalAmount: number;
}

export async function generatePoListPdf(
  rows: PoListPdfRow[],
  filterStatus = "Semua"
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const todayStr = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  await addCompanyHeader(
    doc,
    "REKAPITULASI PO",
    "REKAP-PO",
    `Tgl Cetak: ${todayStr} • Status: ${filterStatus}`
  );

  let totalDpp = 0;
  const tableRows = rows.map((r, idx) => {
    totalDpp += r.totalAmount || 0;
    return [
      idx + 1,
      r.poNumber,
      r.supplierName,
      r.orderDate,
      r.expectedDate,
      r.status,
      formatRupiahPdf(r.totalAmount),
    ];
  });

  autoTable(doc, {
    startY: 42,
    margin: { left: 14, right: 14 },
    head: [
      [
        "NO",
        "NO. PO",
        "PEMASOK PABRIKAN",
        "TGL ORDER",
        "ESTIMASI TIBA",
        "STATUS",
        "TOTAL NILAI DPP",
      ],
    ],
    body: tableRows,
    foot: [
      [
        "",
        "TOTAL KESELURUHAN (DPP):",
        "",
        "",
        "",
        `${rows.length} Dokumen`,
        formatRupiahPdf(totalDpp),
      ],
    ],
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: "bold",
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 2,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 32, fontStyle: "bold" },
      2: { cellWidth: 54 },
      3: { cellWidth: 20, halign: "center" },
      4: { cellWidth: 20, halign: "center" },
      5: { cellWidth: 20, halign: "center" },
      6: { cellWidth: 26, halign: "right", fontStyle: "bold" },
    },
  });

  let currentY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY > pageHeight - 35) {
    doc.addPage();
    currentY = 20;
  }

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);

  doc.text("Dibuat & Direkap Oleh,", 50, currentY, { align: "center" });
  doc.line(25, currentY + 16, 75, currentY + 16);
  doc.text("Staf Pengadaan / Inbound", 50, currentY + 20, { align: "center" });

  doc.text("Mengetahui & Menyetujui,", 155, currentY, { align: "center" });
  doc.line(130, currentY + 16, 180, currentY + 16);
  doc.text("Manajer Keuangan & Rantai Pasok", 155, currentY + 20, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_PO_List_${formatTimestampYmdHis()}.pdf`);
}

export interface InboundPoItemReportPdfData {
  rows: {
    orderDate: string;
    supplierName: string;
    sku: string;
    productName: string;
    uom: string;
    orderedQty: number;
    receivedQty: number;
    outstandingQty: number;
  }[];
  startDate?: string;
  endDate?: string;
  supplierName: string;
  itemSearch?: string;
}

export async function generateInboundPoItemReportPdf(
  data: InboundPoItemReportPdfData
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const dateRange = data.startDate || data.endDate
    ? `${data.startDate || "Awal"} s.d. ${data.endDate || "Sekarang"}`
    : "Semua tanggal";
  const truncateLabel = (value: string, maxLength: number) =>
    value.length > maxLength ? `${value.slice(0, maxLength - 3)}...` : value;

  await addCompanyHeader(
    doc,
    "LAPORAN PO & PENERIMAAN",
    `INBOUND-${formatTimestampYmdHis()}`,
    `Periode Tanggal PO: ${dateRange} • Supplier: ${truncateLabel(data.supplierName, 36)} • Item/SKU: ${truncateLabel(data.itemSearch?.trim() || "Semua", 28)}`
  );

  const formatQuantity = (value: number) =>
    value.toLocaleString("id-ID", { maximumFractionDigits: 2 });
  const totalOrdered = data.rows.reduce((sum, row) => sum + row.orderedQty, 0);
  const totalReceived = data.rows.reduce((sum, row) => sum + row.receivedQty, 0);
  const totalOutstanding = data.rows.reduce(
    (sum, row) => sum + row.outstandingQty,
    0
  );

  autoTable(doc, {
    startY: 42,
    margin: { left: 14, right: 14 },
    head: [[
      "NO",
      "TGL. PO",
      "SUPPLIER",
      "SKU",
      "NAMA PRODUK",
      "UOM",
      "QTY DI PO",
      "QTY DITERIMA",
      "BELUM DITERIMA",
    ]],
    body: data.rows.map((row, index) => [
      index + 1,
      row.orderDate,
      row.supplierName,
      row.sku,
      row.productName,
      row.uom,
      formatQuantity(row.orderedQty),
      formatQuantity(row.receivedQty),
      formatQuantity(row.outstandingQty),
    ]),
    foot: [[
      "",
      "",
      "TOTAL",
      "",
      "",
      "",
      formatQuantity(totalOrdered),
      formatQuantity(totalReceived),
      formatQuantity(totalOutstanding),
    ]],
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7,
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 7, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 22, halign: "center" },
      2: { cellWidth: 40 },
      3: { cellWidth: 24 },
      4: { cellWidth: 58 },
      5: { cellWidth: 16, halign: "center" },
      6: { cellWidth: 28, halign: "right" },
      7: { cellWidth: 30, halign: "right" },
      8: { cellWidth: 31, halign: "right" },
    },
  });

  addPageFooters(doc);
  openOrDownloadPdf(
    doc,
    `Laporan_PO_Penerimaan_${formatTimestampYmdHis()}.pdf`
  );
}

export interface InventoryStockReportPdfData {
  rows: {
    sku: string;
    name: string;
    category: string;
    batchNumber: string;
    locationCode: string;
    zone: string;
    temperature: string;
    expiryDate: string;
    daysToExpiry: number;
    quantity: string;
    unitCostPcs: number;
    valuation: number;
  }[];
  quantityLabel: string;
  search: string;
  zone: string;
  startDate: string;
  endDate: string;
  totalPcs: number;
  totalValuation: number;
}

export async function generateInventoryStocksPdf(
  data: InventoryStockReportPdfData
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const dateRange = data.startDate || data.endDate
    ? `${data.startDate || "Awal"} s.d. ${data.endDate || "Sekarang"}`
    : "Semua tanggal";
  const zoneLabel = data.zone === "ALL" ? "Semua Zona" : data.zone;
  const filters = `Zona: ${zoneLabel} • Kedaluwarsa: ${dateRange} • Cari: ${data.search || "Semua"} • Tampilan: ${data.quantityLabel}`;
  const subtitle =
    filters.length > 130 ? `${filters.slice(0, 127)}...` : filters;

  await addCompanyHeader(
    doc,
    "LAPORAN STOK REAL-TIME",
    `STOK-${formatTimestampYmdHis()}`,
    subtitle
  );

  autoTable(doc, {
    startY: 42,
    margin: { left: 14, right: 14 },
    head: [[
      "NO",
      "SKU",
      "NAMA PRODUK",
      "BATCH",
      "LOKASI",
      "ZONA",
      "SUHU",
      "KEDALUWARSA",
      "SISA HARI",
      `KUANTITAS\n${data.quantityLabel.toUpperCase()}`,
      "MODAL / PCS",
      "TOTAL VALUASI",
    ]],
    body: data.rows.map((row, index) => [
      index + 1,
      row.sku,
      row.name,
      row.batchNumber,
      row.locationCode,
      row.zone,
      row.temperature,
      row.expiryDate,
      row.daysToExpiry,
      row.quantity,
      formatRupiahPdf(row.unitCostPcs),
      formatRupiahPdf(row.valuation),
    ]),
    foot: [[
      "",
      "",
      "TOTAL",
      "",
      "",
      "",
      "",
      "",
      "BASE",
      `${data.totalPcs.toLocaleString("id-ID")} PCS`,
      "",
      formatRupiahPdf(data.totalValuation),
    ]],
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 6,
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 7,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 6, cellPadding: 1.5 },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 20 },
      2: { cellWidth: 37 },
      3: { cellWidth: 23 },
      4: { cellWidth: 35 },
      5: { cellWidth: 22 },
      6: { cellWidth: 14, halign: "center" },
      7: { cellWidth: 19, halign: "center" },
      8: { cellWidth: 12, halign: "right" },
      9: { cellWidth: 28, halign: "right" },
      10: { cellWidth: 23, halign: "right" },
      11: { cellWidth: 27, halign: "right" },
    },
  });

  addPageFooters(doc);
  openOrDownloadPdf(
    doc,
    `Laporan_Stok_Real_Time_${formatTimestampYmdHis()}.pdf`
  );
}

// ============================================================================
// 4. GENERATE BUKTI KAS KELUAR (BKK) VOUCHER PDF
// ============================================================================
export interface BkkVoucherPdfData {
  expenseNumber: string;
  expenseDate: string;
  categoryName: string;
  accountCode: string;
  accountName?: string;
  payee: string;
  paymentMethod: string;
  amount: number;
  vehicleNumber?: string | null;
  referenceNo?: string | null;
  notes?: string | null;
}

export async function generateBkkVoucherPdf(data: BkkVoucherPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "BUKTI KAS KELUAR",
    data.expenseNumber,
    `Tgl: ${data.expenseDate}`
  );

  let currentY = 44;

  const rowsData = [
    ["Dibayarkan Kepada:", data.payee],
    ["Pos Pengeluaran:", `${data.categoryName} (${data.accountCode} - ${data.accountName || "Beban"})`],
    [
      "Metode / Sumber Dana:",
      data.paymentMethod === "BANK"
        ? "Transfer Bank BCA (1-10200)"
        : "Kas Operasional Gudang (1-10100)",
    ],
  ];

  if (data.vehicleNumber) {
    rowsData.push(["Kendaraan / Armada:", data.vehicleNumber]);
  }
  if (data.referenceNo) {
    rowsData.push(["No. Ref / Struk:", data.referenceNo]);
  }
  rowsData.push(["Untuk Keperluan:", data.notes || data.categoryName]);

  autoTable(doc, {
    startY: currentY,
    margin: { left: 14, right: 14 },
    body: rowsData,
    theme: "plain",
    bodyStyles: {
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 50, fontStyle: "bold", textColor: [100, 116, 139] },
      1: { cellWidth: 132, fontStyle: "bold" },
    },
  });

  currentY = (doc as any).lastAutoTable.finalY + 4;

  // Kotak Jumlah Uang
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, currentY, 182, 16, "FD");

  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(100, 116, 139);
  doc.text("JUMLAH UANG:", 20, currentY + 6);

  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`${formatRupiahPdf(data.amount)},-`, 20, currentY + 12);

  doc.setFillColor(220, 252, 231); // emerald-100
  doc.setDrawColor(134, 239, 172);
  doc.rect(130, currentY + 4, 60, 8, "FD");
  doc.setFontSize(7.5);
  doc.setTextColor(22, 101, 52);
  doc.text("STATUS: LUNAS & DIBUKUKAN", 160, currentY + 9.5, { align: "center" });

  // Tanda Tangan 3 Kolom
  currentY += 24;
  const signWidth = 55;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);

  doc.text("Diserahkan Oleh (Kasir),", 14 + signWidth / 2, currentY, { align: "center" });
  doc.line(18, currentY + 16, 14 + signWidth - 4, currentY + 16);
  doc.text("Staf Keuangan", 14 + signWidth / 2, currentY + 20, { align: "center" });

  doc.text("Diterima Oleh,", 14 + signWidth + 10 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth + 14, currentY + 16, 14 + signWidth * 2 + 6, currentY + 16);
  doc.text(`( ${data.payee.slice(0, 24)} )`, 14 + signWidth + 10 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  doc.text("Disetujui Oleh,", 14 + signWidth * 2 + 20 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 2 + 24, currentY + 16, 196, currentY + 16);
  doc.text("Manajer Keuangan", 14 + signWidth * 2 + 20 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  addPageFooters(doc);
  const cleanBkk = cleanFilename(data.expenseNumber || "BKK");
  openOrDownloadPdf(doc, `${cleanBkk}.pdf`);
}

// ============================================================================
// 5. GENERATE REKAPITULASI PENGELUARAN KAS PDF
// ============================================================================
export interface ExpenseListPdfRow {
  expenseNumber: string;
  expenseDate: string;
  categoryName: string;
  accountCode: string;
  accountName?: string;
  payee: string;
  paymentMethod: string;
  amount: number;
  notes?: string | null;
}

export async function generateExpenseListPdf(
  rows: ExpenseListPdfRow[],
  periodText = "Awal s/d Sekarang"
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const todayStr = new Date().toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  await addCompanyHeader(
    doc,
    "REKAPITULASI BKK",
    "REKAP-BKK",
    `Tgl Cetak: ${todayStr} • Periode: ${periodText}`
  );

  let totalExpense = 0;
  const tableRows = rows.map((r, idx) => {
    totalExpense += Number(r.amount) || 0;
    return [
      idx + 1,
      r.expenseNumber,
      r.expenseDate,
      `${r.categoryName}\n${r.accountCode}`,
      r.payee,
      r.paymentMethod === "BANK" ? "Bank" : "Kas",
      r.notes || "-",
      formatRupiahPdf(r.amount),
    ];
  });

  autoTable(doc, {
    startY: 42,
    margin: { left: 14, right: 14 },
    head: [
      [
        "NO",
        "NO. VOUCHER BKK",
        "TANGGAL",
        "POS BIAYA & AKUN",
        "DIBAYARKAN",
        "METODE",
        "CATATAN / REF",
        "JUMLAH (RP)",
      ],
    ],
    body: tableRows,
    foot: [
      [
        "",
        "TOTAL PENGELUARAN KAS:",
        "",
        "",
        "",
        "",
        `${rows.length} Transaksi`,
        formatRupiahPdf(totalExpense),
      ],
    ],
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: "bold",
    },
    bodyStyles: {
      fontSize: 7,
      cellPadding: 2,
    },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 28, fontStyle: "bold" },
      2: { cellWidth: 20, halign: "center" },
      3: { cellWidth: 38 },
      4: { cellWidth: 26 },
      5: { cellWidth: 14, halign: "center" },
      6: { cellWidth: 24 },
      7: { cellWidth: 24, halign: "right", fontStyle: "bold" },
    },
  });

  let currentY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY > pageHeight - 35) {
    doc.addPage();
    currentY = 20;
  }

  const signWidth = 55;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);

  doc.text("Dibuat Oleh (Kasir),", 14 + signWidth / 2, currentY, { align: "center" });
  doc.line(18, currentY + 16, 14 + signWidth - 4, currentY + 16);
  doc.text("Staf Keuangan / Kasir", 14 + signWidth / 2, currentY + 20, { align: "center" });

  doc.text("Diperiksa Oleh,", 14 + signWidth + 10 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth + 14, currentY + 16, 14 + signWidth * 2 + 6, currentY + 16);
  doc.text("Supervisor Akuntansi", 14 + signWidth + 10 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  doc.text("Disetujui Oleh,", 14 + signWidth * 2 + 20 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 2 + 24, currentY + 16, 196, currentY + 16);
  doc.text("Manajer Keuangan / Direktur", 14 + signWidth * 2 + 20 + signWidth / 2, currentY + 20, {
    align: "center",
  });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Expenese_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 6. GENERATE SURAT JALAN / DELIVERY ORDER (COLD CHAIN) PDF
// ============================================================================
export interface DeliveryOrderPdfData {
  deliveryNumber: string;
  soNumber: string;
  customerName: string;
  destination: string;
  driverName: string;
  vehiclePlate: string;
  dispatchTime: string;
  truckTemp: number;
  totalBoxes: number;
  items?: Array<{
    productName?: string;
    sku?: string;
    batchNumber?: string;
    expiryDate?: string;
    qtyBoxes?: number;
    uomName?: string;
    qtyPcs?: number;
  }>;
}

export async function generateDeliveryOrderPdf(data: DeliveryOrderPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "SURAT JALAN (DO)",
    data.deliveryNumber,
    `Ref SO: ${data.soNumber}`
  );

  // Informasi Pengiriman & Suhu
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(14, 42, 182, 22, "FD");

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(100, 116, 139);
  doc.text("TUJUAN PENGIRIMAN (OUTLET):", 18, 47);
  doc.text("TANGGAL & WAKTU:", 105, 47);
  doc.text("KENDALI RANTAI DINGIN:", 145, 47);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(data.customerName, 18, 52);

  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  doc.text(data.destination.slice(0, 48), 18, 56);
  doc.text(`Armada: ${data.vehiclePlate} • Sopir: ${data.driverName}`, 18, 60);

  doc.setFont("helvetica", "bold");
  doc.text(data.dispatchTime, 105, 52);
  doc.setFont("helvetica", "normal");
  doc.text(`Total Muatan: ${data.totalBoxes} Dus`, 105, 56);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(16, 185, 129); // emerald-500
  doc.text(`SUHU: ${data.truckTemp.toFixed(1)}°C (VALID <= -18°C)`, 145, 52);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text("Pre-cooling Verified", 145, 56);

  const tableRows = (data.items && data.items.length > 0 ? data.items : []).map(
    (it, idx) => [
      idx + 1,
      `${it.productName || "Es Krim Korudo"}\nSKU: ${it.sku || "-"}`,
      it.batchNumber || "B-KRD-1126",
      it.expiryDate || "2027-10-15",
      `${it.qtyBoxes || 10} ${it.uomName || "Dus"}`,
      `${(it.qtyPcs || (it.qtyBoxes || 10) * 60)} Pcs`,
    ]
  );

  autoTable(doc, {
    startY: 68,
    margin: { left: 14, right: 14 },
    head: [
      [
        "NO",
        "KODE & NAMA PRODUK ES KRIM",
        "NO. BATCH",
        "KEDALUWARSA (FEFO)",
        "QTY KEMASAN",
        "TOTAL SATUAN DASAR",
      ],
    ],
    body: tableRows,
    foot: [
      [
        "",
        "TOTAL VOLUME ANGKUT:",
        "",
        "",
        `${data.totalBoxes} Dus`,
        `${data.totalBoxes * 60} Pcs`,
      ],
    ],
    theme: "grid",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: 255,
      fontSize: 7.5,
      fontStyle: "bold",
      halign: "center",
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 8,
      fontStyle: "bold",
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 2,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: 64 },
      2: { cellWidth: 28, halign: "center" },
      3: { cellWidth: 28, halign: "center" },
      4: { cellWidth: 26, halign: "center", fontStyle: "bold" },
      5: { cellWidth: 26, halign: "center", fontStyle: "bold" },
    },
  });

  let currentY = (doc as any).lastAutoTable.finalY + 4;
  const pageHeight = doc.internal.pageSize.getHeight();

  if (currentY > pageHeight - 55) {
    doc.addPage();
    currentY = 20;
  }

  // Klausul Rantai Dingin
  doc.setFillColor(254, 243, 199); // amber-100
  doc.setDrawColor(251, 191, 36);
  doc.rect(14, currentY, 182, 11, "FD");

  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(146, 64, 14);
  doc.text("PERHATIAN RANTAI DINGIN (COLD CHAIN INTEGRITY):", 18, currentY + 4);
  doc.setFont("helvetica", "normal");
  doc.text(
    "1. Es krim wajib segera dipindahkan ke freezer toko bersuhu <= -18°C selambat-lambatnya 15 menit setelah serah terima.",
    18,
    currentY + 7.5
  );
  doc.text(
    "2. Barang yang telah diterima dan ditandatangani dalam keadaan beku sempurna tidak dapat diretur akibat kelalaian pemadaman listrik toko.",
    18,
    currentY + 10
  );

  currentY += 16;
  const signWidth = 42;
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);

  // 4 Kolom Tanda Tangan
  doc.text("Gudang Pengirim,", 14 + signWidth / 2, currentY, { align: "center" });
  doc.line(16, currentY + 14, 14 + signWidth - 2, currentY + 14);
  doc.text("Staf Logistik", 14 + signWidth / 2, currentY + 18, { align: "center" });

  doc.text("QC Suhu Cold Chain,", 14 + signWidth + 4 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth + 6, currentY + 14, 14 + signWidth * 2 + 2, currentY + 14);
  doc.text("LULUS <= -18°C", 14 + signWidth + 4 + signWidth / 2, currentY + 18, {
    align: "center",
  });

  doc.text("Pengemudi Truk,", 14 + signWidth * 2 + 8 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 2 + 10, currentY + 14, 14 + signWidth * 3 + 6, currentY + 14);
  doc.text(data.driverName.slice(0, 18), 14 + signWidth * 2 + 8 + signWidth / 2, currentY + 18, {
    align: "center",
  });

  doc.text("Toko / Penerima,", 14 + signWidth * 3 + 12 + signWidth / 2, currentY, {
    align: "center",
  });
  doc.line(14 + signWidth * 3 + 14, currentY + 14, 196, currentY + 14);
  doc.text("( Cap & Tanda Tangan )", 14 + signWidth * 3 + 12 + signWidth / 2, currentY + 18, {
    align: "center",
  });

  addPageFooters(doc);
  const cleanDelivery = cleanFilename(data.deliveryNumber || "SJ");
  openOrDownloadPdf(doc, `SuratJalan_${cleanDelivery}.pdf`);
}

// ============================================================================
// 7. GENERATE LAPORAN PENJUALAN (SALES REPORT) PDF
// ============================================================================
export interface SalesReportPdfData {
  periodLabel: string;
  kpi: {
    totalOmzet: number;
    totalDus: number;
    totalPcs: number;
    totalTransaksi: number;
  };
  items: Array<{
    orderDate: string;
    soNumber: string;
    customerName: string;
    productName: string;
    sku: string;
    orderedQty: number;
    uom: string;
    unitPrice: number;
    discountAmount: number;
    subtotal: number;
  }>;
}

export async function generateSalesReportPdf(data: SalesReportPdfData) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Kop Header Perusahaan Landscape
  await addCompanyLogo(doc, 14, 11, 22, 12.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(COMPANY_INFO.name, 40, 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(COMPANY_INFO.address, 40, 21);
  doc.text(`${COMPANY_INFO.phone} · ${COMPANY_INFO.email}`, 40, 25);
  doc.text(`Laporan penjualan · Periode ${data.periodLabel}`, 40, 29);

  // Judul Dokumen Kanan
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.rect(pageWidth - 95, 11, 81, 10);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("LAPORAN PENJUALAN RESMI", pageWidth - 54.5, 17.5, { align: "center" });

  // Garis Pembatas
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(14, 30, pageWidth - 14, 30);

  // KPI Summary Bar
  doc.setFillColor(248, 250, 252);
  doc.rect(14, 33, pageWidth - 28, 14, "F");
  doc.setDrawColor(226, 232, 240);
  doc.rect(14, 33, pageWidth - 28, 14, "S");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Total Omzet Penjualan:", 20, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(13, 148, 136); // teal-600
  doc.text(formatRupiahPdf(data.kpi.totalOmzet), 20, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Volume Terjual (Dus):", 95, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`${data.kpi.totalDus.toLocaleString("id-ID")} Dus`, 95, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Volume Fisik (Pcs):", 160, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`${data.kpi.totalPcs.toLocaleString("id-ID")} Pcs`, 160, 44);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Total Pesanan (SO):", 225, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(79, 70, 229); // indigo-600
  doc.text(`${data.kpi.totalTransaksi} Pesanan`, 225, 44);

  // Tabel Item Penjualan
  const tableRows = data.items.map((it, idx) => [
    idx + 1,
    it.orderDate,
    it.soNumber,
    it.customerName.length > 25 ? it.customerName.slice(0, 24) + "…" : it.customerName,
    it.productName,
    it.sku,
    `${it.orderedQty} ${it.uom}`,
    formatRupiahPdf(it.unitPrice),
    it.discountAmount > 0 ? `-${formatRupiahPdf(it.discountAmount)}` : "-",
    formatRupiahPdf(it.subtotal),
  ]);

  autoTable(doc, {
    startY: 51,
    head: [
      [
        "No",
        "Tanggal",
        "No. SO",
        "Nama Pelanggan / Mitra",
        "Varian Produk Es Krim",
        "SKU",
        "Qty",
        "Harga Satuan",
        "Diskon",
        "Subtotal Netto",
      ],
    ],
    body: tableRows,
    theme: "striped",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
      halign: "center",
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { halign: "center", cellWidth: 20 },
      2: { halign: "center", cellWidth: 28 },
      3: { halign: "left", cellWidth: 42 },
      4: { halign: "left" },
      5: { halign: "center", cellWidth: 22 },
      6: { halign: "center", cellWidth: 18 },
      7: { halign: "right", cellWidth: 26 },
      8: { halign: "right", cellWidth: 24, textColor: [225, 29, 72] },
      9: { halign: "right", cellWidth: 28, fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 10;
  const pageHeight = doc.internal.pageSize.getHeight();
  const currentY = finalY > pageHeight - 35 ? pageHeight - 35 : finalY;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  doc.text("Disiapkan Oleh,", 40, currentY, { align: "center" });
  doc.line(18, currentY + 14, 62, currentY + 14);
  doc.text("Staf Administrasi Penjualan", 40, currentY + 18, { align: "center" });

  doc.text("Diperiksa Oleh,", 148, currentY, { align: "center" });
  doc.line(126, currentY + 14, 170, currentY + 14);
  doc.text("Supervisor Akuntansi & Finance", 148, currentY + 18, { align: "center" });

  doc.text("Disetujui Oleh,", 255, currentY, { align: "center" });
  doc.line(233, currentY + 14, 277, currentY + 14);
  doc.text("Head of Commercial / Direktur", 255, currentY + 18, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Report_sales_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 8. GENERATE LAPORAN NERACA (BALANCE SHEET) PDF
// ============================================================================
export interface BalanceSheetPdfData {
  asOfDate: string;
  assets: Array<{ code: string; name: string; balance: number }>;
  liabilities: Array<{ code: string; name: string; balance: number }>;
  equity: Array<{ code: string; name: string; balance: number }>;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  isBalanced: boolean;
}

export async function generateBalanceSheetPdf(data: BalanceSheetPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "LAPORAN NERACA",
    `PER-${new Date().toISOString().slice(0, 10)}`,
    `Per Tanggal: ${data.asOfDate}`
  );

  const assetRows = data.assets.map((a) => [
    a.code,
    a.name,
    formatRupiahPdf(a.balance),
  ]);
  assetRows.push(["", "TOTAL ASET", formatRupiahPdf(data.totalAssets)]);

  const liabEquityRows: Array<[string, string, string]> = [];
  liabEquityRows.push(["", "KEWAJIBAN / LIABILITAS", ""]);
  data.liabilities.forEach((l) => {
    liabEquityRows.push([l.code, `  ${l.name}`, formatRupiahPdf(l.balance)]);
  });
  liabEquityRows.push(["", "Total Liabilitas", formatRupiahPdf(data.totalLiabilities)]);
  liabEquityRows.push(["", "EKUITAS / MODAL", ""]);
  data.equity.forEach((e) => {
    liabEquityRows.push([e.code, `  ${e.name}`, formatRupiahPdf(e.balance)]);
  });
  liabEquityRows.push(["", "Total Ekuitas", formatRupiahPdf(data.totalEquity)]);
  liabEquityRows.push([
    "",
    "TOTAL LIABILITAS & EKUITAS",
    formatRupiahPdf(data.totalLiabilitiesAndEquity),
  ]);

  autoTable(doc, {
    startY: 42,
    head: [["Kode", "Komponen Aset (Aktiva)", "Saldo (Rp)"]],
    body: assetRows,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 25, halign: "center" },
      1: { halign: "left" },
      2: { cellWidth: 45, halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const nextY = (doc as any).lastAutoTable.finalY + 6;

  autoTable(doc, {
    startY: nextY,
    head: [["Kode", "Komponen Kewajiban & Ekuitas (Pasiva)", "Saldo (Rp)"]],
    body: liabEquityRows,
    theme: "striped",
    headStyles: { fillColor: [79, 70, 229], fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 25, halign: "center" },
      1: { halign: "left" },
      2: { cellWidth: 45, halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const currentY = finalY > pageHeight - 35 ? pageHeight - 35 : finalY;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text("Disusun Oleh,", 45, currentY, { align: "center" });
  doc.line(20, currentY + 14, 70, currentY + 14);
  doc.text("Staf Akuntansi", 45, currentY + 18, { align: "center" });

  doc.text("Disetujui Oleh,", 165, currentY, { align: "center" });
  doc.line(140, currentY + 14, 190, currentY + 14);
  doc.text("Manajer Keuangan", 165, currentY + 18, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Neraca_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 9. GENERATE LAPORAN LABA RUGI (INCOME STATEMENT) PDF
// ============================================================================
export interface IncomeStatementPdfData {
  periodLabel: string;
  revenues: Array<{ code: string; name: string; balance: number }>;
  cogs: Array<{ code: string; name: string; balance: number }>;
  expenses: Array<{ code: string; name: string; balance: number }>;
  totalRevenue: number;
  totalCogs: number;
  grossProfit: number;
  totalExpenses: number;
  netIncome: number;
}

export async function generateIncomeStatementPdf(data: IncomeStatementPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "LABA RUGI RESMI",
    `LR-${new Date().toISOString().slice(0, 10)}`,
    `Periode: ${data.periodLabel}`
  );

  const rows: Array<[string, string, string]> = [];
  rows.push(["", "PENDAPATAN USAHA (REVENUE)", ""]);
  data.revenues.forEach((r) => {
    rows.push([r.code, `  ${r.name}`, formatRupiahPdf(r.balance)]);
  });
  rows.push(["", "Total Pendapatan Usaha", formatRupiahPdf(data.totalRevenue)]);

  rows.push(["", "HARGA POKOK PENJUALAN (HPP)", ""]);
  data.cogs.forEach((c) => {
    rows.push([c.code, `  ${c.name}`, formatRupiahPdf(c.balance)]);
  });
  rows.push(["", "Total Beban Pokok Penjualan", formatRupiahPdf(data.totalCogs)]);
  rows.push(["", "LABA KOTOR (GROSS PROFIT)", formatRupiahPdf(data.grossProfit)]);

  rows.push(["", "BEBAN OPERASIONAL (EXPENSES)", ""]);
  data.expenses.forEach((e) => {
    rows.push([e.code, `  ${e.name}`, formatRupiahPdf(e.balance)]);
  });
  rows.push(["", "Total Beban Operasional", formatRupiahPdf(data.totalExpenses)]);
  rows.push(["", "LABA BERSIH TAHUN BERJALAN (NET INCOME)", formatRupiahPdf(data.netIncome)]);

  autoTable(doc, {
    startY: 42,
    head: [["Kode", "Akun & Uraian Laba Rugi", "Jumlah (Rp)"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 25, halign: "center" },
      1: { halign: "left" },
      2: { cellWidth: 45, halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const currentY = finalY > pageHeight - 35 ? pageHeight - 35 : finalY;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text("Disusun Oleh,", 45, currentY, { align: "center" });
  doc.line(20, currentY + 14, 70, currentY + 14);
  doc.text("Staf Akuntansi", 45, currentY + 18, { align: "center" });

  doc.text("Disetujui Oleh,", 165, currentY, { align: "center" });
  doc.line(140, currentY + 14, 190, currentY + 14);
  doc.text("Direktur Keuangan", 165, currentY + 18, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Laba_Rugi_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 10. GENERATE NERACA SALDO (TRIAL BALANCE) PDF
// ============================================================================
export interface TrialBalancePdfData {
  asOfDate: string;
  accounts: Array<{
    code: string;
    name: string;
    debit: number;
    credit: number;
  }>;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

export async function generateTrialBalancePdf(data: TrialBalancePdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "NERACA SALDO",
    `TB-${new Date().toISOString().slice(0, 10)}`,
    `Per Tanggal: ${data.asOfDate}`
  );

  const rows = data.accounts.map((a) => [
    a.code,
    a.name,
    a.debit > 0 ? formatRupiahPdf(a.debit) : "-",
    a.credit > 0 ? formatRupiahPdf(a.credit) : "-",
  ]);

  rows.push([
    "",
    "TOTAL",
    formatRupiahPdf(data.totalDebit),
    formatRupiahPdf(data.totalCredit),
  ]);

  autoTable(doc, {
    startY: 42,
    head: [["Kode", "Nama Rekening / Akun", "Debit (Rp)", "Kredit (Rp)"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 25, halign: "center" },
      1: { halign: "left" },
      2: { cellWidth: 40, halign: "right" },
      3: { cellWidth: 40, halign: "right" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const currentY = finalY > pageHeight - 35 ? pageHeight - 35 : finalY;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text("Disusun Oleh,", 45, currentY, { align: "center" });
  doc.line(20, currentY + 14, 70, currentY + 14);
  doc.text("Staf Akuntansi", 45, currentY + 18, { align: "center" });

  doc.text("Disetujui Oleh,", 165, currentY, { align: "center" });
  doc.line(140, currentY + 14, 190, currentY + 14);
  doc.text("Manajer Keuangan", 165, currentY + 18, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Neraca_Saldo_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 11. GENERATE BUKU BESAR (GENERAL LEDGER) PDF
// ============================================================================
export interface GeneralLedgerPdfData {
  accountCode: string;
  accountName: string;
  periodLabel: string;
  startingBalance: number;
  endingBalance: number;
  transactions: Array<{
    date: string;
    ref: string;
    description: string;
    debit: number;
    credit: number;
    balance: number;
  }>;
}

export async function generateGeneralLedgerPdf(data: GeneralLedgerPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "BUKU BESAR (GL)",
    `GL-${data.accountCode}`,
    `Akun: ${data.accountCode} - ${data.accountName}`
  );

  const rows = data.transactions.map((t) => [
    t.date,
    t.ref,
    t.description,
    t.debit > 0 ? formatRupiahPdf(t.debit) : "-",
    t.credit > 0 ? formatRupiahPdf(t.credit) : "-",
    formatRupiahPdf(t.balance),
  ]);

  autoTable(doc, {
    startY: 42,
    head: [["Tanggal", "No. Ref", "Keterangan Transaksi", "Debit", "Kredit", "Saldo Akhir"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 20, halign: "center" },
      1: { cellWidth: 24, halign: "center" },
      2: { halign: "left" },
      3: { cellWidth: 28, halign: "right" },
      4: { cellWidth: 28, halign: "right" },
      5: { cellWidth: 32, halign: "right", fontStyle: "bold" },
    },
    margin: { left: 14, right: 14 },
  });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Buku_Besar_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 12. GENERATE JURNAL UMUM (GENERAL JOURNAL) PDF
// ============================================================================
export interface GeneralJournalPdfData {
  periodLabel: string;
  entries: Array<{
    date: string;
    refNumber: string;
    description: string;
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
  }>;
}

export async function generateGeneralJournalPdf(data: GeneralJournalPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "JURNAL UMUM",
    `JU-${new Date().toISOString().slice(0, 10)}`,
    `Periode: ${data.periodLabel}`
  );

  const rows = data.entries.map((e) => [
    e.date,
    e.refNumber,
    `${e.accountCode} - ${e.accountName}\n${e.description}`,
    e.debit > 0 ? formatRupiahPdf(e.debit) : "-",
    e.credit > 0 ? formatRupiahPdf(e.credit) : "-",
  ]);

  autoTable(doc, {
    startY: 42,
    head: [["Tanggal", "No. Bukti", "Keterangan Akun & Transaksi", "Debit (Rp)", "Kredit (Rp)"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [15, 23, 42], fontSize: 8.5 },
    columnStyles: {
      0: { cellWidth: 22, halign: "center" },
      1: { cellWidth: 28, halign: "center" },
      2: { halign: "left" },
      3: { cellWidth: 35, halign: "right" },
      4: { cellWidth: 35, halign: "right" },
    },
    margin: { left: 14, right: 14 },
  });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Print_Jurnal_Umum_${formatTimestampYmdHis()}.pdf`);
}

// ============================================================================
// 13. GENERATE KWITANSI PELUNASAN PIUTANG (CUSTOMER RECEIPT) PDF
// ============================================================================
export interface CustomerReceiptPdfData {
  receiptNumber?: string;
  soNumber: string;
  customerName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  notes?: string;
}

export async function generateCustomerReceiptPdf(data: CustomerReceiptPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const docNum = data.receiptNumber || `BKM-${data.soNumber}`;

  await addCompanyHeader(
    doc,
    "KWITANSI PEMBAYARAN",
    docNum,
    `Ref Pesanan: ${data.soNumber}`
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);

  const startY = 46;
  const rows: Array<[string, string]> = [
    ["Telah Diterima Dari", `: ${data.customerName}`],
    ["Nomor Pesanan (SO)", `: ${data.soNumber}`],
    ["Tanggal Pembayaran", `: ${data.paymentDate}`],
    ["Metode Pembayaran", `: ${data.paymentMethod}`],
    ["Uang Sejumlah", `: ${formatRupiahPdf(data.amount)}`],
    ["Untuk Keperluan", `: Pelunasan Tagihan Penjualan Es Krim (${data.notes || "Lunas"})`],
  ];

  autoTable(doc, {
    startY: startY,
    body: rows,
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 2.5 },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 45, textColor: [30, 41, 59] },
      1: { cellWidth: 135, textColor: [15, 23, 42] },
    },
    margin: { left: 14, right: 14 },
  });

  const nextY = (doc as any).lastAutoTable.finalY + 8;

  // Kotak Nominal Terbilang
  doc.setFillColor(241, 245, 249);
  doc.rect(14, nextY, 182, 14, "F");
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, nextY, 182, 14, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(13, 148, 136);
  doc.text(`JUMLAH: ${formatRupiahPdf(data.amount)}`, 18, nextY + 9);

  const signY = nextY + 28;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  doc.text("Penerima / Kasir,", 45, signY, { align: "center" });
  doc.line(20, signY + 16, 70, signY + 16);
  doc.text("Staf Kasir Penjualan", 45, signY + 20, { align: "center" });

  doc.text("Penyetor / Pelanggan,", 165, signY, { align: "center" });
  doc.line(140, signY + 16, 190, signY + 16);
  doc.text(data.customerName.slice(0, 20), 165, signY + 20, { align: "center" });

  addPageFooters(doc);
  const cleanReceipt = cleanFilename(docNum);
  openOrDownloadPdf(doc, `Kwitansi_${cleanReceipt}.pdf`);
}

// ============================================================================
// 14. GENERATE LEMBAR PICKING LIST (FEFO) PDF
// ============================================================================
export interface PickingListPdfData {
  plNumber: string;
  soNumber: string;
  customerName: string;
  customerCategory: string;
  date: string;
  pickerName: string;
  items: Array<{
    locationCode: string;
    productName: string;
    productCode: string;
    batchNumber: string;
    expiryDate: string;
    daysToExpiry?: number;
    requestedQty: number;
    uom: string;
  }>;
}

export async function generatePickingListPdf(data: PickingListPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  await addCompanyHeader(
    doc,
    "PICKING LIST (FEFO)",
    data.plNumber,
    `Ref SO: ${data.soNumber}`
  );

  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(248, 250, 252);
  doc.rect(14, 42, pageWidth - 28, 20, "F");
  doc.setDrawColor(226, 232, 240);
  doc.rect(14, 42, pageWidth - 28, 20, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Pelanggan Tujuan : ${data.customerName} (${data.customerCategory})`, 18, 48);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(`Tanggal Cetak : ${data.date}`, 18, 54);
  doc.text(`Petugas Picker  : ${data.pickerName}`, 18, 59);

  doc.text(`SOP Cold Room: Durasi max 25 menit/sesi (Suhu <= -18°C)`, pageWidth - 18, 59, { align: "right" });

  const rows = data.items.map((it) => [
    "[  ]",
    it.locationCode,
    `${it.productName}\nSKU: ${it.productCode}`,
    it.batchNumber,
    `${it.expiryDate}${it.daysToExpiry !== undefined ? `\n(${it.daysToExpiry} hr)` : ""}`,
    `${it.requestedQty} ${it.uom}`,
    ".........",
  ]);

  autoTable(doc, {
    startY: 66,
    head: [["Cek", "Lokasi Rak", "Produk Es Krim", "Batch No", "Kedaluwarsa (FEFO)", "Qty Order", "Qty Diambil"]],
    body: rows,
    theme: "striped",
    headStyles: { fillColor: [30, 41, 59], fontSize: 8, halign: "center" },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 12, halign: "center", fontStyle: "bold" },
      1: { cellWidth: 24, halign: "center", fontStyle: "bold", textColor: [37, 99, 235] },
      2: { halign: "left" },
      3: { cellWidth: 26, halign: "center" },
      4: { cellWidth: 28, halign: "center" },
      5: { cellWidth: 22, halign: "center", fontStyle: "bold" },
      6: { cellWidth: 24, halign: "center" },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const currentY = finalY > pageHeight - 35 ? pageHeight - 35 : finalY;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  doc.text("Petugas Picker Gudang,", 40, currentY, { align: "center" });
  doc.line(18, currentY + 14, 62, currentY + 14);
  doc.text(data.pickerName.slice(0, 20), 40, currentY + 18, { align: "center" });

  doc.text("Checker / QC Suhu Cold Chain,", 105, currentY, { align: "center" });
  doc.line(83, currentY + 14, 127, currentY + 14);
  doc.text("LULUS <= -18°C", 105, currentY + 18, { align: "center" });

  doc.text("Supervisor Gudang,", 170, currentY, { align: "center" });
  doc.line(148, currentY + 14, 192, currentY + 14);
  doc.text("Kepala Gudang Cold Storage", 170, currentY + 18, { align: "center" });

  addPageFooters(doc);
  const cleanPl = cleanFilename(data.plNumber || "PL");
  openOrDownloadPdf(doc, `${cleanPl}.pdf`);
}

export interface ExecutiveSummaryPdfData {
  period: {
    month: string;
    label: string;
    startDate: string;
    endDate: string;
  };
  financial: {
    incomeStatement: {
      totalRevenue: number;
      totalCogs: number;
      grossProfit: number;
      grossMarginPct: number;
      totalExpense: number;
      netOperatingIncome: number;
      netMarginPct: number;
      revenueItems: Array<{ accountCode: string; accountName: string; amount: number }>;
      cogsItems: Array<{ accountCode: string; accountName: string; amount: number }>;
      expenseItems: Array<{ accountCode: string; accountName: string; amount: number }>;
    };
    balanceSheet: {
      asOfDate: string;
      isBalanced: boolean;
      totalCashAndBank: number;
      totalAssets: number;
      totalLiabilities: number;
      totalEquities: number;
      cumulativeRetainedEarnings: number;
    };
    trend: Array<{
      month: string;
      label: string;
      revenue: number;
      cogs: number;
      expense: number;
      netProfit: number;
    }>;
  };
  inventory: {
    totalSku: number;
    totalPcs: number;
    totalDus: number;
    totalValuation: number;
    nearExpirySkuCount: number;
    byZone: Array<{ zone: string; qtyPcs: number; valuation: number }>;
    topProducts: Array<{
      sku: string;
      name: string;
      qtyDus: number;
      qtyPcs: number;
      dusFactor?: number;
      valuation: number;
      minDaysToExpiry: number;
    }>;
    items?: Array<{
      sku: string;
      name: string;
      qtyDus: number;
      qtyPcs: number;
      dusFactor?: number;
      valuation: number;
      minDaysToExpiry: number;
    }>;
  };
  purchasing: {
    totalPoCount: number;
    totalPoAmount: number;
    totalOrderedQty: number;
    totalReceivedQty: number;
    receivedPoCount: number;
    items: Array<{
      poNumber: string;
      orderDate: string;
      supplierName: string;
      status: string;
      orderedQty: number;
      receivedQty: number;
      totalAmount: number;
    }>;
  };
  sales: {
    totalOrders: number;
    totalGrossSales: number;
    totalDiscount: number;
    totalNetSales: number;
    paidOrders: number;
    bySegment: Array<{ segment: string; orders: number; totalAmount: number }>;
    topProducts: Array<{ sku: string; productName: string; qtyPcs: number; totalSales: number }>;
  };
  receivablesAndPayables: {
    receivableLedgerBalance: number;
    openReceivableTotal: number;
    openReceivableCount: number;
    overdueReceivableCount: number;
    openReceivables: Array<{
      soNumber: string;
      customerName: string;
      orderDate: string;
      dueDate: string;
      amount: number;
      isOverdue: boolean;
    }>;
    payableLedgerBalance: number;
    openPayableTotal: number;
    openPayableCount: number;
    openPayables: Array<{
      poNumber: string;
      supplierName: string;
      orderDate: string;
      totalAmount: number;
      paidAmount: number;
      remainingAmount: number;
    }>;
    totalActiveLoans: number;
    activeLoans: Array<{
      loanCode: string;
      facilityName: string;
      creditorName: string;
      remainingPrincipal: number;
    }>;
  };
}

/**
 * Generate PDF Laporan Ringkasan Eksekutif Bulanan untuk Pemilik & Pemodal
 */
export async function generateExecutiveSummaryPdf(data: ExecutiveSummaryPdfData) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  await addCompanyHeader(
    doc,
    "LAPORAN RINGKASAN EKSEKUTIF",
    `EXEC-${data.period.month}`,
    `Periode: ${data.period.label} (${data.period.startDate} s.d. ${data.period.endDate})`
  );

  let y = 44;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 20) {
      doc.addPage();
      y = 18;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, 2.5, 5.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin + 5, y + 4.2);
    y += 8;
  };

  // 1. Kartu KPI Utama (2 baris x 3 kolom)
  const inc = data.financial.incomeStatement;
  const bs = data.financial.balanceSheet;
  const rp = data.receivablesAndPayables;

  const kpis = [
    { label: "PENDAPATAN PENJUALAN", val: formatRupiahPdf(inc.totalRevenue), color: [8, 145, 178] as [number, number, number] },
    { label: `LABA KOTOR (${inc.grossMarginPct}%)`, val: formatRupiahPdf(inc.grossProfit), color: [16, 185, 129] as [number, number, number] },
    { label: `LABA BERSIH (${inc.netMarginPct}%)`, val: formatRupiahPdf(inc.netOperatingIncome), color: inc.netOperatingIncome >= 0 ? ([5, 150, 105] as [number, number, number]) : ([225, 29, 72] as [number, number, number]) },
    { label: "BEBAN OPERASIONAL", val: formatRupiahPdf(inc.totalExpense), color: [217, 119, 6] as [number, number, number] },
    { label: "KAS & BANK (POSISI AKHIR)", val: formatRupiahPdf(bs.totalCashAndBank), color: [37, 99, 235] as [number, number, number] },
    { label: "VALUASI STOK SAAT INI", val: formatRupiahPdf(data.inventory.totalValuation), color: [124, 58, 237] as [number, number, number] },
  ];

  const cardW = (contentWidth - 6) / 3;
  const cardH = 15;
  kpis.forEach((k, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = margin + col * (cardW + 3);
    const cy = y + row * (cardH + 3);

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, cy, cardW, cardH, 1.5, 1.5, "FD");
    doc.setFillColor(k.color[0], k.color[1], k.color[2]);
    doc.rect(cx, cy, 1.8, cardH, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, cx + 4, cy + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(k.val, cx + 4, cy + 11.5);
  });

  y += cardH * 2 + 10;

  // 2. Grafik Vektor Tren Kinerja Keuangan 6 Bulan
  drawSectionTitle("1. GRAFIK TREN KINERJA KEUANGAN (6 BULAN TERAKHIR)");
  ensureSpace(48);

  const chartX = margin;
  const chartY = y;
  const chartW = contentWidth;
  const chartH = 42;

  doc.setFillColor(250, 252, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(chartX, chartY, chartW, chartH, 1.5, 1.5, "FD");

  // Legend
  const legends = [
    { name: "Pendapatan", color: [8, 145, 178] as [number, number, number] },
    { name: "HPP", color: [245, 158, 11] as [number, number, number] },
    { name: "Laba Bersih", color: [16, 185, 129] as [number, number, number] },
  ];
  let lx = chartX + 4;
  legends.forEach((lg) => {
    doc.setFillColor(lg.color[0], lg.color[1], lg.color[2]);
    doc.rect(lx, chartY + 3, 3, 2.5, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);
    doc.text(lg.name, lx + 4.5, chartY + 5.2);
    lx += 26;
  });

  const trend = data.financial.trend || [];
  const maxTrendVal = Math.max(
    1,
    ...trend.flatMap((t) => [Math.abs(t.revenue), Math.abs(t.cogs), Math.abs(t.netProfit)])
  );

  const plotBottom = chartY + chartH - 7;
  const plotMaxH = chartH - 16;
  doc.setDrawColor(203, 213, 225);
  doc.line(chartX + 4, plotBottom, chartX + chartW - 4, plotBottom);

  const groupW = (chartW - 12) / Math.max(1, trend.length);
  const barW = Math.min(6, (groupW - 6) / 3);

  trend.forEach((t, idx) => {
    const gx = chartX + 6 + idx * groupW + (groupW - barW * 3 - 2) / 2;
    const vals = [
      { v: t.revenue, color: [8, 145, 178] as [number, number, number] },
      { v: t.cogs, color: [245, 158, 11] as [number, number, number] },
      { v: t.netProfit, color: t.netProfit >= 0 ? ([16, 185, 129] as [number, number, number]) : ([225, 29, 72] as [number, number, number]) },
    ];
    vals.forEach((b, bIdx) => {
      const h = Math.max(0.8, (Math.abs(b.v) / maxTrendVal) * plotMaxH);
      doc.setFillColor(b.color[0], b.color[1], b.color[2]);
      doc.rect(gx + bIdx * (barW + 1), plotBottom - h, barW, h, "F");
    });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text(t.label, gx + (barW * 3 + 2) / 2, plotBottom + 4, { align: "center" });
  });

  y = chartY + chartH + 6;

  // 3. Ringkasan Laporan Keuangan (Laba Rugi & Posisi Neraca)
  drawSectionTitle("2. LAPORAN KEUANGAN (LABA RUGI PERIODE & POSISI NERACA)");

  autoTable(doc, {
    startY: y,
    head: [["Pos Laba Rugi (" + data.period.label + ")", "Nominal", "Pos Neraca (s.d. " + bs.asOfDate + ")", "Nominal"]],
    body: [
      ["Pendapatan Penjualan", formatRupiahPdf(inc.totalRevenue), "Total Aset (Kas, Piutang, Stok, dll.)", formatRupiahPdf(bs.totalAssets)],
      ["Beban Pokok Penjualan (HPP)", `(${formatRupiahPdf(inc.totalCogs)})`, "Total Kewajiban / Utang", formatRupiahPdf(bs.totalLiabilities)],
      ["Laba Kotor (" + inc.grossMarginPct + "%)", formatRupiahPdf(inc.grossProfit), "Total Ekuitas & Laba Ditahan", formatRupiahPdf(bs.totalEquities)],
      ["Beban Operasional", `(${formatRupiahPdf(inc.totalExpense)})`, "Laba Tahun Berjalan (Kumulatif)", formatRupiahPdf(bs.cumulativeRetainedEarnings)],
      [
        "Laba Bersih Operasional (" + inc.netMarginPct + "%)",
        formatRupiahPdf(inc.netOperatingIncome),
        "Status Keseimbangan Neraca",
        bs.isBalanced ? "SEIMBANG (BALANCED)" : "PERLU REKONSILIASI",
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    columnStyles: {
      1: { halign: "right", fontStyle: "bold" },
      3: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  // 4. Penjualan & Top Produk
  drawSectionTitle("3. RINGKASAN PENJUALAN & PRODUK TERLARIS");
  autoTable(doc, {
    startY: y,
    head: [["Total Order (SO)", "Penjualan Bruto", "Total Diskon", "Penjualan Neto", "SO Lunas"]],
    body: [[
      `${data.sales.totalOrders} SO`,
      formatRupiahPdf(data.sales.totalGrossSales),
      formatRupiahPdf(data.sales.totalDiscount),
      formatRupiahPdf(data.sales.totalNetSales),
      `${data.sales.paidOrders} / ${data.sales.totalOrders} SO`,
    ]],
    theme: "striped",
    headStyles: { fillColor: [8, 145, 178], fontSize: 7.5 },
    bodyStyles: { fontSize: 8, fontStyle: "bold" },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 4;

  if (data.sales.topProducts.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [["SKU", "Nama Produk Terlaris", "Qty Terjual (Pcs)", "Total Nilai Penjualan"]],
      body: data.sales.topProducts.slice(0, 8).map((p) => [
        p.sku,
        p.productName,
        `${p.qtyPcs.toLocaleString("id-ID")} Pcs`,
        formatRupiahPdf(p.totalSales),
      ]),
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2 },
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" } },
      margin: { left: margin, right: margin },
    });
    y = (doc as any).lastAutoTable.finalY + 7;
  }

  // 5. PO & Penerimaan Barang
  drawSectionTitle("4. RINGKASAN PURCHASE ORDER (PO) & PENERIMAAN BARANG");
  autoTable(doc, {
    startY: y,
    head: [["Jumlah PO", "PO Selesai Diterima", "Total Qty Dipesan", "Total Qty Diterima", "Total Nilai PO"]],
    body: [[
      `${data.purchasing.totalPoCount} PO`,
      `${data.purchasing.receivedPoCount} PO`,
      `${data.purchasing.totalOrderedQty.toLocaleString("id-ID")} Dus`,
      `${data.purchasing.totalReceivedQty.toLocaleString("id-ID")} Dus`,
      formatRupiahPdf(data.purchasing.totalPoAmount),
    ]],
    theme: "striped",
    headStyles: { fillColor: [37, 99, 235], fontSize: 7.5 },
    bodyStyles: { fontSize: 8, fontStyle: "bold" },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 4;

  if (data.purchasing.items.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [["No. PO", "Tanggal", "Supplier", "Dipesan / Diterima", "Status", "Total Nilai"]],
      body: data.purchasing.items.map((po) => [
        po.poNumber,
        po.orderDate,
        po.supplierName,
        `${po.orderedQty} / ${po.receivedQty} Dus`,
        po.status,
        formatRupiahPdf(po.totalAmount),
      ]),
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2 },
      columnStyles: { 5: { halign: "right", fontStyle: "bold" } },
      margin: { left: margin, right: margin },
    });
    y = (doc as any).lastAutoTable.finalY + 7;
  }

  // 6. Hutang, Piutang & Pinjaman
  drawSectionTitle("5. POSISI HUTANG, PIUTANG & PINJAMAN (S.D. " + data.period.endDate + ")");
  autoTable(doc, {
    startY: y,
    head: [["Kategori Kewajiban / Tagihan", "Jumlah Dokumen", "Saldo Ledger COA", "Total Tagihan Terbuka"]],
    body: [
      [
        "Piutang Usaha Konsumen (AR)",
        `${rp.openReceivableCount} Faktur (${rp.overdueReceivableCount} Jatuh Tempo)`,
        formatRupiahPdf(rp.receivableLedgerBalance),
        formatRupiahPdf(rp.openReceivableTotal),
      ],
      [
        "Hutang Usaha Supplier (AP)",
        `${rp.openPayableCount} PO Belum Lunas`,
        formatRupiahPdf(rp.payableLedgerBalance),
        formatRupiahPdf(rp.openPayableTotal),
      ],
      [
        "Pinjaman Eksternal Aktif",
        `${rp.activeLoans.length} Fasilitas`,
        "-",
        formatRupiahPdf(rp.totalActiveLoans),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right", fontStyle: "bold" } },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  // 7. Ringkasan Stok Barang Global Akhir Periode
  drawSectionTitle(`6. POSISI STOK GLOBAL AKHIR PERIODE (S.D. ${data.period.endDate})`);
  autoTable(doc, {
    startY: y,
    head: [["Total SKU Aktif", "Total Stok Global (Dus)", "Total Stok Global (Pcs)", "SKU Kritis (<=30 Hr)", "Total Valuasi Stok"]],
    body: [[
      `${data.inventory.totalSku} SKU`,
      `${data.inventory.totalDus.toLocaleString("id-ID")} Dus`,
      `${data.inventory.totalPcs.toLocaleString("id-ID")} Pcs`,
      `${data.inventory.nearExpirySkuCount} SKU`,
      formatRupiahPdf(data.inventory.totalValuation),
    ]],
    theme: "striped",
    headStyles: { fillColor: [124, 58, 237], fontSize: 7.5 },
    bodyStyles: { fontSize: 8, fontStyle: "bold" },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 4;

  const stockItemsForPdf =
    data.inventory.items && data.inventory.items.length > 0
      ? data.inventory.items
      : data.inventory.topProducts;

  if (stockItemsForPdf.length > 0) {
    autoTable(doc, {
      startY: y,
      head: [["SKU", "Nama Produk", "Stok (Dus)", "Stok (Pcs)", "Sisa ED Min", "Valuasi Persediaan"]],
      body: stockItemsForPdf.map((item) => [
        item.sku,
        item.name,
        `${item.qtyDus.toLocaleString("id-ID")} Dus`,
        `${item.qtyPcs.toLocaleString("id-ID")} Pcs`,
        item.minDaysToExpiry <= 900 ? `${item.minDaysToExpiry} Hr` : "-",
        formatRupiahPdf(item.valuation),
      ]),
      foot: [[
        "TOTAL GLOBAL",
        `${data.inventory.totalSku} SKU`,
        `${data.inventory.totalDus.toLocaleString("id-ID")} Dus`,
        `${data.inventory.totalPcs.toLocaleString("id-ID")} Pcs`,
        "-",
        formatRupiahPdf(data.inventory.totalValuation),
      ]],
      theme: "grid",
      headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2 },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "center" },
        5: { halign: "right", fontStyle: "bold" },
      },
      margin: { left: margin, right: margin },
    });
    y = (doc as any).lastAutoTable.finalY + 12;
  }

  // Blok Tanda Tangan Pemilik & Pemodal
  ensureSpace(32);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);

  doc.text("Disusun Oleh,", 40, y, { align: "center" });
  doc.line(18, y + 16, 62, y + 16);
  doc.text("Bagian Keuangan & Akuntansi", 40, y + 20, { align: "center" });

  doc.text("Diperiksa Oleh,", 105, y, { align: "center" });
  doc.line(83, y + 16, 127, y + 16);
  doc.text("Manajemen Operasional", 105, y + 20, { align: "center" });

  doc.text("Disetujui Oleh,", 170, y, { align: "center" });
  doc.line(148, y + 16, 192, y + 16);
  doc.text("Pemilik / Pemodal", 170, y + 20, { align: "center" });

  addPageFooters(doc);
  openOrDownloadPdf(doc, `Laporan_Eksekutif_${data.period.month}.pdf`);
}

export interface SalesByCustomerReportPdfData {
  periodLabel: string;
  customerFilterLabel: string;
  summary: {
    customerCount: number;
    totalOrders: number;
    totalGross: number;
    totalDiscount: number;
    totalNet: number;
  };
  recapByCustomer: Array<{
    customerName: string;
    categoryName: string;
    orderCount: number;
    grossAmount: number;
    discountAmount: number;
    netAmount: number;
  }>;
  orders: Array<{
    soNumber: string;
    orderDate: string;
    customerName: string;
    categoryName: string;
    status: string;
    grossAmount: number;
    discountAmount: number;
    netAmount: number;
  }>;
}

/**
 * Generate PDF Laporan Daftar Penjualan per Customer pada Rentang Waktu Terpilih
 */
export async function generateSalesByCustomerReportPdf(
  data: SalesByCustomerReportPdfData
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const margin = 14;

  await addCompanyHeader(
    doc,
    "LAPORAN PENJUALAN PER CUSTOMER",
    `RPT-SO-CUST-${formatTimestampYmdHis().slice(0, 8)}`,
    `Periode: ${data.periodLabel} | Pelanggan: ${data.customerFilterLabel}`
  );

  let y = 44;

  // Ringkasan KPI
  autoTable(doc, {
    startY: y,
    head: [["Jumlah Customer", "Total SO", "Total Penjualan Bruto", "Total Diskon", "Total Penjualan Netto"]],
    body: [[
      `${data.summary.customerCount} Customer`,
      `${data.summary.totalOrders} SO`,
      formatRupiahPdf(data.summary.totalGross),
      formatRupiahPdf(data.summary.totalDiscount),
      formatRupiahPdf(data.summary.totalNet),
    ]],
    theme: "striped",
    headStyles: { fillColor: [8, 145, 178], fontSize: 7.5 },
    bodyStyles: { fontSize: 8, fontStyle: "bold" },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  // 1. Rekap per Customer
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("1. Rekapitulasi Penjualan per Customer", margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [["No", "Nama Customer", "Segmen", "Jml SO", "Bruto", "Diskon", "Netto"]],
    body: data.recapByCustomer.map((r, idx) => [
      String(idx + 1),
      r.customerName,
      r.categoryName,
      String(r.orderCount),
      formatRupiahPdf(r.grossAmount),
      formatRupiahPdf(r.discountAmount),
      formatRupiahPdf(r.netAmount),
    ]),
    foot: [[
      "",
      "TOTAL KESELURUHAN",
      "",
      String(data.summary.totalOrders),
      formatRupiahPdf(data.summary.totalGross),
      formatRupiahPdf(data.summary.totalDiscount),
      formatRupiahPdf(data.summary.totalNet),
    ]],
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], fontSize: 7.5 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold", fontSize: 7.5 },
    bodyStyles: { fontSize: 7.2 },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      3: { halign: "center", cellWidth: 14 },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: margin, right: margin },
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  // 2. Daftar Rincian Transaksi Penjualan (SO)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Daftar Rincian Sales Order (SO)", margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [["No. SO", "Tanggal", "Customer", "Status", "Bruto", "Diskon", "Netto"]],
    body: data.orders.map((o) => [
      o.soNumber,
      o.orderDate,
      o.customerName,
      o.status,
      formatRupiahPdf(o.grossAmount),
      formatRupiahPdf(o.discountAmount),
      formatRupiahPdf(o.netAmount),
    ]),
    theme: "striped",
    headStyles: { fillColor: [30, 41, 59], fontSize: 7.5 },
    bodyStyles: { fontSize: 7 },
    columnStyles: {
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: margin, right: margin },
  });

  addPageFooters(doc);
  const cleanCust = cleanFilename(data.customerFilterLabel || "Semua");
  openOrDownloadPdf(doc, `Laporan_Penjualan_${cleanCust}_${formatTimestampYmdHis().slice(0, 8)}.pdf`);
}


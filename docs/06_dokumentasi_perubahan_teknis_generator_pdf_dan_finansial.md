# Dokumentasi Perubahan Teknis — Engine PDF Generator & Penyelarasan Finansial
## Sistem Informasi Gudang Distributor Es Krim (FROST/FLOW)

> **Tanggal Rilis:** 2026-11-24  
> **Versi Rilis:** 2.1.0  
> **Entitas Perusahaan:** PT. PESAT JAYA BAROKAH  
> **Status:** Stabil — Teruji Kompilasi TypeScript (`tsc --noEmit` Exit Code 0)

---

## 1. Latar Belakang Perubahan

Sebelumnya, fungsi pencetakan dokumen pada aplikasi mengandalkan dialog cetak bawaan peramban (`window.print()`). Metode tersebut menimbulkan kendala struktural:
1. Elemen antarmuka latar belakang (*sidebar*, bilah navigasi, suhu *cold chain*, tombol kontrol) bocor dan tercetak di balik lembar dokumen modal.
2. Bilah URL browser, *timestamp* header, dan penomoran tidak formal peramban merusak estetika dokumen legal.
3. Kontainer tabel dengan batas *scrolling* (`overflow-y-auto`) menyebabkan baris transaksi terpotong di tepi layar fisik.
4. Laporan keuangan dan dokumen faktur terdistorsi saat di-zoom.

Selain itu, terdapat kebutuhan penyelarasan identitas resmi perseroan menjadi **PT. PESAT JAYA BAROKAH**, normalisasi penanggalan jurnal akuntansi, pemetaan properti Aktiva pada Laporan Neraca, serta pemantauan posisi Piutang (*AR*) dan Utang (*AP*) berjalan pada Dasbor Finansial.

---

## 2. Arsitektur Sentral PDF Generator (`frontend/src/lib/pdf-generator.ts`)

Pustaka **`jspdf`** dan **`jspdf-autotable`** diadopsi sebagai *engine* utama pencetakan dokumen vektor resolusi tinggi. Seluruh template dokumen distandarisasi menggunakan:
- Format kertas standar **A4 Portrait & Landscape (210 x 297 mm)**.
- Kop surat formal resmi **PT. PESAT JAYA BAROKAH** dengan garis pembatas berbobot seragam.
- Penomoran halaman dinamis otomatis (*"Halaman X dari Y"*).
- Tabel berulang otomatis (*multi-page table repeating header*) saat rincian baris melebihi 1 halaman.
- Format mata uang Rupiah standar Indonesia (`Rp X.XXX.XXX,00`).

### Daftar Modul & Generator PDF yang Diimplementasikan:

| No | Modul Dokumen | Fungsi Generator | Layout | Standar Penamaan Unduhan |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Faktur Penjualan (Commercial Invoice)** | `generateSalesInvoicePdf` | A4 Portrait | `Nomor Invoice - Nomor SO.pdf` (contoh: `INV-SO-202611-0001 - SO-202611-0001.pdf`) |
| 2 | **Surat Pesanan (Purchase Order)** | `generatePurchaseOrderPdf` | A4 Portrait | `<Nomor_PO>.pdf` (contoh: `PO-202611-0001.pdf`) |
| 3 | **Rekapitulasi Daftar PO** | `generatePoListPdf` | A4 Portrait | `Print_PO_List_yyyyMMddHis.pdf` |
| 4 | **Bukti Kas Keluar (BKK)** | `generateBkkVoucherPdf` | A4 Portrait | `<Nomor_BKK>.pdf` (contoh: `BKK-202611-0001.pdf`) |
| 5 | **Rekapitulasi Pengeluaran Kas** | `generateExpenseListPdf` | A4 Portrait | `Print_Expenese_yyyyMMddHis.pdf` |
| 6 | **Surat Jalan (Delivery Order)** | `generateDeliveryOrderPdf` | A4 Portrait | `SuratJalan_<Nomor_SJ>.pdf` |
| 7 | **Lembar Picking List (FEFO)** | `generatePickingListPdf` | A4 Portrait | `<Nomor_PL>.pdf` (contoh: `PL-202611-0001.pdf`) |
| 8 | **Laporan Penjualan (Sales Report)** | `generateSalesReportPdf` | A4 Landscape | `Print_Report_sales_yyyyMMddHis.pdf` |
| 9 | **Laporan Neraca (Balance Sheet)** | `generateBalanceSheetPdf` | A4 Portrait | `Print_Neraca_yyyyMMddHis.pdf` |
| 10 | **Laporan Laba Rugi (Income Statement)**| `generateIncomeStatementPdf` | A4 Portrait | `Print_Laba_Rugi_yyyyMMddHis.pdf` |
| 11 | **Laporan Neraca Saldo (Trial Balance)** | `generateTrialBalancePdf` | A4 Portrait | `Print_Neraca_Saldo_yyyyMMddHis.pdf` |
| 12 | **Buku Besar (General Ledger)** | `generateGeneralLedgerPdf` | A4 Portrait | `Print_Buku_Besar_yyyyMMddHis.pdf` |
| 13 | **Jurnal Umum (General Journal)** | `generateGeneralJournalPdf` | A4 Portrait | `Print_Jurnal_Umum_yyyyMMddHis.pdf` |
| 14 | **Bukti Kwitansi Pelunasan Piutang** | `generateCustomerReceiptPdf` | A4 Portrait | `Kwitansi_BKM-<Nomor_SO>.pdf` |
| 15 | **Voucher Pelunasan Utang Dagang (AP)** | `generateBkkVoucherPdf` | A4 Portrait | `BKK-<NoRef>.pdf` |

---

## 3. Rincian Perubahan Teknis Per Modul

### 3.1 Penyelarasan Nama Entitas Perseroan
- Semua berkas antarmuka di `frontend/src/app/**` dan template dokumen cetak diubah dari variasi lama (*PT. PESAT MAJU BERKAH*, *PT. PESAT MAJU BAERKAH*, *PT. Pesat Maju Berkah*) menjadi:
  - **`PT. PESAT JAYA BAROKAH`** (pada kop huruf kapital)
  - **`PT. Pesat Jaya Barokah`** (pada teks narasi/deskripsi)

### 3.2 Modul Inbound PO (`/inbound/po`)
- **Perbaikan Modal Detail (Icon Eye)**:
  - Lebar modal diperluas ke `max-w-5xl` untuk menampung tabel 7 kolom secara proporsional.
  - Ditambahkan kontainer gulir internal `overflow-y-auto flex-1 pr-1` sehingga tabel dan catatan tidak mendesak tombol footer keluar batas modal.
  - Kotak "Catatan Pengadaan" diberi properti CSS `break-words`, `flex-1 min-w-0`, dan flexbox `items-start justify-between` agar teks panjang spesifikasi *cold chain* tidak menabrak kotak kalkulasi finansial.
- **Standarisasi Penamaan File**:
  - PO individual: `<Nomor_PO>.pdf`.
  - Rekap daftar PO: `Print_PO_List_<yyyyMMddHis>.pdf`.

### 3.3 Modul Sales Orders (`/sales-orders`)
- Penamaan file unduhan faktur komersial resmi:
  - Format: `${cleanInvoice} - ${cleanSo}.pdf`.
  - Karakter ilegal seperti `/`, `\`, `:` otomatis disanitasi menjadi `-` (contoh: `INV-SO-202611-0001 - SO-202611-0001.pdf`).

### 3.4 Modul Laporan Penjualan (`/reports/sales`)
- Tombol **"Cetak / PDF"** mengaktifkan `generateSalesReportPdf`:
  - Format *A4 Landscape* dengan header ringkasan metrik (Total Omzet, Total Dus, Total Pcs, Total SO).
  - Tabel rincian produk es krim, SKU, kuantitas, harga, diskon, dan subtotal netto.
  - Blok pengesahan bertanda tangan 3 pihak: Staf Administrasi, Supervisor Akuntansi, dan *Head of Commercial*.
  - Penamaan file: `Print_Report_sales_<yyyyMMddHis>.pdf`.

### 3.5 Modul Picking List FEFO (`/picking`)
- Dibuat fungsi `generatePickingListPdf`:
  - Header memuat informasi pelanggan, tanggal, petugas *picker*, serta aturan SOP Rantai Dingin (maksimal 25 menit sesi kerja di *cold room* suhu $\le -18^\circ\text{C}$).
  - Checklist item dilengkapi lokasi rak, kode SKU, nomor *batch*, tanggal kedaluwarsa, sisa hari (*days to expiry*), kuantitas order, dan kolom verifikasi fisik kuantitas diambil.
  - Tanda tangan verifikasi 3 pihak: Picker, Checker QC Suhu, dan Kepala Gudang.
  - Penamaan file: `<Nomor_PL>.pdf`.

### 3.6 Dasbor Finansial (`/dasbor-finansial`)
- **Sinkronisasi Piutang Usaha (`realAR`) & Utang Usaha (`realAP`)**:
  - Menghubungkan API `api.inbound.getPurchaseOrders()` secara paralel bersama API lainnya.
  - Menghitung akumulasi nilai riil Sales Orders yang belum lunas (`outstandingSoAR`) dan PO masuk yang belum lunas (`outstandingPoAP`).
  - Fallback berjenjang: membaca saldo buku besar COA $\rightarrow$ membaca item neraca saldo $\rightarrow$ membaca akumulasi transaksi operasional riil.
  - Status kartu menampilkan nama pemasok aktif secara dinamis (`purchaseOrders[0]?.supplierName`) menggantikan teks statis terdahulu.

### 3.7 Laporan Jurnal Umum (`/reports/general-journal`)
- **Normalisasi Tanggal Transaksi**:
  - Entitas TypeORM backend mengekspos properti camelCase `transactionDate`.
  - Frontend sebelumnya hanya memeriksa `transaction_date` dan `entryDate`, menyebabkan nilai tanggal menjadi `"undefined"`.
  - Diperbaiki dengan pengecekan bertingkat: `e.transactionDate || e.transaction_date || e.entryDate || e.created_at`.
  - Nilai tanggal pada tabel web dan cetak PDF kini terisi tanggal transaksi yang valid dan akurat.

### 3.8 Laporan Neraca (`/reports/balance-sheet`)
- **Pemetaan Keterangan Aktiva**:
  - Objek akun pada `assetsData.items` menggunakan kunci `accountCode` dan `accountName`.
  - Pemanggilan fungsi PDF diperbaiki dengan membaca `it.accountCode || it.account_code || it.code` dan `it.accountName || it.account_name || it.name`.
  - Kolom kode dan nama komponen Aset/Aktiva pada dokumen PDF kini tercetak lengkap tanpa ada kolom yang kosong.

### 3.9 Isolasi Cetak Media CSS (`frontend/src/app/globals.css`)
- Ditambahkan aturan media cetak modern:
  ```css
  @media print {
    body:has(.fixed) > *:not(:has(.fixed)) {
      display: none !important;
    }
  }
  ```
  Aturan ini memastikan jika pengguna tetap menekan kombinasi `Ctrl+P` bawaan peramban saat modal terbuka, seluruh konten latar belakang di luar kontainer modal secara otomatis disembunyikan.

---

## 4. Verifikasi & Pengujian

- **Pemeriksaan Tipe Data (Static Typecheck)**:
  `npx tsc -p frontend/tsconfig.json --noEmit`
  $\rightarrow$ **Lulus 100% (Exit Code 0, 0 Error).**
- **Integritas Penamaan File**:
  Helper `formatTimestampYmdHis()` dan `cleanFilename()` memastikan penamaan berkas seragam, aman terhadap karakter terlarang Windows/Linux, dan mudah diarsipkan.

---

## 7. Rilis v2.2: Sinkronisasi Akuntansi, Mutasi Stok, & Robust CORS Preflight

### 7.1. Solusi Komunikasi API & CORS Preflight (OPTIONS)
- **Problem**: Request browser menuju `http://localhost:3001` gagal pada tahap preflight `OPTIONS` (`net::ERR_CONNECTION_REFUSED` / blocked), memicu error "Error saat komunikasi ke API".
- **Perbaikan**:
  - Konfigurasi CORS pada [backend/src/main.ts](file:///c:/Users/Muhammad%20Ramdan/Documents/DATA/PROJECT2026/icecream/backend/src/main.ts) dioptimalkan dengan fungsi validasi dinamis yang mendukung origin `localhost`, `127.0.0.1`, port frontend manapun, serta mengizinkan headers `Content-Type,Accept,Authorization,X-Requested-With`.
  - Panduan start server manual di terminal:
    1. Pastikan Docker PostgreSQL & Redis berjalan: `docker compose up -d`
    2. Jalankan backend: `cd backend ; npm run start:dev` (atau `node dist/main`)
    3. Jalankan frontend: `cd frontend ; npm run dev`

### 7.2. Sinkronisasi Pelunasan Piutang Konsumen dengan Laporan Keuangan
- **Problem**: Pelunasan di `/accounting/receivable` sudah lunas, namun di `/reports/trial-balance`, `/reports/income-statement`, dan `/reports/balance-sheet` status piutang dan pendapatan belum terbayar atau tidak seimbang.
- **Root Cause**:
  1. Jurnal pengakuan piutang & pendapatan penjualan sebelumnya hanya ada di saat picking selesai, dan fungsi `createOutboundJournals` sempat gagal karena alias akun segmen pendapatan (`4102`, `4103`, `4104`) belum terdaftar ke akun `4-10100`.
  2. Saat pembayaran dicatat sebelum picking selesai, hanya ada kredit ke piutang tanpa debit pengakuan tagihan awal.
- **Perbaikan**:
  - Menambahkan alias akun `4102`, `4103`, `4104` ke `4-10100` pada [backend/src/modules/accounting/journal-engine.service.ts](file:///c:/Users/Muhammad%20Ramdan/Documents/DATA/PROJECT2026/icecream/backend/src/modules/accounting/journal-engine.service.ts).
  - Menambahkan metode `createSalesInvoiceJournal()` yang otomatis dipanggil saat SO dikonfirmasi (`confirmSalesOrder`) dan saat pembayaran dicatat (`recordCustomerPayment`).
  - Menambahkan *self-healing auto sync* pada `reportsService.getTrialBalance()`: memastikan seluruh SO berstatus `CONFIRMED` atau `PAID` memiliki jurnal tagihan faktur dan jurnal pelunasan kas/bank, sehingga saldo Piutang Usaha lunas (0) dan Kas/Bank bertambah seimbang di Neraca Saldo, Laba Rugi, dan Neraca Keuangan.

### 7.3. Sinkronisasi Mutasi Stok Fisik & FEFO (`/reports/stock-mutation`)
- **Problem**: Halaman `/reports/stock-mutation` sebelumnya mengambil snapshot stok statis dan hardcoded arus keluar 0.
- **Perbaikan**:
  - Endpoint `GET /accounting/reports/stock-movement` pada [backend/src/modules/accounting/reports.service.ts](file:///c:/Users/Muhammad%20Ramdan/Documents/DATA/PROJECT2026/icecream/backend/src/modules/accounting/reports.service.ts) diperbarui untuk mengagregasi data riil dari `inventory_transactions`:
    - **Inflow (Barang Masuk)**: Dihitung dari transaksi tipe `INBOUND` (dari penerimaan PO di QC Inbound) beserta nomor referensi PO.
    - **Outflow (Barang Keluar)**: Dihitung dari transaksi tipe `OUTBOUND` (dari konfirmasi picking SO FEFO) beserta nomor referensi SO.
    - **Ending Stock (Saldo Akhir)**: Sinkron dengan saldo fisik di `inventory_stocks`.
    - **Initial Stock (Saldo Awal)**: Dihitung secara konsisten: `Saldo Akhir + Keluar - Masuk`.
    - Konversi otomatis multi-UOM (Dus & Pcs) dan valuasi total berbasis HPP batch FEFO.
  - Halaman [frontend/src/app/reports/stock-mutation/page.tsx](file:///c:/Users/Muhammad%20Ramdan/Documents/DATA/PROJECT2026/icecream/frontend/src/app/reports/stock-mutation/page.tsx) dihubungkan langsung ke `api.accounting.getStockMovement()`.

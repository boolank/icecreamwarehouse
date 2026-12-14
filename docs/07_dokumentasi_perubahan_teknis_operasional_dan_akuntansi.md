# Dokumentasi Perubahan Teknis: Operasional Gudang, Harga Jual, Sales Order & Sinkronisasi Akuntansi

**Tanggal Pembaruan:** 14 Desember 2026
**Cakupan:** Riwayat perubahan operasional dan akuntansi sebelumnya serta pembaruan terbaru pada bagian 12–16.

Dokumen ini merangkum seluruh pembaruan teknis pada modul **Operational Expenses**, **Master Data (Prices & Freezers)**, **Inventory Stocks**, **Outbound (SO/DO)**, dan **Accounting & Financial Reports**.

---

## 1. Status DRAFT & Posting Pengeluaran Operasional (`/accounting/expenses`)
**Commit:** `4a24b2f`

### Perubahan Skema & Backend
- **Entity (`backend/src/modules/accounting/entities/operational-expense.entity.ts`):**
  - Menambahkan status `'DRAFT'` pada union type `status: 'CONFIRMED' | 'VOID' | 'DRAFT'`.
- **Service (`backend/src/modules/accounting/expenses.service.ts`):**
  - `createExpense()` mendukung parameter opsional `isDraft` / `status === 'DRAFT'`. Jika `DRAFT`, pencatatan jurnal umum otomatis dilewati (`journal_entry_id = null`).
  - Menambahkan `postExpense(id, userId)` untuk memposting BKK berstatus `DRAFT` menjadi `CONFIRMED` sekaligus menerbitkan jurnal otomatis ke Buku Besar.
  - `getExpenseSummary()` hanya menghitung pengeluaran berstatus `CONFIRMED`.
- **Controller (`backend/src/modules/accounting/expenses.controller.ts`):**
  - Menambahkan endpoint `PATCH /api/v1/accounting/expenses/:id/post`.

### Perubahan Frontend
- **`frontend/src/lib/api.ts`:** Menambahkan `api.accounting.postExpense(id)`.
- **`frontend/src/app/accounting/expenses/page.tsx`:** Menampilkan badge status `DRAFT` (amber) dan tombol aksi **Posting** per baris transaksi yang belum diposting.

---

## 2. Auto-Sync Jurnal HPP FEFO pada Laporan Keuangan
**Commit:** `106ea17`

- **File:** `backend/src/modules/accounting/reports.service.ts`
- **Perbaikan pada `getTrialBalance()`:**
  - Memperluas cakupan status SO pada proses *auto-sync* dari hanya `PAID` & `CONFIRMED` menjadi `PAID`, `CONFIRMED`, `PACKED`, `SHIPPED`, dan `DELIVERED`.
  - Menambahkan langkah sinkronisasi jurnal **HPP FEFO** (`5-10100` Beban Pokok Penjualan vs `1-10400` Persediaan Es Krim) bagi setiap SO yang sudah memiliki `picking_lists` berstatus `DONE` namun belum tercatat jurnal HPP-nya.
  - Nilai HPP dihitung langsung dari akumulasi `picking_list_items.qty_picked_base × product_batches.cost_price_per_base_uom`.

---

## 3. Integrasi Matriks Harga Pelanggan (`/master-data/prices` & `/sales-orders`)
**Commit:** `8d06896`, `17363b8`

### Masalah Sebelumnya
- Form Sales Order (`/sales-orders`) menggunakan harga *hardcoded* (`Rp 96.000` / `Rp 120.000`) pada `getPriceForCustomerCategory()`.
- Halaman Master Harga (`/master-data/prices`) masih memuat data statis `INITIAL_PRICES` sehingga produk baru di DB (seperti `KRD-SNF-60` Snow Flower dan `KRD-KDR-60` King Durian) tidak muncul, serta dropdown produk belum memakai `SearchableSelect`.

### Perubahan Teknis
- **`frontend/src/lib/api.ts`:** Menambahkan `api.prices.getAll()` (`GET /api/v1/prices`) dan `api.prices.setPrice()` (`POST /api/v1/prices`).
- **`frontend/src/app/sales-orders/page.tsx`:** Memuat matriks harga dari tabel `product_customer_prices` ke `priceMap` dan menggunakannya secara otomatis saat memilih pelanggan, mengubah segmen kanal penjualan, atau memilih produk.
- **`frontend/src/app/master-data/prices/page.tsx`:**
  - Memuat daftar produk dan harga langsung dari database (`api.products.getAll()` & `api.prices.getAll()`).
  - Menyimpan perubahan Tambah/Edit harga secara permanen ke tabel `product_customer_prices` untuk 4 kategori (`MT`, `GT`, `HOREKA`, `AGEN`).
  - Mengganti `<select>` pada modal **Tambah Matriks Harga Jual Baru** menjadi komponen `<SearchableSelect />`.

---

## 4. Penyesuaian Kapasitas Reefer Container 20ft & Integrasi `/master-data/freezers`
**Commit:** `e859a10`

- **Database (`freezer_locations`):**
  - Menyesuaikan kapasitas zona `FRZ-A` sesuai spesifikasi fisik **Reefer Container 20 Feet**: total **1.200 Dus (72.000 Pcs)** yang terbagi ke `FRZ-A1`, `FRZ-A2`, dan `FRZ-A3` masing-masing **400 Dus (24.000 Pcs)**.
- **Frontend (`frontend/src/lib/api.ts` & `frontend/src/app/master-data/freezers/page.tsx`):**
  - Memperbaiki route `api.freezers` ke `/api/v1/freezer-locations` (GET, POST, PUT, PATCH status).
  - Mengintegrasikan kapasitas, status aktif, dan aksi Tambah/Edit/Toggle Status rak langsung dengan tabel `freezer_locations` di database.

---

## 5. Penyelarasan Stok Real-Time (`/inventory/stocks`)
**Commit:** `c7d8c32`

- **File:** `frontend/src/app/inventory/stocks/page.tsx`
- **Perbaikan:**
  - Menghapus seluruh data dummy lama (`INITIAL_MIAMI_STOCKS`) dan tombol simulasi lama.
  - Memfilter item stok aktif (`quantityInBaseUom > 0`), menghitung sisa hari kedaluwarsa FEFO menggunakan tanggal berjalan (`new Date()`), dan mengklasifikasikan lokasi `KRN-*` sebagai `Zona Karantina`.
  - Menampilkan **Modal / Pcs** beserta ekuivalen **Modal / Dus** (`unitCostPcs × conversionFactorDus`) dan pembulatan total valuasi persediaan.

---

## 6. Perbaikan Form Edit Draft SO, Tanggal SO/DO, & Pembulatan Rupiah Penuh
**Commit:** `fe8fa3f`, `df4a007`, `db9c6d4`

### A. Preserving Items saat Edit Draft SO (`fe8fa3f`)
- **File:** `frontend/src/app/sales-orders/page.tsx`
- Menambahkan parameter `preserveForm = false` pada `fetchDependencies(preserveForm)` agar saat membuka modal **Edit Draft SO** (`handleOpenEditSo`), daftar item dan pelanggan SO yang sedang diedit tidak tertimpa oleh *initial pre-fill* default.

### B. Input Tanggal SO & Tanggal Kirim DO (`df4a007`)
- **Sales Order:**
  - Menambahkan field `orderDate` pada `CreateSalesOrderDto` (`backend/src/modules/outbound/dto/create-sales-order.dto.ts`), `createSalesOrder` & `updateSalesOrder` (`outbound.service.ts`), serta input `<input type="date" />` **Tanggal SO** di modal form `/sales-orders`.
- **Delivery Order:**
  - Memperbarui `createDeliveryOrder` & `updateDeliveryStatus` (`outbound.controller.ts` & `outbound.service.ts`) agar menerima `departureTime` dan `deliveredAt`.
  - Menambahkan kolom **Tanggal Kirim** dan modal editor **Atur Tanggal Kirim** pada `frontend/src/app/delivery/page.tsx`.

### C. Perhitungan Diskon Eksak & Pembulatan Rupiah Penuh (`db9c6d4`)
- **Root Cause:** Kolom `sales_order_items.subtotal` sebelumnya merupakan *generated column* berbasis `discount_pct` (`NUMERIC(5,2)`), dan diskon `PER_PCS` dikonversi ke persentase sebelum dikalikan kembali ke harga dus sehingga memunculkan selisih sen (desimal) pada faktur & piutang.
- **Perbaikan Skema & Kode:**
  - Menghapus *generated expression* pada `sales_order_items.subtotal` (`ALTER TABLE sales_order_items ALTER COLUMN subtotal DROP EXPRESSION`) dan memperbarui entity `SalesOrderItem` (`sales-order-item.entity.ts`).
  - Pada `createSalesOrder()` & `updateSalesOrder()` (`outbound.service.ts`) serta frontend (`sales-orders/page.tsx`):
    - Jika `discountType === 'PER_PCS'` → dihitung eksak: `orderedQty × conversionFactor × discountPerPcs` (`discountPct` hanya disimpan sebagai info display).
    - Jika `discountType === 'PERCENT'` → dibulatkan ke Rupiah penuh dengan `Math.round(lineGross × (discountPct / 100))`.
    - `updateSalesOrder()` juga melakukan *lookup* `unitPrice` ke `product_customer_prices` jika tidak dikirim dari frontend.
  - Hasilnya, seluruh nominal `subtotal`, `discount_amount`, dan `total_amount` SO selalu berupa **Rupiah bulat tanpa desimal**, sehingga pelunasan piutang bersih menjadi Rp 0 tanpa sisa pembulatan.

---

## 7. Integritas Konfirmasi SO, Picking FEFO, dan Data Delivery
**Pembaruan:** 29 November 2026

### A. Konfirmasi Sales Order yang Persisten
- **File:** `frontend/src/app/sales-orders/page.tsx`
- Tombol **Konfirmasi SO** kini memanggil `PATCH /outbound/so/:id/confirm` melalui `api.outbound.confirmSalesOrder()`.
- Status lokal hanya berubah setelah API berhasil; tombol dikunci selama permintaan berlangsung dan error backend ditampilkan kepada pengguna.
- SO tanpa ID numerik (belum tersimpan di database) tidak dapat dikonfirmasi melalui UI.

### B. Kegagalan Picking Tidak Lagi Ditutupi Fallback
- **File:** `frontend/src/app/picking/page.tsx`
- Penyelesaian picking hanya bergantung pada `api.outbound.completePicking()`. Pembuatan DO fallback dengan SO hard-coded, nomor DO sementara, dan notifikasi sukses palsu telah dihapus.
- Cache Delivery hanya diperbarui setelah backend berhasil menyelesaikan picking dan mengembalikan nomor DO; detail error backend ditampilkan.
- Fallback Picking List contoh dua item dihapus. UI menampilkan data yang tersimpan di backend, termasuk item aktual SO, dan tidak lagi menganggap simulasi lokal sebagai keberhasilan.
- Pemetaan nomor SO dan pelanggan dapat menggunakan relasi Sales Order pada item Picking List jika relasi langsung pada Picking List tidak tersedia.

### C. Relasi SO pada Picking List dan Pesan Stok
- **File:** `backend/src/modules/outbound/outbound.service.ts`
- `findAllPickingLists()` memuat relasi `items.salesOrderItem.salesOrder` beserta pelanggan untuk mendukung pemetaan Picking List.
- Query tersebut dipisahkan dari query Sales Order agar tidak meminta properti relasi yang tidak dimiliki entity `SalesOrderItem`.
- Validasi stok saat penyelesaian picking menampilkan SKU, batch, lokasi, stok tersedia, dan kebutuhan dalam Pcs sehingga penyebab HTTP 400 lebih mudah ditindaklanjuti.

---

## 8. Rekonsiliasi Piutang dan Tampilan Dasbor Finansial
**Pembaruan:** 29 November 2026

### A. Saldo Piutang Dasbor
- **File:** `frontend/src/app/dasbor-finansial/page.tsx`
- Saldo akun piutang pada Trial Balance/Balance Sheet menjadi sumber utama. Saldo nol dianggap nilai valid dan tidak lagi diganti oleh fallback total Sales Order karena operator `||`.
- Jika data ledger tidak tersedia, fallback operasional hanya menjumlahkan SO yang belum dibatalkan dan belum berstatus `PAID`; SO dengan status `PAID` tidak ikut dihitung walaupun API tidak mengirim `paymentStatus`.

### B. Rekonsiliasi Jurnal SO-202611-0005 s.d. SO-202611-0010
- Pemeriksaan ledger menemukan jurnal pembalik terdahulu untuk enam SO tersebut masih aktif, sementara jurnal pembayaran tetap tercatat. Akibatnya akun 1-10300 memiliki saldo kredit Rp15.306.000 meskipun SO telah lunas.
- Setelah persetujuan pengguna, dibuat 12 jurnal koreksi bertipe `ADJUSTMENT_REVERSAL` yang membalik jurnal pembalik terdahulu tanpa menghapus atau mengubah jurnal sumber. Jurnal terkait memulihkan pengakuan penjualan, HPP, dan persediaan.
- Verifikasi setelah koreksi: saldo neto akun 1-10300 Rp0, Trial Balance seimbang, dan Balance Sheet seimbang.
- Koreksi dilakukan sebagai transaksi data pada database aktif; tidak ada perubahan skema database pada pembaruan ini.

---

## 9. Aksi Delivery untuk Transaksi Lunas
**Pembaruan:** 29 November 2026

- **File:** `frontend/src/app/delivery/page.tsx`
- Status pembayaran SO dipetakan ke record Delivery dari relasi `salesOrder`.
- Untuk transaksi berstatus `PAID`, tombol **Input Pembayaran** dan **Ubah Tanggal Kirim** tidak ditampilkan. Handler penyimpanan tanggal juga menolak perubahan jika record yang sedang diedit sudah berstatus lunas.
- Status DO `CANCELLED` tetap ditampilkan sebagai **DIBATALKAN**, dapat difilter, dan tidak menyediakan aksi ubah tanggal.
- Pencetakan Surat Jalan tetap tersedia sebagai akses dokumen transaksi.

---

## 10. Pemuatan Asynchronous dan Paginasi Sisi Server
**Pembaruan:** 29 November 2026

### A. Fondasi Query dan Kontrak Respons
- **File backend:** `backend/src/common/dto/pagination-query.dto.ts`, `backend/src/common/utils/pagination.ts`, dan `backend/src/common/interceptors/transform.interceptor.ts`.
- DTO query memvalidasi `page`, `limit` (maksimum 100), `search`, rentang `startDate`/`endDate`, serta filter yang relevan untuk endpoint tertentu.
- `paginateQuery()` membatasi hasil query TypeORM di database dan mengembalikan metadata `page`, `limit`, `total`, dan `totalPages`. `paginateArray()` tetap tersedia untuk hasil yang masih dihitung di memori.
- Permintaan legacy tanpa `page`/`limit` tetap mengembalikan array agar konsumen API lama tidak berubah. Respons paginasi dinormalisasi menjadi `{ success, data, meta, ...metadata }` oleh interceptor.
- Dukungan query diterapkan pada endpoint list operasional dan akuntansi terkait, termasuk SO, picking list, delivery order, PO, stok, log suhu, opname, retur/karantina, pengeluaran, serta laporan jurnal, buku besar, mutasi stok, dan penjualan. Implementasi paginasi belum merata pada seluruh tabel UI.

### B. Laporan Penjualan (`/reports/sales`)
- **File backend:** `backend/src/modules/accounting/reports.service.ts`; **frontend:** `frontend/src/app/reports/sales/page.tsx`.
- Frontend memuat data master produk/pelanggan terpisah dari konten laporan. Perubahan rentang tanggal, produk, pelanggan, halaman, ukuran halaman, atau kata kunci memicu permintaan API baru; kata kunci di-debounce 300 ms.
- `GET /api/v1/accounting/reports/sales` menerima filter tanggal, produk, pelanggan, pencarian, `page`, dan `limit`. Pencarian mencakup nomor SO, nama pelanggan, SKU, dan nama produk.
- Baris detail diambil langsung dari query database dengan batas halaman. Metadata total, KPI, rekap pelanggan, dan rekap produk dihitung terhadap seluruh hasil filter, bukan hanya baris halaman aktif.
- Bagian laporan menampilkan status pemuatan dan pesan error. Ekspor CSV/PDF mengambil seluruh halaman hasil terfilter agar paginasi layar tidak memotong dokumen ekspor.

### C. Halaman yang Menggunakan Paginasi di Antarmuka
- `/sales-orders`, `/inbound/po`, `/picking`, `/delivery`, `/inventory/stocks`, `/inventory/temperature-logs`, dan `/reports/sales` menggunakan metadata server untuk navigasi halaman.
- Pencarian/filter yang tersedia dikirim sebagai parameter query API. Stok menggunakan ringkasan seluruh hasil terfilter untuk KPI; log suhu mengirim ID lokasi freezer dan rentang tanggal.
- Halaman laporan lain, retur/disposisi, monitoring suhu, breakdown, dan tabel detail opname masih memerlukan integrasi UI atau validasi lanjutan sebelum cakupannya dapat dianggap selesai.

### D. Verifikasi
- `backend`: `npm run build` lulus; Jest helper paginasi lulus (3 tes).
- `frontend`: `npx tsc --noEmit` dan `npm run build` lulus.
- Pemeriksaan endpoint saat runtime belum dilakukan pada pembaruan ini; browser pengujian sebelumnya mengembalikan `ERR_CONNECTION_REFUSED`, sehingga konektivitas API/database perlu diverifikasi saat layanan berjalan.

---

## 11. Indikator Validasi Sesi Login
**Pembaruan:** 29 November 2026

- Saat sesi sedang diperiksa, layar teks penuh diganti dengan placeholder header, skeleton konten, dan garis progress indeterminate setebal 2 px tepat di bawah header.
- Konten halaman dan navigasi aplikasi tetap tidak dirender sampai validasi sesi berhasil, sehingga konten terlindungi tidak tampil sebelum autentikasi terkonfirmasi. Sesi tidak dianggap valid hanya berdasarkan data profil yang tersimpan di browser.
- Indikator menyediakan label aksesibilitas dan animasi skeleton/progress menghormati preferensi `prefers-reduced-motion`.
- Jika sesi tidak ada atau gagal divalidasi, alur redirect ke `/login` tetap sama.

---

## 12. Laporan Inbound, SKU per Customer, dan Ekspor Stok
**Pembaruan:** 06 Desember 2026

### A. Rekap PO dibandingkan Penerimaan (`/inbound/report`)
- Menambahkan `GET /api/v1/inbound/reports/po-item-summary` untuk merangkum kuantitas yang dipesan, diterima, dan belum diterima berdasarkan tanggal PO, supplier, produk/SKU, dan UOM.
- Parameter tanggal menerima format `YYYY-MM-DD`; rentang terbalik dan ID supplier tidak valid ditolak. PO berstatus `DRAFT` atau `CANCELLED` tidak dimasukkan.
- Halaman laporan mendukung filter supplier, tanggal PO, dan pencarian SKU/nama produk. Ringkasan kuantitas, PDF, dan Excel mengikuti hasil filter item yang sedang dipilih.

### B. Penjualan Produk per SKU per Customer (`/reports/sales`)
- Respons laporan penjualan menambahkan `salesByCustomerProduct`, yang merangkum setiap pasangan customer dan produk: jumlah SO, kuantitas Dus, kuantitas Pcs, dan nilai penjualan.
- Rekap mengikuti filter laporan; aksi **Lihat transaksi** menerapkan filter customer dan produk untuk menampilkan baris SO pembentuk total.

### C. Rekonsiliasi Mutasi Stok (`/reports/stock-mutation`)
- Pengelompokan transaksi stok diperinci berdasarkan produk, batch, dan lokasi, agar transfer antar lokasi tidak dihitung sebagai satu saldo gabungan.
- Perhitungan arus mencakup penerimaan PO, bonus supplier, retur masuk, picking/outbound, transfer, penyesuaian/opname, pemusnahan, dan klaim supplier.
- Saldo akhir memakai kuantitas pada `inventory_stocks`; saldo awal diturunkan dari saldo akhir ditambah arus keluar dikurangi arus masuk. Kuantitas Dus menggunakan faktor UOM DUS produk, bukan faktor default tetap.
- Ekspor CSV dan Excel tersedia pada halaman mutasi stok dan menggunakan hasil pencarian yang sedang ditampilkan.

### D. Ekspor Stok Real-Time (`/inventory/stocks`)
- Menambahkan cetak PDF dan ekspor Excel untuk seluruh halaman hasil filter aktif, bukan hanya baris pada halaman tabel yang terlihat.
- Filter pencarian, zona/lokasi, dan rentang kedaluwarsa diterapkan pada data ekspor. Kuantitas mengikuti mode UOM yang dipilih, dengan informasi stok dasar dan valuasi persediaan.

### E. Konversi UOM pada Picking (`/picking`)
- Jumlah yang diminta dihitung dari kuantitas base UOM dibagi faktor konversi UOM pada baris SO. Tampilan tidak lagi mengasumsikan 60 Pcs per Dus atau mengganti kuantitas kosong dengan jumlah contoh.
- Endpoint Picking List memuat relasi UOM pada item SO agar UI dapat membaca nama satuan dan faktor konversinya.

### F. Ringkasan Piutang dan Workspace
- Respons halaman piutang menyertakan agregat total tagihan, piutang berjalan, SO lunas, dan piutang lewat jatuh tempo.
- Repository menggunakan npm workspaces untuk `backend` dan `frontend`; dependency `exceljs` digunakan pada ekspor XLSX. Instalasi dependency dilakukan dari direktori root.

---

## 13. Ringkasan Eksekutif Pemilik/Pemodal & Bukti Pembayaran Kas Keluar (BKK)
**Pembaruan:** 06–14 Desember 2026

### A. Ringkasan Eksekutif Bulanan (`/reports/executive-summary`)
- **Backend:** Menambahkan `GET /api/v1/accounting/reports/executive-summary?month=YYYY-MM` pada `AccountingReportsController` & `AccountingReportsService` untuk mengkonsolidasikan Laba Rugi periode terpilih, Neraca s.d. akhir periode, tren keuangan 6 bulan, PO & penerimaan, penjualan harian/segmen/produk terlaris, posisi hutang/piutang/pinjaman aktif, serta posisi stok global akhir periode dalam satuan `Dus` dan `Pcs`.
- **Frontend & PDF:** Halaman `/reports/executive-summary` menampilkan 4 grafik interaktif (`Recharts`), tabel konsolidasi lengkap, serta fungsi cetak PDF multi-halaman `generateExecutiveSummaryPdf()` pada `frontend/src/lib/pdf-generator.ts` (lengkap dengan grafik vektor tren 6 bulan dan blok tanda tangan pemilik/pemodal).

### B. Reklasifikasi Biaya Setup Awal & Aset (Database)
- Menambahkan akun COA `1-10700` (**Sewa Dibayar Dimuka**) dan kategori `EXP-PREPAID-RENT` serta `EXP-AST-INTANGIBLE` (`1-20600`).
- Mereklasifikasi 6 transaksi pendirian awal (`BKK-202611-0001`, `0002`, `0003`, `0004`, `0007`, `0008`) ke akun Aset Tetap / Aset Tak Berwujud / Sewa Dibayar Dimuka sehingga Laba Rugi operasional mencerminkan performa bisnis berjalan.

### C. Wajib Lampiran Bukti Pembayaran pada Kas Keluar (`/accounting/expenses`)
- **Skema & Entity:** Menambahkan tabel `operational_expense_attachments` (`backend/migrations/20261214_expense_attachments.sql`) dan entity `OperationalExpenseAttachment` yang didaftarkan pada `AccountingModule` dan `AppModule`.
- **Validasi & Penamaan File Otomatis (`expenses.controller.ts` & `expenses.service.ts`):**
  - `POST /api/v1/accounting/expenses` menerima `multipart/form-data` (`attachments`, maks. 10 file @ 10 MB) dan mewajibkan minimal 1 bukti pembayaran untuk transaksi BKK baru.
  - Identifikasi tipe otomatis berbasis *magic bytes* (`PDF` untuk `%PDF-`, `IMAGE` untuk `PNG`/`JPG`/`JPEG`); format selain itu ditolak.
  - Penamaan file tersimpan otomatis mengikuti nomor BKK: `<Nomor_BKK>.<ext>` (jika 1 file) atau `<Nomor_BKK>-<running_number>.<ext>` (jika lebih dari 1 file) ke direktori persisten `uploads/expenses` (volume Docker `uploads_data`).
- **Preview Sesuai Tipe (`expenses/page.tsx`):** Menambahkan endpoint terproteksi JWT `GET /api/v1/accounting/expenses/attachments/:attachmentId/file`, tombol `Bukti (N)` per baris BKK, serta modal preview yang merender `<iframe>` untuk PDF dan `<img>` untuk gambar beserta tombol Unduh & Tab Baru.

---

## 14. Laporan Daftar Penjualan per Customer (`/sales-orders`)
**Commit:** `1cc2a00`

- **Backend (`backend/src/common/dto/pagination-query.dto.ts`, `outbound.controller.ts`, `outbound.service.ts`):**
  - Menambahkan filter `startDate`, `endDate`, dan `customerId` pada query daftar Sales Order (`GET /api/v1/outbound/so`) untuk mendukung penarikan laporan penjualan berbasis rentang tanggal dan pelanggan tertentu.
- **Frontend (`frontend/src/app/sales-orders/page.tsx`, `frontend/src/lib/pdf-generator.ts`):**
  - Menambahkan modal **Laporan Daftar Penjualan per Customer** pada halaman `/sales-orders` dengan filter pelanggan, rentang tanggal, opsi **Sertakan Draf**, ringkasan KPI (Jumlah Customer, Total SO, Nilai Bruto, Total Diskon, Total Netto), serta tab **Rekap per Customer** dan **Daftar Rincian SO**.
  - Mendukung ekspor **Excel** (`exceljs`) dan cetak **PDF** (`generateCustomerSalesReportPdf()`).

---

## 15. Pembayaran Piutang Sebagian / Cicilan (`PARTIAL`) (`/accounting/receivable`)
**Pembaruan:** 14 Desember 2026

- **Skema & Entity (`backend/migrations/20261214_customer_payments.sql`, `customer-payment.entity.ts`, `sales-order.entity.ts`):**
  - Menambahkan kolom `paid_amount` dan `payment_status` (`UNPAID` | `PARTIAL` | `PAID`) pada tabel `sales_orders`, serta tabel riwayat cicilan `customer_payments` (`so_id`, `payment_number`, `payment_date`, `amount`, `payment_method`, `bank_account_code`, `reference_no`, `notes`, `journal_entry_id`).
  - Mendaftarkan `CustomerPayment` di `AppModule` dan `OutboundModule`.
- **Backend (`backend/src/modules/outbound/outbound.service.ts`):**
  - `recordPayment()` mendukung pembayaran sebagian maupun pelunasan bertahap terhadap sisa piutang (`total_amount - paid_amount`), mencatat riwayat di `customer_payments`, memperbarui `paid_amount` dan `payment_status` (`PARTIAL` jika belum lunas, `PAID` jika sudah lunas), serta menerbitkan jurnal otomatis per pembayaran (`Debit Kas/Bank` vs `Kredit 1-10300 Piutang Usaha`).
  - `getReceivables()` menghitung sisa piutang aktual per SO berdasarkan `total_amount - paid_amount`.
- **Frontend (`frontend/src/app/accounting/receivable/page.tsx`, `frontend/src/app/dasbor-finansial/page.tsx`):**
  - Halaman Piutang menampilkan kolom/status cicilan (`PARTIAL`/`PAID`), sisa tagihan, riwayat pembayaran per SO, serta form input nominal pembayaran parsial.
  - Dasbor Finansial menghitung sisa piutang operasional menggunakan `totalAmount - paidAmount` untuk SO yang belum lunas.

---

## 16. Paginasi Server-Side & Perbaikan Summary Buku Besar (`/reports/general-ledger`)
**Pembaruan:** 14 Desember 2026

- **Backend (`backend/src/modules/accounting/reports.service.ts`):**
  - `getGeneralLedger()` mendukung paginasi server-side (`page`, `limit`, `search`, `startDate`, `endDate`) sekaligus tetap menghitung `openingBalance`, `totalDebit`, `totalCredit`, `totalTransactions`, `endingBalance`, dan `runningBalance` secara akurat di seluruh rentang transaksi.
- **Frontend (`frontend/src/lib/api.ts`, `frontend/src/app/reports/general-ledger/page.tsx`):**
  - Memperbarui `PaginatedResult<T>` dan `getPaginated<T>()` pada `api.ts` agar meneruskan properti root Buku Besar (`account`, `openingBalance`, `totalDebit`, `totalCredit`, `totalTransactions`, `endingBalance`) sehingga ringkasan total tidak lagi terbaca `0`.
  - Memperbarui halaman `/reports/general-ledger` dengan kontrol paginasi server-side, pencarian/filter tanggal, dan perbaikan kontras baris footer `<tfoot>` (`bg-slate-100 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100`) agar terbaca jelas di mode terang maupun gelap.

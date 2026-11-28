# Dokumentasi Perubahan Teknis: Operasional Gudang, Harga Jual, Sales Order & Sinkronisasi Akuntansi

**Tanggal Pembaruan:** 28 November 2026  
**Cakupan Commit:** `4a24b2f` – `db9c6d4`  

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

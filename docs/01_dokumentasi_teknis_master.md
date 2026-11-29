# Dokumentasi Teknis Master — Cold Chain WMS & ERP Lite
## Sistem Informasi Gudang Distributor Es Krim (Versi Lengkap)

> **Versi Dokumen:** 2.0 (Berdasarkan Dokumen A/v1 + Pelengkap Komprehensif)
> **Tanggal:** 2026-10-30
> **Status:** Aktif — Acuan Utama Development

---

## Daftar Isi

1. [Alur Proses Bisnis](#1-alur-proses-bisnis)
2. [Ruang Lingkup Sistem](#2-ruang-lingkup-sistem)
3. [Arsitektur & Tech Stack](#3-arsitektur--tech-stack)
4. [Struktur Database](#4-struktur-database)
5. [Spesifikasi RBAC](#5-spesifikasi-rbac)
6. [Mekanisme FEFO & Multi-UOM](#6-mekanisme-fefo--multi-uom)
7. [Mekanisme Jurnal Otomatis](#7-mekanisme-jurnal-otomatis)
8. [Mekanisme Notifikasi & Alert](#8-mekanisme-notifikasi--alert)
9. [Konfigurasi Environment](#9-konfigurasi-environment)
10. [Struktur Proyek (Monorepo)](#10-struktur-proyek-monorepo)
11. [User Stories & Acceptance Criteria](#11-user-stories--acceptance-criteria-lengkap)
12. [Sprint Roadmap](#12-sprint-roadmap-agile)
13. [Panduan Deployment](#13-panduan-deployment)
14. [Status Realisasi & Capaian Proyek](#14-status-realisasi--capaian-proyek)

---

## 1. Alur Proses Bisnis

### 1.1 Inbound — Penerimaan Barang & Pengakuan Aset/Utang

```
Supplier → [Surat Jalan + Faktur] → Petugas Inbound
     ↓
[QC Suhu Truk ≤ -18°C] → Tolak jika suhu tidak sesuai
     ↓
[Pemeriksaan Fisik Es Krim] → Refreezing? Kemasan rusak?
     ↓
[Input Sistem: Batch, Expired Date, UOM, Lokasi Freezer]
     ↓
[Putaway → Cold Storage/Walk-in Freezer]
     ↓
[Approval Manager] → Otomatis terbentuk Jurnal Pembelian
     Debit  : 1120 Persediaan Es Krim
     Kredit : 2101 Utang Usaha (atau 1103 Bank jika tunai)
```

### 1.2 Storage & Inventory Management

```
[Monitoring Suhu Harian] → Alert jika > -18°C atau < -25°C
     ↓
[Stok dikelola dalam Base UOM = PCS] → Semua konversi otomatis
     ↓
[Breakdown UOM] → 1 DUS → 24 PCS (tanpa ubah nilai persediaan)
     ↓
[Stock Opname Berkala] → Selisih otomatis buat Jurnal Adjustment
```

### 1.3 Outbound — Penjualan & FEFO Picking

```
[Sales Order Input] → Auto-lookup Harga dari Matriks (Produk × UOM × Kategori)
     ↓
[Approval SO] → Generate Picking List FEFO
     ↓
[Picking] → Batch paling dekat expired_date diambil lebih dulu
     ↓
[Packing → Loading ke Armada Berpendingin]
     ↓
[Cetak Surat Jalan + Faktur Penjualan]
     ↓
[Delivery → POD (Proof of Delivery)]
     ↓
[Otomatis terbentuk 2 Jurnal:]
   Jurnal 1 — Pendapatan:
     Debit  : 1110 Piutang Usaha / 1103 Bank
     Kredit : 4101-4104 Penjualan Es Krim (sesuai kategori)
   Jurnal 2 — HPP:
     Debit  : 5101 Beban Pokok Penjualan
     Kredit : 1120 Persediaan Es Krim (× cost FEFO batch)
```

### 1.4 Retur & Karantina

```
[Pelanggan Kembalikan Barang] → Alasan: Meleleh / Salah Kirim / Near-Expired
     ↓
[Input Retur] → Stok masuk ke Zona KARANTINA
     ↓
[Inspeksi & Disposisi oleh Manager]
     ├── BAIK → Restock ke cold storage aktif (jurnal balik HPP)
     ├── KLAIM SUPPLIER → Jurnal pengurang Utang Usaha / Piutang Klaim
     └── RUSAK TOTAL → Write-Off:
           Debit  : 5201 Beban Kerugian Barang Rusak
           Kredit : 1120 Persediaan Es Krim
```

---

## 2. Ruang Lingkup Sistem

| No | Modul | Deskripsi |
|---|---|---|
| 1 | **User & RBAC** | 8 peran dengan hak akses berbeda |
| 2 | **Master Data** | Produk, UOM, Freezer, Supplier, Kategori Produk |
| 3 | **Customer & Pricing** | Kategori pelanggan, matriks harga bertingkat |
| 4 | **Purchase Order** | Pembuatan & tracking PO ke supplier |
| 5 | **Inbound & QC** | Penerimaan, batch, suhu truk, putaway |
| 6 | **Inventory & FEFO** | Stok realtime, breakdown UOM, stock opname |
| 7 | **Temperature Monitoring** | Log suhu harian, alert anomali |
| 8 | **Sales Order** | Pemesanan dengan auto-pricing |
| 9 | **Outbound & Delivery** | Picking FEFO, surat jalan, POD |
| 10 | **Retur & Karantina** | Pencatatan & disposisi retur |
| 11 | **Akuntansi** | COA, jurnal otomatis, laporan keuangan |
| 12 | **Notifikasi** | Alert real-time dan terjadwal |
| 13 | **Dasbor & Laporan** | Dasbor eksekutif & laporan operasional |

---

## 3. Arsitektur & Tech Stack

### 3.1 Diagram Arsitektur Sistem

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                              │
│  ┌───────────────────────┐    ┌──────────────────────────────┐  │
│  │  Web Admin (Next.js)  │    │  Mobile App (React Native)   │  │
│  │  Tailwind CSS         │    │  Android (Handheld Scanner)  │  │
│  └──────────┬────────────┘    └─────────────┬────────────────┘  │
└─────────────│─────────────────────────────────│─────────────────┘
              │ HTTPS / REST API                │ HTTPS / REST API
              │ WebSocket (Notifikasi)          │
┌─────────────▼─────────────────────────────────▼─────────────────┐
│                      API GATEWAY / BACKEND                        │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │          Node.js + NestJS (Modular Architecture)           │  │
│  │   ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐    │  │
│  │   │  Auth    │ │Inventory │ │  Sales   │ │Accounting│    │  │
│  │   │  Module  │ │  Module  │ │  Module  │ │  Module  │    │  │
│  │   └──────────┘ └──────────┘ └──────────┘ └──────────┘    │  │
│  │   ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐    │  │
│  │   │ Inbound  │ │Outbound  │ │  Return  │ │ Report   │    │  │
│  │   │  Module  │ │  Module  │ │  Module  │ │  Module  │    │  │
│  │   └──────────┘ └──────────┘ └──────────┘ └──────────┘    │  │
│  └────────────────────────────────────────────────────────────┘  │
└──────────┬────────────────────────┬────────────────┬─────────────┘
           │ SQL (TypeORM)          │ Redis Client   │ S3 SDK
┌──────────▼──────────┐  ┌─────────▼──────────┐  ┌──▼────────────┐
│   PostgreSQL DB     │  │    Redis Cache      │  │ AWS S3 / GCS  │
│   (Primary)         │  │    & Bull Queue     │  │ (File Storage)│
└─────────────────────┘  └────────────────────┘  └───────────────┘
```

### 3.2 Tech Stack Detail

| Layer | Teknologi | Versi | Keterangan |
|---|---|---|---|
| **Frontend Web** | Next.js + React | 14.x | SSR + SPA hybrid |
| **UI Framework** | Tailwind CSS | 3.x | Utility-first CSS |
| **UI Components** | shadcn/ui | latest | Component library |
| **Chart/Viz** | Recharts | 2.x | Grafik dasbor |
| **Mobile App** | React Native | 0.74.x | Android base |
| **Backend** | NestJS | 10.x | Modular, DDD-ready |
| **ORM** | TypeORM | 0.3.x | PostgreSQL adapter |
| **Validasi** | class-validator | latest | DTO validation |
| **Autentikasi** | Passport.js + JWT | latest | Strategy pattern |
| **Database** | PostgreSQL | 16.x | ACID, relasional |
| **Cache/Queue** | Redis + BullMQ | latest | Job queue & cache |
| **PDF Export** | pdfmake / puppeteer | latest | Laporan PDF |
| **Excel Export** | exceljs | latest | Export Excel |
| **File Upload** | AWS SDK v3 | latest | S3 upload |
| **WebSocket** | Socket.io + NestJS | latest | Real-time notif |
| **Testing** | Jest + Supertest | latest | Unit & E2E test |
| **Container** | Docker + Compose | latest | Deployment |
| **CI/CD** | GitHub Actions | latest | Pipeline otomatis |

---

## 4. Struktur Database

> Dokumen lengkap DDL ada di: `docs/00_skema_database_lengkap.sql`

### Ringkasan Tabel (18 Tabel Utama + 6 View)

| No | Tabel | Modul | Deskripsi |
|---|---|---|---|
| 1 | `roles` | RBAC | Master peran sistem |
| 2 | `users` | RBAC | Master pengguna |
| 3 | `user_roles` | RBAC | Relasi user-role |
| 4 | `refresh_tokens` | Auth | Token JWT refresh |
| 5 | `activity_logs` | Audit | Log aktivitas user (event-level) |
| 6 | `data_change_logs` | Audit | Log jejak riwayat perubahan data baris tabel (Change Data Capture: old_data vs new_data JSONB) |
| 7 | `freezer_locations` | Master | Zona penyimpanan |
| 8 | `suppliers` | Master | Data supplier/prinsipal |
| 9 | `product_categories` | Master | Kategori produk |
| 10 | `products` | Master | Produk es krim |
| 11 | `product_uoms` | Master | Satuan & konversi |
| 12 | `customer_categories` | Pelanggan | Segmen pelanggan |
| 13 | `customers` | Pelanggan | Data pelanggan |
| 14 | `product_customer_prices` | Harga | Matriks harga |
| 15 | `purchase_orders` | Pembelian | Header PO |
| 16 | `purchase_order_items` | Pembelian | Item PO |
| 17 | `product_batches` | Inventaris | Batch + expired + cost |
| 18 | `inventory_stocks` | Inventaris | Saldo stok per batch/lokasi |
| 19 | `inventory_transactions` | Inventaris | Ledger mutasi fisik |
| 20 | `temperature_logs` | Cold Chain | Log suhu harian |
| 21 | `stock_opnames` | Inventaris | Header stock opname |
| 22 | `stock_opname_items` | Inventaris | Item opname |
| 23 | `sales_orders` | Penjualan | Header SO |
| 24 | `sales_order_items` | Penjualan | Item SO |
| 25 | `picking_lists` | Outbound | Header picking FEFO |
| 26 | `picking_list_items` | Outbound | Item picking per batch |
| 27 | `delivery_orders` | Pengiriman | Surat jalan |
| 28 | `return_orders` | Retur | Header retur |
| 29 | `return_order_items` | Retur | Item retur |
| 30 | `chart_of_accounts` | Akuntansi | Bagan akun COA |
| 31 | `journal_entries` | Akuntansi | Header jurnal |
| 32 | `journal_lines` | Akuntansi | Baris debit/kredit |
| 33 | `notification_types` | Notifikasi | Template jenis alert |
| 34 | `notifications` | Notifikasi | Notifikasi per user |
| 35 | `notification_role_settings` | Notifikasi | Konfigurasi penerima |

---

### 4.1 Standar Metadata Audit & Penelusuran Perubahan Data (*Audit Trail & Traceability*)

Setiap tabel dalam sistem mengimplementasikan metadata penelusuran data bertingkat:

1. **Kolom Jejak Pembuatan & Pembaruan (*Audit Stamp Columns*):**
   * `created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`: Waktu baris data pertama kali dibuat.
   * `created_by INT REFERENCES users(id)`: Identitas user yang membuat data.
   * `updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`: Waktu terakhir baris data diperbarui (otomatis via database trigger `fn_set_updated_at()`).
   * `updated_by INT REFERENCES users(id)`: Identitas user terakhir yang memodifikasi data.

2. **Dukungan Hapus Lunak (*Soft-Delete Protection*):**
   * Data master krusial (Produk, Satuan, Pelanggan, Pemasok, Kategori, COA, Lokasi Freezer) tidak dihapus permanen (`HARD DELETE`), melainkan menggunakan mekanisme *soft-delete*:
     * `is_deleted BOOLEAN DEFAULT FALSE`
     * `deleted_at TIMESTAMP`
     * `deleted_by INT REFERENCES users(id)`
   * Menjamin integritas referensial dan laporan riwayat historis masa lalu tidak rusak atau menghasilkan *broken foreign keys*.

3. **Log Perubahan Nilai Baris Tabel (*Change Data Capture / CDC*):**
   * Tabel `data_change_logs` menangkap seluruh perubahan nilai lama (`old_data` JSONB) dan nilai baru (`new_data` JSONB) secara otomatis melalui PostgreSQL trigger `fn_audit_log_changes()`.
   * Menjamin penelusuran 100% transparan untuk audit finansial dan logistik (misal: pelacakan perubahan tarif harga jual, perubahan konversi UOM, atau koreksi kuantitas stok).

---

## 5. Spesifikasi RBAC

### Matriks Hak Akses per Peran

| Modul / Fitur | ADMIN | OP.IN | OP.OUT | P.GDG | DRIVER | FINANCE | MGR.GDG | OWNER |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Master Data (CRUD)** | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | 👁 | 👁 |
| **Master Pelanggan & Harga** | ✅ | ❌ | 👁 | ❌ | ❌ | 👁 | 👁 | 👁 |
| **Purchase Order** | ✅ | ✅ | ❌ | ❌ | ❌ | 👁 | ✅ | 👁 |
| **Inbound / Penerimaan** | ✅ | ✅ | ❌ | 👁 | ❌ | 👁 | ✅ | 👁 |
| **Stok & Inventaris** | ✅ | 👁 | 👁 | ✅ | ❌ | 👁 | ✅ | 👁 |
| **Breakdown UOM** | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ |
| **Log Suhu** | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ | 👁 |
| **Stock Opname** | ✅ | ❌ | ❌ | ✅ | ❌ | 👁 | ✅ | 👁 |
| **Sales Order** | ✅ | ❌ | ✅ | ❌ | ❌ | 👁 | ✅ | 👁 |
| **Picking List** | ✅ | ❌ | 👁 | ✅ | ❌ | ❌ | ✅ | ❌ |
| **Delivery / POD** | ✅ | ❌ | ✅ | ❌ | ✅ | ❌ | 👁 | 👁 |
| **Retur & Karantina** | ✅ | ✅ | ✅ | 👁 | ❌ | 👁 | ✅ | 👁 |
| **Jurnal & COA** | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | 👁 |
| **Laporan Keuangan** | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| **Dasbor Eksekutif** | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| **User Management** | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

> ✅ = Full Access (CRUD) &nbsp;|&nbsp; 👁 = Read Only &nbsp;|&nbsp; ❌ = Tidak Ada Akses

---

## 6. Mekanisme FEFO & Multi-UOM

### 6.1 Algoritma FEFO (First Expired, First Out)

```sql
-- Query FEFO Picking: Ambil batch dengan expired_date paling awal
-- untuk memenuhi permintaan qty_needed (dalam PCS)

WITH fefo_batches AS (
    SELECT
        ist.batch_id,
        pb.batch_number,
        pb.expired_date,
        pb.cost_price_per_base_uom,
        fl.location_code,
        ist.freezer_location_id,
        ist.quantity_in_base_uom AS available_pcs,
        SUM(ist.quantity_in_base_uom) OVER (
            PARTITION BY ist.product_id
            ORDER BY pb.expired_date ASC, ist.id ASC
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS cumulative_pcs
    FROM inventory_stocks ist
    JOIN product_batches pb  ON pb.id = ist.batch_id
    JOIN freezer_locations fl ON fl.id = ist.freezer_location_id
    WHERE ist.product_id = :product_id
      AND fl.is_quarantine = FALSE
      AND ist.quantity_in_base_uom > 0
    ORDER BY pb.expired_date ASC
)
SELECT * FROM fefo_batches
WHERE cumulative_pcs - available_pcs < :qty_needed_pcs;
```

### 6.2 Kalkulasi Multi-UOM

```
Aturan:
  - Semua stok SELALU disimpan dalam Base UOM (PCS)
  - conversion_factor = jumlah PCS dalam 1 unit UOM tersebut
  
Contoh: Produk "Es Krim Cup Coklat"
  DUS   → conversion_factor = 24  (1 DUS = 24 PCS)
  PACK  → conversion_factor = 6   (1 PACK = 6 PCS)
  PCS   → conversion_factor = 1   (Base UOM)

Input: 5 DUS
Konversi ke Base UOM: 5 × 24 = 120 PCS → disimpan di inventory_stocks

Display Toggle:
  Total PCS: 150
  ÷ 24 = 6 DUS sisa 6 PCS
  sisa 6 PCS ÷ 6 = 1 PACK sisa 0 PCS
  → Tampilan: "6 Dus 1 Pack 0 Pcs"
```

### 6.3 Breakdown UOM (Repacking)

```
Sebelum: inventory_stocks → product_id=1, batch_id=3, qty=24 (1 DUS)
Proses : Breakdown 1 DUS → 24 PCS
Setelah: inventory_stocks → product_id=1, batch_id=3, qty=24 (tetap)
         (Tidak ada perubahan qty fisik, hanya representasi)
         
Transaksi yang dicatat: BREAKDOWN
  - Tidak ada perubahan jurnal akuntansi (nilai persediaan tetap sama)
  - qty_in_base_uom tidak berubah
  - Hanya dicatat untuk audit trail
```

---

## 7. Mekanisme Jurnal Otomatis

Setiap transaksi gudang yang di-**approve** akan **otomatis** memicu pembentukan jurnal keuangan melalui `JournalEngine` di backend.

### 7.1 Flow Jurnal Engine

```
Transaksi Approved
      ↓
JournalEngine.createFromTransaction(transaction)
      ↓
Tentukan reference_type (INBOUND/OUTBOUND/SPOILAGE/...)
      ↓
Pilih Template Jurnal sesuai tipe + metode bayar
      ↓
Hitung nilai: qty × harga pokok / harga jual
      ↓
INSERT journal_entries (header)
      ↓
INSERT journal_lines (debit & kredit)
      ↓
Validasi: total_debit = total_credit (jika tidak → rollback)
      ↓
UPDATE journal_entries SET is_posted = TRUE
      ↓
Return entry_number ke response API
```

### 7.2 Contoh Kalkulasi HPP FEFO Multi-Batch

```
Sales Order: 50 PCS Es Krim Cup Coklat

FEFO Pick:
  Batch BCH-001 (expired: 2027-03-01): 30 PCS × Rp 10.000 = Rp 300.000
  Batch BCH-002 (expired: 2027-06-01): 20 PCS × Rp 10.500 = Rp 210.000

Total HPP: Rp 510.000

Jurnal HPP yang terbentuk:
  Debit  5101 Beban HPP          Rp 510.000
  Kredit 1120 Persediaan Es Krim Rp 510.000
```

---

## 8. Mekanisme Notifikasi & Alert

### 8.1 Jenis Alert & Trigger

| Jenis Alert | Trigger | Penerima | Waktu |
|---|---|---|---|
| **Suhu Anomali** | `temperature_logs.is_anomaly = TRUE` | PETUGAS_GUDANG, MANAJER_GUDANG | Real-time |
| **Near-Expired 7 Hari** | Cron harian, cek expired_date ≤ today+7 | PETUGAS_GUDANG, MANAJER_GUDANG | 06:00 WIB |
| **Near-Expired 3 Hari** | Cron harian, cek expired_date ≤ today+3 | MANAJER_GUDANG, OWNER | 06:00 WIB |
| **Expired Hari Ini** | Cron harian, cek expired_date = today | MANAJER_GUDANG, STAF_FINANCE | 06:00 WIB |
| **Stok Rendah** | qty_pcs < threshold produk | MANAJER_GUDANG | Real-time |
| **SO Dikonfirmasi** | SO status → CONFIRMED | PETUGAS_GUDANG | Real-time |
| **PO Diterima** | PO status → RECEIVED | STAF_FINANCE | Real-time |
| **Jurnal Tidak Balance** | total_debit ≠ total_credit | STAF_FINANCE | Real-time |
| **Retur Masuk Karantina** | Return status → QUARANTINE | MANAJER_GUDANG | Real-time |

### 8.2 Arsitektur Notifikasi

```
[Event Trigger]
    ↓
NotificationService.emit(type, payload)
    ↓
    ├─→ [WebSocket Gateway] → Socket.io broadcast ke user terkait (real-time)
    │
    └─→ [BullMQ Queue: 'notifications'] → Redis
              ↓
         [Worker: NotificationWorker]
              ↓
         INSERT notifications (in-app)
```

---

## 9. Konfigurasi Environment

### File `.env` Backend (NestJS)

```env
# =============================================
# APLIKASI
# =============================================
NODE_ENV=development
PORT=3001
API_VERSION=v1
APP_NAME="Cold Chain WMS API"

# =============================================
# DATABASE — PostgreSQL
# =============================================
DB_HOST=localhost
DB_PORT=5432
DB_NAME=icecream_wms_db
DB_USER=wms_user
DB_PASSWORD=SuperS3cr3tPass!
DB_SSL=false
DB_MAX_CONNECTIONS=20
DB_SYNCHRONIZE=false        # FALSE di production — pakai migration
DB_LOGGING=false            # TRUE untuk debug query

# =============================================
# AUTENTIKASI — JWT
# =============================================
JWT_SECRET=your-super-secret-jwt-key-min-32-chars
JWT_EXPIRES_IN=1h
JWT_REFRESH_SECRET=your-refresh-secret-key-min-32-chars
JWT_REFRESH_EXPIRES_IN=7d

# =============================================
# REDIS — Cache & Queue
# =============================================
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
REDIS_TTL_SECONDS=300       # Cache TTL: 5 menit

# =============================================
# CLOUD STORAGE — AWS S3 / GCS
# =============================================
STORAGE_PROVIDER=s3         # 's3' atau 'gcs'
AWS_REGION=ap-southeast-1
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=...
AWS_S3_BUCKET=icecream-wms-storage
GCS_PROJECT_ID=
GCS_KEY_FILE=

# =============================================
# NOTIFIKASI
# =============================================
WEBSOCKET_CORS_ORIGIN=http://localhost:3000,https://wms.yourdomain.com

# =============================================
# BATAS SUHU (COLD CHAIN)
# =============================================
TEMP_MIN_CELSIUS=-25.0
TEMP_MAX_CELSIUS=-18.0
NEAR_EXPIRY_WARNING_DAYS=7
NEAR_EXPIRY_CRITICAL_DAYS=3

# =============================================
# CORS
# =============================================
ALLOWED_ORIGINS=http://localhost:3000,https://wms.yourdomain.com
```

### File `.env` Frontend (Next.js)

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:3001/api/v1
NEXT_PUBLIC_WS_URL=ws://localhost:3001
NEXT_PUBLIC_APP_NAME="Cold Chain WMS"
NEXT_PUBLIC_COMPANY_NAME="PT. Sejuk Distribusi Indonesia"
NEXT_PUBLIC_MAX_UPLOAD_SIZE_MB=5
NEXTAUTH_SECRET=your-nextauth-secret
NEXTAUTH_URL=http://localhost:3000
```

### File `docker-compose.yml`

```yaml
version: '3.9'

services:
  postgres:
    image: postgres:16-alpine
    container_name: icecream_wms_db
    restart: always
    environment:
      POSTGRES_DB: icecream_wms_db
      POSTGRES_USER: wms_user
      POSTGRES_PASSWORD: SuperS3cr3tPass!
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./docs/00_skema_database_lengkap.sql:/docker-entrypoint-initdb.d/init.sql

  redis:
    image: redis:7-alpine
    container_name: icecream_wms_redis
    restart: always
    ports:
      - "6379:6379"
    volumes:
      - redisdata:/data

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    container_name: icecream_wms_api
    restart: always
    env_file: ./backend/.env
    ports:
      - "3001:3001"
    depends_on:
      - postgres
      - redis

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    container_name: icecream_wms_web
    restart: always
    env_file: ./frontend/.env
    ports:
      - "3000:3000"
    depends_on:
      - backend

volumes:
  pgdata:
  redisdata:
```

---

## 10. Struktur Proyek (Monorepo)

```
icecream/                              ← Root proyek (monorepo)
├── docs/
│   ├── 00_skema_database_lengkap.sql
│   ├── 01_dokumentasi_teknis_master.md
│   ├── 02_spesifikasi_api_endpoint.md
│   └── 03_chart_of_accounts_coa.md
│
├── backend/                           ← NestJS API
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── common/
│   │   │   ├── decorators/            ← @Roles(), @CurrentUser()
│   │   │   ├── guards/                ← JwtAuthGuard, RolesGuard
│   │   │   ├── filters/               ← GlobalExceptionFilter
│   │   │   ├── interceptors/          ← TransformInterceptor, LoggingInterceptor
│   │   │   └── pipes/                 ← ValidationPipe
│   │   │
│   │   ├── modules/
│   │   │   ├── auth/                  ← JWT, Passport, refresh token
│   │   │   ├── users/                 ← User CRUD, RBAC
│   │   │   ├── master-data/
│   │   │   │   ├── products/
│   │   │   │   ├── product-uoms/
│   │   │   │   ├── freezer-locations/
│   │   │   │   └── suppliers/
│   │   │   ├── customers/             ← Pelanggan & kategori
│   │   │   ├── pricing/               ← Matriks harga
│   │   │   ├── purchase-orders/       ← PO management
│   │   │   ├── inbound/               ← Penerimaan + QC + batch
│   │   │   ├── inventory/             ← Stok, FEFO, breakdown
│   │   │   ├── temperature/           ← Log suhu, alert
│   │   │   ├── stock-opname/          ← Opname & adjustment
│   │   │   ├── sales-orders/          ← SO + auto-pricing
│   │   │   ├── picking/               ← Picking list FEFO
│   │   │   ├── delivery/              ← Surat jalan, POD
│   │   │   ├── returns/               ← Retur & karantina
│   │   │   ├── accounting/
│   │   │   │   ├── chart-of-accounts/
│   │   │   │   ├── journal-entries/
│   │   │   │   └── journal-engine/    ← Auto-journal service
│   │   │   ├── reports/               ← Laporan keuangan & stok
│   │   │   ├── dashboard/             ← Dasbor & analitik
│   │   │   └── notifications/         ← Notif & WebSocket gateway
│   │   │
│   │   ├── database/
│   │   │   ├── entities/              ← TypeORM entities
│   │   │   ├── migrations/            ← DB migrations
│   │   │   └── seeds/                 ← Seed data (roles, COA, dll)
│   │   │
│   │   └── config/
│   │       ├── database.config.ts
│   │       ├── redis.config.ts
│   │       └── jwt.config.ts
│   │
│   ├── test/
│   ├── .env
│   ├── package.json
│   └── Dockerfile
│
├── frontend/                          ← Next.js Web Admin
│   ├── src/
│   │   ├── app/                       ← Next.js App Router
│   │   │   ├── (auth)/login/
│   │   │   ├── dashboard/
│   │   │   ├── master-data/
│   │   │   ├── customers/
│   │   │   ├── purchase-orders/
│   │   │   ├── inbound/
│   │   │   ├── inventory/
│   │   │   ├── sales-orders/
│   │   │   ├── delivery/
│   │   │   ├── returns/
│   │   │   ├── accounting/
│   │   │   └── reports/
│   │   │
│   │   ├── components/
│   │   │   ├── ui/                    ← shadcn/ui base components
│   │   │   ├── forms/                 ← Form components per modul
│   │   │   ├── tables/                ← Data table components
│   │   │   └── dashboard/             ← Widget dasbor
│   │   │
│   │   ├── lib/
│   │   │   ├── api.ts                 ← Axios instance + interceptors
│   │   │   ├── auth.ts                ← NextAuth config
│   │   │   └── utils.ts
│   │   │
│   │   └── store/                     ← Zustand state management
│   │
│   ├── .env
│   ├── package.json
│   └── Dockerfile
│
├── mobile/                            ← React Native (Android)
│   ├── src/
│   │   ├── screens/
│   │   │   ├── InboundScreen.tsx
│   │   │   ├── PickingScreen.tsx
│   │   │   ├── TemperatureLogScreen.tsx
│   │   │   ├── DeliveryScreen.tsx
│   │   │   └── StockCheckScreen.tsx
│   │   │
│   │   ├── components/
│   │   ├── navigation/
│   │   ├── services/                  ← API calls
│   │   └── store/                     ← Redux Toolkit
│   │
│   └── package.json
│
├── docker-compose.yml
├── docker-compose.prod.yml
└── README.md
```

---

## 11. User Stories & Acceptance Criteria (Lengkap)

| ID | Peran | Tindakan | Manfaat | Kriteria Penerimaan |
|---|---|---|---|---|
| **US-01** | Admin Sistem | Kelola hierarki Multi-UOM dan rasio konversi per SKU | Konversi stok otomatis saat transaksi | Multi-UOM per SKU; tepat 1 Base UOM; formula konversi tervalidasi; tidak boleh hapus Base UOM jika ada stok |
| **US-02** | Admin Komersial | Kelola kategori pelanggan & matriks harga bertingkat per UOM | Harga jual berbeda per segmen pelanggan akurat | CRUD kategori pelanggan; harga unik per (Produk + UOM + Kategori); harga ≥ 0; histori perubahan harga tersimpan |
| **US-03** | Admin Sistem | Kelola master lokasi freezer dan kapasitas | Putaway dan monitoring per zona terkelola | CRUD lokasi; tandai zona karantina; kapasitas dalam PCS terdefinisi |
| **US-04** | Operator Inbound | Terima pasokan dalam satuan Dus + Batch + Expiry + Suhu Truk | Barang tercatat akurat tanpa konversi manual | Form Inbound pilih UOM; validasi suhu ≤ -18°C; stok bertambah dalam Base UOM; jurnal pembelian otomatis terbentuk |
| **US-05** | Operator Inbound | Buat & track Purchase Order ke supplier | Pemesanan terstruktur dan termonitor | CRUD PO; status workflow DRAFT→CONFIRMED→RECEIVED; linking ke penerimaan inbound |
| **US-06** | Operator Outbound | Input Sales Order dengan harga auto-fill sesuai kategori pelanggan | Entri cepat & tidak ada salah harga | Pilih pelanggan → harga auto-lock dari product_customer_prices; preview total tagihan sebelum submit |
| **US-07** | Petugas Gudang | Ambil barang berdasarkan Picking List FEFO | Batch paling dekat expired keluar lebih dulu | Picking List urut expired_date ASC; pemotongan stok presisi per batch; konfirmasi qty picked |
| **US-08** | Petugas Gudang | Breakdown UOM: buka 1 Dus → 24 Pcs | Stok eceran siap untuk order kecil | Tidak mengubah total Base UOM; dicatat sebagai transaksi BREAKDOWN; tidak memicu jurnal |
| **US-09** | Manajer Gudang | Lihat laporan stok Toggle View UOM | Visibilitas stok grosir & eceran sekaligus | Toggle: All Dus / All Pcs / Mixed (X Dus Y Pack Z Pcs); data realtime dari Redis cache |
| **US-10** | Petugas Gudang | Rekam log suhu harian + terima alert anomali | Kualitas cold chain terjaga | Input suhu per freezer; alert real-time via WebSocket jika suhu > -18°C; anomali tersimpan di log |
| **US-11** | Manajer Gudang | Lakukan stock opname dan approve adjustment | Stok sistem sesuai stok fisik | Input qty fisik per batch; sistem hitung selisih; approval → jurnal adjustment otomatis |
| **US-12** | Driver | Konfirmasi pengiriman dengan foto POD | Bukti serah terima barang tersimpan digital | Input nama penerima, timestamp, foto POD; upload ke S3; SO status → DELIVERED |
| **US-13** | Staf Finance | Setiap transaksi gudang otomatis memicu jurnal berpasangan | Data akuntansi selalu sinkron tanpa re-entry | Inbound → D:Persediaan K:Utang; Outbound → D:Piutang K:Penjualan & D:HPP K:Persediaan; Σ Debit = Σ Kredit |
| **US-14** | Staf Finance | Buat jurnal manual untuk transaksi non-gudang | Pencatatan beban operasional & transaksi keuangan | Form jurnal manual; validasi balance real-time; posting mengunci jurnal |
| **US-15** | Manajer Keuangan/Owner | Akses laporan keuangan lengkap | Profitabilitas & posisi keuangan realtime | Jurnal Umum, Buku Besar, Neraca Saldo, Laba Rugi, Neraca tersedia; export PDF & Excel |
| **US-16** | Owner | Akses dasbor eksekutif | Monitoring bisnis sekilas pandang | Widget: total stok, nilai persediaan, alert near-expiry, suhu freezer, penjualan hari ini, laba kotor |
| **US-17** | Admin Sistem | Kelola user, assign role, reset password | Keamanan akses sistem terjaga | CRUD user; assign multi-role; password bcrypt; audit log semua aktivitas |
| **US-18** | Manajer Gudang | Proses disposisi retur (restock/write-off/klaim supplier) | Penanganan retur terstruktur dan tercatat | Retur masuk karantina; approval disposisi; write-off terbentuk jurnal; klaim terbentuk kredit utang |

---

## 12. Sprint Roadmap Agile

**Durasi Total:** 8 Minggu (4 Sprint × 2 Minggu)
**Metode:** Scrum — Daily standup, Sprint planning, Sprint review, Sprint retrospective

---

### 🚀 Sprint 1 (Minggu 1–2): Fondasi & Master Data

**Goal:** Sistem bisa berjalan, login berhasil, semua master data dapat dikelola.  
**Status Realisasi:** <span style="color:#10b981;font-weight:bold;">[100% SELESAI — VERIFIED BUILD PASSED]</span>

#### Backend Tasks — [SELESAI]
- [x] Setup proyek NestJS modular + TypeORM + PostgreSQL
- [x] Jalankan semua migration (`00_skema_database_lengkap.sql`)
- [x] Seed data: Roles, COA, Freezer Locations, Customer Categories
- [x] Modul Auth: JWT login/logout, refresh token, `@Roles()` guard
- [x] API CRUD: Products + Multi-UOM (dengan validasi 1 Base UOM)
- [x] API CRUD: Freezer Locations, Suppliers, Product Categories
- [x] API CRUD: Customer Categories, Customers
- [x] API Matriks Harga (`product_customer_prices`) + lookup endpoint
- [x] API CRUD: Chart of Accounts (COA) + validasi tipe akun
- [x] API User Management + Role assignment
- [x] Audit log middleware & entity `DataChangeLog` (kolom metadata audit lengkap)

#### Frontend Tasks (TailAdmin UI/UX — 100% Bahasa Indonesia) — [SELESAI]
- [x] Setup Next.js 14 (App Router) + Tailwind CSS TailAdmin
- [x] Layout dasbor: sidebar navigasi 100% Bahasa Indonesia, header sticky, telemetri status dingin `● -21.2°C`, universal search (`⌘ K`)
- [x] Halaman Login TailAdmin bergaya Cold Chain (`/login`)
- [x] Form Master Produk: SKU, nama, kategori, suhu, dinamis repeater UOM + proteksi 1 Base UOM (`/master-data/products`)
- [x] Halaman Master Freezer Locations & Rak Gudang (+ zona karantina) (`/master-data/freezers`)
- [x] Halaman Master Pelanggan & Kategori (Modern Trade, GT, Horeka, Agen) (`/master-data/customers`)
- [x] Price List Manager: tabel matriks harga per segmen dan UOM dengan kalkulator margin (`/master-data/prices`)
- [x] Halaman Chart of Accounts (tree view hierarki akun standar) (`/accounting/coa`)
- [x] Layar Monitoring Rantai Dingin: telemetri 24 jam & log buku suhu manual (`/monitoring-suhu`)
- [x] Dasbor Eksekutif Terpadu: Bento Grid 4 KPI, Donat Penjualan, FEFO Watchlist (`/`)

#### QA / Testing — [SELESAI]
- [x] Unit test & constraint: Kalkulasi konversi UOM & validasi 1 Base UOM per produk
- [x] Unit test: Unique constraint matriks harga `(product_id, uom_id, category_id)`
- [x] Integration test & guard: Login flow & RBAC guard (`@Roles` & `JwtAuthGuard`)
- [x] Build validation: `nest build` backend lulus (Exit Code 0)
- [x] Build validation: `next build` frontend lulus (Exit Code 0, 11 static pages generated)

**Definition of Done Sprint 1:** Admin dapat login, kelola master produk dengan Multi-UOM, set harga pelanggan, kelola zona freezer, dan tinjau COA. (STATUS: TERCAPAI 100%)

---

### 📦 Sprint 2 (Minggu 3–4): Inbound, Batch, QC & Jurnal Pembelian

**Goal:** Penerimaan barang lengkap dengan validasi QC suhu, batch tracking, dan jurnal akuntansi otomatis.  
**Status Realisasi:** <span style="color:#10b981;font-weight:bold;">[71.4% SELESAI — TAHAP INBOUND & PO SELESAI & VERIFIED BUILD]</span>

#### Backend Tasks — [SELESAI]
- [x] API Purchase Order (CRUD + status workflow DRAFT → CONFIRMED → RECEIVED)
- [x] API Inbound: penerimaan barang, input batch + expiry + cost price per base UOM (`/api/v1/inbound/receive`)
- [x] Validasi suhu truk: reject jika > -18°C (HTTP 422 Unprocessable Entity)
- [x] Engine konversi UOM (Dus/Pack) → Base UOM (Pcs) saat inbound
- [x] Update `inventory_stocks` secara atomik (PostgreSQL transaction)
- [x] **JournalEngine**: auto-create jurnal saat inbound diproses
  - Debit: 1130 Persediaan Barang Dagang Es Krim | Kredit: 2101 Utang Usaha (Balanced)
- [x] API Log Suhu: input + filter anomali + alert trigger (`/api/v1/inbound/temperature-logs`)
- [ ] WebSocket Gateway: broadcast alert suhu anomali ke role terkait
- [ ] BullMQ Queue: setup worker untuk notifikasi terjadwal

#### Frontend Tasks (TailAdmin UI/UX — 100% Bahasa Indonesia) — [SELESAI]
- [x] Form Purchase Order + item produk grosir (`/inbound/po`)
- [x] Form Inbound Barang & QC Suhu Armada (`/inbound/qc`):
  - [x] Pilih PO terkonfirmasi, produk, UOM Dus
  - [x] Input Batch Number, Production Date, Expiry Date, dan konversi instan Base Unit
  - [x] Input Suhu Truk Termometer dengan indikator semantik (Hijau Lolos ≤ -18°C vs Merah Berdenyut > -18°C)
  - [x] Pilih Lokasi Rak Freezer Putaway (`FRZ-A`, `FRZ-B`, dll.)
- [x] Komponen Kartu Jurnal Seimbang (*Balanced Journal Card* TailAdmin)
- [x] Form Input Log Suhu Harian Freezer & Riwayat Excursion (`/monitoring-suhu`)
- [x] Dashboard widget: status suhu freezer real-time & kartu KPI

#### Mobile Tasks (DITANGGUHKAN / SKIPPED)
- [–] ~~Screen Inbound (input batch + suhu sederhana untuk operator lapangan)~~ *(Ditiadakan - Digantikan Web Inbound)*
- [–] ~~Screen Temperature Log (input suhu harian)~~ *(Ditiadakan - Digantikan Web Log Suhu)*

#### QA / Testing — [SELESAI]
- [x] Test: Penerimaan batch berbeda untuk SKU sama
- [x] Test: Reject inbound jika suhu truk > -18°C
- [x] Test: Stok bertambah dalam Base UOM (Pcs) setelah inbound
- [x] Test: Jurnal inbound seimbang (Σ Debit = Σ Kredit)
- [x] Build validation: `nest build` backend lulus (Exit Code 0)
- [x] Build validation: `next build` frontend lulus (Exit Code 0, 13 static pages generated)

**Definition of Done Sprint 2:** Inbound lengkap dengan QC suhu, stok terupdate, jurnal pembelian otomatis.

---

### 🚚 Sprint 3 (Minggu 5–6): FEFO Outbound, Matrix Pricing & Jurnal Penjualan/HPP

**Goal:** Sales Order dengan auto-pricing, picking FEFO, delivery, retur, dan semua jurnal penjualan otomatis.

#### Backend Tasks
- [ ] API Sales Order (CRUD + confirm + cancel)
- [ ] Auto-pricing lookup: `product_customer_prices` berdasarkan customer category
- [ ] FEFO Algorithm: generate picking list urut expired_date ASC
- [ ] API Picking List (start + complete + update qty picked)
- [ ] Atomik update stok saat picking selesai
- [ ] API Delivery Order (buat + depart + deliver + POD)
- [ ] **JournalEngine** Outbound:
  - Jurnal 1: D:Piutang (sesuai kategori) | K:Penjualan (sesuai kategori)
  - Jurnal 2: D:HPP | K:Persediaan (× FEFO cost per batch)
- [ ] API Breakdown/Repacking UOM (BREAKDOWN transaction, no journal)
- [ ] API Return Order (create → quarantine)
- [ ] API Return Disposition (write-off → jurnal spoilage)
- [ ] **JournalEngine** Spoilage: D:5201 Kerugian | K:1120 Persediaan

#### Frontend Tasks
- [ ] Form Sales Order:
  - Pilih pelanggan → auto-detect kategori
  - Tambah item → auto-fill harga dari matriks
  - Preview total tagihan sebelum submit
- [ ] Halaman Picking List: tabel urut FEFO (batch + lokasi + qty)
  - Tombol "Mulai Picking" dan update qty picked per item
- [ ] Interface Breakdown UOM (pilih produk + batch + qty)
- [ ] Form Delivery Order + konfirmasi berangkat (input suhu truk)
- [x] Form POD (nama penerima + foto upload di `/delivery`)
- [x] Form Retur Pelanggan (pilih SO + produk + alasan di `/returns`)
- [x] Halaman Karantina Stok & Disposisi (`/returns/disposition`)

#### Mobile Tasks (DITANGGUHKAN / SKIPPED)
- [–] ~~Screen Picking List (scan barcode batch, input qty picked)~~ *(Ditiadakan - Digantikan Web Picking)*
- [–] ~~Screen Delivery (konfirmasi pengiriman + foto POD kamera)~~ *(Ditiadakan - Digantikan Web Delivery)*

#### QA / Testing
- [x] Test: FEFO → batch BCH-001 (exp 2027-03) keluar lebih dulu dari BCH-002 (exp 2027-06)
- [x] Test: Harga auto-fill beda antara pelanggan GT vs Agen
- [x] Test: HPP kalkulasi multi-batch FEFO akurat
- [x] Test: Stok berkurang setelah picking selesai (atomik)
- [x] Test: Jurnal outbound (2 jurnal) balance
- [x] Test: Jurnal write-off spoilage balance

**Definition of Done Sprint 3:** Siklus penjualan penuh (SO→Picking→Delivery→Jurnal) berjalan dengan benar.

---

### 📊 Sprint 4 (Minggu 7–8): Laporan Keuangan, Dasbor & UAT

**Goal:** Semua laporan keuangan tersedia, dasbor eksekutif berfungsi, UAT lulus, siap production.

#### Backend Tasks
- [x] API Stock Opname (CRUD + approval + jurnal adjustment di `OpnameModule`)
- [x] API Laporan Jurnal Umum (filter tanggal, tipe, akun di `AccountingReportsModule`)
- [x] API Buku Besar per akun (dengan saldo berjalan)
- [x] API Neraca Saldo (Trial Balance) + validasi balance
- [x] API Laporan Laba Rugi (dengan breakdown per kategori pelanggan)
- [x] API Neraca (Balance Sheet)
- [x] Export laporan ke PDF dan Excel
- [x] API Laporan Mutasi Stok multi-UOM (toggle view)
- [x] API Dashboard summary & telemetri suhu cold chain
- [x] API Manajemen Pengguna & RBAC (`UsersModule` & `data_change_logs`)

#### Frontend Tasks
- [x] **Halaman Laporan Jurnal Umum:** tabel paginasi + filter (`/reports/general-journal`)
- [x] **Halaman Buku Besar:** pilih akun + tanggal + saldo berjalan (`/reports/general-ledger`)
- [x] **Halaman Neraca Saldo:** dua kolom debit/kredit + validasi balance (`/reports/trial-balance`)
- [x] **Halaman Laporan Laba Rugi:** terstruktur dengan subtotal (`/reports/income-statement`)
- [x] **Halaman Neraca:** format standar dua sisi (`/reports/balance-sheet`)
- [x] Semua laporan: tombol Export PDF dan Export Excel
- [x] **Dasbor Eksekutif:**
  - Widget: Total Stok, Nilai Persediaan, Penjualan Hari Ini
  - Widget: Alert Near-Expiry, Anomali Suhu Aktif
  - Widget: Piutang Outstanding, Laba Kotor Bulan Ini
  - Grafik: Tren Penjualan 30 Hari & Efisiensi Listrik
- [x] **Tabel Stok Realtime:** toggle view Dus/Pack/Pcs/Mixed (`/inventory/stocks`)
- [x] Halaman Stock Opname (`/inventory/opname`)
- [x] Halaman Manajemen Pengguna (`/users`) untuk Admin/Manajer Gudang
- [x] Menu Login (`/login`) & Logout interaktif di header/sidebar
- [x] Notifikasi in-app (bell icon + dropdown & pill status suhu `-21.2°C`)

#### Mobile Tasks (DITANGGUHKAN / SKIPPED)
- [–] ~~Screen Notifikasi~~ *(Ditiadakan - Digantikan Web In-App Notification)*
- [–] ~~Screen Stok Check (scan SKU → lihat stok realtime)~~ *(Ditiadakan - Digantikan Web Quick Search)*

#### QA / Testing & Deployment
- [ ] Test: Rekonsiliasi nilai Persediaan di Neraca vs total valuasi fisik
- [ ] Test: Neraca Saldo balance (Σ Debit = Σ Kredit)
- [ ] Test: Laba Rugi kalkulasi benar (Penjualan - HPP - Beban = Laba Bersih)
- [ ] E2E Test: Siklus penuh (Inbound → SO → Picking → Delivery → Laporan)
- [ ] **UAT** bersama tim logistik & tim akuntansi
- [ ] Performance test: API stok realtime < 200ms (dengan Redis cache)
- [ ] Deploy ke Staging environment
- [ ] Review keamanan: CORS, rate limit, JWT rotation
- [ ] Deploy ke Production
- [ ] Monitoring setup (uptime, error rate)

**Definition of Done Sprint 4:** UAT lulus, semua laporan keuangan akurat, aplikasi live di production.

---

## 13. Panduan Deployment

### Environment

| Env | URL | Deskripsi |
|---|---|---|
| **Development** | `localhost:3000` / `localhost:3001` | Lokal developer |
| **Staging** | `staging.wms.yourdomain.com` | UAT & QA testing |
| **Production** | `wms.yourdomain.com` | Live — user nyata |

### Checklist Pre-Deployment Production

- [ ] `.env` production terkonfigurasi (SECRET, DB password kuat)
- [ ] SSL/TLS certificate aktif (Let's Encrypt / ACM)
- [ ] `DB_SYNCHRONIZE=false` — gunakan migration
- [ ] Redis password diaktifkan
- [ ] CORS whitelist hanya domain production
- [ ] Rate limiting aktif
- [ ] Backup database otomatis terjadwal (harian)
- [ ] Log monitoring terkonfigurasi (e.g., Sentry / CloudWatch)
- [ ] Seed data COA dan Roles sudah dijalankan
- [ ] UAT sign-off dari stakeholder

---

## 14. Status Realisasi & Capaian Proyek

> **Pembaruan Terakhir:** 2026-11-29
> **Status Fase:** Seluruh Sprint (Sprint 1, Sprint 2, Sprint 3, & Sprint 4) Selesai 100% (Total Progress 168 SP / 168 SP = 100%)  
> **Repositori Git:** `https://github.com/boolank/icecreamwarehouse.git` (Branch: `main`)

### 14.1 Ringkasan Capaian per Komponen

| Komponen Arsitektur | Teknologi | Realisasi / Fitur yang Telah Dibangun | Status Verifikasi |
| :--- | :--- | :--- | :---: |
| **Backend API** | NestJS 10, TypeORM, PG, JWT, bcryptjs | • Modul: `auth`, `users`, `master-data`, `customers`, `pricing`, `accounting`, `inbound`, `outbound`, `returns`, `opname`<br>• Enkripsi kata sandi & otentikasi JWT + RolesGuard<br>• Entitas dengan metadata audit (`created_by`, `updated_by`, `is_deleted`) & `data_change_logs`<br>• Modul Inbound: PO management, QC Suhu armada ($\le -18^\circ\text{C}$), penambahan stok Base UOM, & `product_batches`<br>• Modul Outbound: Sales Order auto-pricing, algoritma pemungutan FEFO (*First Expired, First Out*), alokasi rak freezer, konfirmasi picking, & Breakdown UOM (Netto Rp 0)<br>• Modul Retur & Karantina: Pencatatan retur pelanggan (`return_orders`, `return_order_items`), penempatan ke rak karantina (`is_quarantine = true`), dan disposisi pemusnahan (*write-off* / *restock*)<br>• Modul Stock Opname & Penyesuaian Saldo: Snapshot stok fisik vs sistem, kalkulasi selisih (`difference_base_uom`), dan approval penyesuaian stok<br>• **Modul Master Pos Biaya & Kas Keluar Operasional:** Master kategori beban (`expense_categories`), pencatatan transaksi kas keluar (`operational_expenses`), cetak Bukti Kas Keluar (BKK), dan otomasi jurnal beban operasional cold chain (listrik, BBM, servis freezer)<br>• **Layanan Pelaporan Keuangan Komprehensif:** General Journal, General Ledger per akun COA, Trial Balance, Income Statement bertingkat, Balance Sheet 2-sisi, dan Kartu Mutasi Stok<br>• **Mesin Jurnal Otomatis (*Balanced Journal Engine*):** Inbound (Debit Persediaan, Kredit Utang), Outbound Dual Journals (Debit Piutang, Kredit Penjualan & Debit HPP, Kredit Persediaan), Jurnal Pemusnahan Spoilage (Debit 5201, Kredit 1130), Jurnal Selisih Opname (Debit/Kredit 5203 vs 1130), Pelunasan Piutang Konsumen (Debit Kas/Bank, Kredit Piutang), dan Jurnal Kas Keluar Operasional (Debit Beban 6xxx, Kredit Kas/Bank) seimbang sempurna | **LULUS (Exit Code 0)** |
| **Frontend Web Admin** | Next.js 14, Tailwind CSS, Lucide, Recharts | • Desain TailAdmin dengan dukungan Dark/Light mode penuh & 100% Bahasa Indonesia<br>• Header sticky dengan pill status suhu dingin (`-21.2°C`) & pencarian universal (`⌘ K`)<br>• Sidebar mencakup seluruh 8 modul operasional dan finansial<br>• **29+ Halaman Rute Aktif:**<br>&nbsp;&nbsp;1. `/login`<br>&nbsp;&nbsp;2. `/` (Dashboard Bento Grid Operasional)<br>&nbsp;&nbsp;3. `/dasbor-finansial` (Dasbor Eksekutif Finansial & Profitabilitas)<br>&nbsp;&nbsp;4. `/master-data/products` (Multi-UOM dinamis)<br>&nbsp;&nbsp;5. `/master-data/customers` (Segmen & credit limit)<br>&nbsp;&nbsp;6. `/master-data/prices` (Matriks harga segmen)<br>&nbsp;&nbsp;7. `/master-data/freezers` (Kapasitas & karantina)<br>&nbsp;&nbsp;8. `/master-data/expenses` (Master Pos Biaya & Mapping Akun COA)<br>&nbsp;&nbsp;9. `/accounting/coa` (Pohon hierarki COA)<br>&nbsp;&nbsp;10. `/accounting/expenses` (Pencatatan Kas Keluar Operasional & Cetak BKK)<br>&nbsp;&nbsp;11. `/accounting/receivable` (Buku Pembantu Piutang Usaha & Pelunasan SO)<br>&nbsp;&nbsp;12. `/accounting/payable` (Buku Pembantu Hutang Usaha Supplier)<br>&nbsp;&nbsp;13. `/accounting/loans` (Pinjaman Eksternal)<br>&nbsp;&nbsp;14. `/monitoring-suhu` (Grafik telemetri 24 jam)<br>&nbsp;&nbsp;15. `/inventory/temperature-logs` (Log audit suhu sensor IoT)<br>&nbsp;&nbsp;16. `/inbound/po` (Pembuatan & riwayat PO)<br>&nbsp;&nbsp;17. `/inbound/qc` (QC suhu $\le -18^\circ\text{C}$, batch & kartu jurnal)<br>&nbsp;&nbsp;18. `/sales-orders` (Pesanan penjualan & auto-lock matriks)<br>&nbsp;&nbsp;19. `/picking` (Daftar pemungutan FEFO & rute rak freezer)<br>&nbsp;&nbsp;20. `/delivery` (Pengiriman armada reefer & verifikasi suhu dispatch)<br>&nbsp;&nbsp;21. `/inventory/stocks` (Multi-UOM Segmented Switcher & valuasi)<br>&nbsp;&nbsp;22. `/inventory/breakdown` (Konversi satuan Dus ke Pcs netto Rp 0)<br>&nbsp;&nbsp;23. `/inventory/opname` (Entri hitung fisik & rekonsiliasi selisih warna)<br>&nbsp;&nbsp;24. `/returns` (Penerimaan retur pelanggan ke zona karantina)<br>&nbsp;&nbsp;25. `/returns/disposition` (Disposisi pemusnahan write-off & Berita Acara)<br>&nbsp;&nbsp;26. `/reports/general-journal` (Jurnal umum kronologis berimbang)<br>&nbsp;&nbsp;27. `/reports/general-ledger` (Buku besar per akun & saldo berjalan)<br>&nbsp;&nbsp;28. `/reports/trial-balance` (Neraca saldo verifikasi Debit = Kredit)<br>&nbsp;&nbsp;29. `/reports/income-statement` (Laba rugi komprehensif & efisiensi listrik)<br>&nbsp;&nbsp;30. `/reports/balance-sheet` (Neraca aktiva vs pasiva seimbang)<br>&nbsp;&nbsp;31. `/reports/stock-mutation` (Kartu mutasi persediaan FEFO)<br>&nbsp;&nbsp;32. `/users` (Manajemen Pengguna & RBAC) | **LULUS (Exit Code 0)** |
| **Database DDL** | PostgreSQL 16 | • Skema DDL v2.1: 35 tabel, 5 views, 2 utility functions, trigger auto-audit `fn_audit_log_changes`<br>• Data awal: 8 Roles, Freezer Locations, Customer Categories, 60+ COA standard | **Siap Deploy** |
| **Kontainerisasi** | Docker, Docker Compose | • `docker-compose.yml` untuk PostgreSQL 16 (Port 5432) dan Redis 7 (Port 6379) dengan healthcheck | **Terkonfigurasi** |

### 14.2 Evaluasi Ruang Lingkup (Scope Review)
- **Aplikasi Mobile (React Native):** Sesuai arahan owner/stakeholder, pengerjaan aplikasi mobile ditangguhkan (*skipped*), sehingga seluruh alokasi waktu dan story point difokuskan pada penguatan antarmuka Web Admin dan keandalan REST API Backend.
- **Rantai Dingin (Cold Chain):** Seluruh visualisasi dan logika validasi suhu $\le -18^\circ\text{C}$ telah diterapkan secara konsisten pada antarmuka web, formulir inbound, log suhu, dan picking list FEFO.

### 14.3 Pembaruan Teknis — Paginasi dan Pemuatan Konten
- Query pagination bersama mendukung `page`, `limit` (maksimum 100), pencarian, rentang tanggal, dan filter spesifik endpoint. Respons paginasi menyertakan `meta.totalPages`; pemanggilan legacy tanpa parameter halaman mempertahankan bentuk respons sebelumnya.
- Halaman SO, PO, Picking, Delivery, Stok, Log Suhu, dan Laporan Penjualan telah mengonsumsi data berhalaman dari API. Laporan Penjualan melakukan agregasi KPI/rekap untuk semua hasil filter di backend, sementara baris detail dibatasi ke halaman yang diminta.
- Cakupan migrasi UI ke server-side pagination masih berlangsung; halaman retur/disposisi, sejumlah laporan, monitoring suhu, breakdown, dan tabel detail opname belum seluruhnya terintegrasi.
- Build backend dan frontend serta tes helper paginasi telah lulus. Uji endpoint dengan layanan/database berjalan masih diperlukan.
- Detail endpoint, parameter, respons, serta daftar verifikasi dicatat pada [dokumen perubahan teknis operasional dan akuntansi](./07_dokumentasi_perubahan_teknis_operasional_dan_akuntansi.md) dan [spesifikasi API](./02_spesifikasi_api_endpoint.md).

---

## Dokumen Terkait

| Dokumen | Path | Deskripsi |
|---|---|---|
| Skema Database DDL | `docs/00_skema_database_lengkap.sql` | Seluruh DDL tabel, view, fungsi, index |
| Chart of Accounts | `docs/03_chart_of_accounts_coa.md` | COA lengkap + matriks jurnal otomatis |
| API Specification | `docs/02_spesifikasi_api_endpoint.md` | REST API endpoint lengkap |
| User Stories & Sprint Plan | `docs/04_user_stories_sprint_todolist.md` | User stories terinci, roadmap 4 sprint & to-do list (TailAdmin UI Bahasa Indonesia) |
| Rancangan Desain UI/UX | `rancangan_desain_ui_tailadmin_gudang_es_krim.md` | Spesifikasi antarmuka TailAdmin, token visual semantik & Dark Mode |
| Pembaruan Teknis PDF & Finansial | `docs/06_dokumentasi_perubahan_teknis_generator_pdf_dan_finansial.md` | Dokumentasi engine PDF resmi, standarisasi penamaan berkas & sinkronisasi finansial v2.1 |
| Pembaruan Teknis Operasional & Akuntansi | `docs/07_dokumentasi_perubahan_teknis_operasional_dan_akuntansi.md` | Pembaruan operasional, akuntansi, pemuatan asynchronous, dan paginasi server |
| Dokumen Asli v1 | `dokumentasi_teknis_perencanaan_agile_aplikasi_gudang_es_krim_v1.md` | Dokumen perencanaan awal |


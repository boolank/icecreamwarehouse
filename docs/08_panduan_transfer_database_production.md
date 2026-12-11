# Panduan Transfer Database Development ke Production

**Tanggal:** 11 Desember 2026  
**Database Sumber:** `icecream_wms_db` (PostgreSQL 16.16)

---

## 1. Prinsip Migrasi
Karena database development berisi **data riil** sekaligus pembaruan skema terbaru (termasuk penyesuaian kolom `sales_order_items.subtotal`, migrasi `supplier_bonus_*`, penambahan akun COA `1-10700`, dan penyesuaian kapasitas `freezer_locations`), proses transfer menggunakan **Full Logical Dump (`pg_dump`)** agar seluruh tabel (`45`), view (`5`), trigger, sequence ID, dan data berpindah secara identik.

---

## 2. Langkah Backup di Development (Windows)
Jalankan script dari direktori root proyek:

```powershell
.\scripts\backup-db.ps1
```

Script akan menghasilkan dua file di folder `backups/` (yang otomatis di-ignore oleh Git):
- `icecream_wms_prod_<timestamp>.dump` (format custom terkompresi, direkomendasikan untuk `pg_restore`)
- `icecream_wms_prod_<timestamp>.sql` (format plain SQL)

---

## 3. Deployment Full-Stack Docker di Server Production (Satu Perintah)
Seluruh layanan (`postgres`, `redis`, `backend`, `frontend`, dan `nginx`) dikemas dalam `docker-compose.prod.yml`.

1. Salin file `.env.prod.example` menjadi `.env.prod` lalu isi `DB_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, dan `ALLOWED_ORIGINS` sesuai IP/domain VPS production.
2. Jalankan seluruh layanan dalam satu perintah:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
```

3. Untuk merestore data riil dari file `.dump`, hentikan sementara `backend`, jalankan `restore-db.sh`, lalu nyalakan kembali `backend`:

```bash
docker compose -f docker-compose.prod.yml stop backend
chmod +x ./scripts/restore-db.sh
./scripts/restore-db.sh ./icecream_wms_prod_<timestamp>.dump
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d backend
```

Script `restore-db.sh` akan otomatis:
- Menghapus & membuat ulang database bersih `icecream_wms_db`.
- Menjalankan `pg_restore --exit-on-error`.
- Mengosongkan `refresh_tokens` agar seluruh sesi login lama dibersihkan tanpa menghapus data transaksi/audit.
- Menampilkan verifikasi jumlah tabel (`45`), view (`5`), keseimbangan Trial Balance (`selisih = 0`), jumlah PO, SO, BKK, dan total stok Pcs.

4. Lakukan smoke test login, stok, laporan keuangan, serta Executive Summary melalui Nginx di `http://<IP-VPS>` (port `80`).

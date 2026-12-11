#!/usr/bin/env bash
set -euo pipefail

DUMP_FILE="${1:-}"
CONTAINER_NAME="${CONTAINER_NAME:-icecream_wms_db}"
DB_USER="${DB_USER:-wms_user}"
DB_NAME="${DB_NAME:-icecream_wms_db}"

if [[ -z "$DUMP_FILE" || ! -f "$DUMP_FILE" ]]; then
  echo "Penggunaan: $0 <path-ke-file.dump|path-ke-file.sql>"
  exit 1
fi

echo "[1/5] Memastikan container '$CONTAINER_NAME' berjalan..."
if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER_NAME"; then
  echo "Error: Container '$CONTAINER_NAME' tidak berjalan."
  exit 1
fi

echo "[2/5] Menyiapkan database bersih '$DB_NAME'..."
docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 <<EOF
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS ${DB_NAME};
CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};
EOF

echo "[3/5] Melakukan restore dari '$DUMP_FILE'..."
if [[ "$DUMP_FILE" == *.dump ]]; then
  docker cp "$DUMP_FILE" "${CONTAINER_NAME}:/tmp/restore.dump"
  docker exec "$CONTAINER_NAME" pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges --exit-on-error /tmp/restore.dump
  docker exec "$CONTAINER_NAME" rm -f /tmp/restore.dump
elif [[ "$DUMP_FILE" == *.sql ]]; then
  docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 < "$DUMP_FILE"
else
  echo "Error: Format file harus .dump atau .sql"
  exit 1
fi

echo "[4/5] Membersihkan refresh_tokens sesi development..."
docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" -c "TRUNCATE TABLE refresh_tokens RESTART IDENTITY;"

echo "[5/5] Verifikasi integritas data pasca-restore..."
docker exec -i "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" <<'EOF'
SELECT COUNT(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
SELECT COUNT(*) AS total_views FROM information_schema.views WHERE table_schema = 'public';
SELECT SUM(debit_amount) AS total_debit, SUM(credit_amount) AS total_credit,
       SUM(debit_amount) - SUM(credit_amount) AS selisih
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.journal_id
WHERE je.is_posted = true;
SELECT
  (SELECT COUNT(*) FROM purchase_orders) AS total_po,
  (SELECT COUNT(*) FROM sales_orders) AS total_so,
  (SELECT COUNT(*) FROM operational_expenses WHERE is_deleted = false) AS total_bkk,
  (SELECT COALESCE(SUM(quantity_in_base_uom), 0) FROM inventory_stocks) AS total_stok_pcs;
EOF

echo "Restore dan verifikasi selesai!"

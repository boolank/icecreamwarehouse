param(
    [string]$ContainerName = "icecream_wms_db",
    [string]$DbUser = "wms_user",
    [string]$DbName = "icecream_wms_db",
    [string]$OutputDir = "backups"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$dumpFile = Join-Path $OutputDir "icecream_wms_prod_${timestamp}.dump"
$sqlFile = Join-Path $OutputDir "icecream_wms_prod_${timestamp}.sql"

Write-Host "[1/4] Memastikan container '$ContainerName' berjalan..." -ForegroundColor Cyan
$running = docker ps --filter "name=^/${ContainerName}$" --format "{{.Names}}"
if (-not $running) {
    throw "Container '$ContainerName' tidak berjalan. Jalankan docker compose up -d terlebih dahulu."
}

Write-Host "[2/4] Membuat custom format dump (.dump)..." -ForegroundColor Cyan
docker exec $ContainerName pg_dump -U $DbUser -d $DbName -Fc --no-owner --no-privileges -f /tmp/prod_backup.dump
docker cp "${ContainerName}:/tmp/prod_backup.dump" $dumpFile
docker exec $ContainerName rm -f /tmp/prod_backup.dump

Write-Host "[3/4] Membuat plain SQL dump (.sql)..." -ForegroundColor Cyan
docker exec $ContainerName pg_dump -U $DbUser -d $DbName --clean --if-exists --no-owner --no-privileges -f /tmp/prod_backup.sql
docker cp "${ContainerName}:/tmp/prod_backup.sql" $sqlFile
docker exec $ContainerName rm -f /tmp/prod_backup.sql

Write-Host "[4/4] Verifikasi file dump dan integritas Trial Balance..." -ForegroundColor Cyan
$dumpSize = (Get-Item $dumpFile).Length
$sqlSize = (Get-Item $sqlFile).Length
if ($dumpSize -le 0 -or $sqlSize -le 0) {
    throw "File dump kosong atau gagal dibuat."
}

docker exec $ContainerName psql -U $DbUser -d $DbName -c "SELECT SUM(debit_amount) AS total_debit, SUM(credit_amount) AS total_credit, SUM(debit_amount) - SUM(credit_amount) AS selisih FROM journal_lines jl JOIN journal_entries je ON je.id = jl.journal_id WHERE je.is_posted = true;"

Write-Host ""
Write-Host "Backup selesai!" -ForegroundColor Green
Write-Host "  Custom Dump : $dumpFile ($([Math]::Round($dumpSize / 1KB, 2)) KB)"
Write-Host "  Plain SQL   : $sqlFile ($([Math]::Round($sqlSize / 1KB, 2)) KB)"

const { Client } = require('pg');

const client = new Client({
  host: 'localhost',
  port: 5432,
  user: 'wms_user',
  password: 'SuperS3cr3tPass!',
  database: 'icecream_wms_db'
});

async function run() {
  await client.connect();
  console.log('Connected to database.');

  // 1. Pastikan akun COA pelengkap ada
  const newCoas = [
    { code: '6-10600', name: 'Beban Perlengkapan & Dry Ice Pengiriman', parent: '6000' },
    { code: '6-10700', name: 'Beban Tol, Parkir & Retribusi Delivery', parent: '6000' },
    { code: '6-10800', name: 'Beban Operasional Kantor & Konsumsi', parent: '6000' },
  ];

  for (const c of newCoas) {
    const existing = await client.query('SELECT id FROM chart_of_accounts WHERE account_code = $1', [c.code]);
    if (existing.rows.length === 0) {
      const parent = await client.query('SELECT id FROM chart_of_accounts WHERE account_code = $1', [c.parent]);
      const parentId = parent.rows[0]?.id || null;
      await client.query(`
        INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, parent_id, level, is_header, is_active)
        VALUES ($1, $2, 'EXPENSE', 'DEBIT', $3, 2, FALSE, TRUE)
      `, [c.code, c.name, parentId]);
      console.log(`Inserted COA ${c.code} - ${c.name}`);
    }
  }

  // 2. Buat tabel expense_categories
  await client.query(`
    CREATE TABLE IF NOT EXISTS expense_categories (
      id                      SERIAL PRIMARY KEY,
      code                    VARCHAR(50) UNIQUE NOT NULL,
      name                    VARCHAR(150) NOT NULL,
      category_group          VARCHAR(50) NOT NULL,
      account_id              INT REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
      account_code            VARCHAR(20) NOT NULL,
      default_payment_method  VARCHAR(10) DEFAULT 'CASH',
      requires_vehicle        BOOLEAN DEFAULT FALSE,
      requires_freezer        BOOLEAN DEFAULT FALSE,
      is_active               BOOLEAN DEFAULT TRUE,
      is_deleted              BOOLEAN DEFAULT FALSE,
      description             TEXT,
      created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_by              INT,
      updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_by              INT,
      deleted_at              TIMESTAMP,
      deleted_by              INT
    );
  `);
  console.log('Table expense_categories checked/created.');

  // 3. Buat tabel operational_expenses
  await client.query(`
    CREATE TABLE IF NOT EXISTS operational_expenses (
      id                      SERIAL PRIMARY KEY,
      expense_number          VARCHAR(50) UNIQUE NOT NULL,
      expense_date            DATE NOT NULL,
      category_id             INT REFERENCES expense_categories(id) ON DELETE RESTRICT,
      amount                  DECIMAL(15,2) NOT NULL CHECK (amount > 0),
      payment_method          VARCHAR(10) NOT NULL,
      cash_bank_account_code  VARCHAR(20) NOT NULL,
      payee                   VARCHAR(150) NOT NULL,
      vehicle_number          VARCHAR(50),
      freezer_location_id     INT REFERENCES freezer_locations(id) ON DELETE SET NULL,
      reference_no            VARCHAR(100),
      notes                   TEXT,
      journal_entry_id        INT REFERENCES journal_entries(id) ON DELETE SET NULL,
      status                  VARCHAR(20) DEFAULT 'CONFIRMED',
      is_deleted              BOOLEAN DEFAULT FALSE,
      created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_by              INT,
      updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_by              INT,
      deleted_at              TIMESTAMP,
      deleted_by              INT
    );
  `);
  console.log('Table operational_expenses checked/created.');

  // 4. Seed Data Awal Master Data Expense
  const defaultCategories = [
    {
      code: 'EXP-PLN-CS',
      name: 'Listrik PLN Cold Storage & Freezer Utama',
      category_group: 'COLD_CHAIN_ENERGY',
      account_code: '6-10100',
      default_payment_method: 'BANK',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Tagihan listrik bulanan atau token PLN khusus ruang pendingin cold storage gudang.'
    },
    {
      code: 'EXP-BBM-GEN',
      name: 'Bahan Bakar Solar Genset Cadangan',
      category_group: 'COLD_CHAIN_ENERGY',
      account_code: '6-10300',
      default_payment_method: 'CASH',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Solar penunjang generator cadangan darurat agar suhu cold storage tetap terjaga saat PLN padam.'
    },
    {
      code: 'EXP-BBM-TRK',
      name: 'BBM Solar Truk Pendingin (Reefer)',
      category_group: 'LOGISTICS_FLEET',
      account_code: '6-10300',
      default_payment_method: 'CASH',
      requires_vehicle: true,
      requires_freezer: false,
      description: 'Pengisian BBM kendaraan delivery pendingin distributor es krim.'
    },
    {
      code: 'EXP-TOL-PRK',
      name: 'Biaya Tol & Parkir Ekspedisi Pengiriman',
      category_group: 'LOGISTICS_FLEET',
      account_code: '6-10700',
      default_payment_method: 'CASH',
      requires_vehicle: true,
      requires_freezer: false,
      description: 'E-Toll, karcis parkir, dan retribusi jalan saat rute pengiriman ke outlet pelanggan.'
    },
    {
      code: 'EXP-SRV-FRZ-WH',
      name: 'Servis Kompresor & Isi Freon Gudang',
      category_group: 'MAINTENANCE',
      account_code: '6-10400',
      default_payment_method: 'BANK',
      requires_vehicle: false,
      requires_freezer: true,
      description: 'Perawatan rutin pendingin ruangan, kompresor, dan penambahan gas refrigeran freon.'
    },
    {
      code: 'EXP-SRV-FRZ-OUT',
      name: 'Perbaikan Freezer Pinjaman Mitra / Toko',
      category_group: 'MAINTENANCE',
      account_code: '6-10400',
      default_payment_method: 'CASH',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Servis panggilan teknisi untuk unit freezer es krim yang dipinjamkan di toko/supermarket.'
    },
    {
      code: 'EXP-SRV-ARMADA',
      name: 'Servis & Ganti Oli Mesin Truk Reefer',
      category_group: 'LOGISTICS_FLEET',
      account_code: '6-10400',
      default_payment_method: 'BANK',
      requires_vehicle: true,
      requires_freezer: false,
      description: 'Perawatan berkala mesin mobil, rem, ban, dan mesin pendingin box armada pengiriman.'
    },
    {
      code: 'EXP-SUP-DRYICE',
      name: 'Pembelian Dry Ice & Ice Pack Pendingin',
      category_group: 'SUPPLIES',
      account_code: '6-10600',
      default_payment_method: 'CASH',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Es kering dan gel pendingin untuk pengemasan pengiriman jarak jauh atau event.'
    },
    {
      code: 'EXP-GAJI-OPS',
      name: 'Upah Lembur Staf Picker & Bongkar Muat',
      category_group: 'GENERAL',
      account_code: '6-10200',
      default_payment_method: 'CASH',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Upah insentif lembur staf gudang untuk aktivitas pemungutan dan bongkar muat es krim.'
    },
    {
      code: 'EXP-OPS-KONS',
      name: 'Konsumsi Lembur & Logistik Gudang',
      category_group: 'GENERAL',
      account_code: '6-10800',
      default_payment_method: 'CASH',
      requires_vehicle: false,
      requires_freezer: false,
      description: 'Konsumsi, air minum galon, lakban, plastik wrapping, dan kebutuhan operasional harian.'
    }
  ];

  for (const cat of defaultCategories) {
    const acc = await client.query('SELECT id FROM chart_of_accounts WHERE account_code = $1', [cat.account_code]);
    const accId = acc.rows[0]?.id;
    if (!accId) {
      console.warn(`COA ${cat.account_code} not found for ${cat.code}`);
      continue;
    }

    const existCat = await client.query('SELECT id FROM expense_categories WHERE code = $1', [cat.code]);
    if (existCat.rows.length === 0) {
      await client.query(`
        INSERT INTO expense_categories (
          code, name, category_group, account_id, account_code, default_payment_method, requires_vehicle, requires_freezer, description
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `, [
        cat.code, cat.name, cat.category_group, accId, cat.account_code, cat.default_payment_method,
        cat.requires_vehicle, cat.requires_freezer, cat.description
      ]);
      console.log(`Inserted Expense Category: ${cat.code} - ${cat.name}`);
    }
  }

  console.log('Migration completed successfully.');
  await client.end();
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});

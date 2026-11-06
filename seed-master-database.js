const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

async function seedDatabase() {
  const client = new Client({
    host: 'localhost',
    port: 5432,
    user: 'wms_user',
    password: 'SuperS3cr3tPass!',
    database: 'icecream_wms_db',
  });

  try {
    await client.connect();
    console.log('✅ Connected to PostgreSQL database: icecream_wms_db');

    // FIX TRIGGER FUNCTION
    console.log('Fixing audit trigger function...');
    await client.query(`
      CREATE OR REPLACE FUNCTION fn_audit_log_changes()
      RETURNS TRIGGER AS $$
      DECLARE
          v_record_id  BIGINT;
          v_changed_by INT;
          v_op         VARCHAR(10);
          v_old_data   JSONB := NULL;
          v_new_data   JSONB := NULL;
      BEGIN
          IF (TG_OP = 'INSERT') THEN
              v_op := 'INSERT';
              v_record_id := NEW.id;
              v_new_data  := to_jsonb(NEW);
              BEGIN
                  v_changed_by := NEW.created_by;
              EXCEPTION WHEN OTHERS THEN
                  v_changed_by := NULL;
              END;
          ELSIF (TG_OP = 'UPDATE') THEN
              v_record_id := NEW.id;
              v_old_data  := to_jsonb(OLD);
              v_new_data  := to_jsonb(NEW);
              
              IF (v_old_data ? 'is_deleted' AND COALESCE((v_old_data->>'is_deleted')::boolean, false) = false AND COALESCE((v_new_data->>'is_deleted')::boolean, false) = true) THEN
                  v_op := 'SOFT_DELETE';
              ELSE
                  v_op := 'UPDATE';
              END IF;

              BEGIN
                  v_changed_by := NEW.updated_by;
              EXCEPTION WHEN OTHERS THEN
                  v_changed_by := NULL;
              END;
          ELSIF (TG_OP = 'DELETE') THEN
              v_op := 'DELETE';
              v_record_id := OLD.id;
              v_old_data  := to_jsonb(OLD);
              v_changed_by := NULL;
          END IF;

          INSERT INTO data_change_logs (
              table_name,
              record_id,
              operation,
              old_data,
              new_data,
              changed_by
          ) VALUES (
              TG_TABLE_NAME,
              v_record_id,
              v_op,
              v_old_data,
              v_new_data,
              v_changed_by
          );

          RETURN COALESCE(NEW, OLD);
      END;
      $$ LANGUAGE plpgsql;
    `);

    // 1. ROLES
    console.log('Seeding roles...');
    const roles = [
      ['ADMIN_SISTEM', 'Admin Sistem', 'Akses penuh ke seluruh konfigurasi sistem dan master data'],
      ['OPERATOR_INBOUND', 'Operator Inbound', 'Input penerimaan barang, batch, QC suhu'],
      ['OPERATOR_OUTBOUND', 'Operator Outbound', 'Input Sales Order, konfirmasi pengeluaran barang'],
      ['PETUGAS_GUDANG', 'Petugas Gudang', 'Picking, breakdown UOM, log suhu, stock opname'],
      ['DRIVER', 'Pengemudi / Driver', 'Konfirmasi pengiriman dan Proof of Delivery'],
      ['STAF_FINANCE', 'Staf Akuntansi/Finance', 'Akses modul akuntansi, jurnal, dan laporan keuangan'],
      ['MANAJER_GUDANG', 'Manajer Gudang', 'Supervisi operasional gudang dan laporan stok'],
      ['OWNER', 'Pemilik / Owner', 'Akses baca seluruh laporan keuangan dan dasbor eksekutif'],
    ];

    for (const [code, name, desc] of roles) {
      await client.query(
        `INSERT INTO roles (role_code, role_name, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (role_code) DO UPDATE SET role_name = EXCLUDED.role_name, description = EXCLUDED.description`,
        [code, name, desc]
      );
    }

    // 2. USERS
    console.log('Seeding users...');
    const passwordHash = await bcrypt.hash('password123', 10);
    const users = [
      ['USR-0001', 'Bambang Pratama', 'admin_gudang', passwordHash, 'bambang.pratama@frostflow.id', '081234567890'],
      ['USR-0002', 'Nadia Rahma', 'nadia_ops', passwordHash, 'nadia.rahma@frostflow.id', '081234567891'],
      ['USR-0003', 'Hendra Wijaya', 'hendra_finance', passwordHash, 'hendra.wijaya@frostflow.id', '081234567892'],
      ['USR-0004', 'Siti Rahma', 'siti_inbound', passwordHash, 'siti.rahma@frostflow.id', '081234567893'],
    ];

    const userMap = {};
    for (const [code, name, username, hash, email, phone] of users) {
      const res = await client.query(
        `INSERT INTO users (user_code, full_name, username, password_hash, email, phone, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name, password_hash = EXCLUDED.password_hash
         RETURNING id, username`,
        [code, name, username, hash, email, phone]
      );
      userMap[username] = res.rows[0].id;
    }

    // Role mapping
    const roleRows = await client.query(`SELECT id, role_code FROM roles`);
    const roleMap = {};
    roleRows.rows.forEach(r => roleMap[r.role_code] = r.id);

    const userRoleAssignments = [
      [userMap['admin_gudang'], roleMap['ADMIN_SISTEM']],
      [userMap['admin_gudang'], roleMap['MANAJER_GUDANG']],
      [userMap['nadia_ops'], roleMap['PETUGAS_GUDANG']],
      [userMap['nadia_ops'], roleMap['OPERATOR_OUTBOUND']],
      [userMap['hendra_finance'], roleMap['STAF_FINANCE']],
      [userMap['siti_inbound'], roleMap['OPERATOR_INBOUND']],
    ];

    for (const [uid, rid] of userRoleAssignments) {
      if (uid && rid) {
        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [uid, rid]
        );
      }
    }

    // 3. NOTIFICATION TYPES
    console.log('Seeding notification types...');
    const notifTypes = [
      ['TEMP_ANOMALY', 'Suhu freezer melebihi atau di bawah batas ambang'],
      ['NEAR_EXPIRED_7D', 'Produk akan kedaluwarsa dalam 7 hari'],
      ['NEAR_EXPIRED_3D', 'Produk akan kedaluwarsa dalam 3 hari'],
      ['EXPIRED_TODAY', 'Produk kedaluwarsa hari ini'],
      ['LOW_STOCK', 'Stok produk di bawah batas minimum'],
      ['SO_CONFIRMED', 'Sales Order telah dikonfirmasi'],
      ['PO_RECEIVED', 'Purchase Order telah diterima sepenuhnya'],
      ['JOURNAL_UNBALANCED', 'Jurnal tidak seimbang — memerlukan koreksi'],
      ['RETURN_QUARANTINE', 'Barang retur masuk ke zona karantina'],
    ];

    for (const [code, desc] of notifTypes) {
      await client.query(
        `INSERT INTO notification_types (type_code, description)
         VALUES ($1, $2)
         ON CONFLICT (type_code) DO NOTHING`,
        [code, desc]
      );
    }

    // 4. FREEZER LOCATIONS
    console.log('Seeding freezer locations...');
    const freezers = [
      ['FRZ-A1', 'Freezer Zone A - Rak 1', 'A', 5000, -25.0, -18.0, false],
      ['FRZ-A2', 'Freezer Zone A - Rak 2', 'A', 5000, -25.0, -18.0, false],
      ['FRZ-B1', 'Freezer Zone B - Rak 1', 'B', 5000, -25.0, -18.0, false],
      ['FRZ-B2', 'Freezer Zone B - Rak 2', 'B', 5000, -25.0, -18.0, false],
      ['FRZ-C1', 'Freezer Zone C - Rak 1', 'C', 3000, -25.0, -18.0, false],
      ['KRN-01', 'Zona Karantina 1', 'KARANTINA', 1000, -18.0, -10.0, true],
    ];

    for (const [code, name, zone, cap, minT, maxT, isQ] of freezers) {
      await client.query(
        `INSERT INTO freezer_locations (location_code, location_name, zone, capacity_pcs, min_temp, max_temp, is_quarantine)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (location_code) DO UPDATE SET capacity_pcs = EXCLUDED.capacity_pcs`,
        [code, name, zone, cap, minT, maxT, isQ]
      );
    }

    // 5. SUPPLIERS
    console.log('Seeding suppliers...');
    const supplierRes = await client.query(
      `INSERT INTO suppliers (supplier_code, name, contact_person, phone, email, address, payment_term_days, is_active)
       VALUES ('SUP-001', 'PT. INDO VAN HOUTEN (Ice Kream Korudo)', 'Sales PT Indo Van Houten', '021-88991234', 'sales@indovanhouten.co.id', 'Kawasan Industri Pulogadung, Jakarta Timur', 30, true)
       ON CONFLICT (supplier_code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    const supplierId = supplierRes.rows[0].id;

    // 6. CUSTOMER CATEGORIES & CUSTOMERS
    console.log('Seeding customer categories & customers...');
    const custCats = [
      ['MT', 'Modern Trade', 'Supermarket, Hypermarket, Minimarket chain', 0.00],
      ['GT', 'General Trade', 'Toko kelontong, warung, pengecer tradisional', 0.00],
      ['HOREKA', 'Horeka', 'Hotel, Restoran, Kafe', 0.00],
      ['AGEN', 'Agen / Grosir', 'Agen distributor dan grosir wilayah', 5.00],
    ];
    const catMap = {};
    for (const [code, name, desc, disc] of custCats) {
      const res = await client.query(
        `INSERT INTO customer_categories (category_code, category_name, description, discount_pct)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (category_code) DO UPDATE SET category_name = EXCLUDED.category_name
         RETURNING id, category_code`,
        [code, name, desc, disc]
      );
      catMap[code] = res.rows[0].id;
    }

    const customers = [
      ['CUST-0001', 'Toko Amanah Sejahtera', catMap['GT'], 'Budi Santoso', '081234567801', 'Jl. Raya Bogor No. 12', 'Jakarta Timur', 0],
      ['CUST-0002', 'Toko Berkah Jaya', catMap['GT'], 'Hj. Maryam', '081234567802', 'Jl. Juanda No. 45', 'Bekasi', 0],
      ['CUST-0003', 'Minimarket Fresh Express', catMap['MT'], 'Rian Saputra', '081234567803', 'Jl. Fatmawati No. 88', 'Jakarta Selatan', 14],
      ['CUST-0004', 'Warung Bu Minah', catMap['GT'], 'Bu Minah', '081234567804', 'Jl. Margonda No. 10', 'Depok', 0],
      ['CUST-0005', 'Kafe Kopi & Es Korudo', catMap['HOREKA'], 'Chef Aldo', '081234567805', 'Jl. Senopati No. 22', 'Jakarta Pusat', 7],
      ['CUST-0006', 'Agen Es Makmur Abadi', catMap['AGEN'], 'Koh Hendra', '081234567806', 'Jl. Daan Mogot No. 5', 'Tangerang', 30],
    ];

    for (const [code, name, catId, pic, phone, addr, city, top] of customers) {
      await client.query(
        `INSERT INTO customers (customer_code, name, category_id, pic_name, phone, address, city, payment_term_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (customer_code) DO UPDATE SET name = EXCLUDED.name`,
        [code, name, catId, pic, phone, addr, city, top]
      );
    }

    // 7. PRODUCT CATEGORIES
    console.log('Seeding product categories...');
    const prodCats = [
      ['CAT-STICK', 'Es Krim Stick', 'Es krim stik aneka rasa buah dan cokelat'],
      ['CAT-CONE', 'Es Krim Cone', 'Es krim cone renyah aneka topping'],
      ['CAT-CUP', 'Es Krim Cup', 'Es krim cup praktis'],
      ['CAT-BULK', 'Es Krim Bulk / Family Pack', 'Kemasan besar family pack dan ember horeka'],
    ];
    const prodCatMap = {};
    for (const [code, name, desc] of prodCats) {
      const res = await client.query(
        `INSERT INTO product_categories (category_code, category_name, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (category_code) DO UPDATE SET category_name = EXCLUDED.category_name
         RETURNING id, category_code`,
        [code, name, desc]
      );
      prodCatMap[code] = res.rows[0].id;
    }

    // 8. PRODUCTS & UOMS (27 Items)
    console.log('Seeding 27 master products & UOMs...');
    // Baca data produk dari frontend/src/lib/products-data.ts
    const productsDataContent = fs.readFileSync(path.join(__dirname, 'frontend/src/lib/products-data.ts'), 'utf-8');
    // Ekstrak objek MASTER_PRODUCTS
    const match = productsDataContent.match(/export const MASTER_PRODUCTS: ProductItem\[\] = (\[[\s\S]*?\]);\n/);
    if (!match) throw new Error('Could not parse MASTER_PRODUCTS from products-data.ts');
    
    // Evaluasi data produk
    const masterProducts = eval(match[1]);
    console.log(`Loaded ${masterProducts.length} products from products-data.ts`);

    const productDbMap = {}; // sku -> { id, dusUomId, pcsUomId, item }

    for (const p of masterProducts) {
      let catId = prodCatMap['CAT-STICK'];
      const nLower = p.name.toLowerCase();
      if (nLower.includes('cone')) catId = prodCatMap['CAT-CONE'];
      else if (nLower.includes('cup')) catId = prodCatMap['CAT-CUP'];
      else if (nLower.includes('family') || nLower.includes('bucket') || nLower.includes('bulk')) catId = prodCatMap['CAT-BULK'];

      const pRes = await client.query(
        `INSERT INTO products (sku, name, category_id, brand, min_temp, max_temp, shelf_life_days, is_active)
         VALUES ($1, $2, $3, 'Korudo', -25.0, -18.0, 365, true)
         ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, category_id = EXCLUDED.category_id
         RETURNING id`,
        [p.sku, p.name, catId]
      );
      const prodId = pRes.rows[0].id;

      const dusUomObj = (p.uoms || []).find(u => u.uomName === 'DUS');
      const conversionRatio = dusUomObj ? dusUomObj.conversionRatio : (p.uomRatio || 60);

      // Masukkan UOM: DUS & PCS
      const dusRes = await client.query(
        `INSERT INTO product_uoms (product_id, uom_name, conversion_factor, is_base_uom, is_buying_uom, is_selling_uom)
         VALUES ($1, 'DUS', $2, false, true, true)
         ON CONFLICT (product_id, uom_name) DO UPDATE SET conversion_factor = EXCLUDED.conversion_factor
         RETURNING id`,
        [prodId, conversionRatio]
      );

      const pcsRes = await client.query(
        `INSERT INTO product_uoms (product_id, uom_name, conversion_factor, is_base_uom, is_buying_uom, is_selling_uom)
         VALUES ($1, 'PCS', 1, true, false, true)
         ON CONFLICT (product_id, uom_name) DO UPDATE SET conversion_factor = 1
         RETURNING id`,
        [prodId]
      );

      productDbMap[p.sku] = {
        id: prodId,
        dusUomId: dusRes.rows[0].id,
        pcsUomId: pcsRes.rows[0].id,
        item: p,
        ratio: conversionRatio,
        hppPcs: p.hppPcs || 0,
        grosirPcs: p.grosirPricePcs || 0,
        eceranPcs: p.unitPricePcs || 0,
        hppDus: (p.hppPcs || 0) * conversionRatio,
        grosirDus: (p.grosirPricePcs || 0) * conversionRatio,
        eceranDus: (p.unitPricePcs || 0) * conversionRatio,
      };
    }

    // 9. PRODUCT CUSTOMER PRICES (Price Matrix)
    console.log('Seeding product prices (Price Matrix)...');
    for (const [sku, pInfo] of Object.entries(productDbMap)) {
      // Harga GT / Toko Biasa (Eceran)
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.dusUomId, catMap['GT'], pInfo.eceranDus]
      );
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.pcsUomId, catMap['GT'], pInfo.eceranPcs]
      );

      // Harga AGEN (Grosir)
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.dusUomId, catMap['AGEN'], pInfo.grosirDus]
      );
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.pcsUomId, catMap['AGEN'], pInfo.grosirPcs]
      );

      // MT & HOREKA default
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.dusUomId, catMap['MT'], pInfo.eceranDus]
      );
      await client.query(
        `INSERT INTO product_customer_prices (product_id, product_uom_id, category_id, price)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price`,
        [pInfo.id, pInfo.dusUomId, catMap['HOREKA'], pInfo.grosirDus]
      );
    }

    // 10. CHART OF ACCOUNTS (COA)
    console.log('Seeding Chart of Accounts (COA)...');
    const coaList = [
      // ASSETS
      ['1000', 'Aset / Aktiva', 'ASSET', 'DEBIT', 1, true, null],
      ['1100', 'Aset Lancar', 'ASSET', 'DEBIT', 2, true, null],
      ['1-10100', 'Kas Operasional', 'ASSET', 'DEBIT', 3, false, null],
      ['1-10200', 'Bank BCA', 'ASSET', 'DEBIT', 3, false, null],
      ['1-10300', 'Piutang Usaha / Dagang', 'ASSET', 'DEBIT', 3, false, null],
      ['1-10400', 'Persediaan Es Krim', 'ASSET', 'DEBIT', 3, false, null],
      ['1-10500', 'Uang Muka Pembelian', 'ASSET', 'DEBIT', 3, false, null],
      ['1200', 'Aset Tetap', 'ASSET', 'DEBIT', 2, true, null],
      ['1-20100', 'Peralatan Cold Storage & Freezer', 'ASSET', 'DEBIT', 3, false, null],
      ['1-20200', 'Akumulasi Penyusutan Peralatan', 'ASSET', 'CREDIT', 3, false, null],

      // LIABILITIES
      ['2000', 'Kewajiban / Liabilitas', 'LIABILITY', 'CREDIT', 1, true, null],
      ['2100', 'Kewajiban Jangka Pendek', 'LIABILITY', 'CREDIT', 2, true, null],
      ['2-10100', 'Pinjaman Perorangan (Kas Awal)', 'LIABILITY', 'CREDIT', 3, false, null],
      ['2-10200', 'Utang Usaha / Dagang', 'LIABILITY', 'CREDIT', 3, false, null],
      ['2-10300', 'Beban Akrual / Utang Biaya', 'LIABILITY', 'CREDIT', 3, false, null],

      // EQUITY
      ['3000', 'Ekuitas', 'EQUITY', 'CREDIT', 1, true, null],
      ['3-10100', 'Modal Pemilik', 'EQUITY', 'CREDIT', 3, false, null],
      ['3-10200', 'Laba Ditahan', 'EQUITY', 'CREDIT', 3, false, null],
      ['3-10300', 'Laba Tahun Berjalan', 'EQUITY', 'CREDIT', 3, false, null],

      // REVENUE
      ['4000', 'Pendapatan', 'REVENUE', 'CREDIT', 1, true, null],
      ['4-10100', 'Pendapatan Penjualan Es Krim', 'REVENUE', 'CREDIT', 3, false, null],
      ['4-10200', 'Potongan Penjualan / Diskon', 'REVENUE', 'DEBIT', 3, false, null],
      ['4-10300', 'Retur Penjualan', 'REVENUE', 'DEBIT', 3, false, null],

      // COGS
      ['5000', 'Harga Pokok Penjualan', 'COGS', 'DEBIT', 1, true, null],
      ['5-10100', 'Beban Pokok Penjualan (HPP)', 'COGS', 'DEBIT', 3, false, null],

      // EXPENSES
      ['6000', 'Beban Operasional', 'EXPENSE', 'DEBIT', 1, true, null],
      ['6-10100', 'Beban Listrik Cold Storage', 'EXPENSE', 'DEBIT', 3, false, null],
      ['6-10200', 'Beban Gaji Karyawan', 'EXPENSE', 'DEBIT', 3, false, null],
      ['6-10300', 'Beban Transportasi & Bahan Bakar', 'EXPENSE', 'DEBIT', 3, false, null],
      ['6-10400', 'Beban Pemeliharaan & Servis Freezer', 'EXPENSE', 'DEBIT', 3, false, null],
      ['6-10500', 'Beban Kerusakan / Spoilage Barang', 'EXPENSE', 'DEBIT', 3, false, null],
    ];

    const coaMap = {};
    for (const [code, name, type, norm, lvl, isHdr, parent] of coaList) {
      const res = await client.query(
        `INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, level, is_header, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         ON CONFLICT (account_code) DO UPDATE SET account_name = EXCLUDED.account_name
         RETURNING id, account_code`,
        [code, name, type, norm, lvl, isHdr]
      );
      coaMap[code] = res.rows[0].id;
    }

    // 11. INITIAL JOURNAL ENTRY (Kas Awal Rp 121.000.000 dari Pinjaman Perorangan)
    console.log('Seeding initial journal entry (Kas Awal Rp 121.000.000)...');
    const existingJv = await client.query(
      `SELECT id FROM journal_entries WHERE entry_number = 'JV-202610-0001'`
    );

    let jvId;
    if (existingJv.rows.length === 0) {
      const jvRes = await client.query(
        `INSERT INTO journal_entries (entry_number, transaction_date, reference_type, reference_code, description, total_debit, total_credit, is_posted, posted_at, created_by)
         VALUES ('JV-202610-0001', '2026-10-01', 'MANUAL', 'SETORAN-KAS-001', 'Setoran kas awal dari Pinjaman Perorangan untuk modal operasional distributor es krim', 121000000.00, 121000000.00, true, '2026-10-01 08:00:00', $1)
         RETURNING id`,
        [userMap['admin_gudang']]
      );
      jvId = jvRes.rows[0].id;

      // Line 1: Debit Kas Operasional (1-10100)
      await client.query(
        `INSERT INTO journal_lines (journal_id, account_id, description, debit_amount, credit_amount)
         VALUES ($1, $2, 'Kas awal operasional di bank/kas', 121000000.00, 0.00)`,
        [jvId, coaMap['1-10100']]
      );

      // Line 2: Credit Pinjaman Perorangan (2-10100)
      await client.query(
        `INSERT INTO journal_lines (journal_id, account_id, description, debit_amount, credit_amount)
         VALUES ($1, $2, 'Pinjaman perorangan untuk kas awal modal kerja', 0.00, 121000000.00)`,
        [jvId, coaMap['2-10100']]
      );
      console.log('✅ Journal entry JV-202610-0001 inserted (Debit Kas: 121M, Credit Pinjaman: 121M)');
    } else {
      console.log('Journal entry JV-202610-0001 already exists.');
    }

    // 12. PURCHASE ORDER PO-DIS10114 (DRAFT, Rp 40.790.214)
    console.log('Seeding PO-DIS10114 (Status: DRAFT)...');
    // Hapus PO lama jika ada untuk diisi ulang dengan data akurat
    await client.query(`DELETE FROM purchase_orders WHERE po_number = 'PO-DIS10114'`);

    const poRes = await client.query(
      `INSERT INTO purchase_orders (po_number, supplier_id, order_date, expected_date, status, notes, total_amount, created_by)
       VALUES ('PO-DIS10114', $1, '2026-10-29', '2026-10-29', 'DRAFT', 'PO Perdana Distributor Ice Kream Korudo. Posisi barang belum diterima di QC.', 40790214.00, $2)
       RETURNING id`,
      [supplierId, userMap['admin_gudang']]
    );
    const poId = poRes.rows[0].id;

    // Baca data items dari po/page.tsx
    const poPageContent = fs.readFileSync(path.join(__dirname, 'frontend/src/app/inbound/po/page.tsx'), 'utf-8');
    const startIdx = poPageContent.indexOf('items: [');
    const endIdx = poPageContent.indexOf('],\n    notes:', startIdx);
    if (startIdx !== -1 && endIdx !== -1) {
      const arrayStr = poPageContent.substring(startIdx + 7, endIdx + 1);
      const poItems = eval(arrayStr);
      let insertedCount = 0;
      let sum = 0;
      for (const item of poItems) {
        const pInfo = productDbMap[item.sku];
        if (!pInfo) {
          console.warn(`Product SKU not found in DB: ${item.sku}`);
          continue;
        }
        await client.query(
          `INSERT INTO purchase_order_items (po_id, product_id, product_uom_id, ordered_qty, received_qty, unit_price)
           VALUES ($1, $2, $3, $4, 0, $5)`,
          [poId, pInfo.id, pInfo.dusUomId, item.orderedQty, item.unitPrice]
        );
        insertedCount++;
        sum += (item.orderedQty * item.unitPrice);
      }
      console.log(`✅ PO-DIS10114 inserted with ${insertedCount} items. Total sum: Rp ${sum.toLocaleString('id-ID')}`);
    } else {
      console.warn('Could not locate PO items in po/page.tsx');
    }

    console.log('\n======================================================');
    console.log('🎉 DATABASE SEEDING COMPLETED SUCCESSFULLY!');
    console.log('All master data, users, COA, initial journals, and PO');
    console.log('are now permanently stored in PostgreSQL!');
    console.log('======================================================\n');

  } catch (err) {
    console.error('❌ SEEDING FAILED:', err);
  } finally {
    await client.end();
  }
}

seedDatabase();

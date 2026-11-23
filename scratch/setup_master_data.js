const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();
  console.log('Connected to PostgreSQL.');

  // 1. Chart of Accounts: PPN Masukan & PPN Keluaran
  console.log('--- Checking & Inserting PPN in COA ---');
  await client.query(`
    INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, is_active, is_deleted, created_at, updated_at)
    VALUES 
      ('1-10600', 'PPN Masukan (Pajak Masukan Pembelian)', 'ASSET', 'DEBIT', true, false, NOW(), NOW())
    ON CONFLICT (account_code) DO NOTHING;
  `);

  await client.query(`
    INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, is_active, is_deleted, created_at, updated_at)
    VALUES 
      ('2-10400', 'PPN Keluaran (Pajak Keluaran Penjualan)', 'LIABILITY', 'CREDIT', true, false, NOW(), NOW())
    ON CONFLICT (account_code) DO NOTHING;
  `);
  console.log('COA PPN ensured.');

  // 2. Master Pos Biaya (Expense Categories)
  console.log('--- Inserting Master Pos Biaya ---');
  const expenseCategories = [
    {
      code: 'EXP-AST-CONT',
      name: 'Biaya Pembelian refeer container',
      category_group: 'COLD_CHAIN_ENERGY',
      account_code: '1-20100',
      description: 'Pengadaan unit Reefer Container pendingin untuk kapasitas cold storage tambahan.'
    },
    {
      code: 'EXP-AST-FRZ-SLD',
      name: 'Biaya Pembelian Glass Sliding Freezer',
      category_group: 'MAINTENANCE',
      account_code: '1-20100',
      description: 'Pengadaan Freezer Sliding Kaca untuk operasional display & staging es krim.'
    },
    {
      code: 'EXP-OPS-SUPLAY',
      name: 'Biaya Pembelian Suplay operasional',
      category_group: 'SUPPLIES',
      account_code: '6-10600',
      description: 'Pengadaan perlengkapan dan supply operasional gudang serta armada pengiriman.'
    }
  ];

  for (const cat of expenseCategories) {
    const existing = await client.query('SELECT id FROM expense_categories WHERE code = $1', [cat.code]);
    if (existing.rows.length === 0) {
      await client.query(`
        INSERT INTO expense_categories (code, name, category_group, account_code, description, is_active, is_deleted, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, true, false, NOW(), NOW())
      `, [cat.code, cat.name, cat.category_group, cat.account_code, cat.description]);
      console.log(`Inserted expense category: ${cat.name} (${cat.code})`);
    } else {
      console.log(`Expense category ${cat.code} already exists.`);
    }
  }

  // 3. Master Products: JEROOK & Snow Flower
  console.log('--- Inserting Master Products: JEROOK & Snow Flower ---');
  
  // A. JEROOK (Identical to Rainbow Frost KRD-RNF-50)
  const rainbowFrost = await client.query(`SELECT * FROM products WHERE sku = 'KRD-RNF-50'`);
  const rf = rainbowFrost.rows[0];
  
  let jerookId;
  const existingJerook = await client.query(`SELECT id FROM products WHERE sku = 'KRD-JRK-50'`);
  if (existingJerook.rows.length === 0) {
    const insertRes = await client.query(`
      INSERT INTO products (
        sku, name, category_id, brand, description,
        min_temp, max_temp, shelf_life_days,
        is_active, is_deleted, created_at, updated_at
      ) VALUES (
        'KRD-JRK-50', 'JEROOK', $1, 'Korudo', 'Es krim stik varian rasa jeruk segar Korudo Ice Cream (Spesifikasi sama dengan Rainbow Frost)',
        -25.00, -18.00, 365,
        true, false, NOW(), NOW()
      ) RETURNING id;
    `, [rf ? rf.category_id : 1]);
    jerookId = insertRes.rows[0].id;
    console.log(`Inserted product JEROOK with ID: ${jerookId}`);

    // Insert UOMs for JEROOK: PCS & DUS (50 pcs)
    await client.query(`
      INSERT INTO product_uoms (product_id, uom_name, conversion_factor, is_base_uom, is_buying_uom, is_selling_uom, is_active, created_at, updated_at)
      VALUES 
        ($1, 'PCS', 1, true, false, true, true, NOW(), NOW()),
        ($1, 'DUS', 50, false, true, true, true, NOW(), NOW())
      ON CONFLICT (product_id, uom_name) DO NOTHING;
    `, [jerookId]);
    console.log(`Inserted UOMs for JEROOK (DUS 50 Pcs & PCS).`);

    // Copy Customer Prices from Rainbow Frost if any
    if (rf) {
      const rfPrices = await client.query(`SELECT * FROM product_customer_prices WHERE product_id = $1`, [rf.id]);
      for (const pr of rfPrices.rows) {
        await client.query(`
          INSERT INTO product_customer_prices (
            product_id, customer_category_id, price, minimum_order_qty, is_active, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, true, NOW(), NOW())
          ON CONFLICT DO NOTHING;
        `, [jerookId, pr.customer_category_id, pr.price, pr.minimum_order_qty]);
      }
      console.log(`Copied ${rfPrices.rows.length} customer prices for JEROOK.`);
    }
  } else {
    jerookId = existingJerook.rows[0].id;
    console.log(`Product JEROOK already exists with ID: ${jerookId}`);
  }

  // B. Snow Flower (Identical to Chocolate Fully KRD-CHF-60)
  const chocFully = await client.query(`SELECT * FROM products WHERE sku = 'KRD-CHF-60'`);
  const cf = chocFully.rows[0];

  let snowFlowerId;
  const existingSnowFlower = await client.query(`SELECT id FROM products WHERE sku = 'KRD-SNF-60'`);
  if (existingSnowFlower.rows.length === 0) {
    const insertRes = await client.query(`
      INSERT INTO products (
        sku, name, category_id, brand, description,
        min_temp, max_temp, shelf_life_days,
        is_active, is_deleted, created_at, updated_at
      ) VALUES (
        'KRD-SNF-60', 'Snow Flower', $1, 'Korudo', 'Es krim stik varian Snow Flower Korudo Ice Cream (Spesifikasi sama dengan Chocolate Fully)',
        -25.00, -18.00, 365,
        true, false, NOW(), NOW()
      ) RETURNING id;
    `, [cf ? cf.category_id : 1]);
    snowFlowerId = insertRes.rows[0].id;
    console.log(`Inserted product Snow Flower with ID: ${snowFlowerId}`);

    // Insert UOMs for Snow Flower: PCS & DUS (60 pcs)
    await client.query(`
      INSERT INTO product_uoms (product_id, uom_name, conversion_factor, is_base_uom, is_buying_uom, is_selling_uom, is_active, created_at, updated_at)
      VALUES 
        ($1, 'PCS', 1, true, false, true, true, NOW(), NOW()),
        ($1, 'DUS', 60, false, true, true, true, NOW(), NOW())
      ON CONFLICT (product_id, uom_name) DO NOTHING;
    `, [snowFlowerId]);
    console.log(`Inserted UOMs for Snow Flower (DUS 60 Pcs & PCS).`);

    // Copy Customer Prices from Chocolate Fully if any
    if (cf) {
      const cfPrices = await client.query(`SELECT * FROM product_customer_prices WHERE product_id = $1`, [cf.id]);
      for (const pr of cfPrices.rows) {
        await client.query(`
          INSERT INTO product_customer_prices (
            product_id, customer_category_id, price, minimum_order_qty, is_active, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, true, NOW(), NOW())
          ON CONFLICT DO NOTHING;
        `, [snowFlowerId, pr.customer_category_id, pr.price, pr.minimum_order_qty]);
      }
      console.log(`Copied ${cfPrices.rows.length} customer prices for Snow Flower.`);
    }
  } else {
    snowFlowerId = existingSnowFlower.rows[0].id;
    console.log(`Product Snow Flower already exists with ID: ${snowFlowerId}`);
  }

  console.log('--- ALL MASTER DATA INITIALIZATION COMPLETED SUCCESSFULLY ---');
  await client.end();
}

run().catch(console.error);

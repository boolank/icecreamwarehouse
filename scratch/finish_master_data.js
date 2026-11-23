const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  // 1. Copy prices for JEROOK
  const jerook = (await client.query(`SELECT id FROM products WHERE sku = 'KRD-JRK-50'`)).rows[0];
  if (jerook) {
    const rfDusUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = 6 AND uom_name = 'DUS'`)).rows[0]?.id;
    const rfPcsUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = 6 AND uom_name = 'PCS'`)).rows[0]?.id;
    const jrDusUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = $1 AND uom_name = 'DUS'`, [jerook.id])).rows[0]?.id;
    const jrPcsUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = $1 AND uom_name = 'PCS'`, [jerook.id])).rows[0]?.id;

    const rfPrices = (await client.query(`SELECT * FROM product_customer_prices WHERE product_id = 6`)).rows;
    for (const pr of rfPrices) {
      const targetUomId = pr.product_uom_id === rfDusUom ? jrDusUom : jrPcsUom;
      if (targetUomId) {
        await client.query(`
          INSERT INTO product_customer_prices (
            product_id, product_uom_id, category_id, price, effective_date, is_active, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, NOW(), true, NOW(), NOW())
          ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price;
        `, [jerook.id, targetUomId, pr.category_id, pr.price]);
      }
    }
    console.log(`Configured prices for JEROOK.`);
  }

  // 2. Insert Snow Flower
  const cf = (await client.query(`SELECT * FROM products WHERE sku = 'KRD-CHF-60'`)).rows[0];
  let snowFlower = (await client.query(`SELECT id FROM products WHERE sku = 'KRD-SNF-60'`)).rows[0];

  if (!snowFlower) {
    const ins = await client.query(`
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
    snowFlower = ins.rows[0];
    console.log(`Inserted product Snow Flower with ID: ${snowFlower.id}`);

    await client.query(`
      INSERT INTO product_uoms (product_id, uom_name, conversion_factor, is_base_uom, is_buying_uom, is_selling_uom, is_active, created_at, updated_at)
      VALUES 
        ($1, 'PCS', 1, true, false, true, true, NOW(), NOW()),
        ($1, 'DUS', 60, false, true, true, true, NOW(), NOW())
      ON CONFLICT (product_id, uom_name) DO NOTHING;
    `, [snowFlower.id]);
    console.log(`Inserted UOMs for Snow Flower.`);
  }

  // Prices for Snow Flower
  const cfDusUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = 11 AND uom_name = 'DUS'`)).rows[0]?.id;
  const cfPcsUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = 11 AND uom_name = 'PCS'`)).rows[0]?.id;
  const sfDusUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = $1 AND uom_name = 'DUS'`, [snowFlower.id])).rows[0]?.id;
  const sfPcsUom = (await client.query(`SELECT id FROM product_uoms WHERE product_id = $1 AND uom_name = 'PCS'`, [snowFlower.id])).rows[0]?.id;

  const cfPrices = (await client.query(`SELECT * FROM product_customer_prices WHERE product_id = 11`)).rows;
  for (const pr of cfPrices) {
    const targetUomId = pr.product_uom_id === cfDusUom ? sfDusUom : sfPcsUom;
    if (targetUomId) {
      await client.query(`
        INSERT INTO product_customer_prices (
          product_id, product_uom_id, category_id, price, effective_date, is_active, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, NOW(), true, NOW(), NOW())
        ON CONFLICT (product_id, product_uom_id, category_id) DO UPDATE SET price = EXCLUDED.price;
      `, [snowFlower.id, targetUomId, pr.category_id, pr.price]);
    }
  }
  console.log(`Configured prices for Snow Flower.`);

  console.log('--- ALL PRODUCTS & EXPENSE MASTER DATA READY ---');
  await client.end();
}

run().catch(console.error);

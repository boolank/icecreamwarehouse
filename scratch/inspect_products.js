const { Client } = require('pg');

async function run() {
  const c = new Client({
    host: 'localhost',
    port: 5432,
    database: 'icecream_wms_db',
    user: 'wms_user',
    password: 'SuperS3cr3tPass!'
  });
  await c.connect();

  const res = await c.query(`
    SELECT p.id, p.sku, p.name, p.brand, p.category_id, p.min_temp, p.max_temp, p.shelf_life_days
    FROM products p
    WHERE p.name ILIKE '%Rainbow%' OR p.name ILIKE '%Chocolate Fully%'
  `);
  console.log('Target products in DB:', res.rows);

  for (const prod of res.rows) {
    const uoms = await c.query('SELECT * FROM product_uoms WHERE product_id = $1', [prod.id]);
    console.log(`UOMs for ${prod.name} (id: ${prod.id}):`, uoms.rows);
  }

  // Check if JEROOK or Snow Flower already exist
  const existing = await c.query(`
    SELECT * FROM products WHERE name ILIKE '%JEROOK%' OR name ILIKE '%Snow Flower%'
  `);
  console.log('Existing JEROOK / Snow Flower:', existing.rows);

  await c.end();
}

run().catch(console.error);

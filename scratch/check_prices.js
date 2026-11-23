const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- Rainbow Frost Prices ---');
  const rf = await client.query(`SELECT * FROM product_customer_prices WHERE product_id = 6`);
  console.log(rf.rows);

  console.log('--- Chocolate Fully Prices ---');
  const cf = await client.query(`SELECT * FROM product_customer_prices WHERE product_id = 11`);
  console.log(cf.rows);

  // Also check JEROOK UOMs
  const jrUom = await client.query(`SELECT * FROM product_uoms WHERE product_id IN (SELECT id FROM products WHERE sku = 'KRD-JRK-50')`);
  console.log('JEROOK UOMs:', jrUom.rows);

  await client.end();
}

run().catch(console.error);

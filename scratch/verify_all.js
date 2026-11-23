const { Client } = require('pg');
const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function verify() {
  await client.connect();
  const prods = await client.query("SELECT id, sku, name FROM products WHERE sku IN ('KRD-JRK-50', 'KRD-SNF-60')");
  console.log('Verified Products:', prods.rows);
  const cats = await client.query("SELECT id, code, name FROM expense_categories WHERE code IN ('EXP-AST-CONT', 'EXP-AST-FRZ-SLD', 'EXP-OPS-SUPLAY')");
  console.log('Verified Expense Categories:', cats.rows);
  const pos = await client.query("SELECT po_number, total_amount FROM purchase_orders ORDER BY id DESC LIMIT 3");
  console.log('Verified POs:', pos.rows);
  await client.end();
}

verify().catch(console.error);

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
  const res = await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
  console.log('Tables:', res.rows.map(r => r.table_name));

  // Check columns of purchase_orders for any payment columns
  const poCols = await c.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'purchase_orders'");
  console.log('PO columns:', poCols.rows.map(r => r.column_name));

  await c.end();
}
run().catch(console.error);

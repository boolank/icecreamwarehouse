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
  const res = await c.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'purchase_orders'");
  console.log('Columns in purchase_orders:', res.rows.map(r => `${r.column_name} (${r.data_type})`));
  
  const pos = await c.query("SELECT id, po_number, supplier_id, order_date, status, total_amount FROM purchase_orders");
  console.log('Current POs in DB:', pos.rows);

  const poItems = await c.query("SELECT * FROM purchase_order_items");
  console.log('Current PO Items count:', poItems.rows.length);

  await c.end();
}
run().catch(console.error);

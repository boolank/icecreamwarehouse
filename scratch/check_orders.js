const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- ALL PURCHASE ORDERS ---');
  const pos = await client.query(`SELECT id, po_number, status, payment_status, total_amount, paid_amount FROM purchase_orders`);
  console.table(pos.rows);

  console.log('--- ALL SALES ORDERS ---');
  const sos = await client.query(`SELECT id, so_number, status, total_amount, subtotal, discount_amount FROM sales_orders`);
  console.table(sos.rows);

  console.log('--- ALL JOURNAL ENTRIES ---');
  const jes = await client.query(`
    SELECT je.id, je.entry_number, je.reference_type, je.reference_code, je.total_debit, je.total_credit, je.description 
    FROM journal_entries je
    ORDER BY je.id ASC
  `);
  console.table(jes.rows);

  await client.end();
}

run().catch(console.error);

const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- 1. Purchase Orders & Payment Status ---');
  const pos = await client.query(`
    SELECT id, po_number, status, payment_status, total_amount, paid_amount 
    FROM purchase_orders
  `);
  console.log(pos.rows);

  console.log('--- 2. Supplier Payments ---');
  const supPay = await client.query(`SELECT * FROM supplier_payments`);
  console.log(supPay.rows);

  console.log('--- 3. Sales Orders & Payment Status ---');
  const sos = await client.query(`
    SELECT id, so_number, status, payment_status, total_amount, paid_amount 
    FROM sales_orders
  `);
  console.log(sos.rows);

  console.log('--- 4. Customer Payments ---');
  const custPay = await client.query(`SELECT * FROM customer_payments`);
  console.log(custPay.rows);

  console.log('--- 5. Journal Lines for Account 1-10300 (Piutang) & 2-10200 (Utang) & 1-10200 (Bank) ---');
  const jl = await client.query(`
    SELECT jl.id, coa.account_code, coa.account_name, jl.debit_amount, jl.credit_amount, 
           je.entry_number, je.reference_type, je.reference_code, je.description
    FROM journal_lines jl
    JOIN chart_of_accounts coa ON coa.id = jl.account_id
    JOIN journal_entries je ON je.id = jl.journal_id
    WHERE coa.account_code IN ('1-10200', '1-10300', '2-10200', '1120', '2101')
    ORDER BY jl.id ASC
  `);
  console.log(jl.rows);

  await client.end();
}

run().catch(console.error);

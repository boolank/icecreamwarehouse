const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- 1. Semua Journal Entries ---');
  const je = await client.query(`
    SELECT id, entry_number, transaction_date, reference_type, reference_code, description, total_debit, total_credit, is_posted 
    FROM journal_entries 
    ORDER BY id ASC
  `);
  console.log(je.rows);

  console.log('--- 2. Saldo Trial Balance per COA (Semua Akun) ---');
  const tb = await client.query(`
    SELECT 
      c.id, c.account_code, c.account_name, c.account_type, c.normal_balance,
      COALESCE(SUM(jl.debit_amount), 0) AS total_debit,
      COALESCE(SUM(jl.credit_amount), 0) AS total_credit,
      CASE 
        WHEN c.normal_balance = 'DEBIT' THEN COALESCE(SUM(jl.debit_amount), 0) - COALESCE(SUM(jl.credit_amount), 0)
        ELSE COALESCE(SUM(jl.credit_amount), 0) - COALESCE(SUM(jl.debit_amount), 0)
      END AS ending_balance
    FROM chart_of_accounts c
    LEFT JOIN journal_lines jl ON jl.account_id = c.id
    LEFT JOIN journal_entries e ON e.id = jl.journal_id AND e.is_posted = true
    GROUP BY c.id, c.account_code, c.account_name, c.account_type, c.normal_balance
    HAVING COALESCE(SUM(jl.debit_amount), 0) > 0 OR COALESCE(SUM(jl.credit_amount), 0) > 0
    ORDER BY c.account_code ASC
  `);
  console.table(tb.rows);

  console.log('--- 3. Purchase Orders status & paid_amount ---');
  const pos = await client.query(`SELECT id, po_number, status, payment_status, total_amount, paid_amount FROM purchase_orders`);
  console.table(pos.rows);

  console.log('--- 4. Sales Orders ---');
  const sos = await client.query(`SELECT id, so_number, status, total_amount FROM sales_orders`);
  console.table(sos.rows);

  console.log('--- 5. Customer Payments table ---');
  try {
    const cp = await client.query(`SELECT * FROM customer_payments`);
    console.table(cp.rows);
  } catch (e) {
    console.log('customer_payments table query error:', e.message);
  }

  await client.end();
}

run().catch(console.error);

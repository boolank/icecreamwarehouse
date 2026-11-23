const { Client } = require('pg');
const c = new Client({ connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db' });

async function run() {
  await c.connect();
  const res = await c.query(`
    SELECT id, entry_number, transaction_date, reference_type, reference_code, description, total_debit, total_credit
    FROM journal_entries
    ORDER BY id;
  `);
  console.log(JSON.stringify(res.rows, null, 2));
  await c.end();
}

run().catch(console.error);

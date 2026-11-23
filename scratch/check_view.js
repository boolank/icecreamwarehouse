const { Client } = require('pg');

async function checkView() {
  const client = new Client({
    connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
  });
  await client.connect();
  const res = await client.query("SELECT pg_get_viewdef('v_trial_balance', true);");
  console.log("VIEW DEF:", res.rows[0].pg_get_viewdef);

  const entriesRes = await client.query("SELECT id, entry_number, transaction_date, reference_type, total_debit, total_credit, description FROM journal_entries ORDER BY id DESC LIMIT 5;");
  console.log("JOURNAL ENTRIES:", entriesRes.rows);

  await client.end();
}

checkView().catch(console.error);

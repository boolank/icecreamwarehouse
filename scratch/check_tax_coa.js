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

  const res = await c.query("SELECT id, account_code, account_name, account_type FROM chart_of_accounts WHERE account_name ILIKE '%pajak%' OR account_name ILIKE '%ppn%' OR account_name ILIKE '%uang muka%'");
  console.log('Tax/Advance accounts in COA:', res.rows);

  // Also check all 1-xxx and 2-xxx accounts
  const all12 = await c.query("SELECT id, account_code, account_name, account_type FROM chart_of_accounts WHERE account_code LIKE '1%' OR account_code LIKE '2%' ORDER BY account_code");
  console.log('All 1-xxx & 2-xxx accounts:', all12.rows);

  await c.end();
}

run().catch(console.error);

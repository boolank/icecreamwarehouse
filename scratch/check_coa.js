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
  const res = await c.query("SELECT id, account_code, account_name, account_type FROM chart_of_accounts WHERE account_type IN ('ASSET', 'LIABILITY') ORDER BY account_code");
  console.log('Asset & Liability accounts:', res.rows);
  await c.end();
}
run().catch(console.error);

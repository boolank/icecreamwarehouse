const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  const coa = await client.query(`
    SELECT id, account_code, account_name, account_type, normal_balance 
    FROM chart_of_accounts 
    ORDER BY account_code ASC
  `);
  console.log('COA List:');
  coa.rows.forEach(r => console.log(`${r.account_code} | ${r.account_name} | ${r.account_type}`));

  await client.end();
}

run().catch(console.error);

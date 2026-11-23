const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  const lines = await client.query(`
    SELECT l.account_id, SUM(l.debit_amount) as total_debit, SUM(l.credit_amount) as total_credit
    FROM journal_lines l
    JOIN journal_entries j ON j.id = l.journal_id
    WHERE j.is_posted = true
    GROUP BY l.account_id
  `);

  const coa = await client.query(`SELECT id, account_code, account_name, account_type, normal_balance FROM chart_of_accounts WHERE is_header = false ORDER BY account_code ASC`);

  const lineMap = new Map();
  lines.rows.forEach(r => lineMap.set(r.account_id, { debit: Number(r.total_debit), credit: Number(r.total_credit) }));

  console.log('--- TRIAL BALANCE REPORT ---');
  coa.rows.forEach(acc => {
    const tx = lineMap.get(acc.id) || { debit: 0, credit: 0 };
    const net = acc.normal_balance === 'DEBIT' ? tx.debit - tx.credit : tx.credit - tx.debit;
    if (tx.debit > 0 || tx.credit > 0) {
      console.log(`${acc.account_code} | ${acc.account_name} | Net: ${net} | Debit: ${tx.debit} | Credit: ${tx.credit}`);
    }
  });

  await client.end();
}

run().catch(console.error);

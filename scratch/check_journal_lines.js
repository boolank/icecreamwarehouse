const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function check() {
  await client.connect();
  const lines = await client.query(`
    SELECT jl.id, jl.journal_id, je.entry_number, je.reference_type, coa.account_code, coa.account_name, jl.debit_amount, jl.credit_amount, jl.description 
    FROM journal_lines jl 
    JOIN chart_of_accounts coa ON coa.id = jl.account_id 
    JOIN journal_entries je ON je.id = jl.journal_id
    WHERE jl.journal_id IN (14, 16, 17, 18, 19, 20)
    ORDER BY jl.journal_id ASC, jl.id ASC
  `);
  console.table(lines.rows);
  await client.end();
}
check().catch(console.error);

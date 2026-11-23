const { Client } = require('pg');
const c = new Client({ connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db' });

async function run() {
  await c.connect();
  const tb = await c.query(`
    SELECT 
      coa.account_code, 
      coa.account_name, 
      coa.normal_balance,
      SUM(jl.debit_amount) as total_debit,
      SUM(jl.credit_amount) as total_credit,
      CASE 
        WHEN coa.normal_balance = 'DEBIT' THEN SUM(jl.debit_amount) - SUM(jl.credit_amount)
        ELSE SUM(jl.credit_amount) - SUM(jl.debit_amount)
      END as ending_balance
    FROM chart_of_accounts coa
    LEFT JOIN journal_lines jl ON coa.id = jl.account_id
    GROUP BY coa.id, coa.account_code, coa.account_name, coa.normal_balance
    HAVING SUM(jl.debit_amount) > 0 OR SUM(jl.credit_amount) > 0
    ORDER BY coa.account_code;
  `);
  console.table(tb.rows);
  await c.end();
}

run().catch(console.error);

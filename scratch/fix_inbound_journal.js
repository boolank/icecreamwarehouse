const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- Fixing Inbound Journal JV-202611-0011 to include PPN 11% ---');
  
  const ppnAcc = (await client.query("SELECT id FROM chart_of_accounts WHERE account_code = '1-10600'")).rows[0]?.id;
  const apAcc = (await client.query("SELECT id FROM chart_of_accounts WHERE account_code = '2-10200'")).rows[0]?.id;

  // Update JE 14 totals to 40,790,641
  await client.query(`
    UPDATE journal_entries 
    SET total_debit = 40790641, total_credit = 40790641, 
        description = 'Penerimaan Pasokan PO PO-202611-0001 dari PT. INDO VAN HOUTEN (Ice Kream Korudo) (Faktur termasuk PPN 11%)'
    WHERE id = 14
  `);

  // Update line 28 (Credit Utang Usaha) to 40,790,641
  await client.query(`
    UPDATE journal_lines 
    SET credit_amount = 40790641, description = 'Utang Tagihan Pembelian (DPP + PPN) kepada PT. INDO VAN HOUTEN (Ice Kream Korudo)'
    WHERE id = 28 AND journal_id = 14
  `);

  // Check if PPN Masukan line already exists in JE 14
  const existingPpnLine = await client.query("SELECT id FROM journal_lines WHERE journal_id = 14 AND account_id = $1", [ppnAcc]);
  if (existingPpnLine.rows.length === 0) {
    await client.query(`
      INSERT INTO journal_lines (journal_id, account_id, description, debit_amount, credit_amount)
      VALUES (14, $1, 'PPN Masukan 11% - Inbound PO PO-202611-0001', 4042316, 0)
    `, [ppnAcc]);
    console.log('Inserted PPN Masukan debit line in JE 14.');
  }

  // 3. Verify trial balance again!
  const tb = await client.query(`
    SELECT 
      c.account_code, c.account_name, c.normal_balance,
      COALESCE(SUM(jl.debit_amount), 0) AS total_debit,
      COALESCE(SUM(jl.credit_amount), 0) AS total_credit,
      CASE 
        WHEN c.normal_balance = 'DEBIT' THEN COALESCE(SUM(jl.debit_amount), 0) - COALESCE(SUM(jl.credit_amount), 0)
        ELSE COALESCE(SUM(jl.credit_amount), 0) - COALESCE(SUM(jl.debit_amount), 0)
      END AS ending_balance
    FROM chart_of_accounts c
    LEFT JOIN journal_lines jl ON jl.account_id = c.id
    LEFT JOIN journal_entries e ON e.id = jl.journal_id AND e.is_posted = true
    WHERE c.account_code IN ('1-10100', '1-10200', '1-10300', '1-10400', '1-10600', '2-10100', '2-10200')
    GROUP BY c.account_code, c.account_name, c.normal_balance
    ORDER BY c.account_code ASC
  `);
  console.log('--- UPDATED TRIAL BALANCE ---');
  console.table(tb.rows);

  await client.end();
}

run().catch(console.error);

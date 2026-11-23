const { Client } = require('pg');
const c = new Client({ connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db' });

async function run() {
  try {
    await c.connect();

    console.log('=== 1. ALL CHART OF ACCOUNTS (COA) ===');
    const allCoa = await c.query(`
      SELECT id, account_code, account_name, account_type, normal_balance, is_active
      FROM chart_of_accounts
      ORDER BY account_code;
    `);
    console.table(allCoa.rows);

    console.log('\n=== 2. EXPENSE CATEGORIES (MASTER-DATA/EXPENSES) ===');
    const expCat = await c.query(`
      SELECT ec.id, ec.code, ec.name, ec.category_group, ec.account_id, ec.account_code, coa.account_name, ec.is_active
      FROM expense_categories ec
      LEFT JOIN chart_of_accounts coa ON ec.account_id = coa.id
      ORDER BY ec.id;
    `);
    console.table(expCat.rows);

    console.log('\n=== 3. OPERATIONAL EXPENSES RECORDED ===');
    const exp = await c.query(`
      SELECT oe.id, oe.bkk_number, oe.expense_date, oe.recipient, oe.amount, oe.category_id, oe.category_name, oe.account_code, oe.notes, oe.journal_entry_id
      FROM operational_expenses oe
      ORDER BY oe.id;
    `);
    console.table(exp.rows);

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await c.end();
  }
}

run();

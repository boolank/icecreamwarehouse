const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();

  console.log('--- 1. Check Accounts for PPN ---');
  const coa = await client.query(`
    SELECT id, account_code, account_name, account_type 
    FROM chart_of_accounts 
    WHERE account_name ILIKE '%pajak%' 
       OR account_name ILIKE '%ppn%' 
       OR account_code IN ('1-10600', '1160', '2-10300', '2102')
  `);
  console.log('Tax accounts:', coa.rows);

  console.log('--- 2. Check Existing Categories & Products ---');
  const cats = await client.query(`SELECT id, code, name FROM expense_categories WHERE is_deleted = false`);
  console.log('Expense categories count:', cats.rows.length);

  const existingProducts = await client.query(`SELECT id, sku, name FROM products WHERE sku IN ('KRD-RNF-50', 'KRD-CHF-60', 'KRD-JRK-50', 'KRD-SNF-60')`);
  console.log('Products:', existingProducts.rows);

  await client.end();
}

run().catch(console.error);

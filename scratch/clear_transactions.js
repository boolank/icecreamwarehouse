const { Client } = require('pg');
const c = new Client({ connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db' });

async function run() {
  await c.connect();
  console.log('--- Starting Transaction Cleanup ---');
  
  await c.query('BEGIN');
  try {
    // 1. Identify journal entries to delete
    const jeQuery = await c.query(`
      SELECT id, entry_number, reference_type, reference_code, description, total_debit
      FROM journal_entries
      WHERE reference_type IN ('INBOUND', 'OUTBOUND', 'SUPPLIER_PAYMENT', 'PAYMENT_RECEIPT', 'INVENTORY')
         OR reference_code LIKE 'PO-%'
         OR reference_code LIKE 'SO-%'
    `);
    console.log(`Found ${jeQuery.rows.length} journal entries to delete:`, jeQuery.rows.map(r => `${r.entry_number} (${r.reference_type}: ${r.reference_code})`));

    const jeIds = jeQuery.rows.map(r => r.id);
    if (jeIds.length > 0) {
      await c.query(`DELETE FROM journal_lines WHERE journal_id = ANY($1::int[])`, [jeIds]);
      await c.query(`DELETE FROM journal_entries WHERE id = ANY($1::int[])`, [jeIds]);
      console.log(`Deleted lines and journal entries for IDs: ${jeIds.join(', ')}`);
    }

    // 2. Clear Outbound & Sales Orders tables
    console.log('Clearing Outbound & Delivery tables...');
    await c.query('DELETE FROM delivery_orders');
    await c.query('DELETE FROM picking_list_items');
    await c.query('DELETE FROM picking_lists');
    await c.query('DELETE FROM sales_order_items');
    await c.query('DELETE FROM sales_orders');

    // 3. Clear Returns & Opname tables if any
    console.log('Clearing Returns & Opname tables...');
    await c.query('DELETE FROM return_order_items');
    await c.query('DELETE FROM return_orders');
    await c.query('DELETE FROM stock_opname_items');
    await c.query('DELETE FROM stock_opnames');

    // 4. Clear Inventory transactions, stocks, temperature logs, batches
    console.log('Clearing Inventory transactions, stocks, and batches...');
    await c.query('DELETE FROM inventory_transactions');
    await c.query('DELETE FROM inventory_stocks');
    await c.query('DELETE FROM temperature_logs');
    await c.query('DELETE FROM product_batches');

    // 5. Clear PO and Supplier Payments
    console.log('Clearing Supplier Payments and Purchase Orders...');
    await c.query('DELETE FROM supplier_payments');
    await c.query('DELETE FROM purchase_order_items');
    await c.query('DELETE FROM purchase_orders');

    // 6. Reset Sequences for cleared tables so numbering starts fresh
    const sequences = [
      'purchase_orders_id_seq',
      'purchase_order_items_id_seq',
      'supplier_payments_id_seq',
      'sales_orders_id_seq',
      'sales_order_items_id_seq',
      'picking_lists_id_seq',
      'picking_list_items_id_seq',
      'delivery_orders_id_seq',
      'product_batches_id_seq',
      'inventory_stocks_id_seq',
      'inventory_transactions_id_seq',
      'temperature_logs_id_seq'
    ];

    for (const seq of sequences) {
      try {
        await c.query(`ALTER SEQUENCE ${seq} RESTART WITH 1`);
        console.log(`Sequence ${seq} reset to 1.`);
      } catch (e) {
        console.warn(`Note on sequence ${seq}:`, e.message);
      }
    }

    await c.query('COMMIT');
    console.log('--- Transaction Cleanup COMMITTED Successfully ---');

    // Verification check
    const tablesToCheck = [
      'purchase_orders',
      'purchase_order_items',
      'supplier_payments',
      'product_batches',
      'inventory_stocks',
      'inventory_transactions',
      'temperature_logs',
      'sales_orders',
      'sales_order_items',
      'picking_lists',
      'picking_list_items',
      'delivery_orders',
      'journal_entries',
      'journal_lines'
    ];

    console.log('\n--- VERIFICATION COUNT ---');
    for (const tbl of tablesToCheck) {
      const res = await c.query(`SELECT COUNT(*) FROM ${tbl}`);
      console.log(`${tbl.padEnd(26)}: ${res.rows[0].count}`);
    }

    const remainingJe = await c.query(`
      SELECT id, entry_number, reference_type, reference_code, description, total_debit, total_credit
      FROM journal_entries
      ORDER BY id
    `);
    console.log('\n--- REMAINING JOURNAL ENTRIES (LOANS & OPERATIONAL EXPENSES) ---');
    console.log(JSON.stringify(remainingJe.rows, null, 2));

    const trialBalanceCheck = await c.query(`
      SELECT 
        SUM(debit_amount) as total_debit,
        SUM(credit_amount) as total_credit
      FROM journal_lines
    `);
    console.log('\n--- REMAINING GENERAL LEDGER BALANCE ---');
    console.log(trialBalanceCheck.rows[0]);

  } catch (err) {
    await c.query('ROLLBACK');
    console.error('ERROR during cleanup, transaction rolled back:', err);
  } finally {
    await c.end();
  }
}

run();

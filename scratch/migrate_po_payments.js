const { Client } = require('pg');

async function migrate() {
  const c = new Client({
    host: 'localhost',
    port: 5432,
    database: 'icecream_wms_db',
    user: 'wms_user',
    password: 'SuperS3cr3tPass!'
  });
  await c.connect();

  console.log('Adding paid_amount and payment_status columns to purchase_orders if not exists...');
  await c.query(`
    ALTER TABLE purchase_orders 
    ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(15,2) DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) DEFAULT 'UNPAID';
  `);

  console.log('Creating table supplier_payments if not exists...');
  await c.query(`
    CREATE TABLE IF NOT EXISTS supplier_payments (
      id SERIAL PRIMARY KEY,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
      payment_number VARCHAR(30) UNIQUE NOT NULL,
      payment_date DATE NOT NULL,
      amount NUMERIC(15,2) NOT NULL,
      payment_method VARCHAR(20) NOT NULL,
      bank_account_code VARCHAR(30) DEFAULT '1103',
      reference_no VARCHAR(100),
      notes TEXT,
      journal_entry_id INTEGER,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_by INTEGER
    );
  `);

  const cols = await c.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'purchase_orders'");
  console.log('Updated PO columns:', cols.rows.map(r => r.column_name));

  await c.end();
  console.log('Migration completed successfully.');
}

migrate().catch(console.error);

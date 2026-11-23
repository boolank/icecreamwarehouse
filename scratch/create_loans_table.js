const { Client } = require('pg');

async function createLoansSchema() {
  const client = new Client({
    connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
  });
  await client.connect();

  console.log("Creating loans and loan_payments tables...");

  await client.query(`
    CREATE TABLE IF NOT EXISTS loans (
      id SERIAL PRIMARY KEY,
      loan_code VARCHAR(50) UNIQUE NOT NULL,
      facility_name VARCHAR(255) NOT NULL,
      creditor_name VARCHAR(255) NOT NULL,
      loan_type VARCHAR(50) NOT NULL,
      principal_amount NUMERIC(15, 2) NOT NULL,
      interest_rate_pct NUMERIC(5, 2) DEFAULT 0,
      tenor_months INTEGER NOT NULL,
      disbursement_date DATE NOT NULL,
      maturity_date DATE NOT NULL,
      monthly_principal NUMERIC(15, 2) NOT NULL,
      monthly_interest NUMERIC(15, 2) DEFAULT 0,
      monthly_total NUMERIC(15, 2) NOT NULL,
      remaining_principal NUMERIC(15, 2) NOT NULL,
      liability_account_code VARCHAR(50) DEFAULT '2-10100',
      disbursement_account_code VARCHAR(50) DEFAULT '1-10100',
      status VARCHAR(50) DEFAULT 'AKTIF',
      notes TEXT,
      journal_id INTEGER REFERENCES journal_entries(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS loan_payments (
      id SERIAL PRIMARY KEY,
      loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      payment_date DATE NOT NULL,
      installment_no INTEGER NOT NULL,
      principal_amount NUMERIC(15, 2) NOT NULL,
      interest_amount NUMERIC(15, 2) DEFAULT 0,
      total_paid NUMERIC(15, 2) NOT NULL,
      bank_account_code VARCHAR(50) DEFAULT '1-10100',
      reference_no VARCHAR(100),
      paid_by VARCHAR(100),
      notes TEXT,
      journal_id INTEGER REFERENCES journal_entries(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_loans_code ON loans(loan_code);
    CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
    CREATE INDEX IF NOT EXISTS idx_loan_payments_loan_id ON loan_payments(loan_id);
  `);

  console.log("Successfully created loans & loan_payments tables!");
  await client.end();
}

createLoansSchema().catch(console.error);

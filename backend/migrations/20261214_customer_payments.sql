ALTER TABLE sales_orders
  ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(15,2) NOT NULL DEFAULT 0.00;

ALTER TABLE sales_orders
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID';

UPDATE sales_orders
SET paid_amount = total_amount,
    payment_status = 'PAID'
WHERE status = 'PAID' AND COALESCE(paid_amount, 0) = 0;

CREATE TABLE IF NOT EXISTS customer_payments (
  id SERIAL PRIMARY KEY,
  so_id INT NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  payment_number VARCHAR(40) NOT NULL UNIQUE,
  payment_date DATE NOT NULL,
  amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  payment_method VARCHAR(20) NOT NULL,
  bank_account_code VARCHAR(30) DEFAULT '1-10200',
  reference_no VARCHAR(100) NULL,
  notes TEXT NULL,
  journal_entry_id INT NULL REFERENCES journal_entries(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by INT NULL
);

CREATE INDEX IF NOT EXISTS idx_customer_payments_so_id ON customer_payments(so_id);
CREATE INDEX IF NOT EXISTS idx_customer_payments_date ON customer_payments(payment_date);

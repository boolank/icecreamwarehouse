CREATE TABLE IF NOT EXISTS operational_expense_attachments (
  id SERIAL PRIMARY KEY,
  expense_id INT NOT NULL REFERENCES operational_expenses(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  file_type VARCHAR(20) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_extension VARCHAR(10) NOT NULL,
  file_size BIGINT NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  sequence_no INT NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_by INT NULL
);

CREATE INDEX IF NOT EXISTS idx_exp_attach_expense_id
  ON operational_expense_attachments(expense_id);

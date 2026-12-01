DROP VIEW v_stock_position;
DROP VIEW v_stock_summary;

ALTER TABLE product_batches
    ALTER COLUMN cost_price_per_base_uom TYPE DECIMAL(12,6);

ALTER TABLE inventory_transactions
    ALTER COLUMN unit_cost TYPE DECIMAL(12,6);

CREATE VIEW v_stock_position AS
SELECT
    p.id AS product_id,
    p.sku,
    p.name AS product_name,
    pb.id AS batch_id,
    pb.batch_number,
    pb.expired_date,
    pb.cost_price_per_base_uom,
    fl.id AS location_id,
    fl.location_code,
    fl.location_name,
    fl.is_quarantine,
    ist.quantity_in_base_uom AS qty_pcs,
    ist.updated_at
FROM inventory_stocks ist
JOIN products p ON p.id = ist.product_id
JOIN product_batches pb ON pb.id = ist.batch_id
JOIN freezer_locations fl ON fl.id = ist.freezer_location_id
WHERE ist.quantity_in_base_uom > 0
  AND fl.is_quarantine = FALSE
  AND p.is_deleted = FALSE
ORDER BY pb.expired_date ASC;

CREATE VIEW v_stock_summary AS
SELECT
    p.id AS product_id,
    p.sku,
    p.name AS product_name,
    SUM(ist.quantity_in_base_uom) AS total_qty_pcs,
    SUM(ist.quantity_in_base_uom * pb.cost_price_per_base_uom) AS total_inventory_value,
    MIN(pb.expired_date) AS nearest_expiry,
    COUNT(DISTINCT pb.id) AS active_batch_count
FROM inventory_stocks ist
JOIN products p ON p.id = ist.product_id
JOIN product_batches pb ON pb.id = ist.batch_id
JOIN freezer_locations fl ON fl.id = ist.freezer_location_id
WHERE ist.quantity_in_base_uom > 0
  AND fl.is_quarantine = FALSE
  AND p.is_deleted = FALSE
GROUP BY p.id, p.sku, p.name;

CREATE TABLE supplier_bonus_programs (
    id SERIAL PRIMARY KEY,
    supplier_id INT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    target_purchase_value DECIMAL(15,2) NOT NULL CHECK (target_purchase_value > 0),
    bonus_product_id INT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    bonus_uom_id INT NOT NULL REFERENCES product_uoms(id) ON DELETE RESTRICT,
    bonus_quantity INT NOT NULL CHECK (bonus_quantity > 0),
    bonus_reference_unit_cost DECIMAL(12,6) NOT NULL CHECK (bonus_reference_unit_cost > 0),
    effective_from DATE NOT NULL,
    effective_to DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by INT REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by INT REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT supplier_bonus_program_dates_valid
        CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX idx_supplier_bonus_programs_supplier
    ON supplier_bonus_programs(supplier_id, is_active, effective_from);

CREATE TABLE supplier_bonus_periods (
    id SERIAL PRIMARY KEY,
    program_id INT NOT NULL REFERENCES supplier_bonus_programs(id) ON DELETE RESTRICT,
    period_start DATE NOT NULL CHECK (EXTRACT(DAY FROM period_start) = 1),
    eligible_purchase_value DECIMAL(15,2) NOT NULL CHECK (eligible_purchase_value >= 0),
    bonus_quantity_base_uom INT NOT NULL CHECK (bonus_quantity_base_uom >= 0),
    bonus_reference_unit_cost DECIMAL(12,6) NOT NULL CHECK (bonus_reference_unit_cost >= 0),
    allocated_bonus_cost DECIMAL(15,2) NOT NULL DEFAULT 0 CHECK (allocated_bonus_cost >= 0),
    received_quantity_base_uom INT NOT NULL DEFAULT 0 CHECK (received_quantity_base_uom >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'CLOSED'
        CHECK (status IN ('CLOSED', 'PARTIAL', 'RECEIVED')),
    closed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_by INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_supplier_bonus_period UNIQUE (program_id, period_start),
    CONSTRAINT supplier_bonus_period_receipt_within_entitlement
        CHECK (received_quantity_base_uom <= bonus_quantity_base_uom)
);

CREATE TABLE supplier_bonus_period_sources (
    id SERIAL PRIMARY KEY,
    period_id INT NOT NULL REFERENCES supplier_bonus_periods(id) ON DELETE CASCADE,
    inventory_transaction_id BIGINT NOT NULL REFERENCES inventory_transactions(id) ON DELETE RESTRICT,
    batch_id INT NOT NULL REFERENCES product_batches(id) ON DELETE RESTRICT,
    eligible_quantity_base_uom INT NOT NULL CHECK (eligible_quantity_base_uom > 0),
    eligible_cost DECIMAL(15,2) NOT NULL CHECK (eligible_cost >= 0),
    original_unit_cost DECIMAL(12,6) NOT NULL CHECK (original_unit_cost >= 0),
    CONSTRAINT uq_supplier_bonus_period_source UNIQUE (period_id, inventory_transaction_id)
);

CREATE INDEX idx_supplier_bonus_period_sources_batch
    ON supplier_bonus_period_sources(period_id, batch_id);

CREATE TABLE supplier_bonus_receipts (
    id SERIAL PRIMARY KEY,
    receipt_number VARCHAR(30) NOT NULL UNIQUE,
    period_id INT NOT NULL REFERENCES supplier_bonus_periods(id) ON DELETE RESTRICT,
    received_date DATE NOT NULL,
    truck_temperature DECIMAL(5,2) NOT NULL CHECK (truck_temperature <= -18),
    allocated_cost DECIMAL(15,2) NOT NULL CHECK (allocated_cost >= 0),
    journal_id INT REFERENCES journal_entries(id) ON DELETE RESTRICT,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by INT REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX idx_supplier_bonus_receipts_period
    ON supplier_bonus_receipts(period_id, received_date);

CREATE TABLE supplier_bonus_receipt_items (
    id SERIAL PRIMARY KEY,
    receipt_id INT NOT NULL REFERENCES supplier_bonus_receipts(id) ON DELETE CASCADE,
    product_id INT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    batch_id INT NOT NULL REFERENCES product_batches(id) ON DELETE RESTRICT,
    freezer_location_id INT NOT NULL REFERENCES freezer_locations(id) ON DELETE RESTRICT,
    input_quantity INT NOT NULL CHECK (input_quantity > 0),
    input_uom_id INT NOT NULL REFERENCES product_uoms(id) ON DELETE RESTRICT,
    quantity_base_uom INT NOT NULL CHECK (quantity_base_uom > 0),
    unit_cost DECIMAL(12,6) NOT NULL CHECK (unit_cost >= 0),
    total_cost DECIMAL(15,2) NOT NULL CHECK (total_cost >= 0),
    notes TEXT
);

CREATE INDEX idx_supplier_bonus_receipt_items_batch
    ON supplier_bonus_receipt_items(batch_id);

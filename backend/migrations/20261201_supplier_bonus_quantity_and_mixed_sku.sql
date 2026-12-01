BEGIN;

ALTER TABLE supplier_bonus_programs
    ADD COLUMN target_purchase_quantity_dus INTEGER,
    ADD COLUMN bonus_quantity_dus INTEGER;

UPDATE supplier_bonus_programs
SET target_purchase_quantity_dus = 1000,
    bonus_quantity_dus = COALESCE(bonus_quantity, 50),
    is_active = FALSE;

ALTER TABLE supplier_bonus_programs
    ALTER COLUMN target_purchase_quantity_dus SET NOT NULL,
    ALTER COLUMN target_purchase_quantity_dus SET DEFAULT 1000,
    ALTER COLUMN bonus_quantity_dus SET NOT NULL,
    ALTER COLUMN bonus_quantity_dus SET DEFAULT 50,
    ALTER COLUMN target_purchase_value DROP NOT NULL,
    ALTER COLUMN bonus_product_id DROP NOT NULL,
    ALTER COLUMN bonus_uom_id DROP NOT NULL,
    ALTER COLUMN bonus_quantity DROP NOT NULL,
    ALTER COLUMN bonus_reference_unit_cost DROP NOT NULL,
    ADD CONSTRAINT supplier_bonus_program_target_quantity_positive
        CHECK (target_purchase_quantity_dus > 0),
    ADD CONSTRAINT supplier_bonus_program_bonus_quantity_positive
        CHECK (bonus_quantity_dus > 0);

ALTER TABLE supplier_bonus_periods
    ADD COLUMN eligible_purchase_quantity_dus DECIMAL(15,6) NOT NULL DEFAULT 0,
    ADD COLUMN bonus_quantity_dus INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN received_quantity_dus DECIMAL(15,6) NOT NULL DEFAULT 0,
    ADD COLUMN bonus_reference_value DECIMAL(18,6) NOT NULL DEFAULT 0;

ALTER TABLE supplier_bonus_periods
    ALTER COLUMN bonus_quantity_base_uom SET DEFAULT 0,
    ALTER COLUMN bonus_reference_unit_cost SET DEFAULT 0;

UPDATE supplier_bonus_periods period
SET bonus_quantity_dus = ROUND(
        period.bonus_quantity_base_uom::DECIMAL / bonus_dus.conversion_factor,
        6
    ),
    received_quantity_dus = ROUND(
        period.received_quantity_base_uom::DECIMAL / bonus_dus.conversion_factor,
        6
    ),
    eligible_purchase_quantity_dus = COALESCE((
        SELECT ROUND(SUM(
            source.eligible_quantity_base_uom::DECIMAL / purchase_dus.conversion_factor
        ), 6)
        FROM supplier_bonus_period_sources source
        JOIN inventory_transactions transaction
            ON transaction.id = source.inventory_transaction_id
        JOIN product_uoms purchase_dus
            ON purchase_dus.product_id = transaction.product_id
           AND UPPER(TRIM(purchase_dus.uom_name)) = 'DUS'
           AND purchase_dus.is_active = TRUE
        WHERE source.period_id = period.id
    ), 0),
    bonus_reference_value = CASE
        WHEN period.allocated_bonus_cost > 0
         AND period.eligible_purchase_value > period.allocated_bonus_cost
        THEN period.allocated_bonus_cost * period.eligible_purchase_value
             / (period.eligible_purchase_value - period.allocated_bonus_cost)
        ELSE 0
    END
FROM supplier_bonus_programs program
JOIN product_uoms bonus_dus
    ON bonus_dus.product_id = program.bonus_product_id
   AND UPPER(TRIM(bonus_dus.uom_name)) = 'DUS'
   AND bonus_dus.is_active = TRUE
WHERE program.id = period.program_id;

ALTER TABLE supplier_bonus_periods
    ADD CONSTRAINT supplier_bonus_period_receipt_dus_within_entitlement
        CHECK (received_quantity_dus <= bonus_quantity_dus);

ALTER TABLE supplier_bonus_receipt_items
    ADD COLUMN reference_unit_cost DECIMAL(12,6) NOT NULL DEFAULT 0;

UPDATE supplier_bonus_receipt_items
SET reference_unit_cost = unit_cost;

COMMIT;

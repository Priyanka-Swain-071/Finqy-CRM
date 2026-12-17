-- Migration 005: Add unique vehicle_number column to leads

ALTER TABLE leads
  ADD COLUMN vehicle_number VARCHAR(30) NULL AFTER customer_phone,
  ADD UNIQUE KEY uq_leads_vehicle_number (vehicle_number);

UPDATE leads
SET vehicle_number = CONCAT('MH01AB', 1000 + id)
WHERE vehicle_number IS NULL;

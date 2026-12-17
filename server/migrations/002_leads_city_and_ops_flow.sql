-- Migration 002: Store punched lead city_id and sequential RTO -> Checker verification workflow on leads

ALTER TABLE leads
  ADD COLUMN city_id INT NULL AFTER owner_user_id,
  ADD COLUMN created_by_user_id INT NULL AFTER city_id,
  ADD COLUMN ops_status ENUM('Pending RTO', 'Pending Checker', 'Checker Approved', 'Rejected') NOT NULL DEFAULT 'Pending RTO' AFTER stage,
  ADD COLUMN rto_action_by_user_id INT NULL AFTER ops_status,
  ADD COLUMN rto_action_at DATETIME NULL AFTER rto_action_by_user_id,
  ADD COLUMN rto_remark VARCHAR(500) NULL AFTER rto_action_at,
  ADD COLUMN checker_action_by_user_id INT NULL AFTER rto_remark,
  ADD COLUMN checker_action_at DATETIME NULL AFTER checker_action_by_user_id,
  ADD COLUMN checker_remark VARCHAR(500) NULL AFTER checker_action_at,
  ADD INDEX idx_leads_city (city_id),
  ADD INDEX idx_leads_ops_status (ops_status),
  ADD CONSTRAINT fk_leads_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE RESTRICT,
  ADD CONSTRAINT fk_leads_created_by FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT fk_leads_rto_actor FOREIGN KEY (rto_action_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_leads_checker_actor FOREIGN KEY (checker_action_by_user_id) REFERENCES users(id) ON DELETE SET NULL;

-- Backfill existing leads from owner user's mapped city and creator
UPDATE leads ld
JOIN users u ON u.id = ld.owner_user_id
SET ld.city_id = COALESCE(ld.city_id, u.city_id),
    ld.created_by_user_id = COALESCE(ld.created_by_user_id, ld.owner_user_id);

-- Put existing 'Verification' stage lead into 'Pending Checker' so RTO -> Checker flow is immediately testable
UPDATE leads
SET ops_status = 'Pending Checker'
WHERE stage = 'Verification' AND ops_status = 'Pending RTO';


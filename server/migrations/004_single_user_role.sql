-- Migration 004: Mark apex Sales role (BH) as single-user so it cannot be duplicated

ALTER TABLE roles
  ADD COLUMN is_single_user TINYINT(1) NOT NULL DEFAULT 0 AFTER is_hr;

UPDATE roles
SET is_single_user = 1
WHERE team = 'Sales' AND reports_to_role_id IS NULL;

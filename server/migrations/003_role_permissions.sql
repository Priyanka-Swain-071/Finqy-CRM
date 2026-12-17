-- Migration 003: Add JSON permissions column to roles and backfill default module-action permissions

ALTER TABLE roles
  ADD COLUMN permissions JSON NULL AFTER is_active;

UPDATE roles
SET permissions = '{"Lead":["Create","View","Update","Delete"],"Users":["Create","View","Update","Delete"],"Locations":["Create","View","Update","Delete"],"Roles":["Create","View","Update","Delete"],"Team":["View"],"ActivationRequests":["Create","View","Update"]}'
WHERE is_admin = 1 AND permissions IS NULL;

UPDATE roles
SET permissions = '{"Lead":["View"],"Team":["View"],"ActivationRequests":["View","Update"]}'
WHERE is_admin = 0 AND is_hr = 1 AND permissions IS NULL;

UPDATE roles
SET permissions = '{"Lead":["Create","View"],"Team":["View"],"ActivationRequests":["Create","View"]}'
WHERE is_admin = 0 AND is_hr = 0 AND team = 'Sales' AND permissions IS NULL;

UPDATE roles
SET permissions = '{"Lead":["View","Update"],"Team":["View"],"ActivationRequests":["View"]}'
WHERE is_admin = 0 AND is_hr = 0 AND team = 'Operation' AND permissions IS NULL;

UPDATE roles
SET permissions = '{"Team":["View"]}'
WHERE permissions IS NULL;


-- Stable Access identifiers must not be inferred from non-unique names or INNs.
ALTER TABLE clients ADD COLUMN legacy_id INT UNSIGNED NULL UNIQUE;

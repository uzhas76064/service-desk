ALTER TABLE portal_requests
  ADD COLUMN desk_version INT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN desk_status VARCHAR(24) NULL,
  ADD COLUMN engineer VARCHAR(128) NULL;
ALTER TABLE portal_files ADD COLUMN fingerprint CHAR(64) NULL,
  ADD UNIQUE KEY uq_portal_file(request_id, fingerprint);
ALTER TABLE portal_entries ADD COLUMN operation_key CHAR(36) NULL,
  ADD UNIQUE KEY uq_portal_operation(request_id,operation_key);

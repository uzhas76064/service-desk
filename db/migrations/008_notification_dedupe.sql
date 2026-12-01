ALTER TABLE notifications_outbox
  ADD COLUMN dedupe_key CHAR(64) NULL,
  ADD UNIQUE KEY ux_outbox_dedupe (dedupe_key);

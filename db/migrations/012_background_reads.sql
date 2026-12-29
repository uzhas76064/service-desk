ALTER TABLE portal_files
  ADD COLUMN byte_size INT UNSIGNED GENERATED ALWAYS AS (OCTET_LENGTH(content)) STORED;

CREATE INDEX ix_e_naryad_id ON naryad_events (naryad_id, id);

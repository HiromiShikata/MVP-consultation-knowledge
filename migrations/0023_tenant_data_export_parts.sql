ALTER TABLE tenant_data_exports ADD COLUMN progress_json TEXT NOT NULL DEFAULT '{"section":0,"afterRowid":0,"bodySequence":0,"manifestSequence":0,"fileIndex":0,"filesOpened":false}';
ALTER TABLE tenant_data_exports ADD COLUMN failure_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tenant_data_exports ADD COLUMN lease_until_iso TEXT;

CREATE TABLE tenant_export_parts (
  export_id TEXT NOT NULL REFERENCES tenant_data_exports(id),
  kind TEXT NOT NULL CHECK (kind IN ('body', 'manifest')),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  object_key TEXT NOT NULL,
  first_item INTEGER NOT NULL CHECK (first_item >= 0),
  item_count INTEGER NOT NULL CHECK (item_count >= 0),
  PRIMARY KEY (export_id, kind, sequence)
);

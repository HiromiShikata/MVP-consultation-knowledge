CREATE TABLE tenant_monthly_usages (
  tenant_id TEXT NOT NULL,
  utc_month TEXT NOT NULL CHECK (utc_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  recording_seconds INTEGER NOT NULL DEFAULT 0 CHECK (recording_seconds >= 0),
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  PRIMARY KEY (tenant_id, utc_month)
);

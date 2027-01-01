CREATE TABLE terms_document_versions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('termsOfService', 'privacyPolicy', 'specifiedCommercialTransactions')),
  markdown_body TEXT NOT NULL,
  effective_from_iso TEXT NOT NULL
);
CREATE INDEX terms_document_versions_kind_effective ON terms_document_versions (kind, effective_from_iso);

CREATE TABLE user_terms_document_versions (
  user_id TEXT NOT NULL,
  terms_document_version_id TEXT NOT NULL,
  agreed_at_iso TEXT NOT NULL,
  PRIMARY KEY (user_id, terms_document_version_id)
);

CREATE TABLE user_email_verifications (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at_iso TEXT NOT NULL,
  last_sent_at_iso TEXT NOT NULL,
  failed_attempt_count INTEGER NOT NULL DEFAULT 0,
  used_at_iso TEXT,
  signed_up_at_iso TEXT
);
CREATE INDEX user_email_verifications_email_sent ON user_email_verifications (email, last_sent_at_iso);

CREATE TABLE user_password_resets (
  user_id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at_iso TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  used_at_iso TEXT
);

CREATE TABLE user_two_factor_authentications (
  user_id TEXT PRIMARY KEY,
  encrypted_secret TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  last_used_time_step INTEGER,
  backup_code_hashes_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE user_two_factor_disable_attempts (
  user_id TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL,
  locked_until_iso TEXT
);

CREATE TABLE user_login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  expires_at_iso TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  used_at_iso TEXT
);

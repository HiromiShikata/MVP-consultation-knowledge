ALTER TABLE tenants ADD COLUMN stopped_at_iso TEXT;

CREATE TABLE tenant_contracts (
  tenant_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_start_iso TEXT,
  current_period_end_iso TEXT,
  cancel_requested_at_iso TEXT,
  cancel_resumed_at_iso TEXT,
  cancel_request_times_json TEXT,
  deletion_scheduled_at_iso TEXT,
  stopped_at_iso TEXT,
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  last_stripe_event_at_iso TEXT,
  last_subscription_event_at_iso TEXT,
  last_period_event_at_iso TEXT,
  revision INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tenant_payments (
  stripe_invoice_id TEXT NOT NULL,
  result TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  amount_including_tax_yen INTEGER NOT NULL,
  occurred_at_iso TEXT NOT NULL,
  stripe_subscription_id TEXT,
  PRIMARY KEY (stripe_invoice_id, result)
);
CREATE INDEX tenant_payments_tenant_occurred ON tenant_payments (tenant_id, occurred_at_iso);

CREATE TABLE tenant_stripe_events (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT,
  processed_at_iso TEXT NOT NULL
);

CREATE TABLE tenant_checkout_sessions (
  tenant_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  stripe_session_id TEXT,
  started_at_iso TEXT NOT NULL
);

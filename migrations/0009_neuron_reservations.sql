CREATE TABLE ai_neuron_reservations (
  id INTEGER PRIMARY KEY,
  utc_day TEXT NOT NULL,
  neurons REAL NOT NULL CHECK (neurons > 0)
);
CREATE INDEX ai_neuron_reservations_day ON ai_neuron_reservations(utc_day);
-- Earlier rows do not account reliably for every call; block migration day if used.
CREATE TABLE ai_neuron_budget_migration (applied_at TEXT NOT NULL);
INSERT INTO ai_neuron_budget_migration VALUES (strftime('%Y-%m-%dT%H:%M:%fZ','now'));

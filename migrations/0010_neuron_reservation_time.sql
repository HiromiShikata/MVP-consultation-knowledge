ALTER TABLE ai_neuron_reservations ADD COLUMN reserved_at TEXT;
UPDATE ai_neuron_reservations SET reserved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
CREATE INDEX ai_neuron_reservations_time ON ai_neuron_reservations(reserved_at);
CREATE TRIGGER ai_neuron_reservations_set_time AFTER INSERT ON ai_neuron_reservations
WHEN NEW.reserved_at IS NULL
BEGIN
  UPDATE ai_neuron_reservations SET reserved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = NEW.id;
END;

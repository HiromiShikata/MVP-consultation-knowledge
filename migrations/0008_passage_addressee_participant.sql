ALTER TABLE consultation_passages ADD COLUMN addressee_participant_id TEXT REFERENCES consultation_participants(id);

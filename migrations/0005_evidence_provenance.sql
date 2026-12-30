ALTER TABLE tenants ADD COLUMN minimum_experience_years INTEGER NOT NULL DEFAULT 3 CHECK (minimum_experience_years >= 0);
ALTER TABLE users ADD COLUMN position TEXT;
ALTER TABLE users ADD COLUMN experience_start_year INTEGER CHECK (experience_start_year IS NULL OR experience_start_year BETWEEN 1 AND 9999);
ALTER TABLE consultation_passages ADD COLUMN addressee_user_id TEXT REFERENCES users(id);
ALTER TABLE reference_documents ADD COLUMN version TEXT;
ALTER TABLE reference_documents ADD COLUMN issuing_department TEXT;
ALTER TABLE reference_documents ADD COLUMN last_updated_at TEXT;
ALTER TABLE reference_documents ADD COLUMN url TEXT;
ALTER TABLE reference_document_passages ADD COLUMN heading TEXT;

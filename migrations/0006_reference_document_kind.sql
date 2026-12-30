ALTER TABLE reference_documents ADD COLUMN document_kind TEXT CHECK (document_kind IS NULL OR document_kind IN ('internalPolicy', 'officialPage', 'other'));
ALTER TABLE reference_documents ADD COLUMN previous_reference_document_id TEXT REFERENCES reference_documents(id);
CREATE UNIQUE INDEX reference_documents_previous_version ON reference_documents(previous_reference_document_id) WHERE previous_reference_document_id IS NOT NULL;

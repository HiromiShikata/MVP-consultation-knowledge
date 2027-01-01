-- Keeps the Vectorize evidence index in step with D1.
--
-- Every write that changes what a passage vector should be indexed as (an
-- embedding written or deleted, a consultation confirmed, un-confirmed, purged,
-- reassigned, or moved, a reference document changed or deleted) queues the
-- passage in evidence_vector_outbox. The drain applies the queued work to the
-- index from D1's current state, so a failed Vectorize write is retried later.
-- evidence_vector_backfill imports the vectors stored before this migration.

CREATE TABLE evidence_vector_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('consultationPassage', 'referenceDocumentPassage')),
  passage_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('sync', 'delete')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE evidence_vector_backfill (
  kind TEXT PRIMARY KEY CHECK (kind IN ('consultationPassage', 'referenceDocumentPassage')),
  after_passage_id TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
);

INSERT INTO evidence_vector_backfill (kind) VALUES ('consultationPassage'), ('referenceDocumentPassage');

CREATE TRIGGER evidence_vector_consultation_embedding_insert
AFTER INSERT ON consultation_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT c.tenant_id, 'consultationPassage', NEW.passage_id, 'sync'
  FROM consultation_passages p
  JOIN consultations c ON c.id = p.consultation_id
  WHERE p.id = NEW.passage_id;
END;

CREATE TRIGGER evidence_vector_consultation_embedding_update
AFTER UPDATE ON consultation_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT c.tenant_id, 'consultationPassage', NEW.passage_id, 'sync'
  FROM consultation_passages p
  JOIN consultations c ON c.id = p.consultation_id
  WHERE p.id = NEW.passage_id;
END;

CREATE TRIGGER evidence_vector_consultation_embedding_delete
AFTER DELETE ON consultation_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT c.tenant_id, 'consultationPassage', OLD.passage_id, 'delete'
  FROM consultation_passages p
  JOIN consultations c ON c.id = p.consultation_id
  WHERE p.id = OLD.passage_id;
END;

CREATE TRIGGER evidence_vector_consultation_state_update
AFTER UPDATE OF status, purged_at, assignee_user_id, organization_id ON consultations
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT NEW.tenant_id, 'consultationPassage', e.passage_id, 'sync'
  FROM consultation_passages p
  JOIN consultation_passage_embeddings e ON e.passage_id = p.id
  WHERE p.consultation_id = NEW.id;
END;

CREATE TRIGGER evidence_vector_reference_embedding_insert
AFTER INSERT ON reference_document_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT d.tenant_id, 'referenceDocumentPassage', NEW.passage_id, 'sync'
  FROM reference_document_passages p
  JOIN reference_documents d ON d.id = p.reference_document_id
  WHERE p.id = NEW.passage_id;
END;

CREATE TRIGGER evidence_vector_reference_embedding_update
AFTER UPDATE ON reference_document_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT d.tenant_id, 'referenceDocumentPassage', NEW.passage_id, 'sync'
  FROM reference_document_passages p
  JOIN reference_documents d ON d.id = p.reference_document_id
  WHERE p.id = NEW.passage_id;
END;

CREATE TRIGGER evidence_vector_reference_embedding_delete
AFTER DELETE ON reference_document_passage_embeddings
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT d.tenant_id, 'referenceDocumentPassage', OLD.passage_id, 'delete'
  FROM reference_document_passages p
  JOIN reference_documents d ON d.id = p.reference_document_id
  WHERE p.id = OLD.passage_id;
END;

CREATE TRIGGER evidence_vector_reference_document_state_update
AFTER UPDATE OF status, organization_id, shared_to_child_organizations ON reference_documents
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT NEW.tenant_id, 'referenceDocumentPassage', e.passage_id, 'sync'
  FROM reference_document_passages p
  JOIN reference_document_passage_embeddings e ON e.passage_id = p.id
  WHERE p.reference_document_id = NEW.id;
END;

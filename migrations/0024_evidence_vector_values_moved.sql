DROP TRIGGER evidence_vector_consultation_embedding_update;

CREATE TRIGGER evidence_vector_consultation_embedding_update
AFTER UPDATE ON consultation_passage_embeddings
WHEN NEW.vector_json <> ''
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT c.tenant_id, 'consultationPassage', NEW.passage_id, 'sync'
  FROM consultation_passages p
  JOIN consultations c ON c.id = p.consultation_id
  WHERE p.id = NEW.passage_id;
END;

DROP TRIGGER evidence_vector_reference_embedding_update;

CREATE TRIGGER evidence_vector_reference_embedding_update
AFTER UPDATE ON reference_document_passage_embeddings
WHEN NEW.vector_json <> ''
BEGIN
  INSERT INTO evidence_vector_outbox (tenant_id, kind, passage_id, operation)
  SELECT d.tenant_id, 'referenceDocumentPassage', NEW.passage_id, 'sync'
  FROM reference_document_passages p
  JOIN reference_documents d ON d.id = p.reference_document_id
  WHERE p.id = NEW.passage_id;
END;

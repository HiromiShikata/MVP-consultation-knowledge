ALTER TABLE tenants ADD COLUMN consultation_retention_days INTEGER NOT NULL DEFAULT 1095 CHECK (consultation_retention_days BETWEEN 1 AND 3650);

CREATE TABLE privacy_notice_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  version INTEGER NOT NULL CHECK (version >= 1),
  items_json TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, version)
);

CREATE TABLE consultations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  assignee_user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  scheduled_at TEXT NOT NULL,
  planned_microphone TEXT NOT NULL DEFAULT 'builtin' CHECK (planned_microphone IN ('builtin', 'external')),
  planned_capture_source TEXT NOT NULL DEFAULT 'fullScreen' CHECK (planned_capture_source IN ('fullScreen', 'window')),
  status TEXT NOT NULL CHECK (status IN ('registered', 'recording', 'transcribing', 'awaitingReview', 'confirmed', 'failed')),
  failure_code TEXT CHECK (failure_code IN ('transcriptionUnavailable', 'aiUnavailable', 'recordingTimedOut')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  retention_until_at TEXT NOT NULL,
  confirmed_at TEXT,
  confirmed_by_user_id TEXT REFERENCES users(id),
  purged_at TEXT,
  CHECK ((status = 'failed') = (failure_code IS NOT NULL)),
  CHECK ((status = 'confirmed') = (confirmed_at IS NOT NULL)),
  CHECK ((status = 'confirmed') = (confirmed_by_user_id IS NOT NULL))
);
CREATE INDEX consultations_by_tenant_status ON consultations (tenant_id, status);

CREATE TABLE consultation_reference_documents (
  consultation_id TEXT NOT NULL REFERENCES consultations(id),
  reference_document_id TEXT NOT NULL REFERENCES reference_documents(id),
  PRIMARY KEY (consultation_id, reference_document_id)
);

CREATE TABLE consultation_participants (
  id TEXT PRIMARY KEY,
  consultation_id TEXT NOT NULL REFERENCES consultations(id),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 50),
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 10),
  UNIQUE (consultation_id, position),
  UNIQUE (consultation_id, display_name)
);

CREATE TABLE consultation_consents (
  participant_id TEXT PRIMARY KEY REFERENCES consultation_participants(id),
  decision TEXT NOT NULL CHECK (decision IN ('granted', 'declined')),
  privacy_notice_version_id TEXT NOT NULL REFERENCES privacy_notice_versions(id),
  decided_by_user_id TEXT NOT NULL REFERENCES users(id),
  decided_at TEXT NOT NULL
);

CREATE TABLE consultation_recordings (
  id TEXT PRIMARY KEY,
  consultation_id TEXT NOT NULL REFERENCES consultations(id),
  source TEXT NOT NULL CHECK (source IN ('live', 'upload')),
  status TEXT NOT NULL CHECK (status IN ('recording', 'saved', 'failed', 'abandoned')),
  microphone TEXT CHECK (microphone IN ('builtin', 'external')),
  capture_source TEXT CHECK (capture_source IN ('fullScreen', 'window')),
  started_at TEXT NOT NULL,
  last_received_at TEXT NOT NULL,
  ended_at TEXT,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 1),
  CHECK ((source = 'live') = (microphone IS NOT NULL AND capture_source IS NOT NULL)),
  CHECK ((status = 'saved') = (duration_ms IS NOT NULL))
);
CREATE UNIQUE INDEX consultation_recordings_one_active ON consultation_recordings (consultation_id) WHERE status <> 'abandoned';

CREATE TABLE consultation_recording_chunks (
  recording_id TEXT NOT NULL REFERENCES consultation_recordings(id),
  sequence INTEGER NOT NULL CHECK (sequence BETWEEN 1 AND 2000),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 44 AND 1920044),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  object_key TEXT NOT NULL,
  transcribed_at TEXT,
  PRIMARY KEY (recording_id, sequence)
);

CREATE TABLE consultation_screen_captures (
  recording_id TEXT NOT NULL REFERENCES consultation_recordings(id),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  offset_ms INTEGER NOT NULL CHECK (offset_ms >= 0),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 1048576),
  object_key TEXT NOT NULL,
  PRIMARY KEY (recording_id, sequence),
  UNIQUE (recording_id, offset_ms)
);

CREATE TABLE consultation_passages (
  id TEXT PRIMARY KEY,
  consultation_id TEXT NOT NULL REFERENCES consultations(id),
  recording_id TEXT NOT NULL REFERENCES consultation_recordings(id),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  start_ms INTEGER NOT NULL CHECK (start_ms >= 0),
  end_ms INTEGER NOT NULL CHECK (end_ms > start_ms),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  masked_text TEXT NOT NULL CHECK (length(masked_text) BETWEEN 1 AND 1000),
  speaker_kind TEXT CHECK (speaker_kind IN ('participant', 'staff')),
  speaker_participant_id TEXT REFERENCES consultation_participants(id),
  speaker_user_id TEXT REFERENCES users(id),
  expert_note TEXT CHECK (expert_note IS NULL OR length(expert_note) <= 500),
  UNIQUE (consultation_id, sequence),
  CHECK (
    (speaker_kind IS NULL AND speaker_participant_id IS NULL AND speaker_user_id IS NULL)
    OR (speaker_kind = 'participant' AND speaker_participant_id IS NOT NULL AND speaker_user_id IS NULL)
    OR (speaker_kind = 'staff' AND speaker_user_id IS NOT NULL AND speaker_participant_id IS NULL)
  )
);

CREATE TABLE consultation_passage_masks (
  id TEXT PRIMARY KEY,
  passage_id TEXT NOT NULL REFERENCES consultation_passages(id),
  start_char INTEGER NOT NULL CHECK (start_char >= 0),
  end_char INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('personName', 'address', 'phone', 'other')),
  source TEXT NOT NULL CHECK (source IN ('ai', 'manual')),
  decision TEXT NOT NULL CHECK (decision IN ('proposed', 'accepted', 'rejected')),
  CHECK (end_char > start_char),
  CHECK (source = 'ai' OR decision <> 'proposed'),
  UNIQUE (passage_id, start_char, end_char)
);

CREATE TABLE consultation_summaries (
  consultation_id TEXT PRIMARY KEY REFERENCES consultations(id),
  desire_text TEXT NOT NULL DEFAULT '' CHECK (length(desire_text) <= 500),
  decision_text TEXT NOT NULL DEFAULT '' CHECK (length(decision_text) <= 500),
  decision_reason_text TEXT NOT NULL DEFAULT '' CHECK (length(decision_reason_text) <= 500),
  next_action_text TEXT NOT NULL DEFAULT '' CHECK (length(next_action_text) <= 500),
  source TEXT NOT NULL CHECK (source IN ('ai', 'staff')),
  updated_by_user_id TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE consultation_passage_embeddings (
  passage_id TEXT PRIMARY KEY REFERENCES consultation_passages(id),
  consultation_id TEXT NOT NULL REFERENCES consultations(id),
  model_id TEXT NOT NULL,
  vector_json TEXT NOT NULL
);

CREATE TABLE reference_documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  kind TEXT NOT NULL CHECK (kind IN ('estimate', 'procedure', 'venue', 'price', 'guide', 'catalog')),
  shared_to_child_organizations INTEGER NOT NULL DEFAULT 0 CHECK (shared_to_child_organizations IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('valid', 'pendingUpdate')),
  content_type TEXT NOT NULL CHECK (content_type IN ('text/plain', 'text/markdown')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, name)
);

CREATE TABLE reference_document_passages (
  id TEXT PRIMARY KEY,
  reference_document_id TEXT NOT NULL REFERENCES reference_documents(id),
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  UNIQUE (reference_document_id, sequence)
);

CREATE TABLE reference_document_passage_embeddings (
  passage_id TEXT PRIMARY KEY REFERENCES reference_document_passages(id),
  model_id TEXT NOT NULL,
  vector_json TEXT NOT NULL
);

CREATE TABLE questions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  asked_by_user_id TEXT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  asked_at TEXT NOT NULL
);
CREATE INDEX questions_by_asker ON questions (tenant_id, asked_by_user_id, asked_at);

CREATE TABLE question_answers (
  question_id TEXT PRIMARY KEY REFERENCES questions(id),
  status TEXT NOT NULL CHECK (status IN ('answered', 'noEvidence')),
  answer_text TEXT CHECK (answer_text IS NULL OR length(answer_text) <= 1000),
  model_id TEXT,
  answered_at TEXT NOT NULL,
  CHECK ((status = 'answered') = (answer_text IS NOT NULL))
);

CREATE TABLE question_answer_consultation_passages (
  question_id TEXT NOT NULL REFERENCES question_answers(question_id),
  passage_id TEXT NOT NULL REFERENCES consultation_passages(id),
  rank INTEGER NOT NULL CHECK (rank >= 1),
  score REAL NOT NULL,
  PRIMARY KEY (question_id, passage_id),
  UNIQUE (question_id, rank)
);

CREATE TABLE question_answer_reference_passages (
  question_id TEXT NOT NULL REFERENCES question_answers(question_id),
  passage_id TEXT NOT NULL REFERENCES reference_document_passages(id),
  rank INTEGER NOT NULL CHECK (rank >= 1),
  score REAL NOT NULL,
  PRIMARY KEY (question_id, passage_id),
  UNIQUE (question_id, rank)
);

CREATE TABLE ai_usage_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  operation TEXT NOT NULL CHECK (operation IN ('transcription', 'masking', 'summary', 'embedding', 'answer')),
  model_id TEXT NOT NULL,
  consultation_id TEXT REFERENCES consultations(id),
  question_id TEXT REFERENCES questions(id),
  input_units REAL NOT NULL CHECK (input_units >= 0),
  output_units REAL NOT NULL CHECK (output_units >= 0),
  created_at TEXT NOT NULL
);

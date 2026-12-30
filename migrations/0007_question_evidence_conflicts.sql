CREATE TABLE question_answer_evidence_conflicts (
  question_id TEXT NOT NULL REFERENCES question_answers(question_id) ON DELETE CASCADE,
  first_passage_id TEXT NOT NULL,
  second_passage_id TEXT NOT NULL,
  PRIMARY KEY (question_id, first_passage_id, second_passage_id),
  CHECK (first_passage_id <> second_passage_id)
);

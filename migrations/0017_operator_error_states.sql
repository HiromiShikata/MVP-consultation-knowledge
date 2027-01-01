CREATE TABLE operator_error_kinds (kind TEXT PRIMARY KEY, first_occurred_at_iso TEXT NOT NULL);
CREATE TABLE operator_error_daily_counts (kind TEXT NOT NULL, utc_date TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (kind, utc_date));

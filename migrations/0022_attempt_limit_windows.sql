CREATE TABLE attempt_limit_windows (
	scope TEXT NOT NULL,
	key_hash TEXT NOT NULL,
	window_start_iso TEXT NOT NULL,
	attempt_count INTEGER NOT NULL,
	PRIMARY KEY (scope, key_hash)
);
CREATE INDEX attempt_limit_windows_window_start ON attempt_limit_windows (window_start_iso);

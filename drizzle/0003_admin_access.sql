CREATE TABLE playmatrix_admin_access (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  owner_id TEXT NOT NULL,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0,
  retry_after INTEGER NOT NULL DEFAULT 0,
  session_digest TEXT,
  expires INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE playnest_live (
  user_id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  videos TEXT
);
--> statement-breakpoint
CREATE INDEX playnest_live_updated ON playnest_live (updated_at);

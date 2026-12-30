CREATE TABLE playnest_accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  full_name TEXT,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX playnest_accounts_recency ON playnest_accounts (last_seen DESC, user_id);

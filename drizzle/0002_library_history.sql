CREATE TABLE playmatrix_videos (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  published INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX playmatrix_videos_recent ON playmatrix_videos (published DESC);
--> statement-breakpoint
CREATE TABLE playmatrix_history (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  played INTEGER NOT NULL,
  PRIMARY KEY(user_id,kind,video_id)
);
--> statement-breakpoint
CREATE INDEX playmatrix_history_account ON playmatrix_history (user_id,played DESC);
--> statement-breakpoint
CREATE INDEX playmatrix_history_expiry ON playmatrix_history (played);

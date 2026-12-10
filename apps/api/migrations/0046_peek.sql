-- Peek: short vertical videos with a swipeable feed, likes, comments and reports.
CREATE TABLE IF NOT EXISTS peeks (
  id TEXT PRIMARY KEY,
  author TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  caption TEXT NOT NULL DEFAULT '',
  media TEXT NOT NULL,
  duration REAL NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS peeks_created ON peeks(created DESC);
CREATE INDEX IF NOT EXISTS peeks_author ON peeks(author,created DESC);

CREATE TABLE IF NOT EXISTS peek_likes (
  peek_id TEXT NOT NULL REFERENCES peeks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  PRIMARY KEY(peek_id,user_id)
);

CREATE TABLE IF NOT EXISTS peek_comments (
  id TEXT PRIMARY KEY,
  peek_id TEXT NOT NULL REFERENCES peeks(id) ON DELETE CASCADE,
  author TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS peek_comments_peek ON peek_comments(peek_id,created);

-- One report per person per Peek. A Peek you reported disappears from your own feed.
CREATE TABLE IF NOT EXISTS peek_reports (
  peek_id TEXT NOT NULL REFERENCES peeks(id) ON DELETE CASCADE,
  reporter TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam','inappropriate','harassment','other')),
  created INTEGER NOT NULL,
  PRIMARY KEY(peek_id,reporter)
);
CREATE INDEX IF NOT EXISTS peek_reports_reporter ON peek_reports(reporter);

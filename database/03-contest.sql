-- Optional Cloudflare D1 schema. This table is never exposed by the public API.
CREATE TABLE IF NOT EXISTS contest_entries (
  edition TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  title TEXT NOT NULL,
  code TEXT NOT NULL,
  rules_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (edition, email)
);

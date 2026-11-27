-- Initial D1 schema for aryanhamedani.dev
-- Run locally: npx wrangler d1 migrations apply aryanhamedani-dev --local
-- Run remotely: npx wrangler d1 migrations apply aryanhamedani-dev --remote

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS inquiries (
  id TEXT PRIMARY KEY,
  intent TEXT NOT NULL CHECK (intent IN ('hiring', 'consulting', 'hi')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived', 'spam')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS invite_tokens (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0 AND uses_count <= max_uses),
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS peer_notes (
  id TEXT PRIMARY KEY,
  author_name TEXT NOT NULL,
  role TEXT NOT NULL,
  company TEXT NOT NULL,
  relationship TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fa')),
  body TEXT NOT NULL,
  invite_token_id TEXT REFERENCES invite_tokens(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_slug TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_url TEXT,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fa')),
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('topic', 'ama', 'feedback')),
  author_name TEXT,
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'fa')),
  body TEXT NOT NULL,
  answer TEXT,
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_inquiries_status_created_at
  ON inquiries (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_invite_tokens_token_hash
  ON invite_tokens (token_hash);

CREATE INDEX IF NOT EXISTS idx_peer_notes_status_created_at
  ON peer_notes (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comments_slug_status_created_at
  ON comments (post_slug, status, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_comments_status_created_at
  ON comments (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_suggestions_public_status_created_at
  ON suggestions (is_public, status, created_at DESC);

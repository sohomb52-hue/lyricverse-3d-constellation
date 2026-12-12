-- VESPERA PostgreSQL Schema Reference & Migration Baseline
-- Mirrors src/db/schema.ts (Drizzle ORM) cleanly without modifying existing runtime database config.

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS saved_tracks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  youtube_url TEXT NOT NULL,
  video_id TEXT NOT NULL,
  lrc_content TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_preferences (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'sequential',
  theme TEXT NOT NULL DEFAULT 'deep-space',
  quality TEXT NOT NULL DEFAULT 'auto',
  lyrics_visible BOOLEAN NOT NULL DEFAULT TRUE,
  effects JSONB NOT NULL,
  volume REAL NOT NULL DEFAULT 0.9,
  camera_intensity REAL NOT NULL DEFAULT 1,
  animation_intensity REAL NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_tracks_user_updated
  ON saved_tracks (user_id, updated_at DESC);

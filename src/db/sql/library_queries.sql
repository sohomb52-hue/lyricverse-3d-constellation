-- VESPERA Parameterized SQL Operations
-- Matches src/db/library.ts queries for auditing, migrations, and SQL maintenance.

-- 1. List a user's saved tracks ordered by most recently updated
SELECT
  st.id,
  st.title,
  st.youtube_url,
  st.video_id,
  st.lrc_content,
  st.created_at,
  st.updated_at
FROM saved_tracks AS st
INNER JOIN users AS u ON st.user_id = u.id
WHERE u.uid = $1
ORDER BY st.updated_at DESC;

-- 2. Insert a new saved track for an authenticated user
INSERT INTO saved_tracks (user_id, title, youtube_url, video_id, lrc_content)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, title, youtube_url, video_id, lrc_content, created_at, updated_at;

-- 3. Delete a user-owned saved track safely
DELETE FROM saved_tracks
WHERE id = $1 AND user_id = $2
RETURNING id;

-- 4. Upsert user constellation & playback preferences
INSERT INTO user_preferences (
  user_id,
  mode,
  theme,
  quality,
  lyrics_visible,
  effects,
  volume,
  camera_intensity,
  animation_intensity,
  updated_at
)
VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, NOW())
ON CONFLICT (user_id) DO UPDATE SET
  mode = EXCLUDED.mode,
  theme = EXCLUDED.theme,
  quality = EXCLUDED.quality,
  lyrics_visible = EXCLUDED.lyrics_visible,
  effects = EXCLUDED.effects,
  volume = EXCLUDED.volume,
  camera_intensity = EXCLUDED.camera_intensity,
  animation_intensity = EXCLUDED.animation_intensity,
  updated_at = NOW()
RETURNING
  mode,
  theme,
  quality,
  lyrics_visible,
  effects,
  volume,
  camera_intensity,
  animation_intensity,
  updated_at;

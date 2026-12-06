-- ROBLOX CHAT — Supabase PostgreSQL Schema & Security Setup
-- Bu faylı Supabase Dashboard -> SQL Editor bölməsində 1 dəfə icra edin.

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_enc TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user',
  avatar_url TEXT,
  theme_mode TEXT NOT NULL DEFAULT 'dark',
  unlocked_themes TEXT NOT NULL DEFAULT '[]',
  active_msg_theme TEXT NOT NULL DEFAULT 'none',
  first_login_completed INTEGER NOT NULL DEFAULT 0,
  can_change_phone INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  is_persistent INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  avatar_url TEXT,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  room_key TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  type TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  msg_theme TEXT NOT NULL DEFAULT 'none',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_room_time ON messages(room_key, created_at);

CREATE TABLE IF NOT EXISTS phone_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at BIGINT NOT NULL,
  resolved_at BIGINT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

-- Enable Row Level Security (server accesses tables via service_role key; anon client cannot query credentials/messages directly)
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE phone_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Media storage bucket (public read for chat images/videos/voice notes, uploads signed by backend)
INSERT INTO storage.buckets (id, name, public)
VALUES ('roblox-chat-media', 'roblox-chat-media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- RoScroll Tables
CREATE TABLE IF NOT EXISTS roscroll_accounts (
  id TEXT PRIMARY KEY,
  chat_user_id TEXT UNIQUE,
  handle TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_enc TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT NOT NULL DEFAULT '',
  follower_boost INTEGER NOT NULL DEFAULT 0,
  tutorial_completed INTEGER NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS roscroll_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  media_type TEXT NOT NULL,
  media_url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  music_id TEXT,
  music_title TEXT,
  music_url TEXT,
  mute_original_audio INTEGER NOT NULL DEFAULT 0,
  real_views_count INTEGER NOT NULL DEFAULT 0,
  views_boost INTEGER NOT NULL DEFAULT 0,
  likes_boost INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roscroll_posts_time ON roscroll_posts(created_at DESC);

CREATE TABLE IF NOT EXISTS roscroll_follows (
  follower_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  following_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (follower_id, following_id)
);

CREATE TABLE IF NOT EXISTS roscroll_likes (
  post_id TEXT NOT NULL REFERENCES roscroll_posts(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, account_id)
);

CREATE TABLE IF NOT EXISTS roscroll_views (
  post_id TEXT NOT NULL REFERENCES roscroll_posts(id) ON DELETE CASCADE,
  viewer_account_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, viewer_account_id)
);

CREATE TABLE IF NOT EXISTS roscroll_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES roscroll_posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roscroll_comments_post ON roscroll_comments(post_id, created_at ASC);

ALTER TABLE roscroll_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE roscroll_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE roscroll_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE roscroll_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE roscroll_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE roscroll_comments ENABLE ROW LEVEL SECURITY;


import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { encryptVaultPassword, hashPassword } from './crypto.ts';

const dataDir = path.resolve(process.cwd(), 'data');
export const uploadsDir = path.resolve(dataDir, 'uploads');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export const db = new Database(path.resolve(dataDir, 'roblox_chat.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    password_enc TEXT NOT NULL,
    phone TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    avatar_url TEXT,
    theme_mode TEXT NOT NULL DEFAULT 'dark',
    unlocked_themes TEXT NOT NULL DEFAULT '[]',
    active_msg_theme TEXT NOT NULL DEFAULT 'none',
    first_login_completed INTEGER NOT NULL DEFAULT 0,
    can_change_phone INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    is_persistent INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    avatar_url TEXT,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    room_key TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    type TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    media_url TEXT,
    msg_theme TEXT NOT NULL DEFAULT 'none',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_room_time ON messages(room_key, created_at);

  CREATE TABLE IF NOT EXISTS phone_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    resolved_at INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    type TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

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
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS roscroll_posts (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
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
    created_at INTEGER NOT NULL,
    FOREIGN KEY (author_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_roscroll_posts_time ON roscroll_posts(created_at DESC);

  CREATE TABLE IF NOT EXISTS roscroll_follows (
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    PRIMARY KEY (follower_id, following_id),
    FOREIGN KEY (follower_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (following_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS roscroll_likes (
    post_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    PRIMARY KEY (post_id, account_id),
    FOREIGN KEY (post_id) REFERENCES roscroll_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (account_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS roscroll_views (
    post_id TEXT NOT NULL,
    viewer_account_id TEXT NOT NULL,
    PRIMARY KEY (post_id, viewer_account_id),
    FOREIGN KEY (post_id) REFERENCES roscroll_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (viewer_account_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS roscroll_comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (post_id) REFERENCES roscroll_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES roscroll_accounts(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_roscroll_comments_post ON roscroll_comments(post_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
`);

try {
  const sessionCols = db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[];
  if (!sessionCols.some((c) => c.name === 'is_persistent')) {
    db.exec('ALTER TABLE sessions ADD COLUMN is_persistent INTEGER NOT NULL DEFAULT 1');
  }
} catch {
  // Ignore if already present
}

export function getVaultKey(): Buffer {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
    return crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest();
  }
  const existing = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('vault_key') as
    | { value: string }
    | undefined;
  if (existing) {
    return Buffer.from(existing.value, 'hex');
  }
  const fresh = crypto.randomBytes(32);
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run('vault_key', fresh.toString('hex'));
  return fresh;
}

export const vaultKey = getVaultKey();

// Seed initial single admin account TOFİQ if no users exist yet
const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
if (userCount.count === 0) {
  const adminId = 'user-tofiq-admin';
  const initialPassword = 'tofiq12';
  db.prepare(`
    INSERT INTO users (
      id, username, password_hash, password_enc, phone, role, avatar_url,
      theme_mode, unlocked_themes, active_msg_theme, first_login_completed, can_change_phone, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    adminId,
    'TOFİQ',
    hashPassword(initialPassword),
    encryptVaultPassword(initialPassword, vaultKey),
    '60-200-30-30',
    'admin',
    '/src/assets/images/roblox_chat_logo_1796471595954.jpg',
    'dark',
    '[]',
    'none',
    0,
    1,
    Date.now(),
  );
}

export interface DbUser {
  id: string;
  username: string;
  password_hash: string;
  password_enc: string;
  phone: string;
  role: 'admin' | 'user';
  avatar_url: string | null;
  theme_mode: 'light' | 'dark';
  unlocked_themes: string;
  active_msg_theme:
    | 'none'
    | 'rainbow'
    | 'gold'
    | 'neon'
    | 'aurora'
    | 'crimson'
    | 'ocean'
    | 'galaxy';
  first_login_completed: number;
  can_change_phone: number;
  created_at: number;
}

export function sanitizeUser(u: DbUser) {
  let unlocked: string[] = [];
  try {
    unlocked = JSON.parse(u.unlocked_themes || '[]');
  } catch {
    unlocked = [];
  }
  return {
    id: u.id,
    username: u.username,
    phone: u.phone,
    role: u.role,
    avatarUrl: u.avatar_url,
    themeMode: u.theme_mode,
    unlockedThemes: unlocked,
    activeMsgTheme: u.active_msg_theme,
    firstLoginCompleted: Boolean(u.first_login_completed),
    canChangePhone: Boolean(u.can_change_phone),
    createdAt: u.created_at,
  };
}

export function getPublicUser(u: DbUser) {
  let unlocked: string[] = [];
  try {
    unlocked = JSON.parse(u.unlocked_themes || '[]');
  } catch {
    unlocked = [];
  }
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    avatarUrl: u.avatar_url,
    activeMsgTheme: u.active_msg_theme,
    unlockedThemes: unlocked,
  };
}

export function makeDmRoomKey(userA: string, userB: string): string {
  return userA < userB ? `dm:${userA}:${userB}` : `dm:${userB}:${userA}`;
}

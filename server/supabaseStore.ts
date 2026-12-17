import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import * as webpushNs from 'web-push';
import { encryptVaultPassword, hashPassword } from './crypto.ts';

const webpush = (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;
import {
  ALL_BORDER_IDS,
  ALL_MSG_THEME_IDS,
  AllowedMsgTheme,
  BorderId,
  BorderRequestRecord,
  ChatStore,
  DbUser,
  GroupRecord,
  createEmptyNovaRecord,
  getBakuDateKey,
  LOCKED_BORDER_IDS,
  LockedBorderId,
  MessageRow,
  NotificationRow,
  NOVA_CYCLE_DURATION_MS,
  NOVA_DAILY_MAX_EARN,
  NOVA_TIME_MILESTONES,
  NovaPurchaseRequestRecord,
  OTP_DAILY_LIMIT,
  OTP_DEVICE_COOLDOWN_MS,
  OTP_DEVICE_MAX_CODES,
  OtpChallengeRecord,
  OtpDailyQuotaRecord,
  OtpDeviceRecord,
  PendingCallRecord,
  PhoneRequestJoined,
  PlusRequestRecord,
  PriceOverrideRecord,
  PushSubscriptionRow,
  RealtimeEmitter,
  RegistrationRequestRecord,
  RoScrollAccountRow,
  RoScrollCommentRow,
  RoScrollPostRow,
  TasksConfigRecord,
  ThemeRequestRecord,
  UserBordersRecord,
  UserNovaRecord,
  UserPlusRecord,
  UserTaskProgressRecord,
  buildDefaultTasksConfig,
  buildTasksOverviewState,
  normalizeTasksConfig,
} from './store.ts';

const MEDIA_BUCKET = 'roblox-chat-media';
const REALTIME_CHANNEL = 'roblox-chat-global';

function assertOk<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (
      res.error.code === '42P01' ||
      res.error.message.includes('Could not find the table') ||
      res.error.message.includes('does not exist')
    ) {
      throw new Error(
        'Supabase cədvəlləri tapılmadı. supabase/schema.sql faylını Supabase SQL Editor-da icra edin.',
      );
    }
    throw new Error(res.error.message);
  }
  return res.data;
}

function normalizeUserRow(row: Record<string, unknown>): DbUser {
  return {
    id: String(row.id),
    username: String(row.username),
    password_hash: String(row.password_hash),
    password_enc: String(row.password_enc),
    phone: String(row.phone || ''),
    role: row.role === 'admin' ? 'admin' : 'user',
    avatar_url: row.avatar_url ? String(row.avatar_url) : null,
    theme_mode: row.theme_mode === 'light' ? 'light' : 'dark',
    unlocked_themes: String(row.unlocked_themes || '[]'),
    active_msg_theme: ALL_MSG_THEME_IDS.includes(row.active_msg_theme as AllowedMsgTheme)
      ? (row.active_msg_theme as AllowedMsgTheme)
      : 'none',
    first_login_completed: Number(row.first_login_completed || 0),
    can_change_phone: Number(row.can_change_phone || 0),
    created_at: Number(row.created_at || Date.now()),
  };
}

function normalizeMessageRow(row: Record<string, unknown>): MessageRow {
  return {
    id: String(row.id),
    room_key: String(row.room_key),
    sender_id: String(row.sender_id),
    type: String(row.type),
    content: String(row.content || ''),
    media_url: row.media_url ? String(row.media_url) : null,
    msg_theme: String(row.msg_theme || 'none'),
    created_at: Number(row.created_at || Date.now()),
  };
}

export function createSupabaseClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY tələb olunur');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createSupabaseRealtimeEmitter(supabase: SupabaseClient): RealtimeEmitter {
  async function httpBroadcast(targetUserIds: string[] | null, event: unknown) {
    try {
      const ch = supabase.channel(REALTIME_CHANNEL);
      await ch.httpSend('rc_event', { targetUserIds, event });
    } catch {
      // Non-fatal if Realtime broadcast briefly fails
    }
  }

  return {
    sendToUser: (userId, event) => httpBroadcast([userId], event),
    sendToUsers: (userIds, event) =>
      userIds.length > 0 ? httpBroadcast(Array.from(new Set(userIds)), event) : undefined,
    broadcastAll: (event) => httpBroadcast(null, event),
    getOnlineUserIds: () => [],
    kickFromCall: async (authAdminUsername, targetUserId, kind, groupId) => {
      if (kind === 'group' && groupId) {
        await httpBroadcast([targetUserId], {
          type: 'voice:kicked',
          groupId,
          byAdmin: authAdminUsername,
        });
      } else {
        await httpBroadcast([targetUserId], {
          type: 'call:admin-kicked',
          byAdmin: authAdminUsername,
        });
      }
    },
    controlCallParticipant: async (authAdminUsername, targetUserId, action, kind, groupId) => {
      if (kind === 'group' && groupId) {
        await httpBroadcast([targetUserId], {
          type: 'voice:admin-control',
          groupId,
          action,
          byAdmin: authAdminUsername,
        });
      } else {
        await httpBroadcast([targetUserId], {
          type: 'call:admin-control',
          action,
          byAdmin: authAdminUsername,
        });
      }
    },
  };
}

interface RoScrollFallbackState {
  accounts: RoScrollAccountRow[];
  posts: RoScrollPostRow[];
  follows: { follower_id: string; following_id: string }[];
  likes: { post_id: string; account_id: string }[];
  views: { post_id: string; viewer_account_id: string }[];
  comments: RoScrollCommentRow[];
}

function normalizeRoScrollAccount(r: Record<string, unknown>): RoScrollAccountRow {
  return {
    id: String(r.id),
    chat_user_id: r.chat_user_id ? String(r.chat_user_id) : null,
    handle: String(r.handle),
    display_name: String(r.display_name),
    password_hash: String(r.password_hash),
    password_enc: String(r.password_enc),
    avatar_url: r.avatar_url ? String(r.avatar_url) : null,
    bio: String(r.bio || ''),
    follower_boost: Number(r.follower_boost || 0),
    tutorial_completed: Number(r.tutorial_completed ?? 1),
    created_at: Number(r.created_at || Date.now()),
  };
}

function normalizeRoScrollPost(r: Record<string, unknown>): RoScrollPostRow {
  return {
    id: String(r.id),
    author_id: String(r.author_id),
    media_type: r.media_type === 'image' ? 'image' : 'video',
    media_url: String(r.media_url),
    caption: String(r.caption || ''),
    music_id: r.music_id ? String(r.music_id) : null,
    music_title: r.music_title ? String(r.music_title) : null,
    music_url: r.music_url ? String(r.music_url) : null,
    mute_original_audio: Number(r.mute_original_audio || 0),
    real_views_count: Number(r.real_views_count || 0),
    views_boost: Number(r.views_boost || 0),
    likes_boost: Number(r.likes_boost || 0),
    created_at: Number(r.created_at || Date.now()),
  };
}

function normalizeRoScrollComment(r: Record<string, unknown>): RoScrollCommentRow {
  return {
    id: String(r.id),
    post_id: String(r.post_id),
    author_id: String(r.author_id),
    content: String(r.content || ''),
    created_at: Number(r.created_at || Date.now()),
  };
}

export function createSupabaseStore(supabase: SupabaseClient): ChatStore {
  let seededDone = false;
  let cachedVaultKey: Buffer | null = null;
  let cachedVapidKeys: { publicKey: string; privateKey: string } | null = null;
  let roscrollTablesOk: boolean | null = null;
  let roscrollCheckedAt = 0;
  let pushTableOk: boolean | null = null;
  let pushCheckedAt = 0;

  const APP_SETTING_TTL_MS = 10_000;
  const appSettingsCache = new Map<string, { value: string | null; expiresAt: number }>();
  const SESSION_TTL_MS = 5_000;
  const sessionCache = new Map<
    string,
    { user: DbUser; isPersistent: boolean; sessionExpiresAt: number; cacheUntil: number }
  >();

  async function getAppSettingRaw(key: string): Promise<string | null> {
    const now = Date.now();
    const cached = appSettingsCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', key)
      .maybeSingle();
    assertOk({ data, error });
    const val = data?.value ? String(data.value) : null;
    appSettingsCache.set(key, { value: val, expiresAt: now + APP_SETTING_TTL_MS });
    return val;
  }

  async function setAppSettingRaw(key: string, value: string): Promise<void> {
    appSettingsCache.set(key, { value, expiresAt: Date.now() + APP_SETTING_TTL_MS });
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key, value }, { onConflict: 'key' });
    assertOk({ data: null, error });
  }

  function isMissingTableError(error: { message: string; code?: string } | null): boolean {
    if (!error) return false;
    return (
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      error.message.includes('Could not find the table') ||
      error.message.includes('does not exist')
    );
  }

  async function hasPushTable(): Promise<boolean> {
    if (pushTableOk === true) return true;
    if (pushTableOk === false && Date.now() - pushCheckedAt < 30_000) return false;
    pushCheckedAt = Date.now();
    const { error } = await supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true });
    if (error) {
      if (isMissingTableError(error)) {
        pushTableOk = false;
        return false;
      }
      return false;
    }
    pushTableOk = true;
    return true;
  }

  async function readPushFallback(): Promise<PushSubscriptionRow[]> {
    const raw = await getAppSettingRaw('push_subs_v1');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as PushSubscriptionRow[];
      } catch {
        // Fallback to empty
      }
    }
    return [];
  }

  async function writePushFallback(list: PushSubscriptionRow[]): Promise<void> {
    await setAppSettingRaw('push_subs_v1', JSON.stringify(list));
  }

  async function hasRoScrollTables(): Promise<boolean> {
    if (roscrollTablesOk === true) return true;
    if (roscrollTablesOk === false && Date.now() - roscrollCheckedAt < 30_000) return false;
    roscrollCheckedAt = Date.now();
    const requiredTables = [
      'roscroll_accounts',
      'roscroll_posts',
      'roscroll_follows',
      'roscroll_likes',
      'roscroll_views',
      'roscroll_comments',
    ] as const;
    const checks = await Promise.all(
      requiredTables.map((tbl) => supabase.from(tbl).select('*', { count: 'exact', head: true })),
    );
    for (const c of checks) {
      if (c.error) {
        if (isMissingTableError(c.error)) {
          roscrollTablesOk = false;
          return false;
        }
        return false;
      }
    }
    roscrollTablesOk = true;
    return true;
  }

  async function readFallbackState(): Promise<RoScrollFallbackState> {
    const raw = await getAppSettingRaw('roscroll_state_v1');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<RoScrollFallbackState>;
        return {
          accounts: parsed.accounts || [],
          posts: parsed.posts || [],
          follows: parsed.follows || [],
          likes: parsed.likes || [],
          views: parsed.views || [],
          comments: parsed.comments || [],
        };
      } catch {
        // Fallback to empty
      }
    }
    return { accounts: [], posts: [], follows: [], likes: [], views: [], comments: [] };
  }

  async function writeFallbackState(state: RoScrollFallbackState): Promise<void> {
    await setAppSettingRaw('roscroll_state_v1', JSON.stringify(state));
  }

  async function ensureBucket() {
    const { data: bucket } = await supabase.storage.getBucket(MEDIA_BUCKET);
    if (!bucket) {
      await supabase.storage.createBucket(MEDIA_BUCKET, { public: true }).catch(() => {});
    }
  }

  async function getVaultKey(): Promise<Buffer> {
    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0) {
      return crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest();
    }
    if (cachedVaultKey) return cachedVaultKey;

    const { data, error } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'vault_key')
      .maybeSingle();

    if (error) {
      assertOk({ data, error });
    }

    if (data?.value) {
      cachedVaultKey = Buffer.from(data.value, 'hex');
      return cachedVaultKey;
    }

    const fresh = crypto.randomBytes(32);
    const { error: insErr } = await supabase
      .from('app_settings')
      .upsert({ key: 'vault_key', value: fresh.toString('hex') }, { onConflict: 'key' });
    if (insErr) assertOk({ data: null, error: insErr });
    cachedVaultKey = fresh;
    return fresh;
  }

  async function ensureSeeded(): Promise<void> {
    if (seededDone) return;
    await ensureBucket().catch(() => {});

    const { count, error } = await supabase
      .from('users')
      .select('id', { count: 'exact', head: true });
    assertOk({ data: count, error });

    if ((count ?? 0) === 0) {
      const vKey = await getVaultKey();
      const initialPassword = 'tofiq12';
      const { error: seedErr } = await supabase.from('users').upsert(
        {
          id: 'user-tofiq-admin',
          username: 'TOFİQ',
          password_hash: hashPassword(initialPassword),
          password_enc: encryptVaultPassword(initialPassword, vKey),
          phone: '60-200-30-30',
          role: 'admin',
          avatar_url: '/src/assets/images/roblox_chat_logo_1796471595954.jpg',
          theme_mode: 'dark',
          unlocked_themes: '[]',
          active_msg_theme: 'none',
          first_login_completed: 0,
          can_change_phone: 1,
          created_at: Date.now(),
        },
        { onConflict: 'id' },
      );
      if (seedErr) assertOk({ data: null, error: seedErr });
    }
    const epochVal = await getAppSettingRaw('onboarding_epoch_v3_done');
    if (epochVal !== '1') {
      const { error: resetErr } = await supabase
        .from('users')
        .update({ first_login_completed: 0 })
        .neq('id', '');
      if (resetErr) assertOk({ data: null, error: resetErr });
      await setAppSettingRaw('onboarding_epoch_v3_done', '1');
      sessionCache.clear();
    }
    seededDone = true;
  }

  return {
    mode: 'supabase',
    ensureSeeded,
    getVaultKey,

    async getSessionByToken(token) {
      if (!token) return null;
      const now = Date.now();
      const cached = sessionCache.get(token);
      if (cached && cached.cacheUntil > now && cached.sessionExpiresAt > now) {
        return { user: cached.user, isPersistent: cached.isPersistent };
      }

      const { data: sess, error } = await supabase
        .from('sessions')
        .select('user_id, expires_at, is_persistent')
        .eq('token', token)
        .gt('expires_at', now)
        .maybeSingle();
      assertOk({ data: sess, error });
      if (!sess) {
        sessionCache.delete(token);
        return null;
      }

      const { data: userRow, error: uErr } = await supabase
        .from('users')
        .select('*')
        .eq('id', sess.user_id)
        .maybeSingle();
      assertOk({ data: userRow, error: uErr });
      if (!userRow) {
        sessionCache.delete(token);
        return null;
      }

      const user = normalizeUserRow(userRow);
      const isPersistent = sess.is_persistent !== 0;
      sessionCache.set(token, {
        user,
        isPersistent,
        sessionExpiresAt: Number(sess.expires_at),
        cacheUntil: now + SESSION_TTL_MS,
      });
      return { user, isPersistent };
    },

    async createSession(token, userId, expiresAt, isPersistent) {
      const { error } = await supabase.from('sessions').insert({
        token,
        user_id: userId,
        expires_at: expiresAt,
        is_persistent: isPersistent ? 1 : 0,
      });
      assertOk({ data: null, error });
    },

    async deleteSession(token) {
      sessionCache.delete(token);
      const { error } = await supabase.from('sessions').delete().eq('token', token);
      assertOk({ data: null, error });
    },

    async getAllUsers() {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: true });
      const rows = assertOk({ data, error }) || [];
      return rows.map(normalizeUserRow);
    },

    async getUserById(id) {
      const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle();
      assertOk({ data, error });
      return data ? normalizeUserRow(data) : null;
    },

    async getUsersByPhone(phone) {
      const clean = phone.trim();
      if (!clean) return [];
      const { data, error } = await supabase.from('users').select('*').eq('phone', clean);
      const exact = (assertOk({ data, error }) || []).map(normalizeUserRow);
      if (exact.length > 0) return exact;
      const digitsOnly = clean.replace(/\D/g, '');
      if (!digitsOnly) return [];
      const { data: allData, error: allErr } = await supabase.from('users').select('*');
      const all = (assertOk({ data: allData, error: allErr }) || []).map(normalizeUserRow);
      return all.filter((u) => {
        if (!u.phone) return false;
        const uDigits = u.phone.replace(/\D/g, '');
        return Boolean(uDigits && uDigits === digitsOnly);
      });
    },

    async isUsernameTaken(username, excludeUserId) {
      let query = supabase.from('users').select('id').eq('username', username);
      if (excludeUserId) query = query.neq('id', excludeUserId);
      const { data, error } = await query.maybeSingle();
      assertOk({ data, error });
      return Boolean(data);
    },

    async createUser(user) {
      const { data, error } = await supabase.from('users').insert(user).select('*').single();
      return normalizeUserRow(assertOk({ data, error }));
    },

    async updateUser(id, patch) {
      const { data, error } = await supabase
        .from('users')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();
      const updated = normalizeUserRow(assertOk({ data, error }));
      for (const [tok, entry] of sessionCache.entries()) {
        if (entry.user.id === id) {
          sessionCache.set(tok, { ...entry, user: updated });
        }
      }
      return updated;
    },

    async deleteUser(id) {
      for (const [tok, entry] of sessionCache.entries()) {
        if (entry.user.id === id) sessionCache.delete(tok);
      }

      const mediaUrls = new Set<string>();
      const { data: userRow } = await supabase
        .from('users')
        .select('avatar_url')
        .eq('id', id)
        .maybeSingle();
      if (userRow?.avatar_url) mediaUrls.add(String(userRow.avatar_url));

      const dmLeftPattern = `dm:${id}:%`;
      const dmRightPattern = `dm:%:${id}`;

      const { data: ownedGroupsRaw } = await supabase
        .from('groups')
        .select('id, avatar_url')
        .eq('created_by', id);
      const ownedGroups = (ownedGroupsRaw || []) as { id: string; avatar_url: string | null }[];
      const ownedGroupIds = ownedGroups.map((g) => String(g.id));
      for (const g of ownedGroups) {
        if (g.avatar_url) mediaUrls.add(String(g.avatar_url));
      }

      const { data: relMsgsRaw } = await supabase
        .from('messages')
        .select('id, media_url')
        .or(`sender_id.eq.${id},room_key.like.${dmLeftPattern},room_key.like.${dmRightPattern}`);
      const deletedMsgIds = new Set<string>();
      for (const m of relMsgsRaw || []) {
        deletedMsgIds.add(String(m.id));
        if (m.media_url) mediaUrls.add(String(m.media_url));
      }

      for (const gid of ownedGroupIds) {
        const { data: gMsgs } = await supabase
          .from('messages')
          .select('id, media_url')
          .eq('room_key', `group:${gid}`);
        for (const m of gMsgs || []) {
          deletedMsgIds.add(String(m.id));
          if (m.media_url) mediaUrls.add(String(m.media_url));
        }
      }

      // Clean WScroll (relational OR fallback)
      if (await hasRoScrollTables()) {
        const { data: roAcc } = await supabase
          .from('roscroll_accounts')
          .select('id, avatar_url')
          .eq('chat_user_id', id)
          .maybeSingle();
        if (roAcc?.id) {
          if (roAcc.avatar_url) mediaUrls.add(String(roAcc.avatar_url));
          const { data: roPosts } = await supabase
            .from('roscroll_posts')
            .select('media_url, music_url')
            .eq('author_id', roAcc.id);
          for (const p of roPosts || []) {
            if (p.media_url) mediaUrls.add(String(p.media_url));
            if (p.music_url) mediaUrls.add(String(p.music_url));
          }
          await supabase.from('roscroll_accounts').delete().eq('id', roAcc.id);
        }
      } else {
        const st = await readFallbackState();
        const roAcc = st.accounts.find((a) => a.chat_user_id === id);
        if (roAcc) {
          if (roAcc.avatar_url) mediaUrls.add(roAcc.avatar_url);
          const ownPostIds = new Set(
            st.posts
              .filter((p) => p.author_id === roAcc.id)
              .map((p) => {
                if (p.media_url) mediaUrls.add(p.media_url);
                if (p.music_url) mediaUrls.add(p.music_url);
                return p.id;
              }),
          );
          st.accounts = st.accounts.filter((a) => a.id !== roAcc.id);
          st.posts = st.posts.filter((p) => p.author_id !== roAcc.id);
          st.follows = st.follows.filter(
            (f) => f.follower_id !== roAcc.id && f.following_id !== roAcc.id,
          );
          st.likes = st.likes.filter(
            (l) => l.account_id !== roAcc.id && !ownPostIds.has(l.post_id),
          );
          st.views = st.views.filter(
            (v) => v.viewer_account_id !== roAcc.id && !ownPostIds.has(v.post_id),
          );
          st.comments = st.comments.filter(
            (c) => c.author_id !== roAcc.id && !ownPostIds.has(c.post_id),
          );
          await writeFallbackState(st);
        }
      }

      await supabase
        .from('messages')
        .delete()
        .or(`sender_id.eq.${id},room_key.like.${dmLeftPattern},room_key.like.${dmRightPattern}`);
      for (const gid of ownedGroupIds) {
        await supabase.from('messages').delete().eq('room_key', `group:${gid}`);
        await supabase.from('groups').delete().eq('id', gid);
      }

      if (!(await hasPushTable())) {
        const pushList = await readPushFallback();
        const filteredPush = pushList.filter((s) => s.user_id !== id);
        if (filteredPush.length !== pushList.length) {
          await writePushFallback(filteredPush);
        }
      }

      const { error } = await supabase.from('users').delete().eq('id', id);
      assertOk({ data: null, error });

      const cleanObjectSetting = async (key: string) => {
        const raw = await getAppSettingRaw(key);
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && id in parsed) {
            delete parsed[id];
            await setAppSettingRaw(key, JSON.stringify(parsed));
          }
        } catch {
          // Ignore
        }
      };

      await Promise.all([
        cleanObjectSetting('user_badges_v1'),
        cleanObjectSetting('user_plus_v1'),
        cleanObjectSetting('user_last_seen_v1'),
        cleanObjectSetting('user_bios_v1'),
        cleanObjectSetting('user_emails_v1'),
        cleanObjectSetting('user_nova_v1'),
        cleanObjectSetting('user_borders_v1'),
        cleanObjectSetting('guest_accounts_v1'),
        cleanObjectSetting('nova_send_disabled_v1'),
      ]);

      const friendsRaw = await getAppSettingRaw('user_friends_v1');
      if (friendsRaw) {
        try {
          const fmap = JSON.parse(friendsRaw) as Record<string, unknown>;
          if (fmap && typeof fmap === 'object' && !Array.isArray(fmap)) {
            delete fmap[id];
            for (const [uid, arr] of Object.entries(fmap)) {
              if (Array.isArray(arr)) fmap[uid] = arr.filter((fid) => fid !== id);
            }
            await setAppSettingRaw('user_friends_v1', JSON.stringify(fmap));
          }
        } catch {
          // Ignore
        }
      }

      const isUserRoom = (rk: string) =>
        (rk.startsWith('dm:') && (rk.startsWith(`dm:${id}:`) || rk.endsWith(`:${id}`))) ||
        ownedGroupIds.some((gid) => rk === `group:${gid}`);

      const readsRaw = await getAppSettingRaw('user_room_reads_v1');
      if (readsRaw) {
        try {
          const rmap = JSON.parse(readsRaw) as Record<string, Record<string, unknown>>;
          if (rmap && typeof rmap === 'object' && !Array.isArray(rmap)) {
            delete rmap[id];
            for (const roomObj of Object.values(rmap)) {
              if (roomObj && typeof roomObj === 'object') {
                for (const rk of Object.keys(roomObj)) {
                  if (isUserRoom(rk)) delete roomObj[rk];
                }
              }
            }
            await setAppSettingRaw('user_room_reads_v1', JSON.stringify(rmap));
          }
        } catch {
          // Ignore
        }
      }

      const delivRaw = await getAppSettingRaw('room_delivered_v1');
      if (delivRaw) {
        try {
          const dmap = JSON.parse(delivRaw) as Record<string, Record<string, unknown>>;
          if (dmap && typeof dmap === 'object' && !Array.isArray(dmap)) {
            for (const rk of Object.keys(dmap)) {
              if (isUserRoom(rk)) delete dmap[rk];
              else if (dmap[rk] && typeof dmap[rk] === 'object') delete dmap[rk][id];
            }
            await setAppSettingRaw('room_delivered_v1', JSON.stringify(dmap));
          }
        } catch {
          // Ignore
        }
      }

      if (deletedMsgIds.size > 0) {
        const repRaw = await getAppSettingRaw('msg_replies_v1');
        if (repRaw) {
          try {
            const repMap = JSON.parse(repRaw) as Record<string, unknown>;
            if (repMap && typeof repMap === 'object' && !Array.isArray(repMap)) {
              let changed = false;
              for (const mid of deletedMsgIds) {
                if (mid in repMap) {
                  delete repMap[mid];
                  changed = true;
                }
              }
              if (changed) await setAppSettingRaw('msg_replies_v1', JSON.stringify(repMap));
            }
          } catch {
            // Ignore
          }
        }
      }

      for (const reqKey of [
        'plus_requests_v1',
        'theme_requests_v1',
        'border_requests_v1',
        'nova_requests_v1',
      ]) {
        const reqRaw = await getAppSettingRaw(reqKey);
        if (reqRaw) {
          try {
            const arr = JSON.parse(reqRaw);
            if (Array.isArray(arr)) {
              const filtered = arr.filter(
                (item) => !item || typeof item !== 'object' || item.userId !== id,
              );
              if (filtered.length !== arr.length) {
                await setAppSettingRaw(reqKey, JSON.stringify(filtered));
              }
            }
          } catch {
            // Ignore
          }
        }
      }

      for (const url of mediaUrls) {
        if (url) await this.deleteStoredMedia(url);
      }
    },

    async getAdmins() {
      const { data, error } = await supabase.from('users').select('id').eq('role', 'admin');
      return (assertOk({ data, error }) || []).map((r) => ({ id: String(r.id) }));
    },

    async canAccessRoom(userId, roomKey) {
      if (roomKey.startsWith('dm:')) {
        const parts = roomKey.split(':');
        if (parts.length !== 3) return false;
        return parts[1] === userId || parts[2] === userId;
      }
      if (roomKey.startsWith('group:')) {
        const groupId = roomKey.slice('group:'.length);
        const { data, error } = await supabase
          .from('group_members')
          .select('user_id')
          .eq('group_id', groupId)
          .eq('user_id', userId)
          .maybeSingle();
        assertOk({ data, error });
        return Boolean(data);
      }
      return false;
    },

    async getRoomParticipantIds(roomKey) {
      if (roomKey.startsWith('dm:')) {
        const parts = roomKey.split(':');
        if (parts.length !== 3) return [];
        return Array.from(new Set([parts[1], parts[2]]));
      }
      if (roomKey.startsWith('group:')) {
        const groupId = roomKey.slice('group:'.length);
        const { data, error } = await supabase
          .from('group_members')
          .select('user_id')
          .eq('group_id', groupId);
        return (assertOk({ data, error }) || []).map((r) => String(r.user_id));
      }
      return [];
    },

    async getGroupsForUser(userId) {
      const { data: memberships, error: mErr } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', userId);
      const groupIds = (assertOk({ data: memberships, error: mErr }) || []).map((m) =>
        String(m.group_id),
      );
      if (groupIds.length === 0) return [];

      const { data: groupsRaw, error: gErr } = await supabase
        .from('groups')
        .select('*')
        .in('id', groupIds)
        .order('created_at', { ascending: false });
      const groups = assertOk({ data: groupsRaw, error: gErr }) || [];

      const { data: allMembers, error: amErr } = await supabase
        .from('group_members')
        .select('group_id, user_id')
        .in('group_id', groupIds);
      const memberRows = assertOk({ data: allMembers, error: amErr }) || [];

      return groups.map((g) => ({
        id: String(g.id),
        name: String(g.name),
        avatarUrl: g.avatar_url ? String(g.avatar_url) : null,
        createdBy: String(g.created_by),
        createdAt: Number(g.created_at),
        memberIds: memberRows
          .filter((m) => m.group_id === g.id)
          .map((m) => String(m.user_id)),
      }));
    },

    async getAllGroups() {
      const { data: groupsRaw, error: gErr } = await supabase
        .from('groups')
        .select('*')
        .order('created_at', { ascending: false });
      const groups = assertOk({ data: groupsRaw, error: gErr }) || [];
      if (groups.length === 0) return [];

      const { data: allMembers, error: amErr } = await supabase
        .from('group_members')
        .select('group_id, user_id');
      const memberRows = assertOk({ data: allMembers, error: amErr }) || [];

      return groups.map((g) => ({
        id: String(g.id),
        name: String(g.name),
        avatarUrl: g.avatar_url ? String(g.avatar_url) : null,
        createdBy: String(g.created_by),
        createdAt: Number(g.created_at),
        memberIds: memberRows
          .filter((m) => m.group_id === g.id)
          .map((m) => String(m.user_id)),
      }));
    },

    async getGroupById(groupId) {
      const { data: g, error } = await supabase
        .from('groups')
        .select('*')
        .eq('id', groupId)
        .maybeSingle();
      assertOk({ data: g, error });
      if (!g) return null;

      const { data: members, error: mErr } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', groupId);
      const memberRows = assertOk({ data: members, error: mErr }) || [];
      return {
        id: String(g.id),
        name: String(g.name),
        avatarUrl: g.avatar_url ? String(g.avatar_url) : null,
        createdBy: String(g.created_by),
        createdAt: Number(g.created_at),
        memberIds: memberRows.map((m) => String(m.user_id)),
      };
    },

    async createGroup(group) {
      const { error: gErr } = await supabase.from('groups').insert({
        id: group.id,
        name: group.name,
        avatar_url: group.avatarUrl,
        created_by: group.createdBy,
        created_at: group.createdAt,
      });
      assertOk({ data: null, error: gErr });

      if (group.memberIds.length > 0) {
        const { error: mErr } = await supabase
          .from('group_members')
          .upsert(
            group.memberIds.map((uid) => ({ group_id: group.id, user_id: uid })),
            { onConflict: 'group_id,user_id' },
          );
        assertOk({ data: null, error: mErr });
      }
      return group;
    },

    async updateGroup(groupId, patch) {
      const { error: gErr } = await supabase
        .from('groups')
        .update({ name: patch.name, avatar_url: patch.avatarUrl })
        .eq('id', groupId);
      assertOk({ data: null, error: gErr });

      if (patch.memberIds) {
        const { error: delErr } = await supabase
          .from('group_members')
          .delete()
          .eq('group_id', groupId);
        assertOk({ data: null, error: delErr });
        if (patch.memberIds.length > 0) {
          const { error: insErr } = await supabase
            .from('group_members')
            .upsert(
              patch.memberIds.map((uid) => ({ group_id: groupId, user_id: uid })),
              { onConflict: 'group_id,user_id' },
            );
          assertOk({ data: null, error: insErr });
        }
      }
      const updated = await this.getGroupById(groupId);
      if (!updated) throw new Error('Qrup tapılmadı');
      return updated;
    },

    async deleteGroup(groupId) {
      await supabase.from('messages').delete().eq('room_key', `group:${groupId}`);
      const { error } = await supabase.from('groups').delete().eq('id', groupId);
      assertOk({ data: null, error });
    },

    async getLastMessagesForRooms(roomKeys) {
      if (roomKeys.length === 0) return {};
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .in('room_key', roomKeys)
        .order('created_at', { ascending: false })
        .limit(Math.max(100, roomKeys.length * 4));
      const rows = assertOk({ data, error }) || [];
      const out: Record<string, MessageRow> = {};
      for (const r of rows) {
        const rk = String(r.room_key);
        if (!out[rk]) out[rk] = normalizeMessageRow(r);
      }
      return out;
    },

    async getLastMessageForRoom(roomKey) {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('room_key', roomKey)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      assertOk({ data, error });
      return data ? normalizeMessageRow(data) : null;
    },

    async getMessages(roomKey, limit = 500) {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('room_key', roomKey)
        .order('created_at', { ascending: true })
        .limit(limit);
      return (assertOk({ data, error }) || []).map(normalizeMessageRow);
    },

    async getMessageById(id) {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      assertOk({ data, error });
      return data ? normalizeMessageRow(data) : null;
    },

    async insertMessage(msg) {
      const { error } = await supabase.from('messages').insert(msg);
      assertOk({ data: null, error });
    },

    async deleteMessage(id) {
      const { error } = await supabase.from('messages').delete().eq('id', id);
      assertOk({ data: null, error });
    },

    async hasPendingPhoneRequest(userId) {
      const { data, error } = await supabase
        .from('phone_requests')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .maybeSingle();
      assertOk({ data, error });
      return Boolean(data);
    },

    async countPendingPhoneRequests() {
      const { count, error } = await supabase
        .from('phone_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending');
      assertOk({ data: count, error });
      return count ?? 0;
    },

    async createPhoneRequest(id, userId, createdAt) {
      const { error } = await supabase.from('phone_requests').insert({
        id,
        user_id: userId,
        status: 'pending',
        created_at: createdAt,
      });
      assertOk({ data: null, error });
    },

    async getAllPhoneRequestsWithUsers() {
      const { data: reqs, error } = await supabase
        .from('phone_requests')
        .select('*')
        .order('created_at', { ascending: false });
      const rows = assertOk({ data: reqs, error }) || [];
      if (rows.length === 0) return [];

      const { data: usersData } = await supabase.from('users').select('id, username, phone');
      const userMap = new Map<string, { username: string; phone: string }>();
      for (const u of usersData || []) {
        userMap.set(String(u.id), { username: String(u.username), phone: String(u.phone || '') });
      }

      return rows.map((r): PhoneRequestJoined => {
        const u = userMap.get(String(r.user_id));
        return {
          id: String(r.id),
          userId: String(r.user_id),
          username: u?.username || 'İstifadəçi',
          phone: u?.phone || '',
          status:
            r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
          createdAt: Number(r.created_at),
          resolvedAt: r.resolved_at ? Number(r.resolved_at) : null,
        };
      });
    },

    async getPhoneRequestById(id) {
      const { data, error } = await supabase
        .from('phone_requests')
        .select('id, user_id, status')
        .eq('id', id)
        .maybeSingle();
      assertOk({ data, error });
      if (!data) return null;
      return {
        id: String(data.id),
        user_id: String(data.user_id),
        status: String(data.status),
      };
    },

    async resolvePhoneRequest(id, decision, resolvedAt) {
      const { error } = await supabase
        .from('phone_requests')
        .update({ status: decision, resolved_at: resolvedAt })
        .eq('id', id);
      assertOk({ data: null, error });
    },

    async getNotifications(userId, limit = 40) {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);
      return (assertOk({ data, error }) || []).map((n) => ({
        id: String(n.id),
        user_id: String(n.user_id),
        title: String(n.title),
        body: String(n.body),
        type: String(n.type),
        is_read: Number(n.is_read || 0),
        created_at: Number(n.created_at),
      }));
    },

    async createNotification(n) {
      const { error } = await supabase.from('notifications').insert(n);
      assertOk({ data: null, error });
    },

    async markNotificationsRead(userId) {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: 1 })
        .eq('user_id', userId);
      assertOk({ data: null, error });
    },

    async createSignedUploadUrl(filename) {
      await ensureBucket().catch(() => {});
      const objectPath = `media/${filename}`;
      const { data, error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .createSignedUploadUrl(objectPath);
      if (error || !data) {
        throw new Error(error?.message || 'Yükləmə linki yaradıla bilmədi');
      }
      const { data: pub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
      return {
        signedUrl: data.signedUrl,
        token: data.token,
        path: objectPath,
        publicUrl: pub.publicUrl,
      };
    },

    async saveUploadedBuffer(filename, buffer, mimeType) {
      await ensureBucket().catch(() => {});
      const objectPath = `media/${filename}`;
      const { error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(objectPath, buffer, { contentType: mimeType, upsert: false });
      if (error) {
        throw new Error(error.message || 'Fayl Supabase Storage-a yüklənmədi');
      }
      const { data: pub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(objectPath);
      return pub.publicUrl;
    },

    async deleteStoredMedia(mediaUrl) {
      const marker = `/storage/v1/object/public/${MEDIA_BUCKET}/`;
      const idx = mediaUrl.indexOf(marker);
      if (idx === -1) return;
      const objectPath = decodeURIComponent(mediaUrl.slice(idx + marker.length).split('?')[0]);
      if (objectPath) {
        await supabase.storage.from(MEDIA_BUCKET).remove([objectPath]).catch(() => {});
      }
    },

    // --- ROSCROLL METHODS (Relational tables OR seamless app_settings fallback) ---
    async getRoScrollAccountById(id) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        assertOk({ data, error });
        return data ? normalizeRoScrollAccount(data) : null;
      }
      const st = await readFallbackState();
      return st.accounts.find((a) => a.id === id) ?? null;
    },

    async getRoScrollAccountByChatUserId(chatUserId) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .select('*')
          .eq('chat_user_id', chatUserId)
          .maybeSingle();
        assertOk({ data, error });
        return data ? normalizeRoScrollAccount(data) : null;
      }
      const st = await readFallbackState();
      return st.accounts.find((a) => a.chat_user_id === chatUserId) ?? null;
    },

    async getRoScrollAccountByHandle(handle) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .select('*')
          .ilike('handle', handle)
          .maybeSingle();
        assertOk({ data, error });
        return data ? normalizeRoScrollAccount(data) : null;
      }
      const st = await readFallbackState();
      const lower = handle.toLowerCase();
      return st.accounts.find((a) => a.handle.toLowerCase() === lower) ?? null;
    },

    async isRoScrollHandleTaken(handle, excludeAccountId) {
      if (await hasRoScrollTables()) {
        let q = supabase.from('roscroll_accounts').select('id').ilike('handle', handle);
        if (excludeAccountId) q = q.neq('id', excludeAccountId);
        const { data, error } = await q.maybeSingle();
        assertOk({ data, error });
        return Boolean(data);
      }
      const st = await readFallbackState();
      const lower = handle.toLowerCase();
      return st.accounts.some(
        (a) => a.handle.toLowerCase() === lower && (!excludeAccountId || a.id !== excludeAccountId),
      );
    },

    async getAllRoScrollAccounts() {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .select('*')
          .order('created_at', { ascending: false });
        return (assertOk({ data, error }) || []).map(normalizeRoScrollAccount);
      }
      const st = await readFallbackState();
      return [...st.accounts].sort((a, b) => b.created_at - a.created_at);
    },

    async createRoScrollAccount(acc) {
      if (await hasRoScrollTables()) {
        if (acc.chat_user_id) {
          await supabase
            .from('roscroll_accounts')
            .update({ chat_user_id: null })
            .eq('chat_user_id', acc.chat_user_id);
        }
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .insert(acc)
          .select('*')
          .single();
        return normalizeRoScrollAccount(assertOk({ data, error }));
      }
      const st = await readFallbackState();
      if (acc.chat_user_id) {
        st.accounts = st.accounts.map((a) =>
          a.chat_user_id === acc.chat_user_id ? { ...a, chat_user_id: null } : a,
        );
      }
      st.accounts.unshift(acc);
      await writeFallbackState(st);
      return acc;
    },

    async updateRoScrollAccount(id, patch) {
      if (await hasRoScrollTables()) {
        if (patch.chat_user_id) {
          await supabase
            .from('roscroll_accounts')
            .update({ chat_user_id: null })
            .eq('chat_user_id', patch.chat_user_id)
            .neq('id', id);
        }
        const { data, error } = await supabase
          .from('roscroll_accounts')
          .update(patch)
          .eq('id', id)
          .select('*')
          .single();
        return normalizeRoScrollAccount(assertOk({ data, error }));
      }
      const st = await readFallbackState();
      const idx = st.accounts.findIndex((a) => a.id === id);
      if (idx === -1) throw new Error('RoScroll hesabı tapılmadı');
      if (patch.chat_user_id) {
        st.accounts = st.accounts.map((a) =>
          a.chat_user_id === patch.chat_user_id && a.id !== id ? { ...a, chat_user_id: null } : a,
        );
      }
      st.accounts[idx] = { ...st.accounts[idx], ...patch };
      await writeFallbackState(st);
      return st.accounts[idx];
    },

    async unlinkRoScrollChatUser(chatUserId) {
      if (await hasRoScrollTables()) {
        await supabase
          .from('roscroll_accounts')
          .update({ chat_user_id: null })
          .eq('chat_user_id', chatUserId);
        return;
      }
      const st = await readFallbackState();
      st.accounts = st.accounts.map((a) =>
        a.chat_user_id === chatUserId ? { ...a, chat_user_id: null } : a,
      );
      await writeFallbackState(st);
    },

    async getAllRoScrollPosts() {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_posts')
          .select('*')
          .order('created_at', { ascending: false });
        return (assertOk({ data, error }) || []).map(normalizeRoScrollPost);
      }
      const st = await readFallbackState();
      return [...st.posts].sort((a, b) => b.created_at - a.created_at);
    },

    async getRoScrollPostById(id) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_posts')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        assertOk({ data, error });
        return data ? normalizeRoScrollPost(data) : null;
      }
      const st = await readFallbackState();
      return st.posts.find((p) => p.id === id) ?? null;
    },

    async createRoScrollPost(post) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_posts')
          .insert(post)
          .select('*')
          .single();
        return normalizeRoScrollPost(assertOk({ data, error }));
      }
      const st = await readFallbackState();
      st.posts.unshift(post);
      await writeFallbackState(st);
      return post;
    },

    async deleteRoScrollPost(id) {
      if (await hasRoScrollTables()) {
        const { error } = await supabase.from('roscroll_posts').delete().eq('id', id);
        assertOk({ data: null, error });
        return;
      }
      const st = await readFallbackState();
      st.posts = st.posts.filter((p) => p.id !== id);
      st.likes = st.likes.filter((l) => l.post_id !== id);
      st.views = st.views.filter((v) => v.post_id !== id);
      st.comments = st.comments.filter((c) => c.post_id !== id);
      await writeFallbackState(st);
    },

    async updateRoScrollPost(id, patch) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_posts')
          .update(patch)
          .eq('id', id)
          .select('*')
          .single();
        return normalizeRoScrollPost(assertOk({ data, error }));
      }
      const st = await readFallbackState();
      const idx = st.posts.findIndex((p) => p.id === id);
      if (idx === -1) throw new Error('Video və ya şəkil tapılmadı');
      st.posts[idx] = { ...st.posts[idx], ...patch };
      await writeFallbackState(st);
      return st.posts[idx];
    },

    async getAllRoScrollFollows() {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_follows')
          .select('follower_id, following_id');
        return (assertOk({ data, error }) || []).map((r) => ({
          follower_id: String(r.follower_id),
          following_id: String(r.following_id),
        }));
      }
      const st = await readFallbackState();
      return st.follows;
    },

    async toggleRoScrollFollow(followerId, followingId) {
      if (followerId === followingId) throw new Error('Özünüzü izləyə bilməzsiniz');
      if (await hasRoScrollTables()) {
        const { data: existing } = await supabase
          .from('roscroll_follows')
          .select('follower_id')
          .eq('follower_id', followerId)
          .eq('following_id', followingId)
          .maybeSingle();
        if (existing) {
          await supabase
            .from('roscroll_follows')
            .delete()
            .eq('follower_id', followerId)
            .eq('following_id', followingId);
          return false;
        }
        const { error } = await supabase
          .from('roscroll_follows')
          .insert({ follower_id: followerId, following_id: followingId });
        assertOk({ data: null, error });
        return true;
      }
      const st = await readFallbackState();
      const idx = st.follows.findIndex(
        (f) => f.follower_id === followerId && f.following_id === followingId,
      );
      if (idx !== -1) {
        st.follows.splice(idx, 1);
        await writeFallbackState(st);
        return false;
      }
      st.follows.push({ follower_id: followerId, following_id: followingId });
      await writeFallbackState(st);
      return true;
    },

    async getAllRoScrollLikes() {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_likes')
          .select('post_id, account_id');
        return (assertOk({ data, error }) || []).map((r) => ({
          post_id: String(r.post_id),
          account_id: String(r.account_id),
        }));
      }
      const st = await readFallbackState();
      return st.likes;
    },

    async toggleRoScrollLike(postId, accountId) {
      if (await hasRoScrollTables()) {
        const { data: existing } = await supabase
          .from('roscroll_likes')
          .select('post_id')
          .eq('post_id', postId)
          .eq('account_id', accountId)
          .maybeSingle();
        if (existing) {
          await supabase
            .from('roscroll_likes')
            .delete()
            .eq('post_id', postId)
            .eq('account_id', accountId);
          return false;
        }
        const { error } = await supabase
          .from('roscroll_likes')
          .insert({ post_id: postId, account_id: accountId });
        assertOk({ data: null, error });
        return true;
      }
      const st = await readFallbackState();
      const idx = st.likes.findIndex((l) => l.post_id === postId && l.account_id === accountId);
      if (idx !== -1) {
        st.likes.splice(idx, 1);
        await writeFallbackState(st);
        return false;
      }
      st.likes.push({ post_id: postId, account_id: accountId });
      await writeFallbackState(st);
      return true;
    },

    async recordRoScrollView(postId, viewerAccountId) {
      const post = await this.getRoScrollPostById(postId);
      if (!post) return { counted: false, realViewsCount: 0 };
      if (post.author_id === viewerAccountId) {
        return { counted: false, realViewsCount: post.real_views_count };
      }

      if (await hasRoScrollTables()) {
        const { data: existing } = await supabase
          .from('roscroll_views')
          .select('post_id')
          .eq('post_id', postId)
          .eq('viewer_account_id', viewerAccountId)
          .maybeSingle();
        if (existing) {
          return { counted: false, realViewsCount: post.real_views_count };
        }
        const { error: insErr } = await supabase
          .from('roscroll_views')
          .insert({ post_id: postId, viewer_account_id: viewerAccountId });
        if (insErr) {
          return { counted: false, realViewsCount: post.real_views_count };
        }
        const nextViews = post.real_views_count + 1;
        await supabase
          .from('roscroll_posts')
          .update({ real_views_count: nextViews })
          .eq('id', postId);
        return { counted: true, realViewsCount: nextViews };
      }

      const st = await readFallbackState();
      const already = st.views.some(
        (v) => v.post_id === postId && v.viewer_account_id === viewerAccountId,
      );
      if (already) {
        return { counted: false, realViewsCount: post.real_views_count };
      }
      st.views.push({ post_id: postId, viewer_account_id: viewerAccountId });
      const pIdx = st.posts.findIndex((p) => p.id === postId);
      let nextViews = post.real_views_count;
      if (pIdx !== -1) {
        st.posts[pIdx].real_views_count = (st.posts[pIdx].real_views_count || 0) + 1;
        nextViews = st.posts[pIdx].real_views_count;
      }
      await writeFallbackState(st);
      return { counted: true, realViewsCount: nextViews };
    },

    async getRoScrollComments(postId) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_comments')
          .select('*')
          .eq('post_id', postId)
          .order('created_at', { ascending: true });
        return (assertOk({ data, error }) || []).map(normalizeRoScrollComment);
      }
      const st = await readFallbackState();
      return st.comments
        .filter((c) => c.post_id === postId)
        .sort((a, b) => a.created_at - b.created_at);
    },

    async getAllRoScrollCommentCounts() {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase.from('roscroll_comments').select('post_id');
        const rows = assertOk({ data, error }) || [];
        const map: Record<string, number> = {};
        for (const r of rows) {
          const pid = String(r.post_id);
          map[pid] = (map[pid] || 0) + 1;
        }
        return map;
      }
      const st = await readFallbackState();
      const map: Record<string, number> = {};
      for (const c of st.comments) map[c.post_id] = (map[c.post_id] || 0) + 1;
      return map;
    },

    async getRoScrollCommentById(id) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_comments')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        assertOk({ data, error });
        return data ? normalizeRoScrollComment(data) : null;
      }
      const st = await readFallbackState();
      return st.comments.find((c) => c.id === id) ?? null;
    },

    async createRoScrollComment(c) {
      if (await hasRoScrollTables()) {
        const { data, error } = await supabase
          .from('roscroll_comments')
          .insert(c)
          .select('*')
          .single();
        return normalizeRoScrollComment(assertOk({ data, error }));
      }
      const st = await readFallbackState();
      st.comments.push(c);
      await writeFallbackState(st);
      return c;
    },

    async deleteRoScrollComment(id) {
      if (await hasRoScrollTables()) {
        const { error } = await supabase.from('roscroll_comments').delete().eq('id', id);
        assertOk({ data: null, error });
        return;
      }
      const st = await readFallbackState();
      st.comments = st.comments.filter((c) => c.id !== id);
      await writeFallbackState(st);
    },

    // --- WEB PUSH NOTIFICATIONS ---
    async getOrCreateVapidKeys() {
      const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
      const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
      if (envPub && envPriv) {
        return { publicKey: envPub, privateKey: envPriv };
      }
      if (cachedVapidKeys) return cachedVapidKeys;

      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'vapid_keys_v1')
        .maybeSingle();
      assertOk({ data, error });

      if (data?.value) {
        try {
          const parsed = JSON.parse(data.value) as { publicKey?: string; privateKey?: string };
          if (parsed.publicKey && parsed.privateKey) {
            cachedVapidKeys = { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
            return cachedVapidKeys;
          }
        } catch {
          // Regenerate if malformed
        }
      }

      const fresh = webpush.generateVAPIDKeys();
      const { error: insErr } = await supabase
        .from('app_settings')
        .upsert({ key: 'vapid_keys_v1', value: JSON.stringify(fresh) }, { onConflict: 'key' });
      assertOk({ data: null, error: insErr });
      cachedVapidKeys = fresh;
      return fresh;
    },

    async savePushSubscription(sub) {
      if (await hasPushTable()) {
        const { error } = await supabase
          .from('push_subscriptions')
          .upsert(sub, { onConflict: 'endpoint' });
        assertOk({ data: null, error });
        return;
      }
      const list = await readPushFallback();
      const next = list.filter((s) => s.endpoint !== sub.endpoint);
      next.push(sub);
      await writePushFallback(next);
    },

    async deletePushSubscriptionByEndpoint(endpoint) {
      if (await hasPushTable()) {
        const { error } = await supabase
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', endpoint);
        assertOk({ data: null, error });
        return;
      }
      const list = await readPushFallback();
      const next = list.filter((s) => s.endpoint !== endpoint);
      if (next.length !== list.length) {
        await writePushFallback(next);
      }
    },

    async getPushSubscriptionsForUsers(userIds) {
      const unique = Array.from(new Set(userIds.filter(Boolean)));
      if (unique.length === 0) return [];
      if (await hasPushTable()) {
        const { data, error } = await supabase
          .from('push_subscriptions')
          .select('*')
          .in('user_id', unique);
        return (assertOk({ data, error }) || []).map((r) => ({
          id: String(r.id),
          user_id: String(r.user_id),
          endpoint: String(r.endpoint),
          p256dh: String(r.p256dh),
          auth: String(r.auth),
          user_agent: String(r.user_agent || ''),
          created_at: Number(r.created_at || Date.now()),
        }));
      }
      const list = await readPushFallback();
      const set = new Set(unique);
      return list.filter((s) => set.has(s.user_id));
    },

    // --- PENDING RINGING CALL INVITES ---
    async savePendingCall(call) {
      const now = Date.now();
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'pending_calls_v1')
        .maybeSingle();
      assertOk({ data, error });
      let list: PendingCallRecord[] = [];
      if (data?.value) {
        try {
          const parsed = JSON.parse(data.value);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      list = list.filter((c) => {
        if (c.expires_at <= now) return false;
        if (c.id === call.id) return false;
        if (call.kind === 'direct' && c.kind === 'direct') {
          if (
            c.caller_id === call.caller_id &&
            c.target_user_id === call.target_user_id
          ) {
            return false;
          }
        }
        if (call.kind === 'group' && c.kind === 'group') {
          if (c.caller_id === call.caller_id && c.group_id === call.group_id) {
            return false;
          }
        }
        return true;
      });
      list.unshift(call);
      const { error: upErr } = await supabase
        .from('app_settings')
        .upsert(
          { key: 'pending_calls_v1', value: JSON.stringify(list.slice(0, 100)) },
          { onConflict: 'key' },
        );
      assertOk({ data: null, error: upErr });
    },

    async getPendingCallsForUser(userId, groupIds) {
      const now = Date.now();
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'pending_calls_v1')
        .maybeSingle();
      assertOk({ data, error });
      if (!data?.value) return [];
      try {
        const list = JSON.parse(data.value) as PendingCallRecord[];
        const groupSet = new Set(groupIds);
        return list.filter((c) => {
          if (c.expires_at <= now) return false;
          if (c.kind === 'direct') return c.target_user_id === userId;
          if (c.kind === 'group') {
            return Boolean(c.group_id && groupSet.has(c.group_id) && c.caller_id !== userId);
          }
          return false;
        });
      } catch {
        return [];
      }
    },

    async deletePendingCallsForPair(kind, userA, userB, groupId) {
      const now = Date.now();
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'pending_calls_v1')
        .maybeSingle();
      assertOk({ data, error });
      if (!data?.value) return;
      try {
        const list = JSON.parse(data.value) as PendingCallRecord[];
        const next = list.filter((c) => {
          if (c.expires_at <= now) return false;
          if (kind === 'direct' && c.kind === 'direct') {
            const matchAB = c.caller_id === userA && c.target_user_id === userB;
            const matchBA = c.caller_id === userB && c.target_user_id === userA;
            if (matchAB || matchBA) return false;
          }
          if (kind === 'group' && c.kind === 'group') {
            if (c.caller_id === userA && (!groupId || c.group_id === groupId)) return false;
          }
          return true;
        });
        await supabase
          .from('app_settings')
          .upsert({ key: 'pending_calls_v1', value: JSON.stringify(next) }, { onConflict: 'key' });
      } catch {
        // Ignore
      }
    },
    // --- BADGES & MESSAGE REPLIES ---
    async getUserBadgesMap() {
      const raw = await getAppSettingRaw('user_badges_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, ('blue' | 'yellow' | 'green')[]> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (Array.isArray(v)) {
            out[k] = v
              .filter(
                (b): b is 'blue' | 'yellow' | 'green' =>
                  b === 'blue' || b === 'yellow' || b === 'green',
              )
              .slice(0, 3);
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async setUserBadges(userId, badges) {
      const map = await this.getUserBadgesMap();
      const unique: ('blue' | 'yellow' | 'green')[] = [];
      for (const b of badges) {
        if ((b === 'blue' || b === 'yellow' || b === 'green') && !unique.includes(b)) {
          unique.push(b);
          if (unique.length >= 3) break;
        }
      }
      map[userId] = unique;
      await setAppSettingRaw('user_badges_v1', JSON.stringify(map));
    },

    async getMessageRepliesMap() {
      const raw = await getAppSettingRaw('msg_replies_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
        return {};
      } catch {
        return {};
      }
    },

    async saveMessageReply(messageId, reply) {
      const map = await this.getMessageRepliesMap();
      map[messageId] = reply;
      const entries = Object.entries(map);
      const trimmed = entries.length > 2000 ? Object.fromEntries(entries.slice(-2000)) : map;
      await setAppSettingRaw('msg_replies_v1', JSON.stringify(trimmed));
    },

    async deleteMessageReply(messageId) {
      const map = await this.getMessageRepliesMap();
      if (!(messageId in map)) return;
      delete map[messageId];
      await setAppSettingRaw('msg_replies_v1', JSON.stringify(map));
    },

    // --- HICHAT PLUS MEMBERSHIP & REQUESTS ---
    async getUserPlusMap() {
      const raw = await getAppSettingRaw('user_plus_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, UserPlusRecord>;
        }
        return {};
      } catch {
        return {};
      }
    },

    async setUserPlus(userId, record) {
      const map = await this.getUserPlusMap();
      map[userId] = record;
      await setAppSettingRaw('user_plus_v1', JSON.stringify(map));
    },

    async getPlusRequests() {
      const raw = await getAppSettingRaw('plus_requests_v1');
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as PlusRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createPlusRequest(reqItem) {
      const list = await this.getPlusRequests();
      list.unshift(reqItem);
      await setAppSettingRaw('plus_requests_v1', JSON.stringify(list.slice(0, 300)));
    },

    async resolvePlusRequest(requestId, decision, resolvedAt) {
      const list = await this.getPlusRequests();
      const idx = list.findIndex((r) => r.id === requestId);
      if (idx === -1) return null;
      const updated: PlusRequestRecord = {
        ...list[idx],
        status: decision,
        resolvedAt,
      };
      list[idx] = updated;
      await setAppSettingRaw('plus_requests_v1', JSON.stringify(list));
      return updated;
    },

    async isStripeSessionUsed(sessionId) {
      const raw = await getAppSettingRaw('plus_stripe_sessions_v1');
      if (!raw) return false;
      try {
        const list = JSON.parse(raw) as string[];
        return Array.isArray(list) && list.includes(sessionId);
      } catch {
        return false;
      }
    },

    async markStripeSessionUsed(sessionId) {
      const raw = await getAppSettingRaw('plus_stripe_sessions_v1');
      let list: string[] = [];
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      if (!list.includes(sessionId)) {
        list.push(sessionId);
      }
      await setAppSettingRaw('plus_stripe_sessions_v1', JSON.stringify(list.slice(-500)));
    },

    // --- USER LAST SEEN, UNREAD, RECEIPTS & GAMING MESSAGE THEMES ---
    async getUserLastSeenMap() {
      const raw = await getAppSettingRaw('user_last_seen_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
            out[k] = v;
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async updateUserLastSeen(userId, timestamp = Date.now()) {
      const map = await this.getUserLastSeenMap();
      const ts = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now();
      map[userId] = ts;
      await setAppSettingRaw('user_last_seen_v1', JSON.stringify(map));
      return map;
    },

    async getThemeRequests() {
      const raw = await getAppSettingRaw('theme_requests_v1');
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as ThemeRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createThemeRequest(reqItem) {
      const list = await this.getThemeRequests();
      list.unshift(reqItem);
      await setAppSettingRaw('theme_requests_v1', JSON.stringify(list.slice(0, 300)));
    },

    async resolveThemeRequest(requestId, decision, resolvedAt) {
      const list = await this.getThemeRequests();
      const idx = list.findIndex((r) => r.id === requestId);
      if (idx === -1) return null;
      const updated: ThemeRequestRecord = {
        ...list[idx],
        status: decision,
        resolvedAt,
      };
      list[idx] = updated;
      await setAppSettingRaw('theme_requests_v1', JSON.stringify(list));
      return updated;
    },

    async getAllRoomReadsMap() {
      const raw = await getAppSettingRaw('user_room_reads_v1');
      if (!raw) return {};
      try {
        const all = JSON.parse(raw) as Record<string, Record<string, unknown>>;
        const out: Record<string, Record<string, number>> = {};
        for (const [uid, rooms] of Object.entries(all || {})) {
          if (!rooms || typeof rooms !== 'object') continue;
          const clean: Record<string, number> = {};
          for (const [rk, ts] of Object.entries(rooms)) {
            if (typeof ts === 'number' && Number.isFinite(ts) && ts >= 0) {
              clean[rk] = ts;
            }
          }
          out[uid] = clean;
        }
        return out;
      } catch {
        return {};
      }
    },

    async getRoomReadMap(userId) {
      const all = await this.getAllRoomReadsMap();
      return all[userId] || {};
    },

    async markRoomRead(userId, roomKey, readAt = Date.now()) {
      const all = await this.getAllRoomReadsMap();
      const mine = { ...(all[userId] || {}) };
      const ts = Number.isFinite(readAt) && readAt > 0 ? readAt : Date.now();
      mine[roomKey] = Math.max(mine[roomKey] || 0, ts);
      all[userId] = mine;
      await setAppSettingRaw('user_room_reads_v1', JSON.stringify(all));
      return mine;
    },

    async getRoomDeliveredMap() {
      const raw = await getAppSettingRaw('room_delivered_v1');
      if (!raw) return {};
      try {
        const all = JSON.parse(raw) as Record<string, Record<string, unknown>>;
        const out: Record<string, Record<string, number>> = {};
        for (const [rk, users] of Object.entries(all || {})) {
          if (!users || typeof users !== 'object') continue;
          const clean: Record<string, number> = {};
          for (const [uid, ts] of Object.entries(users)) {
            if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
              clean[uid] = ts;
            }
          }
          out[rk] = clean;
        }
        return out;
      } catch {
        return {};
      }
    },

    async markRoomDelivered(userId, roomKey, deliveredAt = Date.now()) {
      const all = await this.getRoomDeliveredMap();
      const room = { ...(all[roomKey] || {}) };
      const ts = Number.isFinite(deliveredAt) && deliveredAt > 0 ? deliveredAt : Date.now();
      if ((room[userId] || 0) >= ts) {
        return room;
      }
      room[userId] = ts;
      all[roomKey] = room;
      await setAppSettingRaw('room_delivered_v1', JSON.stringify(all));
      return room;
    },

    async markRoomsDeliveredBatch(userId, roomKeys, deliveredAt = Date.now()) {
      const all = await this.getRoomDeliveredMap();
      const ts = Number.isFinite(deliveredAt) && deliveredAt > 0 ? deliveredAt : Date.now();
      let changed = false;
      for (const rk of roomKeys) {
        if (!rk) continue;
        const room = { ...(all[rk] || {}) };
        if ((room[userId] || 0) < ts) {
          room[userId] = ts;
          all[rk] = room;
          changed = true;
        }
      }
      if (changed) {
        await setAppSettingRaw('room_delivered_v1', JSON.stringify(all));
      }
      return all;
    },

    async countUnreadForRooms(userId, roomKeys, readMap, fallbackTs) {
      const out: Record<string, number> = {};
      if (roomKeys.length === 0) return out;
      let minCutoff = fallbackTs;
      for (const rk of roomKeys) {
        const c = readMap[rk] !== undefined ? readMap[rk] : fallbackTs;
        if (c < minCutoff) minCutoff = c;
      }
      const { data, error } = await supabase
        .from('messages')
        .select('room_key, created_at')
        .in('room_key', roomKeys)
        .neq('sender_id', userId)
        .gt('created_at', minCutoff);
      assertOk({ data, error });
      for (const row of data || []) {
        const rk = String(row.room_key);
        const createdAt = Number(row.created_at || 0);
        const cutoff = readMap[rk] !== undefined ? readMap[rk] : fallbackTs;
        if (createdAt > cutoff) {
          out[rk] = (out[rk] || 0) + 1;
        }
      }
      return out;
    },

    // --- FRIENDS, BIOS, BORDERS, REGISTRATION REQUESTS & PRICING ---
    async getUserFriendsMap() {
      const raw = await getAppSettingRaw('user_friends_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, string[]> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (Array.isArray(v)) {
            out[k] = Array.from(new Set(v.filter((x): x is string => typeof x === 'string' && x !== k)));
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async getFriendsForUser(userId) {
      const map = await this.getUserFriendsMap();
      return map[userId] || [];
    },

    async addFriend(userId, friendId) {
      if (!friendId || friendId === userId) return this.getFriendsForUser(userId);
      const map = await this.getUserFriendsMap();
      const list = Array.from(new Set([...(map[userId] || []), friendId]));
      map[userId] = list;
      await setAppSettingRaw('user_friends_v1', JSON.stringify(map));
      return list;
    },

    async removeFriend(userId, friendId) {
      const map = await this.getUserFriendsMap();
      const list = (map[userId] || []).filter((id) => id !== friendId);
      map[userId] = list;
      await setAppSettingRaw('user_friends_v1', JSON.stringify(map));
      return list;
    },

    async getUserBiosMap() {
      const raw = await getAppSettingRaw('user_bios_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (typeof v === 'string') out[k] = v;
        }
        return out;
      } catch {
        return {};
      }
    },

    async setUserBio(userId, bio) {
      const map = await this.getUserBiosMap();
      const clean = String(bio || '').trim().slice(0, 240);
      map[userId] = clean;
      await setAppSettingRaw('user_bios_v1', JSON.stringify(map));
      return clean;
    },

    async getUserEmailsMap() {
      const raw = await getAppSettingRaw('user_emails_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (typeof v === 'string') out[k] = v;
        }
        return out;
      } catch {
        return {};
      }
    },

    async setUserEmail(userId, email) {
      const map = await this.getUserEmailsMap();
      const clean = String(email || '').trim().toLowerCase().slice(0, 160);
      map[userId] = clean;
      await setAppSettingRaw('user_emails_v1', JSON.stringify(map));
      return clean;
    },

    async getGuestAccountsMap() {
      const raw = await getAppSettingRaw('guest_accounts_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, { createdAt?: unknown }>;
        const out: Record<string, { createdAt: number }> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (v && typeof v === 'object') {
            out[k] = { createdAt: Number(v.createdAt) || 0 };
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    async setGuestAccount(userId, createdAt) {
      const map = await this.getGuestAccountsMap();
      if (createdAt === null) {
        delete map[userId];
      } else {
        map[userId] = { createdAt };
      }
      await setAppSettingRaw('guest_accounts_v1', JSON.stringify(map));
    },

    async getUserNovaMap() {
      const raw = await getAppSettingRaw('user_nova_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, Partial<UserNovaRecord>>;
        const out: Record<string, UserNovaRecord> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (!v || typeof v !== 'object') continue;
          out[k] = {
            balance: Math.max(0, Math.floor(Number(v.balance) || 0)),
            cycleActiveMs: Math.max(0, Number(v.cycleActiveMs) || 0),
            claimedTierIndex:
              typeof v.claimedTierIndex === 'number' ? Math.trunc(v.claimedTierIndex) : -1,
            lastTickAt: Math.max(0, Number(v.lastTickAt) || 0),
            totalActiveMs: Math.max(0, Number(v.totalActiveMs) || 0),
            dailyDateKey: typeof v.dailyDateKey === 'string' ? v.dailyDateKey : undefined,
            dailyEarnedNova: Math.max(0, Math.floor(Number(v.dailyEarnedNova) || 0)),
            updatedAt: Math.max(0, Number(v.updatedAt) || 0),
          };
        }
        return out;
      } catch {
        return {};
      }
    },

    async tickUserNovaActivity(userId, isForeground, now = Date.now()) {
      const map = await this.getUserNovaMap();
      const prev = map[userId] || createEmptyNovaRecord(now);
      const todayKey = getBakuDateKey(now);
      const isSameDay = prev.dailyDateKey === todayKey;
      const awardedMilestones: Array<{ minutes: number; reward: number; label: string }> = [];
      let awardedNova = 0;

      const baseCycleMs = isSameDay ? Math.max(0, prev.cycleActiveMs) : 0;
      const baseClaimedIdx = isSameDay
        ? Math.min(NOVA_TIME_MILESTONES.length - 1, prev.claimedTierIndex)
        : -1;
      let dailyEarnedNova = isSameDay
        ? Math.min(NOVA_DAILY_MAX_EARN, Math.max(0, Math.floor(Number(prev.dailyEarnedNova || 0))))
        : 0;
      const balanceStart = Math.max(0, Math.floor(prev.balance));

      if (!isForeground) {
        const next: UserNovaRecord = {
          ...prev,
          balance: balanceStart,
          cycleActiveMs: Math.min(NOVA_CYCLE_DURATION_MS, baseCycleMs),
          claimedTierIndex: baseClaimedIdx,
          dailyDateKey: todayKey,
          dailyEarnedNova,
          lastTickAt: 0,
          updatedAt: now,
        };
        map[userId] = next;
        await setAppSettingRaw('user_nova_v1', JSON.stringify(map));
        return { record: next, awardedNova: 0, awardedMilestones: [] };
      }

      const gap = isSameDay && prev.lastTickAt > 0 ? now - prev.lastTickAt : 0;
      const delta = gap > 0 && gap <= 90_000 ? gap : 0;
      const totalActiveMs = Math.max(0, prev.totalActiveMs) + delta;
      let cycleActiveMs = Math.min(NOVA_CYCLE_DURATION_MS, baseCycleMs + delta);
      let claimedTierIndex = baseClaimedIdx;
      let balance = balanceStart;

      if (dailyEarnedNova < NOVA_DAILY_MAX_EARN) {
        for (let i = 0; i < NOVA_TIME_MILESTONES.length; i += 1) {
          const m = NOVA_TIME_MILESTONES[i];
          if (
            i > claimedTierIndex &&
            cycleActiveMs >= m.ms &&
            dailyEarnedNova < NOVA_DAILY_MAX_EARN
          ) {
            const grant = Math.min(m.reward, NOVA_DAILY_MAX_EARN - dailyEarnedNova);
            if (grant > 0) {
              balance += grant;
              dailyEarnedNova += grant;
              awardedNova += grant;
              awardedMilestones.push({ minutes: m.minutes, reward: grant, label: m.label });
            }
            claimedTierIndex = i;
          }
        }
      }

      const next: UserNovaRecord = {
        balance,
        cycleActiveMs,
        claimedTierIndex,
        lastTickAt: now,
        totalActiveMs,
        dailyDateKey: todayKey,
        dailyEarnedNova,
        updatedAt: now,
      };
      map[userId] = next;
      await setAppSettingRaw('user_nova_v1', JSON.stringify(map));
      return { record: next, awardedNova, awardedMilestones };
    },

    async adjustUserNova(userId, delta, requireSufficient = false) {
      const map = await this.getUserNovaMap();
      const now = Date.now();
      const prev = map[userId] || createEmptyNovaRecord(now);
      const cleanDelta = Math.trunc(Number(delta) || 0);
      const nextBalance = Math.floor(prev.balance) + cleanDelta;
      if (requireSufficient && nextBalance < 0) {
        return { ok: false, record: prev };
      }
      const next: UserNovaRecord = {
        ...prev,
        balance: Math.max(0, nextBalance),
        updatedAt: now,
      };
      map[userId] = next;
      await setAppSettingRaw('user_nova_v1', JSON.stringify(map));
      return { ok: true, record: next };
    },

    async getNovaSendDisabledMap() {
      const raw = await getAppSettingRaw('nova_send_disabled_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (v === true) out[k] = true;
        }
        return out;
      } catch {
        return {};
      }
    },

    async setUserNovaSendDisabled(userId, disabled) {
      const map = await this.getNovaSendDisabledMap();
      if (disabled) {
        map[userId] = true;
      } else {
        delete map[userId];
      }
      await setAppSettingRaw('nova_send_disabled_v1', JSON.stringify(map));
      return map;
    },

    async transferUserNova(fromUserId, toUserId, amount) {
      const cleanAmount = Math.trunc(Number(amount) || 0);
      if (!fromUserId || !toUserId || fromUserId === toUserId || cleanAmount <= 0) {
        return { ok: false, error: 'Keçərli NOVA miqdarı daxil edin' };
      }
      const map = await this.getUserNovaMap();
      const now = Date.now();
      const senderPrev = map[fromUserId] || createEmptyNovaRecord(now);
      const senderBalance = Math.floor(senderPrev.balance);
      if (senderBalance < cleanAmount) {
        return { ok: false, error: 'Kifayət qədər NOVA balansınız yoxdur' };
      }
      const recipientPrev = map[toUserId] || createEmptyNovaRecord(now);
      const senderNext: UserNovaRecord = {
        ...senderPrev,
        balance: senderBalance - cleanAmount,
        updatedAt: now,
      };
      const recipientNext: UserNovaRecord = {
        ...recipientPrev,
        balance: Math.max(0, Math.floor(recipientPrev.balance)) + cleanAmount,
        updatedAt: now,
      };
      map[fromUserId] = senderNext;
      map[toUserId] = recipientNext;
      await setAppSettingRaw('user_nova_v1', JSON.stringify(map));
      return { ok: true, senderRecord: senderNext, recipientRecord: recipientNext };
    },

    async redeemNovaPromoCode(userId, promoId, rewardNova, maxUsers) {
      const cleanReward = Math.trunc(Number(rewardNova) || 0);
      if (!userId || !promoId || cleanReward <= 0) {
        return { ok: false, reason: 'invalid' as const };
      }
      const raw = await getAppSettingRaw('nova_promo_redemptions_v1');
      let promoMap: Record<string, { userIds: string[]; updatedAt: number }> = {};
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Record<
            string,
            { userIds?: unknown; updatedAt?: unknown }
          >;
          for (const [k, v] of Object.entries(parsed || {})) {
            promoMap[k] = {
              userIds: Array.isArray(v?.userIds)
                ? v.userIds.filter((id): id is string => typeof id === 'string')
                : [],
              updatedAt: Number(v?.updatedAt) || 0,
            };
          }
        } catch {
          promoMap = {};
        }
      }
      const entry = promoMap[promoId] || { userIds: [], updatedAt: 0 };
      if (entry.userIds.includes(userId)) {
        return { ok: false, reason: 'already_redeemed' as const };
      }
      if (typeof maxUsers === 'number' && maxUsers > 0 && entry.userIds.length >= maxUsers) {
        return { ok: false, reason: 'limit_reached' as const };
      }
      const now = Date.now();
      promoMap[promoId] = {
        userIds: [...entry.userIds, userId],
        updatedAt: now,
      };
      await setAppSettingRaw('nova_promo_redemptions_v1', JSON.stringify(promoMap));

      const novaMap = await this.getUserNovaMap();
      const prev = novaMap[userId] || createEmptyNovaRecord(now);
      const next: UserNovaRecord = {
        ...prev,
        balance: Math.max(0, Math.floor(prev.balance)) + cleanReward,
        updatedAt: now,
      };
      novaMap[userId] = next;
      await setAppSettingRaw('user_nova_v1', JSON.stringify(novaMap));
      return { ok: true, record: next };
    },

    async getUserBordersMap() {
      const raw = await getAppSettingRaw('user_borders_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw) as Record<string, Partial<UserBordersRecord>>;
        const out: Record<string, UserBordersRecord> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          const unlocked = Array.isArray(v?.unlocked)
            ? v.unlocked.filter((b): b is LockedBorderId => LOCKED_BORDER_IDS.includes(b))
            : [];
          const active: BorderId =
            v?.active && ALL_BORDER_IDS.includes(v.active as BorderId) ? (v.active as BorderId) : 'none';
          out[k] = { unlocked, active };
        }
        return out;
      } catch {
        return {};
      }
    },

    async setUserBorders(userId, record, allowAnyActive = false) {
      const map = await this.getUserBordersMap();
      const unlocked = Array.from(
        new Set(record.unlocked.filter((b): b is LockedBorderId => LOCKED_BORDER_IDS.includes(b))),
      );
      const active: BorderId =
        record.active &&
        record.active !== 'none' &&
        (allowAnyActive
          ? ALL_BORDER_IDS.includes(record.active)
          : unlocked.includes(record.active as LockedBorderId))
          ? record.active
          : 'none';
      const clean: UserBordersRecord = { unlocked, active };
      map[userId] = clean;
      await setAppSettingRaw('user_borders_v1', JSON.stringify(map));
      return clean;
    },

    async getBorderRequests() {
      const raw = await getAppSettingRaw('border_requests_v1');
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as BorderRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createBorderRequest(reqItem) {
      const list = await this.getBorderRequests();
      list.unshift(reqItem);
      await setAppSettingRaw('border_requests_v1', JSON.stringify(list.slice(0, 300)));
    },

    async resolveBorderRequest(requestId, decision, resolvedAt) {
      const list = await this.getBorderRequests();
      const idx = list.findIndex((r) => r.id === requestId);
      if (idx === -1) return null;
      const updated: BorderRequestRecord = {
        ...list[idx],
        status: decision,
        resolvedAt,
      };
      list[idx] = updated;
      await setAppSettingRaw('border_requests_v1', JSON.stringify(list));
      return updated;
    },

    async getNovaRequests() {
      const raw = await getAppSettingRaw('nova_requests_v1');
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as NovaPurchaseRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createNovaRequest(reqItem) {
      const list = await this.getNovaRequests();
      list.unshift(reqItem);
      await setAppSettingRaw('nova_requests_v1', JSON.stringify(list.slice(0, 300)));
    },

    async resolveNovaRequest(requestId, decision, resolvedAt) {
      const list = await this.getNovaRequests();
      const idx = list.findIndex((r) => r.id === requestId);
      if (idx === -1) return null;
      const updated: NovaPurchaseRequestRecord = {
        ...list[idx],
        status: decision,
        resolvedAt,
      };
      list[idx] = updated;
      await setAppSettingRaw('nova_requests_v1', JSON.stringify(list));
      return updated;
    },

    async getRegistrationRequests() {
      const raw = await getAppSettingRaw('reg_requests_v1');
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? (parsed as RegistrationRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async getRegistrationRequestById(id) {
      const list = await this.getRegistrationRequests();
      return list.find((r) => r.id === id) || null;
    },

    async createRegistrationRequest(reqItem) {
      const list = await this.getRegistrationRequests();
      list.unshift(reqItem);
      await setAppSettingRaw('reg_requests_v1', JSON.stringify(list.slice(0, 300)));
    },

    async updateRegistrationRequest(id, patch) {
      const list = await this.getRegistrationRequests();
      const idx = list.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const updated: RegistrationRequestRecord = { ...list[idx], ...patch };
      list[idx] = updated;
      await setAppSettingRaw('reg_requests_v1', JSON.stringify(list));
      return updated;
    },

    async getPriceOverrides() {
      const raw = await getAppSettingRaw('price_overrides_v1');
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, PriceOverrideRecord>;
        }
        return {};
      } catch {
        return {};
      }
    },

    async setPriceOverride(itemKey, record) {
      const map = await this.getPriceOverrides();
      map[itemKey] = record;
      await setAppSettingRaw('price_overrides_v1', JSON.stringify(map));
      return map;
    },

    async getOtpDailyQuota(now = Date.now()) {
      const todayKey = getBakuDateKey(now);
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_daily_quota_v1')
        .maybeSingle();
      assertOk({ data, error });
      let count = 0;
      if (data?.value) {
        try {
          const parsed = JSON.parse(String(data.value)) as Partial<OtpDailyQuotaRecord>;
          if (parsed?.dateKey === todayKey) {
            count = Math.max(0, Math.floor(Number(parsed.count || 0)));
          }
        } catch {
          count = 0;
        }
      }
      return {
        dateKey: todayKey,
        count,
        limit: OTP_DAILY_LIMIT,
        remaining: Math.max(0, OTP_DAILY_LIMIT - count),
      };
    },

    async getOtpDeviceCooldown(deviceKeys, now = Date.now()) {
      const cleanKeys = Array.from(new Set(deviceKeys.filter(Boolean)));
      if (cleanKeys.length === 0) {
        return { nextAllowedAt: 0, cooldownRemainingMs: 0 };
      }
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_devices_v1')
        .maybeSingle();
      assertOk({ data, error });
      let map: Record<string, OtpDeviceRecord> = {};
      if (data?.value) {
        try {
          const parsed = JSON.parse(String(data.value));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            map = parsed as Record<string, OtpDeviceRecord>;
          }
        } catch {
          map = {};
        }
      }
      let nextAllowedAt = 0;
      for (const k of cleanKeys) {
        const rec = map[k];
        if (rec && Number(rec.nextAllowedAt || 0) > nextAllowedAt) {
          nextAllowedAt = Number(rec.nextAllowedAt || 0);
        }
      }
      const cooldownRemainingMs = Math.max(0, nextAllowedAt - now);
      return {
        nextAllowedAt: cooldownRemainingMs > 0 ? nextAllowedAt : 0,
        cooldownRemainingMs,
      };
    },

    async reserveOtpSlotForDevice(deviceKeys, now = Date.now()) {
      const todayKey = getBakuDateKey(now);
      const cleanKeys = Array.from(new Set(deviceKeys.filter(Boolean)));
      const [current, devRes] = await Promise.all([
        this.getOtpDailyQuota(now),
        supabase.from('app_settings').select('value').eq('key', 'otp_devices_v1').maybeSingle(),
      ]);
      assertOk(devRes);
      let devMap: Record<string, OtpDeviceRecord> = {};
      if (devRes.data?.value) {
        try {
          const parsed = JSON.parse(String(devRes.data.value));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            devMap = parsed as Record<string, OtpDeviceRecord>;
          }
        } catch {
          devMap = {};
        }
      }

      let maxDeviceCount = 0;
      let maxNextAllowedAt = 0;
      for (const k of cleanKeys) {
        const rec = devMap[k];
        if (rec) {
          if (rec.dateKey === todayKey && Number(rec.count || 0) > maxDeviceCount) {
            maxDeviceCount = Math.floor(Number(rec.count || 0));
          }
          if (Number(rec.nextAllowedAt || 0) > maxNextAllowedAt) {
            maxNextAllowedAt = Number(rec.nextAllowedAt || 0);
          }
        }
      }

      if (maxNextAllowedAt > now) {
        return {
          allowed: false,
          reason: 'device_cooldown' as const,
          dateKey: todayKey,
          count: current.count,
          limit: OTP_DAILY_LIMIT,
          remaining: current.remaining,
          nextAllowedAt: maxNextAllowedAt,
          cooldownRemainingMs: Math.max(0, maxNextAllowedAt - now),
        };
      }

      if (maxDeviceCount >= OTP_DEVICE_MAX_CODES) {
        return {
          allowed: false,
          reason: 'device_limit' as const,
          dateKey: todayKey,
          count: current.count,
          limit: OTP_DAILY_LIMIT,
          remaining: current.remaining,
          nextAllowedAt: 0,
          cooldownRemainingMs: 0,
        };
      }

      if (current.count >= OTP_DAILY_LIMIT) {
        return {
          allowed: false,
          reason: 'daily_limit' as const,
          dateKey: todayKey,
          count: current.count,
          limit: OTP_DAILY_LIMIT,
          remaining: 0,
          nextAllowedAt: 0,
          cooldownRemainingMs: 0,
        };
      }

      const nextCount = current.count + 1;
      const nextRec: OtpDailyQuotaRecord = {
        dateKey: todayKey,
        count: nextCount,
        updatedAt: now,
      };
      const nextDeviceCount = maxDeviceCount + 1;
      const nextAllowedAt = now + OTP_DEVICE_COOLDOWN_MS;
      for (const k of cleanKeys) {
        devMap[k] = {
          dateKey: todayKey,
          count: nextDeviceCount,
          lastSentAt: now,
          nextAllowedAt,
          updatedAt: now,
        };
      }

      await Promise.all([
        setAppSettingRaw('otp_daily_quota_v1', JSON.stringify(nextRec)),
        setAppSettingRaw('otp_devices_v1', JSON.stringify(devMap)),
      ]);

      return {
        allowed: true,
        reason: 'ok' as const,
        dateKey: todayKey,
        count: nextCount,
        limit: OTP_DAILY_LIMIT,
        remaining: Math.max(0, OTP_DAILY_LIMIT - nextCount),
        nextAllowedAt,
        cooldownRemainingMs: OTP_DEVICE_COOLDOWN_MS,
      };
    },

    async isOtpCodeIssued(codeDigest) {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_issued_hashes_v1')
        .maybeSingle();
      assertOk({ data, error });
      if (!data?.value) return false;
      try {
        const arr = JSON.parse(String(data.value));
        return Array.isArray(arr) && arr.includes(codeDigest);
      } catch {
        return false;
      }
    },

    async recordOtpCodeIssued(codeDigest) {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_issued_hashes_v1')
        .maybeSingle();
      assertOk({ data, error });
      let arr: string[] = [];
      if (data?.value) {
        try {
          const parsed = JSON.parse(String(data.value));
          if (Array.isArray(parsed)) {
            arr = parsed.filter((x): x is string => typeof x === 'string');
          }
        } catch {
          arr = [];
        }
      }
      if (!arr.includes(codeDigest)) {
        arr.push(codeDigest);
        if (arr.length > 20000) {
          arr = arr.slice(arr.length - 20000);
        }
        await setAppSettingRaw('otp_issued_hashes_v1', JSON.stringify(arr));
      }
    },

    async getOtpChallenge(id) {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_challenges_v1')
        .maybeSingle();
      assertOk({ data, error });
      if (!data?.value) return null;
      try {
        const map = JSON.parse(String(data.value)) as Record<string, OtpChallengeRecord>;
        return map?.[id] || null;
      } catch {
        return null;
      }
    },

    async saveOtpChallenge(record) {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'otp_challenges_v1')
        .maybeSingle();
      assertOk({ data, error });
      let map: Record<string, OtpChallengeRecord> = {};
      if (data?.value) {
        try {
          const parsed = JSON.parse(String(data.value));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            map = parsed as Record<string, OtpChallengeRecord>;
          }
        } catch {
          map = {};
        }
      }
      const cutoff = Date.now() - 2 * 60 * 60_000;
      for (const [k, v] of Object.entries(map)) {
        if (!v || (v.expiresAt < cutoff && v.createdAt < cutoff)) {
          delete map[k];
        }
      }
      map[record.id] = record;
      await setAppSettingRaw('otp_challenges_v1', JSON.stringify(map));
    },

    async updateOtpChallenge(record) {
      await this.saveOtpChallenge(record);
    },

    async getTasksConfig() {
      const raw = await getAppSettingRaw('tasks_config_v1');
      if (!raw) {
        const seeded = buildDefaultTasksConfig();
        await setAppSettingRaw('tasks_config_v1', JSON.stringify(seeded));
        return seeded;
      }
      try {
        return normalizeTasksConfig(JSON.parse(raw));
      } catch {
        return buildDefaultTasksConfig();
      }
    },

    async saveTasksConfig(config) {
      const normalized = normalizeTasksConfig(config);
      await setAppSettingRaw('tasks_config_v1', JSON.stringify(normalized));
      return normalized;
    },

    async getUserTaskOverview(userId, now = Date.now()) {
      const [config, rawProgress] = await Promise.all([
        this.getTasksConfig(),
        getAppSettingRaw('user_task_progress_v1'),
      ]);
      let progressMap: Record<string, UserTaskProgressRecord> = {};
      if (rawProgress) {
        try {
          const parsed = JSON.parse(rawProgress);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            progressMap = parsed as Record<string, UserTaskProgressRecord>;
          }
        } catch {
          progressMap = {};
        }
      }
      return buildTasksOverviewState(config, progressMap[userId], now);
    },

    async completeUserTask(userId, taskId, now = Date.now()) {
      const config = await this.getTasksConfig();
      const task = config.tasks.find((t) => t.id === taskId);
      if (!task) {
        return { ok: false, reason: 'not_found' as const };
      }
      const todayKey = getBakuDateKey(now);
      const [rawProgress, rawNova] = await Promise.all([
        getAppSettingRaw('user_task_progress_v1'),
        getAppSettingRaw('user_nova_v1'),
      ]);
      let progressMap: Record<string, UserTaskProgressRecord> = {};
      if (rawProgress) {
        try {
          const parsed = JSON.parse(rawProgress);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            progressMap = parsed as Record<string, UserTaskProgressRecord>;
          }
        } catch {
          progressMap = {};
        }
      }
      const prev = progressMap[userId];
      const prevCompletedIds = Array.isArray(prev?.completedTaskIds)
        ? prev.completedTaskIds.filter((x): x is string => typeof x === 'string')
        : [];
      if (prevCompletedIds.includes(taskId)) {
        return {
          ok: false,
          reason: 'already_completed' as const,
          state: buildTasksOverviewState(config, prev, now),
        };
      }
      const completedToday =
        prev && prev.dateKey === todayKey
          ? Math.max(0, Math.floor(Number(prev.completedTodayCount || 0)))
          : 0;
      if (completedToday >= config.dailyLimit) {
        return {
          ok: false,
          reason: 'daily_limit_reached' as const,
          state: buildTasksOverviewState(config, prev, now),
        };
      }

      const nextProgress: UserTaskProgressRecord = {
        dateKey: todayKey,
        completedTodayCount: completedToday + 1,
        completedTaskIds: [...prevCompletedIds, taskId],
        updatedAt: now,
      };
      progressMap[userId] = nextProgress;

      let novaMap: Record<string, UserNovaRecord> = {};
      if (rawNova) {
        try {
          const parsed = JSON.parse(rawNova);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            novaMap = parsed as Record<string, UserNovaRecord>;
          }
        } catch {
          novaMap = {};
        }
      }
      const curNova = novaMap[userId] || createEmptyNovaRecord(now);
      const rewardNova = Math.max(1, Math.floor(Number(task.rewardNova || 1)));
      novaMap[userId] = {
        ...curNova,
        balance: Math.max(0, Math.floor(Number(curNova.balance || 0))) + rewardNova,
        updatedAt: now,
      };

      await Promise.all([
        setAppSettingRaw('user_task_progress_v1', JSON.stringify(progressMap)),
        setAppSettingRaw('user_nova_v1', JSON.stringify(novaMap)),
      ]);

      return {
        ok: true,
        rewardNova,
        state: buildTasksOverviewState(config, nextProgress, now),
      };
    },
  };
}


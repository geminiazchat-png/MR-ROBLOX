import { createClient, SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { encryptVaultPassword, hashPassword } from './crypto.ts';
import {
  ALL_MSG_THEME_IDS,
  AllowedMsgTheme,
  ChatStore,
  DbUser,
  GroupRecord,
  MessageRow,
  NotificationRow,
  PhoneRequestJoined,
  RealtimeEmitter,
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

export function createSupabaseStore(supabase: SupabaseClient): ChatStore {
  let seededDone = false;
  let cachedVaultKey: Buffer | null = null;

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
    seededDone = true;
  }

  return {
    mode: 'supabase',
    ensureSeeded,
    getVaultKey,

    async getSessionByToken(token) {
      if (!token) return null;
      const { data: sess, error } = await supabase
        .from('sessions')
        .select('user_id, expires_at, is_persistent')
        .eq('token', token)
        .gt('expires_at', Date.now())
        .maybeSingle();
      assertOk({ data: sess, error });
      if (!sess) return null;

      const { data: userRow, error: uErr } = await supabase
        .from('users')
        .select('*')
        .eq('id', sess.user_id)
        .maybeSingle();
      assertOk({ data: userRow, error: uErr });
      if (!userRow) return null;

      return {
        user: normalizeUserRow(userRow),
        isPersistent: sess.is_persistent !== 0,
      };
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
      const { data, error } = await supabase.from('users').select('*').eq('phone', phone);
      const rows = assertOk({ data, error }) || [];
      return rows.map(normalizeUserRow);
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
      return normalizeUserRow(assertOk({ data, error }));
    },

    async deleteUser(id) {
      const { error } = await supabase.from('users').delete().eq('id', id);
      assertOk({ data: null, error });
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
  };
}

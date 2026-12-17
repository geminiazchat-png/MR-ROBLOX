import fs from 'fs';
import path from 'path';
import * as webpushNs from 'web-push';
import { db, uploadsDir, vaultKey } from './db.ts';

const webpush = (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;
import {
  ALL_BORDER_IDS,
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

export function createSqliteStore(): ChatStore {
  return {
    mode: 'sqlite',
    async ensureSeeded() {
      const epochRow = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('onboarding_epoch_v3_done') as { value: string } | undefined;
      if (epochRow?.value !== '1') {
        db.prepare('UPDATE users SET first_login_completed = 0').run();
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'onboarding_epoch_v3_done',
          '1',
        );
      }
    },
    async getVaultKey() {
      return vaultKey;
    },

    async getSessionByToken(token) {
      if (!token) return null;
      const row = db
        .prepare(
          `SELECT u.*, s.is_persistent as session_is_persistent FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token = ? AND s.expires_at > ?`,
        )
        .get(token, Date.now()) as (DbUser & { session_is_persistent?: number }) | undefined;
      if (!row) return null;
      return { user: row, isPersistent: row.session_is_persistent !== 0 };
    },

    async createSession(token, userId, expiresAt, isPersistent) {
      db.prepare(
        'INSERT INTO sessions (token, user_id, expires_at, is_persistent) VALUES (?, ?, ?, ?)',
      ).run(token, userId, expiresAt, isPersistent ? 1 : 0);
    },

    async deleteSession(token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    },

    async getAllUsers() {
      return db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as DbUser[];
    },

    async getUserById(id) {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as DbUser | undefined;
      return row ?? null;
    },

    async getUsersByPhone(phone) {
      const clean = phone.trim();
      if (!clean) return [];
      const exact = db.prepare('SELECT * FROM users WHERE phone = ?').all(clean) as DbUser[];
      if (exact.length > 0) return exact;
      const digitsOnly = clean.replace(/\D/g, '');
      if (!digitsOnly) return [];
      const all = db.prepare('SELECT * FROM users').all() as DbUser[];
      return all.filter((u) => {
        if (!u.phone) return false;
        const uDigits = u.phone.replace(/\D/g, '');
        if (!uDigits) return false;
        return uDigits === digitsOnly || (digitsOnly.length >= 9 && uDigits.endsWith(digitsOnly.slice(-9)) && clean.replace(/^\+/, '') === uDigits);
      });
    },

    async isUsernameTaken(username, excludeUserId) {
      const row = excludeUserId
        ? db
            .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
            .get(username, excludeUserId)
        : db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      return Boolean(row);
    },

    async createUser(u) {
      db.prepare(
        `INSERT INTO users (
          id, username, password_hash, password_enc, phone, role, avatar_url,
          theme_mode, unlocked_themes, active_msg_theme, first_login_completed, can_change_phone, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        u.id,
        u.username,
        u.password_hash,
        u.password_enc,
        u.phone,
        u.role,
        u.avatar_url,
        u.theme_mode,
        u.unlocked_themes,
        u.active_msg_theme,
        u.first_login_completed,
        u.can_change_phone,
        u.created_at,
      );
      return (await this.getUserById(u.id))!;
    },

    async updateUser(id, patch) {
      const current = await this.getUserById(id);
      if (!current) throw new Error('İstifadəçi tapılmadı');
      const next = { ...current, ...patch };
      db.prepare(
        `UPDATE users SET
          username = ?, password_hash = ?, password_enc = ?, phone = ?, can_change_phone = ?,
          avatar_url = ?, theme_mode = ?, unlocked_themes = ?, active_msg_theme = ?, first_login_completed = ?
         WHERE id = ?`,
      ).run(
        next.username,
        next.password_hash,
        next.password_enc,
        next.phone,
        next.can_change_phone,
        next.avatar_url,
        next.theme_mode,
        next.unlocked_themes,
        next.active_msg_theme,
        next.first_login_completed,
        id,
      );
      return (await this.getUserById(id))!;
    },

    async deleteUser(id) {
      const mediaUrls = new Set<string>();
      const userRow = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(id) as
        | { avatar_url: string | null }
        | undefined;
      if (userRow?.avatar_url) mediaUrls.add(userRow.avatar_url);

      const dmLeftPattern = `dm:${id}:%`;
      const dmRightPattern = `dm:%:${id}`;

      const ownedGroups = db
        .prepare('SELECT id, avatar_url FROM groups WHERE created_by = ?')
        .all(id) as { id: string; avatar_url: string | null }[];
      const ownedGroupIds = ownedGroups.map((g) => g.id);
      for (const g of ownedGroups) {
        if (g.avatar_url) mediaUrls.add(g.avatar_url);
      }

      const roAcc = db
        .prepare('SELECT id, avatar_url FROM roscroll_accounts WHERE chat_user_id = ?')
        .get(id) as { id: string; avatar_url: string | null } | undefined;
      if (roAcc) {
        if (roAcc.avatar_url) mediaUrls.add(roAcc.avatar_url);
        const roPosts = db
          .prepare('SELECT media_url, music_url FROM roscroll_posts WHERE author_id = ?')
          .all(roAcc.id) as { media_url: string | null; music_url: string | null }[];
        for (const p of roPosts) {
          if (p.media_url) mediaUrls.add(p.media_url);
          if (p.music_url) mediaUrls.add(p.music_url);
        }
      }

      const deletedMsgRows = db
        .prepare(
          'SELECT id, media_url FROM messages WHERE sender_id = ? OR room_key LIKE ? OR room_key LIKE ?',
        )
        .all(id, dmLeftPattern, dmRightPattern) as { id: string; media_url: string | null }[];
      const deletedMsgIds = new Set<string>(deletedMsgRows.map((m) => m.id));
      for (const m of deletedMsgRows) {
        if (m.media_url) mediaUrls.add(m.media_url);
      }

      for (const gid of ownedGroupIds) {
        const gMsgs = db
          .prepare('SELECT id, media_url FROM messages WHERE room_key = ?')
          .all(`group:${gid}`) as { id: string; media_url: string | null }[];
        for (const m of gMsgs) {
          deletedMsgIds.add(m.id);
          if (m.media_url) mediaUrls.add(m.media_url);
        }
      }

      const tx = db.transaction(() => {
        if (roAcc) {
          db.prepare('DELETE FROM roscroll_accounts WHERE id = ?').run(roAcc.id);
        }
        db.prepare(
          'DELETE FROM messages WHERE sender_id = ? OR room_key LIKE ? OR room_key LIKE ?',
        ).run(id, dmLeftPattern, dmRightPattern);
        for (const gid of ownedGroupIds) {
          db.prepare('DELETE FROM messages WHERE room_key = ?').run(`group:${gid}`);
          db.prepare('DELETE FROM groups WHERE id = ?').run(gid);
        }
        db.prepare('DELETE FROM users WHERE id = ?').run(id);

        const removeIdKeyFromMap = (settingKey: string) => {
          const row = db
            .prepare('SELECT value FROM app_settings WHERE key = ?')
            .get(settingKey) as { value: string } | undefined;
          if (!row?.value) return;
          try {
            const parsed = JSON.parse(row.value) as Record<string, unknown>;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && id in parsed) {
              delete parsed[id];
              db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                settingKey,
                JSON.stringify(parsed),
              );
            }
          } catch {
            // Ignore malformed JSON
          }
        };

        for (const k of [
          'user_badges_v1',
          'user_plus_v1',
          'user_last_seen_v1',
          'user_bios_v1',
          'user_emails_v1',
          'user_nova_v1',
          'user_borders_v1',
          'guest_accounts_v1',
          'nova_send_disabled_v1',
        ]) {
          removeIdKeyFromMap(k);
        }

        const friendsRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_friends_v1') as { value: string } | undefined;
        if (friendsRow?.value) {
          try {
            const fmap = JSON.parse(friendsRow.value) as Record<string, unknown>;
            if (fmap && typeof fmap === 'object' && !Array.isArray(fmap)) {
              delete fmap[id];
              for (const [uid, arr] of Object.entries(fmap)) {
                if (Array.isArray(arr)) {
                  fmap[uid] = arr.filter((fid) => fid !== id);
                }
              }
              db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                'user_friends_v1',
                JSON.stringify(fmap),
              );
            }
          } catch {
            // Ignore
          }
        }

        const isUserRoom = (rk: string) =>
          (rk.startsWith('dm:') && (rk.startsWith(`dm:${id}:`) || rk.endsWith(`:${id}`))) ||
          ownedGroupIds.some((gid) => rk === `group:${gid}`);

        const readsRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_room_reads_v1') as { value: string } | undefined;
        if (readsRow?.value) {
          try {
            const rmap = JSON.parse(readsRow.value) as Record<string, Record<string, unknown>>;
            if (rmap && typeof rmap === 'object' && !Array.isArray(rmap)) {
              delete rmap[id];
              for (const roomObj of Object.values(rmap)) {
                if (roomObj && typeof roomObj === 'object') {
                  for (const rk of Object.keys(roomObj)) {
                    if (isUserRoom(rk)) delete roomObj[rk];
                  }
                }
              }
              db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                'user_room_reads_v1',
                JSON.stringify(rmap),
              );
            }
          } catch {
            // Ignore
          }
        }

        const delivRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('room_delivered_v1') as { value: string } | undefined;
        if (delivRow?.value) {
          try {
            const dmap = JSON.parse(delivRow.value) as Record<string, Record<string, unknown>>;
            if (dmap && typeof dmap === 'object' && !Array.isArray(dmap)) {
              for (const rk of Object.keys(dmap)) {
                if (isUserRoom(rk)) {
                  delete dmap[rk];
                } else if (dmap[rk] && typeof dmap[rk] === 'object') {
                  delete dmap[rk][id];
                }
              }
              db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                'room_delivered_v1',
                JSON.stringify(dmap),
              );
            }
          } catch {
            // Ignore
          }
        }

        if (deletedMsgIds.size > 0) {
          const repliesRow = db
            .prepare('SELECT value FROM app_settings WHERE key = ?')
            .get('msg_replies_v1') as { value: string } | undefined;
          if (repliesRow?.value) {
            try {
              const repMap = JSON.parse(repliesRow.value) as Record<string, unknown>;
              if (repMap && typeof repMap === 'object' && !Array.isArray(repMap)) {
                let changed = false;
                for (const mid of deletedMsgIds) {
                  if (mid in repMap) {
                    delete repMap[mid];
                    changed = true;
                  }
                }
                if (changed) {
                  db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                    'msg_replies_v1',
                    JSON.stringify(repMap),
                  );
                }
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
          const reqRow = db
            .prepare('SELECT value FROM app_settings WHERE key = ?')
            .get(reqKey) as { value: string } | undefined;
          if (reqRow?.value) {
            try {
              const arr = JSON.parse(reqRow.value);
              if (Array.isArray(arr)) {
                const filtered = arr.filter(
                  (item) => !item || typeof item !== 'object' || item.userId !== id,
                );
                if (filtered.length !== arr.length) {
                  db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
                    reqKey,
                    JSON.stringify(filtered),
                  );
                }
              }
            } catch {
              // Ignore
            }
          }
        }
      });
      tx();

      for (const url of mediaUrls) {
        if (url && url.startsWith('/uploads/')) {
          await this.deleteStoredMedia(url);
        }
      }
    },

    async getAdmins() {
      return db.prepare("SELECT id FROM users WHERE role = 'admin'").all() as { id: string }[];
    },

    async canAccessRoom(userId, roomKey) {
      if (roomKey.startsWith('dm:')) {
        const parts = roomKey.split(':');
        if (parts.length !== 3) return false;
        return parts[1] === userId || parts[2] === userId;
      }
      if (roomKey.startsWith('group:')) {
        const groupId = roomKey.slice('group:'.length);
        const row = db
          .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
          .get(groupId, userId);
        return Boolean(row);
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
        const rows = db
          .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
          .all(groupId) as { user_id: string }[];
        return rows.map((r) => r.user_id);
      }
      return [];
    },

    async getGroupsForUser(userId) {
      const groupsRaw = db
        .prepare(
          `SELECT g.* FROM groups g
           JOIN group_members gm ON gm.group_id = g.id
           WHERE gm.user_id = ?
           ORDER BY g.created_at DESC`,
        )
        .all(userId) as {
        id: string;
        name: string;
        avatar_url: string | null;
        created_by: string;
        created_at: number;
      }[];

      return groupsRaw.map((g) => {
        const members = db
          .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
          .all(g.id) as { user_id: string }[];
        return {
          id: g.id,
          name: g.name,
          avatarUrl: g.avatar_url,
          createdBy: g.created_by,
          createdAt: g.created_at,
          memberIds: members.map((m) => m.user_id),
        };
      });
    },

    async getAllGroups() {
      const groupsRaw = db.prepare('SELECT * FROM groups ORDER BY created_at DESC').all() as {
        id: string;
        name: string;
        avatar_url: string | null;
        created_by: string;
        created_at: number;
      }[];
      return groupsRaw.map((g) => {
        const members = db
          .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
          .all(g.id) as { user_id: string }[];
        return {
          id: g.id,
          name: g.name,
          avatarUrl: g.avatar_url,
          createdBy: g.created_by,
          createdAt: g.created_at,
          memberIds: members.map((m) => m.user_id),
        };
      });
    },

    async getGroupById(groupId) {
      const g = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId) as
        | { id: string; name: string; avatar_url: string | null; created_by: string; created_at: number }
        | undefined;
      if (!g) return null;
      const members = db
        .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
        .all(groupId) as { user_id: string }[];
      return {
        id: g.id,
        name: g.name,
        avatarUrl: g.avatar_url,
        createdBy: g.created_by,
        createdAt: g.created_at,
        memberIds: members.map((m) => m.user_id),
      };
    },

    async createGroup(group) {
      const tx = db.transaction(() => {
        db.prepare(
          'INSERT INTO groups (id, name, avatar_url, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
        ).run(group.id, group.name, group.avatarUrl, group.createdBy, group.createdAt);
        const ins = db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)');
        for (const uid of group.memberIds) ins.run(group.id, uid);
      });
      tx();
      return group;
    },

    async updateGroup(groupId, patch) {
      const tx = db.transaction(() => {
        db.prepare('UPDATE groups SET name = ?, avatar_url = ? WHERE id = ?').run(
          patch.name,
          patch.avatarUrl,
          groupId,
        );
        if (patch.memberIds) {
          db.prepare('DELETE FROM group_members WHERE group_id = ?').run(groupId);
          const ins = db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)');
          for (const uid of patch.memberIds) ins.run(groupId, uid);
        }
      });
      tx();
      return (await this.getGroupById(groupId)) as GroupRecord;
    },

    async deleteGroup(groupId) {
      db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
      db.prepare('DELETE FROM messages WHERE room_key = ?').run(`group:${groupId}`);
    },

    async getLastMessagesForRooms(roomKeys) {
      const out: Record<string, MessageRow> = {};
      const stmt = db.prepare('SELECT * FROM messages WHERE room_key = ? ORDER BY created_at DESC LIMIT 1');
      for (const rk of roomKeys) {
        const last = stmt.get(rk) as MessageRow | undefined;
        if (last) out[rk] = last;
      }
      return out;
    },

    async getLastMessageForRoom(roomKey) {
      const last = db
        .prepare('SELECT * FROM messages WHERE room_key = ? ORDER BY created_at DESC LIMIT 1')
        .get(roomKey) as MessageRow | undefined;
      return last ?? null;
    },

    async getMessages(roomKey, limit = 500) {
      return db
        .prepare('SELECT * FROM messages WHERE room_key = ? ORDER BY created_at ASC LIMIT ?')
        .all(roomKey, limit) as MessageRow[];
    },

    async getMessageById(id) {
      const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as MessageRow | undefined;
      return row ?? null;
    },

    async insertMessage(msg) {
      db.prepare(
        `INSERT INTO messages (id, room_key, sender_id, type, content, media_url, msg_theme, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        msg.id,
        msg.room_key,
        msg.sender_id,
        msg.type,
        msg.content,
        msg.media_url,
        msg.msg_theme,
        msg.created_at,
      );
    },

    async deleteMessage(id) {
      db.prepare('DELETE FROM messages WHERE id = ?').run(id);
    },

    async hasPendingPhoneRequest(userId) {
      const row = db
        .prepare("SELECT id FROM phone_requests WHERE user_id = ? AND status = 'pending'")
        .get(userId);
      return Boolean(row);
    },

    async countPendingPhoneRequests() {
      const cnt = db
        .prepare("SELECT COUNT(*) as cnt FROM phone_requests WHERE status = 'pending'")
        .get() as { cnt: number };
      return cnt.cnt;
    },

    async createPhoneRequest(id, userId, createdAt) {
      db.prepare('INSERT INTO phone_requests (id, user_id, status, created_at) VALUES (?, ?, ?, ?)').run(
        id,
        userId,
        'pending',
        createdAt,
      );
    },

    async getAllPhoneRequestsWithUsers() {
      const rows = db
        .prepare(
          `SELECT pr.*, u.username, u.phone
           FROM phone_requests pr
           JOIN users u ON u.id = pr.user_id
           ORDER BY pr.created_at DESC`,
        )
        .all() as {
        id: string;
        user_id: string;
        username: string;
        phone: string;
        status: 'pending' | 'approved' | 'rejected';
        created_at: number;
        resolved_at: number | null;
      }[];
      return rows.map((r): PhoneRequestJoined => ({
        id: r.id,
        userId: r.user_id,
        username: r.username,
        phone: r.phone,
        status: r.status,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      }));
    },

    async getPhoneRequestById(id) {
      const row = db
        .prepare('SELECT id, user_id, status FROM phone_requests WHERE id = ?')
        .get(id) as { id: string; user_id: string; status: string } | undefined;
      return row ?? null;
    },

    async resolvePhoneRequest(id, decision, resolvedAt) {
      db.prepare('UPDATE phone_requests SET status = ?, resolved_at = ? WHERE id = ?').run(
        decision,
        resolvedAt,
        id,
      );
    },

    async getNotifications(userId, limit = 40) {
      return db
        .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(userId, limit) as {
        id: string;
        user_id: string;
        title: string;
        body: string;
        type: string;
        is_read: number;
        created_at: number;
      }[];
    },

    async createNotification(n) {
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(n.id, n.user_id, n.title, n.body, n.type, n.is_read, n.created_at);
    },

    async markNotificationsRead(userId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
    },

    async saveUploadedBuffer(filename, buffer) {
      const target = path.resolve(uploadsDir, path.basename(filename));
      fs.writeFileSync(target, buffer);
      return `/uploads/${path.basename(filename)}`;
    },

    async deleteStoredMedia(mediaUrl) {
      if (!mediaUrl.startsWith('/uploads/')) return;
      const filename = path.basename(mediaUrl);
      const resolved = path.resolve(uploadsDir, filename);
      if (resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch {
          // Ignore
        }
      }
    },

    // --- ROSCROLL METHODS ---
    async getRoScrollAccountById(id) {
      const row = db
        .prepare('SELECT * FROM roscroll_accounts WHERE id = ?')
        .get(id) as RoScrollAccountRow | undefined;
      return row ?? null;
    },

    async getRoScrollAccountByChatUserId(chatUserId) {
      const row = db
        .prepare('SELECT * FROM roscroll_accounts WHERE chat_user_id = ?')
        .get(chatUserId) as RoScrollAccountRow | undefined;
      return row ?? null;
    },

    async getRoScrollAccountByHandle(handle) {
      const row = db
        .prepare('SELECT * FROM roscroll_accounts WHERE LOWER(handle) = LOWER(?)')
        .get(handle) as RoScrollAccountRow | undefined;
      return row ?? null;
    },

    async isRoScrollHandleTaken(handle, excludeAccountId) {
      const row = excludeAccountId
        ? db
            .prepare('SELECT id FROM roscroll_accounts WHERE LOWER(handle) = LOWER(?) AND id != ?')
            .get(handle, excludeAccountId)
        : db.prepare('SELECT id FROM roscroll_accounts WHERE LOWER(handle) = LOWER(?)').get(handle);
      return Boolean(row);
    },

    async getAllRoScrollAccounts() {
      return db
        .prepare('SELECT * FROM roscroll_accounts ORDER BY created_at DESC')
        .all() as RoScrollAccountRow[];
    },

    async createRoScrollAccount(acc) {
      if (acc.chat_user_id) {
        db.prepare('UPDATE roscroll_accounts SET chat_user_id = NULL WHERE chat_user_id = ?').run(
          acc.chat_user_id,
        );
      }
      db.prepare(
        `INSERT INTO roscroll_accounts (
          id, chat_user_id, handle, display_name, password_hash, password_enc,
          avatar_url, bio, follower_boost, tutorial_completed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        acc.id,
        acc.chat_user_id,
        acc.handle,
        acc.display_name,
        acc.password_hash,
        acc.password_enc,
        acc.avatar_url,
        acc.bio,
        acc.follower_boost,
        acc.tutorial_completed,
        acc.created_at,
      );
      return (await this.getRoScrollAccountById(acc.id))!;
    },

    async updateRoScrollAccount(id, patch) {
      const current = await this.getRoScrollAccountById(id);
      if (!current) throw new Error('RoScroll hesabı tapılmadı');
      if (patch.chat_user_id) {
        db.prepare(
          'UPDATE roscroll_accounts SET chat_user_id = NULL WHERE chat_user_id = ? AND id != ?',
        ).run(patch.chat_user_id, id);
      }
      const next = { ...current, ...patch };
      db.prepare(
        `UPDATE roscroll_accounts SET
          chat_user_id = ?, handle = ?, display_name = ?, password_hash = ?, password_enc = ?,
          avatar_url = ?, bio = ?, follower_boost = ?, tutorial_completed = ?
         WHERE id = ?`,
      ).run(
        next.chat_user_id,
        next.handle,
        next.display_name,
        next.password_hash,
        next.password_enc,
        next.avatar_url,
        next.bio,
        next.follower_boost,
        next.tutorial_completed,
        id,
      );
      return (await this.getRoScrollAccountById(id))!;
    },

    async unlinkRoScrollChatUser(chatUserId) {
      db.prepare('UPDATE roscroll_accounts SET chat_user_id = NULL WHERE chat_user_id = ?').run(
        chatUserId,
      );
    },

    async getAllRoScrollPosts() {
      return db
        .prepare('SELECT * FROM roscroll_posts ORDER BY created_at DESC')
        .all() as RoScrollPostRow[];
    },

    async getRoScrollPostById(id) {
      const row = db
        .prepare('SELECT * FROM roscroll_posts WHERE id = ?')
        .get(id) as RoScrollPostRow | undefined;
      return row ?? null;
    },

    async createRoScrollPost(post) {
      db.prepare(
        `INSERT INTO roscroll_posts (
          id, author_id, media_type, media_url, caption, music_id, music_title,
          music_url, mute_original_audio, real_views_count, views_boost, likes_boost, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        post.id,
        post.author_id,
        post.media_type,
        post.media_url,
        post.caption,
        post.music_id,
        post.music_title,
        post.music_url,
        post.mute_original_audio,
        post.real_views_count,
        post.views_boost,
        post.likes_boost,
        post.created_at,
      );
      return (await this.getRoScrollPostById(post.id))!;
    },

    async deleteRoScrollPost(id) {
      db.prepare('DELETE FROM roscroll_posts WHERE id = ?').run(id);
    },

    async updateRoScrollPost(id, patch) {
      const current = await this.getRoScrollPostById(id);
      if (!current) throw new Error('Video və ya şəkil tapılmadı');
      const next = { ...current, ...patch };
      db.prepare(
        `UPDATE roscroll_posts SET
          caption = ?, real_views_count = ?, views_boost = ?, likes_boost = ?
         WHERE id = ?`,
      ).run(next.caption, next.real_views_count, next.views_boost, next.likes_boost, id);
      return (await this.getRoScrollPostById(id))!;
    },

    async getAllRoScrollFollows() {
      return db
        .prepare('SELECT follower_id, following_id FROM roscroll_follows')
        .all() as { follower_id: string; following_id: string }[];
    },

    async toggleRoScrollFollow(followerId, followingId) {
      if (followerId === followingId) throw new Error('Özünüzü izləyə bilməzsiniz');
      const existing = db
        .prepare('SELECT 1 FROM roscroll_follows WHERE follower_id = ? AND following_id = ?')
        .get(followerId, followingId);
      if (existing) {
        db.prepare('DELETE FROM roscroll_follows WHERE follower_id = ? AND following_id = ?').run(
          followerId,
          followingId,
        );
        return false;
      }
      db.prepare('INSERT INTO roscroll_follows (follower_id, following_id) VALUES (?, ?)').run(
        followerId,
        followingId,
      );
      return true;
    },

    async getAllRoScrollLikes() {
      return db
        .prepare('SELECT post_id, account_id FROM roscroll_likes')
        .all() as { post_id: string; account_id: string }[];
    },

    async toggleRoScrollLike(postId, accountId) {
      const existing = db
        .prepare('SELECT 1 FROM roscroll_likes WHERE post_id = ? AND account_id = ?')
        .get(postId, accountId);
      if (existing) {
        db.prepare('DELETE FROM roscroll_likes WHERE post_id = ? AND account_id = ?').run(
          postId,
          accountId,
        );
        return false;
      }
      db.prepare('INSERT INTO roscroll_likes (post_id, account_id) VALUES (?, ?)').run(
        postId,
        accountId,
      );
      return true;
    },

    async recordRoScrollView(postId, viewerAccountId) {
      const post = await this.getRoScrollPostById(postId);
      if (!post) return { counted: false, realViewsCount: 0 };
      if (post.author_id === viewerAccountId) {
        return { counted: false, realViewsCount: post.real_views_count };
      }
      const existing = db
        .prepare('SELECT 1 FROM roscroll_views WHERE post_id = ? AND viewer_account_id = ?')
        .get(postId, viewerAccountId);
      if (existing) {
        return { counted: false, realViewsCount: post.real_views_count };
      }
      const tx = db.transaction(() => {
        db.prepare(
          'INSERT OR IGNORE INTO roscroll_views (post_id, viewer_account_id) VALUES (?, ?)',
        ).run(postId, viewerAccountId);
        db.prepare(
          'UPDATE roscroll_posts SET real_views_count = real_views_count + 1 WHERE id = ?',
        ).run(postId);
      });
      tx();
      const updated = await this.getRoScrollPostById(postId);
      return { counted: true, realViewsCount: updated?.real_views_count ?? post.real_views_count + 1 };
    },

    async getRoScrollComments(postId) {
      return db
        .prepare('SELECT * FROM roscroll_comments WHERE post_id = ? ORDER BY created_at ASC')
        .all(postId) as RoScrollCommentRow[];
    },

    async getAllRoScrollCommentCounts() {
      const rows = db
        .prepare('SELECT post_id, COUNT(*) as cnt FROM roscroll_comments GROUP BY post_id')
        .all() as { post_id: string; cnt: number }[];
      const map: Record<string, number> = {};
      for (const r of rows) map[r.post_id] = r.cnt;
      return map;
    },

    async getRoScrollCommentById(id) {
      const row = db
        .prepare('SELECT * FROM roscroll_comments WHERE id = ?')
        .get(id) as RoScrollCommentRow | undefined;
      return row ?? null;
    },

    async createRoScrollComment(c) {
      db.prepare(
        'INSERT INTO roscroll_comments (id, post_id, author_id, content, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(c.id, c.post_id, c.author_id, c.content, c.created_at);
      return c;
    },

    async deleteRoScrollComment(id) {
      db.prepare('DELETE FROM roscroll_comments WHERE id = ?').run(id);
    },

    // --- WEB PUSH NOTIFICATIONS ---
    async getOrCreateVapidKeys() {
      const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
      const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
      if (envPub && envPriv) {
        return { publicKey: envPub, privateKey: envPriv };
      }
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('vapid_keys_v1') as { value: string } | undefined;
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value) as { publicKey?: string; privateKey?: string };
          if (parsed.publicKey && parsed.privateKey) {
            return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
          }
        } catch {
          // Regenerate if malformed
        }
      }
      const keys = webpush.generateVAPIDKeys();
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'vapid_keys_v1',
        JSON.stringify(keys),
      );
      return keys;
    },

    async savePushSubscription(sub) {
      db.prepare(
        `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           user_agent = excluded.user_agent,
           created_at = excluded.created_at`,
      ).run(
        sub.id,
        sub.user_id,
        sub.endpoint,
        sub.p256dh,
        sub.auth,
        sub.user_agent,
        sub.created_at,
      );
    },

    async deletePushSubscriptionByEndpoint(endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
    },

    async getPushSubscriptionsForUsers(userIds) {
      const unique = Array.from(new Set(userIds.filter(Boolean)));
      if (unique.length === 0) return [];
      const placeholders = unique.map(() => '?').join(',');
      return db
        .prepare(`SELECT * FROM push_subscriptions WHERE user_id IN (${placeholders})`)
        .all(...unique) as PushSubscriptionRow[];
    },

    // --- PENDING RINGING CALL INVITES ---
    async savePendingCall(call) {
      const now = Date.now();
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('pending_calls_v1') as { value: string } | undefined;
      let list: PendingCallRecord[] = [];
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'pending_calls_v1',
        JSON.stringify(list.slice(0, 100)),
      );
    },

    async getPendingCallsForUser(userId, groupIds) {
      const now = Date.now();
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('pending_calls_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const list = JSON.parse(row.value) as PendingCallRecord[];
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
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('pending_calls_v1') as { value: string } | undefined;
      if (!row?.value) return;
      try {
        const list = JSON.parse(row.value) as PendingCallRecord[];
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'pending_calls_v1',
          JSON.stringify(next),
        );
      } catch {
        // Ignore
      }
    },
    // --- BADGES & MESSAGE REPLIES ---
    async getUserBadgesMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_badges_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
        const out: Record<string, ('blue' | 'yellow' | 'green')[]> = {};
        for (const [k, v] of Object.entries(parsed || {})) {
          if (Array.isArray(v)) {
            out[k] = v.filter(
              (b): b is 'blue' | 'yellow' | 'green' =>
                b === 'blue' || b === 'yellow' || b === 'green',
            ).slice(0, 3);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_badges_v1',
        JSON.stringify(map),
      );
    },

    async getMessageRepliesMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('msg_replies_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'msg_replies_v1',
        JSON.stringify(trimmed),
      );
    },

    async deleteMessageReply(messageId) {
      const map = await this.getMessageRepliesMap();
      if (!(messageId in map)) return;
      delete map[messageId];
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'msg_replies_v1',
        JSON.stringify(map),
      );
    },

    // --- HICHAT PLUS MEMBERSHIP & REQUESTS ---
    async getUserPlusMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_plus_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_plus_v1',
        JSON.stringify(map),
      );
    },

    async getPlusRequests() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('plus_requests_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed) ? (parsed as PlusRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createPlusRequest(reqItem) {
      const list = await this.getPlusRequests();
      list.unshift(reqItem);
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'plus_requests_v1',
        JSON.stringify(list.slice(0, 300)),
      );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'plus_requests_v1',
        JSON.stringify(list),
      );
      return updated;
    },

    async isStripeSessionUsed(sessionId) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('plus_stripe_sessions_v1') as { value: string } | undefined;
      if (!row?.value) return false;
      try {
        const list = JSON.parse(row.value) as string[];
        return Array.isArray(list) && list.includes(sessionId);
      } catch {
        return false;
      }
    },

    async markStripeSessionUsed(sessionId) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('plus_stripe_sessions_v1') as { value: string } | undefined;
      let list: string[] = [];
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
          if (Array.isArray(parsed)) list = parsed;
        } catch {
          list = [];
        }
      }
      if (!list.includes(sessionId)) {
        list.push(sessionId);
      }
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'plus_stripe_sessions_v1',
        JSON.stringify(list.slice(-500)),
      );
    },

    // --- USER LAST SEEN & GAMING MESSAGE THEMES ---
    async getUserLastSeenMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_last_seen_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_last_seen_v1',
        JSON.stringify(map),
      );
      return map;
    },

    async getThemeRequests() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('theme_requests_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed) ? (parsed as ThemeRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createThemeRequest(reqItem) {
      const list = await this.getThemeRequests();
      list.unshift(reqItem);
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'theme_requests_v1',
        JSON.stringify(list.slice(0, 300)),
      );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'theme_requests_v1',
        JSON.stringify(list),
      );
      return updated;
    },

    async getAllRoomReadsMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_room_reads_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const all = JSON.parse(row.value) as Record<string, Record<string, unknown>>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_room_reads_v1',
        JSON.stringify(all),
      );
      return mine;
    },

    async getRoomDeliveredMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('room_delivered_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const all = JSON.parse(row.value) as Record<string, Record<string, unknown>>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'room_delivered_v1',
        JSON.stringify(all),
      );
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'room_delivered_v1',
          JSON.stringify(all),
        );
      }
      return all;
    },

    async countUnreadForRooms(userId, roomKeys, readMap, fallbackTs) {
      const out: Record<string, number> = {};
      if (roomKeys.length === 0) return out;
      const stmt = db.prepare(
        'SELECT COUNT(*) as cnt FROM messages WHERE room_key = ? AND sender_id != ? AND created_at > ?',
      );
      for (const rk of roomKeys) {
        const cutoff = readMap[rk] !== undefined ? readMap[rk] : fallbackTs;
        const row = stmt.get(rk, userId, cutoff) as { cnt: number } | undefined;
        const cnt = Number(row?.cnt || 0);
        if (cnt > 0) out[rk] = cnt;
      }
      return out;
    },

    // --- FRIENDS, BIOS, BORDERS, REGISTRATION REQUESTS & PRICING ---
    async getUserFriendsMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_friends_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_friends_v1',
        JSON.stringify(map),
      );
      return list;
    },

    async removeFriend(userId, friendId) {
      const map = await this.getUserFriendsMap();
      const list = (map[userId] || []).filter((id) => id !== friendId);
      map[userId] = list;
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_friends_v1',
        JSON.stringify(map),
      );
      return list;
    },

    async getUserBiosMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_bios_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_bios_v1',
        JSON.stringify(map),
      );
      return clean;
    },

    async getUserEmailsMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_emails_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_emails_v1',
        JSON.stringify(map),
      );
      return clean;
    },

    async getGuestAccountsMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('guest_accounts_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, { createdAt?: unknown }>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'guest_accounts_v1',
        JSON.stringify(map),
      );
    },

    async getUserNovaMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_nova_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, Partial<UserNovaRecord>>;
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'user_nova_v1',
          JSON.stringify(map),
        );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_nova_v1',
        JSON.stringify(map),
      );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_nova_v1',
        JSON.stringify(map),
      );
      return { ok: true, record: next };
    },

    async getNovaSendDisabledMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('nova_send_disabled_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'nova_send_disabled_v1',
        JSON.stringify(map),
      );
      return map;
    },

    async transferUserNova(fromUserId, toUserId, amount) {
      const cleanAmount = Math.trunc(Number(amount) || 0);
      if (!fromUserId || !toUserId || fromUserId === toUserId || cleanAmount <= 0) {
        return { ok: false, error: 'Keçərli NOVA miqdarı daxil edin' };
      }
      const runTx = db.transaction(() => {
        const novaRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_nova_v1') as { value: string } | undefined;
        let map: Record<string, UserNovaRecord> = {};
        if (novaRow?.value) {
          try {
            const parsed = JSON.parse(novaRow.value) as Record<string, Partial<UserNovaRecord>>;
            for (const [k, v] of Object.entries(parsed || {})) {
              const base = createEmptyNovaRecord(Number(v?.updatedAt) || Date.now());
              map[k] = {
                ...base,
                balance: Math.max(0, Math.floor(Number(v?.balance) || 0)),
                cycleActiveMs: Math.max(0, Number(v?.cycleActiveMs) || 0),
                claimedTierIndex:
                  typeof v?.claimedTierIndex === 'number' ? v.claimedTierIndex : -1,
                lastTickAt: Number(v?.lastTickAt) || 0,
                totalActiveMs: Math.max(0, Number(v?.totalActiveMs) || 0),
                dailyDateKey: typeof v?.dailyDateKey === 'string' ? v.dailyDateKey : base.dailyDateKey,
                dailyEarnedNova: Math.max(0, Math.floor(Number(v?.dailyEarnedNova) || 0)),
                updatedAt: Number(v?.updatedAt) || Date.now(),
              };
            }
          } catch {
            map = {};
          }
        }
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'user_nova_v1',
          JSON.stringify(map),
        );
        return { ok: true, senderRecord: senderNext, recipientRecord: recipientNext };
      });
      return runTx();
    },

    async redeemNovaPromoCode(userId, promoId, rewardNova, maxUsers) {
      const cleanReward = Math.trunc(Number(rewardNova) || 0);
      if (!userId || !promoId || cleanReward <= 0) {
        return { ok: false, reason: 'invalid' as const };
      }
      const runTx = db.transaction(() => {
        const promoRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('nova_promo_redemptions_v1') as { value: string } | undefined;
        let promoMap: Record<string, { userIds: string[]; updatedAt: number }> = {};
        if (promoRow?.value) {
          try {
            const parsed = JSON.parse(promoRow.value) as Record<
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'nova_promo_redemptions_v1',
          JSON.stringify(promoMap),
        );

        const novaRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_nova_v1') as { value: string } | undefined;
        let novaMap: Record<string, UserNovaRecord> = {};
        if (novaRow?.value) {
          try {
            const parsed = JSON.parse(novaRow.value) as Record<string, Partial<UserNovaRecord>>;
            for (const [k, v] of Object.entries(parsed || {})) {
              const base = createEmptyNovaRecord(Number(v?.updatedAt) || now);
              novaMap[k] = {
                ...base,
                balance: Math.max(0, Math.floor(Number(v?.balance) || 0)),
                cycleActiveMs: Math.max(0, Number(v?.cycleActiveMs) || 0),
                claimedTierIndex:
                  typeof v?.claimedTierIndex === 'number' ? v.claimedTierIndex : -1,
                lastTickAt: Number(v?.lastTickAt) || 0,
                totalActiveMs: Math.max(0, Number(v?.totalActiveMs) || 0),
                dailyDateKey: typeof v?.dailyDateKey === 'string' ? v.dailyDateKey : base.dailyDateKey,
                dailyEarnedNova: Math.max(0, Math.floor(Number(v?.dailyEarnedNova) || 0)),
                updatedAt: Number(v?.updatedAt) || now,
              };
            }
          } catch {
            novaMap = {};
          }
        }
        const prev = novaMap[userId] || createEmptyNovaRecord(now);
        const next: UserNovaRecord = {
          ...prev,
          balance: Math.max(0, Math.floor(prev.balance)) + cleanReward,
          updatedAt: now,
        };
        novaMap[userId] = next;
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'user_nova_v1',
          JSON.stringify(novaMap),
        );
        return { ok: true, record: next };
      });
      return runTx();
    },

    async getUserBordersMap() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_borders_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value) as Record<string, Partial<UserBordersRecord>>;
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'user_borders_v1',
        JSON.stringify(map),
      );
      return clean;
    },

    async getBorderRequests() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('border_requests_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed) ? (parsed as BorderRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createBorderRequest(reqItem) {
      const list = await this.getBorderRequests();
      list.unshift(reqItem);
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'border_requests_v1',
        JSON.stringify(list.slice(0, 300)),
      );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'border_requests_v1',
        JSON.stringify(list),
      );
      return updated;
    },

    async getNovaRequests() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('nova_requests_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const parsed = JSON.parse(row.value);
        return Array.isArray(parsed) ? (parsed as NovaPurchaseRequestRecord[]) : [];
      } catch {
        return [];
      }
    },

    async createNovaRequest(reqItem) {
      const list = await this.getNovaRequests();
      list.unshift(reqItem);
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'nova_requests_v1',
        JSON.stringify(list.slice(0, 300)),
      );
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'nova_requests_v1',
        JSON.stringify(list),
      );
      return updated;
    },

    async getRegistrationRequests() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('reg_requests_v1') as { value: string } | undefined;
      if (!row?.value) return [];
      try {
        const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'reg_requests_v1',
        JSON.stringify(list.slice(0, 300)),
      );
    },

    async updateRegistrationRequest(id, patch) {
      const list = await this.getRegistrationRequests();
      const idx = list.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const updated: RegistrationRequestRecord = { ...list[idx], ...patch };
      list[idx] = updated;
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'reg_requests_v1',
        JSON.stringify(list),
      );
      return updated;
    },

    async getPriceOverrides() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('price_overrides_v1') as { value: string } | undefined;
      if (!row?.value) return {};
      try {
        const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'price_overrides_v1',
        JSON.stringify(map),
      );
      return map;
    },

    async getOtpDailyQuota(now = Date.now()) {
      const todayKey = getBakuDateKey(now);
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_daily_quota_v1') as { value: string } | undefined;
      let count = 0;
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value) as Partial<OtpDailyQuotaRecord>;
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
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_devices_v1') as { value: string } | undefined;
      let map: Record<string, OtpDeviceRecord> = {};
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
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
      const runTx = db.transaction(() => {
        const quotaRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('otp_daily_quota_v1') as { value: string } | undefined;
        let currentDailyCount = 0;
        if (quotaRow?.value) {
          try {
            const parsed = JSON.parse(quotaRow.value) as Partial<OtpDailyQuotaRecord>;
            if (parsed?.dateKey === todayKey) {
              currentDailyCount = Math.max(0, Math.floor(Number(parsed.count || 0)));
            }
          } catch {
            currentDailyCount = 0;
          }
        }

        const devRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('otp_devices_v1') as { value: string } | undefined;
        let devMap: Record<string, OtpDeviceRecord> = {};
        if (devRow?.value) {
          try {
            const parsed = JSON.parse(devRow.value);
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
            count: currentDailyCount,
            limit: OTP_DAILY_LIMIT,
            remaining: Math.max(0, OTP_DAILY_LIMIT - currentDailyCount),
            nextAllowedAt: maxNextAllowedAt,
            cooldownRemainingMs: Math.max(0, maxNextAllowedAt - now),
          };
        }

        if (maxDeviceCount >= OTP_DEVICE_MAX_CODES) {
          return {
            allowed: false,
            reason: 'device_limit' as const,
            dateKey: todayKey,
            count: currentDailyCount,
            limit: OTP_DAILY_LIMIT,
            remaining: Math.max(0, OTP_DAILY_LIMIT - currentDailyCount),
            nextAllowedAt: 0,
            cooldownRemainingMs: 0,
          };
        }

        if (currentDailyCount >= OTP_DAILY_LIMIT) {
          if (!quotaRow?.value) {
            const resetRec: OtpDailyQuotaRecord = {
              dateKey: todayKey,
              count: currentDailyCount,
              updatedAt: now,
            };
            db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
              'otp_daily_quota_v1',
              JSON.stringify(resetRec),
            );
          }
          return {
            allowed: false,
            reason: 'daily_limit' as const,
            dateKey: todayKey,
            count: currentDailyCount,
            limit: OTP_DAILY_LIMIT,
            remaining: 0,
            nextAllowedAt: 0,
            cooldownRemainingMs: 0,
          };
        }

        const nextDailyCount = currentDailyCount + 1;
        const nextDailyRec: OtpDailyQuotaRecord = {
          dateKey: todayKey,
          count: nextDailyCount,
          updatedAt: now,
        };
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'otp_daily_quota_v1',
          JSON.stringify(nextDailyRec),
        );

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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'otp_devices_v1',
          JSON.stringify(devMap),
        );

        return {
          allowed: true,
          reason: 'ok' as const,
          dateKey: todayKey,
          count: nextDailyCount,
          limit: OTP_DAILY_LIMIT,
          remaining: Math.max(0, OTP_DAILY_LIMIT - nextDailyCount),
          nextAllowedAt,
          cooldownRemainingMs: OTP_DEVICE_COOLDOWN_MS,
        };
      });
      return runTx();
    },

    async isOtpCodeIssued(codeDigest) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_issued_hashes_v1') as { value: string } | undefined;
      if (!row?.value) return false;
      try {
        const arr = JSON.parse(row.value);
        return Array.isArray(arr) && arr.includes(codeDigest);
      } catch {
        return false;
      }
    },

    async recordOtpCodeIssued(codeDigest) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_issued_hashes_v1') as { value: string } | undefined;
      let arr: string[] = [];
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'otp_issued_hashes_v1',
          JSON.stringify(arr),
        );
      }
    },

    async getOtpChallenge(id) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_challenges_v1') as { value: string } | undefined;
      if (!row?.value) return null;
      try {
        const map = JSON.parse(row.value) as Record<string, OtpChallengeRecord>;
        return map?.[id] || null;
      } catch {
        return null;
      }
    },

    async saveOtpChallenge(record) {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('otp_challenges_v1') as { value: string } | undefined;
      let map: Record<string, OtpChallengeRecord> = {};
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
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
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'otp_challenges_v1',
        JSON.stringify(map),
      );
    },

    async updateOtpChallenge(record) {
      await this.saveOtpChallenge(record);
    },

    async getTasksConfig() {
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('tasks_config_v1') as { value: string } | undefined;
      if (!row?.value) {
        const seeded = buildDefaultTasksConfig();
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'tasks_config_v1',
          JSON.stringify(seeded),
        );
        return seeded;
      }
      try {
        return normalizeTasksConfig(JSON.parse(row.value));
      } catch {
        return buildDefaultTasksConfig();
      }
    },

    async saveTasksConfig(config) {
      const normalized = normalizeTasksConfig(config);
      db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
        'tasks_config_v1',
        JSON.stringify(normalized),
      );
      return normalized;
    },

    async getUserTaskOverview(userId, now = Date.now()) {
      const config = await this.getTasksConfig();
      const row = db
        .prepare('SELECT value FROM app_settings WHERE key = ?')
        .get('user_task_progress_v1') as { value: string } | undefined;
      let progressMap: Record<string, UserTaskProgressRecord> = {};
      if (row?.value) {
        try {
          const parsed = JSON.parse(row.value);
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
      const runTx = db.transaction(() => {
        const pRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_task_progress_v1') as { value: string } | undefined;
        let progressMap: Record<string, UserTaskProgressRecord> = {};
        if (pRow?.value) {
          try {
            const parsed = JSON.parse(pRow.value);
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
            ok: false as const,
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
            ok: false as const,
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'user_task_progress_v1',
          JSON.stringify(progressMap),
        );

        const nRow = db
          .prepare('SELECT value FROM app_settings WHERE key = ?')
          .get('user_nova_v1') as { value: string } | undefined;
        let novaMap: Record<string, UserNovaRecord> = {};
        if (nRow?.value) {
          try {
            const parsed = JSON.parse(nRow.value);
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
        db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(
          'user_nova_v1',
          JSON.stringify(novaMap),
        );

        return {
          ok: true as const,
          rewardNova,
          state: buildTasksOverviewState(config, nextProgress, now),
        };
      });
      return runTx();
    },
  };
}


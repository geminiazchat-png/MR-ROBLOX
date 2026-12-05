import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  db,
  uploadsDir,
  vaultKey,
  DbUser,
  sanitizeUser,
  getPublicUser,
  makeDmRoomKey,
} from './server/db.ts';
import {
  decryptVaultPassword,
  encryptVaultPassword,
  hashPassword,
  hasWhitespace,
  normalizeUsernameForLookup,
  verifyPassword,
} from './server/crypto.ts';

const PORT = 3000;
const COOKIE_NAME = 'rc_session';

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: express.Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.split(',')[0].trim() === 'https') return true;
  return Boolean(req.secure);
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  keepSignedIn: boolean,
) {
  const https = isHttpsRequest(req);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
    keepSignedIn ? `Max-Age=${30 * 24 * 60 * 60}` : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const https = isHttpsRequest(req);
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
    'Max-Age=0',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getSessionByToken(token?: string): { user: DbUser; isPersistent: boolean } | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.*, s.is_persistent as session_is_persistent FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`,
    )
    .get(token, Date.now()) as (DbUser & { session_is_persistent?: number }) | undefined;
  if (!row) return null;
  const isPersistent = row.session_is_persistent !== 0;
  return { user: row, isPersistent };
}

function getUserBySessionToken(token?: string): DbUser | null {
  return getSessionByToken(token)?.user ?? null;
}

function canAccessRoom(userId: string, roomKey: string): boolean {
  if (roomKey.startsWith('dm:')) {
    const parts = roomKey.split(':');
    if (parts.length !== 3) return false;
    return parts[1] === userId || parts[2] === userId;
  }
  if (roomKey.startsWith('group:')) {
    const groupId = roomKey.slice('group:'.length);
    const membership = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, userId);
    return Boolean(membership);
  }
  return false;
}

function getRoomParticipantIds(roomKey: string): string[] {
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
}

// Allowed upload MIME -> extension map
const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
};

const EXT_CONTENT_TYPE_MAP: Record<string, string> = {
  '.wav': 'audio/wav',
  '.weba': 'audio/webm',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    const ext = MIME_EXT_MAP[baseMime] || '.bin';
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const baseMime = (file.mimetype || '').split(';')[0].trim().toLowerCase();
    if (MIME_EXT_MAP[baseMime]) {
      cb(null, true);
    } else {
      cb(new Error('Dəstəklənməyən fayl formatı'));
    }
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Active WebSocket connections per user
  const userSockets = new Map<string, Set<WebSocket>>();
  // Active group voice/video rooms: groupId -> Map<userId, { isVideo, joinedAt }>
  const groupVoiceRooms = new Map<string, Map<string, { isVideo: boolean; joinedAt: number }>>();
  // Active 1-on-1 direct voice/video calls: sortedPairKey -> call info
  const activeDirectCalls = new Map<
    string,
    { id: string; userA: string; userB: string; isVideo: boolean; startedAt: number }
  >();

  function directCallKey(a: string, b: string) {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
  }

  function getGroupRoomSyncPayload(groupId: string) {
    const membersMap = groupVoiceRooms.get(groupId);
    const participantIds = membersMap ? Array.from(membersMap.keys()) : [];
    const videoUserIds = membersMap
      ? Array.from(membersMap.entries())
          .filter(([, meta]) => meta.isVideo)
          .map(([uid]) => uid)
      : [];
    return {
      type: 'voice:group-state',
      groupId,
      participantIds,
      videoUserIds,
    };
  }

  function sendToUser(userId: string, event: unknown) {
    const sockets = userSockets.get(userId);
    if (!sockets) return;
    const payload = JSON.stringify(event);
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  function sendToUsers(userIds: string[], event: unknown) {
    const payload = JSON.stringify(event);
    const seen = new Set<string>();
    for (const uid of userIds) {
      if (seen.has(uid)) continue;
      seen.add(uid);
      const sockets = userSockets.get(uid);
      if (!sockets) continue;
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }
  }

  function broadcastAll(event: unknown) {
    const payload = JSON.stringify(event);
    for (const sockets of userSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
        }
      }
    }
  }

  function broadcastPresence() {
    const onlineIds = Array.from(userSockets.keys());
    broadcastAll({ type: 'presence:sync', onlineUserIds: onlineIds });
  }

  function broadcastDirectoryUpdate() {
    const allUsers = (db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as DbUser[]).map(
      getPublicUser,
    );
    broadcastAll({ type: 'directory:users', users: allUsers });
  }

  wss.on('connection', (ws, req) => {
    const cookies = parseCookies(req.headers.cookie);
    const user = getUserBySessionToken(cookies[COOKIE_NAME]);
    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const userId = user.id;
    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId)!.add(ws);
    broadcastPresence();

    // Send current group voice/video room states
    const voiceState: Record<string, string[]> = {};
    const voiceVideoState: Record<string, string[]> = {};
    for (const [gId, members] of groupVoiceRooms.entries()) {
      if (members.size > 0) {
        voiceState[gId] = Array.from(members.keys());
        voiceVideoState[gId] = Array.from(members.entries())
          .filter(([, meta]) => meta.isVideo)
          .map(([uid]) => uid);
      }
    }
    ws.send(JSON.stringify({ type: 'voice:rooms-sync', rooms: voiceState, videoRooms: voiceVideoState }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'chat:typing' && typeof msg.roomKey === 'string') {
          if (!canAccessRoom(userId, msg.roomKey)) return;
          const participants = getRoomParticipantIds(msg.roomKey).filter((id) => id !== userId);
          sendToUsers(participants, {
            type: 'chat:typing',
            roomKey: msg.roomKey,
            userId,
            username: user.username,
            isTyping: Boolean(msg.isTyping),
          });
          return;
        }

        // 1-on-1 Direct Voice & Video Call Signaling (WebRTC)
        if (
          msg.type === 'call:offer' ||
          msg.type === 'call:answer' ||
          msg.type === 'call:ice' ||
          msg.type === 'call:reject' ||
          msg.type === 'call:end' ||
          msg.type === 'call:video-state'
        ) {
          const targetUserId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
          if (!targetUserId || targetUserId === userId) return;
          const key = directCallKey(userId, targetUserId);
          if (msg.type === 'call:offer') {
            activeDirectCalls.set(key, {
              id: `dcall-${key}`,
              userA: userId,
              userB: targetUserId,
              isVideo: Boolean(msg.isVideo),
              startedAt: Date.now(),
            });
          } else if (msg.type === 'call:answer') {
            const existing = activeDirectCalls.get(key);
            if (existing) {
              existing.startedAt = Date.now();
            }
          } else if (msg.type === 'call:reject' || msg.type === 'call:end') {
            activeDirectCalls.delete(key);
          }

          const freshSender = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUser | undefined;
          sendToUser(targetUserId, {
            ...msg,
            fromUserId: userId,
            fromUser: freshSender ? getPublicUser(freshSender) : getPublicUser(user),
          });
          return;
        }

        // Group Voice/Video Room Join/Leave, Video Toggle, Admin Kick & Mesh WebRTC Signaling
        if (msg.type === 'voice:group-join' && typeof msg.groupId === 'string') {
          if (!canAccessRoom(userId, `group:${msg.groupId}`)) return;
          if (!groupVoiceRooms.has(msg.groupId)) {
            groupVoiceRooms.set(msg.groupId, new Map());
          }
          const roomMap = groupVoiceRooms.get(msg.groupId)!;
          const existingMembers = Array.from(roomMap.keys()).filter((id) => id !== userId);
          roomMap.set(userId, { isVideo: Boolean(msg.isVideo), joinedAt: Date.now() });
          const groupMemberIds = getRoomParticipantIds(`group:${msg.groupId}`);
          sendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
          ws.send(
            JSON.stringify({
              type: 'voice:group-peers',
              groupId: msg.groupId,
              peerIds: existingMembers,
            }),
          );
          return;
        }

        if (msg.type === 'voice:group-video' && typeof msg.groupId === 'string') {
          const roomMap = groupVoiceRooms.get(msg.groupId);
          const meta = roomMap?.get(userId);
          if (roomMap && meta) {
            meta.isVideo = Boolean(msg.isVideo);
            const groupMemberIds = getRoomParticipantIds(`group:${msg.groupId}`);
            sendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
          }
          return;
        }

        if (msg.type === 'voice:group-leave' && typeof msg.groupId === 'string') {
          const roomMap = groupVoiceRooms.get(msg.groupId);
          if (roomMap && roomMap.delete(userId)) {
            const groupMemberIds = getRoomParticipantIds(`group:${msg.groupId}`);
            sendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
            if (roomMap.size === 0) groupVoiceRooms.delete(msg.groupId);
          }
          return;
        }

        if (
          msg.type === 'voice:admin-kick' &&
          typeof msg.groupId === 'string' &&
          typeof msg.targetUserId === 'string'
        ) {
          const freshAdmin = db.prepare('SELECT role, username FROM users WHERE id = ?').get(userId) as
            | { role: string; username: string }
            | undefined;
          if (!freshAdmin || freshAdmin.role !== 'admin') return;
          const roomMap = groupVoiceRooms.get(msg.groupId);
          if (roomMap && roomMap.delete(msg.targetUserId)) {
            const groupMemberIds = getRoomParticipantIds(`group:${msg.groupId}`);
            sendToUsers(groupMemberIds, getGroupRoomSyncPayload(msg.groupId));
            sendToUser(msg.targetUserId, {
              type: 'voice:kicked',
              groupId: msg.groupId,
              byAdmin: freshAdmin.username,
            });
            if (roomMap.size === 0) groupVoiceRooms.delete(msg.groupId);
          }
          return;
        }

        if (
          msg.type === 'voice:group-signal' &&
          typeof msg.groupId === 'string' &&
          typeof msg.targetUserId === 'string'
        ) {
          if (!canAccessRoom(userId, `group:${msg.groupId}`)) return;
          sendToUser(msg.targetUserId, {
            type: 'voice:group-signal',
            groupId: msg.groupId,
            fromUserId: userId,
            signal: msg.signal,
          });
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(userId);
          // End any 1-on-1 direct calls involving this user
          for (const [key, call] of activeDirectCalls.entries()) {
            if (call.userA === userId || call.userB === userId) {
              activeDirectCalls.delete(key);
              const peerId = call.userA === userId ? call.userB : call.userA;
              sendToUser(peerId, { type: 'call:end', fromUserId: userId });
            }
          }
          // Remove user from any active group voice/video rooms
          for (const [gId, members] of groupVoiceRooms.entries()) {
            if (members.delete(userId)) {
              const groupMemberIds = getRoomParticipantIds(`group:${gId}`);
              sendToUsers(groupMemberIds, getGroupRoomSyncPayload(gId));
              if (members.size === 0) groupVoiceRooms.delete(gId);
            }
          }
          broadcastPresence();
        }
      }
    });
  });

  // Safe file serving from uploads directory with explicit media Content-Types
  app.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!filename) {
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    const mappedType = EXT_CONTENT_TYPE_MAP[ext];
    if (mappedType) {
      res.setHeader('Content-Type', mappedType);
    }
    res.sendFile(resolved);
  });

  // CSRF guard for mutating API routes
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const xrw = req.headers['x-requested-with'];
      if (xrw !== 'RobloxChat') {
        res.status(403).json({ error: 'İcazəsiz sorğu başlığı' });
        return;
      }
    }
    next();
  });

  // Auth middleware helper
  function requireAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) {
    const cookies = parseCookies(req.headers.cookie);
    const user = getUserBySessionToken(cookies[COOKIE_NAME]);
    if (!user) {
      res.status(401).json({ error: 'Daxil olmalısınız' });
      return;
    }
    (req as express.Request & { authUser: DbUser }).authUser = user;
    next();
  }

  function requireAdmin(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) {
    const user = (req as express.Request & { authUser?: DbUser }).authUser;
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Yalnız admin (İDARƏ) üçün icazə var' });
      return;
    }
    next();
  }

  // --- AUTH ROUTES ---
  app.post('/api/auth/login', (req, res) => {
    const { mode, identifier, password, phone, keepSignedIn } = req.body ?? {};
    if (typeof identifier !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Məlumatları tam daxil edin' });
      return;
    }
    if (!identifier || !password) {
      res.status(400).json({ error: 'Bütün tələb olunan sahələri doldurun' });
      return;
    }
    if (hasWhitespace(identifier) || hasWhitespace(password) || (typeof phone === 'string' && hasWhitespace(phone))) {
      res.status(400).json({ error: 'İstifadəçi adı, şifrə və telefon nömrəsində boşluq (SPACE) ola bilməz' });
      return;
    }

    let matchedUser: DbUser | undefined;
    if (mode === 'phone') {
      const candidates = db.prepare('SELECT * FROM users WHERE phone = ?').all(identifier) as DbUser[];
      matchedUser = candidates.find((u) => verifyPassword(password, u.password_hash));
    } else {
      const allUsers = db.prepare('SELECT * FROM users').all() as DbUser[];
      const targetNorm = normalizeUsernameForLookup(identifier);
      const exactOrNorm = allUsers.find(
        (u) => u.username === identifier || normalizeUsernameForLookup(u.username) === targetNorm,
      );
      if (exactOrNorm && verifyPassword(password, exactOrNorm.password_hash)) {
        matchedUser = exactOrNorm;
      }
    }

    if (!matchedUser) {
      res.status(401).json({
        error:
          mode === 'phone'
            ? 'Əlaqə nömrəsi və ya şifrə yanlışdır'
            : 'İstifadəçi adı və ya şifrə yanlışdır',
      });
      return;
    }

    const persistent = keepSignedIn !== false;
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + (persistent ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
    db.prepare(
      'INSERT INTO sessions (token, user_id, expires_at, is_persistent) VALUES (?, ?, ?, ?)',
    ).run(token, matchedUser.id, expiresAt, persistent ? 1 : 0);

    setSessionCookie(req, res, token, persistent);
    res.json({ user: sanitizeUser(matchedUser), sessionPersistent: persistent });
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME];
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = getSessionByToken(cookies[COOKIE_NAME]);
    if (!session) {
      res.json({ user: null, sessionPersistent: false });
      return;
    }
    res.json({ user: sanitizeUser(session.user), sessionPersistent: session.isPersistent });
  });

  // --- PROFILE & ONBOARDING ---
  app.post('/api/profile/update', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const {
      username,
      password,
      phone,
      avatarUrl,
      themeMode,
      activeMsgTheme,
      firstLoginCompleted,
    } = req.body ?? {};

    let nextUsername = authUser.username;
    if (typeof username === 'string' && username.length > 0 && username !== authUser.username) {
      if (hasWhitespace(username)) {
        res.status(400).json({ error: 'İstifadəçi adında boşluq ola bilməz' });
        return;
      }
      const existing = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(username, authUser.id);
      if (existing) {
        res.status(409).json({ error: 'Bu istifadəçi adı artıq istifadə olunur' });
        return;
      }
      nextUsername = username;
    }

    let nextPassHash = authUser.password_hash;
    let nextPassEnc = authUser.password_enc;
    if (typeof password === 'string' && password.length > 0) {
      if (hasWhitespace(password)) {
        res.status(400).json({ error: 'Şifrədə boşluq ola bilməz' });
        return;
      }
      if (password.length < 4) {
        res.status(400).json({ error: 'Şifrə minimum 4 simvol olmalıdır' });
        return;
      }
      nextPassHash = hashPassword(password);
      nextPassEnc = encryptVaultPassword(password, vaultKey);
    }

    let nextPhone = authUser.phone;
    let nextCanChangePhone = authUser.can_change_phone;
    if (typeof phone === 'string' && phone !== authUser.phone) {
      if (authUser.role !== 'admin' && !authUser.can_change_phone) {
        res.status(403).json({ error: 'Nömrəni dəyişdirmək üçün MR ROBLOX CHAT-dən icazə almalısınız' });
        return;
      }
      if (!phone || hasWhitespace(phone)) {
        res.status(400).json({ error: 'Əlaqə nömrəsi boş ola bilməz və boşluq ehtiva edə bilməz' });
        return;
      }
      nextPhone = phone;
      if (authUser.role !== 'admin') {
        nextCanChangePhone = 0;
      }
    }

    const nextAvatar =
      avatarUrl === null || typeof avatarUrl === 'string' ? avatarUrl : authUser.avatar_url;
    const nextThemeMode =
      themeMode === 'light' || themeMode === 'dark' ? themeMode : authUser.theme_mode;

    let unlocked: string[] = [];
    try {
      unlocked = JSON.parse(authUser.unlocked_themes || '[]');
    } catch {
      unlocked = [];
    }

    let nextMsgTheme = authUser.active_msg_theme;
    if (activeMsgTheme === 'none' || activeMsgTheme === 'rainbow' || activeMsgTheme === 'gold') {
      if (activeMsgTheme === 'none' || unlocked.includes(activeMsgTheme)) {
        nextMsgTheme = activeMsgTheme;
      } else {
        res.status(403).json({ error: 'Bu mesaj teması sizin üçün kilidlidir' });
        return;
      }
    }

    const nextOnboarding =
      typeof firstLoginCompleted === 'boolean'
        ? firstLoginCompleted
          ? 1
          : 0
        : authUser.first_login_completed;

    db.prepare(
      `UPDATE users SET
        username = ?, password_hash = ?, password_enc = ?, phone = ?, can_change_phone = ?,
        avatar_url = ?, theme_mode = ?, active_msg_theme = ?, first_login_completed = ?
       WHERE id = ?`,
    ).run(
      nextUsername,
      nextPassHash,
      nextPassEnc,
      nextPhone,
      nextCanChangePhone,
      nextAvatar,
      nextThemeMode,
      nextMsgTheme,
      nextOnboarding,
      authUser.id,
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as DbUser;
    broadcastDirectoryUpdate();
    sendToUser(authUser.id, { type: 'me:updated', user: sanitizeUser(updated) });
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/profile/request-phone-change', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    if (authUser.can_change_phone || authUser.role === 'admin') {
      res.json({ alreadyAllowed: true });
      return;
    }

    const existingPending = db
      .prepare("SELECT * FROM phone_requests WHERE user_id = ? AND status = 'pending'")
      .get(authUser.id);

    if (existingPending) {
      res.status(409).json({ error: 'Artıq gözləyən icazə istəyiniz mövcuddur' });
      return;
    }

    const reqId = `preq-${crypto.randomUUID()}`;
    const now = Date.now();
    db.prepare('INSERT INTO phone_requests (id, user_id, status, created_at) VALUES (?, ?, ?, ?)').run(
      reqId,
      authUser.id,
      'pending',
      now,
    );

    // Notify all admin accounts (TOFİQ / MR ROBLOX CHAT)
    const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all() as { id: string }[];
    for (const adm of admins) {
      const notifId = `notif-${crypto.randomUUID()}`;
      const title = 'Nömrə dəyişdirmə istəyi';
      const body = `${authUser.username} əlaqə nömrəsini dəyişdirmək üçün icazə istəyir.`;
      db.prepare(
        'INSERT INTO notifications (id, user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
      ).run(notifId, adm.id, title, body, 'phone_request', now);

      sendToUser(adm.id, {
        type: 'admin:phone-request',
        request: { id: reqId, userId: authUser.id, username: authUser.username, phone: authUser.phone, status: 'pending', createdAt: now },
        notification: { id: notifId, title, body, type: 'phone_request', isRead: false, createdAt: now },
      });
    }

    res.json({ ok: true, requestId: reqId });
  });

  // --- MEDIA UPLOAD ---
  app.post('/api/upload', requireAuth, upload.single('file'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Fayl yüklənmədi' });
      return;
    }
    const baseMime = (req.file.mimetype || '').split(';')[0].trim().toLowerCase();
    let mediaType: 'image' | 'video' | 'audio' = 'image';
    if (baseMime.startsWith('video/')) mediaType = 'video';
    else if (baseMime.startsWith('audio/')) mediaType = 'audio';

    res.json({
      url: `/uploads/${req.file.filename}`,
      mediaType,
      mimeType: baseMime,
    });
  });

  // --- CHAT BOOTSTRAP & MESSAGES ---
  app.get('/api/chat/bootstrap', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const allUsers = (db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as DbUser[]).map(
      getPublicUser,
    );

    const groupsRaw = db
      .prepare(
        `SELECT g.* FROM groups g
         JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = ?
         ORDER BY g.created_at DESC`,
      )
      .all(authUser.id) as {
      id: string;
      name: string;
      avatar_url: string | null;
      created_by: string;
      created_at: number;
    }[];

    const groups = groupsRaw.map((g) => {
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

    // Latest message per accessible room
    const accessibleRooms: string[] = [];
    for (const u of allUsers) {
      if (u.id !== authUser.id) {
        accessibleRooms.push(makeDmRoomKey(authUser.id, u.id));
      }
    }
    for (const g of groups) {
      accessibleRooms.push(`group:${g.id}`);
    }

    const lastMessages: Record<string, unknown> = {};
    const lastStmt = db.prepare(
      'SELECT * FROM messages WHERE room_key = ? ORDER BY created_at DESC LIMIT 1',
    );
    for (const rKey of accessibleRooms) {
      const last = lastStmt.get(rKey) as
        | {
            id: string;
            room_key: string;
            sender_id: string;
            type: string;
            content: string;
            media_url: string | null;
            msg_theme: string;
            created_at: number;
          }
        | undefined;
      if (last) {
        lastMessages[rKey] = {
          id: last.id,
          roomKey: last.room_key,
          senderId: last.sender_id,
          type: last.type,
          content: last.content,
          mediaUrl: last.media_url,
          msgTheme: last.msg_theme,
          createdAt: last.created_at,
        };
      }
    }

    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(authUser.id) as {
      id: string;
      title: string;
      body: string;
      type: string;
      is_read: number;
      created_at: number;
    }[];

    const pendingPhoneReq = db
      .prepare("SELECT id FROM phone_requests WHERE user_id = ? AND status = 'pending'")
      .get(authUser.id);

    let adminPendingRequestsCount = 0;
    if (authUser.role === 'admin') {
      const cnt = db
        .prepare("SELECT COUNT(*) as cnt FROM phone_requests WHERE status = 'pending'")
        .get() as { cnt: number };
      adminPendingRequestsCount = cnt.cnt;
    }

    res.json({
      me: sanitizeUser(authUser),
      users: allUsers,
      groups,
      lastMessages,
      onlineUserIds: Array.from(userSockets.keys()),
      notifications: notifications.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        type: n.type,
        isRead: Boolean(n.is_read),
        createdAt: n.created_at,
      })),
      pendingPhoneRequest: Boolean(pendingPhoneReq),
      adminPendingRequestsCount,
    });
  });

  app.get('/api/chat/messages', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const roomKey = typeof req.query.roomKey === 'string' ? req.query.roomKey : '';
    if (!roomKey || !canAccessRoom(authUser.id, roomKey)) {
      res.status(403).json({ error: 'Bu söhbət otağına giriş icazəniz yoxdur' });
      return;
    }
    const rows = db
      .prepare('SELECT * FROM messages WHERE room_key = ? ORDER BY created_at ASC LIMIT 500')
      .all(roomKey) as {
      id: string;
      room_key: string;
      sender_id: string;
      type: string;
      content: string;
      media_url: string | null;
      msg_theme: string;
      created_at: number;
    }[];

    res.json({
      messages: rows.map((m) => ({
        id: m.id,
        roomKey: m.room_key,
        senderId: m.sender_id,
        type: m.type,
        content: m.content,
        mediaUrl: m.media_url,
        msgTheme: m.msg_theme,
        createdAt: m.created_at,
      })),
    });
  });

  app.post('/api/chat/messages', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const { roomKey, type, content, mediaUrl } = req.body ?? {};
    if (typeof roomKey !== 'string' || !canAccessRoom(authUser.id, roomKey)) {
      res.status(403).json({ error: 'Bu otağa mesaj göndərmək icazəniz yoxdur' });
      return;
    }
    const validTypes = ['text', 'image', 'video', 'audio'];
    const msgType = validTypes.includes(type) ? type : 'text';
    const textContent = typeof content === 'string' ? content.trim() : '';
    const safeMediaUrl = typeof mediaUrl === 'string' && mediaUrl.startsWith('/uploads/') ? mediaUrl : null;

    if (msgType === 'text' && !textContent) {
      res.status(400).json({ error: 'Boş mesaj göndərilə bilməz' });
      return;
    }
    if (msgType !== 'text' && !safeMediaUrl) {
      res.status(400).json({ error: 'Media faylı tapılmadı' });
      return;
    }

    // Use user's currently active unlocked message theme
    let unlocked: string[] = [];
    try {
      unlocked = JSON.parse(authUser.unlocked_themes || '[]');
    } catch {
      unlocked = [];
    }
    const activeTheme =
      authUser.active_msg_theme !== 'none' && unlocked.includes(authUser.active_msg_theme)
        ? authUser.active_msg_theme
        : 'none';

    const msgId = `msg-${crypto.randomUUID()}`;
    const createdAt = Date.now();
    db.prepare(
      `INSERT INTO messages (id, room_key, sender_id, type, content, media_url, msg_theme, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(msgId, roomKey, authUser.id, msgType, textContent, safeMediaUrl, activeTheme, createdAt);

    const payload = {
      id: msgId,
      roomKey,
      senderId: authUser.id,
      type: msgType,
      content: textContent,
      mediaUrl: safeMediaUrl,
      msgTheme: activeTheme,
      createdAt,
    };

    const participants = getRoomParticipantIds(roomKey);
    sendToUsers(participants, { type: 'chat:message', message: payload });

    res.json({ message: payload });
  });

  app.delete('/api/chat/messages/:id', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const msgId = req.params.id;
    const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as
      | {
          id: string;
          room_key: string;
          sender_id: string;
          type: string;
          content: string;
          media_url: string | null;
          msg_theme: string;
          created_at: number;
        }
      | undefined;

    if (!msg) {
      res.status(404).json({ error: 'Mesaj tapılmadı' });
      return;
    }
    if (!canAccessRoom(authUser.id, msg.room_key)) {
      res.status(403).json({ error: 'Bu söhbətə giriş icazəniz yoxdur' });
      return;
    }
    if (msg.sender_id !== authUser.id && authUser.role !== 'admin') {
      res.status(403).json({ error: 'Yalnız öz mesajınızı və ya admin olaraq mesajları silə bilərsiniz' });
      return;
    }

    db.prepare('DELETE FROM messages WHERE id = ?').run(msgId);

    // Delete uploaded file safely if present
    if (msg.media_url && msg.media_url.startsWith('/uploads/')) {
      const filename = path.basename(msg.media_url);
      const resolved = path.resolve(uploadsDir, filename);
      if (resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch {
          // Ignore file unlink failures
        }
      }
    }

    const nextLast = db
      .prepare('SELECT * FROM messages WHERE room_key = ? ORDER BY created_at DESC LIMIT 1')
      .get(msg.room_key) as
      | {
          id: string;
          room_key: string;
          sender_id: string;
          type: string;
          content: string;
          media_url: string | null;
          msg_theme: string;
          created_at: number;
        }
      | undefined;

    const nextLastPayload = nextLast
      ? {
          id: nextLast.id,
          roomKey: nextLast.room_key,
          senderId: nextLast.sender_id,
          type: nextLast.type,
          content: nextLast.content,
          mediaUrl: nextLast.media_url,
          msgTheme: nextLast.msg_theme,
          createdAt: nextLast.created_at,
        }
      : null;

    const participants = getRoomParticipantIds(msg.room_key);
    sendToUsers(participants, {
      type: 'chat:message-deleted',
      roomKey: msg.room_key,
      messageId: msg.id,
      nextLastMessage: nextLastPayload,
    });

    res.json({ ok: true, messageId: msg.id, roomKey: msg.room_key, nextLastMessage: nextLastPayload });
  });

  app.post('/api/notifications/read', requireAuth, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(authUser.id);
    res.json({ ok: true });
  });

  // --- ADMIN (İDARƏ) ROUTES ---
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const usersRaw = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as DbUser[];
    const users = usersRaw.map((u) => ({
      ...sanitizeUser(u),
      passwordPlain: decryptVaultPassword(u.password_enc, vaultKey),
    }));

    const groupsRaw = db.prepare('SELECT * FROM groups ORDER BY created_at DESC').all() as {
      id: string;
      name: string;
      avatar_url: string | null;
      created_by: string;
      created_at: number;
    }[];

    const groups = groupsRaw.map((g) => {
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

    const requestsRaw = db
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

    const activeCalls: {
      id: string;
      kind: 'direct' | 'group';
      roomLabel: string;
      groupId?: string;
      isVideo: boolean;
      participantIds: string[];
      startedAt: number;
    }[] = [];

    for (const c of activeDirectCalls.values()) {
      const uA = usersRaw.find((u) => u.id === c.userA)?.username || 'İstifadəçi';
      const uB = usersRaw.find((u) => u.id === c.userB)?.username || 'İstifadəçi';
      activeCalls.push({
        id: c.id,
        kind: 'direct',
        roomLabel: `${uA} ↔ ${uB}`,
        isVideo: c.isVideo,
        participantIds: [c.userA, c.userB],
        startedAt: c.startedAt,
      });
    }

    for (const [gId, membersMap] of groupVoiceRooms.entries()) {
      if (membersMap.size === 0) continue;
      const gName = groupsRaw.find((g) => g.id === gId)?.name || 'Qrup otağı';
      const metas = Array.from(membersMap.values());
      activeCalls.push({
        id: `gcall-${gId}`,
        kind: 'group',
        roomLabel: gName,
        groupId: gId,
        isVideo: metas.some((m) => m.isVideo),
        participantIds: Array.from(membersMap.keys()),
        startedAt: Math.min(...metas.map((m) => m.joinedAt)),
      });
    }

    res.json({
      users,
      groups,
      activeCalls,
      phoneRequests: requestsRaw.map((r) => ({
        id: r.id,
        userId: r.user_id,
        username: r.username,
        phone: r.phone,
        status: r.status,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      })),
    });
  });

  app.post('/api/admin/calls/kick', requireAuth, requireAdmin, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const { targetUserId, kind, groupId } = req.body ?? {};
    if (typeof targetUserId !== 'string' || !targetUserId) {
      res.status(400).json({ error: 'İstifadəçi seçilməyib' });
      return;
    }

    if (kind === 'group' && typeof groupId === 'string') {
      const roomMap = groupVoiceRooms.get(groupId);
      if (roomMap && roomMap.delete(targetUserId)) {
        const groupMemberIds = getRoomParticipantIds(`group:${groupId}`);
        sendToUsers(groupMemberIds, getGroupRoomSyncPayload(groupId));
        sendToUser(targetUserId, {
          type: 'voice:kicked',
          groupId,
          byAdmin: authUser.username,
        });
        if (roomMap.size === 0) groupVoiceRooms.delete(groupId);
      }
      res.json({ ok: true });
      return;
    }

    // Kick from any active 1-on-1 direct call
    for (const [key, call] of activeDirectCalls.entries()) {
      if (call.userA === targetUserId || call.userB === targetUserId) {
        activeDirectCalls.delete(key);
        const otherId = call.userA === targetUserId ? call.userB : call.userA;
        sendToUser(targetUserId, {
          type: 'call:admin-kicked',
          byAdmin: authUser.username,
        });
        sendToUser(otherId, {
          type: 'call:end',
          fromUserId: targetUserId,
          reason: 'Admin zəngi sonlandırdı',
        });
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
    const { username, password, phone, avatarUrl, role, unlockedThemes } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'İstifadəçi adı və şifrə tələb olunur' });
      return;
    }
    const safePhone = typeof phone === 'string' ? phone : '';
    if (!username || !password) {
      res.status(400).json({ error: 'İstifadəçi adı və şifrəni doldurun' });
      return;
    }
    if (hasWhitespace(username) || hasWhitespace(password) || (safePhone && hasWhitespace(safePhone))) {
      res.status(400).json({ error: 'İstifadəçi adı, şifrə və telefon nömrəsində boşluq (SPACE) ola bilməz' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ error: 'Şifrə minimum 4 simvol olmalıdır' });
      return;
    }

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) {
      res.status(409).json({ error: 'Bu istifadəçi adı artıq mövcuddur' });
      return;
    }

    const safeThemes = Array.isArray(unlockedThemes)
      ? unlockedThemes.filter((t) => t === 'rainbow' || t === 'gold')
      : [];
    const safeRole = role === 'admin' ? 'admin' : 'user';
    const userId = `user-${crypto.randomUUID()}`;

    db.prepare(
      `INSERT INTO users (
        id, username, password_hash, password_enc, phone, role, avatar_url,
        theme_mode, unlocked_themes, active_msg_theme, first_login_completed, can_change_phone, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'dark', ?, 'none', 0, ?, ?)`,
    ).run(
      userId,
      username,
      hashPassword(password),
      encryptVaultPassword(password, vaultKey),
      safePhone,
      safeRole,
      typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : null,
      JSON.stringify(safeThemes),
      safeRole === 'admin' ? 1 : 0,
      Date.now(),
    );

    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUser;
    broadcastDirectoryUpdate();
    res.json({
      user: {
        ...sanitizeUser(created),
        passwordPlain: password,
      },
    });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
    const targetId = req.params.id;
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as DbUser | undefined;
    if (!target) {
      res.status(404).json({ error: 'İstifadəçi tapılmadı' });
      return;
    }

    const { username, password, phone, unlockedThemes, activeMsgTheme, canChangePhone } = req.body ?? {};
    let nextUsername = target.username;
    if (typeof username === 'string' && username.length > 0 && username !== target.username) {
      if (hasWhitespace(username)) {
        res.status(400).json({ error: 'İstifadəçi adında boşluq ola bilməz' });
        return;
      }
      const dup = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(username, targetId);
      if (dup) {
        res.status(409).json({ error: 'Bu istifadəçi adı artıq tutulub' });
        return;
      }
      nextUsername = username;
    }

    let nextPassHash = target.password_hash;
    let nextPassEnc = target.password_enc;
    if (typeof password === 'string' && password.length > 0) {
      if (hasWhitespace(password)) {
        res.status(400).json({ error: 'Şifrədə boşluq ola bilməz' });
        return;
      }
      nextPassHash = hashPassword(password);
      nextPassEnc = encryptVaultPassword(password, vaultKey);
    }

    let nextPhone = target.phone;
    if (typeof phone === 'string') {
      if (phone && hasWhitespace(phone)) {
        res.status(400).json({ error: 'Nömrədə boşluq ola bilməz' });
        return;
      }
      nextPhone = phone;
    }

    let currentUnlocked: string[] = [];
    try {
      currentUnlocked = JSON.parse(target.unlocked_themes || '[]');
    } catch {
      currentUnlocked = [];
    }

    const nextUnlocked = Array.isArray(unlockedThemes)
      ? Array.from(new Set(unlockedThemes.filter((t) => t === 'rainbow' || t === 'gold')))
      : currentUnlocked;

    let nextActiveTheme = target.active_msg_theme;
    if (activeMsgTheme === 'none' || activeMsgTheme === 'rainbow' || activeMsgTheme === 'gold') {
      nextActiveTheme =
        activeMsgTheme === 'none' || nextUnlocked.includes(activeMsgTheme) ? activeMsgTheme : 'none';
    } else if (nextActiveTheme !== 'none' && !nextUnlocked.includes(nextActiveTheme)) {
      nextActiveTheme = 'none';
    }

    const nextCanChangePhone =
      typeof canChangePhone === 'boolean' ? (canChangePhone ? 1 : 0) : target.can_change_phone;

    db.prepare(
      `UPDATE users SET
        username = ?, password_hash = ?, password_enc = ?, phone = ?,
        unlocked_themes = ?, active_msg_theme = ?, can_change_phone = ?
       WHERE id = ?`,
    ).run(
      nextUsername,
      nextPassHash,
      nextPassEnc,
      nextPhone,
      JSON.stringify(nextUnlocked),
      nextActiveTheme,
      nextCanChangePhone,
      targetId,
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as DbUser;
    broadcastDirectoryUpdate();
    sendToUser(targetId, { type: 'me:updated', user: sanitizeUser(updated) });

    res.json({
      user: {
        ...sanitizeUser(updated),
        passwordPlain: decryptVaultPassword(updated.password_enc, vaultKey),
      },
    });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const targetId = req.params.id;
    if (targetId === authUser.id) {
      res.status(400).json({ error: 'Öz admin hesabınızı silə bilməzsiniz' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    broadcastDirectoryUpdate();
    sendToUser(targetId, { type: 'auth:kicked' });
    res.json({ ok: true });
  });

  // --- ADMIN GROUP MANAGEMENT ---
  app.post('/api/admin/groups', requireAuth, requireAdmin, (req, res) => {
    const authUser = (req as express.Request & { authUser: DbUser }).authUser;
    const { name, avatarUrl, memberIds } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Qrup adı tələb olunur' });
      return;
    }
    const groupId = `grp-${crypto.randomUUID()}`;
    const safeAvatar =
      typeof avatarUrl === 'string' && avatarUrl
        ? avatarUrl
        : '/src/assets/images/default_group_avatar_1796471596205.jpg';
    const membersSet = new Set<string>(Array.isArray(memberIds) ? memberIds.filter((x) => typeof x === 'string') : []);
    membersSet.add(authUser.id);

    const now = Date.now();
    const tx = db.transaction(() => {
      db.prepare('INSERT INTO groups (id, name, avatar_url, created_by, created_at) VALUES (?, ?, ?, ?, ?)').run(
        groupId,
        name.trim(),
        safeAvatar,
        authUser.id,
        now,
      );
      const ins = db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)');
      for (const uid of membersSet) {
        ins.run(groupId, uid);
      }
    });
    tx();

    const groupObj = {
      id: groupId,
      name: name.trim(),
      avatarUrl: safeAvatar,
      createdBy: authUser.id,
      createdAt: now,
      memberIds: Array.from(membersSet),
    };

    sendToUsers(groupObj.memberIds, { type: 'group:upsert', group: groupObj });
    res.json({ group: groupObj });
  });

  app.patch('/api/admin/groups/:id', requireAuth, requireAdmin, (req, res) => {
    const groupId = req.params.id;
    const existing = db.prepare('SELECT * FROM groups WHERE id = ?').get(groupId) as
      | { id: string; name: string; avatar_url: string | null; created_by: string; created_at: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Qrup tapılmadı' });
      return;
    }

    const { name, avatarUrl, memberIds } = req.body ?? {};
    const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
    const nextAvatar = typeof avatarUrl === 'string' && avatarUrl ? avatarUrl : existing.avatar_url;

    const prevMembers = (
      db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId) as { user_id: string }[]
    ).map((r) => r.user_id);

    let nextMembers = prevMembers;
    if (Array.isArray(memberIds)) {
      const s = new Set<string>(memberIds.filter((x) => typeof x === 'string'));
      s.add(existing.created_by);
      nextMembers = Array.from(s);
    }

    const tx = db.transaction(() => {
      db.prepare('UPDATE groups SET name = ?, avatar_url = ? WHERE id = ?').run(nextName, nextAvatar, groupId);
      if (Array.isArray(memberIds)) {
        db.prepare('DELETE FROM group_members WHERE group_id = ?').run(groupId);
        const ins = db.prepare('INSERT OR IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)');
        for (const uid of nextMembers) {
          ins.run(groupId, uid);
        }
      }
    });
    tx();

    const groupObj = {
      id: groupId,
      name: nextName,
      avatarUrl: nextAvatar,
      createdBy: existing.created_by,
      createdAt: existing.created_at,
      memberIds: nextMembers,
    };

    const removedMembers = prevMembers.filter((id) => !nextMembers.includes(id));
    sendToUsers(nextMembers, { type: 'group:upsert', group: groupObj });
    if (removedMembers.length > 0) {
      sendToUsers(removedMembers, { type: 'group:removed', groupId });
    }
    res.json({ group: groupObj });
  });

  app.delete('/api/admin/groups/:id', requireAuth, requireAdmin, (req, res) => {
    const groupId = req.params.id;
    const members = (
      db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId) as { user_id: string }[]
    ).map((r) => r.user_id);
    db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
    db.prepare('DELETE FROM messages WHERE room_key = ?').run(`group:${groupId}`);
    sendToUsers(members, { type: 'group:removed', groupId });
    res.json({ ok: true });
  });

  // --- ADMIN RESOLVE PHONE CHANGE REQUEST ---
  app.post('/api/admin/phone-requests/:id/resolve', requireAuth, requireAdmin, (req, res) => {
    const reqId = req.params.id;
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const pr = db.prepare('SELECT * FROM phone_requests WHERE id = ?').get(reqId) as
      | { id: string; user_id: string; status: string }
      | undefined;

    if (!pr) {
      res.status(404).json({ error: 'İstək tapılmadı' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE phone_requests SET status = ?, resolved_at = ? WHERE id = ?').run(decision, now, reqId);

    if (decision === 'approved') {
      db.prepare('UPDATE users SET can_change_phone = 1 WHERE id = ?').run(pr.user_id);
    }

    const notifId = `notif-${crypto.randomUUID()}`;
    const title =
      decision === 'approved' ? 'MR ROBLOX CHAT icazə verdi' : 'MR ROBLOX CHAT istəyi rədd etdi';
    const body =
      decision === 'approved'
        ? 'Əlaqə nömrənizi dəyişdirmək üçün icazəniz təsdiqləndi. Profil ayarlarından nömrənizi yeniləyə bilərsiniz.'
        : 'Təəssüf ki, əlaqə nömrəsi dəyişdirmə istəyiniz qəbul edilmədi.';

    db.prepare(
      'INSERT INTO notifications (id, user_id, title, body, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    ).run(notifId, pr.user_id, title, body, `phone_${decision}`, now);

    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(pr.user_id) as DbUser;
    sendToUser(pr.user_id, {
      type: 'phone:resolved',
      decision,
      user: sanitizeUser(updatedUser),
      notification: {
        id: notifId,
        title,
        body,
        type: `phone_${decision}`,
        isRead: false,
        createdAt: now,
      },
    });

    res.json({ ok: true, decision });
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ROBLOX CHAT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

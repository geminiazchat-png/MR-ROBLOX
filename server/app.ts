import express from 'express';
import crypto from 'crypto';
import multer from 'multer';
import {
  decryptVaultPassword,
  encryptVaultPassword,
  hashPassword,
  hasWhitespace,
  normalizeUsernameForLookup,
  verifyPassword,
} from './crypto.ts';
import {
  ALL_MSG_THEME_IDS,
  AllowedMsgTheme,
  ChatStore,
  DbUser,
  getPublicUser,
  LOCKED_MSG_THEME_IDS,
  makeDmRoomKey,
  RealtimeEmitter,
  sanitizeUser,
} from './store.ts';

export const COOKIE_NAME = 'rc_session';

export const MIME_EXT_MAP: Record<string, string> = {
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

export function parseCookies(cookieHeader?: string): Record<string, string> {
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

function isValidMediaUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  if (url.startsWith('/uploads/') || url.startsWith('/src/assets/images/')) return true;
  const supaUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  if (supaUrl && url.startsWith(`${supaUrl}/storage/v1/object/public/roblox-chat-media/`)) {
    return true;
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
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

function asyncRoute(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void>,
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createApp(store: ChatStore, realtime: RealtimeEmitter): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  async function broadcastDirectoryUpdate() {
    const allUsers = (await store.getAllUsers()).map(getPublicUser);
    await realtime.broadcastAll({ type: 'directory:users', users: allUsers });
  }

  // Ensure DB seed/bucket on API requests (idempotent & cached after first run)
  app.use(
    '/api',
    asyncRoute(async (req, res, next) => {
      if (req.path === '/config') {
        next();
        return;
      }
      await store.ensureSeeded();
      next();
    }),
  );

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

  // Public runtime config (exposes only non-secret Supabase public URL & Anon key)
  app.get('/api/config', (_req, res) => {
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || null;
    const supabaseAnonKey =
      process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || null;
    const realtimeMode =
      store.mode === 'supabase' && supabaseUrl && supabaseAnonKey ? 'supabase' : 'ws';
    res.json({
      mode: store.mode,
      realtimeMode,
      supabaseUrl: realtimeMode === 'supabase' ? supabaseUrl : null,
      supabaseAnonKey: realtimeMode === 'supabase' ? supabaseAnonKey : null,
    });
  });

  const requireAuth: express.RequestHandler = asyncRoute(async (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const sess = await store.getSessionByToken(cookies[COOKIE_NAME]);
    if (!sess) {
      res.status(401).json({ error: 'Daxil olmalısınız' });
      return;
    }
    (req as express.Request & { authUser: DbUser }).authUser = sess.user;
    next();
  });

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const user = (req as express.Request & { authUser?: DbUser }).authUser;
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Yalnız admin (İDARƏ) üçün icazə var' });
      return;
    }
    next();
  };

  // --- AUTH ROUTES ---
  app.post(
    '/api/auth/login',
    asyncRoute(async (req, res) => {
      const { mode, identifier, password, phone, keepSignedIn } = req.body ?? {};
      if (typeof identifier !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Məlumatları tam daxil edin' });
        return;
      }
      if (!identifier || !password) {
        res.status(400).json({ error: 'Bütün tələb olunan sahələri doldurun' });
        return;
      }
      if (
        hasWhitespace(identifier) ||
        hasWhitespace(password) ||
        (typeof phone === 'string' && hasWhitespace(phone))
      ) {
        res.status(400).json({
          error: 'İstifadəçi adı, şifrə və telefon nömrəsində boşluq (SPACE) ola bilməz',
        });
        return;
      }

      let matchedUser: DbUser | undefined;
      if (mode === 'phone') {
        const candidates = await store.getUsersByPhone(identifier);
        matchedUser = candidates.find((u) => verifyPassword(password, u.password_hash));
      } else {
        const allUsers = await store.getAllUsers();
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
      await store.createSession(token, matchedUser.id, expiresAt, persistent);

      setSessionCookie(req, res, token, persistent);
      res.json({ user: sanitizeUser(matchedUser), sessionPersistent: persistent });
    }),
  );

  app.post(
    '/api/auth/logout',
    asyncRoute(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[COOKIE_NAME];
      if (token) {
        await store.deleteSession(token);
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/auth/me',
    asyncRoute(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const session = await store.getSessionByToken(cookies[COOKIE_NAME]);
      if (!session) {
        res.json({ user: null, sessionPersistent: false });
        return;
      }
      res.json({ user: sanitizeUser(session.user), sessionPersistent: session.isPersistent });
    }),
  );

  // --- PROFILE & ONBOARDING ---
  app.post(
    '/api/profile/update',
    requireAuth,
    asyncRoute(async (req, res) => {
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
        if (await store.isUsernameTaken(username, authUser.id)) {
          res.status(409).json({ error: 'Bu istifadəçi adı artıq istifadə olunur' });
          return;
        }
        nextUsername = username;
      }

      const vKey = await store.getVaultKey();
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
        nextPassEnc = encryptVaultPassword(password, vKey);
      }

      let nextPhone = authUser.phone;
      let nextCanChangePhone = authUser.can_change_phone;
      if (typeof phone === 'string' && phone !== authUser.phone) {
        if (authUser.role !== 'admin' && !authUser.can_change_phone) {
          res
            .status(403)
            .json({ error: 'Nömrəni dəyişdirmək üçün MR ROBLOX CHAT-dən icazə almalısınız' });
          return;
        }
        if (!phone || hasWhitespace(phone)) {
          res.status(400).json({
            error: 'Əlaqə nömrəsi boş ola bilməz və boşluq ehtiva edə bilməz',
          });
          return;
        }
        nextPhone = phone;
        if (authUser.role !== 'admin') {
          nextCanChangePhone = 0;
        }
      }

      const nextAvatar =
        avatarUrl === null
          ? null
          : isValidMediaUrl(avatarUrl)
            ? avatarUrl
            : authUser.avatar_url;
      const nextThemeMode =
        themeMode === 'light' || themeMode === 'dark' ? themeMode : authUser.theme_mode;

      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(authUser.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }

      let nextMsgTheme = authUser.active_msg_theme;
      if (
        typeof activeMsgTheme === 'string' &&
        ALL_MSG_THEME_IDS.includes(activeMsgTheme as AllowedMsgTheme)
      ) {
        if (activeMsgTheme === 'none' || unlocked.includes(activeMsgTheme)) {
          nextMsgTheme = activeMsgTheme as AllowedMsgTheme;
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

      const updated = await store.updateUser(authUser.id, {
        username: nextUsername,
        password_hash: nextPassHash,
        password_enc: nextPassEnc,
        phone: nextPhone,
        can_change_phone: nextCanChangePhone,
        avatar_url: nextAvatar,
        theme_mode: nextThemeMode,
        active_msg_theme: nextMsgTheme,
        first_login_completed: nextOnboarding,
      });

      await broadcastDirectoryUpdate();
      await realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitizeUser(updated) });
      res.json({ user: sanitizeUser(updated) });
    }),
  );

  app.post(
    '/api/profile/request-phone-change',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (authUser.can_change_phone || authUser.role === 'admin') {
        res.json({ alreadyAllowed: true });
        return;
      }

      if (await store.hasPendingPhoneRequest(authUser.id)) {
        res.status(409).json({ error: 'Artıq gözləyən icazə istəyiniz mövcuddur' });
        return;
      }

      const reqId = `preq-${crypto.randomUUID()}`;
      const now = Date.now();
      await store.createPhoneRequest(reqId, authUser.id, now);

      const admins = await store.getAdmins();
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = 'Nömrə dəyişdirmə istəyi';
        const body = `${authUser.username} əlaqə nömrəsini dəyişdirmək üçün icazə istəyir.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'phone_request',
          is_read: 0,
          created_at: now,
        });

        await realtime.sendToUser(adm.id, {
          type: 'admin:phone-request',
          request: {
            id: reqId,
            userId: authUser.id,
            username: authUser.username,
            phone: authUser.phone,
            status: 'pending',
            createdAt: now,
          },
          notification: {
            id: notifId,
            title,
            body,
            type: 'phone_request',
            isRead: false,
            createdAt: now,
          },
        });
      }

      res.json({ ok: true, requestId: reqId });
    }),
  );

  // --- MEDIA UPLOAD (Signed Supabase Upload + Fallback Direct Buffer Upload) ---
  app.post(
    '/api/upload/sign',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { mimeType } = req.body ?? {};
      const baseMime = (typeof mimeType === 'string' ? mimeType : '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = MIME_EXT_MAP[baseMime];
      if (!ext) {
        res.status(400).json({ error: 'Dəstəklənməyən fayl formatı' });
        return;
      }
      if (!store.createSignedUploadUrl) {
        res.json({ mode: 'multipart' });
        return;
      }
      const filename = `${crypto.randomUUID()}${ext}`;
      const signed = await store.createSignedUploadUrl(filename, baseMime);
      let mediaType: 'image' | 'video' | 'audio' = 'image';
      if (baseMime.startsWith('video/')) mediaType = 'video';
      else if (baseMime.startsWith('audio/')) mediaType = 'audio';
      res.json({
        mode: 'supabase-signed',
        ...signed,
        mediaType,
        mimeType: baseMime,
      });
    }),
  );

  app.post(
    '/api/upload',
    requireAuth,
    upload.single('file'),
    asyncRoute(async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Fayl yüklənmədi' });
        return;
      }
      const baseMime = (req.file.mimetype || '').split(';')[0].trim().toLowerCase();
      const ext = MIME_EXT_MAP[baseMime] || '.bin';
      const filename = `${crypto.randomUUID()}${ext}`;
      const url = await store.saveUploadedBuffer(filename, req.file.buffer, baseMime);

      let mediaType: 'image' | 'video' | 'audio' = 'image';
      if (baseMime.startsWith('video/')) mediaType = 'video';
      else if (baseMime.startsWith('audio/')) mediaType = 'audio';

      res.json({
        url,
        mediaType,
        mimeType: baseMime,
      });
    }),
  );

  // --- CHAT BOOTSTRAP & MESSAGES ---
  app.get(
    '/api/chat/bootstrap',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const allUsers = (await store.getAllUsers()).map(getPublicUser);
      const groups = await store.getGroupsForUser(authUser.id);

      const accessibleRooms: string[] = [];
      for (const u of allUsers) {
        if (u.id !== authUser.id) {
          accessibleRooms.push(makeDmRoomKey(authUser.id, u.id));
        }
      }
      for (const g of groups) {
        accessibleRooms.push(`group:${g.id}`);
      }

      const lastRows = await store.getLastMessagesForRooms(accessibleRooms);
      const lastMessages: Record<string, unknown> = {};
      for (const [rKey, last] of Object.entries(lastRows)) {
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

      const notifications = await store.getNotifications(authUser.id, 40);
      const pendingPhoneRequest = await store.hasPendingPhoneRequest(authUser.id);
      const adminPendingRequestsCount =
        authUser.role === 'admin' ? await store.countPendingPhoneRequests() : 0;

      res.json({
        me: sanitizeUser(authUser),
        users: allUsers,
        groups,
        lastMessages,
        onlineUserIds: realtime.getOnlineUserIds(),
        notifications: notifications.map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          type: n.type,
          isRead: Boolean(n.is_read),
          createdAt: n.created_at,
        })),
        pendingPhoneRequest,
        adminPendingRequestsCount,
      });
    }),
  );

  app.get(
    '/api/chat/messages',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const roomKey = typeof req.query.roomKey === 'string' ? req.query.roomKey : '';
      if (!roomKey || !(await store.canAccessRoom(authUser.id, roomKey))) {
        res.status(403).json({ error: 'Bu söhbət otağına giriş icazəniz yoxdur' });
        return;
      }
      const rows = await store.getMessages(roomKey, 500);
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
    }),
  );

  app.post(
    '/api/chat/messages',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { roomKey, type, content, mediaUrl } = req.body ?? {};
      if (typeof roomKey !== 'string' || !(await store.canAccessRoom(authUser.id, roomKey))) {
        res.status(403).json({ error: 'Bu otağa mesaj göndərmək icazəniz yoxdur' });
        return;
      }
      const validTypes = ['text', 'image', 'video', 'audio'];
      const msgType = validTypes.includes(type) ? type : 'text';
      const textContent = typeof content === 'string' ? content.trim() : '';
      const safeMediaUrl = isValidMediaUrl(mediaUrl) ? mediaUrl : null;

      if (msgType === 'text' && !textContent) {
        res.status(400).json({ error: 'Boş mesaj göndərilə bilməz' });
        return;
      }
      if (msgType !== 'text' && !safeMediaUrl) {
        res.status(400).json({ error: 'Media faylı tapılmadı' });
        return;
      }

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
      await store.insertMessage({
        id: msgId,
        room_key: roomKey,
        sender_id: authUser.id,
        type: msgType,
        content: textContent,
        media_url: safeMediaUrl,
        msg_theme: activeTheme,
        created_at: createdAt,
      });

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

      const participants = await store.getRoomParticipantIds(roomKey);
      await realtime.sendToUsers(participants, { type: 'chat:message', message: payload });

      res.json({ message: payload });
    }),
  );

  app.delete(
    '/api/chat/messages/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const msgId = req.params.id;
      const msg = await store.getMessageById(msgId);

      if (!msg) {
        res.status(404).json({ error: 'Mesaj tapılmadı' });
        return;
      }
      if (!(await store.canAccessRoom(authUser.id, msg.room_key))) {
        res.status(403).json({ error: 'Bu söhbətə giriş icazəniz yoxdur' });
        return;
      }
      if (msg.sender_id !== authUser.id && authUser.role !== 'admin') {
        res.status(403).json({
          error: 'Yalnız öz mesajınızı və ya admin olaraq mesajları silə bilərsiniz',
        });
        return;
      }

      await store.deleteMessage(msgId);
      if (msg.media_url) {
        await store.deleteStoredMedia(msg.media_url);
      }

      const nextLast = await store.getLastMessageForRoom(msg.room_key);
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

      const participants = await store.getRoomParticipantIds(msg.room_key);
      await realtime.sendToUsers(participants, {
        type: 'chat:message-deleted',
        roomKey: msg.room_key,
        messageId: msg.id,
        nextLastMessage: nextLastPayload,
      });

      res.json({
        ok: true,
        messageId: msg.id,
        roomKey: msg.room_key,
        nextLastMessage: nextLastPayload,
      });
    }),
  );

  app.post(
    '/api/notifications/read',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      await store.markNotificationsRead(authUser.id);
      res.json({ ok: true });
    }),
  );

  // --- ADMIN (İDARƏ) ROUTES ---
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireAdmin,
    asyncRoute(async (_req, res) => {
      const vKey = await store.getVaultKey();
      const usersRaw = await store.getAllUsers();
      const users = usersRaw.map((u) => ({
        ...sanitizeUser(u),
        passwordPlain: decryptVaultPassword(u.password_enc, vKey),
      }));
      const groups = await store.getAllGroups();
      const phoneRequests = await store.getAllPhoneRequestsWithUsers();
      const activeCalls = realtime.getActiveCallsSnapshot
        ? realtime.getActiveCallsSnapshot(usersRaw, groups)
        : [];

      res.json({
        users,
        groups,
        activeCalls,
        phoneRequests,
      });
    }),
  );

  app.post(
    '/api/admin/calls/kick',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { targetUserId, kind, groupId } = req.body ?? {};
      if (typeof targetUserId !== 'string' || !targetUserId) {
        res.status(400).json({ error: 'İstifadəçi seçilməyib' });
        return;
      }
      if (realtime.kickFromCall) {
        await realtime.kickFromCall(
          authUser.username,
          targetUserId,
          kind === 'group' ? 'group' : 'direct',
          typeof groupId === 'string' ? groupId : undefined,
        );
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/admin/calls/control',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { targetUserId, action, kind, groupId } = req.body ?? {};
      if (typeof targetUserId !== 'string' || !targetUserId) {
        res.status(400).json({ error: 'İstifadəçi seçilməyib' });
        return;
      }
      const validActions = ['mute', 'unmute', 'video-off', 'video-on'];
      if (typeof action !== 'string' || !validActions.includes(action)) {
        res.status(400).json({ error: 'Yanlış əməliyyat' });
        return;
      }
      if (realtime.controlCallParticipant) {
        await realtime.controlCallParticipant(
          authUser.username,
          targetUserId,
          action as 'mute' | 'unmute' | 'video-off' | 'video-on',
          kind === 'group' ? 'group' : 'direct',
          typeof groupId === 'string' ? groupId : undefined,
        );
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/calls/leave',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { directPeerId, groupId } = req.body ?? {};
      if (typeof directPeerId === 'string' && directPeerId) {
        await realtime.sendToUser(directPeerId, {
          type: 'call:end',
          fromUserId: authUser.id,
          targetUserId: directPeerId,
        });
      }
      if (typeof groupId === 'string' && groupId) {
        const members = await store.getRoomParticipantIds(`group:${groupId}`);
        await realtime.sendToUsers(members, {
          type: 'voice:group-leave',
          groupId,
          fromUserId: authUser.id,
        });
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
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
      if (
        hasWhitespace(username) ||
        hasWhitespace(password) ||
        (safePhone && hasWhitespace(safePhone))
      ) {
        res.status(400).json({
          error: 'İstifadəçi adı, şifrə və telefon nömrəsində boşluq (SPACE) ola bilməz',
        });
        return;
      }
      if (password.length < 4) {
        res.status(400).json({ error: 'Şifrə minimum 4 simvol olmalıdır' });
        return;
      }
      if (await store.isUsernameTaken(username)) {
        res.status(409).json({ error: 'Bu istifadəçi adı artıq mövcuddur' });
        return;
      }

      const safeThemes = Array.isArray(unlockedThemes)
        ? unlockedThemes.filter((t) => LOCKED_MSG_THEME_IDS.includes(t as AllowedMsgTheme))
        : [];
      const safeRole = role === 'admin' ? 'admin' : 'user';
      const userId = `user-${crypto.randomUUID()}`;
      const vKey = await store.getVaultKey();

      const created = await store.createUser({
        id: userId,
        username,
        password_hash: hashPassword(password),
        password_enc: encryptVaultPassword(password, vKey),
        phone: safePhone,
        role: safeRole,
        avatar_url: isValidMediaUrl(avatarUrl) ? avatarUrl : null,
        theme_mode: 'dark',
        unlocked_themes: JSON.stringify(safeThemes),
        active_msg_theme: 'none',
        first_login_completed: 0,
        can_change_phone: safeRole === 'admin' ? 1 : 0,
        created_at: Date.now(),
      });

      await broadcastDirectoryUpdate();
      res.json({
        user: {
          ...sanitizeUser(created),
          passwordPlain: password,
        },
      });
    }),
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const target = await store.getUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }

      const { username, password, phone, unlockedThemes, activeMsgTheme, canChangePhone } =
        req.body ?? {};
      let nextUsername = target.username;
      if (typeof username === 'string' && username.length > 0 && username !== target.username) {
        if (hasWhitespace(username)) {
          res.status(400).json({ error: 'İstifadəçi adında boşluq ola bilməz' });
          return;
        }
        if (await store.isUsernameTaken(username, targetId)) {
          res.status(409).json({ error: 'Bu istifadəçi adı artıq tutulub' });
          return;
        }
        nextUsername = username;
      }

      const vKey = await store.getVaultKey();
      let nextPassHash = target.password_hash;
      let nextPassEnc = target.password_enc;
      if (typeof password === 'string' && password.length > 0) {
        if (hasWhitespace(password)) {
          res.status(400).json({ error: 'Şifrədə boşluq ola bilməz' });
          return;
        }
        nextPassHash = hashPassword(password);
        nextPassEnc = encryptVaultPassword(password, vKey);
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
        ? Array.from(
            new Set(
              unlockedThemes.filter((t) => LOCKED_MSG_THEME_IDS.includes(t as AllowedMsgTheme)),
            ),
          )
        : currentUnlocked;

      let nextActiveTheme = target.active_msg_theme;
      if (
        typeof activeMsgTheme === 'string' &&
        ALL_MSG_THEME_IDS.includes(activeMsgTheme as AllowedMsgTheme)
      ) {
        nextActiveTheme = (
          activeMsgTheme === 'none' || nextUnlocked.includes(activeMsgTheme)
            ? activeMsgTheme
            : 'none'
        ) as AllowedMsgTheme;
      } else if (nextActiveTheme !== 'none' && !nextUnlocked.includes(nextActiveTheme)) {
        nextActiveTheme = 'none';
      }

      const nextCanChangePhone =
        typeof canChangePhone === 'boolean' ? (canChangePhone ? 1 : 0) : target.can_change_phone;

      const updated = await store.updateUser(targetId, {
        username: nextUsername,
        password_hash: nextPassHash,
        password_enc: nextPassEnc,
        phone: nextPhone,
        unlocked_themes: JSON.stringify(nextUnlocked),
        active_msg_theme: nextActiveTheme,
        can_change_phone: nextCanChangePhone,
      });

      await broadcastDirectoryUpdate();
      await realtime.sendToUser(targetId, { type: 'me:updated', user: sanitizeUser(updated) });

      res.json({
        user: {
          ...sanitizeUser(updated),
          passwordPlain: decryptVaultPassword(updated.password_enc, vKey),
        },
      });
    }),
  );

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const targetId = req.params.id;
      if (targetId === authUser.id) {
        res.status(400).json({ error: 'Öz admin hesabınızı silə bilməzsiniz' });
        return;
      }
      await store.deleteUser(targetId);
      await broadcastDirectoryUpdate();
      await realtime.sendToUser(targetId, { type: 'auth:kicked' });
      res.json({ ok: true });
    }),
  );

  // --- ADMIN GROUP MANAGEMENT ---
  app.post(
    '/api/admin/groups',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { name, avatarUrl, memberIds } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Qrup adı tələb olunur' });
        return;
      }
      const groupId = `grp-${crypto.randomUUID()}`;
      const safeAvatar = isValidMediaUrl(avatarUrl)
        ? avatarUrl
        : '/src/assets/images/default_group_avatar_1796471596205.jpg';
      const membersSet = new Set<string>(
        Array.isArray(memberIds) ? memberIds.filter((x) => typeof x === 'string') : [],
      );
      membersSet.add(authUser.id);

      const groupObj = await store.createGroup({
        id: groupId,
        name: name.trim(),
        avatarUrl: safeAvatar,
        createdBy: authUser.id,
        createdAt: Date.now(),
        memberIds: Array.from(membersSet),
      });

      await realtime.sendToUsers(groupObj.memberIds, { type: 'group:upsert', group: groupObj });
      res.json({ group: groupObj });
    }),
  );

  app.patch(
    '/api/admin/groups/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }

      const { name, avatarUrl, memberIds } = req.body ?? {};
      const nextName = typeof name === 'string' && name.trim() ? name.trim() : existing.name;
      const nextAvatar = isValidMediaUrl(avatarUrl) ? avatarUrl : existing.avatarUrl;

      let nextMembers = existing.memberIds;
      if (Array.isArray(memberIds)) {
        const s = new Set<string>(memberIds.filter((x) => typeof x === 'string'));
        s.add(existing.createdBy);
        nextMembers = Array.from(s);
      }

      const groupObj = await store.updateGroup(groupId, {
        name: nextName,
        avatarUrl: nextAvatar,
        memberIds: Array.isArray(memberIds) ? nextMembers : undefined,
      });

      const removedMembers = existing.memberIds.filter((id) => !nextMembers.includes(id));
      await realtime.sendToUsers(nextMembers, { type: 'group:upsert', group: groupObj });
      if (removedMembers.length > 0) {
        await realtime.sendToUsers(removedMembers, { type: 'group:removed', groupId });
      }
      res.json({ group: groupObj });
    }),
  );

  app.delete(
    '/api/admin/groups/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      const members = existing?.memberIds || [];
      await store.deleteGroup(groupId);
      await realtime.sendToUsers(members, { type: 'group:removed', groupId });
      res.json({ ok: true });
    }),
  );

  // --- ADMIN RESOLVE PHONE CHANGE REQUEST ---
  app.post(
    '/api/admin/phone-requests/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const reqId = req.params.id;
      const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
      const pr = await store.getPhoneRequestById(reqId);
      if (!pr) {
        res.status(404).json({ error: 'İstək tapılmadı' });
        return;
      }

      const now = Date.now();
      await store.resolvePhoneRequest(reqId, decision, now);
      if (decision === 'approved') {
        await store.updateUser(pr.user_id, { can_change_phone: 1 });
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved' ? 'MR ROBLOX CHAT icazə verdi' : 'MR ROBLOX CHAT istəyi rədd etdi';
      const body =
        decision === 'approved'
          ? 'Əlaqə nömrənizi dəyişdirmək üçün icazəniz təsdiqləndi. Profil ayarlarından nömrənizi yeniləyə bilərsiniz.'
          : 'Təəssüf ki, əlaqə nömrəsi dəyişdirmə istəyiniz qəbul edilmədi.';

      await store.createNotification({
        id: notifId,
        user_id: pr.user_id,
        title,
        body,
        type: `phone_${decision}`,
        is_read: 0,
        created_at: now,
      });

      const updatedUser = await store.getUserById(pr.user_id);
      if (updatedUser) {
        await realtime.sendToUser(pr.user_id, {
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
      }

      res.json({ ok: true, decision });
    }),
  );

  // Express JSON error handler
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const message = err instanceof Error ? err.message : 'Server xətası baş verdi';
      res.status(500).json({ error: message });
    },
  );

  return app;
}

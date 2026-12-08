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
  COLOR_MSG_THEME_IDS,
  DbUser,
  GAMING_MSG_THEME_IDS,
  GAMING_THEME_CATALOG,
  GamingMsgTheme,
  getNextPlanPriceInfo,
  getPublicUser,
  getUserPlusTier,
  isUserPlusActive,
  LOCKED_MSG_THEME_IDS,
  makeDmRoomKey,
  PLUS_DURATION_MS,
  PLUS_INTRO_MONTHS,
  PLUS_INTRO_PRICE_AZN,
  PLUS_ONLY_MSG_THEME_IDS,
  PLUS_REGULAR_PRICE_AZN,
  PlusPaymentMethod,
  PlusPlan,
  RealtimeEmitter,
  resolveUserBadges,
  RoScrollAccountRow,
  RoScrollCommentRow,
  RoScrollPostRow,
  sanitizeBadgeList,
  sanitizeUser,
  ThemeRequestRecord,
  ULTRAPLUS_INTRO_PRICE_AZN,
  ULTRAPLUS_REGULAR_PRICE_AZN,
  UserPlusRecord,
} from './store.ts';
import { sendPushToUsers } from './push.ts';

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
  if (
    url.startsWith('/uploads/') ||
    url.startsWith('/src/assets/images/') ||
    url.startsWith('/assets/')
  ) {
    return true;
  }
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

  const foregroundActiveAtMap = new Map<string, number>();
  const foregroundHiddenAtMap = new Map<string, number>();

  function markUserForeground(userId: string, isForeground: boolean, ts = Date.now()) {
    if (isForeground) {
      foregroundActiveAtMap.set(userId, ts);
      foregroundHiddenAtMap.delete(userId);
    } else {
      foregroundActiveAtMap.delete(userId);
      foregroundHiddenAtMap.set(userId, ts);
    }
  }

  function isUserActiveOnSite(userId: string, now = Date.now()): boolean {
    const hiddenAt = foregroundHiddenAtMap.get(userId) || 0;
    const fgAt = foregroundActiveAtMap.get(userId) || 0;
    if (hiddenAt > fgAt && now - hiddenAt < 180_000) {
      return false;
    }
    if (fgAt > 0 && now - fgAt < 75_000) {
      return true;
    }
    if (realtime.getOnlineUserIds().includes(userId)) {
      return true;
    }
    return false;
  }

  async function broadcastDirectoryUpdate() {
    const [rawUsers, badgesMap, plusMap, lastSeenMap] = await Promise.all([
      store.getAllUsers(),
      store.getUserBadgesMap(),
      store.getUserPlusMap(),
      store.getUserLastSeenMap(),
    ]);
    const allUsers = rawUsers.map((u) => getPublicUser(u, badgesMap, plusMap, lastSeenMap));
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
      const loginNow = Date.now();
      markUserForeground(matchedUser.id, true, loginNow);
      const [prevLastSeenMap, existingReadMap] = await Promise.all([
        store.getUserLastSeenMap(),
        store.getRoomReadMap(matchedUser.id),
      ]);
      if (typeof existingReadMap.__baseline__ !== 'number') {
        const prevSeen = prevLastSeenMap[matchedUser.id] || 0;
        const baseline = prevSeen > 0 ? prevSeen : matchedUser.created_at || 0;
        await store.markRoomRead(matchedUser.id, '__baseline__', baseline);
      }
      const [badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.updateUserLastSeen(matchedUser.id, loginNow),
      ]);
      res.json({
        user: sanitizeUser(matchedUser, badgesMap, plusMap, lastSeenMap),
        sessionPersistent: persistent,
      });
    }),
  );

  app.post(
    '/api/auth/logout',
    asyncRoute(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[COOKIE_NAME];
      if (token) {
        const sess = await store.getSessionByToken(token).catch(() => null);
        if (sess) {
          markUserForeground(sess.user.id, false, Date.now());
        }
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
      const [badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      res.json({
        user: sanitizeUser(session.user, badgesMap, plusMap, lastSeenMap),
        sessionPersistent: session.isPersistent,
      });
    }),
  );

  app.post(
    '/api/presence/heartbeat',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const now = Date.now();
      const isForeground = req.body?.foreground !== false;
      markUserForeground(authUser.id, isForeground, now);
      await store.updateUserLastSeen(authUser.id, now);
      await realtime.broadcastAll({
        type: 'presence:last-seen',
        userId: authUser.id,
        lastSeenAt: now,
      });
      res.json({ ok: true, lastSeenAt: now, foreground: isForeground });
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
            .json({ error: 'Nömrəni dəyişdirmək üçün HiChat Admin-dən icazə almalısınız' });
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

      const plusMapBefore = await store.getUserPlusMap();
      const userPlusTier = getUserPlusTier(plusMapBefore[authUser.id]);
      const userHasPlus = userPlusTier !== 'none';
      const userHasUltraPlus = userPlusTier === 'ultraplus';

      let nextMsgTheme = authUser.active_msg_theme;
      if (
        typeof activeMsgTheme === 'string' &&
        ALL_MSG_THEME_IDS.includes(activeMsgTheme as AllowedMsgTheme)
      ) {
        const requestedTheme = activeMsgTheme as AllowedMsgTheme;
        if (requestedTheme === 'none') {
          nextMsgTheme = 'none';
        } else if (GAMING_MSG_THEME_IDS.includes(requestedTheme as GamingMsgTheme)) {
          if (unlocked.includes(requestedTheme)) {
            nextMsgTheme = requestedTheme;
          } else {
            res.status(403).json({ error: 'Bu mesaj teması sizin üçün kilidlidir' });
            return;
          }
        } else if (userHasUltraPlus) {
          unlocked = Array.from(new Set([...unlocked, ...COLOR_MSG_THEME_IDS]));
          nextMsgTheme = requestedTheme;
        } else if (PLUS_ONLY_MSG_THEME_IDS.includes(requestedTheme)) {
          if (!userHasPlus) {
            res
              .status(403)
              .json({ error: 'Bu mesaj rəngini almaq üçün HiChat Plus üzvlüyü lazımdır' });
            return;
          }
          if (!unlocked.includes(requestedTheme)) {
            unlocked = [...unlocked, requestedTheme];
          }
          nextMsgTheme = requestedTheme;
        } else if (unlocked.includes(requestedTheme)) {
          nextMsgTheme = requestedTheme;
        } else {
          res.status(403).json({ error: 'Bu mesaj rəngi sizin üçün kilidlidir' });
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
        unlocked_themes: JSON.stringify(unlocked),
        active_msg_theme: nextMsgTheme,
        first_login_completed: nextOnboarding,
      });

      await broadcastDirectoryUpdate();
      const [badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      const sanitizedMe = sanitizeUser(updated, badgesMap, plusMap, lastSeenMap);
      await realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitizedMe });
      res.json({ user: sanitizedMe });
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
      const now = Date.now();
      markUserForeground(authUser.id, true, now);
      const prevLastSeenMap = await store.getUserLastSeenMap();
      const prevLastSeen = prevLastSeenMap[authUser.id] || 0;
      const lastSeenMap = await store.updateUserLastSeen(authUser.id, now);
      const [rawUsers, badgesMap, repliesMap, plusMap, plusReqs, themeReqs, readMap] =
        await Promise.all([
          store.getAllUsers(),
          store.getUserBadgesMap(),
          store.getMessageRepliesMap(),
          store.getUserPlusMap(),
          store.getPlusRequests(),
          store.getThemeRequests(),
          store.getRoomReadMap(authUser.id),
        ]);
      let fallbackBaseline = readMap.__baseline__;
      if (typeof fallbackBaseline !== 'number') {
        fallbackBaseline = prevLastSeen > 0 ? prevLastSeen : authUser.created_at || 0;
        await store.markRoomRead(authUser.id, '__baseline__', fallbackBaseline);
      }
      const allUsers = rawUsers.map((u) => getPublicUser(u, badgesMap, plusMap, lastSeenMap));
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

      const [lastRows, unreadByRoom] = await Promise.all([
        store.getLastMessagesForRooms(accessibleRooms),
        store.countUnreadForRooms(authUser.id, accessibleRooms, readMap, fallbackBaseline),
      ]);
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
          replyTo: repliesMap[last.id] || null,
        };
      }

      const notifications = await store.getNotifications(authUser.id, 40);
      const pendingPhoneRequest = await store.hasPendingPhoneRequest(authUser.id);
      const pendingPlusReqsCount = plusReqs.filter((r) => r.status === 'pending').length;
      const pendingThemeReqsCount = themeReqs.filter((r) => r.status === 'pending').length;
      const adminPendingRequestsCount =
        authUser.role === 'admin'
          ? (await store.countPendingPhoneRequests()) + pendingPlusReqsCount + pendingThemeReqsCount
          : 0;

      res.json({
        me: sanitizeUser(authUser, badgesMap, plusMap, lastSeenMap),
        users: allUsers,
        groups,
        lastMessages,
        unreadByRoom,
        onlineUserIds: realtime.getOnlineUserIds(),
        lastSeenByUser: lastSeenMap,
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

  app.post(
    '/api/chat/read',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const roomKey = typeof req.body?.roomKey === 'string' ? req.body.roomKey : '';
      if (!roomKey || !(await store.canAccessRoom(authUser.id, roomKey))) {
        res.status(403).json({ error: 'Bu söhbət otağına giriş icazəniz yoxdur' });
        return;
      }
      const readAt =
        typeof req.body?.readAt === 'number' && Number.isFinite(req.body.readAt)
          ? req.body.readAt
          : Date.now();
      await store.markRoomRead(authUser.id, roomKey, readAt);
      res.json({ ok: true, readAt });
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
      const [rows, repliesMap] = await Promise.all([
        store.getMessages(roomKey, 500),
        store.getMessageRepliesMap(),
      ]);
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
          replyTo: repliesMap[m.id] || null,
        })),
      });
    }),
  );

  app.post(
    '/api/chat/messages',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { roomKey, type, content, mediaUrl, replyTo } = req.body ?? {};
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
      const plusMap = await store.getUserPlusMap();
      const userPlusTier = getUserPlusTier(plusMap[authUser.id]);
      const userHasPlus = userPlusTier !== 'none';
      const userHasUltraPlus = userPlusTier === 'ultraplus';
      const curTheme = authUser.active_msg_theme;
      const isGamingTheme = GAMING_MSG_THEME_IDS.includes(curTheme as GamingMsgTheme);
      const canUseTheme =
        curTheme !== 'none' &&
        (isGamingTheme
          ? unlocked.includes(curTheme)
          : userHasUltraPlus ||
            (unlocked.includes(curTheme) &&
              (!PLUS_ONLY_MSG_THEME_IDS.includes(curTheme) || userHasPlus)));
      const activeTheme = canUseTheme ? curTheme : 'none';

      let cleanReplyTo: { messageId: string; senderName: string; snippet: string } | null = null;
      if (
        replyTo &&
        typeof replyTo === 'object' &&
        typeof replyTo.messageId === 'string' &&
        replyTo.messageId.trim()
      ) {
        const senderNameRaw =
          typeof replyTo.senderName === 'string' ? replyTo.senderName.trim() : 'İstifadəçi';
        const snippetRaw =
          typeof replyTo.snippet === 'string' ? replyTo.snippet.replace(/\s+/g, ' ') : '';
        cleanReplyTo = {
          messageId: replyTo.messageId.trim().slice(0, 120),
          senderName: (senderNameRaw || 'İstifadəçi').slice(0, 40),
          snippet: Array.from(snippetRaw).slice(0, 15).join(''),
        };
      }

      const msgId = `msg-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      markUserForeground(authUser.id, true, createdAt);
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

      if (cleanReplyTo) {
        await store.saveMessageReply(msgId, cleanReplyTo);
      }
      await store.markRoomRead(authUser.id, roomKey, createdAt).catch(() => {});

      const payload = {
        id: msgId,
        roomKey,
        senderId: authUser.id,
        type: msgType,
        content: textContent,
        mediaUrl: safeMediaUrl,
        msgTheme: activeTheme,
        createdAt,
        replyTo: cleanReplyTo,
      };

      const participants = await store.getRoomParticipantIds(roomKey);
      await realtime.sendToUsers(participants, { type: 'chat:message', message: payload });

      // Do not send Web Push notifications to recipients who are currently active on the site
      const offlinePushRecipients = participants.filter(
        (id) => id !== authUser.id && !isUserActiveOnSite(id, createdAt),
      );
      if (offlinePushRecipients.length > 0) {
        let groupId: string | undefined;
        let groupName: string | undefined;
        if (roomKey.startsWith('group:')) {
          groupId = roomKey.slice('group:'.length);
          const grp = await store.getGroupById(groupId);
          groupName = grp?.name || undefined;
        }
        await sendPushToUsers(store, offlinePushRecipients, {
          kind: 'message',
          roomKey,
          senderId: authUser.id,
          senderName: authUser.username,
          senderAvatarUrl: authUser.avatar_url,
          groupId,
          groupName,
          msgType: msgType as 'text' | 'image' | 'video' | 'audio',
          preview: textContent.slice(0, 120),
          mediaUrl: safeMediaUrl,
        }).catch(() => {});
      }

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
      await store.deleteMessageReply(msgId).catch(() => {});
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
      const [usersRaw, badgesMap, plusMap, lastSeenMap, plusRequests, themeRequests] =
        await Promise.all([
          store.getAllUsers(),
          store.getUserBadgesMap(),
          store.getUserPlusMap(),
          store.getUserLastSeenMap(),
          store.getPlusRequests(),
          store.getThemeRequests(),
        ]);
      const users = usersRaw.map((u) => ({
        ...sanitizeUser(u, badgesMap, plusMap, lastSeenMap),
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
        plusRequests,
        themeRequests,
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
        await store.deletePendingCallsForPair('direct', authUser.id, directPeerId).catch(() => {});
        await realtime.sendToUser(directPeerId, {
          type: 'call:end',
          fromUserId: authUser.id,
          targetUserId: directPeerId,
        });
      }
      if (typeof groupId === 'string' && groupId) {
        await store.deletePendingCallsForPair('group', authUser.id, undefined, groupId).catch(() => {});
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

  // --- WEB PUSH SUBSCRIPTIONS & CALL PUSH ALERTS ---
  app.get(
    '/api/push/vapid-public-key',
    requireAuth,
    asyncRoute(async (_req, res) => {
      const keys = await store.getOrCreateVapidKeys();
      res.json({ publicKey: keys.publicKey });
    }),
  );

  app.post(
    '/api/push/subscribe',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { endpoint, keys } = req.body ?? {};
      const p256dh = keys?.p256dh;
      const auth = keys?.auth;
      if (
        typeof endpoint !== 'string' ||
        !endpoint.startsWith('https://') ||
        typeof p256dh !== 'string' ||
        !p256dh ||
        typeof auth !== 'string' ||
        !auth
      ) {
        res.status(400).json({ error: 'Keçərsiz bildiriş abunəliyi məlumatı' });
        return;
      }

      await store.savePushSubscription({
        id: `psub-${crypto.randomUUID()}`,
        user_id: authUser.id,
        endpoint,
        p256dh,
        auth,
        user_agent: String(req.headers['user-agent'] || '').slice(0, 240),
        created_at: Date.now(),
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/push/unsubscribe',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { endpoint } = req.body ?? {};
      if (typeof endpoint === 'string' && endpoint) {
        await store.deletePushSubscriptionByEndpoint(endpoint);
      }
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/calls/pending',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const groups = await store.getGroupsForUser(authUser.id);
      const pending = await store.getPendingCallsForUser(
        authUser.id,
        groups.map((g) => g.id),
      );
      if (pending.length === 0) {
        res.json({ calls: [] });
        return;
      }

      const allUsers = await store.getAllUsers();
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const groupMap = new Map(groups.map((g) => [g.id, g]));

      const [badgesMap, plusMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
      ]);
      const calls = pending.map((c) => {
        const caller = userMap.get(c.caller_id);
        let offer: unknown = null;
        if (c.offer_json) {
          try {
            offer = JSON.parse(c.offer_json);
          } catch {
            offer = null;
          }
        }
        return {
          id: c.id,
          kind: c.kind,
          callerId: c.caller_id,
          caller: caller
            ? getPublicUser(caller, badgesMap, plusMap)
            : {
                id: c.caller_id,
                username: 'İstifadəçi',
                role: 'user',
                avatarUrl: null,
                activeMsgTheme: 'none',
                unlockedThemes: [],
                badges: [],
                isPlus: false,
                plusTier: 'none',
              },
          groupId: c.group_id,
          groupName: c.group_id ? groupMap.get(c.group_id)?.name || 'Qrup' : null,
          isVideo: Boolean(c.is_video),
          offer,
          createdAt: c.created_at,
        };
      });

      res.json({ calls });
    }),
  );

  app.post(
    '/api/calls/notify',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { kind, targetUserId, groupId, isVideo, action, offer } = req.body ?? {};
      const validActions = ['incoming', 'ended', 'answered', 'rejected'];
      const callAction = validActions.includes(action) ? action : 'incoming';
      const now = Date.now();

      if (kind === 'group' && typeof groupId === 'string' && groupId) {
        const roomKey = `group:${groupId}`;
        if (!(await store.canAccessRoom(authUser.id, roomKey))) {
          res.status(403).json({ error: 'Bu qrupa giriş icazəniz yoxdur' });
          return;
        }
        if (callAction === 'incoming') {
          await store
            .savePendingCall({
              id: `pcall-grp-${groupId}-${authUser.id}`,
              kind: 'group',
              caller_id: authUser.id,
              target_user_id: null,
              group_id: groupId,
              is_video: isVideo ? 1 : 0,
              offer_json: null,
              created_at: now,
              expires_at: now + 65_000,
            })
            .catch(() => {});
          const grp = await store.getGroupById(groupId);
          const members = (await store.getRoomParticipantIds(roomKey)).filter(
            (id) => id !== authUser.id,
          );
          await sendPushToUsers(store, members, {
            kind: 'call',
            roomKey,
            senderId: authUser.id,
            senderName: authUser.username,
            senderAvatarUrl: authUser.avatar_url,
            groupId,
            groupName: grp?.name || 'Qrup',
            isVideo: Boolean(isVideo),
            callAction: 'incoming',
          }).catch(() => {});
        } else {
          await store.deletePendingCallsForPair('group', authUser.id, undefined, groupId).catch(() => {});
          if (callAction === 'ended') {
            const grp = await store.getGroupById(groupId);
            const members = (await store.getRoomParticipantIds(roomKey)).filter(
              (id) => id !== authUser.id,
            );
            await sendPushToUsers(store, members, {
              kind: 'call',
              roomKey,
              senderId: authUser.id,
              senderName: authUser.username,
              senderAvatarUrl: authUser.avatar_url,
              groupId,
              groupName: grp?.name || 'Qrup',
              isVideo: Boolean(isVideo),
              callAction: 'ended',
            }).catch(() => {});
          }
        }
        res.json({ ok: true });
        return;
      }

      if (typeof targetUserId === 'string' && targetUserId && targetUserId !== authUser.id) {
        const roomKey = makeDmRoomKey(authUser.id, targetUserId);
        if (callAction === 'incoming') {
          await store
            .savePendingCall({
              id: `pcall-dm-${authUser.id}-${targetUserId}`,
              kind: 'direct',
              caller_id: authUser.id,
              target_user_id: targetUserId,
              group_id: null,
              is_video: isVideo ? 1 : 0,
              offer_json: offer ? JSON.stringify(offer) : null,
              created_at: now,
              expires_at: now + 65_000,
            })
            .catch(() => {});

          await sendPushToUsers(store, [targetUserId], {
            kind: 'call',
            roomKey,
            senderId: authUser.id,
            senderName: authUser.username,
            senderAvatarUrl: authUser.avatar_url,
            isVideo: Boolean(isVideo),
            callAction: 'incoming',
          }).catch(() => {});
        } else {
          await store.deletePendingCallsForPair('direct', authUser.id, targetUserId).catch(() => {});
          if (callAction === 'rejected') {
            await realtime.sendToUser(targetUserId, {
              type: 'call:reject',
              fromUserId: authUser.id,
              targetUserId,
              reason: 'Rədd edildi',
            });
          } else if (callAction === 'ended') {
            await sendPushToUsers(store, [targetUserId], {
              kind: 'call',
              roomKey,
              senderId: authUser.id,
              senderName: authUser.username,
              senderAvatarUrl: authUser.avatar_url,
              isVideo: Boolean(isVideo),
              callAction: 'ended',
            }).catch(() => {});
          }
        }
        res.json({ ok: true });
        return;
      }

      res.status(400).json({ error: 'Zəng hədəfi düzgün deyil' });
    }),
  );

  app.post(
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const { username, password, phone, avatarUrl, role, unlockedThemes, badges } = req.body ?? {};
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

      const cleanBadges = sanitizeBadgeList(badges);
      if (Array.isArray(badges)) {
        await store.setUserBadges(userId, cleanBadges);
      }

      const [badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      await broadcastDirectoryUpdate();
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        user: {
          ...sanitizeUser(created, badgesMap, plusMap, lastSeenMap),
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

      const {
        username,
        password,
        phone,
        unlockedThemes,
        activeMsgTheme,
        canChangePhone,
        badges,
      } = req.body ?? {};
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

      if (Array.isArray(badges)) {
        await store.setUserBadges(targetId, sanitizeBadgeList(badges));
      }

      const [badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      const sanitizedUpdated = sanitizeUser(updated, badgesMap, plusMap, lastSeenMap);
      await broadcastDirectoryUpdate();
      await realtime.sendToUser(targetId, { type: 'me:updated', user: sanitizedUpdated });
      await realtime.broadcastAll({ type: 'roscroll:updated' });

      res.json({
        user: {
          ...sanitizedUpdated,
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
        decision === 'approved' ? 'HiChat Admin icazə verdi' : 'HiChat Admin istəyi rədd etdi';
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

      const [updatedUser, badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserById(pr.user_id),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      if (updatedUser) {
        await realtime.sendToUser(pr.user_id, {
          type: 'phone:resolved',
          decision,
          user: sanitizeUser(updatedUser, badgesMap, plusMap, lastSeenMap),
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

  // --- ROSCROLL SOCIAL VIDEO PLATFORM ROUTES ---
  function normalizeRoHandle(raw: string): string {
    return raw.trim().replace(/^@+/, '').toLowerCase();
  }

  async function buildRoScrollSnapshot(viewerChatUserId: string) {
    const [accountsRaw, postsRaw, follows, likes, commentCounts, chatUsers, badgesMap, plusMap] =
      await Promise.all([
        store.getAllRoScrollAccounts(),
        store.getAllRoScrollPosts(),
        store.getAllRoScrollFollows(),
        store.getAllRoScrollLikes(),
        store.getAllRoScrollCommentCounts(),
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
      ]);

    const chatUserMap = new Map(chatUsers.map((u) => [u.id, u]));
    const getRoBadges = (chatUserId: string | null) => {
      if (!chatUserId) return [];
      const u = chatUserMap.get(chatUserId);
      if (u) return resolveUserBadges(u, badgesMap);
      return badgesMap[chatUserId] || [];
    };
    const getRoPlusTier = (chatUserId: string | null) => {
      if (!chatUserId) return 'none' as const;
      return getUserPlusTier(plusMap[chatUserId]);
    };
    const getRoIsPlus = (chatUserId: string | null) => getRoPlusTier(chatUserId) !== 'none';

    const myRaw = accountsRaw.find((a) => a.chat_user_id === viewerChatUserId) || null;
    const myAccountId = myRaw?.id || null;

    const realFollowersMap = new Map<string, number>();
    const followingCountMap = new Map<string, number>();
    const myFollowingSet = new Set<string>();
    for (const f of follows) {
      realFollowersMap.set(f.following_id, (realFollowersMap.get(f.following_id) || 0) + 1);
      followingCountMap.set(f.follower_id, (followingCountMap.get(f.follower_id) || 0) + 1);
      if (myAccountId && f.follower_id === myAccountId) {
        myFollowingSet.add(f.following_id);
      }
    }

    const realLikesPerPost = new Map<string, number>();
    const myLikedSet = new Set<string>();
    for (const l of likes) {
      realLikesPerPost.set(l.post_id, (realLikesPerPost.get(l.post_id) || 0) + 1);
      if (myAccountId && l.account_id === myAccountId) {
        myLikedSet.add(l.post_id);
      }
    }

    const totalLikesPerAccount = new Map<string, number>();
    const postsCountPerAccount = new Map<string, number>();
    for (const p of postsRaw) {
      const postLikes = Math.max(0, (realLikesPerPost.get(p.id) || 0) + (p.likes_boost || 0));
      totalLikesPerAccount.set(p.author_id, (totalLikesPerAccount.get(p.author_id) || 0) + postLikes);
      postsCountPerAccount.set(p.author_id, (postsCountPerAccount.get(p.author_id) || 0) + 1);
    }

    const accountById = new Map<string, RoScrollAccountRow>();
    for (const a of accountsRaw) accountById.set(a.id, a);

    const serializeAccount = (a: RoScrollAccountRow) => ({
      id: a.id,
      chatUserId: a.chat_user_id,
      handle: a.handle,
      displayName: a.display_name,
      avatarUrl: a.avatar_url,
      bio: a.bio || '',
      followersCount: Math.max(0, (realFollowersMap.get(a.id) || 0) + (a.follower_boost || 0)),
      followingCount: followingCountMap.get(a.id) || 0,
      totalLikesCount: totalLikesPerAccount.get(a.id) || 0,
      tutorialCompleted: Boolean(a.tutorial_completed),
      createdAt: a.created_at,
      badges: getRoBadges(a.chat_user_id),
      isPlus: getRoIsPlus(a.chat_user_id),
      plusTier: getRoPlusTier(a.chat_user_id),
    });

    const accounts = accountsRaw.map(serializeAccount);
    const posts = postsRaw.map((p: RoScrollPostRow) => {
      const author = accountById.get(p.author_id);
      return {
        id: p.id,
        authorId: p.author_id,
        authorHandle: author?.handle || 'istifadeci',
        authorDisplayName: author?.display_name || 'HiScroll İstifadəçisi',
        authorAvatarUrl: author?.avatar_url || null,
        authorChatUserId: author?.chat_user_id || null,
        authorBadges: getRoBadges(author?.chat_user_id || null),
        authorIsPlus: getRoIsPlus(author?.chat_user_id || null),
        authorPlusTier: getRoPlusTier(author?.chat_user_id || null),
        mediaType: p.media_type,
        mediaUrl: p.media_url,
        caption: p.caption || '',
        musicId: p.music_id || null,
        musicTitle: p.music_title || null,
        musicUrl: p.music_url || null,
        muteOriginalAudio: Boolean(p.mute_original_audio),
        likesCount: Math.max(0, (realLikesPerPost.get(p.id) || 0) + (p.likes_boost || 0)),
        commentsCount: commentCounts[p.id] || 0,
        viewsCount: Math.max(0, (p.real_views_count || 0) + (p.views_boost || 0)),
        likedByMe: myLikedSet.has(p.id),
        followedByMe: myFollowingSet.has(p.author_id),
        createdAt: p.created_at,
      };
    });

    return {
      myAccount: myRaw ? serializeAccount(myRaw) : null,
      accounts,
      posts,
      likedPostIds: Array.from(myLikedSet),
      followingAccountIds: Array.from(myFollowingSet),
      _meta: {
        realFollowersMap,
        realLikesPerPost,
        postsCountPerAccount,
      },
    };
  }

  async function buildAdminRoScrollOverview() {
    const vKey = await store.getVaultKey();
    const [accountsRaw, chatUsers, snap] = await Promise.all([
      store.getAllRoScrollAccounts(),
      store.getAllUsers(),
      buildRoScrollSnapshot('__admin__'),
    ]);
    const chatUserMap = new Map(chatUsers.map((u) => [u.id, u.username]));
    const accMap = new Map(snap.accounts.map((a) => [a.id, a]));

    const accounts = accountsRaw.map((raw) => {
      const ser = accMap.get(raw.id)!;
      return {
        ...ser,
        passwordPlain: decryptVaultPassword(raw.password_enc, vKey),
        linkedChatUsername: raw.chat_user_id ? chatUserMap.get(raw.chat_user_id) || null : null,
        postsCount: snap._meta.postsCountPerAccount.get(raw.id) || 0,
      };
    });

    return {
      accounts,
      posts: snap.posts,
    };
  }

  app.get(
    '/api/roscroll/bootstrap',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const snap = await buildRoScrollSnapshot(authUser.id);
      res.json({
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/account/register',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { displayName, handle, password, avatarUrl, bio } = req.body ?? {};
      if (typeof displayName !== 'string' || typeof handle !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Ad, takma ad və şifrə daxil edin' });
        return;
      }
      const cleanName = displayName.trim();
      const rawHandle = handle.trim().replace(/^@+/, '');
      if (!cleanName) {
        res.status(400).json({ error: 'Görünən ad daxil edin' });
        return;
      }
      if (!rawHandle || hasWhitespace(rawHandle) || hasWhitespace(password)) {
        res.status(400).json({ error: 'Takma ad və şifrədə boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanHandle = normalizeRoHandle(rawHandle);
      if (cleanHandle.length < 2) {
        res.status(400).json({ error: 'Takma ad minimum 2 simvol olmalıdır' });
        return;
      }
      if (password.length < 4) {
        res.status(400).json({ error: 'HiScroll şifrəsi minimum 4 simvol olmalıdır' });
        return;
      }
      if (await store.isRoScrollHandleTaken(cleanHandle)) {
        res.status(409).json({ error: 'Bu takma ad (@handle) artıq istifadə olunur' });
        return;
      }

      // Auto-unlink any previously linked RoScroll account on this chat user
      await store.unlinkRoScrollChatUser(authUser.id);
      const vKey = await store.getVaultKey();
      const safeBio = typeof bio === 'string' ? bio.trim().slice(0, 180) : '';
      const safeAvatar = isValidMediaUrl(avatarUrl) ? avatarUrl : null;

      await store.createRoScrollAccount({
        id: `rs-${crypto.randomUUID()}`,
        chat_user_id: authUser.id,
        handle: cleanHandle,
        display_name: cleanName.slice(0, 40),
        password_hash: hashPassword(password),
        password_enc: encryptVaultPassword(password, vKey),
        avatar_url: safeAvatar,
        bio: safeBio,
        follower_boost: 0,
        tutorial_completed: 1,
        created_at: Date.now(),
      });

      const snap = await buildRoScrollSnapshot(authUser.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/account/login',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { handle, password } = req.body ?? {};
      if (typeof handle !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Takma ad və şifrə daxil edin' });
        return;
      }
      const rawHandle = handle.trim().replace(/^@+/, '');
      if (!rawHandle || !password || hasWhitespace(rawHandle) || hasWhitespace(password)) {
        res.status(400).json({ error: 'Takma ad və şifrədə boşluq ola bilməz' });
        return;
      }
      const cleanHandle = normalizeRoHandle(rawHandle);
      const acc = await store.getRoScrollAccountByHandle(cleanHandle);
      if (!acc || !verifyPassword(password, acc.password_hash)) {
        res.status(401).json({ error: 'HiScroll takma adı və ya şifrəsi yanlışdır' });
        return;
      }

      await store.unlinkRoScrollChatUser(authUser.id);
      await store.updateRoScrollAccount(acc.id, {
        chat_user_id: authUser.id,
        tutorial_completed: 1,
      });

      const snap = await buildRoScrollSnapshot(authUser.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/account/logout',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      await store.unlinkRoScrollChatUser(authUser.id);
      const snap = await buildRoScrollSnapshot(authUser.id);
      res.json({
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/account/update',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(404).json({ error: 'HiScroll hesabınız tapılmadı' });
        return;
      }

      const { displayName, handle, password, avatarUrl, bio } = req.body ?? {};
      const patch: Partial<RoScrollAccountRow> = {};

      if (typeof displayName === 'string' && displayName.trim()) {
        patch.display_name = displayName.trim().slice(0, 40);
      }

      if (typeof handle === 'string' && handle.trim()) {
        const rawHandle = handle.trim().replace(/^@+/, '');
        if (hasWhitespace(rawHandle)) {
          res.status(400).json({ error: 'Takma adda boşluq ola bilməz' });
          return;
        }
        const cleanHandle = normalizeRoHandle(rawHandle);
        if (cleanHandle.length < 2) {
          res.status(400).json({ error: 'Takma ad minimum 2 simvol olmalıdır' });
          return;
        }
        if (cleanHandle !== myAcc.handle && (await store.isRoScrollHandleTaken(cleanHandle, myAcc.id))) {
          res.status(409).json({ error: 'Bu takma ad artıq tutulub' });
          return;
        }
        patch.handle = cleanHandle;
      }

      // RoScroll password update (completely independent of ROBLOX CHAT password)
      if (typeof password === 'string' && password.length > 0) {
        if (hasWhitespace(password)) {
          res.status(400).json({ error: 'Şifrədə boşluq ola bilməz' });
          return;
        }
        if (password.length < 4) {
          res.status(400).json({ error: 'Şifrə minimum 4 simvol olmalıdır' });
          return;
        }
        const vKey = await store.getVaultKey();
        patch.password_hash = hashPassword(password);
        patch.password_enc = encryptVaultPassword(password, vKey);
      }

      if (avatarUrl === null) {
        patch.avatar_url = null;
      } else if (isValidMediaUrl(avatarUrl)) {
        patch.avatar_url = avatarUrl;
      }

      if (typeof bio === 'string') {
        patch.bio = bio.trim().slice(0, 180);
      }

      await store.updateRoScrollAccount(myAcc.id, patch);
      const snap = await buildRoScrollSnapshot(authUser.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/posts',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Paylaşım etmək üçün əvvəlcə HiScroll hesabı yaradın' });
        return;
      }

      const { mediaType, mediaUrl, caption, musicId, musicTitle, musicUrl, muteOriginalAudio } =
        req.body ?? {};
      if (mediaType !== 'video' && mediaType !== 'image') {
        res.status(400).json({ error: 'Yalnız video və ya şəkil yükləmək olar' });
        return;
      }
      if (!isValidMediaUrl(mediaUrl)) {
        res.status(400).json({ error: 'Yüklənən media faylı tapılmadı' });
        return;
      }

      const safeMusicId = typeof musicId === 'string' && musicId.trim() ? musicId.trim() : null;
      const safeMusicTitle =
        typeof musicTitle === 'string' && musicTitle.trim() ? musicTitle.trim().slice(0, 80) : null;
      const safeMusicUrl = isValidMediaUrl(musicUrl) ? musicUrl : null;
      const safeCaption = typeof caption === 'string' ? caption.trim().slice(0, 300) : '';

      const postId = `rspost-${crypto.randomUUID()}`;
      await store.createRoScrollPost({
        id: postId,
        author_id: myAcc.id,
        media_type: mediaType,
        media_url: mediaUrl,
        caption: safeCaption,
        music_id: safeMusicId,
        music_title: safeMusicTitle,
        music_url: safeMusicUrl,
        mute_original_audio: muteOriginalAudio ? 1 : 0,
        real_views_count: 0,
        views_boost: 0,
        likes_boost: 0,
        created_at: Date.now(),
      });

      const snap = await buildRoScrollSnapshot(authUser.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        createdPostId: postId,
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.delete(
    '/api/roscroll/posts/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const post = await store.getRoScrollPostById(req.params.id);
      if (!post) {
        res.status(404).json({ error: 'Paylaşım tapılmadı' });
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      const isAuthor = Boolean(myAcc && post.author_id === myAcc.id);
      if (!isAuthor && authUser.role !== 'admin') {
        res.status(403).json({ error: 'Bu paylaşımı silməyə icazəniz yoxdur' });
        return;
      }

      if (post.media_url) await store.deleteStoredMedia(post.media_url);
      if (post.music_url) await store.deleteStoredMedia(post.music_url);
      await store.deleteRoScrollPost(post.id);

      const snap = await buildRoScrollSnapshot(authUser.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        ok: true,
        myAccount: snap.myAccount,
        accounts: snap.accounts,
        posts: snap.posts,
        likedPostIds: snap.likedPostIds,
        followingAccountIds: snap.followingAccountIds,
      });
    }),
  );

  app.post(
    '/api/roscroll/posts/:id/like',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Bəyənmək üçün əvvəlcə HiScroll hesabınıza daxil olun' });
        return;
      }
      const post = await store.getRoScrollPostById(req.params.id);
      if (!post) {
        res.status(404).json({ error: 'Video tapılmadı' });
        return;
      }
      const liked = await store.toggleRoScrollLike(post.id, myAcc.id);
      const likes = (await store.getAllRoScrollLikes()).filter((l) => l.post_id === post.id);
      const likesCount = Math.max(0, likes.length + (post.likes_boost || 0));
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({ ok: true, postId: post.id, liked, likesCount });
    }),
  );

  app.post(
    '/api/roscroll/posts/:id/view',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const post = await store.getRoScrollPostById(req.params.id);
      if (!post) {
        res.status(404).json({ error: 'Video tapılmadı' });
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      const authorAcc = await store.getRoScrollAccountById(post.author_id);

      // Creator NEVER counts a view on their own post
      if (
        (myAcc && post.author_id === myAcc.id) ||
        (authorAcc?.chat_user_id && authorAcc.chat_user_id === authUser.id)
      ) {
        res.json({
          counted: false,
          viewsCount: Math.max(0, (post.real_views_count || 0) + (post.views_boost || 0)),
        });
        return;
      }

      const viewerKey = myAcc ? myAcc.id : `chat:${authUser.id}`;
      const { counted, realViewsCount } = await store.recordRoScrollView(post.id, viewerKey);
      const viewsCount = Math.max(0, realViewsCount + (post.views_boost || 0));
      if (counted) {
        await realtime.broadcastAll({ type: 'roscroll:updated' });
      }
      res.json({ counted, viewsCount });
    }),
  );

  app.get(
    '/api/roscroll/posts/:id/comments',
    requireAuth,
    asyncRoute(async (req, res) => {
      const [commentsRaw, accountsRaw, chatUsers, badgesMap, plusMap] = await Promise.all([
        store.getRoScrollComments(req.params.id),
        store.getAllRoScrollAccounts(),
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
      ]);
      const accMap = new Map(accountsRaw.map((a) => [a.id, a]));
      const chatUserMap = new Map(chatUsers.map((u) => [u.id, u]));
      const comments = commentsRaw.map((c: RoScrollCommentRow) => {
        const a = accMap.get(c.author_id);
        const cu = a?.chat_user_id ? chatUserMap.get(a.chat_user_id) : undefined;
        return {
          id: c.id,
          postId: c.post_id,
          authorId: c.author_id,
          authorHandle: a?.handle || 'istifadeci',
          authorDisplayName: a?.display_name || 'HiScroll İstifadəçisi',
          authorAvatarUrl: a?.avatar_url || null,
          authorBadges: cu ? resolveUserBadges(cu, badgesMap) : [],
          authorIsPlus: cu ? isUserPlusActive(plusMap[cu.id]) : false,
          authorPlusTier: cu ? getUserPlusTier(plusMap[cu.id]) : 'none',
          content: c.content,
          createdAt: c.created_at,
        };
      });
      res.json({ comments });
    }),
  );

  app.post(
    '/api/roscroll/posts/:id/comments',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Yorum yazmaq üçün əvvəlcə HiScroll hesabınıza daxil olun' });
        return;
      }
      const post = await store.getRoScrollPostById(req.params.id);
      if (!post) {
        res.status(404).json({ error: 'Paylaşım tapılmadı' });
        return;
      }
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content) {
        res.status(400).json({ error: 'Yorum boş ola bilməz' });
        return;
      }
      const [created, badgesMap, plusMap] = await Promise.all([
        store.createRoScrollComment({
          id: `rscmt-${crypto.randomUUID()}`,
          post_id: post.id,
          author_id: myAcc.id,
          content: content.slice(0, 400),
          created_at: Date.now(),
        }),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
      ]);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({
        comment: {
          id: created.id,
          postId: created.post_id,
          authorId: created.author_id,
          authorHandle: myAcc.handle,
          authorDisplayName: myAcc.display_name,
          authorAvatarUrl: myAcc.avatar_url,
          authorBadges: resolveUserBadges(authUser, badgesMap),
          authorIsPlus: isUserPlusActive(plusMap[authUser.id]),
          authorPlusTier: getUserPlusTier(plusMap[authUser.id]),
          content: created.content,
          createdAt: created.created_at,
        },
      });
    }),
  );

  app.delete(
    '/api/roscroll/comments/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const c = await store.getRoScrollCommentById(req.params.id);
      if (!c) {
        res.status(404).json({ error: 'Yorum tapılmadı' });
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      const post = await store.getRoScrollPostById(c.post_id);
      const canDelete =
        authUser.role === 'admin' ||
        (myAcc && (c.author_id === myAcc.id || post?.author_id === myAcc.id));
      if (!canDelete) {
        res.status(403).json({ error: 'Bu yorumu silməyə icazəniz yoxdur' });
        return;
      }
      await store.deleteRoScrollComment(c.id);
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/roscroll/accounts/:id/follow',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Takib etmək üçün əvvəlcə HiScroll hesabınıza daxil olun' });
        return;
      }
      const targetAcc = await store.getRoScrollAccountById(req.params.id);
      if (!targetAcc) {
        res.status(404).json({ error: 'Hesab tapılmadı' });
        return;
      }
      if (targetAcc.id === myAcc.id || targetAcc.chat_user_id === authUser.id) {
        res.status(400).json({ error: 'Heç kim özü özünü takib edə bilməz' });
        return;
      }

      const following = await store.toggleRoScrollFollow(myAcc.id, targetAcc.id);
      const follows = await store.getAllRoScrollFollows();
      const realFollowers = follows.filter((f) => f.following_id === targetAcc.id).length;
      const followersCount = Math.max(0, realFollowers + (targetAcc.follower_boost || 0));
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({ ok: true, targetAccountId: targetAcc.id, following, followersCount });
    }),
  );

  // --- ADMIN ROSCROLL MANAGEMENT ---
  app.get(
    '/api/admin/roscroll/overview',
    requireAuth,
    requireAdmin,
    asyncRoute(async (_req, res) => {
      const overview = await buildAdminRoScrollOverview();
      res.json(overview);
    }),
  );

  app.post(
    '/api/admin/roscroll/boost-followers',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const { accountId, amount, mode } = req.body ?? {};
      const qty = Math.floor(Number(amount));
      if (typeof accountId !== 'string' || !accountId || !Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({ error: 'Hesab və düzgün say (minimum 1) daxil edin' });
        return;
      }
      const acc = await store.getRoScrollAccountById(accountId);
      if (!acc) {
        res.status(404).json({ error: 'HiScroll hesabı tapılmadı' });
        return;
      }
      const follows = await store.getAllRoScrollFollows();
      const realFollowers = follows.filter((f) => f.following_id === acc.id).length;
      const delta = mode === 'remove' ? -qty : qty;
      const nextBoost = Math.max(-realFollowers, (acc.follower_boost || 0) + delta);
      await store.updateRoScrollAccount(acc.id, { follower_boost: nextBoost });

      await realtime.broadcastAll({ type: 'roscroll:updated' });
      const overview = await buildAdminRoScrollOverview();
      res.json(overview);
    }),
  );

  app.post(
    '/api/admin/roscroll/boost-post',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const { postId, metric, amount, mode } = req.body ?? {};
      const qty = Math.floor(Number(amount));
      if (
        typeof postId !== 'string' ||
        !postId ||
        (metric !== 'views' && metric !== 'likes') ||
        !Number.isFinite(qty) ||
        qty <= 0
      ) {
        res.status(400).json({ error: 'Video, növ və düzgün say (minimum 1) seçin' });
        return;
      }
      const post = await store.getRoScrollPostById(postId);
      if (!post) {
        res.status(404).json({ error: 'Video/şəkil tapılmadı' });
        return;
      }

      const delta = mode === 'remove' ? -qty : qty;
      if (metric === 'views') {
        const nextViewsBoost = Math.max(-(post.real_views_count || 0), (post.views_boost || 0) + delta);
        await store.updateRoScrollPost(post.id, { views_boost: nextViewsBoost });
      } else {
        const likes = (await store.getAllRoScrollLikes()).filter((l) => l.post_id === post.id);
        const realLikes = likes.length;
        const nextLikesBoost = Math.max(-realLikes, (post.likes_boost || 0) + delta);
        await store.updateRoScrollPost(post.id, { likes_boost: nextLikesBoost });
      }

      await realtime.broadcastAll({ type: 'roscroll:updated' });
      const overview = await buildAdminRoScrollOverview();
      res.json(overview);
    }),
  );

  // --- HICHAT PLUS MEMBERSHIP & PAYMENTS ---
  async function grantPlusMonthsForUser(
    userId: string,
    monthsToAdd: number,
    provider: 'stripe' | 'manual' | 'admin',
    paidAzn: number,
    plan: PlusPlan = 'plus',
  ): Promise<UserPlusRecord> {
    const plusMap = await store.getUserPlusMap();
    const prev = plusMap[userId];
    const now = Date.now();
    const baseStart = prev && isUserPlusActive(prev, now) ? prev.expiresAt : now;
    const prevTier = getUserPlusTier(prev, now);
    const effectiveTier: PlusPlan =
      plan === 'ultraplus' || prevTier === 'ultraplus' ? 'ultraplus' : 'plus';
    const addCount = Math.max(1, monthsToAdd);
    const nextRec: UserPlusRecord = {
      active: true,
      tier: effectiveTier,
      startedAt: prev?.startedAt || now,
      expiresAt: baseStart + addCount * PLUS_DURATION_MS,
      monthsPurchased:
        (prev?.monthsPurchased || 0) + (plan === 'plus' ? addCount : 0),
      ultraMonthsPurchased:
        (prev?.ultraMonthsPurchased || 0) + (plan === 'ultraplus' ? addCount : 0),
      provider,
      lastPaidAzn: paidAzn,
      updatedAt: now,
    };
    await store.setUserPlus(userId, nextRec);

    // Auto-unlock Plus themes (or ALL color themes for UltraPlus)
    const u = await store.getUserById(userId);
    if (u) {
      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(u.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }
      const themesToGrant =
        effectiveTier === 'ultraplus' ? COLOR_MSG_THEME_IDS : PLUS_ONLY_MSG_THEME_IDS;
      const nextUnlocked = Array.from(new Set([...unlocked, ...themesToGrant]));
      if (nextUnlocked.length !== unlocked.length) {
        await store.updateUser(userId, { unlocked_themes: JSON.stringify(nextUnlocked) });
      }
    }
    return nextRec;
  }

  app.get(
    '/api/plus/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const [plusMap, plusRequests] = await Promise.all([
        store.getUserPlusMap(),
        store.getPlusRequests(),
      ]);
      const rec = plusMap[authUser.id] || null;
      const tier = getUserPlusTier(rec);
      const pricing = getNextPlanPriceInfo(rec, 'plus');
      const ultraPricing = getNextPlanPriceInfo(rec, 'ultraplus');
      const pendingReq = plusRequests.find(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      res.json({
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        active: tier !== 'none',
        tier,
        expiresAt: tier !== 'none' && rec ? rec.expiresAt : null,
        monthsPurchased: rec?.monthsPurchased || 0,
        ultraMonthsPurchased: rec?.ultraMonthsPurchased || 0,
        introPriceAzn: PLUS_INTRO_PRICE_AZN,
        regularPriceAzn: PLUS_REGULAR_PRICE_AZN,
        ultraIntroPriceAzn: ULTRAPLUS_INTRO_PRICE_AZN,
        ultraRegularPriceAzn: ULTRAPLUS_REGULAR_PRICE_AZN,
        introMonthsTotal: PLUS_INTRO_MONTHS,
        introMonthsRemaining: pricing.introMonthsRemaining,
        nextPriceAzn: pricing.priceAzn,
        isIntroPrice: pricing.isIntroPrice,
        ultraIntroMonthsRemaining: ultraPricing.introMonthsRemaining,
        ultraNextPriceAzn: ultraPricing.priceAzn,
        ultraIsIntroPrice: ultraPricing.isIntroPrice,
        pendingRequest: pendingReq || null,
      });
    }),
  );

  app.post(
    '/api/plus/unlock-theme',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const themeId = typeof req.body?.themeId === 'string' ? req.body.themeId : '';
      if (!COLOR_MSG_THEME_IDS.includes(themeId as AllowedMsgTheme)) {
        res.status(400).json({ error: 'Keçərli mesaj rəngi seçilməyib' });
        return;
      }
      const plusMap = await store.getUserPlusMap();
      const tier = getUserPlusTier(plusMap[authUser.id]);
      if (tier === 'none') {
        res.status(403).json({
          error: 'Bu mesaj rəngini almaq üçün əvvəlcə HiChat Plus və ya UltraPlus alın',
        });
        return;
      }
      if (tier === 'plus' && !PLUS_ONLY_MSG_THEME_IDS.includes(themeId as AllowedMsgTheme)) {
        res.status(403).json({
          error: 'Bütün mesaj rənglərini açmaq üçün UltraPlus lazımdır',
        });
        return;
      }
      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(authUser.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }
      const nextUnlocked = Array.from(new Set([...unlocked, themeId]));
      const updated = await store.updateUser(authUser.id, {
        unlocked_themes: JSON.stringify(nextUnlocked),
        active_msg_theme: themeId as AllowedMsgTheme,
      });
      const [badgesMap, lastSeenMap] = await Promise.all([
        store.getUserBadgesMap(),
        store.getUserLastSeenMap(),
      ]);
      const sanitized = sanitizeUser(updated, badgesMap, plusMap, lastSeenMap);
      await broadcastDirectoryUpdate();
      await realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized });
      res.json({ user: sanitized });
    }),
  );

  app.post(
    '/api/plus/checkout',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const plan: PlusPlan = req.body?.plan === 'ultraplus' ? 'ultraplus' : 'plus';
      const plusMap = await store.getUserPlusMap();
      const pricing = getNextPlanPriceInfo(plusMap[authUser.id], plan);
      const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();

      if (!stripeKey) {
        res.json({
          mode: 'manual',
          plan,
          priceAzn: pricing.priceAzn,
          isIntroPrice: pricing.isIntroPrice,
          introMonthsRemaining: pricing.introMonthsRemaining,
          nextMonthNumber: pricing.nextMonthNumber,
        });
        return;
      }

      const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
      const proto = isHttpsRequest(req) ? 'https' : 'http';
      const baseOrigin = `${proto}://${host}`;

      const form = new URLSearchParams();
      form.set('mode', 'payment');
      form.append('payment_method_types[]', 'card');
      form.set('client_reference_id', authUser.id);
      form.set('line_items[0][quantity]', '1');
      form.set('line_items[0][price_data][currency]', 'azn');
      form.set('line_items[0][price_data][unit_amount]', String(Math.round(pricing.priceAzn * 100)));
      form.set(
        'line_items[0][price_data][product_data][name]',
        `HiChat ${plan === 'ultraplus' ? 'UltraPlus' : 'Plus'} — 1 Aylıq (${pricing.isIntroPrice ? 'İlk 3 ay endirimli' : 'Standart'})`,
      );
      form.set('metadata[userId]', authUser.id);
      form.set('metadata[plan]', plan);
      form.set('metadata[priceAzn]', String(pricing.priceAzn));
      form.set('success_url', `${baseOrigin}/?plus_stripe_session={CHECKOUT_SESSION_ID}`);
      form.set('cancel_url', `${baseOrigin}/?plus_cancelled=1`);

      const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const stripeData = (await stripeResp.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!stripeResp.ok || !stripeData.url) {
        res.status(502).json({
          error: stripeData.error?.message || 'Stripe ödəniş səhifəsi açıla bilmədi',
        });
        return;
      }
      res.json({
        mode: 'stripe',
        plan,
        checkoutUrl: stripeData.url,
        priceAzn: pricing.priceAzn,
      });
    }),
  );

  app.post(
    '/api/plus/confirm-stripe',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
      if (!/^cs_(test|live)_[A-Za-z0-9_]+$/.test(sessionId)) {
        res.status(400).json({ error: 'Ödəniş sessiya kodu düzgün deyil' });
        return;
      }
      const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
      if (!stripeKey) {
        res.status(400).json({ error: 'Serverdə Stripe açarı təyin edilməyib' });
        return;
      }
      if (await store.isStripeSessionUsed(sessionId)) {
        const [freshUser, badgesMap, plusMap] = await Promise.all([
          store.getUserById(authUser.id),
          store.getUserBadgesMap(),
          store.getUserPlusMap(),
        ]);
        res.json({
          ok: true,
          alreadyProcessed: true,
          user: sanitizeUser(freshUser || authUser, badgesMap, plusMap),
        });
        return;
      }

      const verifyResp = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
          headers: { Authorization: `Bearer ${stripeKey}` },
        },
      );
      const sessionObj = (await verifyResp.json().catch(() => ({}))) as {
        payment_status?: string;
        client_reference_id?: string;
        amount_total?: number;
        metadata?: { plan?: string };
      };
      if (
        !verifyResp.ok ||
        sessionObj.payment_status !== 'paid' ||
        sessionObj.client_reference_id !== authUser.id
      ) {
        res.status(400).json({ error: 'Ödəniş təsdiqlənmədi' });
        return;
      }

      await store.markStripeSessionUsed(sessionId);
      const paidAzn = Number(((sessionObj.amount_total || 99) / 100).toFixed(2));
      const plan: PlusPlan = sessionObj.metadata?.plan === 'ultraplus' ? 'ultraplus' : 'plus';
      await grantPlusMonthsForUser(authUser.id, 1, 'stripe', paidAzn, plan);

      const [freshUser, badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserById(authUser.id),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      const sanitized = sanitizeUser(freshUser || authUser, badgesMap, plusMap, lastSeenMap);
      await broadcastDirectoryUpdate();
      await realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized });
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({ ok: true, user: sanitized });
    }),
  );

  app.post(
    '/api/plus/request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const existing = (await store.getPlusRequests()).find(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      if (existing) {
        res.status(409).json({
          error: 'Artıq yoxlamada olan abunəlik sifarişiniz var. Yoxlamadan sonra aktivləşdiriləcək.',
        });
        return;
      }

      const plan: PlusPlan = req.body?.plan === 'ultraplus' ? 'ultraplus' : 'plus';
      const paymentMethodRaw = req.body?.paymentMethod;
      if (paymentMethodRaw !== 'm10' && paymentMethodRaw !== 'card') {
        res.status(400).json({ error: 'Ödəniş üsulunu seçin (m10 və ya Bank kartı)' });
        return;
      }
      const paymentMethod: PlusPaymentMethod = paymentMethodRaw;
      const last4Raw = typeof req.body?.last4 === 'string' ? req.body.last4 : '';
      if (!/^\d{4}$/.test(last4Raw)) {
        res.status(400).json({
          error:
            paymentMethod === 'm10'
              ? 'Nömrənizin son 4 rəqəmini düzgün daxil edin (yalnız 4 rəqəm, boşluqsuz)'
              : 'Göndərən kartın son 4 rəqəmini düzgün daxil edin (yalnız 4 rəqəm, boşluqsuz)',
        });
        return;
      }

      const plusMap = await store.getUserPlusMap();
      const pricing = getNextPlanPriceInfo(plusMap[authUser.id], plan);
      const note =
        typeof req.body?.note === 'string' && req.body.note.trim()
          ? req.body.note.trim().slice(0, 140)
          : `${paymentMethod === 'm10' ? 'm10' : 'Bank kartı'} · Son 4 rəqəm: ${last4Raw}`;
      const now = Date.now();
      const reqRecord = {
        id: `plusreq-${crypto.randomUUID()}`,
        userId: authUser.id,
        username: authUser.username,
        plan,
        paymentMethod,
        last4: last4Raw,
        priceAzn: pricing.priceAzn,
        monthNumber: pricing.nextMonthNumber,
        note,
        status: 'pending' as const,
        createdAt: now,
        resolvedAt: null,
      };
      await store.createPlusRequest(reqRecord);

      const admins = await store.getAdmins();
      const planLabel = plan === 'ultraplus' ? 'UltraPlus' : 'Plus';
      const methodLabel = paymentMethod === 'm10' ? 'm10' : 'Bank kartı';
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = `HiChat ${planLabel} Ödəniş Sorğusu`;
        const body = `${authUser.username} ${planLabel} (${pricing.priceAzn.toFixed(2)} ₼, ${methodLabel} · son 4: ${last4Raw}) sorğusu göndərdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'plus_request',
          is_read: 0,
          created_at: now,
        });
        await realtime.sendToUser(adm.id, {
          type: 'admin:phone-request',
          notification: {
            id: notifId,
            title,
            body,
            type: 'plus_request',
            isRead: false,
            createdAt: now,
          },
        });
      }

      res.json({ ok: true, request: reqRecord });
    }),
  );

  app.post(
    '/api/admin/plus-requests/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Qərar yanlışdır' });
        return;
      }
      const now = Date.now();
      const pr = await store.resolvePlusRequest(req.params.id, decision, now);
      if (!pr) {
        res.status(404).json({ error: 'Plus sorğusu tapılmadı' });
        return;
      }

      const plan: PlusPlan = pr.plan === 'ultraplus' ? 'ultraplus' : 'plus';
      const planLabel = plan === 'ultraplus' ? 'UltraPlus' : 'Plus';
      if (decision === 'approved') {
        await grantPlusMonthsForUser(pr.userId, 1, 'manual', pr.priceAzn, plan);
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `HiChat ${planLabel} Aktiv Edildi!`
          : `HiChat ${planLabel} Sorğusu Təsdiqlənmədi`;
      const body =
        decision === 'approved'
          ? plan === 'ultraplus'
            ? 'Təbriklər! Yoxlama tamamlandı — HiChat UltraPlus abunəliyiniz və bütün mesaj rəngləri aktiv edildi.'
            : 'Təbriklər! Yoxlama tamamlandı — HiChat Plus abunəliyiniz və 2 özəl mesaj rəngi aktiv edildi.'
          : 'Ödəniş yoxlaması təsdiqlənmədi.';
      await store.createNotification({
        id: notifId,
        user_id: pr.userId,
        title,
        body,
        type: `plus_${decision}`,
        is_read: 0,
        created_at: now,
      });

      const [updatedUser, badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserById(pr.userId),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(updatedUser, badgesMap, plusMap, lastSeenMap);
        await broadcastDirectoryUpdate();
        await realtime.sendToUser(pr.userId, {
          type: 'me:updated',
          user: sanitized,
          notification: {
            id: notifId,
            title,
            body,
            type: `plus_${decision}`,
            isRead: false,
            createdAt: now,
          },
        });
        await realtime.broadcastAll({ type: 'roscroll:updated' });
      }
      res.json({ ok: true, decision });
    }),
  );

  app.post(
    '/api/admin/users/:id/plus',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const target = await store.getUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }
      const active = Boolean(req.body?.active);
      const tier: PlusPlan = req.body?.tier === 'ultraplus' ? 'ultraplus' : 'plus';
      const months = Math.max(1, Math.min(12, Math.floor(Number(req.body?.months || 1))));
      const plusMapBefore = await store.getUserPlusMap();
      const prev = plusMapBefore[targetId];

      if (active) {
        const pricing = getNextPlanPriceInfo(prev, tier);
        await grantPlusMonthsForUser(targetId, months, 'admin', pricing.priceAzn, tier);
      } else {
        const now = Date.now();
        await store.setUserPlus(targetId, {
          active: false,
          tier: undefined,
          startedAt: prev?.startedAt || now,
          expiresAt: now - 1000,
          monthsPurchased: prev?.monthsPurchased || 0,
          ultraMonthsPurchased: prev?.ultraMonthsPurchased || 0,
          provider: 'admin',
          lastPaidAzn: prev?.lastPaidAzn || 0,
          updatedAt: now,
        });
        // If user currently equipped a Plus-only theme, reset to none
        if (PLUS_ONLY_MSG_THEME_IDS.includes(target.active_msg_theme)) {
          await store.updateUser(targetId, { active_msg_theme: 'none' });
        }
      }

      const [freshUser, badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserById(targetId),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      const sanitized = sanitizeUser(freshUser || target, badgesMap, plusMap, lastSeenMap);
      await broadcastDirectoryUpdate();
      await realtime.sendToUser(targetId, { type: 'me:updated', user: sanitized });
      await realtime.broadcastAll({ type: 'roscroll:updated' });
      res.json({ user: sanitized });
    }),
  );

  // --- GAMING MESSAGE THEMES (MESAJ TEMALARI) STORE & APPROVALS ---
  app.get(
    '/api/themes/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const list = await store.getThemeRequests();
      const pendingRequests = list.filter(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      res.json({ pendingRequests });
    }),
  );

  app.post(
    '/api/themes/request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const themeIdRaw = typeof req.body?.themeId === 'string' ? req.body.themeId : '';
      if (!GAMING_MSG_THEME_IDS.includes(themeIdRaw as GamingMsgTheme)) {
        res.status(400).json({ error: 'Keçərli mesaj teması seçilməyib' });
        return;
      }
      const themeId = themeIdRaw as GamingMsgTheme;
      const themeMeta = GAMING_THEME_CATALOG[themeId];

      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(authUser.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }
      if (unlocked.includes(themeId)) {
        res.status(409).json({ error: 'Bu mesaj teması artıq sizdə açıqdır' });
        return;
      }

      const existing = (await store.getThemeRequests()).find(
        (r) => r.userId === authUser.id && r.themeId === themeId && r.status === 'pending',
      );
      if (existing) {
        res.status(409).json({
          error: 'Bu tema üçün artıq yoxlamada olan sifarişiniz var. Yoxlamadan sonra tema aktivləşdiriləcək.',
        });
        return;
      }

      const paymentMethodRaw = req.body?.paymentMethod;
      if (paymentMethodRaw !== 'm10' && paymentMethodRaw !== 'card') {
        res.status(400).json({ error: 'Ödəniş üsulunu seçin (m10 və ya Bank kartı)' });
        return;
      }
      const paymentMethod: PlusPaymentMethod = paymentMethodRaw;
      const last4Raw = typeof req.body?.last4 === 'string' ? req.body.last4 : '';
      if (!/^\d{4}$/.test(last4Raw)) {
        res.status(400).json({
          error:
            paymentMethod === 'm10'
              ? 'Nömrənizin son 4 rəqəmini düzgün daxil edin (yalnız 4 rəqəm, boşluqsuz)'
              : 'Göndərən kartın son 4 rəqəmini düzgün daxil edin (yalnız 4 rəqəm, boşluqsuz)',
        });
        return;
      }

      const now = Date.now();
      const reqRecord: ThemeRequestRecord = {
        id: `treq-${crypto.randomUUID()}`,
        userId: authUser.id,
        username: authUser.username,
        themeId,
        themeLabel: themeMeta.label,
        priceAzn: themeMeta.priceAzn,
        paymentMethod,
        last4: last4Raw,
        status: 'pending',
        createdAt: now,
        resolvedAt: null,
      };
      await store.createThemeRequest(reqRecord);

      const admins = await store.getAdmins();
      const methodLabel = paymentMethod === 'm10' ? 'm10' : 'Bank kartı';
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = `Mesaj Teması Sifarişi: ${themeMeta.label}`;
        const body = `${authUser.username} "${themeMeta.label}" (${themeMeta.priceAzn.toFixed(2)} ₼, ${methodLabel} · son 4: ${last4Raw}) teması üçün sorğu göndərdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'theme_request',
          is_read: 0,
          created_at: now,
        });
        await realtime.sendToUser(adm.id, {
          type: 'admin:phone-request',
          notification: {
            id: notifId,
            title,
            body,
            type: 'theme_request',
            isRead: false,
            createdAt: now,
          },
        });
      }

      res.json({ ok: true, request: reqRecord });
    }),
  );

  app.post(
    '/api/admin/theme-requests/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Qərar yanlışdır' });
        return;
      }
      const now = Date.now();
      const tr = await store.resolveThemeRequest(req.params.id, decision, now);
      if (!tr) {
        res.status(404).json({ error: 'Tema sorğusu tapılmadı' });
        return;
      }

      if (decision === 'approved') {
        const target = await store.getUserById(tr.userId);
        if (target) {
          let unlocked: string[] = [];
          try {
            unlocked = JSON.parse(target.unlocked_themes || '[]');
          } catch {
            unlocked = [];
          }
          const nextUnlocked = Array.from(new Set([...unlocked, tr.themeId]));
          await store.updateUser(tr.userId, {
            unlocked_themes: JSON.stringify(nextUnlocked),
            active_msg_theme: tr.themeId,
          });
        }
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `${tr.themeLabel} Teması Aktiv Edildi!`
          : `${tr.themeLabel} Sifarişi Təsdiqlənmədi`;
      const body =
        decision === 'approved'
          ? `Təbriklər! Yoxlama tamamlandı — "${tr.themeLabel}" mesaj teması aktivləşdirildi.`
          : 'Ödəniş yoxlaması təsdiqlənmədi.';
      await store.createNotification({
        id: notifId,
        user_id: tr.userId,
        title,
        body,
        type: `theme_${decision}`,
        is_read: 0,
        created_at: now,
      });

      const [updatedUser, badgesMap, plusMap, lastSeenMap] = await Promise.all([
        store.getUserById(tr.userId),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(updatedUser, badgesMap, plusMap, lastSeenMap);
        await broadcastDirectoryUpdate();
        await realtime.sendToUser(tr.userId, {
          type: 'me:updated',
          user: sanitized,
          notification: {
            id: notifId,
            title,
            body,
            type: `theme_${decision}`,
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

import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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
  DEFAULT_PRIMARY_ROBLOX_USER_ID,
  verifyRobloxTaskCompletion,
} from './robloxVerify.ts';
import {
  ALL_BORDER_IDS,
  ALL_MSG_THEME_IDS,
  AllowedMsgTheme,
  BORDER_CATALOG,
  BorderId,
  BorderRequestRecord,
  ChatStore,
  COLOR_MSG_THEME_IDS,
  DbUser,
  GAMING_MSG_THEME_IDS,
  GAMING_THEME_CATALOG,
  GamingMsgTheme,
  getEffectiveNovaPrice,
  getEffectivePrice,
  getNextPlanPriceInfo,
  getNovaCashbackForAzn,
  getPublicUser,
  getUserPlusTier,
  isUserPlusActive,
  LOCKED_BORDER_IDS,
  LOCKED_MSG_THEME_IDS,
  LockedBorderId,
  makeDmRoomKey,
  NOVA_PACK_CATALOG,
  NOVA_PACK_IDS,
  NovaPackId,
  NovaPurchaseRequestRecord,
  OTP_DAILY_LIMIT,
  OTP_EXPIRY_MS,
  OtpChallengeRecord,
  PLUS_DURATION_MS,
  PLUS_INTRO_MONTHS,
  PLUS_INTRO_PRICE_AZN,
  PLUS_ONLY_MSG_THEME_IDS,
  PLUS_REGULAR_PRICE_AZN,
  PlusPaymentMethod,
  PlusPlan,
  PriceOverrideRecord,
  RealtimeEmitter,
  RegistrationRequestRecord,
  resolveUserBadges,
  resolveUserBorders,
  RoScrollAccountRow,
  RoScrollCommentRow,
  RoScrollPostRow,
  sanitizeBadgeList,
  sanitizeUser,
  DEFAULT_TASK_IMAGE_URL,
  TaskItem,
  ThemeRequestRecord,
  ULTRAPLUS_INTRO_PRICE_AZN,
  ULTRAPLUS_REGULAR_PRICE_AZN,
  ULTRAPLUS_UNLOCKED_BORDERS,
  ULTRAPLUS_UNLOCKED_COLOR_THEMES,
  ULTRAPLUS_UNLOCKED_GAMING_THEMES,
  UserPlusRecord,
} from './store.ts';
import { sendPushToUsers } from './push.ts';

export const COOKIE_NAME = 'rc_session';
export const OTP_DEVICE_COOKIE_NAME = 'rc_otp_dev';

export const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/x-png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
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
    url === '/wchat-logo.png' ||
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

  let firebaseAuthProxyHost = 'ai-studio-applet-webapp-c7253.firebaseapp.com';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsed?.authDomain === 'string' && parsed.authDomain.trim()) {
        firebaseAuthProxyHost = parsed.authDomain.trim();
      }
    }
  } catch {
    // Use default Firebase authDomain
  }

  app.use('/__/auth', async (req, res) => {
    try {
      const targetUrl = `https://${firebaseAuthProxyHost}${req.originalUrl}`;
      const fwdHeaders: Record<string, string> = {};
      for (const h of ['accept', 'accept-language', 'content-type', 'cookie']) {
        const val = req.headers[h];
        if (typeof val === 'string' && val) fwdHeaders[h] = val;
      }

      let rawBody: Buffer | undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        rawBody = await new Promise<Buffer>((resolve, reject) => {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          req.on('end', () => resolve(Buffer.concat(chunks)));
          req.on('error', reject);
        });
      }

      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: fwdHeaders,
        body: rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
        redirect: 'manual',
      });

      res.status(upstream.status);
      const getSetCookie = (upstream.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
      const cookies = typeof getSetCookie === 'function' ? getSetCookie.call(upstream.headers) : [];
      if (cookies.length > 0) {
        res.setHeader(
          'set-cookie',
          cookies.map((c) => c.replace(/;\s*Domain=[^;]+/gi, '')),
        );
      }

      upstream.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          lower === 'set-cookie' ||
          lower === 'content-encoding' ||
          lower === 'content-length' ||
          lower === 'transfer-encoding' ||
          lower === 'x-frame-options'
        ) {
          return;
        }
        res.setHeader(key, value);
      });

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.send(buf);
    } catch {
      res.status(502).send('Auth proxy unavailable');
    }
  });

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
    if (hiddenAt > fgAt) {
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

  function computeOnlineUserIds(now = Date.now()): string[] {
    const candidates = new Set<string>([
      ...foregroundActiveAtMap.keys(),
      ...realtime.getOnlineUserIds(),
    ]);
    const online: string[] = [];
    for (const uid of candidates) {
      if (isUserActiveOnSite(uid, now)) {
        online.push(uid);
      }
    }
    return online;
  }

  function bgBroadcast(p: unknown) {
    Promise.resolve(p).catch(() => {});
  }

  const FAILED_LOGIN_WINDOW_MS = 30 * 60_000;
  const FAILED_LOGIN_THRESHOLD = 5;
  const failedLoginMap = new Map<string, { count: number; updatedAt: number }>();

  function getFailedLoginCount(keys: string[], now = Date.now()): number {
    let maxCount = 0;
    for (const k of keys) {
      const rec = failedLoginMap.get(k);
      if (!rec) continue;
      if (now - rec.updatedAt > FAILED_LOGIN_WINDOW_MS) {
        failedLoginMap.delete(k);
        continue;
      }
      if (rec.count > maxCount) maxCount = rec.count;
    }
    return maxCount;
  }

  function recordFailedLoginAttempt(keys: string[], now = Date.now()): number {
    const next = getFailedLoginCount(keys, now) + 1;
    for (const k of keys) {
      failedLoginMap.set(k, { count: next, updatedAt: now });
    }
    return next;
  }

  function clearFailedLoginAttempts(keys: string[]): void {
    for (const k of keys) {
      failedLoginMap.delete(k);
      loginOtpCooldownMap.delete(k);
    }
  }

  const LOGIN_OTP_COOLDOWN_MS = 30_000;
  const loginOtpCooldownMap = new Map<string, number>();

  function getLoginOtpCooldown(keys: string[], now = Date.now()): { nextAllowedAt: number; cooldownRemainingMs: number } {
    let nextAllowedAt = 0;
    for (const k of keys) {
      const until = loginOtpCooldownMap.get(k) || 0;
      if (until > now && until > nextAllowedAt) {
        nextAllowedAt = until;
      } else if (until > 0 && until <= now) {
        loginOtpCooldownMap.delete(k);
      }
    }
    return {
      nextAllowedAt,
      cooldownRemainingMs: Math.max(0, nextAllowedAt - now),
    };
  }

  function recordLoginOtpCooldown(keys: string[], now = Date.now()): { nextAllowedAt: number; cooldownRemainingMs: number } {
    const nextAllowedAt = now + LOGIN_OTP_COOLDOWN_MS;
    for (const k of keys) {
      loginOtpCooldownMap.set(k, nextAllowedAt);
    }
    return { nextAllowedAt, cooldownRemainingMs: LOGIN_OTP_COOLDOWN_MS };
  }

  let plusExpirySweepPromise: Promise<Set<string>> | null = null;

  async function cleanupExpiredPlusForUser(
    userId: string,
    prevRec: UserPlusRecord | undefined,
    now: number,
    options?: { provider?: 'admin' | 'stripe' | 'manual' | 'nova'; notifyUser?: boolean },
  ): Promise<void> {
    await store.setUserPlus(userId, {
      active: false,
      tier: undefined,
      startedAt: prevRec?.startedAt || now,
      expiresAt: prevRec ? Math.min(prevRec.expiresAt, now - 1000) : now - 1000,
      monthsPurchased: prevRec?.monthsPurchased || 0,
      ultraMonthsPurchased: prevRec?.ultraMonthsPurchased || 0,
      provider: options?.provider || prevRec?.provider || 'manual',
      lastPaidAzn: prevRec?.lastPaidAzn || 0,
      updatedAt: now,
    });
    await store.updateUser(userId, {
      unlocked_themes: '[]',
      active_msg_theme: 'none',
    });
    await store.setUserBorders(userId, { unlocked: [], active: 'none' });

    if (options?.notifyUser) {
      const notifId = `notif-${crypto.randomUUID()}`;
      const title = 'Abunəlik müddəti bitdi';
      const body =
        'WChat Plus / UltraPlus abunəliyinizin müddəti bitdiyi üçün əlavə tema, rəng və profil kənarlıqları sıfırlandı.';
      await store
        .createNotification({
          id: notifId,
          user_id: userId,
          title,
          body,
          type: 'plus_expired',
          is_read: 0,
          created_at: now,
        })
        .catch(() => {});
    }
  }

  function buildOrderReceipt(
    rawOrderId: string,
    email: string | undefined,
    itemName: string,
    priceAzn: number,
  ) {
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail) return null;
    const shortPart = rawOrderId.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase() || Date.now().toString(36).toUpperCase();
    return {
      orderId: `WC-${shortPart}`,
      email: cleanEmail,
      itemName,
      price: Number.isFinite(priceAzn) ? Math.max(0, priceAzn).toFixed(2) : '0.00',
    };
  }

  async function expireDuePlusSubscriptions(
    initialPlusMap?: Record<string, UserPlusRecord>,
  ): Promise<Set<string>> {
    if (plusExpirySweepPromise) {
      return plusExpirySweepPromise;
    }
    plusExpirySweepPromise = (async () => {
      const cleanedIds = new Set<string>();
      const now = Date.now();
      const plusMap = initialPlusMap || (await store.getUserPlusMap());
      const dueEntries = Object.entries(plusMap).filter(
        ([, rec]) => Boolean(rec && rec.active && rec.expiresAt <= now),
      );
      if (dueEntries.length === 0) {
        return cleanedIds;
      }

      for (const [uid, rec] of dueEntries) {
        await cleanupExpiredPlusForUser(uid, rec, now, { notifyUser: true });
        cleanedIds.add(uid);
      }

      if (cleanedIds.size > 0) {
        const [badgesMap, freshPlusMap, lastSeenMap, biosMap, bordersMap, priceOverrides, emailsMap, novaMap, guestMap, novaSendDisabledMap] =
          await Promise.all([
            store.getUserBadgesMap(),
            store.getUserPlusMap(),
            store.getUserLastSeenMap(),
            store.getUserBiosMap(),
            store.getUserBordersMap(),
            store.getPriceOverrides(),
            store.getUserEmailsMap(),
            store.getUserNovaMap(),
            store.getGuestAccountsMap(),
            store.getNovaSendDisabledMap(),
          ]);
        for (const uid of cleanedIds) {
          const freshUser = await store.getUserById(uid).catch(() => null);
          if (freshUser) {
            const sanitized = sanitizeUser(
              freshUser,
              badgesMap,
              freshPlusMap,
              lastSeenMap,
              biosMap,
              bordersMap,
              priceOverrides,
              emailsMap,
              novaMap,
              guestMap,
              novaSendDisabledMap,
            );
            bgBroadcast(realtime.sendToUser(uid, { type: 'me:updated', user: sanitized }));
          }
        }
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      }
      return cleanedIds;
    })().finally(() => {
      plusExpirySweepPromise = null;
    });
    return plusExpirySweepPromise;
  }

  setInterval(() => {
    expireDuePlusSubscriptions().catch(() => {});
  }, 30_000);

  async function getUserEnrichmentMaps() {
    let [
      badgesMap,
      plusMap,
      lastSeenMap,
      biosMap,
      bordersMap,
      priceOverrides,
      emailsMap,
      novaMap,
      guestMap,
      novaSendDisabledMap,
    ] = await Promise.all([
      store.getUserBadgesMap(),
      store.getUserPlusMap(),
      store.getUserLastSeenMap(),
      store.getUserBiosMap(),
      store.getUserBordersMap(),
      store.getPriceOverrides(),
      store.getUserEmailsMap(),
      store.getUserNovaMap(),
      store.getGuestAccountsMap(),
      store.getNovaSendDisabledMap(),
    ]);

    const now = Date.now();
    const hasExpiredActivePlus = Object.values(plusMap).some(
      (rec) => Boolean(rec && rec.active && rec.expiresAt <= now),
    );
    if (hasExpiredActivePlus) {
      const cleanedIds = await expireDuePlusSubscriptions(plusMap);
      if (cleanedIds.size > 0) {
        [plusMap, bordersMap] = await Promise.all([
          store.getUserPlusMap(),
          store.getUserBordersMap(),
        ]);
      }
    }

    return {
      badgesMap,
      plusMap,
      lastSeenMap,
      biosMap,
      bordersMap,
      priceOverrides,
      emailsMap,
      novaMap,
      guestMap,
      novaSendDisabledMap,
    };
  }

  function sanitizeWithEnrich(
    u: DbUser,
    enrich: Awaited<ReturnType<typeof getUserEnrichmentMaps>>,
    lastSeenOverride?: Record<string, number>,
  ) {
    return sanitizeUser(
      u,
      enrich.badgesMap,
      enrich.plusMap,
      lastSeenOverride || enrich.lastSeenMap,
      enrich.biosMap,
      enrich.bordersMap,
      enrich.priceOverrides,
      enrich.emailsMap,
      enrich.novaMap,
      enrich.guestMap,
      enrich.novaSendDisabledMap,
    );
  }

  const NOVA_PROMO_DEFS: ReadonlyArray<{
    codeSha256: string;
    promoId: string;
    rewardNova: number;
    maxUsers: number | null;
  }> = [
    {
      codeSha256: crypto.createHash('sha256').update('helloNOVA50').digest('hex'),
      promoId: 'promo_hellonova50_v1',
      rewardNova: 50,
      maxUsers: 20,
    },
    {
      codeSha256: crypto.createHash('sha256').update('helloNOVA5').digest('hex'),
      promoId: 'promo_hellonova5_v1',
      rewardNova: 5,
      maxUsers: null,
    },
  ];

  async function isGuestAccount(userId: string): Promise<boolean> {
    const gmap = await store.getGuestAccountsMap();
    return Boolean(gmap[userId]);
  }

  async function rejectIfGuest(
    userId: string,
    res: express.Response,
    customMessage?: string,
  ): Promise<boolean> {
    if (await isGuestAccount(userId)) {
      res.status(403).json({
        error: customMessage || 'Tək istifadəlik hesabda mağaza, alış-veriş və NOVA funksiyaları bağlıdır.',
      });
      return true;
    }
    return false;
  }

  function buildPricingSnapshot(
    overrides: Record<string, PriceOverrideRecord>,
    now = Date.now(),
  ) {
    const out: Record<
      string,
      {
        itemKey: string;
        label: string;
        category: 'plus' | 'theme' | 'border' | 'nova';
        defaultPriceAzn: number;
        permanentPriceAzn: number;
        regularPriceAzn: number;
        priceAzn: number;
        promoPriceAzn: number | null;
        promoExpiresAt: number | null;
        isPromoActive: boolean;
        defaultNovaPrice: number;
        permanentNovaPrice: number | null;
        regularNovaPrice: number;
        novaPrice: number;
        promoNovaPrice: number | null;
        promoNovaExpiresAt: number | null;
        isNovaPromoActive: boolean;
      }
    > = {};
    const defs: Array<{
      itemKey: string;
      label: string;
      category: 'plus' | 'theme' | 'border' | 'nova';
      defaultPriceAzn: number;
    }> = [
      {
        itemKey: 'plus:plus_intro',
        label: 'WChat Plus (İlk 3 ay)',
        category: 'plus',
        defaultPriceAzn: PLUS_INTRO_PRICE_AZN,
      },
      {
        itemKey: 'plus:plus_regular',
        label: 'WChat Plus (Sonrakı aylar)',
        category: 'plus',
        defaultPriceAzn: PLUS_REGULAR_PRICE_AZN,
      },
      {
        itemKey: 'plus:ultra_intro',
        label: 'UltraPlus (İlk 3 ay)',
        category: 'plus',
        defaultPriceAzn: ULTRAPLUS_INTRO_PRICE_AZN,
      },
      {
        itemKey: 'plus:ultra_regular',
        label: 'UltraPlus (Sonrakı aylar)',
        category: 'plus',
        defaultPriceAzn: ULTRAPLUS_REGULAR_PRICE_AZN,
      },
    ];
    for (const tid of GAMING_MSG_THEME_IDS) {
      defs.push({
        itemKey: `theme:${tid}`,
        label: `Mesaj Teması: ${GAMING_THEME_CATALOG[tid].label}`,
        category: 'theme',
        defaultPriceAzn: GAMING_THEME_CATALOG[tid].priceAzn,
      });
    }
    for (const bid of LOCKED_BORDER_IDS) {
      defs.push({
        itemKey: `border:${bid}`,
        label: `Profil Kənarlığı: ${BORDER_CATALOG[bid].label}`,
        category: 'border',
        defaultPriceAzn: BORDER_CATALOG[bid].priceAzn,
      });
    }
    for (const pid of NOVA_PACK_IDS) {
      defs.push({
        itemKey: `nova:${pid}`,
        label: `NOVA Paketi: ${NOVA_PACK_CATALOG[pid].label}`,
        category: 'nova',
        defaultPriceAzn: NOVA_PACK_CATALOG[pid].priceAzn,
      });
    }
    for (const d of defs) {
      const eff = getEffectivePrice(d.itemKey, d.defaultPriceAzn, overrides, now);
      const novaEff = getEffectiveNovaPrice(d.itemKey, eff.priceAzn, overrides, now);
      out[d.itemKey] = {
        itemKey: d.itemKey,
        label: d.label,
        category: d.category,
        defaultPriceAzn: d.defaultPriceAzn,
        permanentPriceAzn: eff.regularPriceAzn,
        regularPriceAzn: eff.regularPriceAzn,
        priceAzn: eff.priceAzn,
        promoPriceAzn: eff.isPromoActive ? eff.priceAzn : null,
        promoExpiresAt: eff.promoExpiresAt,
        isPromoActive: eff.isPromoActive,
        defaultNovaPrice: novaEff.defaultNovaPrice,
        permanentNovaPrice: novaEff.permanentNovaPrice,
        regularNovaPrice: novaEff.regularNovaPrice,
        novaPrice: novaEff.novaPrice,
        promoNovaPrice: novaEff.promoNovaPrice,
        promoNovaExpiresAt: novaEff.promoNovaExpiresAt,
        isNovaPromoActive: novaEff.isNovaPromoActive,
      };
    }
    return out;
  }

  function buildRoomReceipts(
    roomKey: string,
    participants: string[],
    allReadsMap: Record<string, Record<string, number>>,
    deliveredMap: Record<string, Record<string, number>>,
  ) {
    const deliveredByUser: Record<string, number> = { ...(deliveredMap[roomKey] || {}) };
    const readByUser: Record<string, number> = {};
    for (const pid of participants) {
      const readTs = allReadsMap?.[pid]?.[roomKey] || 0;
      if (readTs > 0) {
        readByUser[pid] = readTs;
        if ((deliveredByUser[pid] || 0) < readTs) {
          deliveredByUser[pid] = readTs;
        }
      }
    }
    return { deliveredByUser, readByUser };
  }

  function generateRandomDigits(len: number): string {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += String(crypto.randomInt(0, 10));
    }
    return out;
  }

  async function broadcastDirectoryUpdate() {
    const [rawUsers, badgesMap, plusMap, lastSeenMap, biosMap, bordersMap, guestMap] =
      await Promise.all([
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserLastSeenMap(),
        store.getUserBiosMap(),
        store.getUserBordersMap(),
        store.getGuestAccountsMap(),
      ]);
    const allUsers = rawUsers.map((u) =>
      getPublicUser(u, badgesMap, plusMap, lastSeenMap, biosMap, bordersMap, guestMap),
    );
    await realtime.broadcastAll({ type: 'directory:users', users: allUsers });
  }

  async function purgeUserCompletely(targetId: string) {
    const now = Date.now();
    markUserForeground(targetId, false, now);
    await store.deleteUser(targetId);
    const lastSeenMap = await store.getUserLastSeenMap().catch(() => ({}));
    bgBroadcast(broadcastDirectoryUpdate());
    bgBroadcast(
      realtime.broadcastAll({
        type: 'presence:sync',
        onlineUserIds: computeOnlineUserIds(now),
        lastSeenByUser: lastSeenMap,
      }),
    );
    bgBroadcast(realtime.sendToUser(targetId, { type: 'auth:kicked' }));
    bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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

  let cachedFirebaseApiKey = '';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsedCfg?.apiKey === 'string') {
        cachedFirebaseApiKey = parsedCfg.apiKey;
      }
    }
  } catch {
    // Optional Firebase config
  }

  async function verifyGoogleFirebaseIdToken(idToken: string): Promise<string | null> {
    if (!cachedFirebaseApiKey || !idToken) return null;
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cachedFirebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        },
      );
      if (!resp.ok) return null;
      const data = (await resp.json()) as { users?: Array<{ email?: string }> };
      const email = data?.users?.[0]?.email;
      return typeof email === 'string' && email ? email.trim().toLowerCase() : null;
    } catch {
      return null;
    }
  }

  function isValidRegistrationEmail(email: string): boolean {
    return !hasWhitespace(email) && /^[^\s@]+@[^\s@]+\.com$/i.test(email);
  }

  function computeOtpCodeHash(challengeId: string, code: string, vKey: Buffer): string {
    return crypto.createHmac('sha256', vKey).update(`${challengeId}:${code}`).digest('hex');
  }

  function timingSafeTextEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  }

  function setOtpDeviceCookie(req: express.Request, res: express.Response, deviceCookieId: string) {
    const https = isHttpsRequest(req);
    const parts = [
      `${OTP_DEVICE_COOKIE_NAME}=${encodeURIComponent(deviceCookieId)}`,
      'Path=/',
      'HttpOnly',
      https ? 'Secure' : '',
      https ? 'SameSite=None' : 'SameSite=Lax',
      https ? 'Partitioned' : '',
      `Max-Age=${365 * 24 * 60 * 60}`,
    ].filter(Boolean);
    res.append('Set-Cookie', parts.join('; '));
  }

  function resolveOtpDeviceKeys(
    req: express.Request,
    res: express.Response,
    vKey: Buffer,
  ): string[] {
    const cookies = parseCookies(req.headers.cookie);
    let cookieId = cookies[OTP_DEVICE_COOKIE_NAME];
    if (!cookieId || !/^[a-zA-Z0-9_-]{12,64}$/.test(cookieId)) {
      cookieId = crypto.randomUUID();
      setOtpDeviceCookie(req, res, cookieId);
    }

    const keys = [
      'ck_' + crypto.createHmac('sha256', vKey).update(`cookie:${cookieId}`).digest('hex'),
    ];

    const headerDev = req.headers['x-device-id'];
    const rawClientDev =
      typeof headerDev === 'string'
        ? headerDev
        : typeof req.body?.deviceId === 'string'
          ? req.body.deviceId
          : typeof req.query?.deviceId === 'string'
            ? req.query.deviceId
            : '';
    const cleanClientDev = rawClientDev.trim();
    if (/^[a-zA-Z0-9_-]{8,64}$/.test(cleanClientDev)) {
      keys.push(
        'cl_' + crypto.createHmac('sha256', vKey).update(`client:${cleanClientDev}`).digest('hex'),
      );
    }
    return keys;
  }

  function computeIssuedOtpDigest(code: string, vKey: Buffer): string {
    return crypto.createHmac('sha256', vKey).update(`issued:${code}`).digest('hex');
  }

  // --- AUTH ROUTES ---
  app.get(
    '/api/auth/otp/quota',
    asyncRoute(async (req, res) => {
      const now = Date.now();
      const vKey = await store.getVaultKey();
      const deviceKeys = resolveOtpDeviceKeys(req, res, vKey);
      const [quota, cooldown] = await Promise.all([
        store.getOtpDailyQuota(now),
        store.getOtpDeviceCooldown(deviceKeys, now),
      ]);
      const loginLockActive = getFailedLoginCount(deviceKeys, now) >= FAILED_LOGIN_THRESHOLD;
      const loginCooldown = getLoginOtpCooldown(deviceKeys, now);
      res.json({
        dateKey: quota.dateKey,
        count: quota.count,
        limit: quota.limit,
        remaining: quota.remaining,
        limitReached: quota.remaining <= 0,
        nextAllowedAt: cooldown.nextAllowedAt,
        cooldownRemainingMs: cooldown.cooldownRemainingMs,
        loginLockActive,
        loginNextAllowedAt: loginCooldown.nextAllowedAt,
        loginCooldownRemainingMs: loginCooldown.cooldownRemainingMs,
      });
    }),
  );

  async function issueEmailOtpChallenge(
    usernameKey: string,
    cleanEmail: string,
    vKey: Buffer,
    req: express.Request,
    res: express.Response,
  ): Promise<void> {
    const now = Date.now();
    const deviceKeys = resolveOtpDeviceKeys(req, res, vKey);
    const slot = await store.reserveOtpSlotForDevice(deviceKeys, now);
    if (!slot.allowed) {
      if (slot.reason === 'device_cooldown') {
        res.status(429).json({
          cooldownActive: true,
          nextAllowedAt: slot.nextAllowedAt,
          cooldownRemainingMs: slot.cooldownRemainingMs,
          error: 'Növbəti OTP kodu göndərmək üçün gözləmə müddəti hələ bitməyib',
        });
        return;
      }
      if (slot.reason === 'device_limit') {
        res.status(429).json({
          requestUnavailable: true,
          error: 'Hazırda kod göndərmək mümkün deyil. Zəhmət olmasa daha sonra cəhd edin.',
        });
        return;
      }
      res.status(429).json({
        limitReached: true,
        dateKey: slot.dateKey,
        count: slot.count,
        limit: slot.limit,
        remaining: 0,
        error: 'Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız',
      });
      return;
    }

    let passcode = '';
    let issuedDigest = '';
    for (let attempt = 0; attempt < 30; attempt++) {
      const candidate = String(crypto.randomInt(10_000_000, 100_000_000));
      const digest = computeIssuedOtpDigest(candidate, vKey);
      if (!(await store.isOtpCodeIssued(digest))) {
        passcode = candidate;
        issuedDigest = digest;
        break;
      }
    }
    if (!passcode) {
      passcode = String(crypto.randomInt(10_000_000, 100_000_000));
      issuedDigest = computeIssuedOtpDigest(passcode, vKey);
    }
    await store.recordOtpCodeIssued(issuedDigest);

    const challengeId = `otp-${crypto.randomUUID()}`;
    const expiresAt = now + OTP_EXPIRY_MS;
    const challenge: OtpChallengeRecord = {
      id: challengeId,
      username: usernameKey,
      email: cleanEmail,
      codeHash: computeOtpCodeHash(challengeId, passcode, vKey),
      expiresAt,
      createdAt: now,
      attempts: 0,
      used: false,
    };
    await store.saveOtpChallenge(challenge);

    let timeText = '';
    try {
      timeText = new Intl.DateTimeFormat('az-AZ', {
        timeZone: 'Asia/Baku',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(expiresAt));
    } catch {
      timeText = new Date(expiresAt).toISOString().slice(11, 16);
    }

    res.json({
      ok: true,
      challengeId,
      passcode,
      expiresAt,
      timeText,
      dateKey: slot.dateKey,
      count: slot.count,
      limit: OTP_DAILY_LIMIT,
      remaining: slot.remaining,
      nextAllowedAt: slot.nextAllowedAt,
      cooldownRemainingMs: slot.cooldownRemainingMs,
    });
  }

  app.post(
    '/api/auth/otp/request',
    asyncRoute(async (req, res) => {
      const { username, email } = req.body ?? {};
      if (typeof username !== 'string' || !username.trim()) {
        res.status(400).json({ error: 'İstifadəçi adını daxil edin' });
        return;
      }
      if (hasWhitespace(username)) {
        res.status(400).json({ error: 'İstifadəçi adında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanUsername = username.trim();
      if (cleanUsername.length < 2 || cleanUsername.length > 32) {
        res.status(400).json({ error: 'İstifadəçi adı 2-32 simvol arasında olmalıdır' });
        return;
      }

      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Gmail ünvanını daxil edin' });
        return;
      }
      if (hasWhitespace(email)) {
        res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidRegistrationEmail(cleanEmail)) {
        res.status(400).json({
          error: 'Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com)',
        });
        return;
      }

      const [allUsers, emailsMap, vKey] = await Promise.all([
        store.getAllUsers(),
        store.getUserEmailsMap(),
        store.getVaultKey(),
      ]);
      const targetNorm = normalizeUsernameForLookup(cleanUsername);
      const usernameTaken =
        allUsers.some(
          (u) => u.username === cleanUsername || normalizeUsernameForLookup(u.username) === targetNorm,
        ) || (await store.isUsernameTaken(cleanUsername));
      if (usernameTaken) {
        res.status(409).json({ error: 'Bu istifadəçi adı artıq istifadə olunur' });
        return;
      }

      const emailTaken = Object.values(emailsMap).some(
        (em) => typeof em === 'string' && em.trim().toLowerCase() === cleanEmail,
      );
      if (emailTaken) {
        res.status(409).json({ error: 'Bu Gmail ünvanı artıq başqa hesaba bağlıdır' });
        return;
      }

      await issueEmailOtpChallenge(cleanUsername, cleanEmail, vKey, req, res);
    }),
  );

  app.post(
    '/api/auth/otp/profile-request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const { email } = req.body ?? {};
      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Gmail ünvanını daxil edin' });
        return;
      }
      if (hasWhitespace(email)) {
        res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidRegistrationEmail(cleanEmail)) {
        res.status(400).json({
          error: 'Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com)',
        });
        return;
      }

      const [emailsMap, vKey] = await Promise.all([
        store.getUserEmailsMap(),
        store.getVaultKey(),
      ]);
      const currentEmail = (emailsMap[authUser.id] || '').trim().toLowerCase();
      if (currentEmail && currentEmail === cleanEmail) {
        res.status(400).json({ error: 'Bu Gmail ünvanı artıq hesabınızda təsdiqlənib' });
        return;
      }

      const emailTakenByOther = Object.entries(emailsMap).some(
        ([uid, em]) =>
          uid !== authUser.id && typeof em === 'string' && em.trim().toLowerCase() === cleanEmail,
      );
      if (emailTakenByOther) {
        res.status(409).json({ error: 'Bu Gmail ünvanı artıq başqa hesaba bağlıdır' });
        return;
      }

      await issueEmailOtpChallenge(`__profile__:${authUser.id}`, cleanEmail, vKey, req, res);
    }),
  );

  app.post(
    '/api/auth/register',
    asyncRoute(async (req, res) => {
      const { username, email, challengeId, otpCode, keepSignedIn } = req.body ?? {};
      if (typeof username !== 'string' || !username.trim()) {
        res.status(400).json({ error: 'İstifadəçi adını daxil edin' });
        return;
      }
      if (hasWhitespace(username)) {
        res.status(400).json({ error: 'İstifadəçi adında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanUsername = username.trim();
      if (cleanUsername.length < 2 || cleanUsername.length > 32) {
        res.status(400).json({ error: 'İstifadəçi adı 2-32 simvol arasında olmalıdır' });
        return;
      }

      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Gmail ünvanını daxil edin' });
        return;
      }
      if (hasWhitespace(email)) {
        res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidRegistrationEmail(cleanEmail)) {
        res.status(400).json({ error: 'Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com)' });
        return;
      }

      if (typeof challengeId !== 'string' || !challengeId.trim()) {
        res.status(400).json({ error: 'Əvvəlcə Gmail ünvanınıza OTP kodu göndərin' });
        return;
      }
      const cleanOtp = typeof otpCode === 'string' ? otpCode.trim() : '';
      if (!/^\d{8}$/.test(cleanOtp)) {
        res.status(400).json({ error: '8 rəqəmli OTP təsdiq kodunu tam daxil edin' });
        return;
      }

      const [challenge, allUsers, existingEmailsMap, vKey] = await Promise.all([
        store.getOtpChallenge(challengeId.trim()),
        store.getAllUsers(),
        store.getUserEmailsMap(),
        store.getVaultKey(),
      ]);

      const now = Date.now();
      if (
        !challenge ||
        challenge.used ||
        challenge.email !== cleanEmail ||
        normalizeUsernameForLookup(challenge.username) !== normalizeUsernameForLookup(cleanUsername)
      ) {
        res.status(400).json({
          expired: true,
          error: 'OTP sorğusu tapılmadı və ya etibarsızdır. Zəhmət olmasa yenidən kod göndərin.',
        });
        return;
      }

      if (now > challenge.expiresAt) {
        res.status(400).json({
          expired: true,
          error: 'Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən kod göndərin.',
        });
        return;
      }

      if (challenge.attempts >= 10) {
        res.status(429).json({
          expired: true,
          error: 'Çox sayda səhv cəhd edildi. Zəhmət olmasa yeni OTP kodu göndərin.',
        });
        return;
      }

      const submittedHash = computeOtpCodeHash(challenge.id, cleanOtp, vKey);
      if (!timingSafeTextEqual(submittedHash, challenge.codeHash)) {
        await store.updateOtpChallenge({
          ...challenge,
          attempts: challenge.attempts + 1,
        });
        res.status(400).json({
          error: 'Daxil etdiyiniz 8 rəqəmli OTP kodu yanlışdır. Zəhmət olmasa yenidən yoxlayın.',
        });
        return;
      }

      const targetNorm = normalizeUsernameForLookup(cleanUsername);
      const taken = allUsers.some(
        (u) => u.username === cleanUsername || normalizeUsernameForLookup(u.username) === targetNorm,
      );
      if (taken || (await store.isUsernameTaken(cleanUsername))) {
        res.status(409).json({ error: 'Bu istifadəçi adı artıq istifadə olunur' });
        return;
      }

      const emailTaken = Object.values(existingEmailsMap).some(
        (em) => typeof em === 'string' && em.trim().toLowerCase() === cleanEmail,
      );
      if (emailTaken) {
        res.status(409).json({ error: 'Bu Gmail ünvanı artıq başqa hesaba bağlıdır' });
        return;
      }

      await store.updateOtpChallenge({ ...challenge, used: true });

      const existingPasswords = new Set<string>();
      for (const u of allUsers) {
        try {
          existingPasswords.add(decryptVaultPassword(u.password_enc, vKey));
        } catch {
          // Ignore invalid cipher entries
        }
      }

      let generatedPassword = '';
      for (let i = 0; i < 120; i += 1) {
        const digits = String(crypto.randomInt(10_000_000, 100_000_000));
        const candidate = `user${digits}`;
        if (!existingPasswords.has(candidate)) {
          generatedPassword = candidate;
          break;
        }
      }
      if (!generatedPassword) {
        generatedPassword = `user${Date.now().toString().slice(-8)}`;
      }

      const created = await store.createUser({
        id: `user-${crypto.randomUUID()}`,
        username: cleanUsername,
        password_hash: hashPassword(generatedPassword),
        password_enc: encryptVaultPassword(generatedPassword, vKey),
        phone: '',
        role: 'user',
        avatar_url: null,
        theme_mode: 'dark',
        unlocked_themes: '[]',
        active_msg_theme: 'none',
        first_login_completed: 0,
        can_change_phone: 1,
        created_at: now,
      });

      await store.setUserEmail(created.id, cleanEmail);

      const persistent = keepSignedIn !== false;
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = now + (persistent ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
      await store.createSession(token, created.id, expiresAt, persistent);
      setSessionCookie(req, res, token, persistent);

      markUserForeground(created.id, true, now);
      await store.markRoomRead(created.id, '__baseline__', now).catch(() => {});
      const [enrich, lastSeenMap] = await Promise.all([
        getUserEnrichmentMaps(),
        store.updateUserLastSeen(created.id, now),
      ]);

      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));

      res.json({
        user: sanitizeWithEnrich(created, enrich, lastSeenMap),
        generatedPassword,
        sessionPersistent: persistent,
        isNewRegistration: true,
      });
    }),
  );

  app.post(
    '/api/auth/login',
    asyncRoute(async (req, res) => {
      const { mode, identifier, password, phone, googleIdToken, keepSignedIn } = req.body ?? {};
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

      const vKey = await store.getVaultKey();
      const deviceKeys = resolveOtpDeviceKeys(req, res, vKey);
      const loginNow = Date.now();
      const currentFailedCount = getFailedLoginCount(deviceKeys, loginNow);
      if (currentFailedCount >= FAILED_LOGIN_THRESHOLD) {
        res.status(401).json({
          requiresEmailVerification: true,
          failedAttempts: currentFailedCount,
          error:
            '5 dəfə istifadəçi adı və ya şifrə səhv daxil edildi. Hesaba giriş etmək üçün «Gmail-ə kod göndər» düyməsinə basıb hesabınızı doğrulayın.',
        });
        return;
      }

      let matchedUser: DbUser | undefined;
      if (mode === 'phone') {
        const candidates = await store.getUsersByPhone(identifier);
        matchedUser = candidates.find((u) => verifyPassword(password, u.password_hash));
      } else if (mode === 'email') {
        const normalizedEmail = identifier.trim().toLowerCase();
        if (typeof googleIdToken === 'string' && googleIdToken.trim()) {
          const verifiedEmail = await verifyGoogleFirebaseIdToken(googleIdToken.trim());
          if (!verifiedEmail || verifiedEmail !== normalizedEmail) {
            res.status(401).json({ error: 'Google hesab doğrulaması uğursuz oldu' });
            return;
          }
        }
        const [emailsMapLookup, allUsers] = await Promise.all([
          store.getUserEmailsMap(),
          store.getAllUsers(),
        ]);
        const matchingIds = Object.entries(emailsMapLookup)
          .filter(([, em]) => typeof em === 'string' && em.trim().toLowerCase() === normalizedEmail)
          .map(([uid]) => uid);
        const candidates = allUsers.filter((u) => matchingIds.includes(u.id));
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

      if (!matchedUser || (await isGuestAccount(matchedUser.id))) {
        const nextFailedCount = recordFailedLoginAttempt(deviceKeys, loginNow);
        if (nextFailedCount >= FAILED_LOGIN_THRESHOLD) {
          res.status(401).json({
            requiresEmailVerification: true,
            failedAttempts: nextFailedCount,
            error:
              '5 dəfə istifadəçi adı və ya şifrə səhv daxil edildi. Hesaba giriş etmək üçün «Gmail-ə kod göndər» düyməsinə basıb hesabınızı doğrulayın.',
          });
          return;
        }
        res.status(401).json({
          failedAttempts: nextFailedCount,
          error:
            mode === 'phone'
              ? 'Əlaqə nömrəsi və ya şifrə yanlışdır'
              : mode === 'email'
                ? 'Gmail ünvanı və ya şifrə yanlışdır'
                : 'İstifadəçi adı və ya şifrə yanlışdır',
        });
        return;
      }

      clearFailedLoginAttempts(deviceKeys);
      const persistent = keepSignedIn !== false;
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + (persistent ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
      await store.createSession(token, matchedUser.id, expiresAt, persistent);

      setSessionCookie(req, res, token, persistent);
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
      const [enrich, lastSeenMap] = await Promise.all([
        getUserEnrichmentMaps(),
        store.updateUserLastSeen(matchedUser.id, loginNow),
      ]);
      const freshUser = (await store.getUserById(matchedUser.id)) || matchedUser;
      res.json({
        user: sanitizeWithEnrich(freshUser, enrich, lastSeenMap),
        sessionPersistent: persistent,
      });
    }),
  );

  app.post(
    '/api/auth/login/otp-request',
    asyncRoute(async (req, res) => {
      const { email } = req.body ?? {};
      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Gmail ünvanını daxil edin' });
        return;
      }
      if (hasWhitespace(email)) {
        res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidRegistrationEmail(cleanEmail)) {
        res.status(400).json({ error: 'Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com)' });
        return;
      }

      const [emailsMap, allUsers, vKey] = await Promise.all([
        store.getUserEmailsMap(),
        store.getAllUsers(),
        store.getVaultKey(),
      ]);
      const matchingUid = Object.entries(emailsMap).find(
        ([, em]) => typeof em === 'string' && em.trim().toLowerCase() === cleanEmail,
      )?.[0];
      const matchedUser = matchingUid ? allUsers.find((u) => u.id === matchingUid) : undefined;
      if (!matchedUser || (await isGuestAccount(matchedUser.id))) {
        res.status(404).json({ error: 'Bu Gmail ünvanına bağlı hesab tapılmadı' });
        return;
      }

      const now = Date.now();
      const deviceKeys = resolveOtpDeviceKeys(req, res, vKey);
      const loginCooldown = getLoginOtpCooldown(deviceKeys, now);
      if (loginCooldown.cooldownRemainingMs > 0) {
        res.status(429).json({
          cooldownActive: true,
          nextAllowedAt: loginCooldown.nextAllowedAt,
          cooldownRemainingMs: loginCooldown.cooldownRemainingMs,
          error: 'Növbəti OTP kodu göndərmək üçün gözləmə müddəti hələ bitməyib',
        });
        return;
      }

      const quota = await store.getOtpDailyQuota(now);
      if (quota.remaining <= 0) {
        res.status(429).json({
          limitReached: true,
          dateKey: quota.dateKey,
          count: quota.count,
          limit: quota.limit,
          remaining: 0,
          error: 'Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız',
        });
        return;
      }

      let passcode = '';
      let issuedDigest = '';
      for (let attempt = 0; attempt < 30; attempt++) {
        const candidate = String(crypto.randomInt(10_000_000, 100_000_000));
        const digest = computeIssuedOtpDigest(candidate, vKey);
        if (!(await store.isOtpCodeIssued(digest))) {
          passcode = candidate;
          issuedDigest = digest;
          break;
        }
      }
      if (!passcode) {
        passcode = String(crypto.randomInt(10_000_000, 100_000_000));
        issuedDigest = computeIssuedOtpDigest(passcode, vKey);
      }
      await store.recordOtpCodeIssued(issuedDigest);

      const challengeId = `otp-${crypto.randomUUID()}`;
      const expiresAt = now + OTP_EXPIRY_MS;
      const challenge: OtpChallengeRecord = {
        id: challengeId,
        username: `__login__:${matchedUser.id}`,
        email: cleanEmail,
        codeHash: computeOtpCodeHash(challengeId, passcode, vKey),
        expiresAt,
        createdAt: now,
        attempts: 0,
        used: false,
      };
      await store.saveOtpChallenge(challenge);
      const nextCooldown = recordLoginOtpCooldown(deviceKeys, now);

      let timeText = '';
      try {
        timeText = new Intl.DateTimeFormat('az-AZ', {
          timeZone: 'Asia/Baku',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(expiresAt));
      } catch {
        timeText = new Date(expiresAt).toISOString().slice(11, 16);
      }

      res.json({
        ok: true,
        challengeId,
        passcode,
        expiresAt,
        timeText,
        dateKey: quota.dateKey,
        count: quota.count,
        limit: OTP_DAILY_LIMIT,
        remaining: quota.remaining,
        nextAllowedAt: nextCooldown.nextAllowedAt,
        cooldownRemainingMs: nextCooldown.cooldownRemainingMs,
      });
    }),
  );

  app.post(
    '/api/auth/login/otp-verify',
    asyncRoute(async (req, res) => {
      const { email, challengeId, otpCode, keepSignedIn } = req.body ?? {};
      if (typeof email !== 'string' || !email.trim()) {
        res.status(400).json({ error: 'Gmail ünvanını daxil edin' });
        return;
      }
      if (hasWhitespace(email)) {
        res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
        return;
      }
      const cleanEmail = email.trim().toLowerCase();
      if (!isValidRegistrationEmail(cleanEmail)) {
        res.status(400).json({ error: 'Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com)' });
        return;
      }
      if (typeof challengeId !== 'string' || !challengeId.trim()) {
        res.status(400).json({ error: 'Əvvəlcə Gmail ünvanınıza OTP kodu göndərin' });
        return;
      }
      const cleanOtp = typeof otpCode === 'string' ? otpCode.trim() : '';
      if (!/^\d{8}$/.test(cleanOtp)) {
        res.status(400).json({ error: '8 rəqəmli OTP təsdiq kodunu tam daxil edin' });
        return;
      }

      const [emailsMap, allUsers, challenge, vKey] = await Promise.all([
        store.getUserEmailsMap(),
        store.getAllUsers(),
        store.getOtpChallenge(challengeId.trim()),
        store.getVaultKey(),
      ]);
      const matchingUid = Object.entries(emailsMap).find(
        ([, em]) => typeof em === 'string' && em.trim().toLowerCase() === cleanEmail,
      )?.[0];
      const matchedUser = matchingUid ? allUsers.find((u) => u.id === matchingUid) : undefined;
      if (!matchedUser || (await isGuestAccount(matchedUser.id))) {
        res.status(404).json({ error: 'Bu Gmail ünvanına bağlı hesab tapılmadı' });
        return;
      }

      const now = Date.now();
      if (
        !challenge ||
        challenge.used ||
        challenge.email !== cleanEmail ||
        challenge.username !== `__login__:${matchedUser.id}`
      ) {
        res.status(400).json({
          expired: true,
          error: 'OTP sorğusu tapılmadı və ya etibarsızdır. Zəhmət olmasa yenidən kod göndərin.',
        });
        return;
      }
      if (now > challenge.expiresAt) {
        res.status(400).json({
          expired: true,
          error: 'Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən kod göndərin.',
        });
        return;
      }
      if (challenge.attempts >= 10) {
        res.status(429).json({
          expired: true,
          error: 'Çox sayda səhv cəhd edildi. Zəhmət olmasa yeni OTP kodu göndərin.',
        });
        return;
      }

      const submittedHash = computeOtpCodeHash(challenge.id, cleanOtp, vKey);
      if (!timingSafeTextEqual(submittedHash, challenge.codeHash)) {
        await store.updateOtpChallenge({
          ...challenge,
          attempts: challenge.attempts + 1,
        });
        res.status(400).json({
          error: 'Daxil etdiyiniz 8 rəqəmli OTP kodu yanlışdır. Zəhmət olmasa yenidən yoxlayın.',
        });
        return;
      }

      await store.updateOtpChallenge({ ...challenge, used: true });
      const deviceKeys = resolveOtpDeviceKeys(req, res, vKey);
      clearFailedLoginAttempts(deviceKeys);

      const persistent = keepSignedIn !== false;
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = now + (persistent ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000);
      await store.createSession(token, matchedUser.id, expiresAt, persistent);
      setSessionCookie(req, res, token, persistent);

      markUserForeground(matchedUser.id, true, now);
      const [prevLastSeenMap, existingReadMap] = await Promise.all([
        store.getUserLastSeenMap(),
        store.getRoomReadMap(matchedUser.id),
      ]);
      if (typeof existingReadMap.__baseline__ !== 'number') {
        const prevSeen = prevLastSeenMap[matchedUser.id] || 0;
        const baseline = prevSeen > 0 ? prevSeen : matchedUser.created_at || 0;
        await store.markRoomRead(matchedUser.id, '__baseline__', baseline);
      }
      const [enrich, lastSeenMap] = await Promise.all([
        getUserEnrichmentMaps(),
        store.updateUserLastSeen(matchedUser.id, now),
      ]);
      const freshUser = (await store.getUserById(matchedUser.id)) || matchedUser;
      res.json({
        user: sanitizeWithEnrich(freshUser, enrich, lastSeenMap),
        sessionPersistent: persistent,
      });
    }),
  );

  app.post(
    '/api/auth/guest',
    asyncRoute(async (req, res) => {
      const now = Date.now();
      let username = '';
      for (let i = 0; i < 40; i++) {
        const candidate = `guest${generateRandomDigits(6)}`;
        if (
          !(await store.isUsernameTaken(candidate)) &&
          !(await store.isRoScrollHandleTaken(candidate))
        ) {
          username = candidate;
          break;
        }
      }
      if (!username) {
        username = `guest${String(now).slice(-6)}`;
      }
      let roHandle = username.toLowerCase();
      if (await store.isRoScrollHandleTaken(roHandle)) {
        roHandle = `${roHandle}_${generateRandomDigits(3)}`;
      }

      const vKey = await store.getVaultKey();
      const internalPassword = `gst_${crypto.randomBytes(12).toString('hex')}`;
      const roInternalPassword = `rgs_${crypto.randomBytes(12).toString('hex')}`;
      const userId = `guest-${crypto.randomUUID()}`;
      const created = await store.createUser({
        id: userId,
        username,
        password_hash: hashPassword(internalPassword),
        password_enc: encryptVaultPassword(internalPassword, vKey),
        phone: '',
        role: 'user',
        avatar_url: null,
        theme_mode: 'dark',
        unlocked_themes: '[]',
        active_msg_theme: 'none',
        first_login_completed: 1,
        can_change_phone: 0,
        created_at: now,
      });

      await store.setGuestAccount(created.id, now);
      await store.createRoScrollAccount({
        id: `rs-${crypto.randomUUID()}`,
        chat_user_id: created.id,
        handle: roHandle,
        display_name: username,
        password_hash: hashPassword(roInternalPassword),
        password_enc: encryptVaultPassword(roInternalPassword, vKey),
        avatar_url: null,
        bio: '',
        follower_boost: 0,
        tutorial_completed: 1,
        created_at: now,
      });

      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
      await store.createSession(token, created.id, expiresAt, false);
      setSessionCookie(req, res, token, false);

      markUserForeground(created.id, true, now);
      await store.markRoomRead(created.id, '__baseline__', now).catch(() => {});
      const [enrich, lastSeenMap] = await Promise.all([
        getUserEnrichmentMaps(),
        store.updateUserLastSeen(created.id, now),
      ]);

      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));

      res.json({
        user: sanitizeUser(
          created,
          enrich.badgesMap,
          enrich.plusMap,
          lastSeenMap,
          enrich.biosMap,
          enrich.bordersMap,
          enrich.priceOverrides,
          enrich.emailsMap,
          enrich.novaMap,
          enrich.guestMap,
        ),
        sessionPersistent: false,
        isGuest: true,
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
        await store.deleteSession(token);
        if (sess) {
          const isGuest = await isGuestAccount(sess.user.id).catch(() => false);
          if (isGuest) {
            await purgeUserCompletely(sess.user.id);
          } else {
            const now = Date.now();
            markUserForeground(sess.user.id, false, now);
            const lastSeenMap = await store.updateUserLastSeen(sess.user.id, now).catch(() => ({}));
            bgBroadcast(
              realtime.broadcastAll({
                type: 'presence:sync',
                onlineUserIds: computeOnlineUserIds(now),
                lastSeenByUser: lastSeenMap,
              }),
            );
          }
        }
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
      const enrich = await getUserEnrichmentMaps();
      const freshUser = (await store.getUserById(session.user.id)) || session.user;
      res.json({
        user: sanitizeWithEnrich(freshUser, enrich),
        sessionPersistent: session.isPersistent,
      });
    }),
  );

  // --- REGISTRATION REQUESTS (LOGIN SCREEN) ---
  app.post(
    '/api/auth/registration-request',
    asyncRoute(async (req, res) => {
      const requestedNameInput =
        typeof req.body?.requestedName === 'string' ? req.body.requestedName : '';
      if (hasWhitespace(requestedNameInput)) {
        res.status(400).json({ error: 'Ad hissəsində boşluq (SPACE) ola bilməz' });
        return;
      }
      const requestedNameRaw = requestedNameInput.trim();
      if (requestedNameRaw.length < 2 || requestedNameRaw.length > 40) {
        res.status(400).json({ error: 'Zəhmət olmasa adınızı daxil edin (2-40 simvol)' });
        return;
      }
      const reqId = `regreq-${crypto.randomUUID()}`;
      const claimToken = crypto.randomBytes(24).toString('hex');
      const claimTokenHash = crypto.createHash('sha256').update(claimToken).digest('hex');
      const now = Date.now();
      const rec: RegistrationRequestRecord = {
        id: reqId,
        requestedName: requestedNameRaw,
        claimTokenHash,
        status: 'pending',
        claimed: false,
        createdAt: now,
        resolvedAt: null,
      };
      await store.createRegistrationRequest(rec);

      const admins = await store.getAdmins();
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = 'Yeni qeydiyyat müraciəti';
        const body = `"${requestedNameRaw}" saytda qeydiyyatdan keçmək üçün müraciət etdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'registration_request',
          is_read: 0,
          created_at: now,
        });
        bgBroadcast(
          realtime.sendToUser(adm.id, {
            type: 'admin:registration-request',
            request: {
              id: rec.id,
              requestedName: rec.requestedName,
              status: rec.status,
              createdAt: rec.createdAt,
              resolvedAt: rec.resolvedAt,
            },
            notification: {
              id: notifId,
              title,
              body,
              type: 'registration_request',
              isRead: false,
              createdAt: now,
            },
          }),
        );
      }

      res.json({
        requestId: rec.id,
        claimToken,
        status: rec.status,
        requestedName: rec.requestedName,
      });
    }),
  );

  function verifyClaimToken(claimToken: string, storedHash: string): boolean {
    if (!claimToken || !storedHash) return false;
    const providedHash = crypto.createHash('sha256').update(claimToken).digest('hex');
    const a = Buffer.from(providedHash, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  }

  app.get(
    '/api/auth/registration-status',
    asyncRoute(async (req, res) => {
      const requestId = typeof req.query.requestId === 'string' ? req.query.requestId : '';
      const claimToken = typeof req.query.claimToken === 'string' ? req.query.claimToken : '';
      if (!requestId || !claimToken) {
        res.status(400).json({ error: 'Sorğu məlumatları natamamdır' });
        return;
      }
      const rec = await store.getRegistrationRequestById(requestId);
      if (!rec || !verifyClaimToken(claimToken, rec.claimTokenHash)) {
        res.status(404).json({ error: 'Qeydiyyat müraciəti tapılmadı' });
        return;
      }

      let username: string | null = rec.createdUsername || null;
      let password: string | null = null;
      if (
        (rec.status === 'approved_manual' || rec.status === 'approved_auto') &&
        rec.createdUserId &&
        !rec.claimed
      ) {
        const target = await store.getUserById(rec.createdUserId);
        if (target) {
          username = target.username;
          if (!target.first_login_completed && rec.createdPasswordEnc) {
            try {
              const vKey = await store.getVaultKey();
              password = decryptVaultPassword(rec.createdPasswordEnc, vKey);
            } catch {
              password = null;
            }
          }
        }
      }

      res.json({
        requestId: rec.id,
        status: rec.status,
        requestedName: rec.requestedName,
        username,
        password,
        claimed: Boolean(rec.claimed),
      });
    }),
  );

  app.post(
    '/api/auth/registration-claim',
    asyncRoute(async (req, res) => {
      const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
      const claimToken = typeof req.body?.claimToken === 'string' ? req.body.claimToken : '';
      const rec = await store.getRegistrationRequestById(requestId);
      if (!rec || !verifyClaimToken(claimToken, rec.claimTokenHash)) {
        res.status(403).json({ error: 'Qeydiyyat müraciəti təsdiqlənmədi' });
        return;
      }
      if (
        (rec.status !== 'approved_manual' && rec.status !== 'approved_auto') ||
        !rec.createdUserId
      ) {
        res.status(400).json({ error: 'Hesabınız hələ təsdiqlənməyib' });
        return;
      }
      const user = await store.getUserById(rec.createdUserId);
      if (!user) {
        res.status(404).json({ error: 'Yaradılan hesab tapılmadı' });
        return;
      }

      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
      await store.createSession(token, user.id, expiresAt, true);
      setSessionCookie(req, res, token, true);

      const now = Date.now();
      markUserForeground(user.id, true, now);
      await store.updateRegistrationRequest(rec.id, { claimed: true });
      await store.markRoomRead(user.id, '__baseline__', user.created_at || now).catch(() => {});
      const [enrich, lastSeenMap] = await Promise.all([
        getUserEnrichmentMaps(),
        store.updateUserLastSeen(user.id, now),
      ]);

      res.json({
        user: sanitizeWithEnrich(user, enrich, lastSeenMap),
        sessionPersistent: true,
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
      const isGuest = await isGuestAccount(authUser.id);
      const isEngaged = !isGuest && isForeground && req.body?.engaged === true;
      markUserForeground(authUser.id, isForeground, now);
      const [lastSeenMap, novaTick] = await Promise.all([
        store.updateUserLastSeen(authUser.id, now),
        isGuest
          ? Promise.resolve({
              record: {
                balance: 0,
                cycleActiveMs: 0,
                claimedTierIndex: -1,
                lastTickAt: now,
                totalActiveMs: 0,
                dailyEarnedNova: 0,
                updatedAt: now,
              },
              awardedNova: 0,
              awardedMilestones: [] as Array<{ minutes: number; reward: number; label: string }>,
            })
          : store.tickUserNovaActivity(authUser.id, isEngaged, now),
      ]);
      const onlineUserIds = computeOnlineUserIds(now);
      bgBroadcast(
        realtime.broadcastAll({
          type: 'presence:sync',
          onlineUserIds,
          lastSeenByUser: lastSeenMap,
        }),
      );
      bgBroadcast(
        realtime.broadcastAll({
          type: 'presence:last-seen',
          userId: authUser.id,
          lastSeenAt: now,
        }),
      );
      if (!isGuest && novaTick.awardedNova > 0) {
        const enrich = await getUserEnrichmentMaps();
        const sanitized = sanitizeWithEnrich(authUser, enrich);
        bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
      }
      res.json({
        ok: true,
        lastSeenAt: now,
        foreground: isForeground,
        onlineUserIds,
        novaBalance: isGuest ? 0 : novaTick.record.balance,
        novaCycleActiveMs: isGuest ? 0 : novaTick.record.cycleActiveMs,
        novaClaimedTierIndex: isGuest ? -1 : novaTick.record.claimedTierIndex,
        novaTotalActiveMs: isGuest ? 0 : novaTick.record.totalActiveMs,
        novaDailyEarned: isGuest ? 0 : novaTick.record.dailyEarnedNova ?? 0,
        awardedNova: isGuest ? 0 : novaTick.awardedNova,
        awardedMilestones: isGuest ? [] : novaTick.awardedMilestones,
      });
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
        email,
        emailChallengeId,
        emailOtpCode,
        avatarUrl,
        bio,
        themeMode,
        activeMsgTheme,
        activeAvatarBorder,
        firstLoginCompleted,
      } = req.body ?? {};

      const isGuest = await isGuestAccount(authUser.id);
      if (isGuest) {
        if (typeof username === 'string' && username !== authUser.username) {
          res.status(403).json({
            error: 'Tək istifadəlik hesabda istifadəçi adını dəyişmək olmaz.',
          });
          return;
        }
        if (typeof bio === 'string' && bio.trim().length > 0) {
          res.status(403).json({
            error: 'Tək istifadəlik hesabda biografi əlavə etmək olmaz.',
          });
          return;
        }
        if (avatarUrl !== undefined && avatarUrl !== null && avatarUrl !== authUser.avatar_url) {
          res.status(403).json({
            error: 'Tək istifadəlik hesabda profil şəkli seçmək olmaz.',
          });
          return;
        }
        if (
          (typeof activeMsgTheme === 'string' && activeMsgTheme !== 'none') ||
          (typeof activeAvatarBorder === 'string' && activeAvatarBorder !== 'none')
        ) {
          res.status(403).json({
            error: 'Tək istifadəlik hesabda mağaza, tema və kənarlıqlar bağlıdır.',
          });
          return;
        }
      }

      const emailsMapBefore = await store.getUserEmailsMap();
      const existingEmail = (emailsMapBefore[authUser.id] || '').trim().toLowerCase();
      const hasNewPassword = typeof password === 'string' && password.length > 0;
      const isValidComEmail = (v: string) =>
        !hasWhitespace(v) && /^[^\s@]+@[^\s@]+\.com$/i.test(v);

      let targetEmail = existingEmail;
      if (!isGuest) {
        if (typeof email === 'string') {
          if (hasWhitespace(email)) {
            res.status(400).json({ error: 'Gmail ünvanında boşluq (SPACE) ola bilməz' });
            return;
          }
          const trimmedEmail = email.trim();
          if (!trimmedEmail) {
            res.status(400).json({
              error: 'Gmail ünvanı mütləq daxil edilməlidir (məs: ad@gmail.com)',
            });
            return;
          }
          if (!isValidComEmail(trimmedEmail)) {
            res.status(400).json({
              error: 'Gmail ünvanı düzgün olmalı və sonu .com ilə bitməlidir (məs: ad@gmail.com)',
            });
            return;
          }
          targetEmail = trimmedEmail.toLowerCase();
        }

        if (!targetEmail) {
          res.status(400).json({
            error: 'Gmail ünvanı mütləq daxil edilməlidir (məs: ad@gmail.com)',
          });
          return;
        }

        const emailTakenByOther = Object.entries(emailsMapBefore).some(
          ([uid, em]) =>
            uid !== authUser.id && typeof em === 'string' && em.trim().toLowerCase() === targetEmail,
        );
        if (emailTakenByOther) {
          res.status(409).json({ error: 'Bu Gmail ünvanı artıq başqa hesaba bağlıdır' });
          return;
        }
      } else {
        targetEmail = '';
      }

      const needsEmailOtp = !isGuest && (!existingEmail || targetEmail !== existingEmail);
      let verifiedEmailChallenge: OtpChallengeRecord | null = null;
      const vKey = await store.getVaultKey();

      if (needsEmailOtp) {
        if (typeof emailChallengeId !== 'string' || !emailChallengeId.trim()) {
          res.status(400).json({
            error: 'Gmail ünvanını təsdiqləmək üçün əvvəlcə 8 rəqəmli OTP kodu göndərin',
          });
          return;
        }
        const cleanOtp = typeof emailOtpCode === 'string' ? emailOtpCode.trim() : '';
        if (!/^\d{8}$/.test(cleanOtp)) {
          res.status(400).json({ error: '8 rəqəmli OTP təsdiq kodunu tam daxil edin' });
          return;
        }
        const challenge = await store.getOtpChallenge(emailChallengeId.trim());
        const now = Date.now();
        if (
          !challenge ||
          challenge.used ||
          challenge.username !== `__profile__:${authUser.id}` ||
          challenge.email !== targetEmail
        ) {
          res.status(400).json({
            expired: true,
            error: 'OTP sorğusu tapılmadı və ya etibarsızdır. Zəhmət olmasa yenidən kod göndərin.',
          });
          return;
        }
        if (now > challenge.expiresAt) {
          res.status(400).json({
            expired: true,
            error: 'Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən kod göndərin.',
          });
          return;
        }
        if (challenge.attempts >= 10) {
          res.status(429).json({
            expired: true,
            error: 'Çox sayda səhv cəhd edildi. Zəhmət olmasa yeni OTP kodu göndərin.',
          });
          return;
        }
        const submittedHash = computeOtpCodeHash(challenge.id, cleanOtp, vKey);
        if (!timingSafeTextEqual(submittedHash, challenge.codeHash)) {
          await store.updateOtpChallenge({
            ...challenge,
            attempts: challenge.attempts + 1,
          });
          res.status(400).json({
            error: 'Daxil etdiyiniz 8 rəqəmli OTP kodu yanlışdır. Zəhmət olmasa yenidən yoxlayın.',
          });
          return;
        }
        verifiedEmailChallenge = challenge;
      }

      if (!authUser.first_login_completed && firstLoginCompleted === true) {
        if (!hasNewPassword || password.length < 4) {
          res.status(400).json({
            error: 'İlk girişdə yeni şifrə təyin etmək məcburidir (minimum 4 simvol, boşluqsuz).',
          });
          return;
        }
      }

      let nextUsername = authUser.username;
      if (!isGuest && typeof username === 'string' && username.length > 0 && username !== authUser.username) {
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

      let nextPassHash = authUser.password_hash;
      let nextPassEnc = authUser.password_enc;
      if (!isGuest && typeof password === 'string' && password.length > 0) {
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
      const canSetInitialPhone = !authUser.phone;
      if (!isGuest && typeof phone === 'string' && phone !== authUser.phone) {
        if (authUser.role !== 'admin' && !authUser.can_change_phone && !canSetInitialPhone) {
          res
            .status(403)
            .json({ error: 'Nömrəni dəyişdirmək üçün WChat Admin-dən icazə almalısınız' });
          return;
        }
        if (phone.length > 0) {
          if (hasWhitespace(phone)) {
            res.status(400).json({
              error: 'Əlaqə nömrəsində boşluq (SPACE) ola bilməz',
            });
            return;
          }
          nextPhone = phone;
          if (authUser.role !== 'admin') {
            nextCanChangePhone = 0;
          }
        }
      }

      const nextAvatar = isGuest
        ? null
        : avatarUrl === null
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
          if (
            unlocked.includes(requestedTheme) ||
            (userHasUltraPlus &&
              ULTRAPLUS_UNLOCKED_GAMING_THEMES.includes(requestedTheme as GamingMsgTheme))
          ) {
            if (!unlocked.includes(requestedTheme)) {
              unlocked = [...unlocked, requestedTheme];
            }
            nextMsgTheme = requestedTheme;
          } else {
            res.status(403).json({ error: 'Bu mesaj teması sizin üçün kilidlidir' });
            return;
          }
        } else if (
          userHasUltraPlus &&
          ULTRAPLUS_UNLOCKED_COLOR_THEMES.includes(requestedTheme)
        ) {
          if (!unlocked.includes(requestedTheme)) {
            unlocked = [...unlocked, requestedTheme];
          }
          nextMsgTheme = requestedTheme;
        } else if (PLUS_ONLY_MSG_THEME_IDS.includes(requestedTheme)) {
          if (!userHasPlus) {
            res
              .status(403)
              .json({ error: 'Bu mesaj rəngini almaq üçün WChat Plus üzvlüyü lazımdır' });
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

      if (verifiedEmailChallenge) {
        await store.updateOtpChallenge({ ...verifiedEmailChallenge, used: true });
      }

      if (!isGuest && typeof bio === 'string') {
        await store.setUserBio(authUser.id, bio);
      }

      if (!isGuest && targetEmail && targetEmail !== existingEmail) {
        await store.setUserEmail(authUser.id, targetEmail);
      }

      if (typeof activeAvatarBorder === 'string' && ALL_BORDER_IDS.includes(activeAvatarBorder as BorderId)) {
        const bordersMapBefore = await store.getUserBordersMap();
        const curBorders = resolveUserBorders(authUser.id, bordersMapBefore, userHasUltraPlus);
        const baseUnlocked = bordersMapBefore[authUser.id]?.unlocked || [];
        const requestedBorder = activeAvatarBorder as BorderId;
        if (requestedBorder === 'none') {
          await store.setUserBorders(
            authUser.id,
            { unlocked: baseUnlocked, active: 'none' },
            userHasUltraPlus,
          );
        } else if (curBorders.unlocked.includes(requestedBorder as LockedBorderId)) {
          await store.setUserBorders(
            authUser.id,
            {
              unlocked: baseUnlocked,
              active: requestedBorder,
            },
            userHasUltraPlus,
          );
        } else {
          res.status(403).json({ error: 'Bu profil kənarlığı sizin üçün kilidlidir' });
          return;
        }
      }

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

      const enrich = await getUserEnrichmentMaps();
      const sanitizedMe = sanitizeWithEnrich(updated, enrich);
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitizedMe }));
      res.json({ user: sanitizedMe });
    }),
  );

  app.post(
    '/api/profile/request-phone-change',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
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

  // --- FRIENDS, USER SEARCH & USER GROUPS ---
  app.get(
    '/api/users/search',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLocaleLowerCase('az') : '';
      if (!q) {
        res.json({ users: [] });
        return;
      }
      const [rawUsers, { badgesMap, plusMap, lastSeenMap, biosMap, bordersMap, guestMap }, friendIds] =
        await Promise.all([
          store.getAllUsers(),
          getUserEnrichmentMaps(),
          store.getFriendsForUser(authUser.id),
        ]);
      const friendSet = new Set(friendIds);
      const matched = rawUsers
        .filter(
          (u) =>
            u.id !== authUser.id &&
            u.username.toLocaleLowerCase('az').includes(q),
        )
        .slice(0, 25)
        .map((u) => ({
          ...getPublicUser(u, badgesMap, plusMap, lastSeenMap, biosMap, bordersMap, guestMap),
          isFriend: friendSet.has(u.id),
        }));
      res.json({ users: matched });
    }),
  );

  app.post(
    '/api/friends',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '';
      if (!targetUserId || targetUserId === authUser.id) {
        res.status(400).json({ error: 'Keçərli istifadəçi seçilməyib' });
        return;
      }
      const target = await store.getUserById(targetUserId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }
      const friendIds = await store.addFriend(authUser.id, targetUserId);
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'friends:updated', friendIds }));
      res.json({ friendIds });
    }),
  );

  app.delete(
    '/api/friends/:targetUserId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const targetUserId = req.params.targetUserId;
      const friendIds = await store.removeFriend(authUser.id, targetUserId);
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'friends:updated', friendIds }));
      res.json({ friendIds });
    }),
  );

  app.post(
    '/api/groups',
    requireAuth,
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
        name: name.trim().slice(0, 60),
        avatarUrl: safeAvatar,
        createdBy: authUser.id,
        createdAt: Date.now(),
        memberIds: Array.from(membersSet),
      });

      bgBroadcast(realtime.sendToUsers(groupObj.memberIds, { type: 'group:upsert', group: groupObj }));
      res.json({ group: groupObj });
    }),
  );

  app.patch(
    '/api/groups/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }
      if (existing.createdBy !== authUser.id) {
        res.status(403).json({ error: 'Yalnız qrupu yaradan şəxs redaktə edə bilər' });
        return;
      }
      const { name, avatarUrl, memberIds } = req.body ?? {};
      const nextName =
        typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : existing.name;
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
      bgBroadcast(realtime.sendToUsers(nextMembers, { type: 'group:upsert', group: groupObj }));
      if (removedMembers.length > 0) {
        bgBroadcast(realtime.sendToUsers(removedMembers, { type: 'group:removed', groupId }));
      }
      res.json({ group: groupObj });
    }),
  );

  app.delete(
    '/api/groups/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }
      if (existing.createdBy !== authUser.id) {
        res.status(403).json({ error: 'Yalnız qrupu yaradan şəxs qrupu silə bilər' });
        return;
      }
      const members = existing.memberIds || [];
      await store.deleteGroup(groupId);
      bgBroadcast(realtime.sendToUsers(members, { type: 'group:removed', groupId }));
      res.json({ ok: true });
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
      const [
        rawUsers,
        badgesMap,
        repliesMap,
        plusMap,
        plusReqs,
        themeReqs,
        borderReqs,
        novaReqs,
        regReqs,
        allReadsMap,
        deliveredMapRaw,
        friendIds,
        biosMap,
        bordersMap,
        priceOverrides,
        emailsMap,
        novaMap,
        guestMap,
        novaSendDisabledMap,
      ] = await Promise.all([
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getMessageRepliesMap(),
        store.getUserPlusMap(),
        store.getPlusRequests(),
        store.getThemeRequests(),
        store.getBorderRequests(),
        store.getNovaRequests(),
        store.getRegistrationRequests(),
        store.getAllRoomReadsMap(),
        store.getRoomDeliveredMap(),
        store.getFriendsForUser(authUser.id),
        store.getUserBiosMap(),
        store.getUserBordersMap(),
        store.getPriceOverrides(),
        store.getUserEmailsMap(),
        store.getUserNovaMap(),
        store.getGuestAccountsMap(),
        store.getNovaSendDisabledMap(),
      ]);
      const isMeGuest = Boolean(guestMap[authUser.id]);
      const readMap = allReadsMap[authUser.id] || {};
      let fallbackBaseline = readMap.__baseline__;
      if (typeof fallbackBaseline !== 'number') {
        fallbackBaseline = prevLastSeen > 0 ? prevLastSeen : authUser.created_at || 0;
        await store.markRoomRead(authUser.id, '__baseline__', fallbackBaseline);
      }
      const allUsers = rawUsers.map((u) =>
        getPublicUser(u, badgesMap, plusMap, lastSeenMap, biosMap, bordersMap, guestMap),
      );
      const groups = await store.getGroupsForUser(authUser.id);
      const groupByIdMap = new Map(groups.map((g) => [g.id, g]));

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

      const roomsToMarkDelivered: string[] = [];
      for (const [rk, last] of Object.entries(lastRows)) {
        if (last.sender_id !== authUser.id) {
          const prevDel = deliveredMapRaw[rk]?.[authUser.id] || 0;
          if (last.created_at > prevDel) {
            roomsToMarkDelivered.push(rk);
          }
        }
      }
      const deliveredMap =
        roomsToMarkDelivered.length > 0
          ? await store.markRoomsDeliveredBatch(authUser.id, roomsToMarkDelivered, now)
          : deliveredMapRaw;

      const receiptsByRoom: Record<
        string,
        { deliveredByUser: Record<string, number>; readByUser: Record<string, number> }
      > = {};
      for (const rk of accessibleRooms) {
        let participants: string[] = [];
        if (rk.startsWith('dm:')) {
          const parts = rk.split(':');
          if (parts.length === 3) participants = [parts[1], parts[2]];
        } else if (rk.startsWith('group:')) {
          const gid = rk.slice('group:'.length);
          participants = groupByIdMap.get(gid)?.memberIds || [];
        }
        const receipts = buildRoomReceipts(rk, participants, allReadsMap, deliveredMap);
        receiptsByRoom[rk] = receipts;
        if (roomsToMarkDelivered.includes(rk) && participants.length > 0) {
          bgBroadcast(
            realtime.sendToUsers(participants, {
              type: 'chat:receipt',
              roomKey: rk,
              deliveredByUser: receipts.deliveredByUser,
              readByUser: receipts.readByUser,
            }),
          );
        }
      }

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

      const notifications = isMeGuest ? [] : await store.getNotifications(authUser.id, 40);
      const pendingPhoneRequest = isMeGuest ? false : await store.hasPendingPhoneRequest(authUser.id);
      const pendingPlusReqsCount = plusReqs.filter((r) => r.status === 'pending').length;
      const pendingThemeReqsCount = themeReqs.filter((r) => r.status === 'pending').length;
      const pendingBorderReqsCount = borderReqs.filter((r) => r.status === 'pending').length;
      const pendingNovaReqsCount = novaReqs.filter((r) => r.status === 'pending').length;
      const pendingRegReqsCount = regReqs.filter((r) => r.status === 'pending').length;
      const adminPendingRequestsCount =
        authUser.role === 'admin'
          ? (await store.countPendingPhoneRequests()) +
            pendingPlusReqsCount +
            pendingThemeReqsCount +
            pendingBorderReqsCount +
            pendingNovaReqsCount +
            pendingRegReqsCount
          : 0;

      res.json({
        me: sanitizeUser(
          authUser,
          badgesMap,
          plusMap,
          lastSeenMap,
          biosMap,
          bordersMap,
          priceOverrides,
          emailsMap,
          novaMap,
          guestMap,
          novaSendDisabledMap,
        ),
        users: allUsers,
        friendIds,
        groups,
        lastMessages,
        unreadByRoom,
        receiptsByRoom,
        pricing: isMeGuest ? {} : buildPricingSnapshot(priceOverrides, now),
        onlineUserIds: computeOnlineUserIds(now),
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
    '/api/chat/delivered',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const roomKey = typeof req.body?.roomKey === 'string' ? req.body.roomKey : '';
      if (!roomKey || !(await store.canAccessRoom(authUser.id, roomKey))) {
        res.status(403).json({ error: 'Bu söhbət otağına giriş icazəniz yoxdur' });
        return;
      }
      const deliveredAt =
        typeof req.body?.deliveredAt === 'number' && Number.isFinite(req.body.deliveredAt)
          ? req.body.deliveredAt
          : Date.now();
      const [roomDelivered, allReadsMap, participants] = await Promise.all([
        store.markRoomDelivered(authUser.id, roomKey, deliveredAt),
        store.getAllRoomReadsMap(),
        store.getRoomParticipantIds(roomKey),
      ]);
      const receipts = buildRoomReceipts(roomKey, participants, allReadsMap, {
        [roomKey]: roomDelivered,
      });
      bgBroadcast(
        realtime.sendToUsers(participants, {
          type: 'chat:receipt',
          roomKey,
          deliveredByUser: receipts.deliveredByUser,
          readByUser: receipts.readByUser,
        }),
      );
      res.json({ ok: true, ...receipts });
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
      await Promise.all([
        store.markRoomRead(authUser.id, roomKey, readAt),
        store.markRoomDelivered(authUser.id, roomKey, readAt),
      ]);
      const [allReadsMap, deliveredMap, participants] = await Promise.all([
        store.getAllRoomReadsMap(),
        store.getRoomDeliveredMap(),
        store.getRoomParticipantIds(roomKey),
      ]);
      const receipts = buildRoomReceipts(roomKey, participants, allReadsMap, deliveredMap);
      bgBroadcast(
        realtime.sendToUsers(participants, {
          type: 'chat:receipt',
          roomKey,
          deliveredByUser: receipts.deliveredByUser,
          readByUser: receipts.readByUser,
        }),
      );
      res.json({ ok: true, readAt, ...receipts });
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
      const now = Date.now();
      await store.markRoomDelivered(authUser.id, roomKey, now).catch(() => {});
      const [rows, repliesMap, allReadsMap, deliveredMap, participants] = await Promise.all([
        store.getMessages(roomKey, 500),
        store.getMessageRepliesMap(),
        store.getAllRoomReadsMap(),
        store.getRoomDeliveredMap(),
        store.getRoomParticipantIds(roomKey),
      ]);
      const receipts = buildRoomReceipts(roomKey, participants, allReadsMap, deliveredMap);
      bgBroadcast(
        realtime.sendToUsers(participants, {
          type: 'chat:receipt',
          roomKey,
          deliveredByUser: receipts.deliveredByUser,
          readByUser: receipts.readByUser,
        }),
      );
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
        receipts,
      });
    }),
  );

  app.post(
    '/api/chat/messages',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const { roomKey, type, content, mediaUrl, replyTo, clientTempId } = req.body ?? {};
      if (typeof roomKey !== 'string') {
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

      const [canAccess, plusMap, participants, allReadsMap, deliveredMap] = await Promise.all([
        store.canAccessRoom(authUser.id, roomKey),
        store.getUserPlusMap(),
        store.getRoomParticipantIds(roomKey),
        store.getAllRoomReadsMap(),
        store.getRoomDeliveredMap(),
      ]);

      if (!canAccess) {
        res.status(403).json({ error: 'Bu otağa mesaj göndərmək icazəniz yoxdur' });
        return;
      }

      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(authUser.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }
      const userPlusTier = getUserPlusTier(plusMap[authUser.id]);
      const userHasPlus = userPlusTier !== 'none';
      const userHasUltraPlus = userPlusTier === 'ultraplus';
      const curTheme = authUser.active_msg_theme;
      const isGamingTheme = GAMING_MSG_THEME_IDS.includes(curTheme as GamingMsgTheme);
      const isUltraColor = ULTRAPLUS_UNLOCKED_COLOR_THEMES.includes(curTheme);
      const isUltraGaming = ULTRAPLUS_UNLOCKED_GAMING_THEMES.includes(
        curTheme as GamingMsgTheme,
      );
      const canUseTheme =
        curTheme !== 'none' &&
        (isGamingTheme
          ? unlocked.includes(curTheme) || (userHasUltraPlus && isUltraGaming)
          : (userHasUltraPlus && isUltraColor) ||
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

      const activeRecipients = participants.filter(
        (pid) => pid !== authUser.id && isUserActiveOnSite(pid, createdAt),
      );

      await Promise.all([
        store.insertMessage({
          id: msgId,
          room_key: roomKey,
          sender_id: authUser.id,
          type: msgType,
          content: textContent,
          media_url: safeMediaUrl,
          msg_theme: activeTheme,
          created_at: createdAt,
        }),
        cleanReplyTo ? store.saveMessageReply(msgId, cleanReplyTo) : Promise.resolve(),
      ]);

      // Update read/delivered stamps in background and compute immediate in-memory receipts
      bgBroadcast(
        Promise.all([
          store.markRoomRead(authUser.id, roomKey, createdAt).catch(() => {}),
          store.markRoomDelivered(authUser.id, roomKey, createdAt).catch(() => {}),
          ...activeRecipients.map((pid) =>
            store.markRoomDelivered(pid, roomKey, createdAt).catch(() => {}),
          ),
        ]),
      );

      const receipts = buildRoomReceipts(roomKey, participants, allReadsMap, deliveredMap);
      receipts.readByUser[authUser.id] = Math.max(receipts.readByUser[authUser.id] || 0, createdAt);
      receipts.deliveredByUser[authUser.id] = Math.max(
        receipts.deliveredByUser[authUser.id] || 0,
        createdAt,
      );
      for (const pid of activeRecipients) {
        receipts.deliveredByUser[pid] = Math.max(receipts.deliveredByUser[pid] || 0, createdAt);
      }

      const safeTempId =
        typeof clientTempId === 'string' && clientTempId.trim()
          ? clientTempId.trim().slice(0, 100)
          : undefined;

      const payload = {
        id: msgId,
        ...(safeTempId ? { clientTempId: safeTempId } : {}),
        roomKey,
        senderId: authUser.id,
        type: msgType,
        content: textContent,
        mediaUrl: safeMediaUrl,
        msgTheme: activeTheme,
        createdAt,
        replyTo: cleanReplyTo,
      };

      bgBroadcast(
        realtime.sendToUsers(participants, {
          type: 'chat:message',
          message: payload,
          receipts,
        }),
      );

      // Do not send Web Push notifications to recipients who are currently active on the site
      const offlinePushRecipients = participants.filter(
        (id) => id !== authUser.id && !isUserActiveOnSite(id, createdAt),
      );
      if (offlinePushRecipients.length > 0) {
        bgBroadcast(
          (async () => {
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
            });
          })(),
        );
      }

      res.json({ message: payload, receipts });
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda bildirişlər bağlıdır.',
        )
      ) {
        return;
      }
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
      const now = Date.now();
      const [
        vKey,
        usersRaw,
        enrich,
        plusRequests,
        themeRequests,
        borderRequests,
        novaRequests,
        registrationRequests,
        groups,
        phoneRequests,
        roscroll,
        tasksConfig,
      ] = await Promise.all([
        store.getVaultKey(),
        store.getAllUsers(),
        getUserEnrichmentMaps(),
        store.getPlusRequests(),
        store.getThemeRequests(),
        store.getBorderRequests(),
        store.getNovaRequests(),
        store.getRegistrationRequests(),
        store.getAllGroups(),
        store.getAllPhoneRequestsWithUsers(),
        buildAdminRoScrollOverview(),
        store.getTasksConfig(),
      ]);
      const users = usersRaw.map((u) => ({
        ...sanitizeWithEnrich(u, enrich),
        passwordPlain: decryptVaultPassword(u.password_enc, vKey),
      }));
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
        borderRequests,
        novaRequests,
        registrationRequests: registrationRequests.map((r) => ({
          id: r.id,
          requestedName: r.requestedName,
          status: r.status,
          mode: r.mode,
          createdUserId: r.createdUserId,
          createdUsername: r.createdUsername,
          createdPasswordPlain: r.createdPasswordEnc
            ? decryptVaultPassword(r.createdPasswordEnc, vKey)
            : null,
          createdAt: r.createdAt,
          resolvedAt: r.resolvedAt,
        })),
        pricing: buildPricingSnapshot(enrich.priceOverrides, now),
        roscroll,
        tasksConfig,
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
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda bildirişlər bağlıdır.',
        )
      ) {
        return;
      }
      const keys = await store.getOrCreateVapidKeys();
      res.json({ publicKey: keys.publicKey });
    }),
  );

  app.post(
    '/api/push/subscribe',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda bildirişlər bağlıdır.',
        )
      ) {
        return;
      }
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
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda bildirişlər bağlıdır.',
        )
      ) {
        return;
      }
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
      const {
        username,
        password,
        phone,
        avatarUrl,
        role,
        unlockedThemes,
        badges,
        registrationRequestId,
      } = req.body ?? {};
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
      const passwordEnc = encryptVaultPassword(password, vKey);

      const created = await store.createUser({
        id: userId,
        username,
        password_hash: hashPassword(password),
        password_enc: passwordEnc,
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

      if (typeof registrationRequestId === 'string' && registrationRequestId.trim()) {
        await store
          .updateRegistrationRequest(registrationRequestId.trim(), {
            status: 'approved_manual',
            mode: 'manual',
            createdUserId: userId,
            createdUsername: username,
            createdPasswordEnc: passwordEnc,
            resolvedAt: Date.now(),
          })
          .catch(() => {});
      }

      const enrich = await getUserEnrichmentMaps();
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({
        user: {
          ...sanitizeUser(
            created,
            enrich.badgesMap,
            enrich.plusMap,
            enrich.lastSeenMap,
            enrich.biosMap,
            enrich.bordersMap,
            enrich.priceOverrides,
            enrich.emailsMap,
            enrich.novaMap,
          ),
          passwordPlain: password,
        },
      });
    }),
  );

  app.post(
    '/api/admin/registration-requests/:id/auto',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const regReq = await store.getRegistrationRequestById(req.params.id);
      if (!regReq) {
        res.status(404).json({ error: 'Qeydiyyat müraciəti tapılmadı' });
        return;
      }
      if (regReq.status !== 'pending') {
        res.status(409).json({ error: 'Bu müraciət artıq cavablandırılıb' });
        return;
      }

      const allUsers = await store.getAllUsers();
      const existingLower = new Set(allUsers.map((u) => normalizeUsernameForLookup(u.username)));
      const vKey = await store.getVaultKey();
      const existingPassLower = new Set(
        allUsers.map((u) => decryptVaultPassword(u.password_enc, vKey).toLowerCase()),
      );

      let username = '';
      for (let i = 0; i < 64; i++) {
        const cand = `user${generateRandomDigits(4)}`;
        if (!existingLower.has(cand.toLowerCase()) && !(await store.isUsernameTaken(cand))) {
          username = cand;
          break;
        }
      }
      if (!username) {
        username = `user${crypto.randomInt(100000, 999999)}`;
      }

      let password = '';
      for (let i = 0; i < 64; i++) {
        const cand = `user${generateRandomDigits(10)}`;
        if (!existingPassLower.has(cand.toLowerCase())) {
          password = cand;
          break;
        }
      }
      if (!password) {
        password = `user${Date.now().toString().slice(-10)}`;
      }

      const userId = `user-${crypto.randomUUID()}`;
      const passwordEnc = encryptVaultPassword(password, vKey);
      const now = Date.now();

      const created = await store.createUser({
        id: userId,
        username,
        password_hash: hashPassword(password),
        password_enc: passwordEnc,
        phone: '',
        role: 'user',
        avatar_url: null,
        theme_mode: 'dark',
        unlocked_themes: '[]',
        active_msg_theme: 'none',
        first_login_completed: 0,
        can_change_phone: 0,
        created_at: now,
      });

      const updatedReq = await store.updateRegistrationRequest(regReq.id, {
        status: 'approved_auto',
        mode: 'auto',
        createdUserId: userId,
        createdUsername: username,
        createdPasswordEnc: passwordEnc,
        resolvedAt: now,
      });

      const enrich = await getUserEnrichmentMaps();
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));

      res.json({
        ok: true,
        user: {
          ...sanitizeUser(
            created,
            enrich.badgesMap,
            enrich.plusMap,
            enrich.lastSeenMap,
            enrich.biosMap,
            enrich.bordersMap,
            enrich.priceOverrides,
            enrich.emailsMap,
            enrich.novaMap,
            enrich.guestMap,
          ),
          passwordPlain: password,
        },
        request: updatedReq
          ? {
              id: updatedReq.id,
              requestedName: updatedReq.requestedName,
              status: updatedReq.status,
              mode: updatedReq.mode,
              createdUserId: updatedReq.createdUserId,
              createdUsername: updatedReq.createdUsername,
              createdPasswordPlain: password,
              createdAt: updatedReq.createdAt,
              resolvedAt: updatedReq.resolvedAt,
            }
          : null,
      });
    }),
  );

  app.post(
    '/api/admin/registration-requests/:id/reject',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const regReq = await store.getRegistrationRequestById(req.params.id);
      if (!regReq) {
        res.status(404).json({ error: 'Qeydiyyat müraciəti tapılmadı' });
        return;
      }
      const updatedReq = await store.updateRegistrationRequest(regReq.id, {
        status: 'rejected',
        resolvedAt: Date.now(),
      });
      res.json({
        ok: true,
        request: updatedReq
          ? {
              id: updatedReq.id,
              requestedName: updatedReq.requestedName,
              status: updatedReq.status,
              mode: updatedReq.mode,
              createdUserId: updatedReq.createdUserId,
              createdUsername: updatedReq.createdUsername,
              createdPasswordPlain: null,
              createdAt: updatedReq.createdAt,
              resolvedAt: updatedReq.resolvedAt,
            }
          : null,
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
      if (await isGuestAccount(targetId)) {
        res.status(400).json({ error: 'Tək istifadəlik guest hesabı redaktə edilə bilməz' });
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
        bio,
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
      if (typeof bio === 'string') {
        await store.setUserBio(targetId, bio.trim().slice(0, 220));
      }

      const enrich = await getUserEnrichmentMaps();
      const sanitizedUpdated = sanitizeUser(
        updated,
        enrich.badgesMap,
        enrich.plusMap,
        enrich.lastSeenMap,
        enrich.biosMap,
        enrich.bordersMap,
        enrich.priceOverrides,
        enrich.emailsMap,
        enrich.novaMap,
        enrich.guestMap,
      );
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(targetId, { type: 'me:updated', user: sanitizedUpdated }));
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));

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
      await purgeUserCompletely(targetId);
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

      bgBroadcast(realtime.sendToUsers(groupObj.memberIds, { type: 'group:upsert', group: groupObj }));
      res.json({ group: groupObj });
    }),
  );

  app.patch(
    '/api/admin/groups/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }
      if (existing.createdBy !== authUser.id) {
        res.status(403).json({ error: 'Qrupu yalnız onu yaradan şəxs redaktə edə bilər' });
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
      bgBroadcast(realtime.sendToUsers(nextMembers, { type: 'group:upsert', group: groupObj }));
      if (removedMembers.length > 0) {
        bgBroadcast(realtime.sendToUsers(removedMembers, { type: 'group:removed', groupId }));
      }
      res.json({ group: groupObj });
    }),
  );

  app.delete(
    '/api/admin/groups/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }
      if (existing.createdBy !== authUser.id) {
        res.status(403).json({ error: 'Qrupu yalnız onu yaradan şəxs silə bilər' });
        return;
      }
      const members = existing.memberIds || [];
      await store.deleteGroup(groupId);
      bgBroadcast(realtime.sendToUsers(members, { type: 'group:removed', groupId }));
      res.json({ ok: true });
    }),
  );

  app.patch(
    '/api/admin/groups/:id/avatar',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const groupId = req.params.id;
      const existing = await store.getGroupById(groupId);
      if (!existing) {
        res.status(404).json({ error: 'Qrup tapılmadı' });
        return;
      }
      const { avatarUrl } = req.body ?? {};
      if (!isValidMediaUrl(avatarUrl)) {
        res.status(400).json({ error: 'Keçərli qrup profil şəkli tələb olunur' });
        return;
      }
      const groupObj = await store.updateGroup(groupId, {
        name: existing.name,
        avatarUrl,
      });
      bgBroadcast(realtime.sendToUsers(groupObj.memberIds, { type: 'group:upsert', group: groupObj }));
      res.json({ group: groupObj });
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
        decision === 'approved' ? 'WChat Admin icazə verdi' : 'WChat Admin istəyi rədd etdi';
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

      const [updatedUser, enrich] = await Promise.all([
        store.getUserById(pr.user_id),
        getUserEnrichmentMaps(),
      ]);
      if (updatedUser) {
        bgBroadcast(
          realtime.sendToUser(pr.user_id, {
            type: 'phone:resolved',
            decision,
            user: sanitizeUser(
              updatedUser,
              enrich.badgesMap,
              enrich.plusMap,
              enrich.lastSeenMap,
              enrich.biosMap,
              enrich.bordersMap,
              enrich.priceOverrides,
              enrich.emailsMap,
              enrich.novaMap,
            ),
            notification: {
              id: notifId,
              title,
              body,
              type: `phone_${decision}`,
              isRead: false,
              createdAt: now,
            },
          }),
        );
      }

      res.json({ ok: true, decision });
    }),
  );

  // --- ROSCROLL SOCIAL VIDEO PLATFORM ROUTES ---
  function normalizeRoHandle(raw: string): string {
    return raw.trim().replace(/^@+/, '').toLowerCase();
  }

  async function buildRoScrollSnapshot(viewerChatUserId: string) {
    const [accountsRaw, postsRaw, follows, likes, commentCounts, chatUsers, badgesMap, plusMap, bordersMap] =
      await Promise.all([
        store.getAllRoScrollAccounts(),
        store.getAllRoScrollPosts(),
        store.getAllRoScrollFollows(),
        store.getAllRoScrollLikes(),
        store.getAllRoScrollCommentCounts(),
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserBordersMap(),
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
    const getRoBorder = (chatUserId: string | null): BorderId => {
      if (!chatUserId) return 'none';
      return resolveUserBorders(
        chatUserId,
        bordersMap,
        getRoPlusTier(chatUserId) === 'ultraplus',
      ).active;
    };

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
      avatarBorder: getRoBorder(a.chat_user_id),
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
        authorDisplayName: author?.display_name || 'WScroll İstifadəçisi',
        authorAvatarUrl: author?.avatar_url || null,
        authorAvatarBorder: getRoBorder(author?.chat_user_id || null),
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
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
        res.status(400).json({ error: 'WScroll şifrəsi minimum 4 simvol olmalıdır' });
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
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
        res.status(401).json({ error: 'WScroll takma adı və ya şifrəsi yanlışdır' });
        return;
      }

      await store.unlinkRoScrollChatUser(authUser.id);
      await store.updateRoScrollAccount(acc.id, {
        chat_user_id: authUser.id,
        tutorial_completed: 1,
      });

      const snap = await buildRoScrollSnapshot(authUser.id);
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda WScroll profilini dəyişmək olmaz.',
        )
      ) {
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(404).json({ error: 'WScroll hesabınız tapılmadı' });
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Paylaşım etmək üçün əvvəlcə WScroll hesabı yaradın' });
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Bəyənmək üçün əvvəlcə WScroll hesabınıza daxil olun' });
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      }
      res.json({ counted, viewsCount });
    }),
  );

  app.get(
    '/api/roscroll/posts/:id/comments',
    requireAuth,
    asyncRoute(async (req, res) => {
      const [commentsRaw, accountsRaw, chatUsers, badgesMap, plusMap, bordersMap] = await Promise.all([
        store.getRoScrollComments(req.params.id),
        store.getAllRoScrollAccounts(),
        store.getAllUsers(),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserBordersMap(),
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
          authorDisplayName: a?.display_name || 'WScroll İstifadəçisi',
          authorAvatarUrl: a?.avatar_url || null,
          authorAvatarBorder: cu
            ? resolveUserBorders(
                cu.id,
                bordersMap,
                getUserPlusTier(plusMap[cu.id]) === 'ultraplus',
              ).active
            : 'none',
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Yorum yazmaq üçün əvvəlcə WScroll hesabınıza daxil olun' });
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
      const [created, badgesMap, plusMap, bordersMap] = await Promise.all([
        store.createRoScrollComment({
          id: `rscmt-${crypto.randomUUID()}`,
          post_id: post.id,
          author_id: myAcc.id,
          content: content.slice(0, 400),
          created_at: Date.now(),
        }),
        store.getUserBadgesMap(),
        store.getUserPlusMap(),
        store.getUserBordersMap(),
      ]);
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({
        comment: {
          id: created.id,
          postId: created.post_id,
          authorId: created.author_id,
          authorHandle: myAcc.handle,
          authorDisplayName: myAcc.display_name,
          authorAvatarUrl: myAcc.avatar_url,
          authorAvatarBorder: resolveUserBorders(
            authUser.id,
            bordersMap,
            getUserPlusTier(plusMap[authUser.id]) === 'ultraplus',
          ).active,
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
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/roscroll/accounts/:id/follow',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (
        await rejectIfGuest(
          authUser.id,
          res,
          'Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür.',
        )
      ) {
        return;
      }
      const myAcc = await store.getRoScrollAccountByChatUserId(authUser.id);
      if (!myAcc) {
        res.status(403).json({ error: 'Takib etmək üçün əvvəlcə WScroll hesabınıza daxil olun' });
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
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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
        res.status(404).json({ error: 'WScroll hesabı tapılmadı' });
        return;
      }
      const follows = await store.getAllRoScrollFollows();
      const realFollowers = follows.filter((f) => f.following_id === acc.id).length;
      const delta = mode === 'remove' ? -qty : qty;
      const nextBoost = Math.max(-realFollowers, (acc.follower_boost || 0) + delta);
      await store.updateRoScrollAccount(acc.id, { follower_boost: nextBoost });

      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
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

      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      const overview = await buildAdminRoScrollOverview();
      res.json(overview);
    }),
  );

  // --- HICHAT PLUS MEMBERSHIP & PAYMENTS ---
  async function grantPlusMonthsForUser(
    userId: string,
    monthsToAdd: number,
    provider: 'stripe' | 'manual' | 'admin' | 'nova',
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

    // Auto-unlock Plus themes (2 colors) or UltraPlus perks (2 colors + 2 gaming themes + 2 borders)
    const u = await store.getUserById(userId);
    if (u) {
      let unlocked: string[] = [];
      try {
        unlocked = JSON.parse(u.unlocked_themes || '[]');
      } catch {
        unlocked = [];
      }
      const themesToGrant =
        effectiveTier === 'ultraplus'
          ? [...ULTRAPLUS_UNLOCKED_COLOR_THEMES, ...ULTRAPLUS_UNLOCKED_GAMING_THEMES]
          : PLUS_ONLY_MSG_THEME_IDS;
      const nextUnlocked = Array.from(new Set([...unlocked, ...themesToGrant]));
      if (nextUnlocked.length !== unlocked.length) {
        await store.updateUser(userId, { unlocked_themes: JSON.stringify(nextUnlocked) });
      }
      if (effectiveTier === 'ultraplus') {
        const bordersMap = await store.getUserBordersMap();
        const prevBorders = bordersMap[userId];
        const prevUnlocked = Array.isArray(prevBorders?.unlocked)
          ? prevBorders.unlocked.filter((b): b is LockedBorderId => LOCKED_BORDER_IDS.includes(b))
          : [];
        const nextBorders = Array.from(new Set([...prevUnlocked, ...ULTRAPLUS_UNLOCKED_BORDERS]));
        await store.setUserBorders(userId, {
          unlocked: nextBorders,
          active: prevBorders?.active || 'none',
        });
      }
    }
    return nextRec;
  }

  app.get(
    '/api/plus/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const [plusMap, plusRequests, priceOverrides] = await Promise.all([
        store.getUserPlusMap(),
        store.getPlusRequests(),
        store.getPriceOverrides(),
      ]);
      const rec = plusMap[authUser.id] || null;
      const tier = getUserPlusTier(rec);
      const pricing = getNextPlanPriceInfo(rec, 'plus', priceOverrides);
      const ultraPricing = getNextPlanPriceInfo(rec, 'ultraplus', priceOverrides);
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
        introPriceAzn: getEffectivePrice('plus:plus_intro', PLUS_INTRO_PRICE_AZN, priceOverrides).priceAzn,
        regularPriceAzn: getEffectivePrice('plus:plus_regular', PLUS_REGULAR_PRICE_AZN, priceOverrides).priceAzn,
        ultraIntroPriceAzn: getEffectivePrice('plus:ultra_intro', ULTRAPLUS_INTRO_PRICE_AZN, priceOverrides).priceAzn,
        ultraRegularPriceAzn: getEffectivePrice('plus:ultra_regular', ULTRAPLUS_REGULAR_PRICE_AZN, priceOverrides).priceAzn,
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
      if (await rejectIfGuest(authUser.id, res)) return;
      const themeId = typeof req.body?.themeId === 'string' ? req.body.themeId : '';
      if (!COLOR_MSG_THEME_IDS.includes(themeId as AllowedMsgTheme)) {
        res.status(400).json({ error: 'Keçərli mesaj rəngi seçilməyib' });
        return;
      }
      const plusMap = await store.getUserPlusMap();
      const tier = getUserPlusTier(plusMap[authUser.id]);
      if (tier === 'none') {
        res.status(403).json({
          error: 'Bu mesaj rəngini almaq üçün əvvəlcə WChat Plus və ya UltraPlus alın',
        });
        return;
      }
      if (tier === 'plus' && !PLUS_ONLY_MSG_THEME_IDS.includes(themeId as AllowedMsgTheme)) {
        res.status(403).json({
          error: 'Bu mesaj rəngini açmaq üçün WChat Plus özəl rənglərindən seçin',
        });
        return;
      }
      if (
        tier === 'ultraplus' &&
        !ULTRAPLUS_UNLOCKED_COLOR_THEMES.includes(themeId as AllowedMsgTheme)
      ) {
        res.status(403).json({
          error: 'UltraPlus ilə 2 mesaj rəngi (Aurora İşığı və Canlı Kosmos) açılır',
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
      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeUser(
        updated,
        enrich.badgesMap,
        enrich.plusMap,
        enrich.lastSeenMap,
        enrich.biosMap,
        enrich.bordersMap,
        enrich.priceOverrides,
        enrich.emailsMap,
        enrich.novaMap,
      );
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
      res.json({ user: sanitized });
    }),
  );

  app.post(
    '/api/plus/checkout',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const plan: PlusPlan = req.body?.plan === 'ultraplus' ? 'ultraplus' : 'plus';
      const [plusMap, priceOverrides] = await Promise.all([
        store.getUserPlusMap(),
        store.getPriceOverrides(),
      ]);
      const pricing = getNextPlanPriceInfo(plusMap[authUser.id], plan, priceOverrides);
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
        `WChat ${plan === 'ultraplus' ? 'UltraPlus' : 'Plus'} — 1 Aylıq (${pricing.isIntroPrice ? 'İlk 3 ay endirimli' : 'Standart'})`,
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
      if (await rejectIfGuest(authUser.id, res)) return;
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
        const [freshUser, enrich] = await Promise.all([
          store.getUserById(authUser.id),
          getUserEnrichmentMaps(),
        ]);
        res.json({
          ok: true,
          alreadyProcessed: true,
          user: sanitizeUser(
            freshUser || authUser,
            enrich.badgesMap,
            enrich.plusMap,
            enrich.lastSeenMap,
            enrich.biosMap,
            enrich.bordersMap,
            enrich.priceOverrides,
            enrich.emailsMap,
            enrich.novaMap,
          ),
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
      const cashbackNova = getNovaCashbackForAzn(paidAzn);
      if (cashbackNova > 0) {
        await store.adjustUserNova(authUser.id, cashbackNova);
      }

      const [freshUser, enrich] = await Promise.all([
        store.getUserById(authUser.id),
        getUserEnrichmentMaps(),
      ]);
      const sanitized = sanitizeUser(
        freshUser || authUser,
        enrich.badgesMap,
        enrich.plusMap,
        enrich.lastSeenMap,
        enrich.biosMap,
        enrich.bordersMap,
        enrich.priceOverrides,
        enrich.emailsMap,
        enrich.novaMap,
      );
      const orderReceipt = buildOrderReceipt(
        sessionId,
        enrich.emailsMap[authUser.id],
        plan === 'ultraplus' ? 'WChat UltraPlus (1 Aylıq)' : 'WChat Plus (1 Aylıq)',
        paidAzn,
      );
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({ ok: true, user: sanitized, cashbackNova, orderReceipt });
    }),
  );

  app.post(
    '/api/plus/request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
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

      const [plusMap, priceOverrides] = await Promise.all([
        store.getUserPlusMap(),
        store.getPriceOverrides(),
      ]);
      const pricing = getNextPlanPriceInfo(plusMap[authUser.id], plan, priceOverrides);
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
        const title = `WChat ${planLabel} Ödəniş Sorğusu`;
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
        bgBroadcast(
          realtime.sendToUser(adm.id, {
            type: 'admin:phone-request',
            notification: {
              id: notifId,
              title,
              body,
              type: 'plus_request',
              isRead: false,
              createdAt: now,
            },
          }),
        );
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
      let cashbackNova = 0;
      if (decision === 'approved') {
        await grantPlusMonthsForUser(pr.userId, 1, 'manual', pr.priceAzn, plan);
        cashbackNova = getNovaCashbackForAzn(pr.priceAzn);
        if (cashbackNova > 0) {
          await store.adjustUserNova(pr.userId, cashbackNova);
        }
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `WChat ${planLabel} Aktiv Edildi!`
          : `WChat ${planLabel} Sorğusu Təsdiqlənmədi`;
      const novaSuffix = cashbackNova > 0 ? ` (+${cashbackNova} NOVA qazandınız!)` : '';
      const body =
        decision === 'approved'
          ? plan === 'ultraplus'
            ? `Təbriklər! Yoxlama tamamlandı — WChat UltraPlus abunəliyiniz və hər növdən 2 özəl element (2 mesaj rəngi, 2 mesaj teması, 2 canlı kənarlıq) aktiv edildi.${novaSuffix}`
            : `Təbriklər! Yoxlama tamamlandı — WChat Plus abunəliyiniz və 2 özəl mesaj rəngi aktiv edildi.${novaSuffix}`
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

      const [updatedUser, enrich] = await Promise.all([
        store.getUserById(pr.userId),
        getUserEnrichmentMaps(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(
          updatedUser,
          enrich.badgesMap,
          enrich.plusMap,
          enrich.lastSeenMap,
          enrich.biosMap,
          enrich.bordersMap,
          enrich.priceOverrides,
          enrich.emailsMap,
          enrich.novaMap,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(
          realtime.sendToUser(pr.userId, {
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
          }),
        );
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      }
      const orderReceipt =
        decision === 'approved'
          ? buildOrderReceipt(
              pr.id,
              enrich.emailsMap[pr.userId],
              plan === 'ultraplus' ? 'WChat UltraPlus (1 Aylıq)' : 'WChat Plus (1 Aylıq)',
              pr.priceAzn,
            )
          : null;
      res.json({ ok: true, decision, orderReceipt });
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
      if (await isGuestAccount(targetId)) {
        res.status(400).json({ error: 'Guest hesabına Plus/UltraPlus verilə bilməz' });
        return;
      }
      const active = Boolean(req.body?.active);
      const tier: PlusPlan = req.body?.tier === 'ultraplus' ? 'ultraplus' : 'plus';
      const months = Math.max(1, Math.min(12, Math.floor(Number(req.body?.months || 1))));
      const [plusMapBefore, priceOverrides] = await Promise.all([
        store.getUserPlusMap(),
        store.getPriceOverrides(),
      ]);
      const prev = plusMapBefore[targetId];

      if (active) {
        const pricing = getNextPlanPriceInfo(prev, tier, priceOverrides);
        await grantPlusMonthsForUser(targetId, months, 'admin', pricing.priceAzn, tier);
      } else {
        const now = Date.now();
        await cleanupExpiredPlusForUser(targetId, prev, now, {
          provider: 'admin',
          notifyUser: false,
        });
      }

      const [freshUser, enrich] = await Promise.all([
        store.getUserById(targetId),
        getUserEnrichmentMaps(),
      ]);
      const sanitized = sanitizeUser(
        freshUser || target,
        enrich.badgesMap,
        enrich.plusMap,
        enrich.lastSeenMap,
        enrich.biosMap,
        enrich.bordersMap,
        enrich.priceOverrides,
        enrich.emailsMap,
        enrich.novaMap,
      );
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(targetId, { type: 'me:updated', user: sanitized }));
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({ user: sanitized });
    }),
  );

  // --- GAMING MESSAGE THEMES (MESAJ TEMALARI) STORE & APPROVALS ---
  app.get(
    '/api/themes/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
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
      if (await rejectIfGuest(authUser.id, res)) return;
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
      const plusMap = await store.getUserPlusMap();
      const userHasUltraPlus = getUserPlusTier(plusMap[authUser.id]) === 'ultraplus';
      if (
        unlocked.includes(themeId) ||
        (userHasUltraPlus && ULTRAPLUS_UNLOCKED_GAMING_THEMES.includes(themeId))
      ) {
        res.status(409).json({ error: 'Bu mesaj teması artıq sizdə açıqdır' });
        return;
      }

      const [themeReqs, priceOverrides] = await Promise.all([
        store.getThemeRequests(),
        store.getPriceOverrides(),
      ]);
      const existing = themeReqs.find(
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
      const effectivePrice = getEffectivePrice(
        `theme:${themeId}`,
        themeMeta.priceAzn,
        priceOverrides,
        now,
      ).priceAzn;
      const reqRecord: ThemeRequestRecord = {
        id: `treq-${crypto.randomUUID()}`,
        userId: authUser.id,
        username: authUser.username,
        themeId,
        themeLabel: themeMeta.label,
        priceAzn: effectivePrice,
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
        const body = `${authUser.username} "${themeMeta.label}" (${effectivePrice.toFixed(2)} ₼, ${methodLabel} · son 4: ${last4Raw}) teması üçün sorğu göndərdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'theme_request',
          is_read: 0,
          created_at: now,
        });
        bgBroadcast(
          realtime.sendToUser(adm.id, {
            type: 'admin:phone-request',
            notification: {
              id: notifId,
              title,
              body,
              type: 'theme_request',
              isRead: false,
              createdAt: now,
            },
          }),
        );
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

      let cashbackNova = 0;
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
          cashbackNova = getNovaCashbackForAzn(tr.priceAzn);
          if (cashbackNova > 0) {
            await store.adjustUserNova(tr.userId, cashbackNova);
          }
        }
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `${tr.themeLabel} Teması Aktiv Edildi!`
          : `${tr.themeLabel} Sifarişi Təsdiqlənmədi`;
      const novaSuffix = cashbackNova > 0 ? ` (+${cashbackNova} NOVA qazandınız!)` : '';
      const body =
        decision === 'approved'
          ? `Təbriklər! Yoxlama tamamlandı — "${tr.themeLabel}" mesaj teması aktivləşdirildi.${novaSuffix}`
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

      const [updatedUser, enrich] = await Promise.all([
        store.getUserById(tr.userId),
        getUserEnrichmentMaps(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(
          updatedUser,
          enrich.badgesMap,
          enrich.plusMap,
          enrich.lastSeenMap,
          enrich.biosMap,
          enrich.bordersMap,
          enrich.priceOverrides,
          enrich.emailsMap,
          enrich.novaMap,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(
          realtime.sendToUser(tr.userId, {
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
          }),
        );
      }
      const orderReceipt =
        decision === 'approved'
          ? buildOrderReceipt(
              tr.id,
              enrich.emailsMap[tr.userId],
              `${tr.themeLabel} (Mesaj Teması)`,
              tr.priceAzn,
            )
          : null;
      res.json({ ok: true, decision, orderReceipt });
    }),
  );

  // --- DYNAMIC PRICING (TIMED PROMO & PERMANENT PRICES) ---
  app.get(
    '/api/pricing',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await isGuestAccount(authUser.id)) {
        res.json({ pricing: {} });
        return;
      }
      const overrides = await store.getPriceOverrides();
      res.json({ pricing: buildPricingSnapshot(overrides, Date.now()) });
    }),
  );

  app.post(
    '/api/admin/pricing',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const {
        itemKey,
        permanentPriceAzn,
        promoPriceAzn,
        durationValue,
        durationUnit,
        clearPromo,
        permanentNovaPrice,
        promoNovaPrice,
        novaDurationValue,
        novaDurationUnit,
        clearNovaPromo,
        resetNovaAuto,
      } = req.body ?? {};
      if (typeof itemKey !== 'string' || !itemKey) {
        res.status(400).json({ error: 'Məhsul açarı göstərilməyib' });
        return;
      }

      const validKeys = new Set<string>([
        'plus:plus_intro',
        'plus:plus_regular',
        'plus:ultra_intro',
        'plus:ultra_regular',
        ...GAMING_MSG_THEME_IDS.map((t) => `theme:${t}`),
        ...LOCKED_BORDER_IDS.map((b) => `border:${b}`),
        ...NOVA_PACK_IDS.map((p) => `nova:${p}`),
      ]);
      if (!validKeys.has(itemKey)) {
        res.status(400).json({ error: 'Naməlum qiymət kateqoriyası' });
        return;
      }

      const overrides = await store.getPriceOverrides();
      const prev = overrides[itemKey];
      const defaultPrice = (() => {
        if (itemKey === 'plus:plus_intro') return PLUS_INTRO_PRICE_AZN;
        if (itemKey === 'plus:plus_regular') return PLUS_REGULAR_PRICE_AZN;
        if (itemKey === 'plus:ultra_intro') return ULTRAPLUS_INTRO_PRICE_AZN;
        if (itemKey === 'plus:ultra_regular') return ULTRAPLUS_REGULAR_PRICE_AZN;
        if (itemKey.startsWith('theme:')) {
          const tid = itemKey.slice('theme:'.length) as GamingMsgTheme;
          return GAMING_THEME_CATALOG[tid]?.priceAzn ?? 1.99;
        }
        if (itemKey.startsWith('nova:')) {
          const pid = itemKey.slice('nova:'.length) as NovaPackId;
          return NOVA_PACK_CATALOG[pid]?.priceAzn ?? 2.99;
        }
        const bid = itemKey.slice('border:'.length) as LockedBorderId;
        return BORDER_CATALOG[bid]?.priceAzn ?? 5.99;
      })();

      const permNum =
        permanentPriceAzn !== undefined && permanentPriceAzn !== null && permanentPriceAzn !== ''
          ? Number(permanentPriceAzn)
          : prev?.permanentPriceAzn ?? defaultPrice;
      if (!Number.isFinite(permNum) || permNum < 0) {
        res.status(400).json({ error: 'Daimi qiymət 0 və ya müsbət ədəd olmalıdır' });
        return;
      }

      const now = Date.now();
      let nextPromoPrice: number | null = clearPromo ? null : prev?.promoPriceAzn ?? null;
      let nextPromoExpiresAt: number | null = clearPromo ? null : prev?.promoExpiresAt ?? null;

      if (promoPriceAzn !== undefined && promoPriceAzn !== null && promoPriceAzn !== '') {
        const pNum = Number(promoPriceAzn);
        const durVal = Number(durationValue);
        if (!Number.isFinite(pNum) || pNum < 0) {
          res.status(400).json({ error: 'Müvəqqəti qiymət düzgün deyil' });
          return;
        }
        if (!Number.isFinite(durVal) || durVal <= 0) {
          res.status(400).json({ error: 'Müddət minimum 1 olmalıdır' });
          return;
        }
        const resolveUnitMs = (u: unknown) => {
          if (u === 'second') return 1000;
          if (u === 'minute') return 60 * 1000;
          if (u === 'day') return 24 * 60 * 60 * 1000;
          return 60 * 60 * 1000;
        };
        const unitMs = resolveUnitMs(durationUnit);
        nextPromoPrice = Number(pNum.toFixed(2));
        nextPromoExpiresAt = now + Math.round(durVal * unitMs);
      }

      let nextPermNova: number | null = resetNovaAuto
        ? null
        : typeof prev?.permanentNovaPrice === 'number'
          ? prev.permanentNovaPrice
          : null;
      if (permanentNovaPrice !== undefined && permanentNovaPrice !== null && permanentNovaPrice !== '') {
        const novaNum = Math.round(Number(permanentNovaPrice));
        if (!Number.isFinite(novaNum) || novaNum < 1) {
          res.status(400).json({ error: 'Daimi NOVA qiyməti minimum 1 olmalıdır' });
          return;
        }
        nextPermNova = novaNum;
      }

      let nextPromoNova: number | null = clearNovaPromo ? null : prev?.promoNovaPrice ?? null;
      let nextPromoNovaExpiresAt: number | null = clearNovaPromo
        ? null
        : prev?.promoNovaExpiresAt ?? null;

      if (promoNovaPrice !== undefined && promoNovaPrice !== null && promoNovaPrice !== '') {
        const pnNum = Math.round(Number(promoNovaPrice));
        const durVal = Number(novaDurationValue ?? durationValue);
        if (!Number.isFinite(pnNum) || pnNum < 1) {
          res.status(400).json({ error: 'Müvəqqəti NOVA qiyməti minimum 1 olmalıdır' });
          return;
        }
        if (!Number.isFinite(durVal) || durVal <= 0) {
          res.status(400).json({ error: 'Müddət minimum 1 olmalıdır' });
          return;
        }
        const rawUnit = novaDurationUnit ?? durationUnit;
        const unitMs =
          rawUnit === 'second'
            ? 1000
            : rawUnit === 'minute'
              ? 60 * 1000
              : rawUnit === 'day'
                ? 24 * 60 * 60 * 1000
                : 60 * 60 * 1000;
        nextPromoNova = pnNum;
        nextPromoNovaExpiresAt = now + Math.round(durVal * unitMs);
      }

      const nextRecord: PriceOverrideRecord = {
        itemKey,
        permanentPriceAzn: Number(permNum.toFixed(2)),
        promoPriceAzn: nextPromoPrice,
        promoExpiresAt: nextPromoExpiresAt,
        permanentNovaPrice: nextPermNova,
        promoNovaPrice: nextPromoNova,
        promoNovaExpiresAt: nextPromoNovaExpiresAt,
        updatedAt: now,
      };
      const allOverrides = await store.setPriceOverride(itemKey, nextRecord);
      const pricing = buildPricingSnapshot(allOverrides, now);
      bgBroadcast(realtime.broadcastAll({ type: 'pricing:updated', pricing }));
      res.json({ ok: true, pricing, override: nextRecord });
    }),
  );

  // --- PROFILE BORDERS (PROFİL KƏNARLIQLARI) STORE & ADMIN CONTROLS ---
  app.get(
    '/api/borders/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const list = await store.getBorderRequests();
      const pendingRequests = list.filter(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      res.json({ pendingRequests });
    }),
  );

  app.post(
    '/api/borders/request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const borderIdRaw = typeof req.body?.borderId === 'string' ? req.body.borderId : '';
      if (!LOCKED_BORDER_IDS.includes(borderIdRaw as LockedBorderId)) {
        res.status(400).json({ error: 'Keçərli profil kənarlığı seçilməyib' });
        return;
      }
      const borderId = borderIdRaw as LockedBorderId;
      const borderMeta = BORDER_CATALOG[borderId];

      const [bordersMap, borderRequests, priceOverrides, plusMap] = await Promise.all([
        store.getUserBordersMap(),
        store.getBorderRequests(),
        store.getPriceOverrides(),
        store.getUserPlusMap(),
      ]);
      const userHasUltraPlus = getUserPlusTier(plusMap[authUser.id]) === 'ultraplus';
      const userBorders = resolveUserBorders(authUser.id, bordersMap, userHasUltraPlus);
      if (userBorders.unlocked.includes(borderId)) {
        res.status(409).json({ error: 'Bu profil kənarlığı artıq sizdə açıqdır' });
        return;
      }
      if (
        borderRequests.some(
          (r) => r.userId === authUser.id && r.borderId === borderId && r.status === 'pending',
        )
      ) {
        res.status(409).json({
          error: 'Bu kənarlıq üçün artıq yoxlamada olan sifarişiniz var. Yoxlamadan sonra aktivləşdiriləcək.',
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
      const effectivePrice = getEffectivePrice(
        `border:${borderId}`,
        borderMeta.priceAzn,
        priceOverrides,
        now,
      ).priceAzn;
      const reqRecord: BorderRequestRecord = {
        id: `breq-${crypto.randomUUID()}`,
        userId: authUser.id,
        username: authUser.username,
        borderId,
        borderLabel: borderMeta.label,
        priceAzn: effectivePrice,
        paymentMethod,
        last4: last4Raw,
        status: 'pending',
        createdAt: now,
        resolvedAt: null,
      };
      await store.createBorderRequest(reqRecord);

      const admins = await store.getAdmins();
      const methodLabel = paymentMethod === 'm10' ? 'm10' : 'Bank kartı';
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = `Profil Kənarlığı Sifarişi: ${borderMeta.label}`;
        const body = `${authUser.username} "${borderMeta.label}" (${effectivePrice.toFixed(2)} ₼, ${methodLabel} · son 4: ${last4Raw}) kənarlığı üçün sorğu göndərdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'border_request',
          is_read: 0,
          created_at: now,
        });
        bgBroadcast(
          realtime.sendToUser(adm.id, {
            type: 'admin:phone-request',
            notification: {
              id: notifId,
              title,
              body,
              type: 'border_request',
              isRead: false,
              createdAt: now,
            },
          }),
        );
      }

      res.json({ ok: true, request: reqRecord });
    }),
  );

  app.post(
    '/api/admin/border-requests/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Qərar yanlışdır' });
        return;
      }
      const now = Date.now();
      const br = await store.resolveBorderRequest(req.params.id, decision, now);
      if (!br) {
        res.status(404).json({ error: 'Kənarlıq sorğusu tapılmadı' });
        return;
      }

      let cashbackNova = 0;
      if (decision === 'approved') {
        const bordersMap = await store.getUserBordersMap();
        const current = resolveUserBorders(br.userId, bordersMap);
        const nextUnlocked = Array.from(new Set([...current.unlocked, br.borderId]));
        await store.setUserBorders(br.userId, {
          active: br.borderId,
          unlocked: nextUnlocked,
        });
        cashbackNova = getNovaCashbackForAzn(br.priceAzn);
        if (cashbackNova > 0) {
          await store.adjustUserNova(br.userId, cashbackNova);
        }
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `${br.borderLabel} Kənarlığı Aktiv Edildi!`
          : `${br.borderLabel} Sifarişi Təsdiqlənmədi`;
      const novaSuffix = cashbackNova > 0 ? ` (+${cashbackNova} NOVA qazandınız!)` : '';
      const body =
        decision === 'approved'
          ? `Təbriklər! Yoxlama tamamlandı — "${br.borderLabel}" profil kənarlığı aktivləşdirildi.${novaSuffix}`
          : 'Ödəniş yoxlaması təsdiqlənmədi.';
      await store.createNotification({
        id: notifId,
        user_id: br.userId,
        title,
        body,
        type: `border_${decision}`,
        is_read: 0,
        created_at: now,
      });

      const [updatedUser, enrich] = await Promise.all([
        store.getUserById(br.userId),
        getUserEnrichmentMaps(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(
          updatedUser,
          enrich.badgesMap,
          enrich.plusMap,
          enrich.lastSeenMap,
          enrich.biosMap,
          enrich.bordersMap,
          enrich.priceOverrides,
          enrich.emailsMap,
          enrich.novaMap,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(
          realtime.sendToUser(br.userId, {
            type: 'me:updated',
            user: sanitized,
            notification: {
              id: notifId,
              title,
              body,
              type: `border_${decision}`,
              isRead: false,
              createdAt: now,
            },
          }),
        );
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      }
      const orderReceipt =
        decision === 'approved'
          ? buildOrderReceipt(
              br.id,
              enrich.emailsMap[br.userId],
              `${br.borderLabel} (Profil Kənarlığı)`,
              br.priceAzn,
            )
          : null;
      res.json({ ok: true, decision, request: br, orderReceipt });
    }),
  );

  app.post(
    '/api/admin/users/:id/borders',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const target = await store.getUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }
      if (await isGuestAccount(targetId)) {
        res.status(400).json({ error: 'Guest hesabına profil kənarlığı verilə bilməz' });
        return;
      }

      const { unlockedBorders, activeAvatarBorder } = req.body ?? {};
      const bordersMap = await store.getUserBordersMap();
      const prev = resolveUserBorders(targetId, bordersMap);
      const nextUnlocked = Array.isArray(unlockedBorders)
        ? Array.from(
            new Set(unlockedBorders.filter((b) => LOCKED_BORDER_IDS.includes(b as LockedBorderId))),
          )
        : prev.unlocked;

      let nextActive: BorderId = prev.active;
      if (typeof activeAvatarBorder === 'string' && ALL_BORDER_IDS.includes(activeAvatarBorder as BorderId)) {
        nextActive =
          activeAvatarBorder === 'none' || nextUnlocked.includes(activeAvatarBorder as LockedBorderId)
            ? (activeAvatarBorder as BorderId)
            : 'none';
      } else if (nextActive !== 'none' && !nextUnlocked.includes(nextActive)) {
        nextActive = 'none';
      }

      await store.setUserBorders(targetId, {
        active: nextActive,
        unlocked: nextUnlocked,
      });

      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeUser(
        target,
        enrich.badgesMap,
        enrich.plusMap,
        enrich.lastSeenMap,
        enrich.biosMap,
        enrich.bordersMap,
        enrich.priceOverrides,
        enrich.emailsMap,
        enrich.novaMap,
      );
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(targetId, { type: 'me:updated', user: sanitized }));
      bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
      res.json({ user: sanitized });
    }),
  );

  // --- NOVA STORE PURCHASES & ADMIN BALANCE MANAGEMENT ---
  app.post(
    '/api/nova/purchase',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const kind = req.body?.kind;
      const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
      const now = Date.now();

      const [plusMap, priceOverrides, bordersMap] = await Promise.all([
        store.getUserPlusMap(),
        store.getPriceOverrides(),
        store.getUserBordersMap(),
      ]);

      if (kind === 'plus' || kind === 'ultraplus') {
        const plan: PlusPlan = kind;
        const pricing = getNextPlanPriceInfo(plusMap[authUser.id], plan, priceOverrides);
        const planItemKey =
          plan === 'ultraplus'
            ? pricing.isIntroPrice
              ? 'plus:ultra_intro'
              : 'plus:ultra_regular'
            : pricing.isIntroPrice
              ? 'plus:plus_intro'
              : 'plus:plus_regular';
        const novaCost = getEffectiveNovaPrice(
          planItemKey,
          pricing.priceAzn,
          priceOverrides,
          now,
        ).novaPrice;
        const adj = await store.adjustUserNova(authUser.id, -novaCost, true);
        if (!adj.ok) {
          res.status(400).json({
            error: `Kifayət qədər NOVA yoxdur (${novaCost} NOVA lazımdır, balansınız: ${adj.record.balance} NOVA)`,
          });
          return;
        }
        await grantPlusMonthsForUser(authUser.id, 1, 'nova', pricing.priceAzn, plan);
        const [freshUser, enrich] = await Promise.all([
          store.getUserById(authUser.id),
          getUserEnrichmentMaps(),
        ]);
        const sanitized = sanitizeWithEnrich(freshUser || authUser, enrich);
        const orderReceipt = buildOrderReceipt(
          `NV${now.toString(36)}`,
          enrich.emailsMap[authUser.id],
          `${plan === 'ultraplus' ? 'WChat UltraPlus (1 Aylıq)' : 'WChat Plus (1 Aylıq)'} · ${novaCost} NOVA`,
          pricing.priceAzn,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
        res.json({ ok: true, user: sanitized, spentNova: novaCost, orderReceipt });
        return;
      }

      if (kind === 'theme') {
        if (!GAMING_MSG_THEME_IDS.includes(itemId as GamingMsgTheme)) {
          res.status(400).json({ error: 'Keçərli mesaj teması seçilməyib' });
          return;
        }
        const themeId = itemId as GamingMsgTheme;
        let unlocked: string[] = [];
        try {
          unlocked = JSON.parse(authUser.unlocked_themes || '[]');
        } catch {
          unlocked = [];
        }
        const userHasUltraPlus = getUserPlusTier(plusMap[authUser.id], now) === 'ultraplus';
        if (
          unlocked.includes(themeId) ||
          (userHasUltraPlus && ULTRAPLUS_UNLOCKED_GAMING_THEMES.includes(themeId))
        ) {
          res.status(409).json({ error: 'Bu mesaj teması artıq sizdə açıqdır' });
          return;
        }
        const themeMeta = GAMING_THEME_CATALOG[themeId];
        const effectivePrice = getEffectivePrice(
          `theme:${themeId}`,
          themeMeta.priceAzn,
          priceOverrides,
          now,
        ).priceAzn;
        const novaCost = getEffectiveNovaPrice(
          `theme:${themeId}`,
          effectivePrice,
          priceOverrides,
          now,
        ).novaPrice;
        const adj = await store.adjustUserNova(authUser.id, -novaCost, true);
        if (!adj.ok) {
          res.status(400).json({
            error: `Kifayət qədər NOVA yoxdur (${novaCost} NOVA lazımdır, balansınız: ${adj.record.balance} NOVA)`,
          });
          return;
        }
        const nextUnlocked = Array.from(new Set([...unlocked, themeId]));
        const updated = await store.updateUser(authUser.id, {
          unlocked_themes: JSON.stringify(nextUnlocked),
          active_msg_theme: themeId,
        });
        const enrich = await getUserEnrichmentMaps();
        const sanitized = sanitizeWithEnrich(updated, enrich);
        const orderReceipt = buildOrderReceipt(
          `NV${now.toString(36)}`,
          enrich.emailsMap[authUser.id],
          `${themeMeta.label} (Mesaj Teması · ${novaCost} NOVA)`,
          effectivePrice,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
        res.json({ ok: true, user: sanitized, spentNova: novaCost, orderReceipt });
        return;
      }

      if (kind === 'border') {
        if (!LOCKED_BORDER_IDS.includes(itemId as LockedBorderId)) {
          res.status(400).json({ error: 'Keçərli profil kənarlığı seçilməyib' });
          return;
        }
        const borderId = itemId as LockedBorderId;
        const userHasUltraPlus = getUserPlusTier(plusMap[authUser.id], now) === 'ultraplus';
        const currentBorders = resolveUserBorders(authUser.id, bordersMap, userHasUltraPlus);
        if (currentBorders.unlocked.includes(borderId)) {
          res.status(409).json({ error: 'Bu profil kənarlığı artıq sizdə açıqdır' });
          return;
        }
        const borderMeta = BORDER_CATALOG[borderId];
        const effectivePrice = getEffectivePrice(
          `border:${borderId}`,
          borderMeta.priceAzn,
          priceOverrides,
          now,
        ).priceAzn;
        const novaCost = getEffectiveNovaPrice(
          `border:${borderId}`,
          effectivePrice,
          priceOverrides,
          now,
        ).novaPrice;
        const adj = await store.adjustUserNova(authUser.id, -novaCost, true);
        if (!adj.ok) {
          res.status(400).json({
            error: `Kifayət qədər NOVA yoxdur (${novaCost} NOVA lazımdır, balansınız: ${adj.record.balance} NOVA)`,
          });
          return;
        }
        const rawBorderRec = bordersMap[authUser.id];
        const baseUnlocked = Array.isArray(rawBorderRec?.unlocked)
          ? rawBorderRec.unlocked.filter((b): b is LockedBorderId => LOCKED_BORDER_IDS.includes(b))
          : [];
        const nextUnlocked = Array.from(new Set([...baseUnlocked, borderId]));
        await store.setUserBorders(authUser.id, {
          active: borderId,
          unlocked: nextUnlocked,
        });
        const [freshUser, enrich] = await Promise.all([
          store.getUserById(authUser.id),
          getUserEnrichmentMaps(),
        ]);
        const sanitized = sanitizeWithEnrich(freshUser || authUser, enrich);
        const orderReceipt = buildOrderReceipt(
          `NV${now.toString(36)}`,
          enrich.emailsMap[authUser.id],
          `${borderMeta.label} (Profil Kənarlığı · ${novaCost} NOVA)`,
          effectivePrice,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));
        bgBroadcast(realtime.broadcastAll({ type: 'roscroll:updated' }));
        res.json({ ok: true, user: sanitized, spentNova: novaCost, orderReceipt });
        return;
      }

      res.status(400).json({ error: 'Məhsul növü yanlışdır' });
    }),
  );

  // --- SECRET PROMO CODE REDEMPTION & FRIEND NOVA TRANSFERS ---
  app.post(
    '/api/nova/redeem-code',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;

      const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!rawCode) {
        res.status(400).json({ error: 'Zəhmət olmasa kodu daxil edin' });
        return;
      }
      if (hasWhitespace(rawCode)) {
        res.status(400).json({ error: 'Kod hissəsində boşluq (SPACE) işlətmək olmaz' });
        return;
      }

      const inputDigest = crypto.createHash('sha256').update(rawCode).digest('hex');
      const matched = NOVA_PROMO_DEFS.find((def) => {
        const a = Buffer.from(def.codeSha256, 'hex');
        const b = Buffer.from(inputDigest, 'hex');
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      });

      if (!matched) {
        res.status(400).json({ error: 'Kod yanlışdır və ya etibarsızdır' });
        return;
      }

      const result = await store.redeemNovaPromoCode(
        authUser.id,
        matched.promoId,
        matched.rewardNova,
        matched.maxUsers,
      );

      if (!result.ok) {
        if (result.reason === 'already_redeemed') {
          res.status(409).json({
            error: 'Bu kodu artıq istifadə etmisiniz (hər kod maksimum 1 dəfə istifadə edilə bilər).',
          });
          return;
        }
        if (result.reason === 'limit_reached') {
          res.status(410).json({
            error: 'Bu kodun istifadə limiti artıq dolub.',
          });
          return;
        }
        res.status(400).json({ error: 'Kod tətbiq edilə bilmədi' });
        return;
      }

      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeWithEnrich(authUser, enrich);
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));

      res.json({
        ok: true,
        rewardNova: matched.rewardNova,
        user: sanitized,
      });
    }),
  );

  app.post(
    '/api/nova/transfer',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;

      const disabledMap = await store.getNovaSendDisabledMap();
      if (disabledMap[authUser.id]) {
        res.status(403).json({
          error: 'Hesabınızdan NOVA göndərmək icazəsi admin tərəfindən bağlanıb.',
        });
        return;
      }

      const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId.trim() : '';
      const rawAmount = Number(req.body?.amount);
      if (!targetUserId || targetUserId === authUser.id) {
        res.status(400).json({ error: 'Keçərli dost seçilməyib' });
        return;
      }
      if (!Number.isFinite(rawAmount) || !Number.isInteger(rawAmount) || rawAmount < 1 || rawAmount > 1_000_000) {
        res.status(400).json({ error: 'Göndəriləcək NOVA miqdarı ən azı 1 tam ədəd olmalıdır' });
        return;
      }

      const [targetUser, targetIsGuest, myFriendIds] = await Promise.all([
        store.getUserById(targetUserId),
        isGuestAccount(targetUserId),
        store.getFriendsForUser(authUser.id),
      ]);

      if (!targetUser || targetIsGuest) {
        res.status(404).json({ error: 'Bu istifadəçiyə NOVA göndərilə bilməz' });
        return;
      }
      if (!myFriendIds.includes(targetUserId)) {
        res.status(403).json({ error: 'Yalnız dostluğunuzda olan istifadəçilərə NOVA göndərə bilərsiniz' });
        return;
      }

      const txRes = await store.transferUserNova(authUser.id, targetUserId, rawAmount);
      if (!txRes.ok) {
        res.status(400).json({ error: txRes.error || 'NOVA göndərilə bilmədi' });
        return;
      }

      const now = Date.now();
      const notifId = `notif-${crypto.randomUUID()}`;
      const notifTitle = '💎 NOVA köçürməsi';
      const notifBody = `${authUser.username} sizə ${rawAmount} NOVA göndərdi.`;
      await store.createNotification({
        id: notifId,
        user_id: targetUserId,
        title: notifTitle,
        body: notifBody,
        type: 'nova_transfer',
        is_read: 0,
        created_at: now,
      });

      const enrich = await getUserEnrichmentMaps();
      const sanitizedSender = sanitizeWithEnrich(authUser, enrich);
      const sanitizedRecipient = sanitizeWithEnrich(targetUser, enrich);

      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitizedSender }));
      bgBroadcast(
        realtime.sendToUser(targetUserId, {
          type: 'me:updated',
          user: sanitizedRecipient,
          notification: {
            id: notifId,
            title: notifTitle,
            body: notifBody,
            type: 'nova_transfer',
            isRead: false,
            createdAt: now,
          },
        }),
      );

      res.json({
        ok: true,
        sentAmount: rawAmount,
        recipientUsername: targetUser.username,
        user: sanitizedSender,
      });
    }),
  );

  // --- NOVA PACKAGE PURCHASE REQUESTS & ADMIN APPROVAL ---
  app.get(
    '/api/nova/status',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const list = await store.getNovaRequests();
      const pendingRequests = list.filter(
        (r) => r.userId === authUser.id && r.status === 'pending',
      );
      res.json({ pendingRequests });
    }),
  );

  app.post(
    '/api/nova/request',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const packIdRaw = typeof req.body?.packId === 'string' ? req.body.packId : '';
      if (!NOVA_PACK_IDS.includes(packIdRaw as NovaPackId)) {
        res.status(400).json({ error: 'Keçərli NOVA paketi seçilməyib' });
        return;
      }
      const packId = packIdRaw as NovaPackId;
      const packMeta = NOVA_PACK_CATALOG[packId];

      const [novaRequests, priceOverrides] = await Promise.all([
        store.getNovaRequests(),
        store.getPriceOverrides(),
      ]);
      if (
        novaRequests.some(
          (r) => r.userId === authUser.id && r.packId === packId && r.status === 'pending',
        )
      ) {
        res.status(409).json({
          error: 'Bu NOVA paketi üçün artıq yoxlamada olan sifarişiniz var. Yoxlamadan sonra balansınıza əlavə ediləcək.',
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
      const effectivePrice = getEffectivePrice(
        `nova:${packId}`,
        packMeta.priceAzn,
        priceOverrides,
        now,
      ).priceAzn;
      const reqRecord: NovaPurchaseRequestRecord = {
        id: `nreq-${crypto.randomUUID()}`,
        userId: authUser.id,
        username: authUser.username,
        packId,
        novaAmount: packMeta.novaAmount,
        priceAzn: effectivePrice,
        paymentMethod,
        last4: last4Raw,
        status: 'pending',
        createdAt: now,
        resolvedAt: null,
      };
      await store.createNovaRequest(reqRecord);

      const admins = await store.getAdmins();
      const methodLabel = paymentMethod === 'm10' ? 'm10' : 'Bank kartı';
      for (const adm of admins) {
        const notifId = `notif-${crypto.randomUUID()}`;
        const title = `NOVA Paketi Sifarişi: ${packMeta.label}`;
        const body = `${authUser.username} ${packMeta.label} (${effectivePrice.toFixed(2)} ₼, ${methodLabel} · son 4: ${last4Raw}) almaq üçün sorğu göndərdi.`;
        await store.createNotification({
          id: notifId,
          user_id: adm.id,
          title,
          body,
          type: 'nova_request',
          is_read: 0,
          created_at: now,
        });
        bgBroadcast(
          realtime.sendToUser(adm.id, {
            type: 'admin:phone-request',
            notification: {
              id: notifId,
              title,
              body,
              type: 'nova_request',
              isRead: false,
              createdAt: now,
            },
          }),
        );
      }

      res.json({ ok: true, request: reqRecord });
    }),
  );

  app.post(
    '/api/admin/nova-requests/:id/resolve',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const decision = req.body?.decision;
      if (decision !== 'approved' && decision !== 'rejected') {
        res.status(400).json({ error: 'Qərar yanlışdır' });
        return;
      }
      const now = Date.now();
      const nr = await store.resolveNovaRequest(req.params.id, decision, now);
      if (!nr) {
        res.status(404).json({ error: 'NOVA sifarişi tapılmadı' });
        return;
      }

      if (decision === 'approved') {
        await store.adjustUserNova(nr.userId, nr.novaAmount, false);
      }

      const notifId = `notif-${crypto.randomUUID()}`;
      const title =
        decision === 'approved'
          ? `+${nr.novaAmount} NOVA Balansınıza Əlavə Edildi!`
          : `${nr.novaAmount} NOVA Sifarişi Təsdiqlənmədi`;
      const body =
        decision === 'approved'
          ? `Təbriklər! Yoxlama tamamlandı — ${nr.novaAmount} NOVA hesabınıza köçürüldü.`
          : 'Ödəniş yoxlaması təsdiqlənmədi.';
      await store.createNotification({
        id: notifId,
        user_id: nr.userId,
        title,
        body,
        type: `nova_${decision}`,
        is_read: 0,
        created_at: now,
      });

      const [updatedUser, enrich] = await Promise.all([
        store.getUserById(nr.userId),
        getUserEnrichmentMaps(),
      ]);
      if (updatedUser) {
        const sanitized = sanitizeUser(
          updatedUser,
          enrich.badgesMap,
          enrich.plusMap,
          enrich.lastSeenMap,
          enrich.biosMap,
          enrich.bordersMap,
          enrich.priceOverrides,
          enrich.emailsMap,
          enrich.novaMap,
        );
        bgBroadcast(broadcastDirectoryUpdate());
        bgBroadcast(
          realtime.sendToUser(nr.userId, {
            type: 'me:updated',
            user: sanitized,
            notification: {
              id: notifId,
              title,
              body,
              type: `nova_${decision}`,
              isRead: false,
              createdAt: now,
            },
          }),
        );
      }
      const orderReceipt =
        decision === 'approved'
          ? buildOrderReceipt(
              nr.id,
              enrich.emailsMap[nr.userId],
              `${nr.novaAmount} NOVA Paketi`,
              nr.priceAzn,
            )
          : null;
      res.json({ ok: true, decision, request: nr, orderReceipt });
    }),
  );

  app.post(
    '/api/admin/users/:id/nova',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const target = await store.getUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }
      if (await isGuestAccount(targetId)) {
        res.status(400).json({ error: 'Guest hesabına NOVA verilə bilməz' });
        return;
      }
      const rawDelta = req.body?.delta;
      const deltaNum = Number(rawDelta);
      if (!Number.isFinite(deltaNum) || Math.trunc(deltaNum) === 0) {
        res.status(400).json({ error: 'Düzgün NOVA miqdarı daxil edin' });
        return;
      }
      await store.adjustUserNova(targetId, Math.trunc(deltaNum), false);
      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeWithEnrich(target, enrich);
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(targetId, { type: 'me:updated', user: sanitized }));
      res.json({ ok: true, user: sanitized });
    }),
  );

  app.post(
    '/api/admin/users/:id/nova-transfer-permission',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const targetId = req.params.id;
      const target = await store.getUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'İstifadəçi tapılmadı' });
        return;
      }
      if (await isGuestAccount(targetId)) {
        res.status(400).json({ error: 'Guest hesablarında NOVA funksiyası bağlıdır' });
        return;
      }
      const canSendNova = Boolean(req.body?.canSendNova);
      await store.setUserNovaSendDisabled(targetId, !canSendNova);
      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeWithEnrich(target, enrich);
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(targetId, { type: 'me:updated', user: sanitized }));
      res.json({ ok: true, canSendNova: sanitized.canSendNova, user: sanitized });
    }),
  );

  // --- MV_TOFİQ / ADMIN GLOBAL ANNOUNCEMENT (DUYURU) ---
  app.post(
    '/api/admin/announcement',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      const normUser = normalizeUsernameForLookup(authUser.username);
      const isAllowed =
        authUser.role === 'admin' ||
        authUser.id === 'user-tofiq-admin' ||
        normUser === 'mv_tofiq' ||
        normUser === 'tofiq';
      if (!isAllowed) {
        res.status(403).json({ error: 'Yalnız MV_TOFİQ və ya admin duyuru göndərə bilər' });
        return;
      }

      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
      const rawBody = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 600) : '';
      if (!rawBody) {
        res.status(400).json({ error: 'Duyuru mətni boş ola bilməz' });
        return;
      }

      const senderLabel = authUser.username || 'MV_TOFİQ';
      const notifTitle = rawTitle
        ? `📢 ${senderLabel}: ${rawTitle}`
        : `📢 ${senderLabel} — Duyuru`;
      const now = Date.now();
      const announcementId = `ann-${crypto.randomUUID()}`;
      const allUsers = await store.getAllUsers();

      await Promise.all(
        allUsers.map((u) =>
          store.createNotification({
            id: `notif-${crypto.randomUUID()}`,
            user_id: u.id,
            title: notifTitle,
            body: rawBody,
            type: 'announcement',
            is_read: u.id === authUser.id ? 1 : 0,
            created_at: now,
          }),
        ),
      );

      bgBroadcast(
        realtime.broadcastAll({
          type: 'announcement:received',
          announcement: {
            id: announcementId,
            title: notifTitle,
            rawTitle,
            body: rawBody,
            senderUsername: senderLabel,
            senderAvatarUrl: authUser.avatar_url,
            createdAt: now,
          },
        }),
      );

      const recipientIds = allUsers.filter((u) => u.id !== authUser.id).map((u) => u.id);
      if (recipientIds.length > 0) {
        bgBroadcast(
          sendPushToUsers(store, recipientIds, {
            kind: 'announcement',
            roomKey: '',
            senderId: authUser.id,
            senderName: senderLabel,
            senderAvatarUrl: authUser.avatar_url,
            preview: rawTitle ? `${rawTitle}: ${rawBody}` : rawBody,
          }),
        );
      }

      res.json({
        ok: true,
        sentCount: allUsers.length,
        announcement: {
          id: announcementId,
          title: notifTitle,
          rawTitle,
          body: rawBody,
          senderUsername: senderLabel,
          senderAvatarUrl: authUser.avatar_url,
          createdAt: now,
        },
      });
    }),
  );

  // --- ROBLOX FOLLOW CHECK (/api/check-follow) + GÖREVLƏR (TASKS) ---
  app.post(
    '/api/check-follow',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;

      const robloxUsername =
        typeof req.body?.robloxUsername === 'string'
          ? req.body.robloxUsername.trim()
          : typeof req.body?.username === 'string'
            ? req.body.username.trim()
            : '';
      const rawTargetId =
        typeof req.body?.targetUserId === 'string'
          ? req.body.targetUserId.replace(/\D/g, '').trim()
          : typeof req.body?.targetId === 'string'
            ? req.body.targetId.replace(/\D/g, '').trim()
            : DEFAULT_PRIMARY_ROBLOX_USER_ID;
      const targetUserId = rawTargetId || DEFAULT_PRIMARY_ROBLOX_USER_ID;

      const verifyResult = await verifyRobloxTaskCompletion({
        robloxUsername,
        taskType: 'user',
        robloxTargetId: targetUserId,
      });

      res.json({
        ok: verifyResult.verified,
        verified: verifyResult.verified,
        following: verifyResult.verified,
        status: verifyResult.verified ? 'approved' : 'rejected',
        robloxUserId: verifyResult.robloxUserId ?? null,
        resolvedUsername: verifyResult.resolvedUsername ?? null,
        targetUserId,
        message: verifyResult.message,
        error: verifyResult.verified ? undefined : verifyResult.message,
      });
    }),
  );

  app.get(
    '/api/tasks',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const state = await store.getUserTaskOverview(authUser.id, Date.now());
      res.json(state);
    }),
  );

  app.post(
    '/api/tasks/:id/complete',
    requireAuth,
    asyncRoute(async (req, res) => {
      const authUser = (req as express.Request & { authUser: DbUser }).authUser;
      if (await rejectIfGuest(authUser.id, res)) return;
      const taskId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!taskId) {
        res.status(400).json({ error: 'Görev seçilməyib' });
        return;
      }

      const now = Date.now();
      const overviewBefore = await store.getUserTaskOverview(authUser.id, now);
      const task = overviewBefore.tasks.find((t) => t.id === taskId);
      if (!task) {
        res.status(404).json({ error: 'Görev tapılmadı' });
        return;
      }
      if (overviewBefore.completedTaskIds.includes(taskId)) {
        res.status(409).json({
          error: 'Bu görevi artıq tamamlamısınız.',
          taskState: overviewBefore,
        });
        return;
      }
      if (overviewBefore.limitReached) {
        res.status(429).json({
          error: 'Gündəlik görev limitiniz dolub. Növbəti görevlər gecə saat 00:00-dan sonra açılacaq.',
          taskState: overviewBefore,
        });
        return;
      }

      const robloxUsername =
        typeof req.body?.robloxUsername === 'string' ? req.body.robloxUsername.trim() : '';
      const verifyResult = await verifyRobloxTaskCompletion({
        robloxUsername,
        taskType: task.taskType === 'community' ? 'community' : 'user',
        robloxTargetId: task.robloxTargetId,
      });

      if (!verifyResult.verified) {
        res.json({
          ok: false,
          verified: false,
          status: 'rejected',
          error: verifyResult.message,
          robloxUserId: verifyResult.robloxUserId,
          taskState: overviewBefore,
        });
        return;
      }

      const result = await store.completeUserTask(authUser.id, taskId, Date.now());
      if (!result.ok) {
        if (result.reason === 'not_found') {
          res.status(404).json({ error: 'Görev tapılmadı' });
          return;
        }
        if (result.reason === 'already_completed') {
          res.status(409).json({
            error: 'Bu görevi artıq tamamlamısınız.',
            taskState: result.state,
          });
          return;
        }
        if (result.reason === 'daily_limit_reached') {
          res.status(429).json({
            error: 'Gündəlik görev limitiniz dolub. Növbəti görevlər gecə saat 00:00-dan sonra açılacaq.',
            taskState: result.state,
          });
          return;
        }
        res.status(400).json({ error: 'Görev tamamlana bilmədi' });
        return;
      }

      const enrich = await getUserEnrichmentMaps();
      const sanitized = sanitizeWithEnrich(authUser, enrich);
      bgBroadcast(broadcastDirectoryUpdate());
      bgBroadcast(realtime.sendToUser(authUser.id, { type: 'me:updated', user: sanitized }));

      res.json({
        ok: true,
        verified: true,
        status: 'approved',
        rewardNova: result.rewardNova ?? 0,
        robloxUserId: verifyResult.robloxUserId,
        taskState: result.state,
        user: sanitized,
      });
    }),
  );

  app.get(
    '/api/admin/tasks',
    requireAuth,
    requireAdmin,
    asyncRoute(async (_req, res) => {
      const tasksConfig = await store.getTasksConfig();
      res.json({ tasksConfig });
    }),
  );

  app.post(
    '/api/admin/tasks/settings',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const rawLimit = Number(req.body?.dailyLimit);
      if (!Number.isFinite(rawLimit) || rawLimit < 1 || rawLimit > 50) {
        res.status(400).json({ error: 'Gündəlik görev limiti 1 ilə 50 arasında olmalıdır' });
        return;
      }
      const prev = await store.getTasksConfig();
      const next = await store.saveTasksConfig({
        ...prev,
        dailyLimit: Math.floor(rawLimit),
        updatedAt: Date.now(),
      });
      bgBroadcast(realtime.broadcastAll({ type: 'tasks:updated' }));
      res.json({ ok: true, tasksConfig: next });
    }),
  );

  app.post(
    '/api/admin/tasks',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const durationText =
        typeof req.body?.durationText === 'string' ? req.body.durationText.trim() : '';
      const rawActionUrl =
        typeof req.body?.actionUrl === 'string' ? req.body.actionUrl.trim() : '';
      const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
      const rewardNova = Math.floor(Number(req.body?.rewardNova));
      const taskType = req.body?.taskType === 'community' ? 'community' : 'user';
      const robloxTargetId =
        typeof req.body?.robloxTargetId === 'string'
          ? req.body.robloxTargetId.replace(/\D/g, '').trim()
          : '';

      if (!title || title.length > 140) {
        res.status(400).json({ error: 'Görev başlığı 1–140 simvol olmalıdır' });
        return;
      }
      if (!Number.isFinite(rewardNova) || rewardNova < 1 || rewardNova > 10000) {
        res.status(400).json({ error: 'Veriləcək NOVA miqdarı ən azı 1 olmalıdır' });
        return;
      }
      if (!robloxTargetId || !/^\d{1,20}$/.test(robloxTargetId)) {
        res.status(400).json({
          error:
            taskType === 'community'
              ? 'Roblox topluluq ID-sini düzgün daxil edin (yalnız rəqəmlər).'
              : 'Roblox istifadəçi ID-sini düzgün daxil edin (yalnız rəqəmlər).',
        });
        return;
      }

      const defaultDirectUrl =
        taskType === 'community'
          ? `https://www.roblox.com/communities/${robloxTargetId}`
          : `https://www.roblox.com/users/${robloxTargetId}/profile`;
      const safeImageUrl =
        imageUrl && isValidMediaUrl(imageUrl) ? imageUrl : DEFAULT_TASK_IMAGE_URL;

      const now = Date.now();
      const newTask: TaskItem = {
        id: `task-${crypto.randomUUID().slice(0, 12)}`,
        title,
        description: description.slice(0, 400),
        durationText: (durationText || '3-5 dəqiqə').slice(0, 60),
        rewardNova,
        imageUrl: safeImageUrl,
        actionUrl: (rawActionUrl || defaultDirectUrl).slice(0, 500),
        taskType,
        robloxTargetId,
        createdAt: now,
        updatedAt: now,
      };
      const prev = await store.getTasksConfig();
      const next = await store.saveTasksConfig({
        ...prev,
        tasks: [newTask, ...prev.tasks],
        updatedAt: now,
      });
      bgBroadcast(realtime.broadcastAll({ type: 'tasks:updated' }));
      res.status(201).json({ ok: true, task: newTask, tasksConfig: next });
    }),
  );

  app.put(
    '/api/admin/tasks/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const taskId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const prev = await store.getTasksConfig();
      const idx = prev.tasks.findIndex((t) => t.id === taskId);
      if (idx === -1) {
        res.status(404).json({ error: 'Görev tapılmadı' });
        return;
      }
      const existing = prev.tasks[idx];
      const title =
        typeof req.body?.title === 'string' ? req.body.title.trim() : existing.title;
      const description =
        typeof req.body?.description === 'string'
          ? req.body.description.trim()
          : existing.description;
      const durationText =
        typeof req.body?.durationText === 'string'
          ? req.body.durationText.trim()
          : existing.durationText;
      const actionUrl =
        typeof req.body?.actionUrl === 'string'
          ? req.body.actionUrl.trim()
          : existing.actionUrl;
      const rawImageUrl =
        typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim()
          ? req.body.imageUrl.trim()
          : existing.imageUrl;
      const imageUrl = isValidMediaUrl(rawImageUrl) ? rawImageUrl : existing.imageUrl;
      const rewardNova =
        req.body?.rewardNova !== undefined
          ? Math.floor(Number(req.body.rewardNova))
          : existing.rewardNova;
      const taskType =
        req.body?.taskType === 'community' || req.body?.taskType === 'user'
          ? req.body.taskType
          : existing.taskType || 'user';
      const robloxTargetId =
        req.body?.robloxTargetId !== undefined
          ? String(req.body.robloxTargetId).replace(/\D/g, '').trim()
          : existing.robloxTargetId;

      if (!title || title.length > 140) {
        res.status(400).json({ error: 'Görev başlığı 1–140 simvol olmalıdır' });
        return;
      }
      if (!Number.isFinite(rewardNova) || rewardNova < 1 || rewardNova > 10000) {
        res.status(400).json({ error: 'Veriləcək NOVA miqdarı ən azı 1 olmalıdır' });
        return;
      }
      if (!robloxTargetId || !/^\d{1,20}$/.test(robloxTargetId)) {
        res.status(400).json({
          error:
            taskType === 'community'
              ? 'Roblox topluluq ID-sini düzgün daxil edin (yalnız rəqəmlər).'
              : 'Roblox istifadəçi ID-sini düzgün daxil edin (yalnız rəqəmlər).',
        });
        return;
      }

      const defaultDirectUrl =
        taskType === 'community'
          ? `https://www.roblox.com/communities/${robloxTargetId}`
          : `https://www.roblox.com/users/${robloxTargetId}/profile`;

      const now = Date.now();
      const updatedTask: TaskItem = {
        ...existing,
        title,
        description: description.slice(0, 400),
        durationText: (durationText || '3-5 dəqiqə').slice(0, 60),
        rewardNova,
        imageUrl,
        actionUrl: (actionUrl || defaultDirectUrl).slice(0, 500),
        taskType,
        robloxTargetId,
        updatedAt: now,
      };
      const nextTasks = [...prev.tasks];
      nextTasks[idx] = updatedTask;
      const next = await store.saveTasksConfig({
        ...prev,
        tasks: nextTasks,
        updatedAt: now,
      });
      bgBroadcast(realtime.broadcastAll({ type: 'tasks:updated' }));
      res.json({ ok: true, task: updatedTask, tasksConfig: next });
    }),
  );

  app.delete(
    '/api/admin/tasks/:id',
    requireAuth,
    requireAdmin,
    asyncRoute(async (req, res) => {
      const taskId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const prev = await store.getTasksConfig();
      const nextTasks = prev.tasks.filter((t) => t.id !== taskId);
      if (nextTasks.length === prev.tasks.length) {
        res.status(404).json({ error: 'Görev tapılmadı' });
        return;
      }
      const next = await store.saveTasksConfig({
        ...prev,
        tasks: nextTasks,
        updatedAt: Date.now(),
      });
      bgBroadcast(realtime.broadcastAll({ type: 'tasks:updated' }));
      res.json({ ok: true, tasksConfig: next });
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

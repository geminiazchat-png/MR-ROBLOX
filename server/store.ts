export type AllowedMsgTheme =
  | 'none'
  | 'rainbow'
  | 'gold'
  | 'neon'
  | 'aurora'
  | 'crimson'
  | 'ocean'
  | 'galaxy'
  | 'emerald_pulse'
  | 'sunset_velvet'
  | 'retro_pixel'
  | 'controller'
  | 'rgb_neon'
  | 'cyber_mech'
  | 'gamer_cat'
  | 'level_up';

export type GamingMsgTheme =
  | 'retro_pixel'
  | 'controller'
  | 'rgb_neon'
  | 'cyber_mech'
  | 'gamer_cat'
  | 'level_up';

export const PLUS_ONLY_MSG_THEME_IDS: AllowedMsgTheme[] = [
  'emerald_pulse',
  'sunset_velvet',
];

export const COLOR_MSG_THEME_IDS: AllowedMsgTheme[] = [
  'rainbow',
  'gold',
  'neon',
  'aurora',
  'crimson',
  'ocean',
  'galaxy',
  ...PLUS_ONLY_MSG_THEME_IDS,
];

export const GAMING_MSG_THEME_IDS: GamingMsgTheme[] = [
  'retro_pixel',
  'controller',
  'rgb_neon',
  'cyber_mech',
  'gamer_cat',
  'level_up',
];

export const GAMING_THEME_CATALOG: Record<
  GamingMsgTheme,
  { label: string; priceAzn: number }
> = {
  retro_pixel: { label: 'Retro Pixel', priceAzn: 1.99 },
  controller: { label: 'Controller', priceAzn: 1.99 },
  rgb_neon: { label: 'RGB Neon', priceAzn: 1.99 },
  cyber_mech: { label: 'Cyber Mech', priceAzn: 3.99 },
  gamer_cat: { label: 'Gamer Cat', priceAzn: 3.99 },
  level_up: { label: 'Level Up', priceAzn: 3.99 },
};

export const LOCKED_MSG_THEME_IDS: AllowedMsgTheme[] = [
  ...COLOR_MSG_THEME_IDS,
  ...GAMING_MSG_THEME_IDS,
];

export const ALL_MSG_THEME_IDS: AllowedMsgTheme[] = ['none', ...LOCKED_MSG_THEME_IDS];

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
  active_msg_theme: AllowedMsgTheme;
  first_login_completed: number;
  can_change_phone: number;
  created_at: number;
}

export interface GroupRecord {
  id: string;
  name: string;
  avatarUrl: string | null;
  createdBy: string;
  createdAt: number;
  memberIds: string[];
}

export interface MessageRow {
  id: string;
  room_key: string;
  sender_id: string;
  type: string;
  content: string;
  media_url: string | null;
  msg_theme: string;
  created_at: number;
}

export interface PhoneRequestJoined {
  id: string;
  userId: string;
  username: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: string;
  is_read: number;
  created_at: number;
}

export interface RealtimeEmitter {
  sendToUser(userId: string, event: unknown): Promise<void> | void;
  sendToUsers(userIds: string[], event: unknown): Promise<void> | void;
  broadcastAll(event: unknown): Promise<void> | void;
  getOnlineUserIds(): string[];
  getActiveCallsSnapshot?(
    users: DbUser[],
    groups: GroupRecord[],
  ): {
    id: string;
    kind: 'direct' | 'group';
    roomLabel: string;
    groupId?: string;
    isVideo: boolean;
    participantIds: string[];
    startedAt: number;
  }[];
  kickFromCall?(
    authAdminUsername: string,
    targetUserId: string,
    kind: 'direct' | 'group',
    groupId?: string,
  ): Promise<void> | void;
  controlCallParticipant?(
    authAdminUsername: string,
    targetUserId: string,
    action: 'mute' | 'unmute' | 'video-off' | 'video-on',
    kind: 'direct' | 'group',
    groupId?: string,
  ): Promise<void> | void;
}

export interface ChatStore {
  mode: 'supabase' | 'sqlite';
  ensureSeeded(): Promise<void>;
  getVaultKey(): Promise<Buffer>;

  // Sessions
  getSessionByToken(token: string): Promise<{ user: DbUser; isPersistent: boolean } | null>;
  createSession(
    token: string,
    userId: string,
    expiresAt: number,
    isPersistent: boolean,
  ): Promise<void>;
  deleteSession(token: string): Promise<void>;

  // Users
  getAllUsers(): Promise<DbUser[]>;
  getUserById(id: string): Promise<DbUser | null>;
  getUsersByPhone(phone: string): Promise<DbUser[]>;
  isUsernameTaken(username: string, excludeUserId?: string): Promise<boolean>;
  createUser(user: DbUser): Promise<DbUser>;
  updateUser(id: string, patch: Partial<DbUser>): Promise<DbUser>;
  deleteUser(id: string): Promise<void>;
  getAdmins(): Promise<{ id: string }[]>;

  // Rooms & Groups
  canAccessRoom(userId: string, roomKey: string): Promise<boolean>;
  getRoomParticipantIds(roomKey: string): Promise<string[]>;
  getGroupsForUser(userId: string): Promise<GroupRecord[]>;
  getAllGroups(): Promise<GroupRecord[]>;
  getGroupById(groupId: string): Promise<GroupRecord | null>;
  createGroup(group: {
    id: string;
    name: string;
    avatarUrl: string | null;
    createdBy: string;
    createdAt: number;
    memberIds: string[];
  }): Promise<GroupRecord>;
  updateGroup(
    groupId: string,
    patch: { name: string; avatarUrl: string | null; memberIds?: string[] },
  ): Promise<GroupRecord>;
  deleteGroup(groupId: string): Promise<void>;

  // Messages
  getLastMessagesForRooms(roomKeys: string[]): Promise<Record<string, MessageRow>>;
  getLastMessageForRoom(roomKey: string): Promise<MessageRow | null>;
  getMessages(roomKey: string, limit?: number): Promise<MessageRow[]>;
  getMessageById(id: string): Promise<MessageRow | null>;
  insertMessage(msg: MessageRow): Promise<void>;
  deleteMessage(id: string): Promise<void>;

  // Phone Requests & Notifications
  hasPendingPhoneRequest(userId: string): Promise<boolean>;
  countPendingPhoneRequests(): Promise<number>;
  createPhoneRequest(id: string, userId: string, createdAt: number): Promise<void>;
  getAllPhoneRequestsWithUsers(): Promise<PhoneRequestJoined[]>;
  getPhoneRequestById(id: string): Promise<{ id: string; user_id: string; status: string } | null>;
  resolvePhoneRequest(
    id: string,
    decision: 'approved' | 'rejected',
    resolvedAt: number,
  ): Promise<void>;
  getNotifications(userId: string, limit?: number): Promise<NotificationRow[]>;
  createNotification(n: NotificationRow): Promise<void>;
  markNotificationsRead(userId: string): Promise<void>;

  // Media Storage
  createSignedUploadUrl?(
    filename: string,
    mimeType: string,
  ): Promise<{ signedUrl: string; token: string; path: string; publicUrl: string }>;
  saveUploadedBuffer(filename: string, buffer: Buffer, mimeType: string): Promise<string>;
  deleteStoredMedia(mediaUrl: string): Promise<void>;

  // RoScroll Social Video Platform
  getRoScrollAccountById(id: string): Promise<RoScrollAccountRow | null>;
  getRoScrollAccountByChatUserId(chatUserId: string): Promise<RoScrollAccountRow | null>;
  getRoScrollAccountByHandle(handle: string): Promise<RoScrollAccountRow | null>;
  isRoScrollHandleTaken(handle: string, excludeAccountId?: string): Promise<boolean>;
  getAllRoScrollAccounts(): Promise<RoScrollAccountRow[]>;
  createRoScrollAccount(acc: RoScrollAccountRow): Promise<RoScrollAccountRow>;
  updateRoScrollAccount(id: string, patch: Partial<RoScrollAccountRow>): Promise<RoScrollAccountRow>;
  unlinkRoScrollChatUser(chatUserId: string): Promise<void>;

  getAllRoScrollPosts(): Promise<RoScrollPostRow[]>;
  getRoScrollPostById(id: string): Promise<RoScrollPostRow | null>;
  createRoScrollPost(post: RoScrollPostRow): Promise<RoScrollPostRow>;
  deleteRoScrollPost(id: string): Promise<void>;
  updateRoScrollPost(id: string, patch: Partial<RoScrollPostRow>): Promise<RoScrollPostRow>;

  getAllRoScrollFollows(): Promise<{ follower_id: string; following_id: string }[]>;
  toggleRoScrollFollow(followerId: string, followingId: string): Promise<boolean>;

  getAllRoScrollLikes(): Promise<{ post_id: string; account_id: string }[]>;
  toggleRoScrollLike(postId: string, accountId: string): Promise<boolean>;

  recordRoScrollView(postId: string, viewerAccountId: string): Promise<{ counted: boolean; realViewsCount: number }>;

  getRoScrollComments(postId: string): Promise<RoScrollCommentRow[]>;
  getAllRoScrollCommentCounts(): Promise<Record<string, number>>;
  getRoScrollCommentById(id: string): Promise<RoScrollCommentRow | null>;
  createRoScrollComment(c: RoScrollCommentRow): Promise<RoScrollCommentRow>;
  deleteRoScrollComment(id: string): Promise<void>;

  // Web Push Notifications
  getOrCreateVapidKeys(): Promise<{ publicKey: string; privateKey: string }>;
  savePushSubscription(sub: PushSubscriptionRow): Promise<void>;
  deletePushSubscriptionByEndpoint(endpoint: string): Promise<void>;
  getPushSubscriptionsForUsers(userIds: string[]): Promise<PushSubscriptionRow[]>;

  // Pending Ringing Call Invites (for push wake-up)
  savePendingCall(call: PendingCallRecord): Promise<void>;
  getPendingCallsForUser(userId: string, groupIds: string[]): Promise<PendingCallRecord[]>;
  deletePendingCallsForPair(
    kind: 'direct' | 'group',
    userA: string,
    userB?: string,
    groupId?: string,
  ): Promise<void>;

  // Badges & Message Replies
  getUserBadgesMap(): Promise<Record<string, BadgeType[]>>;
  setUserBadges(userId: string, badges: BadgeType[]): Promise<void>;
  getMessageRepliesMap(): Promise<Record<string, MessageReplyMeta>>;
  saveMessageReply(messageId: string, reply: MessageReplyMeta): Promise<void>;
  deleteMessageReply(messageId: string): Promise<void>;

  // HiChat Plus Membership & Payments
  getUserPlusMap(): Promise<Record<string, UserPlusRecord>>;
  setUserPlus(userId: string, record: UserPlusRecord): Promise<void>;
  getPlusRequests(): Promise<PlusRequestRecord[]>;
  createPlusRequest(req: PlusRequestRecord): Promise<void>;
  resolvePlusRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    resolvedAt: number,
  ): Promise<PlusRequestRecord | null>;
  isStripeSessionUsed(sessionId: string): Promise<boolean>;
  markStripeSessionUsed(sessionId: string): Promise<void>;

  // User Last Seen & Gaming Message Theme Purchases
  getUserLastSeenMap(): Promise<Record<string, number>>;
  updateUserLastSeen(userId: string, timestamp?: number): Promise<Record<string, number>>;
  getRoomReadMap(userId: string): Promise<Record<string, number>>;
  markRoomRead(userId: string, roomKey: string, readAt?: number): Promise<Record<string, number>>;
  countUnreadForRooms(
    userId: string,
    roomKeys: string[],
    readMap: Record<string, number>,
    fallbackTs: number,
  ): Promise<Record<string, number>>;
  getThemeRequests(): Promise<ThemeRequestRecord[]>;
  createThemeRequest(req: ThemeRequestRecord): Promise<void>;
  resolveThemeRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    resolvedAt: number,
  ): Promise<ThemeRequestRecord | null>;
}

export type PlusPlan = 'plus' | 'ultraplus';
export type PlusTier = 'none' | PlusPlan;
export type PlusPaymentMethod = 'm10' | 'card';

export const PLUS_INTRO_PRICE_AZN = 0.99;
export const PLUS_REGULAR_PRICE_AZN = 2.99;
export const ULTRAPLUS_INTRO_PRICE_AZN = 4.99;
export const ULTRAPLUS_REGULAR_PRICE_AZN = 9.99;
export const PLUS_INTRO_MONTHS = 3;
export const PLUS_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export interface UserPlusRecord {
  active: boolean;
  tier?: PlusPlan;
  startedAt: number;
  expiresAt: number;
  monthsPurchased: number;
  ultraMonthsPurchased?: number;
  provider: 'stripe' | 'manual' | 'admin';
  lastPaidAzn: number;
  updatedAt: number;
}

export interface PlusRequestRecord {
  id: string;
  userId: string;
  username: string;
  plan?: PlusPlan;
  paymentMethod?: PlusPaymentMethod;
  last4?: string;
  priceAzn: number;
  monthNumber: number;
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
}

export interface ThemeRequestRecord {
  id: string;
  userId: string;
  username: string;
  themeId: GamingMsgTheme;
  themeLabel: string;
  priceAzn: number;
  paymentMethod: PlusPaymentMethod;
  last4: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
}

export function isUserPlusActive(record?: UserPlusRecord | null, now = Date.now()): boolean {
  return Boolean(record && record.active && record.expiresAt > now);
}

export function getUserPlusTier(record?: UserPlusRecord | null, now = Date.now()): PlusTier {
  if (!isUserPlusActive(record, now) || !record) return 'none';
  return record.tier === 'ultraplus' ? 'ultraplus' : 'plus';
}

export function getNextPlanPriceInfo(
  record: UserPlusRecord | null | undefined,
  plan: PlusPlan = 'plus',
): {
  priceAzn: number;
  isIntroPrice: boolean;
  introMonthsRemaining: number;
  nextMonthNumber: number;
} {
  const used =
    plan === 'ultraplus'
      ? Math.max(0, Number(record?.ultraMonthsPurchased || 0))
      : Math.max(0, Number(record?.monthsPurchased || 0));
  const introMonthsRemaining = Math.max(0, PLUS_INTRO_MONTHS - used);
  const isIntroPrice = introMonthsRemaining > 0;
  const priceAzn =
    plan === 'ultraplus'
      ? isIntroPrice
        ? ULTRAPLUS_INTRO_PRICE_AZN
        : ULTRAPLUS_REGULAR_PRICE_AZN
      : isIntroPrice
        ? PLUS_INTRO_PRICE_AZN
        : PLUS_REGULAR_PRICE_AZN;
  return {
    priceAzn,
    isIntroPrice,
    introMonthsRemaining,
    nextMonthNumber: used + 1,
  };
}

export function getNextPlusPriceInfo(record?: UserPlusRecord | null) {
  return getNextPlanPriceInfo(record, 'plus');
}

export type BadgeType = 'blue' | 'yellow' | 'green';

export const ALLOWED_BADGE_TYPES: BadgeType[] = ['blue', 'yellow', 'green'];

export interface MessageReplyMeta {
  messageId: string;
  senderName: string;
  snippet: string;
}

export function sanitizeBadgeList(input: unknown): BadgeType[] {
  if (!Array.isArray(input)) return [];
  const out: BadgeType[] = [];
  for (const item of input) {
    if (
      (item === 'blue' || item === 'yellow' || item === 'green') &&
      !out.includes(item)
    ) {
      out.push(item);
      if (out.length >= 3) break;
    }
  }
  return out;
}

export function getDefaultBadgesForUser(u: { id: string; username: string }): BadgeType[] {
  const norm = String(u.username || '').trim().toLocaleUpperCase('az');
  if (u.id === 'user-tofiq-admin' || norm === 'TOFİQ' || norm === 'TOFIQ') {
    return ['blue'];
  }
  return [];
}

export function resolveUserBadges(
  u: { id: string; username: string },
  badgesMap?: Record<string, BadgeType[]>,
): BadgeType[] {
  if (badgesMap && Object.prototype.hasOwnProperty.call(badgesMap, u.id)) {
    return sanitizeBadgeList(badgesMap[u.id]);
  }
  return getDefaultBadgesForUser(u);
}

export interface PendingCallRecord {
  id: string;
  kind: 'direct' | 'group';
  caller_id: string;
  target_user_id: string | null;
  group_id: string | null;
  is_video: number;
  offer_json: string | null;
  created_at: number;
  expires_at: number;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: number;
}

export interface RoScrollAccountRow {
  id: string;
  chat_user_id: string | null;
  handle: string;
  display_name: string;
  password_hash: string;
  password_enc: string;
  avatar_url: string | null;
  bio: string;
  follower_boost: number;
  tutorial_completed: number;
  created_at: number;
}

export interface RoScrollPostRow {
  id: string;
  author_id: string;
  media_type: 'video' | 'image';
  media_url: string;
  caption: string;
  music_id: string | null;
  music_title: string | null;
  music_url: string | null;
  mute_original_audio: number;
  real_views_count: number;
  views_boost: number;
  likes_boost: number;
  created_at: number;
}

export interface RoScrollCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: number;
}

export function sanitizeUser(
  u: DbUser,
  badgesMap?: Record<string, BadgeType[]>,
  plusMap?: Record<string, UserPlusRecord>,
  lastSeenMap?: Record<string, number>,
) {
  let unlocked: string[] = [];
  try {
    unlocked = JSON.parse(u.unlocked_themes || '[]');
  } catch {
    unlocked = [];
  }
  const plusRec = plusMap?.[u.id] || null;
  const plusTier = getUserPlusTier(plusRec);
  const isPlus = plusTier !== 'none';
  if (plusTier === 'ultraplus') {
    unlocked = Array.from(new Set([...unlocked, ...COLOR_MSG_THEME_IDS]));
  }
  const nextPricing = getNextPlanPriceInfo(plusRec, 'plus');
  const nextUltraPricing = getNextPlanPriceInfo(plusRec, 'ultraplus');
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
    createdAt: Number(u.created_at),
    lastSeenAt: lastSeenMap?.[u.id] ?? null,
    badges: resolveUserBadges(u, badgesMap),
    isPlus,
    plusTier,
    plusInfo: {
      active: isPlus,
      tier: plusTier,
      expiresAt: isPlus && plusRec ? plusRec.expiresAt : null,
      monthsPurchased: plusRec ? plusRec.monthsPurchased : 0,
      ultraMonthsPurchased: plusRec?.ultraMonthsPurchased || 0,
      introMonthsRemaining: nextPricing.introMonthsRemaining,
      nextPriceAzn: nextPricing.priceAzn,
      isIntroPrice: nextPricing.isIntroPrice,
      ultraIntroMonthsRemaining: nextUltraPricing.introMonthsRemaining,
      ultraNextPriceAzn: nextUltraPricing.priceAzn,
      ultraIsIntroPrice: nextUltraPricing.isIntroPrice,
    },
  };
}

export function getPublicUser(
  u: DbUser,
  badgesMap?: Record<string, BadgeType[]>,
  plusMap?: Record<string, UserPlusRecord>,
  lastSeenMap?: Record<string, number>,
) {
  let unlocked: string[] = [];
  try {
    unlocked = JSON.parse(u.unlocked_themes || '[]');
  } catch {
    unlocked = [];
  }
  const plusTier = getUserPlusTier(plusMap?.[u.id]);
  const isPlus = plusTier !== 'none';
  if (plusTier === 'ultraplus') {
    unlocked = Array.from(new Set([...unlocked, ...COLOR_MSG_THEME_IDS]));
  }
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    avatarUrl: u.avatar_url,
    activeMsgTheme: u.active_msg_theme,
    unlockedThemes: unlocked,
    lastSeenAt: lastSeenMap?.[u.id] ?? null,
    badges: resolveUserBadges(u, badgesMap),
    isPlus,
    plusTier,
  };
}

export function makeDmRoomKey(userA: string, userB: string): string {
  return userA < userB ? `dm:${userA}:${userB}` : `dm:${userB}:${userA}`;
}


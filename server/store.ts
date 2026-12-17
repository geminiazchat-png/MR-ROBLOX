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

export type LockedBorderId =
  | 'retro_pixel'
  | 'controller'
  | 'rgb_neon'
  | 'cyber_mech'
  | 'gamer_cat'
  | 'level_up'
  | 'arcade_pixel_live'
  | 'gamepad_pro_live'
  | 'cyber_mech_live'
  | 'gamer_cat_live'
  | 'rgb_neon_live'
  | 'level_up_live';

export type BorderId = 'none' | LockedBorderId;

export const LOCKED_BORDER_IDS: LockedBorderId[] = [
  'retro_pixel',
  'controller',
  'rgb_neon',
  'cyber_mech',
  'gamer_cat',
  'level_up',
  'arcade_pixel_live',
  'gamepad_pro_live',
  'cyber_mech_live',
  'gamer_cat_live',
  'rgb_neon_live',
  'level_up_live',
];

export const ALL_BORDER_IDS: BorderId[] = ['none', ...LOCKED_BORDER_IDS];

export const BORDER_CATALOG: Record<
  LockedBorderId,
  { label: string; priceAzn: number }
> = {
  retro_pixel: { label: 'Retro Pixel', priceAzn: 5.99 },
  controller: { label: 'Controller', priceAzn: 5.99 },
  rgb_neon: { label: 'RGB Neon', priceAzn: 5.99 },
  cyber_mech: { label: 'Cyber Mech', priceAzn: 8.99 },
  gamer_cat: { label: 'Gamer Cat', priceAzn: 8.99 },
  level_up: { label: 'Level Up', priceAzn: 8.99 },
  arcade_pixel_live: { label: 'Retro Pixel (Canlı)', priceAzn: 11.99 },
  gamepad_pro_live: { label: 'Controller (Canlı)', priceAzn: 11.99 },
  cyber_mech_live: { label: 'Cyber Mech (Canlı)', priceAzn: 11.99 },
  gamer_cat_live: { label: 'Gamer Cat (Canlı)', priceAzn: 11.99 },
  rgb_neon_live: { label: 'RGB Neon (Canlı)', priceAzn: 11.99 },
  level_up_live: { label: 'Level Up (Canlı)', priceAzn: 11.99 },
};

export const ULTRAPLUS_UNLOCKED_COLOR_THEMES: AllowedMsgTheme[] = [
  'aurora',
  'galaxy',
];

export const ULTRAPLUS_UNLOCKED_GAMING_THEMES: GamingMsgTheme[] = [
  'cyber_mech',
  'level_up',
];

export const ULTRAPLUS_UNLOCKED_BORDERS: LockedBorderId[] = [
  'cyber_mech_live',
  'level_up_live',
];

export interface UserBordersRecord {
  unlocked: LockedBorderId[];
  active: BorderId;
}

export interface BorderRequestRecord {
  id: string;
  userId: string;
  username: string;
  borderId: LockedBorderId;
  borderLabel: string;
  priceAzn: number;
  paymentMethod: PlusPaymentMethod;
  last4: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
}

export type NovaPackId = 'nova_100' | 'nova_450' | 'nova_1650';

export const NOVA_PACK_CATALOG: Record<
  NovaPackId,
  { id: NovaPackId; novaAmount: number; priceAzn: number; label: string }
> = {
  nova_100: { id: 'nova_100', novaAmount: 100, priceAzn: 2.99, label: '100 NOVA' },
  nova_450: { id: 'nova_450', novaAmount: 450, priceAzn: 13.99, label: '450 NOVA' },
  nova_1650: { id: 'nova_1650', novaAmount: 1650, priceAzn: 39.99, label: '1650 NOVA' },
};

export const NOVA_PACK_IDS: NovaPackId[] = ['nova_100', 'nova_450', 'nova_1650'];

export interface NovaPurchaseRequestRecord {
  id: string;
  userId: string;
  username: string;
  packId: NovaPackId;
  novaAmount: number;
  priceAzn: number;
  paymentMethod: PlusPaymentMethod;
  last4: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
}

export interface RegistrationRequestRecord {
  id: string;
  requestedName: string;
  claimTokenHash: string;
  status: 'pending' | 'approved_manual' | 'approved_auto' | 'rejected';
  mode?: 'manual' | 'auto';
  createdUserId?: string;
  createdUsername?: string;
  createdPasswordEnc?: string;
  claimed?: boolean;
  createdAt: number;
  resolvedAt: number | null;
}

export const OTP_EXPIRY_MS = 15 * 60_000;
export const OTP_DAILY_LIMIT = 200;
export const OTP_DEVICE_COOLDOWN_MS = 7 * 60_000;
export const OTP_DEVICE_MAX_CODES = 2;

export interface OtpDailyQuotaRecord {
  dateKey: string;
  count: number;
  updatedAt: number;
}

export interface OtpDailyQuotaStatus {
  dateKey: string;
  count: number;
  limit: number;
  remaining: number;
}

export interface OtpDeviceRecord {
  dateKey: string;
  count: number;
  lastSentAt: number;
  nextAllowedAt: number;
  updatedAt: number;
}

export interface OtpDeviceCooldownStatus {
  nextAllowedAt: number;
  cooldownRemainingMs: number;
}

export interface OtpReserveResult {
  allowed: boolean;
  reason: 'ok' | 'daily_limit' | 'device_cooldown' | 'device_limit';
  dateKey: string;
  count: number;
  limit: number;
  remaining: number;
  nextAllowedAt: number;
  cooldownRemainingMs: number;
}

export interface OtpChallengeRecord {
  id: string;
  username: string;
  email: string;
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
  used: boolean;
}

export interface PriceOverrideRecord {
  itemKey: string;
  permanentPriceAzn: number;
  promoPriceAzn?: number | null;
  promoExpiresAt?: number | null;
  permanentNovaPrice?: number | null;
  promoNovaPrice?: number | null;
  promoNovaExpiresAt?: number | null;
  updatedAt: number;
}

export function getEffectivePrice(
  itemKey: string,
  defaultPriceAzn: number,
  overrides?: Record<string, PriceOverrideRecord>,
  now = Date.now(),
): {
  priceAzn: number;
  regularPriceAzn: number;
  isPromoActive: boolean;
  promoExpiresAt: number | null;
} {
  const rec = overrides?.[itemKey];
  if (!rec) {
    return {
      priceAzn: defaultPriceAzn,
      regularPriceAzn: defaultPriceAzn,
      isPromoActive: false,
      promoExpiresAt: null,
    };
  }
  const regularPriceAzn =
    typeof rec.permanentPriceAzn === 'number' &&
    Number.isFinite(rec.permanentPriceAzn) &&
    rec.permanentPriceAzn >= 0
      ? Number(rec.permanentPriceAzn.toFixed(2))
      : defaultPriceAzn;
  const promoActive =
    typeof rec.promoPriceAzn === 'number' &&
    Number.isFinite(rec.promoPriceAzn) &&
    rec.promoPriceAzn >= 0 &&
    typeof rec.promoExpiresAt === 'number' &&
    rec.promoExpiresAt > now;
  return {
    priceAzn: promoActive ? Number(Number(rec.promoPriceAzn).toFixed(2)) : regularPriceAzn,
    regularPriceAzn,
    isPromoActive: promoActive,
    promoExpiresAt: promoActive ? Number(rec.promoExpiresAt) : null,
  };
}

export function getEffectiveNovaPrice(
  itemKey: string,
  effectivePriceAzn: number,
  overrides?: Record<string, PriceOverrideRecord>,
  now = Date.now(),
): {
  novaPrice: number;
  regularNovaPrice: number;
  permanentNovaPrice: number | null;
  promoNovaPrice: number | null;
  promoNovaExpiresAt: number | null;
  isNovaPromoActive: boolean;
  defaultNovaPrice: number;
} {
  const defaultNovaPrice = getNovaCostForAzn(effectivePriceAzn);
  const rec = overrides?.[itemKey];
  if (!rec) {
    return {
      novaPrice: defaultNovaPrice,
      regularNovaPrice: defaultNovaPrice,
      permanentNovaPrice: null,
      promoNovaPrice: null,
      promoNovaExpiresAt: null,
      isNovaPromoActive: false,
      defaultNovaPrice,
    };
  }
  const hasPermNova =
    typeof rec.permanentNovaPrice === 'number' &&
    Number.isFinite(rec.permanentNovaPrice) &&
    rec.permanentNovaPrice >= 1;
  const permanentNovaPrice = hasPermNova ? Math.round(Number(rec.permanentNovaPrice)) : null;
  const regularNovaPrice = permanentNovaPrice ?? defaultNovaPrice;
  const promoActive =
    typeof rec.promoNovaPrice === 'number' &&
    Number.isFinite(rec.promoNovaPrice) &&
    rec.promoNovaPrice >= 1 &&
    typeof rec.promoNovaExpiresAt === 'number' &&
    rec.promoNovaExpiresAt > now;
  const promoNovaPrice = promoActive ? Math.round(Number(rec.promoNovaPrice)) : null;
  return {
    novaPrice: promoNovaPrice ?? regularNovaPrice,
    regularNovaPrice,
    permanentNovaPrice,
    promoNovaPrice,
    promoNovaExpiresAt: promoActive ? Number(rec.promoNovaExpiresAt) : null,
    isNovaPromoActive: promoActive,
    defaultNovaPrice,
  };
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

  // User Last Seen, Unread, Delivery Receipts & Gaming Message Theme Purchases
  getUserLastSeenMap(): Promise<Record<string, number>>;
  updateUserLastSeen(userId: string, timestamp?: number): Promise<Record<string, number>>;
  getAllRoomReadsMap(): Promise<Record<string, Record<string, number>>>;
  getRoomReadMap(userId: string): Promise<Record<string, number>>;
  markRoomRead(userId: string, roomKey: string, readAt?: number): Promise<Record<string, number>>;
  getRoomDeliveredMap(): Promise<Record<string, Record<string, number>>>;
  markRoomDelivered(
    userId: string,
    roomKey: string,
    deliveredAt?: number,
  ): Promise<Record<string, number>>;
  markRoomsDeliveredBatch(
    userId: string,
    roomKeys: string[],
    deliveredAt?: number,
  ): Promise<Record<string, Record<string, number>>>;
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

  // Friends, Bios, Profile Borders, Registration Requests & Dynamic Pricing
  getUserFriendsMap(): Promise<Record<string, string[]>>;
  getFriendsForUser(userId: string): Promise<string[]>;
  addFriend(userId: string, friendId: string): Promise<string[]>;
  removeFriend(userId: string, friendId: string): Promise<string[]>;

  getUserBiosMap(): Promise<Record<string, string>>;
  setUserBio(userId: string, bio: string): Promise<string>;

  getUserEmailsMap(): Promise<Record<string, string>>;
  setUserEmail(userId: string, email: string): Promise<string>;

  getGuestAccountsMap(): Promise<Record<string, { createdAt: number }>>;
  setGuestAccount(userId: string, createdAt: number | null): Promise<void>;

  getUserNovaMap(): Promise<Record<string, UserNovaRecord>>;
  tickUserNovaActivity(
    userId: string,
    isForeground: boolean,
    now?: number,
  ): Promise<{
    record: UserNovaRecord;
    awardedNova: number;
    awardedMilestones: Array<{ minutes: number; reward: number; label: string }>;
  }>;
  adjustUserNova(
    userId: string,
    delta: number,
    requireSufficient?: boolean,
  ): Promise<{ ok: boolean; record: UserNovaRecord }>;
  getNovaSendDisabledMap(): Promise<Record<string, boolean>>;
  setUserNovaSendDisabled(userId: string, disabled: boolean): Promise<Record<string, boolean>>;
  transferUserNova(
    fromUserId: string,
    toUserId: string,
    amount: number,
  ): Promise<{
    ok: boolean;
    error?: string;
    senderRecord?: UserNovaRecord;
    recipientRecord?: UserNovaRecord;
  }>;
  redeemNovaPromoCode(
    userId: string,
    promoId: string,
    rewardNova: number,
    maxUsers: number | null,
  ): Promise<{
    ok: boolean;
    reason?: 'already_redeemed' | 'limit_reached' | 'invalid';
    record?: UserNovaRecord;
  }>;

  getUserBordersMap(): Promise<Record<string, UserBordersRecord>>;
  setUserBorders(
    userId: string,
    record: UserBordersRecord,
    allowAnyActive?: boolean,
  ): Promise<UserBordersRecord>;
  getBorderRequests(): Promise<BorderRequestRecord[]>;
  createBorderRequest(req: BorderRequestRecord): Promise<void>;
  resolveBorderRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    resolvedAt: number,
  ): Promise<BorderRequestRecord | null>;

  getNovaRequests(): Promise<NovaPurchaseRequestRecord[]>;
  createNovaRequest(req: NovaPurchaseRequestRecord): Promise<void>;
  resolveNovaRequest(
    requestId: string,
    decision: 'approved' | 'rejected',
    resolvedAt: number,
  ): Promise<NovaPurchaseRequestRecord | null>;

  getRegistrationRequests(): Promise<RegistrationRequestRecord[]>;
  getRegistrationRequestById(id: string): Promise<RegistrationRequestRecord | null>;
  createRegistrationRequest(req: RegistrationRequestRecord): Promise<void>;
  updateRegistrationRequest(
    id: string,
    patch: Partial<RegistrationRequestRecord>,
  ): Promise<RegistrationRequestRecord | null>;

  getPriceOverrides(): Promise<Record<string, PriceOverrideRecord>>;
  setPriceOverride(
    itemKey: string,
    record: PriceOverrideRecord,
  ): Promise<Record<string, PriceOverrideRecord>>;

  getOtpDailyQuota(now?: number): Promise<OtpDailyQuotaStatus>;
  getOtpDeviceCooldown(deviceKeys: string[], now?: number): Promise<OtpDeviceCooldownStatus>;
  reserveOtpSlotForDevice(deviceKeys: string[], now?: number): Promise<OtpReserveResult>;
  isOtpCodeIssued(codeDigest: string): Promise<boolean>;
  recordOtpCodeIssued(codeDigest: string): Promise<void>;
  getOtpChallenge(id: string): Promise<OtpChallengeRecord | null>;
  saveOtpChallenge(record: OtpChallengeRecord): Promise<void>;
  updateOtpChallenge(record: OtpChallengeRecord): Promise<void>;

  getTasksConfig(): Promise<TasksConfigRecord>;
  saveTasksConfig(config: TasksConfigRecord): Promise<TasksConfigRecord>;
  getUserTaskOverview(userId: string, now?: number): Promise<TasksOverviewState>;
  completeUserTask(
    userId: string,
    taskId: string,
    now?: number,
  ): Promise<{
    ok: boolean;
    reason?: 'not_found' | 'already_completed' | 'daily_limit_reached';
    rewardNova?: number;
    state?: TasksOverviewState;
  }>;
}

export const NOVA_TIME_MILESTONES = [
  { minutes: 10, ms: 10 * 60_000, reward: 1, label: '10 dəq' },
  { minutes: 20, ms: 20 * 60_000, reward: 2, label: '20 dəq' },
  { minutes: 40, ms: 40 * 60_000, reward: 5, label: '40 dəq' },
] as const;

export const NOVA_CYCLE_DURATION_MS = 40 * 60_000;
export const NOVA_DAILY_MAX_EARN = 8;

export function getBakuDateKey(now = Date.now()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Baku',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(now));
  } catch {
    // Fallback to UTC+4 (Asia/Baku)
    const bakuMs = now + 4 * 60 * 60 * 1000;
    return new Date(bakuMs).toISOString().slice(0, 10);
  }
}

export interface UserNovaRecord {
  balance: number;
  cycleActiveMs: number;
  claimedTierIndex: number;
  lastTickAt: number;
  totalActiveMs: number;
  dailyDateKey?: string;
  dailyEarnedNova?: number;
  updatedAt: number;
}

export function createEmptyNovaRecord(now = Date.now()): UserNovaRecord {
  return {
    balance: 0,
    cycleActiveMs: 0,
    claimedTierIndex: -1,
    lastTickAt: 0,
    totalActiveMs: 0,
    dailyDateKey: getBakuDateKey(now),
    dailyEarnedNova: 0,
    updatedAt: now,
  };
}

export function getRoundedAznPrice(priceAzn: number): number {
  if (!Number.isFinite(priceAzn) || priceAzn <= 0) return 0;
  return Math.max(1, Math.round(priceAzn));
}

export function getNovaCashbackForAzn(priceAzn: number): number {
  return getRoundedAznPrice(priceAzn) * 5;
}

export function getNovaCostForAzn(priceAzn: number): number {
  return getRoundedAznPrice(priceAzn) * 15;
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
  provider: 'stripe' | 'manual' | 'admin' | 'nova';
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
  priceOverrides?: Record<string, PriceOverrideRecord>,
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
  const defaultPrice =
    plan === 'ultraplus'
      ? isIntroPrice
        ? ULTRAPLUS_INTRO_PRICE_AZN
        : ULTRAPLUS_REGULAR_PRICE_AZN
      : isIntroPrice
        ? PLUS_INTRO_PRICE_AZN
        : PLUS_REGULAR_PRICE_AZN;
  const itemKey =
    plan === 'ultraplus'
      ? isIntroPrice
        ? 'plus:ultra_intro'
        : 'plus:ultra_regular'
      : isIntroPrice
        ? 'plus:plus_intro'
        : 'plus:plus_regular';
  const eff = getEffectivePrice(itemKey, defaultPrice, priceOverrides);
  return {
    priceAzn: eff.priceAzn,
    isIntroPrice,
    introMonthsRemaining,
    nextMonthNumber: used + 1,
  };
}

export function getNextPlusPriceInfo(
  record?: UserPlusRecord | null,
  priceOverrides?: Record<string, PriceOverrideRecord>,
) {
  return getNextPlanPriceInfo(record, 'plus', priceOverrides);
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

export function resolveUserBorders(
  userId: string,
  bordersMap?: Record<string, UserBordersRecord>,
  isUltraPlus = false,
): UserBordersRecord {
  const rec = bordersMap?.[userId];
  const baseUnlocked = Array.isArray(rec?.unlocked)
    ? rec.unlocked.filter((b): b is LockedBorderId => LOCKED_BORDER_IDS.includes(b))
    : [];
  const unlocked = isUltraPlus
    ? Array.from(new Set([...baseUnlocked, ...ULTRAPLUS_UNLOCKED_BORDERS]))
    : baseUnlocked;
  const active: BorderId =
    rec?.active && rec.active !== 'none' && unlocked.includes(rec.active as LockedBorderId)
      ? rec.active
      : 'none';
  return { unlocked, active };
}

export function sanitizeUser(
  u: DbUser,
  badgesMap?: Record<string, BadgeType[]>,
  plusMap?: Record<string, UserPlusRecord>,
  lastSeenMap?: Record<string, number>,
  biosMap?: Record<string, string>,
  bordersMap?: Record<string, UserBordersRecord>,
  priceOverrides?: Record<string, PriceOverrideRecord>,
  emailsMap?: Record<string, string>,
  novaMap?: Record<string, UserNovaRecord>,
  guestMap?: Record<string, { createdAt: number }>,
  novaSendDisabledMap?: Record<string, boolean>,
) {
  let unlocked: string[] = [];
  try {
    unlocked = JSON.parse(u.unlocked_themes || '[]');
  } catch {
    unlocked = [];
  }
  const guestEntry = guestMap?.[u.id] || null;
  const isGuest = Boolean(guestEntry);
  const plusRec = isGuest ? null : plusMap?.[u.id] || null;
  const plusTier = isGuest ? 'none' : getUserPlusTier(plusRec);
  const isPlus = !isGuest && plusTier !== 'none';
  const isUltraPlus = !isGuest && plusTier === 'ultraplus';
  if (isUltraPlus) {
    unlocked = Array.from(
      new Set([
        ...unlocked,
        ...ULTRAPLUS_UNLOCKED_COLOR_THEMES,
        ...ULTRAPLUS_UNLOCKED_GAMING_THEMES,
      ]),
    );
  } else if (isGuest) {
    unlocked = [];
  }
  const nextPricing = getNextPlanPriceInfo(plusRec, 'plus', priceOverrides);
  const nextUltraPricing = getNextPlanPriceInfo(plusRec, 'ultraplus', priceOverrides);
  const borderInfo = isGuest
    ? { unlocked: [] as LockedBorderId[], active: 'none' as BorderId }
    : resolveUserBorders(u.id, bordersMap, isUltraPlus);
  const novaRec = isGuest ? undefined : novaMap?.[u.id];
  const todayKey = getBakuDateKey();
  const isSameDay = novaRec?.dailyDateKey === todayKey;
  const effectiveCycleActiveMs = isSameDay
    ? Math.min(NOVA_CYCLE_DURATION_MS, Math.max(0, Number(novaRec?.cycleActiveMs || 0)))
    : 0;
  const effectiveClaimedIdx = isSameDay
    ? Math.min(
        NOVA_TIME_MILESTONES.length - 1,
        typeof novaRec?.claimedTierIndex === 'number' ? novaRec.claimedTierIndex : -1,
      )
    : -1;
  const effectiveDailyEarned = isSameDay
    ? Math.min(NOVA_DAILY_MAX_EARN, Math.max(0, Math.floor(Number(novaRec?.dailyEarnedNova || 0))))
    : 0;
  return {
    id: u.id,
    username: u.username,
    phone: u.phone,
    email: isGuest ? '' : emailsMap?.[u.id] || '',
    role: u.role,
    avatarUrl: u.avatar_url,
    bio: biosMap?.[u.id] || '',
    themeMode: u.theme_mode,
    unlockedThemes: unlocked,
    activeMsgTheme: isGuest ? 'none' : u.active_msg_theme,
    unlockedBorders: borderInfo.unlocked,
    activeAvatarBorder: borderInfo.active,
    firstLoginCompleted: isGuest ? true : Boolean(u.first_login_completed),
    canChangePhone: isGuest ? false : Boolean(u.can_change_phone),
    createdAt: Number(u.created_at),
    lastSeenAt: lastSeenMap?.[u.id] ?? null,
    badges: isGuest ? [] : resolveUserBadges(u, badgesMap),
    isPlus,
    plusTier,
    novaBalance: isGuest ? 0 : Math.max(0, Math.floor(Number(novaRec?.balance || 0))),
    novaCycleActiveMs: isGuest ? 0 : effectiveCycleActiveMs,
    novaClaimedTierIndex: isGuest ? -1 : effectiveClaimedIdx,
    novaTotalActiveMs: isGuest ? 0 : Math.max(0, Number(novaRec?.totalActiveMs || 0)),
    novaDailyEarned: isGuest ? 0 : effectiveDailyEarned,
    canSendNova: isGuest ? false : !Boolean(novaSendDisabledMap?.[u.id]),
    isGuest,
    guestCreatedAt: guestEntry ? Number(guestEntry.createdAt || u.created_at) : null,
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
  biosMap?: Record<string, string>,
  bordersMap?: Record<string, UserBordersRecord>,
  guestMap?: Record<string, { createdAt: number }>,
) {
  const isGuest = Boolean(guestMap?.[u.id]);
  let unlocked: string[] = [];
  if (!isGuest) {
    try {
      unlocked = JSON.parse(u.unlocked_themes || '[]');
    } catch {
      unlocked = [];
    }
  }
  const plusTier = isGuest ? 'none' : getUserPlusTier(plusMap?.[u.id]);
  const isPlus = !isGuest && plusTier !== 'none';
  const isUltraPlus = !isGuest && plusTier === 'ultraplus';
  if (isUltraPlus) {
    unlocked = Array.from(
      new Set([
        ...unlocked,
        ...ULTRAPLUS_UNLOCKED_COLOR_THEMES,
        ...ULTRAPLUS_UNLOCKED_GAMING_THEMES,
      ]),
    );
  }
  const borderInfo = isGuest
    ? { unlocked: [] as LockedBorderId[], active: 'none' as BorderId }
    : resolveUserBorders(u.id, bordersMap, isUltraPlus);
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    avatarUrl: u.avatar_url,
    bio: biosMap?.[u.id] || '',
    activeMsgTheme: isGuest ? 'none' : u.active_msg_theme,
    unlockedThemes: unlocked,
    unlockedBorders: borderInfo.unlocked,
    activeAvatarBorder: borderInfo.active,
    lastSeenAt: lastSeenMap?.[u.id] ?? null,
    badges: isGuest ? [] : resolveUserBadges(u, badgesMap),
    isPlus,
    plusTier,
    isGuest,
  };
}

export function makeDmRoomKey(userA: string, userB: string): string {
  return userA < userB ? `dm:${userA}:${userB}` : `dm:${userB}:${userA}`;
}

export type TaskTargetType = 'user' | 'community';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  durationText: string;
  rewardNova: number;
  imageUrl: string;
  actionUrl: string;
  taskType: TaskTargetType;
  robloxTargetId: string;
  createdAt: number;
  updatedAt: number;
}

export interface TasksConfigRecord {
  dailyLimit: number;
  tasks: TaskItem[];
  updatedAt: number;
}

export interface UserTaskProgressRecord {
  dateKey: string;
  completedTodayCount: number;
  completedTaskIds: string[];
  updatedAt: number;
}

export interface TasksOverviewState {
  tasks: TaskItem[];
  dailyLimit: number;
  completedTodayCount: number;
  remainingToday: number;
  limitReached: boolean;
  completedTaskIds: string[];
  dateKey: string;
  resetsAtLabel: string;
}

export const DEFAULT_TASKS_DAILY_LIMIT = 2;

export const DEFAULT_TASK_IMAGE_URL = '/src/assets/images/task_nova_crystal_1797434836023.jpg';

const DEFAULT_TASK_META_BY_ID: Record<
  string,
  { taskType: TaskTargetType; robloxTargetId: string; directUrl: string }
> = {
  'task-roblox-mv-tofiq': {
    taskType: 'user',
    robloxTargetId: '9397068844',
    directUrl: 'https://www.roblox.com/users/9397068844/profile',
  },
  'task-roblox-mv-studio': {
    taskType: 'community',
    robloxTargetId: '98248069',
    directUrl: 'https://www.roblox.com/communities/98248069/M-V-Studio',
  },
  'task-roblox-mv-ferhadd': {
    taskType: 'user',
    robloxTargetId: '10640558688',
    directUrl: 'https://www.roblox.com/users/10640558688/profile',
  },
  'task-roblox-mr-rivalspro222': {
    taskType: 'user',
    robloxTargetId: '10866531718',
    directUrl: 'https://www.roblox.com/users/10866531718/profile',
  },
  'task-roblox-qepi28': {
    taskType: 'user',
    robloxTargetId: '3719747878',
    directUrl: 'https://www.roblox.com/users/3719747878/profile',
  },
};

export function buildDefaultTasksConfig(now = 1765800000000): TasksConfigRecord {
  return {
    dailyLimit: DEFAULT_TASKS_DAILY_LIMIT,
    updatedAt: now,
    tasks: [
      {
        id: 'task-roblox-mv-tofiq',
        title: 'Roblox-da mv_tofiq istifadəçisini təqib et',
        description:
          'Roblox hesabınızla mv_tofiq istifadəçisini tapıb təqib (Follow) edin və 5 NOVA qazanın.',
        durationText: '2-3 dəqiqə',
        rewardNova: 5,
        imageUrl: '/src/assets/images/task_roblox_follow_blue_1797434835553.jpg',
        actionUrl: 'https://www.roblox.com/users/9397068844/profile',
        taskType: 'user',
        robloxTargetId: '9397068844',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'task-roblox-mv-studio',
        title: 'Roblox-da M.V. Studio community-sini təqib et',
        description:
          'Roblox-da M.V. Studio community səhifəsini açın, təqib edin / qoşulun və 10 NOVA qazanın.',
        durationText: '3-5 dəqiqə',
        rewardNova: 10,
        imageUrl: '/src/assets/images/task_mv_studio_badge_1797434835436.jpg',
        actionUrl: 'https://www.roblox.com/communities/98248069/M-V-Studio',
        taskType: 'community',
        robloxTargetId: '98248069',
        createdAt: now + 1,
        updatedAt: now + 1,
      },
      {
        id: 'task-roblox-mv-ferhadd',
        title: 'Roblox-da mv_ferhadd istifadəçisini təqib et',
        description:
          'Roblox-da mv_ferhadd istifadəçisini tapıb təqib (Follow) edin və 5 NOVA qazanın.',
        durationText: '2-3 dəqiqə',
        rewardNova: 5,
        imageUrl: '/src/assets/images/task_creator_quest_1797434836754.jpg',
        actionUrl: 'https://www.roblox.com/users/10640558688/profile',
        taskType: 'user',
        robloxTargetId: '10640558688',
        createdAt: now + 2,
        updatedAt: now + 2,
      },
      {
        id: 'task-roblox-mr-rivalspro222',
        title: 'Roblox-da MR_RivalsPro222 istifadəçisini təqib et',
        description:
          'Roblox-da MR_RivalsPro222 istifadəçisini tapıb təqib (Follow) edin və 5 NOVA qazanın.',
        durationText: '2-3 dəqiqə',
        rewardNova: 5,
        imageUrl: '/src/assets/images/task_rivals_gaming_1797434835600.jpg',
        actionUrl: 'https://www.roblox.com/users/10866531718/profile',
        taskType: 'user',
        robloxTargetId: '10866531718',
        createdAt: now + 3,
        updatedAt: now + 3,
      },
      {
        id: 'task-roblox-qepi28',
        title: 'Roblox-da Qepi28 istifadəçisini təqib et',
        description:
          'Roblox-da Qepi28 istifadəçisini tapıb təqib (Follow) edin və 5 NOVA qazanın.',
        durationText: '2-3 dəqiqə',
        rewardNova: 5,
        imageUrl: '/src/assets/images/task_community_crown_1797434835508.jpg',
        actionUrl: 'https://www.roblox.com/users/3719747878/profile',
        taskType: 'user',
        robloxTargetId: '3719747878',
        createdAt: now + 4,
        updatedAt: now + 4,
      },
    ],
  };
}

export function normalizeTasksConfig(raw: unknown): TasksConfigRecord {
  const fallback = buildDefaultTasksConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }
  const obj = raw as Partial<TasksConfigRecord>;
  const dailyLimit =
    typeof obj.dailyLimit === 'number' && Number.isFinite(obj.dailyLimit)
      ? Math.max(1, Math.min(50, Math.floor(obj.dailyLimit)))
      : DEFAULT_TASKS_DAILY_LIMIT;
  const tasks: TaskItem[] = Array.isArray(obj.tasks)
    ? obj.tasks
        .filter((t): t is TaskItem => Boolean(t && typeof t === 'object' && typeof t.id === 'string'))
        .map((t) => {
          const id = String(t.id);
          const defaultMeta = DEFAULT_TASK_META_BY_ID[id];
          const taskType: TaskTargetType =
            t.taskType === 'community' || t.taskType === 'user'
              ? t.taskType
              : defaultMeta?.taskType || 'user';
          const rawTargetId = String(t.robloxTargetId || '').replace(/\D/g, '');
          const robloxTargetId = rawTargetId || defaultMeta?.robloxTargetId || '';
          const rawActionUrl = String(t.actionUrl || '').trim();
          const actionUrl =
            defaultMeta && (!rawActionUrl || rawActionUrl.includes('/search/'))
              ? defaultMeta.directUrl
              : rawActionUrl;
          return {
            id,
            title: String(t.title || '').trim() || 'Görev',
            description: String(t.description || '').trim(),
            durationText: String(t.durationText || '3-5 dəqiqə').trim() || '3-5 dəqiqə',
            rewardNova: Math.max(1, Math.floor(Number(t.rewardNova || 1))),
            imageUrl: String(t.imageUrl || DEFAULT_TASK_IMAGE_URL).trim() || DEFAULT_TASK_IMAGE_URL,
            actionUrl,
            taskType,
            robloxTargetId,
            createdAt: Number(t.createdAt || Date.now()),
            updatedAt: Number(t.updatedAt || Date.now()),
          };
        })
    : fallback.tasks;
  return {
    dailyLimit,
    tasks,
    updatedAt: Number(obj.updatedAt || Date.now()),
  };
}

export function buildTasksOverviewState(
  config: TasksConfigRecord,
  progress: UserTaskProgressRecord | undefined,
  now = Date.now(),
): TasksOverviewState {
  const dateKey = getBakuDateKey(now);
  const completedTodayCount =
    progress && progress.dateKey === dateKey
      ? Math.max(0, Math.floor(Number(progress.completedTodayCount || 0)))
      : 0;
  const completedTaskIds = Array.isArray(progress?.completedTaskIds)
    ? progress.completedTaskIds.filter((x): x is string => typeof x === 'string')
    : [];
  const remainingToday = Math.max(0, config.dailyLimit - completedTodayCount);
  return {
    tasks: config.tasks,
    dailyLimit: config.dailyLimit,
    completedTodayCount,
    remainingToday,
    limitReached: completedTodayCount >= config.dailyLimit,
    completedTaskIds,
    dateKey,
    resetsAtLabel: '00:00',
  };
}



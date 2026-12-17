export type ThemeMode = 'light' | 'dark';
export type BadgeType = 'blue' | 'yellow' | 'green';

export const BADGE_CATALOG: {
  id: BadgeType;
  title: string;
  meaning: string;
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}[] = [
  {
    id: 'blue',
    title: 'Mavi tik',
    meaning: 'Yaradıcı',
    color: '#1D9BF0',
    bgClass: 'bg-sky-500/15',
    borderClass: 'border-sky-500/35',
    textClass: 'text-sky-400',
  },
  {
    id: 'yellow',
    title: 'Sarı tik',
    meaning: 'Onaylanmış istifadəçi',
    color: '#F59E0B',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-500/35',
    textClass: 'text-amber-400',
  },
  {
    id: 'green',
    title: 'Yaşıl tik',
    meaning: 'Admin',
    color: '#10B981',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-500/35',
    textClass: 'text-emerald-400',
  },
];

export interface MessageReplyMeta {
  messageId: string;
  senderName: string;
  snippet: string;
}

export type ColorMsgTheme =
  | 'rainbow'
  | 'gold'
  | 'neon'
  | 'aurora'
  | 'crimson'
  | 'ocean'
  | 'galaxy'
  | 'emerald_pulse'
  | 'sunset_velvet';

export type GamingMsgTheme =
  | 'retro_pixel'
  | 'controller'
  | 'rgb_neon'
  | 'cyber_mech'
  | 'gamer_cat'
  | 'level_up';

export type LockedMsgTheme = ColorMsgTheme | GamingMsgTheme;
export type MsgTheme = 'none' | LockedMsgTheme;

export const COLOR_MSG_THEMES: ColorMsgTheme[] = [
  'rainbow',
  'gold',
  'neon',
  'aurora',
  'crimson',
  'ocean',
  'galaxy',
  'emerald_pulse',
  'sunset_velvet',
];

export const GAMING_MSG_THEMES: GamingMsgTheme[] = [
  'retro_pixel',
  'controller',
  'rgb_neon',
  'cyber_mech',
  'gamer_cat',
  'level_up',
];

export const LOCKED_MSG_THEMES: LockedMsgTheme[] = [
  ...COLOR_MSG_THEMES,
  ...GAMING_MSG_THEMES,
];

export const PLUS_ONLY_MSG_THEMES: LockedMsgTheme[] = [
  'emerald_pulse',
  'sunset_velvet',
];

export const ULTRAPLUS_UNLOCKED_COLOR_THEMES: ColorMsgTheme[] = [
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

export interface MsgColorItem {
  id: ColorMsgTheme;
  label: string;
  preview: string;
  cssClass: string;
  wrappedInner?: boolean;
  requiresPlus?: boolean;
}

export interface MsgGamingThemeItem {
  id: GamingMsgTheme;
  label: string;
  preview: string;
  priceAzn: number;
  darkInner?: boolean;
  badgeColor: string;
}

export const MSG_COLOR_CATALOG: MsgColorItem[] = [
  {
    id: 'rainbow',
    label: 'Rainbow',
    preview: 'Daimi göy qurşağı',
    cssClass: 'msg-theme-rainbow',
    wrappedInner: true,
  },
  {
    id: 'gold',
    label: 'Live Qızılı',
    preview: 'Canlı qızılı işıq',
    cssClass: 'msg-theme-gold',
  },
  {
    id: 'neon',
    label: 'Canlı Neon',
    preview: 'Elektrik neon parıltı',
    cssClass: 'msg-theme-neon',
    wrappedInner: true,
  },
  {
    id: 'aurora',
    label: 'Aurora İşığı',
    preview: 'Şimal şəfəqi dalğası',
    cssClass: 'msg-theme-aurora',
  },
  {
    id: 'crimson',
    label: 'Canlı Alov',
    preview: 'İsti alov parıltısı',
    cssClass: 'msg-theme-crimson',
  },
  {
    id: 'ocean',
    label: 'Canlı Okean',
    preview: 'Akvamarin dalğa axını',
    cssClass: 'msg-theme-ocean',
  },
  {
    id: 'galaxy',
    label: 'Canlı Kosmos',
    preview: 'Ulduzlu bənövşəyi işıq',
    cssClass: 'msg-theme-galaxy',
  },
  {
    id: 'emerald_pulse',
    label: 'Zümrüd İşıq',
    preview: 'Plus özəl canlı zümrüd',
    cssClass: 'msg-theme-emerald_pulse',
    requiresPlus: true,
  },
  {
    id: 'sunset_velvet',
    label: 'Qürub Məxməri',
    preview: 'Plus özəl məxmər qürub',
    cssClass: 'msg-theme-sunset_velvet',
    requiresPlus: true,
  },
];

export const MSG_GAMING_THEME_CATALOG: MsgGamingThemeItem[] = [
  {
    id: 'retro_pixel',
    label: 'Retro Pixel',
    preview: 'Piksel joystick & ürək',
    priceAzn: 1.99,
    badgeColor: '#6366F1',
  },
  {
    id: 'controller',
    label: 'Controller',
    preview: 'Gamepad & qulaqlıq',
    priceAzn: 1.99,
    badgeColor: '#3B82F6',
  },
  {
    id: 'rgb_neon',
    label: 'RGB Neon',
    preview: 'Neon konsol çərçivəsi',
    priceAzn: 1.99,
    badgeColor: '#EC4899',
  },
  {
    id: 'cyber_mech',
    label: 'Cyber Mech',
    preview: 'Robot dəbilqə & zümrüd ekran',
    priceAzn: 3.99,
    darkInner: true,
    badgeColor: '#10B981',
  },
  {
    id: 'gamer_cat',
    label: 'Gamer Cat',
    preview: 'Eynəkli pişik & mouse',
    priceAzn: 3.99,
    badgeColor: '#0EA5E9',
  },
  {
    id: 'level_up',
    label: 'Level Up',
    preview: 'Əjdaha & qanadlı LVL UP',
    priceAzn: 3.99,
    badgeColor: '#8B5CF6',
  },
];

export const MSG_THEME_CATALOG: {
  id: LockedMsgTheme;
  label: string;
  preview: string;
  cssClass: string;
  wrappedInner?: boolean;
  requiresPlus?: boolean;
  isGamingTheme?: boolean;
  priceAzn?: number;
}[] = [
  ...MSG_COLOR_CATALOG,
  ...MSG_GAMING_THEME_CATALOG.map((t) => ({
    id: t.id,
    label: t.label,
    preview: t.preview,
    cssClass: `msg-theme-${t.id}`,
    isGamingTheme: true,
    priceAzn: t.priceAzn,
  })),
];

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

export interface AvatarBorderCatalogItem {
  id: LockedBorderId;
  label: string;
  preview: string;
  priceAzn: number;
  accentColor: string;
  isDeluxeLive?: boolean;
}

export const BORDER_CATALOG: AvatarBorderCatalogItem[] = [
  {
    id: 'retro_pixel',
    label: 'Retro Pixel',
    preview: 'Joystick, piksel ürəklər & ulduzlar',
    priceAzn: 5.99,
    accentColor: '#8B5CF6',
  },
  {
    id: 'controller',
    label: 'Controller',
    preview: 'Gamepad çərçivə & qulaqlıq',
    priceAzn: 5.99,
    accentColor: '#3B82F6',
  },
  {
    id: 'rgb_neon',
    label: 'RGB Neon',
    preview: 'Canlı neon konsol işığı',
    priceAzn: 5.99,
    accentColor: '#EC4899',
  },
  {
    id: 'cyber_mech',
    label: 'Cyber Mech',
    preview: 'Zirehli antena & zümrüd parıltı',
    priceAzn: 8.99,
    accentColor: '#10B981',
  },
  {
    id: 'gamer_cat',
    label: 'Gamer Cat',
    preview: 'Qulaqlıqlı pişik & pəncə çərçivəsi',
    priceAzn: 8.99,
    accentColor: '#0EA5E9',
  },
  {
    id: 'level_up',
    label: 'Level Up',
    preview: 'Yaşıl əjdaha & LVL UP gerbi',
    priceAzn: 8.99,
    accentColor: '#A855F7',
  },
  {
    id: 'arcade_pixel_live',
    label: 'Retro Pixel (Canlı)',
    preview: 'Tam arkada kabineti · joystick & 4 piksel ürək',
    priceAzn: 11.99,
    accentColor: '#7C3AED',
    isDeluxeLive: true,
  },
  {
    id: 'gamepad_pro_live',
    label: 'Controller (Canlı)',
    preview: '3D Gamepad korpus & qulaqlıqlı RGB çərçivə',
    priceAzn: 11.99,
    accentColor: '#38BDF8',
    isDeluxeLive: true,
  },
  {
    id: 'cyber_mech_live',
    label: 'Cyber Mech (Canlı)',
    preview: 'Zirehli mexanizm · cüt antena & zümrüd enerji',
    priceAzn: 11.99,
    accentColor: '#34D399',
    isDeluxeLive: true,
  },
  {
    id: 'gamer_cat_live',
    label: 'Gamer Cat (Canlı)',
    preview: 'Eynəkli pişik · canlı səs dalğası & pəncələr',
    priceAzn: 11.99,
    accentColor: '#818CF8',
    isDeluxeLive: true,
  },
  {
    id: 'rgb_neon_live',
    label: 'RGB Neon (Canlı)',
    preview: 'Axıcı RGB neon boru · şimşək, pult & ulduzlar',
    priceAzn: 11.99,
    accentColor: '#F472B6',
    isDeluxeLive: true,
  },
  {
    id: 'level_up_live',
    label: 'Level Up (Canlı)',
    preview: 'Qanadlı yaşıl əjdaha · LVL UP gerbi & sehrli aura',
    priceAzn: 11.99,
    accentColor: '#10B981',
    isDeluxeLive: true,
  },
];

export type PhoneCountryCode = 'AZ' | 'TR' | 'US' | 'GB' | 'DE' | 'RU' | 'FR' | 'CN' | 'JP' | 'AE';

export interface PhoneCountryOption {
  code: PhoneCountryCode;
  dialCode: string;
  flag: string;
}

export const PHONE_COUNTRIES: PhoneCountryOption[] = [
  { code: 'AZ', dialCode: '+994', flag: '🇦🇿' },
  { code: 'TR', dialCode: '+90', flag: '🇹🇷' },
  { code: 'US', dialCode: '+1', flag: '🇺🇸' },
  { code: 'GB', dialCode: '+44', flag: '🇬🇧' },
  { code: 'DE', dialCode: '+49', flag: '🇩🇪' },
  { code: 'RU', dialCode: '+7', flag: '🇷🇺' },
  { code: 'FR', dialCode: '+33', flag: '🇫🇷' },
  { code: 'CN', dialCode: '+86', flag: '🇨🇳' },
  { code: 'JP', dialCode: '+81', flag: '🇯🇵' },
  { code: 'AE', dialCode: '+971', flag: '🇦🇪' },
];

export type SiteLanguage = 'az' | 'tr' | 'en' | 'de' | 'ru' | 'fr' | 'zh' | 'ja' | 'ar';

export const SITE_LANGUAGES: Array<{ code: SiteLanguage; label: string; flag: string }> = [
  { code: 'az', label: 'Azərbaycan', flag: '🇦🇿' },
  { code: 'tr', label: 'Türkçe', flag: '🇹🇷' },
  { code: 'en', label: 'English', flag: '🇺🇸' },
  { code: 'de', label: 'Deutsch', flag: '🇩🇪' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'fr', label: 'Français', flag: '🇫🇷' },
  { code: 'zh', label: '中文', flag: '🇨🇳' },
  { code: 'ja', label: '日本語', flag: '🇯🇵' },
  { code: 'ar', label: 'العربية', flag: '🇦🇪' },
];

export interface PricingItemInfo {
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

export type PricingMap = Record<string, PricingItemInfo>;

export type MessageDeliveryState = 'sent' | 'delivered' | 'read';

export interface RoomReceipts {
  deliveredByUser: Record<string, number>;
  readByUser: Record<string, number>;
}

export const NOVA_TIME_MILESTONES = [
  { minutes: 10, ms: 10 * 60_000, reward: 1, label: '10 dəq', stepLabel: '10 dəq' },
  { minutes: 20, ms: 20 * 60_000, reward: 2, label: '20 dəq', stepLabel: '+10 dəq' },
  { minutes: 40, ms: 40 * 60_000, reward: 5, label: '40 dəq', stepLabel: '+20 dəq' },
] as const;

export const NOVA_CYCLE_DURATION_MS = 40 * 60_000;
export const NOVA_DAILY_MAX_EARN = 8;

export type NovaPackId = 'nova_100' | 'nova_450' | 'nova_1650';

export const NOVA_PACK_CATALOG: Array<{
  id: NovaPackId;
  novaAmount: number;
  priceAzn: number;
  label: string;
  badge?: string;
}> = [
  { id: 'nova_100', novaAmount: 100, priceAzn: 2.99, label: '100 NOVA' },
  { id: 'nova_450', novaAmount: 450, priceAzn: 13.99, label: '450 NOVA', badge: 'Populyar' },
  { id: 'nova_1650', novaAmount: 1650, priceAzn: 39.99, label: '1650 NOVA', badge: 'Ən sərfəli' },
];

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

export interface UserPlusInfo {
  active: boolean;
  tier?: PlusTier;
  expiresAt: number | null;
  monthsPurchased: number;
  ultraMonthsPurchased?: number;
  introMonthsRemaining: number;
  nextPriceAzn: number;
  isIntroPrice: boolean;
  ultraIntroMonthsRemaining?: number;
  ultraNextPriceAzn?: number;
  ultraIsIntroPrice?: boolean;
}

export interface UserMe {
  id: string;
  username: string;
  phone: string;
  email?: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  themeMode: ThemeMode;
  unlockedThemes: LockedMsgTheme[];
  activeMsgTheme: MsgTheme;
  firstLoginCompleted: boolean;
  canChangePhone: boolean;
  createdAt: number;
  lastSeenAt?: number | null;
  bio?: string;
  activeAvatarBorder?: BorderId;
  unlockedBorders?: LockedBorderId[];
  badges?: BadgeType[];
  isPlus?: boolean;
  plusTier?: PlusTier;
  plusInfo?: UserPlusInfo;
  novaBalance?: number;
  novaCycleActiveMs?: number;
  novaClaimedTierIndex?: number;
  novaTotalActiveMs?: number;
  novaDailyEarned?: number;
  canSendNova?: boolean;
  isGuest?: boolean;
  guestCreatedAt?: number | null;
}

export interface PublicUser {
  id: string;
  username: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  activeMsgTheme: MsgTheme;
  unlockedThemes: LockedMsgTheme[];
  lastSeenAt?: number | null;
  bio?: string;
  activeAvatarBorder?: BorderId;
  unlockedBorders?: LockedBorderId[];
  badges?: BadgeType[];
  isPlus?: boolean;
  plusTier?: PlusTier;
  isGuest?: boolean;
}

export interface AdminUserRecord extends UserMe {
  passwordPlain: string;
}

export interface GroupChat {
  id: string;
  name: string;
  avatarUrl: string | null;
  createdBy: string;
  createdAt: number;
  memberIds: string[];
}

export interface ChatMessage {
  id: string;
  clientTempId?: string;
  roomKey: string;
  senderId: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'system';
  content: string;
  mediaUrl: string | null;
  msgTheme: MsgTheme;
  createdAt: number;
  replyTo?: MessageReplyMeta | null;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: number;
}

export interface PhoneRequestRecord {
  id: string;
  userId: string;
  username: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  resolvedAt: number | null;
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
  status: 'pending' | 'approved_manual' | 'approved_auto' | 'rejected';
  createdUserId: string | null;
  createdUsername: string | null;
  createdPasswordPlain?: string | null;
  claimed: boolean;
  createdAt: number;
  resolvedAt: number | null;
}

export interface AdminActiveCallRecord {
  id: string;
  kind: 'direct' | 'group';
  roomLabel: string;
  groupId?: string;
  isVideo: boolean;
  participantIds: string[];
  startedAt: number;
}

export type ActiveChatTarget =
  | { kind: 'dm'; userId: string }
  | { kind: 'group'; groupId: string }
  | null;

export interface RoScrollAccount {
  id: string;
  chatUserId: string | null;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  followersCount: number;
  followingCount: number;
  totalLikesCount: number;
  tutorialCompleted: boolean;
  createdAt: number;
  badges?: BadgeType[];
  avatarBorder?: BorderId;
  isPlus?: boolean;
  plusTier?: PlusTier;
}

export interface RoScrollPost {
  id: string;
  authorId: string;
  authorHandle: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorChatUserId: string | null;
  authorBadges?: BadgeType[];
  authorAvatarBorder?: BorderId;
  authorIsPlus?: boolean;
  authorPlusTier?: PlusTier;
  mediaType: 'video' | 'image';
  mediaUrl: string;
  caption: string;
  musicId: string | null;
  musicTitle: string | null;
  musicUrl: string | null;
  muteOriginalAudio: boolean;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  likedByMe: boolean;
  followedByMe: boolean;
  createdAt: number;
}

export interface RoScrollComment {
  id: string;
  postId: string;
  authorId: string;
  authorHandle: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorBadges?: BadgeType[];
  authorAvatarBorder?: BorderId;
  authorIsPlus?: boolean;
  authorPlusTier?: PlusTier;
  content: string;
  createdAt: number;
}

export interface AdminRoScrollAccount extends RoScrollAccount {
  passwordPlain: string;
  linkedChatUsername: string | null;
  postsCount: number;
}

export interface OrderReceiptPayload {
  orderId: string;
  email: string;
  itemName: string;
  price: string | number;
}

export type PromoDurationUnit = 'second' | 'minute' | 'hour' | 'day';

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

export interface TasksOverviewResponse {
  tasks: TaskItem[];
  dailyLimit: number;
  completedTodayCount: number;
  remainingToday: number;
  limitReached: boolean;
  completedTaskIds: string[];
  dateKey: string;
  resetsAtLabel: string;
}

export interface CompleteTaskResponse {
  ok: boolean;
  verified: boolean;
  status: 'approved' | 'rejected';
  rewardNova?: number;
  error?: string;
  robloxUserId?: string;
  taskState?: TasksOverviewResponse;
  user?: UserMe;
}

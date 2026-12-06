export type ThemeMode = 'light' | 'dark';
export type LockedMsgTheme =
  | 'rainbow'
  | 'gold'
  | 'neon'
  | 'aurora'
  | 'crimson'
  | 'ocean'
  | 'galaxy';
export type MsgTheme = 'none' | LockedMsgTheme;

export const LOCKED_MSG_THEMES: LockedMsgTheme[] = [
  'rainbow',
  'gold',
  'neon',
  'aurora',
  'crimson',
  'ocean',
  'galaxy',
];

export const MSG_THEME_CATALOG: {
  id: LockedMsgTheme;
  label: string;
  preview: string;
  cssClass: string;
  wrappedInner?: boolean;
}[] = [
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
];

export interface UserMe {
  id: string;
  username: string;
  phone: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  themeMode: ThemeMode;
  unlockedThemes: LockedMsgTheme[];
  activeMsgTheme: MsgTheme;
  firstLoginCompleted: boolean;
  canChangePhone: boolean;
  createdAt: number;
}

export interface PublicUser {
  id: string;
  username: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  activeMsgTheme: MsgTheme;
  unlockedThemes: LockedMsgTheme[];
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
  roomKey: string;
  senderId: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'system';
  content: string;
  mediaUrl: string | null;
  msgTheme: MsgTheme;
  createdAt: number;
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
}

export interface RoScrollPost {
  id: string;
  authorId: string;
  authorHandle: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorChatUserId: string | null;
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
  content: string;
  createdAt: number;
}

export interface AdminRoScrollAccount extends RoScrollAccount {
  passwordPlain: string;
  linkedChatUsername: string | null;
  postsCount: number;
}


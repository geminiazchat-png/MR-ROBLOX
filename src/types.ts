export type ThemeMode = 'light' | 'dark';
export type MsgTheme = 'none' | 'rainbow' | 'gold';

export interface UserMe {
  id: string;
  username: string;
  phone: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  themeMode: ThemeMode;
  unlockedThemes: ('rainbow' | 'gold')[];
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
  unlockedThemes: ('rainbow' | 'gold')[];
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

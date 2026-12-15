import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bell,
  BellRing,
  Camera,
  Check,
  Clapperboard,
  Download,
  Edit3,
  Image as ImageIcon,
  Info,
  LogOut,
  Maximize2,
  Megaphone,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Phone,
  PhoneOff,
  Plus,
  PlusSquare,
  Search,
  Send,
  Settings,
  Share,
  Shield,
  Smile,
  Square,
  Sun,
  Trash2,
  User,
  UserMinus,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  ASSETS,
  apiFetch,
  fetchRuntimeConfig,
  formatDuration,
  formatLastSeen,
  formatTime,
  getBrowserSupabaseClient,
  uploadMediaFile,
} from '../api';
import {
  attachRemoteAudioFailover,
  detachRemoteAudioFailover,
  ensureVoipAudioSession,
  getCallDeviceProfile,
  primeCallKeepAlive,
  requestCallWakeLock,
  resumeKeepAliveAudio,
  startCallKeepAlive,
  stopCallKeepAlive,
} from '../callKeepAlive';
import {
  clearRoomNotifications,
  getPushCapabilityStatus,
  PendingPushNavigation,
  PushCapabilityStatus,
  readAndClearPendingPushNav,
  requestAndEnablePush,
  syncPushSubscription,
  unsubscribeCurrentDevicePush,
  usePWAInstall,
} from '../pushNotifications';
import { requestMediaStream, startUniversalVoiceRecorder, VoiceRecorderController } from '../media';
import {
  ActiveChatTarget,
  AdminActiveCallRecord,
  AppNotification,
  ChatMessage,
  GroupChat,
  MessageDeliveryState,
  MessageReplyMeta,
  MSG_THEME_CATALOG,
  OrderReceiptPayload,
  PricingMap,
  PublicUser,
  RoomReceipts,
  UserMe,
} from '../types';
import { sendOrderReceiptEmail } from '../emailOtp';
import { peekGoogleRedirectContext, signOutGoogle } from '../firebaseClient';
import {
  LanguageSwitcher,
  localizeServerMessage,
  translateText,
  useLanguage,
  useT,
  useTr,
} from '../i18n';
import { AdminModal } from './AdminModal';
import { Avatar } from './Avatar';
import { ActiveCallSession, CallOverlay } from './CallOverlay';
import { CameraModal } from './CameraModal';
import { ChatMessageBubble } from './ChatMessageBubble';
import { TEMP_PASSWORD_STORAGE_KEY } from './LoginScreen';
import { ProfileModal } from './ProfileModal';
import { RoScrollView } from './RoScrollView';
import { SpotlightTour } from './SpotlightTour';
import { NovaIcon, VerifiedBadges } from './VerifiedBadge';

interface ChatWorkspaceProps {
  initialMe: UserMe;
  pauseTour?: boolean;
  openGmailOnboardingTrigger?: number;
  onMeChange: (user: UserMe) => void;
  onLoggedOut: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ],
  iceCandidatePoolSize: 6,
};

function makeDmRoomKey(a: string, b: string) {
  return a < b ? `dm:${a}:${b}` : `dm:${b}:${a}`;
}

const EMOJI_CATEGORIES: { id: string; icon: string; label: string; emojis: string[] }[] = [
  {
    id: 'faces',
    icon: '😀',
    label: 'Üzlər',
    emojis: [
      '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎',
      '🥳', '🤩', '😜', '🤪', '😇', '🤗', '🤔', '😏',
      '😭', '😢', '😡', '🤬', '😱', '🤯', '😴', '🥱',
      '🥺', '🥹', '😅', '😬', '🤫', '🫡', '🫠', '🤡',
    ],
  },
  {
    id: 'hearts',
    icon: '❤️',
    label: 'Sevgi & Jest',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
      '💔', '❤️‍🔥', '💖', '💕', '👍', '👎', '👏', '🙌',
      '🤝', '🙏', '💪', '✌️', '🤞', '👌', '👋', '🫶',
      '🔥', '💯', '💥', '✨', '🎉', '🎊', '👑', '🏆',
    ],
  },
  {
    id: 'gaming',
    icon: '🎮',
    label: 'Oyun',
    emojis: [
      '🎮', '🕹️', '👾', '🤖', '🐉', '🐱', '🦊', '🐺',
      '⚔️', '🛡️', '🏹', '💎', '🪙', '🚀', '⚡', '🌟',
      '🎧', '🎤', '🎬', '🎵', '🎶', '🎲', '🎯', '🥇',
      '🏅', '💀', '👻', '🛸', '🥷', '🧙', '🧬', '🔮',
    ],
  },
  {
    id: 'symbols',
    icon: '⚡',
    label: 'Simvol',
    emojis: [
      '✅', '❌', '⚠️', '📢', '🔔', '💬', '📸', '🎥',
      '☀️', '🌙', '🌈', '❄️', '🍀', '🌹', '🍕', '🍔',
      '🍟', '☕', '🥤', '🎂', '🎁', '🎈', '🚗', '✈️',
      '🏠', '📱', '💻', '⌚', '🔒', '🔓', '💰', '💎',
    ],
  },
];

function isDismissedAnnouncement(id: string): boolean {
  try {
    const raw = localStorage.getItem('hc_dismissed_ann_ids');
    if (!raw) return false;
    const arr = JSON.parse(raw);
    return Array.isArray(arr) && arr.includes(id);
  } catch {
    return false;
  }
}

function markDismissedAnnouncement(id: string) {
  try {
    const raw = localStorage.getItem('hc_dismissed_ann_ids');
    const arr: string[] = raw ? JSON.parse(raw) : [];
    const next = Array.from(new Set([...(Array.isArray(arr) ? arr : []), id])).slice(-30);
    localStorage.setItem('hc_dismissed_ann_ids', JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function ChatWorkspace({
  initialMe,
  pauseTour = false,
  openGmailOnboardingTrigger = 0,
  onMeChange,
  onLoggedOut,
}: ChatWorkspaceProps) {
  const [me, setMe] = useState<UserMe>(initialMe);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const onlineIdsRef = useRef<string[]>(onlineIds);
  onlineIdsRef.current = onlineIds;
  const [lastSeenByUser, setLastSeenByUser] = useState<Record<string, number>>({});
  const [lastMessages, setLastMessages] = useState<Record<string, ChatMessage>>({});
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [receiptsByRoom, setReceiptsByRoom] = useState<Record<string, RoomReceipts>>({});
  const [pricing, setPricing] = useState<PricingMap>({});
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingPhoneRequest, setPendingPhoneRequest] = useState(false);
  const [adminPendingCount, setAdminPendingCount] = useState(0);

  const [activeTarget, setActiveTarget] = useState<ActiveChatTarget>(null);
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>({});
  const [typingByRoom, setTypingByRoom] = useState<Record<string, string>>({});

  const [workspaceMode, setWorkspaceMode] = useState<'chat' | 'roscroll'>('chat');
  const workspaceModeRef = useRef(workspaceMode);
  workspaceModeRef.current = workspaceMode;
  const activeRoomKeyRef = useRef<string | null>(null);
  const seenRealtimeMsgIdsRef = useRef<Set<string>>(new Set());
  const [roscrollRefreshTrigger, setRoscrollRefreshTrigger] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Sidebar + menu, Group Create/Edit, Add Friend, Group Info & User Inspect modals
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showAddFriendModal, setShowAddFriendModal] = useState(false);
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [friendSearchResults, setFriendSearchResults] = useState<
    Array<PublicUser & { isFriend: boolean }>
  >([]);
  const [friendSearchLoading, setFriendSearchLoading] = useState(false);
  const [groupEditorModal, setGroupEditorModal] = useState<{
    mode: 'create' | 'edit';
    groupId?: string;
  } | null>(null);
  const [groupEditorName, setGroupEditorName] = useState('');
  const [groupEditorAvatar, setGroupEditorAvatar] = useState<string>(ASSETS.defaultGroup);
  const [groupEditorMembers, setGroupEditorMembers] = useState<string[]>([]);
  const [groupEditorMemberSearch, setGroupEditorMemberSearch] = useState('');
  const [groupEditorSaving, setGroupEditorSaving] = useState(false);
  const [groupEditorAvatarUploading, setGroupEditorAvatarUploading] = useState(false);
  const [groupEditorError, setGroupEditorError] = useState('');
  const [activeAnnouncement, setActiveAnnouncement] = useState<{
    id: string;
    title: string;
    body: string;
    senderUsername?: string;
    senderAvatarUrl?: string | null;
    createdAt: number;
  } | null>(null);
  const [showGroupMembersModal, setShowGroupMembersModal] = useState(false);
  const [inspectedUser, setInspectedUser] = useState<PublicUser | null>(null);
  const [friendBusyId, setFriendBusyId] = useState<string | null>(null);

  // Modals & Popovers & First-login Spotlight Tour
  const [showProfile, setShowProfile] = useState(
    () => peekGoogleRedirectContext() === 'profile',
  );
  const [profileInitialSection, setProfileInitialSection] = useState<'nova' | 'gmail' | undefined>(
    undefined,
  );
  const [gmailTourActive, setGmailTourActive] = useState(false);
  const [tourFieldsReady, setTourFieldsReady] = useState(false);
  const [tourReadyToSave, setTourReadyToSave] = useState(false);
  const activeTourMode: 'onboarding' | 'gmail' | null = me.isGuest
    ? null
    : !me.firstLoginCompleted
      ? 'onboarding'
      : !me.email && gmailTourActive
        ? 'gmail'
        : null;

  useEffect(() => {
    if (openGmailOnboardingTrigger > 0 && !meRef.current.isGuest) {
      setProfileInitialSection('gmail');
      setShowProfile(true);
      setGmailTourActive(true);
      setTourReadyToSave(false);
      setTourFieldsReady(false);
    }
  }, [openGmailOnboardingTrigger]);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [cameraModal, setCameraModal] = useState<
    | { mode: 'chat' }
    | { mode: 'avatar'; onCaptured: (url: string) => void }
    | null
  >(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);

  // Phone Push Notifications & PWA Install state
  const [lang] = useLanguage();
  const langRef = useRef(lang);
  langRef.current = lang;
  const t = useT();
  const tr = useTr();
  const [pushStatus, setPushStatus] = useState<PushCapabilityStatus>(() =>
    getPushCapabilityStatus(),
  );
  const [enablingPush, setEnablingPush] = useState(false);
  const [showIosGuideModal, setShowIosGuideModal] = useState(false);
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  // Composer state
  const [textInput, setTextInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<MessageReplyMeta | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiCategoryIdx, setEmojiCategoryIdx] = useState(0);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const emojiPopoverRef = useRef<HTMLDivElement>(null);
  const voiceControllerRef = useRef<VoiceRecorderController | null>(null);
  const audioTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // Realtime (WebSocket or Supabase Realtime) & Direct WebRTC Voice/Video Call refs
  const wsRef = useRef<WebSocket | null>(null);
  const realtimeModeRef = useRef<'ws' | 'supabase'>('ws');
  const supaChannelRef = useRef<RealtimeChannel | null>(null);
  const supaConnectedRef = useRef(false);
  const meRef = useRef<UserMe>(me);
  meRef.current = me;
  const usersRef = useRef<PublicUser[]>(users);
  usersRef.current = users;
  const groupsRef = useRef<GroupChat[]>(groups);
  groupsRef.current = groups;
  const [supaActiveCalls, setSupaActiveCalls] = useState<AdminActiveCallRecord[]>([]);

  const [callState, setCallState] = useState<ActiveCallSession | null>(null);
  const callStateRef = useRef<ActiveCallSession | null>(null);
  callStateRef.current = callState;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [remoteCallStream, setRemoteCallStream] = useState<MediaStream | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const iceRestartTimerRef = useRef<number | null>(null);
  const hasRestartedIceRef = useRef(false);
  const pendingOfferRef = useRef<{
    fromUserId: string;
    offer: RTCSessionDescriptionInit;
    isVideo: boolean;
  } | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const localCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const acceptIncomingCallRef = useRef<() => Promise<void>>(async () => {});

  // Stable refs for parent callbacks and realtime handlers so the WS/Supabase
  // effect never tears down or runs cleanupDirectCall() on re-renders.
  const onMeChangeRef = useRef(onMeChange);
  onMeChangeRef.current = onMeChange;
  const onLoggedOutRef = useRef(onLoggedOut);
  onLoggedOutRef.current = onLoggedOut;

  // Group Voice/Video Room state (mesh audio/video)
  const [groupVoiceRooms, setGroupVoiceRooms] = useState<Record<string, string[]>>({});
  const groupVoiceRoomsRef = useRef<Record<string, string[]>>(groupVoiceRooms);
  groupVoiceRoomsRef.current = groupVoiceRooms;
  const [groupVideoUsers, setGroupVideoUsers] = useState<Record<string, string[]>>({});
  const [joinedVoiceGroupId, setJoinedVoiceGroupId] = useState<string | null>(null);
  const [joinedGroupWithVideo, setJoinedGroupWithVideo] = useState(false);
  const [groupMuted, setGroupMuted] = useState(false);
  const [groupVideoOff, setGroupVideoOff] = useState(false);
  const [groupCallFullscreen, setGroupCallFullscreen] = useState(false);
  const joinedGroupWithVideoRef = useRef(joinedGroupWithVideo);
  joinedGroupWithVideoRef.current = joinedGroupWithVideo;
  const groupMutedRef = useRef(groupMuted);
  groupMutedRef.current = groupMuted;
  const groupVideoOffRef = useRef(groupVideoOff);
  groupVideoOffRef.current = groupVideoOff;
  const voiceJoinedAtRef = useRef<number | null>(null);
  const [groupLocalStream, setGroupLocalStream] = useState<MediaStream | null>(null);
  const [groupRemoteStreams, setGroupRemoteStreams] = useState<Record<string, MediaStream>>({});
  const joinedVoiceGroupRef = useRef<string | null>(null);
  joinedVoiceGroupRef.current = joinedVoiceGroupId;
  const groupStreamRef = useRef<MediaStream | null>(null);
  const groupPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const groupRemoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const groupPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const groupAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const isRealtimeConnected = useCallback(() => {
    if (realtimeModeRef.current === 'supabase') {
      return Boolean(supaChannelRef.current && supaConnectedRef.current);
    }
    return wsRef.current?.readyState === WebSocket.OPEN;
  }, []);

  const sendRealtimeSignal = useCallback((payload: Record<string, unknown>) => {
    if (realtimeModeRef.current === 'supabase') {
      if (!supaChannelRef.current || !supaConnectedRef.current) return false;
      const curMe = meRef.current;
      const fromUser: PublicUser = {
        id: curMe.id,
        username: curMe.username,
        role: curMe.role,
        avatarUrl: curMe.avatarUrl,
        unlockedThemes: curMe.unlockedThemes,
        activeMsgTheme: curMe.activeMsgTheme,
        badges: curMe.badges || [],
        isPlus: Boolean(curMe.isPlus),
        plusTier: curMe.plusTier ?? (curMe.isPlus ? 'plus' : 'none'),
      };
      supaChannelRef.current
        .send({
          type: 'broadcast',
          event: 'rc_signal',
          payload: { ...payload, fromUserId: curMe.id, fromUser },
        })
        .catch(() => {});
      return true;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const trackSupabasePresence = useCallback(() => {
    if (
      realtimeModeRef.current !== 'supabase' ||
      !supaChannelRef.current ||
      !supaConnectedRef.current
    ) {
      return;
    }
    const curCall = callStateRef.current;
    supaChannelRef.current
      .track({
        userId: meRef.current.id,
        voiceGroupId: joinedVoiceGroupRef.current,
        voiceVideo: joinedGroupWithVideoRef.current,
        voiceJoinedAt: voiceJoinedAtRef.current,
        directCallPeerId: curCall?.peer.id || null,
        directCallIsVideo: Boolean(curCall?.isVideo),
        directCallStartedAt: curCall?.connectedAt || (curCall ? Date.now() : null),
      })
      .catch(() => {});
  }, []);

  const usersMap = useMemo(() => {
    const map = new Map<string, PublicUser>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const activeRoomKey = useMemo(() => {
    if (activeTarget?.kind === 'dm') return makeDmRoomKey(me.id, activeTarget.userId);
    if (activeTarget?.kind === 'group') return `group:${activeTarget.groupId}`;
    return null;
  }, [activeTarget, me.id]);
  activeRoomKeyRef.current = activeRoomKey;

  const markRoomAsRead = useCallback((roomKey: string) => {
    if (!roomKey) return;
    setUnreadByRoom((prev) => {
      if (!prev[roomKey]) return prev;
      const next = { ...prev };
      delete next[roomKey];
      return next;
    });
    apiFetch<{
      ok: boolean;
      deliveredByUser?: Record<string, number>;
      readByUser?: Record<string, number>;
    }>('/api/chat/read', {
      method: 'POST',
      body: JSON.stringify({ roomKey, readAt: Date.now() }),
    })
      .then((res) => {
        if (res.deliveredByUser && res.readByUser) {
          setReceiptsByRoom((prev) => ({
            ...prev,
            [roomKey]: {
              deliveredByUser: res.deliveredByUser!,
              readByUser: res.readByUser!,
            },
          }));
        }
      })
      .catch(() => {});
  }, []);

  const showToast = useCallback((title: string, body: string) => {
    setToast({ title, body });
    window.setTimeout(() => {
      setToast((prev) => (prev?.title === title && prev?.body === body ? null : prev));
    }, 5000);
  }, []);

  const applyRoomKeySelection = useCallback(
    (
      roomKey: string,
      myId: string,
      availUsers?: PublicUser[],
      availGroups?: GroupChat[],
    ) => {
      if (!roomKey) return false;
      const gList = availGroups || groupsRef.current;
      const uList = availUsers || usersRef.current;
      if (roomKey.startsWith('group:')) {
        const gid = roomKey.slice('group:'.length);
        if (!gid) return false;
        if (gList.length === 0 || gList.some((g) => g.id === gid)) {
          setActiveTarget({ kind: 'group', groupId: gid });
          return true;
        }
      } else if (roomKey.startsWith('dm:')) {
        const parts = roomKey.split(':');
        if (parts.length === 3) {
          const otherId = parts[1] === myId ? parts[2] : parts[1];
          if (otherId && (uList.length === 0 || uList.some((u) => u.id === otherId))) {
            setActiveTarget({ kind: 'dm', userId: otherId });
            return true;
          }
        }
      }
      return false;
    },
    [],
  );

  const syncPendingIncomingCalls = useCallback(
    async (preferredCallerId?: string, autoAccept = false) => {
      try {
        const data = await apiFetch<{
          calls: Array<{
            id: string;
            kind: 'direct' | 'group';
            callerId: string;
            caller: PublicUser;
            groupId: string | null;
            groupName: string | null;
            isVideo: boolean;
            offer: RTCSessionDescriptionInit | null;
            createdAt: number;
          }>;
        }>('/api/calls/pending');

        const calls = data.calls || [];
        if (calls.length === 0) return;

        const directCall =
          (preferredCallerId
            ? calls.find((c) => c.kind === 'direct' && c.callerId === preferredCallerId && c.offer)
            : undefined) || calls.find((c) => c.kind === 'direct' && c.offer);

        if (directCall && directCall.offer) {
          const cur = callStateRef.current;
          const isSameIncoming =
            cur?.status === 'incoming' && cur.peer.id === directCall.callerId;
          if (!cur || isSameIncoming) {
            pendingOfferRef.current = {
              fromUserId: directCall.callerId,
              offer: directCall.offer,
              isVideo: directCall.isVideo,
            };
            const nextIncoming: ActiveCallSession = {
              status: 'incoming',
              peer: directCall.caller,
              isVideo: directCall.isVideo,
              muted: false,
              videoOff: false,
              connectedAt: null,
            };
            callStateRef.current = nextIncoming;
            setCallState(nextIncoming);
            setWorkspaceMode('chat');
            setMobileSidebarOpen(false);
            setActiveTarget({ kind: 'dm', userId: directCall.callerId });

            if (autoAccept && (!preferredCallerId || preferredCallerId === directCall.callerId)) {
              window.setTimeout(() => {
                acceptIncomingCallRef.current().catch(() => {});
              }, 80);
            }
            return;
          }
        }

        const groupCall = calls.find((c) => c.kind === 'group' && c.groupId);
        if (groupCall && groupCall.groupId) {
          setWorkspaceMode('chat');
          setMobileSidebarOpen(false);
          setActiveTarget({ kind: 'group', groupId: groupCall.groupId });
        }
      } catch {
        // Ignore transient pending call polling errors
      }
    },
    [],
  );

  const syncPendingIncomingCallsRef = useRef(syncPendingIncomingCalls);
  syncPendingIncomingCallsRef.current = syncPendingIncomingCalls;

  const openFromPushNav = useCallback(
    (nav: PendingPushNavigation, availUsers?: PublicUser[], availGroups?: GroupChat[]) => {
      setWorkspaceMode('chat');
      setMobileSidebarOpen(false);

      const myId = meRef.current.id;
      let opened = false;
      if (nav.roomKey) {
        opened = applyRoomKeySelection(nav.roomKey, myId, availUsers, availGroups);
      }
      if (!opened && nav.groupId) {
        setActiveTarget({ kind: 'group', groupId: nav.groupId });
        opened = true;
      }
      if (!opened && nav.callerId && nav.callerId !== myId) {
        setActiveTarget({ kind: 'dm', userId: nav.callerId });
      }
      if (nav.roomKey) {
        clearRoomNotifications(nav.roomKey);
      }
      if (nav.kind === 'call') {
        syncPendingIncomingCallsRef.current(nav.callerId, Boolean(nav.autoAccept)).catch(() => {});
      }
    },
    [applyRoomKeySelection],
  );

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiFetch<{
        me: UserMe;
        users: PublicUser[];
        friendIds?: string[];
        groups: GroupChat[];
        lastMessages: Record<string, ChatMessage>;
        unreadByRoom?: Record<string, number>;
        receiptsByRoom?: Record<string, RoomReceipts>;
        pricing?: PricingMap;
        onlineUserIds: string[];
        lastSeenByUser?: Record<string, number>;
        notifications: AppNotification[];
        pendingPhoneRequest: boolean;
        adminPendingRequestsCount: number;
      }>('/api/chat/bootstrap');
      setMe(data.me);
      meRef.current = data.me;
      onMeChangeRef.current(data.me);
      setUsers(data.users);
      const nextFriendIds = data.friendIds || [];
      setFriendIds(nextFriendIds);
      setGroups(data.groups);
      setLastMessages(data.lastMessages);
      setUnreadByRoom(data.unreadByRoom || {});
      if (data.receiptsByRoom) {
        setReceiptsByRoom((prev) => ({ ...prev, ...data.receiptsByRoom }));
      }
      if (data.pricing) {
        setPricing(data.pricing);
      }
      setOnlineIds(data.onlineUserIds);
      setLastSeenByUser((prev) => {
        const next: Record<string, number> = { ...prev, ...(data.lastSeenByUser || {}) };
        for (const u of data.users) {
          if (typeof u.lastSeenAt === 'number' && Number.isFinite(u.lastSeenAt)) {
            next[u.id] = Math.max(next[u.id] || 0, u.lastSeenAt);
          }
        }
        return next;
      });
      if (data.me.isGuest) {
        setNotifications([]);
        setActiveAnnouncement(null);
        setPendingPhoneRequest(false);
        setAdminPendingCount(0);
      } else {
        setNotifications(data.notifications);
        const latestUnreadAnn = data.notifications.find(
          (n) => n.type === 'announcement' && !n.isRead && !isDismissedAnnouncement(n.id),
        );
        if (latestUnreadAnn) {
          setActiveAnnouncement((prev) =>
            prev || {
              id: latestUnreadAnn.id,
              title: latestUnreadAnn.title,
              body: latestUnreadAnn.body,
              createdAt: latestUnreadAnn.createdAt,
            },
          );
        }
        setPendingPhoneRequest(data.pendingPhoneRequest);
        setAdminPendingCount(data.adminPendingRequestsCount);
      }

      const pendingNav = readAndClearPendingPushNav();
      if (pendingNav) {
        openFromPushNav(pendingNav, data.users, data.groups);
      } else {
        setActiveTarget((cur) => {
          if (cur) return cur;
          if (data.groups.length > 0) return { kind: 'group', groupId: data.groups[0].id };
          const friendSet = new Set(nextFriendIds);
          const firstFriend = data.users.find((u) => u.id !== data.me.id && friendSet.has(u.id));
          if (firstFriend) return { kind: 'dm', userId: firstFriend.id };
          return null;
        });
        syncPendingIncomingCallsRef.current().catch(() => {});
      }
    } catch {
      // Ignored
    }
  }, [openFromPushNav]);

  useEffect(() => {
    loadBootstrap();
    if (!meRef.current.isGuest) {
      syncPushSubscription()
        .then((res) => setPushStatus(res.status))
        .catch(() => {});
    }

    try {
      const url = new URL(window.location.href);
      const stripeSession = url.searchParams.get('plus_stripe_session');
      const plusCancelled = url.searchParams.get('plus_cancelled');
      if (stripeSession) {
        url.searchParams.delete('plus_stripe_session');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        apiFetch<{
          ok: boolean;
          user: UserMe;
          alreadyProcessed?: boolean;
          orderReceipt?: OrderReceiptPayload | null;
        }>('/api/plus/confirm-stripe', {
          method: 'POST',
          body: JSON.stringify({ sessionId: stripeSession }),
        })
          .then((res) => {
            if (res.orderReceipt?.email && !res.alreadyProcessed) {
              void sendOrderReceiptEmail(res.orderReceipt).catch(() => {});
            }
            setMe(res.user);
            meRef.current = res.user;
            onMeChangeRef.current(res.user);
            loadBootstrap();
            showToast(
              translateText('WChat Plus aktiv edildi!', langRef.current),
              translateText('Plus nişanı və 2 özəl mesaj rəngi artıq aktivdir.', langRef.current),
            );
          })
          .catch((err: unknown) => {
            showToast(
              translateText('Ödəniş təsdiqlənmədi', langRef.current),
              err instanceof Error
                ? localizeServerMessage(err.message, langRef.current)
                : translateText('Plus ödənişi yoxlanıla bilmədi', langRef.current),
            );
          });
      } else if (plusCancelled) {
        url.searchParams.delete('plus_cancelled');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        showToast(
          translateText('Ödəniş ləğv edildi', langRef.current),
          translateText('WChat Plus sifarişi tamamlanmadı.', langRef.current),
        );
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [loadBootstrap, showToast]);

  // Keep user's active-on-site status & last seen timestamp fresh and count NOVA active time only when scrolling/moving >= 20px
  useEffect(() => {
    let movedSinceHeartbeat = false;
    let lastMovementAt = 0;
    let pointerAccum = 0;
    let lastPointer: { x: number; y: number } | null = null;
    const scrollPositions = new WeakMap<object, { top: number; left: number }>();

    const recordMovement = () => {
      movedSinceHeartbeat = true;
      lastMovementAt = Date.now();
    };

    const onScroll = (ev: Event) => {
      const target = ev.target;
      let top = 0;
      let left = 0;
      let key: object;
      if (target === document || target === window || target === document.documentElement) {
        key = document;
        top = window.scrollY || document.documentElement.scrollTop || 0;
        left = window.scrollX || document.documentElement.scrollLeft || 0;
      } else if (target && typeof target === 'object') {
        key = target as object;
        const el = target as HTMLElement;
        top = el.scrollTop || 0;
        left = el.scrollLeft || 0;
      } else {
        return;
      }
      const prev = scrollPositions.get(key);
      if (!prev) {
        scrollPositions.set(key, { top, left });
        return;
      }
      if (Math.abs(top - prev.top) >= 20 || Math.abs(left - prev.left) >= 20) {
        scrollPositions.set(key, { top, left });
        recordMovement();
      }
    };

    const advancePointer = (x: number, y: number) => {
      if (!lastPointer) {
        lastPointer = { x, y };
        return;
      }
      const dist = Math.hypot(x - lastPointer.x, y - lastPointer.y);
      lastPointer = { x, y };
      pointerAccum += dist;
      if (pointerAccum >= 20) {
        pointerAccum = 0;
        recordMovement();
      }
    };

    const onPointerMove = (e: PointerEvent) => advancePointer(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        advancePointer(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) + Math.abs(e.deltaX) >= 20) {
        recordMovement();
      }
    };
    const onInteraction = () => recordMovement();

    const pingHeartbeat = (isForeground: boolean, useKeepalive = false) => {
      const engaged =
        !meRef.current.isGuest &&
        isForeground &&
        (movedSinceHeartbeat ||
          (lastMovementAt > 0 && Date.now() - lastMovementAt < 25_000));
      if (isForeground) {
        movedSinceHeartbeat = false;
      }
      const body = JSON.stringify({ foreground: isForeground, engaged });
      if (useKeepalive) {
        fetch('/api/presence/heartbeat', {
          method: 'POST',
          credentials: 'include',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'RobloxChat',
          },
          body,
        }).catch(() => {});
        return;
      }
      apiFetch<{
        ok: boolean;
        lastSeenAt?: number;
        novaBalance?: number;
        novaCycleActiveMs?: number;
        novaClaimedTierIndex?: number;
        novaTotalActiveMs?: number;
        novaDailyEarned?: number;
        awardedNova?: number;
        awardedMilestones?: Array<{ minutes: number; reward: number; label: string }>;
      }>('/api/presence/heartbeat', {
        method: 'POST',
        body,
      })
        .then((res) => {
          if (meRef.current.isGuest) return;
          if (typeof res?.novaBalance === 'number') {
            const updated: UserMe = {
              ...meRef.current,
              novaBalance: res.novaBalance,
              novaCycleActiveMs: res.novaCycleActiveMs ?? meRef.current.novaCycleActiveMs,
              novaClaimedTierIndex:
                res.novaClaimedTierIndex ?? meRef.current.novaClaimedTierIndex,
              novaTotalActiveMs: res.novaTotalActiveMs ?? meRef.current.novaTotalActiveMs,
              novaDailyEarned: res.novaDailyEarned ?? meRef.current.novaDailyEarned,
            };
            meRef.current = updated;
            setMe(updated);
            onMeChangeRef.current(updated);
          }
          if (res?.awardedNova && res.awardedNova > 0 && res.awardedMilestones?.length) {
            const labels = res.awardedMilestones.map((m) => m.label).join(', ');
            showToast(
              translateText('+{amount} NOVA qazandınız!', langRef.current, {
                amount: res.awardedNova,
              }),
              translateText(
                'Saytda keçirdiyiniz aktiv vaxt ({labels}) üçün balansınıza əlavə edildi.',
                langRef.current,
                { labels },
              ),
            );
          }
        })
        .catch(() => {});
    };

    const setGoneOffline = () => {
      pingHeartbeat(false, true);
      setOnlineIds((prev) => prev.filter((id) => id !== meRef.current.id));
      if (
        realtimeModeRef.current === 'supabase' &&
        supaChannelRef.current &&
        !callStateRef.current &&
        !joinedVoiceGroupRef.current
      ) {
        supaChannelRef.current.untrack().catch(() => {});
      }
    };

    const setComeOnline = () => {
      setOnlineIds((prev) =>
        prev.includes(meRef.current.id) ? prev : [...prev, meRef.current.id],
      );
      pingHeartbeat(true, false);
      trackSupabasePresenceRef.current();
    };

    pingHeartbeat(document.visibilityState === 'visible', false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        pingHeartbeat(true, false);
      }
    }, 20000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setComeOnline();
        if (workspaceModeRef.current === 'chat' && activeRoomKeyRef.current) {
          clearRoomNotifications(activeRoomKeyRef.current);
          markRoomAsRead(activeRoomKeyRef.current);
        }
      } else {
        setGoneOffline();
      }
    };
    const onPageHide = () => setGoneOffline();

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointerdown', onInteraction, { passive: true });
    window.addEventListener('keydown', onInteraction, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', onInteraction);
      window.removeEventListener('keydown', onInteraction);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [markRoomAsRead, showToast]);

  // Open target chat room or call screen immediately when user taps a phone push notification
  useEffect(() => {
    const checkPendingNav = () => {
      const nav = readAndClearPendingPushNav();
      if (nav) openFromPushNav(nav);
    };

    const onCustomPushNav = (ev: Event) => {
      const custom = ev as CustomEvent<PendingPushNavigation>;
      if (custom.detail) {
        // Clear duplicate sessionStorage copy since event delivered it
        readAndClearPendingPushNav();
        openFromPushNav(custom.detail);
      } else {
        checkPendingNav();
      }
    };

    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.type !== 'rc-open-room') return;
      const roomKey = typeof msg.roomKey === 'string' ? msg.roomKey : '';
      const kind = msg.kind === 'call' ? 'call' : 'message';
      if (!roomKey && kind !== 'call') return;
      readAndClearPendingPushNav();
      openFromPushNav({
        roomKey,
        kind,
        callerId: typeof msg.callerId === 'string' ? msg.callerId : undefined,
        groupId: typeof msg.groupId === 'string' ? msg.groupId : undefined,
        isVideo: Boolean(msg.isVideo),
        autoAccept: Boolean(msg.autoAccept),
        ts: typeof msg.ts === 'number' ? msg.ts : Date.now(),
      });
    };

    checkPendingNav();
    window.addEventListener('rc-push-nav', onCustomPushNav);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }
    return () => {
      window.removeEventListener('rc-push-nav', onCustomPushNav);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [openFromPushNav]);

  // Fetch messages when activeRoomKey changes & clear tray notifications + unread count for opened room
  useEffect(() => {
    setReplyingTo(null);
    setShowEmojiPicker(false);
    if (!activeRoomKey) return;
    if (workspaceMode === 'chat' && document.visibilityState === 'visible') {
      clearRoomNotifications(activeRoomKey);
      markRoomAsRead(activeRoomKey);
    }
    let active = true;
    apiFetch<{ messages: ChatMessage[]; receipts?: RoomReceipts }>(
      `/api/chat/messages?roomKey=${encodeURIComponent(activeRoomKey)}`,
    )
      .then((res) => {
        if (active) {
          setMessagesByRoom((prev) => ({ ...prev, [activeRoomKey]: res.messages }));
          if (res.receipts) {
            setReceiptsByRoom((prev) => ({ ...prev, [activeRoomKey]: res.receipts! }));
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeRoomKey, workspaceMode, markRoomAsRead]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoomKey, messagesByRoom]);

  const unlockRemoteAudio = useCallback(() => {
    const aud = remoteAudioRef.current;
    if (aud) {
      aud.muted = false;
      aud.volume = 1;
      if (aud.srcObject) {
        aud
          .play()
          .then(() => {
            detachRemoteAudioFailover(aud);
            setAudioBlocked(false);
          })
          .catch(() => {
            attachRemoteAudioFailover(aud);
            setAudioBlocked(true);
          });
      } else {
        setAudioBlocked(false);
      }
    }
    for (const ga of groupAudiosRef.current.values()) {
      ga.muted = false;
      ga.volume = 1;
      if (ga.srcObject) {
        ga
          .play()
          .then(() => detachRemoteAudioFailover(ga))
          .catch(() => attachRemoteAudioFailover(ga));
      }
    }
  }, []);

  // --- CLEANUP DIRECT CALL ---
  const cleanupDirectCall = useCallback(() => {
    if (iceRestartTimerRef.current) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    hasRestartedIceRef.current = false;
    if (pcRef.current) {
      const closingPc = pcRef.current;
      pcRef.current = null;
      closingPc.onicecandidate = null;
      closingPc.ontrack = null;
      closingPc.onconnectionstatechange = null;
      closingPc.close();
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    if (remoteAudioRef.current) {
      detachRemoteAudioFailover(remoteAudioRef.current);
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }
    setAudioBlocked(false);
    setLocalCallStream(null);
    setRemoteCallStream(null);
    pendingOfferRef.current = null;
    pendingIceRef.current = [];
    localCandidatesRef.current = [];
    setCallState(null);
  }, []);

  const createPeerConnection = useCallback(
    (targetUserId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const assembledRemote = new MediaStream();
      remoteStreamRef.current = assembledRemote;
      hasRestartedIceRef.current = false;
      localCandidatesRef.current = [];

      const syncRemoteMedia = () => {
        if (pcRef.current !== pc) return;
        const tracks = assembledRemote.getTracks();
        setRemoteCallStream(new MediaStream(tracks));
        const audioTracks = assembledRemote.getAudioTracks();
        if (remoteAudioRef.current && audioTracks.length > 0) {
          const aud = remoteAudioRef.current;
          aud.srcObject = new MediaStream(audioTracks);
          aud.muted = false;
          aud.volume = 1;
          aud
            .play()
            .then(() => {
              detachRemoteAudioFailover(aud);
              setAudioBlocked(false);
            })
            .catch(() => {
              attachRemoteAudioFailover(aud);
              setAudioBlocked(true);
            });
        }
      };

      pc.onicecandidate = (ev) => {
        if (pcRef.current !== pc) return;
        if (ev.candidate) {
          const candJson = ev.candidate.toJSON();
          localCandidatesRef.current.push(candJson);
          sendRealtimeSignal({
            type: 'call:ice',
            targetUserId,
            candidate: candJson,
          });
        }
      };

      pc.ontrack = (ev) => {
        if (pcRef.current !== pc) return;
        if (ev.track && !assembledRemote.getTracks().some((t) => t.id === ev.track.id)) {
          assembledRemote.addTrack(ev.track);
        }
        for (const s of ev.streams || []) {
          for (const track of s.getTracks()) {
            if (!assembledRemote.getTracks().some((t) => t.id === track.id)) {
              assembledRemote.addTrack(track);
            }
          }
        }
        ev.track.onunmute = () => syncRemoteMedia();
        syncRemoteMedia();
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          if (iceRestartTimerRef.current) {
            window.clearTimeout(iceRestartTimerRef.current);
            iceRestartTimerRef.current = null;
          }
          hasRestartedIceRef.current = false;
          setCallState((prev) =>
            prev ? { ...prev, status: 'connected', connectedAt: prev.connectedAt || Date.now() } : prev,
          );
          syncRemoteMedia();
        } else if (state === 'disconnected' || state === 'failed') {
          if (!hasRestartedIceRef.current && pc.signalingState === 'stable') {
            hasRestartedIceRef.current = true;
            try {
              pc.restartIce();
            } catch {
              // Ignore if unsupported
            }
          }
          // Only tear down if the connection actually stays FAILED (do not kill calls on temporary
          // 'disconnected' state caused by iOS Safari / Android Chrome app backgrounding).
          if (state === 'failed' && !iceRestartTimerRef.current) {
            iceRestartTimerRef.current = window.setTimeout(() => {
              iceRestartTimerRef.current = null;
              if (pcRef.current === pc && pc.connectionState === 'failed') {
                sendRealtimeSignal({
                  type: 'call:end',
                  targetUserId,
                  reason: translateText('Bağlantı kəsildi', langRef.current),
                });
                cleanupDirectCall();
                showToast(
                  translateText('Zəng kəsildi', langRef.current),
                  translateText('Şəbəkə bağlantısı qurula bilmədi.', langRef.current),
                );
              }
            }, 8000);
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [cleanupDirectCall, sendRealtimeSignal, showToast],
  );

  // --- CLEANUP GROUP VOICE/VIDEO ROOM ---
  const leaveGroupVoice = useCallback(() => {
    const gid = joinedVoiceGroupRef.current;
    if (gid) {
      sendRealtimeSignal({ type: 'voice:group-leave', groupId: gid });
    }
    voiceJoinedAtRef.current = null;
    for (const pc of groupPeersRef.current.values()) pc.close();
    groupPeersRef.current.clear();
    groupRemoteStreamsRef.current.clear();
    groupPendingIceRef.current.clear();
    for (const aud of groupAudiosRef.current.values()) {
      detachRemoteAudioFailover(aud);
      aud.srcObject = null;
      aud.remove();
    }
    groupAudiosRef.current.clear();
    if (groupStreamRef.current) {
      groupStreamRef.current.getTracks().forEach((t) => t.stop());
      groupStreamRef.current = null;
    }
    setGroupLocalStream(null);
    setGroupRemoteStreams({});
    setJoinedGroupWithVideo(false);
    setGroupMuted(false);
    setGroupVideoOff(false);
    setGroupCallFullscreen(false);
    setJoinedVoiceGroupId(null);
  }, [sendRealtimeSignal]);

  const getOrCreateGroupPeer = useCallback(
    (groupId: string, peerId: string, initiator: boolean) => {
      const existing = groupPeersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const assembled = new MediaStream();
      groupRemoteStreamsRef.current.set(peerId, assembled);

      if (groupStreamRef.current) {
        for (const track of groupStreamRef.current.getTracks()) {
          pc.addTrack(track, groupStreamRef.current);
        }
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendRealtimeSignal({
            type: 'voice:group-signal',
            groupId,
            targetUserId: peerId,
            signal: { candidate: ev.candidate.toJSON() },
          });
        }
      };
      pc.ontrack = (ev) => {
        if (ev.track && !assembled.getTracks().some((t) => t.id === ev.track.id)) {
          assembled.addTrack(ev.track);
        }
        for (const s of ev.streams || []) {
          for (const track of s.getTracks()) {
            if (!assembled.getTracks().some((t) => t.id === track.id)) {
              assembled.addTrack(track);
            }
          }
        }
        const syncGroupPeerMedia = () => {
          setGroupRemoteStreams((prev) => ({
            ...prev,
            [peerId]: new MediaStream(assembled.getTracks()),
          }));
          const audioTracks = assembled.getAudioTracks();
          if (audioTracks.length > 0) {
            let audio = groupAudiosRef.current.get(peerId);
            if (!audio) {
              audio = document.createElement('audio');
              audio.autoplay = true;
              audio.setAttribute('playsinline', 'true');
              audio.setAttribute('webkit-playsinline', 'true');
              audio.onpause = () => {
                if (joinedVoiceGroupRef.current && audio?.srcObject) {
                  audio.play().catch(() => {});
                }
              };
              groupAudiosRef.current.set(peerId, audio);
            }
            audio.srcObject = new MediaStream(audioTracks);
            audio.muted = false;
            audio.volume = 1;
            audio
              .play()
              .then(() => detachRemoteAudioFailover(audio!))
              .catch(() => attachRemoteAudioFailover(audio!));
          }
        };
        ev.track.onunmute = syncGroupPeerMedia;
        syncGroupPeerMedia();
      };
      pc.onnegotiationneeded = () => {
        if (pc.signalingState !== 'stable') return;
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            const desc = pc.localDescription;
            if (!desc) return;
            sendRealtimeSignal({
              type: 'voice:group-signal',
              groupId,
              targetUserId: peerId,
              signal: { sdp: { type: desc.type, sdp: desc.sdp } },
            });
          })
          .catch(() => {});
      };
      groupPeersRef.current.set(peerId, pc);

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            const desc = pc.localDescription;
            if (!desc) return;
            sendRealtimeSignal({
              type: 'voice:group-signal',
              groupId,
              targetUserId: peerId,
              signal: { sdp: { type: desc.type, sdp: desc.sdp } },
            });
          })
          .catch(() => {});
      }
      return pc;
    },
    [sendRealtimeSignal],
  );

  // --- REALTIME CONNECTION (SUPABASE REALTIME OR WEBSOCKET FALLBACK) ---
  const handleRealtimeEvent = useCallback(
    async (data: Record<string, any>) => {
      if (!data || typeof data.type !== 'string') return;
      const myId = meRef.current.id;

      if (data.type === 'presence:sync') {
        setOnlineIds(data.onlineUserIds || []);
        if (data.lastSeenByUser && typeof data.lastSeenByUser === 'object') {
          setLastSeenByUser((prev) => ({ ...prev, ...data.lastSeenByUser }));
        }
      } else if (data.type === 'presence:last-seen') {
        if (typeof data.userId === 'string' && typeof data.lastSeenAt === 'number') {
          setLastSeenByUser((prev) => ({ ...prev, [data.userId]: data.lastSeenAt }));
        }
      } else if (data.type === 'directory:users') {
        const nextUsers: PublicUser[] = data.users || [];
        setUsers(nextUsers);
        setLastSeenByUser((prev) => {
          const next = { ...prev };
          for (const u of nextUsers) {
            if (typeof u.lastSeenAt === 'number' && Number.isFinite(u.lastSeenAt)) {
              next[u.id] = Math.max(next[u.id] || 0, u.lastSeenAt);
            }
          }
          return next;
        });
      } else if (data.type === 'group:upsert') {
        const grp: GroupChat = data.group;
        setGroups((prev) => {
          const exists = prev.some((g) => g.id === grp.id);
          return exists ? prev.map((g) => (g.id === grp.id ? grp : g)) : [grp, ...prev];
        });
      } else if (data.type === 'group:removed') {
        setGroups((prev) => prev.filter((g) => g.id !== data.groupId));
        setActiveTarget((cur) =>
          cur?.kind === 'group' && cur.groupId === data.groupId ? null : cur,
        );
      } else if (data.type === 'chat:message') {
        const msg: ChatMessage = data.message;
        const isFirstDelivery = !seenRealtimeMsgIdsRef.current.has(msg.id);
        if (isFirstDelivery) {
          seenRealtimeMsgIdsRef.current.add(msg.id);
          if (seenRealtimeMsgIdsRef.current.size > 500) {
            const firstKey = seenRealtimeMsgIdsRef.current.values().next().value;
            if (firstKey) seenRealtimeMsgIdsRef.current.delete(firstKey);
          }
        }
        setLastMessages((prev) => {
          const cur = prev[msg.roomKey];
          if (cur && cur.id !== msg.clientTempId && cur.createdAt > msg.createdAt) {
            return prev;
          }
          return { ...prev, [msg.roomKey]: msg };
        });
        setMessagesByRoom((prev) => {
          const existing = prev[msg.roomKey] || [];
          if (existing.some((m) => m.id === msg.id)) return prev;
          if (msg.clientTempId && existing.some((m) => m.id === msg.clientTempId)) {
            return {
              ...prev,
              [msg.roomKey]: existing.map((m) => (m.id === msg.clientTempId ? msg : m)),
            };
          }
          return { ...prev, [msg.roomKey]: [...existing, msg] };
        });
        if (data.receipts && typeof data.receipts === 'object') {
          setReceiptsByRoom((prev) => ({
            ...prev,
            [msg.roomKey]: data.receipts as RoomReceipts,
          }));
        }
        if (isFirstDelivery && msg.senderId !== meRef.current.id) {
          const isViewingRoom =
            workspaceModeRef.current === 'chat' &&
            activeRoomKeyRef.current === msg.roomKey &&
            document.visibilityState === 'visible';
          if (isViewingRoom) {
            markRoomAsRead(msg.roomKey);
          } else {
            setUnreadByRoom((prev) => ({
              ...prev,
              [msg.roomKey]: (prev[msg.roomKey] || 0) + 1,
            }));
            apiFetch<{
              ok: boolean;
              deliveredByUser?: Record<string, number>;
              readByUser?: Record<string, number>;
            }>('/api/chat/delivered', {
              method: 'POST',
              body: JSON.stringify({ roomKey: msg.roomKey, deliveredAt: Date.now() }),
            })
              .then((res) => {
                if (res.deliveredByUser && res.readByUser) {
                  setReceiptsByRoom((prev) => ({
                    ...prev,
                    [msg.roomKey]: {
                      deliveredByUser: res.deliveredByUser!,
                      readByUser: res.readByUser!,
                    },
                  }));
                }
              })
              .catch(() => {});
          }
        }
      } else if (data.type === 'chat:receipt') {
        if (typeof data.roomKey === 'string' && data.deliveredByUser && data.readByUser) {
          setReceiptsByRoom((prev) => ({
            ...prev,
            [data.roomKey]: {
              deliveredByUser: data.deliveredByUser,
              readByUser: data.readByUser,
            },
          }));
        }
      } else if (data.type === 'friends:updated') {
        if (Array.isArray(data.friendIds)) {
          setFriendIds(data.friendIds);
        }
      } else if (data.type === 'pricing:updated') {
        if (data.pricing && typeof data.pricing === 'object') {
          setPricing(data.pricing as PricingMap);
        }
      } else if (data.type === 'chat:message-deleted') {
        const { roomKey, messageId, nextLastMessage } = data as {
          roomKey: string;
          messageId: string;
          nextLastMessage: ChatMessage | null;
        };
        setMessagesByRoom((prev) => ({
          ...prev,
          [roomKey]: (prev[roomKey] || []).filter((m) => m.id !== messageId),
        }));
        setLastMessages((prev) => {
          const copy = { ...prev };
          if (nextLastMessage) copy[roomKey] = nextLastMessage;
          else delete copy[roomKey];
          return copy;
        });
      } else if (data.type === 'chat:typing') {
        if (data.fromUserId === myId) return;
        const rk = typeof data.roomKey === 'string' ? data.roomKey : '';
        if (!rk) return;
        let canSee = false;
        if (rk.startsWith('dm:')) {
          const parts = rk.split(':');
          canSee = parts.length === 3 && (parts[1] === myId || parts[2] === myId);
        } else if (rk.startsWith('group:')) {
          const gid = rk.slice('group:'.length);
          canSee = groupsRef.current.some((g) => g.id === gid);
        }
        if (!canSee) return;
        const senderName =
          data.username ||
          data.fromUser?.username ||
          translateText('İstifadəçi', langRef.current);
        setTypingByRoom((prev) => ({
          ...prev,
          [rk]: data.isTyping ? senderName : '',
        }));
      } else if (data.type === 'me:updated') {
        setMe(data.user);
        onMeChangeRef.current(data.user);
        if (data.notification && !meRef.current.isGuest) {
          setNotifications((prev) => [data.notification, ...prev]);
          showToast(
            localizeServerMessage(data.notification.title, langRef.current),
            localizeServerMessage(data.notification.body, langRef.current),
          );
        }
      } else if (data.type === 'admin:phone-request' || data.type === 'admin:registration-request') {
        if (meRef.current.isGuest) return;
        setAdminPendingCount((c) => c + 1);
        if (data.notification) {
          setNotifications((prev) => [data.notification, ...prev]);
          showToast(
            localizeServerMessage(data.notification.title, langRef.current),
            localizeServerMessage(data.notification.body, langRef.current),
          );
        }
      } else if (data.type === 'phone:resolved') {
        if (meRef.current.isGuest) return;
        setPendingPhoneRequest(false);
        if (data.user) {
          setMe(data.user);
          onMeChangeRef.current(data.user);
        }
        if (data.notification) {
          setNotifications((prev) => [data.notification, ...prev]);
          showToast(
            localizeServerMessage(data.notification.title, langRef.current),
            localizeServerMessage(data.notification.body, langRef.current),
          );
        }
      } else if (data.type === 'announcement:received') {
        if (meRef.current.isGuest) return;
        const ann = data.announcement as
          | {
              id: string;
              title: string;
              body: string;
              senderUsername?: string;
              senderAvatarUrl?: string | null;
              createdAt: number;
            }
          | undefined;
        if (ann && ann.body) {
          const fallbackTitle = `📢 ${ann.senderUsername || 'MV_TOFİQ'} — Duyuru`;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === ann.id)) return prev;
            return [
              {
                id: ann.id,
                title: ann.title || fallbackTitle,
                body: ann.body,
                type: 'announcement',
                isRead: false,
                createdAt: ann.createdAt || Date.now(),
              },
              ...prev,
            ];
          });
          setActiveAnnouncement({
            id: ann.id,
            title: ann.title || fallbackTitle,
            body: ann.body,
            senderUsername: ann.senderUsername,
            senderAvatarUrl: ann.senderAvatarUrl,
            createdAt: ann.createdAt || Date.now(),
          });
          showToast(
            ann.title
              ? localizeServerMessage(ann.title, langRef.current)
              : translateText('📢 Duyuru', langRef.current),
            localizeServerMessage(ann.body, langRef.current),
          );
        }
      } else if (data.type === 'auth:kicked') {
        sessionStorage.removeItem('rc_tab_alive');
        onLoggedOutRef.current();
      } else if (data.type === 'call:offer') {
        if (data.targetUserId && data.targetUserId !== myId) return;
        const activeCall = callStateRef.current;
        const isSameCallerRetry =
          activeCall?.status === 'incoming' && activeCall.peer.id === data.fromUserId;
        if (activeCall && !isSameCallerRetry) {
          sendRealtimeSignal({
            type: 'call:reject',
            targetUserId: data.fromUserId,
            reason: translateText('Məşğul', langRef.current),
          });
          return;
        }
        const peerUser: PublicUser =
          data.fromUser ||
          usersRef.current.find((u) => u.id === data.fromUserId) || {
            id: data.fromUserId,
            username: translateText('İstifadəçi', langRef.current),
            role: 'user',
            avatarUrl: '',
            unlockedThemes: [],
            activeMsgTheme: 'none',
            badges: [],
          };
        const isVideo = Boolean(data.isVideo);
        pendingOfferRef.current = {
          fromUserId: data.fromUserId,
          offer: data.offer,
          isVideo,
        };
        if (!isSameCallerRetry) {
          pendingIceRef.current = [];
        }
        setCallState({
          status: 'incoming',
          peer: peerUser,
          isVideo,
          muted: false,
          videoOff: false,
          connectedAt: null,
        });
      } else if (data.type === 'call:answer') {
        if (data.targetUserId && data.targetUserId !== myId) return;
        if (
          callStateRef.current &&
          data.fromUserId &&
          data.fromUserId !== callStateRef.current.peer.id
        ) {
          return;
        }
        if (pcRef.current && data.answer) {
          if (pcRef.current.signalingState === 'have-local-offer') {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer));
            for (const c of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
            }
            pendingIceRef.current = [];
            // Replay gathered caller ICE candidates so a callee woken up via push notification connects immediately
            if (data.fromUserId) {
              for (const localCand of localCandidatesRef.current) {
                sendRealtimeSignal({
                  type: 'call:ice',
                  targetUserId: data.fromUserId,
                  candidate: localCand,
                });
              }
            }
          }
          setCallState((prev) =>
            prev ? { ...prev, status: 'connected', connectedAt: prev.connectedAt || Date.now() } : prev,
          );
          if (remoteAudioRef.current?.srcObject) {
            remoteAudioRef.current
              .play()
              .then(() => setAudioBlocked(false))
              .catch(() => setAudioBlocked(true));
          }
        }
      } else if (data.type === 'call:ice') {
        if (data.targetUserId && data.targetUserId !== myId) return;
        if (
          callStateRef.current &&
          data.fromUserId &&
          data.fromUserId !== callStateRef.current.peer.id
        ) {
          return;
        }
        if (data.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current
              .addIceCandidate(new RTCIceCandidate(data.candidate))
              .catch(() => {});
          } else {
            pendingIceRef.current.push(data.candidate);
          }
        }
      } else if (data.type === 'call:admin-kicked') {
        const peerId = callStateRef.current?.peer.id;
        if (realtimeModeRef.current === 'supabase' && peerId) {
          sendRealtimeSignal({
            type: 'call:end',
            targetUserId: peerId,
            reason: translateText('Admin zəngi sonlandırdı', langRef.current),
          });
        }
        cleanupDirectCall();
        showToast(
          translateText('Zəngdən çıxarıldınız', langRef.current),
          translateText('{name} sizi zəngdən çıxardı.', langRef.current, {
            name: data.byAdmin || translateText('Admin', langRef.current),
          }),
        );
      } else if (data.type === 'call:admin-control') {
        const curCall = callStateRef.current;
        if (!curCall) return;
        const action = data.action as 'mute' | 'unmute' | 'video-off' | 'video-on';
        const byAdminName = data.byAdmin || translateText('Admin', langRef.current);
        if (action === 'mute' || action === 'unmute') {
          const isMuted = action === 'mute';
          localStreamRef.current?.getAudioTracks().forEach((t) => {
            t.enabled = !isMuted;
          });
          setCallState((prev) => (prev ? { ...prev, muted: isMuted } : prev));
          showToast(
            translateText('Admin müdaxiləsi', langRef.current),
            translateText(
              isMuted ? '{name} mikrofonunuzu bağladı.' : '{name} mikrofonunuzu açdı.',
              langRef.current,
              { name: byAdminName },
            ),
          );
        } else if (action === 'video-off' || action === 'video-on') {
          const isOff = action === 'video-off';
          localStreamRef.current?.getVideoTracks().forEach((t) => {
            t.enabled = !isOff;
          });
          setCallState((prev) => (prev ? { ...prev, videoOff: isOff } : prev));
          showToast(
            translateText('Admin müdaxiləsi', langRef.current),
            translateText(
              isOff ? '{name} kameranızı bağladı.' : '{name} kameranızı açdı.',
              langRef.current,
              { name: byAdminName },
            ),
          );
        }
      } else if (data.type === 'call:reject' || data.type === 'call:end') {
        if (data.targetUserId && data.targetUserId !== myId) return;
        if (
          callStateRef.current &&
          data.fromUserId &&
          data.fromUserId !== callStateRef.current.peer.id
        ) {
          return;
        }
        if (!callStateRef.current) return;
        cleanupDirectCall();
        if (data.type === 'call:reject') {
          showToast(
            translateText('Zəng cavabsız qaldı', langRef.current),
            data.reason
              ? localizeServerMessage(data.reason, langRef.current)
              : translateText('Qarşı tərəf zəngi rədd etdi.', langRef.current),
          );
        } else if (data.reason) {
          showToast(
            translateText('Zəng bitdi', langRef.current),
            localizeServerMessage(data.reason, langRef.current),
          );
        }
      } else if (data.type === 'voice:rooms-sync') {
        setGroupVoiceRooms(data.rooms || {});
        setGroupVideoUsers(data.videoRooms || {});
      } else if (data.type === 'voice:group-state') {
        const pIds: string[] = data.participantIds || [];
        setGroupVoiceRooms((prev) => ({
          ...prev,
          [data.groupId]: pIds,
        }));
        setGroupVideoUsers((prev) => ({
          ...prev,
          [data.groupId]: data.videoUserIds || [],
        }));
        if (joinedVoiceGroupRef.current === data.groupId) {
          for (const [peerId, pc] of groupPeersRef.current.entries()) {
            if (!pIds.includes(peerId)) {
              pc.close();
              groupPeersRef.current.delete(peerId);
              groupRemoteStreamsRef.current.delete(peerId);
              groupPendingIceRef.current.delete(peerId);
              const aud = groupAudiosRef.current.get(peerId);
              if (aud) {
                aud.srcObject = null;
                aud.remove();
                groupAudiosRef.current.delete(peerId);
              }
              setGroupRemoteStreams((prev) => {
                const copy = { ...prev };
                delete copy[peerId];
                return copy;
              });
            }
          }
        }
      } else if (data.type === 'voice:video-state') {
        const gid = data.groupId;
        const uid = data.fromUserId;
        if (gid && uid) {
          setGroupVideoUsers((prev) => {
            const cur = prev[gid] || [];
            const next = data.hasVideo
              ? cur.includes(uid)
                ? cur
                : [...cur, uid]
              : cur.filter((id) => id !== uid);
            return { ...prev, [gid]: next };
          });
        }
      } else if (data.type === 'voice:group-leave') {
        const gid = data.groupId;
        const uid = data.fromUserId;
        if (gid && uid) {
          setGroupVoiceRooms((prev) => ({
            ...prev,
            [gid]: (prev[gid] || []).filter((id) => id !== uid),
          }));
          setGroupVideoUsers((prev) => ({
            ...prev,
            [gid]: (prev[gid] || []).filter((id) => id !== uid),
          }));
          if (joinedVoiceGroupRef.current === gid) {
            const pc = groupPeersRef.current.get(uid);
            if (pc) {
              pc.close();
              groupPeersRef.current.delete(uid);
            }
            groupRemoteStreamsRef.current.delete(uid);
            groupPendingIceRef.current.delete(uid);
            const aud = groupAudiosRef.current.get(uid);
            if (aud) {
              aud.srcObject = null;
              aud.remove();
              groupAudiosRef.current.delete(uid);
            }
            setGroupRemoteStreams((prev) => {
              const copy = { ...prev };
              delete copy[uid];
              return copy;
            });
          }
        }
      } else if (data.type === 'voice:group-join') {
        if (
          realtimeModeRef.current === 'supabase' &&
          joinedVoiceGroupRef.current === data.groupId &&
          data.fromUserId &&
          data.fromUserId !== myId
        ) {
          if (!groupPeersRef.current.has(data.fromUserId) && myId < data.fromUserId) {
            getOrCreateGroupPeer(data.groupId, data.fromUserId, true);
          }
        }
      } else if (data.type === 'voice:admin-control') {
        const curGid = joinedVoiceGroupRef.current;
        if (!curGid || (data.groupId && data.groupId !== curGid)) return;
        const action = data.action as 'mute' | 'unmute' | 'video-off' | 'video-on';
        const byAdminName = data.byAdmin || translateText('Admin', langRef.current);
        if (action === 'mute' || action === 'unmute') {
          const isMuted = action === 'mute';
          groupStreamRef.current?.getAudioTracks().forEach((t) => {
            t.enabled = !isMuted;
          });
          setGroupMuted(isMuted);
          showToast(
            translateText('Admin müdaxiləsi', langRef.current),
            translateText(
              isMuted
                ? '{name} qrup zəngində mikrofonunuzu bağladı.'
                : '{name} qrup zəngində mikrofonunuzu açdı.',
              langRef.current,
              { name: byAdminName },
            ),
          );
        } else if (action === 'video-off' || action === 'video-on') {
          const isOff = action === 'video-off';
          groupStreamRef.current?.getVideoTracks().forEach((t) => {
            t.enabled = !isOff;
          });
          setGroupVideoOff(isOff);
          const hasActiveVideo =
            !isOff && Boolean(groupStreamRef.current?.getVideoTracks().length);
          setJoinedGroupWithVideo(hasActiveVideo);
          sendRealtimeSignal({
            type: 'voice:video-state',
            groupId: curGid,
            hasVideo: hasActiveVideo,
          });
          trackSupabasePresenceRef.current();
          showToast(
            translateText('Admin müdaxiləsi', langRef.current),
            translateText(
              isOff
                ? '{name} qrup zəngində kameranızı bağladı.'
                : '{name} qrup zəngində kameranızı açdı.',
              langRef.current,
              { name: byAdminName },
            ),
          );
        }
      } else if (data.type === 'voice:kicked') {
        if (joinedVoiceGroupRef.current === data.groupId) {
          leaveGroupVoice();
        }
        showToast(
          translateText('Zəngdən çıxarıldınız', langRef.current),
          translateText('{name} sizi canlı otaqdan çıxardı.', langRef.current, {
            name: data.byAdmin || translateText('Admin', langRef.current),
          }),
        );
      } else if (data.type === 'voice:group-peers') {
        for (const peerId of data.peerIds || []) {
          getOrCreateGroupPeer(data.groupId, peerId, true);
        }
      } else if (data.type === 'voice:group-signal') {
        if (data.targetUserId && data.targetUserId !== myId) return;
        if (joinedVoiceGroupRef.current !== data.groupId) return;
        const pc = getOrCreateGroupPeer(data.groupId, data.fromUserId, false);
        if (data.signal?.sdp) {
          if (data.signal.sdp.type === 'offer' && pc.signalingState !== 'stable') {
            await Promise.all([
              pc.setLocalDescription({ type: 'rollback' } as RTCSessionDescriptionInit).catch(() => {}),
              pc.setRemoteDescription(new RTCSessionDescription(data.signal.sdp)),
            ]);
          } else {
            await pc.setRemoteDescription(new RTCSessionDescription(data.signal.sdp));
          }
          const queued = groupPendingIceRef.current.get(data.fromUserId) || [];
          groupPendingIceRef.current.delete(data.fromUserId);
          for (const c of queued) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          if (data.signal.sdp.type === 'offer') {
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            const desc = pc.localDescription;
            sendRealtimeSignal({
              type: 'voice:group-signal',
              groupId: data.groupId,
              targetUserId: data.fromUserId,
              signal: { sdp: desc ? { type: desc.type, sdp: desc.sdp } : { type: ans.type, sdp: ans.sdp } },
            });
          }
        } else if (data.signal?.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(data.signal.candidate)).catch(() => {});
          } else {
            const list = groupPendingIceRef.current.get(data.fromUserId) || [];
            list.push(data.signal.candidate);
            groupPendingIceRef.current.set(data.fromUserId, list);
          }
        }
      } else if (data.type === 'roscroll:updated') {
        setRoscrollRefreshTrigger((n) => n + 1);
      }
    },
    [
      cleanupDirectCall,
      getOrCreateGroupPeer,
      leaveGroupVoice,
      sendRealtimeSignal,
      showToast,
    ],
  );

  const handleRealtimeEventRef = useRef(handleRealtimeEvent);
  handleRealtimeEventRef.current = handleRealtimeEvent;
  const cleanupDirectCallRef = useRef(cleanupDirectCall);
  cleanupDirectCallRef.current = cleanupDirectCall;
  const leaveGroupVoiceRef = useRef(leaveGroupVoice);
  leaveGroupVoiceRef.current = leaveGroupVoice;
  const getOrCreateGroupPeerRef = useRef(getOrCreateGroupPeer);
  getOrCreateGroupPeerRef.current = getOrCreateGroupPeer;
  const trackSupabasePresenceRef = useRef(trackSupabasePresence);
  trackSupabasePresenceRef.current = trackSupabasePresence;

  // Sync Supabase Presence whenever local voice/call state changes
  useEffect(() => {
    trackSupabasePresence();
  }, [callState?.status, callState?.peer.id, joinedVoiceGroupId, joinedGroupWithVideo, trackSupabasePresence]);

  // Background Keep-Alive for iOS Safari & Android Chrome + Browser Close Only Teardown
  useEffect(() => {
    const hasCall = Boolean(callState || joinedVoiceGroupId);
    if (!hasCall) {
      stopCallKeepAlive();
      return;
    }

    const activeGrp = joinedVoiceGroupId
      ? groupsRef.current.find((g) => g.id === joinedVoiceGroupId)
      : null;
    const title = callState
      ? callState.peer.username
      : activeGrp?.name || translateText('Qrup zəngi', langRef.current);
    const isVid = Boolean(callState?.isVideo || joinedGroupWithVideo);

    startCallKeepAlive(title, isVid, () => {
      if (callStateRef.current) {
        const pid = callStateRef.current.peer.id;
        sendRealtimeSignal({ type: 'call:end', targetUserId: pid });
        cleanupDirectCallRef.current();
      } else if (joinedVoiceGroupRef.current) {
        leaveGroupVoiceRef.current();
      }
    });
  }, [
    callState?.status,
    callState?.peer.id,
    callState?.isVideo,
    joinedVoiceGroupId,
    joinedGroupWithVideo,
    sendRealtimeSignal,
  ]);

  useEffect(() => {
    let unloadSent = false;
    let bgWatchdogId: number | null = null;
    let disconnectedSince: number | null = null;

    const maintainBackgroundCallAudio = () => {
      const activeDirect = callStateRef.current;
      const activeGroup = joinedVoiceGroupRef.current;
      if (!activeDirect && !activeGroup) return;

      ensureVoipAudioSession();
      resumeKeepAliveAudio();

      // Ensure outgoing microphone audio tracks remain live and enabled (unless user muted)
      if (activeDirect && localStreamRef.current) {
        for (const t of localStreamRef.current.getAudioTracks()) {
          if (t.enabled !== !activeDirect.muted) {
            t.enabled = !activeDirect.muted;
          }
        }
      }
      if (activeGroup && groupStreamRef.current) {
        const isMuted = groupMutedRef.current;
        for (const t of groupStreamRef.current.getAudioTracks()) {
          if (t.enabled !== !isMuted) {
            t.enabled = !isMuted;
          }
        }
      }

      // Ensure incoming audio stays unmuted and actively playing
      unlockRemoteAudio();

      // Recover WebRTC connection if ICE drops briefly in mobile background
      const pc = pcRef.current;
      if (pc && (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected')) {
        if (!disconnectedSince) disconnectedSince = Date.now();
        if (Date.now() - disconnectedSince > 2200 && pc.signalingState === 'stable') {
          disconnectedSince = Date.now();
          try {
            pc.restartIce();
          } catch {
            // Ignore
          }
        }
      } else {
        disconnectedSince = null;
      }
    };

    const stopWatchdog = () => {
      if (bgWatchdogId) {
        window.clearInterval(bgWatchdogId);
        bgWatchdogId = null;
      }
    };

    const handleVisibilityChange = () => {
      // NEVER terminate calls when tab goes hidden / user switches apps on iPhone or Android!
      const dev = getCallDeviceProfile();
      const isMobileDev = dev === 'iphone' || dev === 'android';

      if (document.visibilityState === 'hidden') {
        if (callStateRef.current || joinedVoiceGroupRef.current) {
          // Temporarily pause local camera video in mobile background so OS camera lock
          // does not freeze bidirectional RTP audio streams.
          if (isMobileDev) {
            localStreamRef.current?.getVideoTracks().forEach((t) => {
              t.enabled = false;
            });
            groupStreamRef.current?.getVideoTracks().forEach((t) => {
              t.enabled = false;
            });
          }

          maintainBackgroundCallAudio();
          window.setTimeout(maintainBackgroundCallAudio, 200);
          window.setTimeout(maintainBackgroundCallAudio, 750);

          if (!bgWatchdogId) {
            bgWatchdogId = window.setInterval(maintainBackgroundCallAudio, 1500);
          }
        }
        return;
      }

      if (document.visibilityState === 'visible') {
        stopWatchdog();
        disconnectedSince = null;

        // Restore camera capture state when returning to foreground
        if (callStateRef.current && localStreamRef.current) {
          const vidOff = callStateRef.current.videoOff;
          localStreamRef.current.getVideoTracks().forEach((t) => {
            t.enabled = !vidOff;
          });
        }
        if (joinedVoiceGroupRef.current && groupStreamRef.current) {
          const gVidOff = groupVideoOffRef.current;
          groupStreamRef.current.getVideoTracks().forEach((t) => {
            t.enabled = !gVidOff;
          });
        }

        ensureVoipAudioSession();
        resumeKeepAliveAudio();
        requestCallWakeLock();
        unlockRemoteAudio();

        if (
          pcRef.current &&
          (pcRef.current.connectionState === 'disconnected' ||
            pcRef.current.connectionState === 'failed') &&
          pcRef.current.signalingState === 'stable'
        ) {
          try {
            pcRef.current.restartIce();
          } catch {
            // Ignore
          }
        }

        if (realtimeModeRef.current === 'supabase' && supaChannelRef.current && !supaConnectedRef.current) {
          supaChannelRef.current.subscribe();
        }

        if (!callStateRef.current) {
          syncPendingIncomingCallsRef.current().catch(() => {});
        }
      }
    };

    const handleBrowserCloseOnly = (ev?: PageTransitionEvent) => {
      // On iOS Safari / Android Chrome, 'pagehide' fires on app-switch with persisted=true or visibility hidden.
      // We only send keepalive leave on beforeunload or non-persisted pagehide (actual tab/browser close).
      if (ev && ev.persisted) return;
      if (unloadSent) return;
      const directPeerId = callStateRef.current?.peer.id || null;
      const groupId = joinedVoiceGroupRef.current || null;
      if (!directPeerId && !groupId) return;
      unloadSent = true;

      if (directPeerId) {
        sendRealtimeSignal({ type: 'call:end', targetUserId: directPeerId });
      }
      if (groupId) {
        sendRealtimeSignal({ type: 'voice:group-leave', groupId });
      }
      try {
        fetch('/api/calls/leave', {
          method: 'POST',
          keepalive: true,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'RobloxChat',
          },
          body: JSON.stringify({ directPeerId, groupId }),
        }).catch(() => {});
      } catch {
        // Ignore
      }
    };

    const handleBeforeUnload = () => handleBrowserCloseOnly();

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBrowserCloseOnly);

    return () => {
      stopWatchdog();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBrowserCloseOnly);
      stopCallKeepAlive();
    };
  }, [sendRealtimeSignal, unlockRemoteAudio]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | null = null;
    let activeSupaChannel: RealtimeChannel | null = null;

    function connectWebSocket() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onmessage = async (ev) => {
        try {
          const data = JSON.parse(ev.data);
          await handleRealtimeEventRef.current(data);
        } catch {
          // Ignore invalid WS messages
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connectWebSocket, 1800);
        }
      };
    }

    async function initRealtime() {
      const cfg = await fetchRuntimeConfig();
      if (closed) return;

      if (cfg.realtimeMode === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey) {
        realtimeModeRef.current = 'supabase';
        const supabase = getBrowserSupabaseClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
        const channel = supabase.channel('roblox-chat-global', {
          config: {
            presence: { key: meRef.current.id },
            broadcast: { self: false },
          },
        });
        activeSupaChannel = channel;
        supaChannelRef.current = channel;

        channel
          .on('broadcast', { event: 'rc_event' }, ({ payload }) => {
            if (!payload) return;
            const targets: string[] | null | undefined = payload.targetUserIds;
            if (Array.isArray(targets) && !targets.includes(meRef.current.id)) {
              return;
            }
            if (payload.event) {
              handleRealtimeEventRef.current(payload.event).catch(() => {});
            }
          })
          .on('broadcast', { event: 'rc_signal' }, ({ payload }) => {
            if (payload) {
              handleRealtimeEventRef.current(payload).catch(() => {});
            }
          })
          .on('presence', { event: 'sync' }, () => {
            const state = channel.presenceState<{
              userId?: string;
              voiceGroupId?: string | null;
              voiceVideo?: boolean;
              voiceJoinedAt?: number | null;
              directCallPeerId?: string | null;
              directCallIsVideo?: boolean;
              directCallStartedAt?: number | null;
            }>();
            const onlineSet = new Set<string>();
            const voiceRoomsMap: Record<string, Set<string>> = {};
            const videoRoomsMap: Record<string, Set<string>> = {};
            const voiceStartMap: Record<string, number> = {};
            const directCallPairs = new Map<
              string,
              { userA: string; userB: string; isVideo: boolean; startedAt: number }
            >();

            for (const [key, entries] of Object.entries(state)) {
              for (const meta of entries) {
                const uid = meta.userId || key;
                if (!uid) continue;
                onlineSet.add(uid);
                if (meta.voiceGroupId) {
                  if (!voiceRoomsMap[meta.voiceGroupId]) voiceRoomsMap[meta.voiceGroupId] = new Set();
                  voiceRoomsMap[meta.voiceGroupId].add(uid);
                  if (meta.voiceVideo) {
                    if (!videoRoomsMap[meta.voiceGroupId]) {
                      videoRoomsMap[meta.voiceGroupId] = new Set();
                    }
                    videoRoomsMap[meta.voiceGroupId].add(uid);
                  }
                  const jAt = Number(meta.voiceJoinedAt || Date.now());
                  if (!voiceStartMap[meta.voiceGroupId] || jAt < voiceStartMap[meta.voiceGroupId]) {
                    voiceStartMap[meta.voiceGroupId] = jAt;
                  }
                }
                if (meta.directCallPeerId) {
                  const pairKey =
                    uid < meta.directCallPeerId
                      ? `${uid}:${meta.directCallPeerId}`
                      : `${meta.directCallPeerId}:${uid}`;
                  const existing = directCallPairs.get(pairKey);
                  const sAt = Number(meta.directCallStartedAt || Date.now());
                  if (!existing) {
                    directCallPairs.set(pairKey, {
                      userA: uid < meta.directCallPeerId ? uid : meta.directCallPeerId,
                      userB: uid < meta.directCallPeerId ? meta.directCallPeerId : uid,
                      isVideo: Boolean(meta.directCallIsVideo),
                      startedAt: sAt,
                    });
                  } else {
                    existing.isVideo = existing.isVideo || Boolean(meta.directCallIsVideo);
                    existing.startedAt = Math.min(existing.startedAt, sAt);
                  }
                }
              }
            }

            const prevOnline = onlineIdsRef.current;
            const wentOffline = prevOnline.filter((uid) => !onlineSet.has(uid));
            if (wentOffline.length > 0) {
              const nowTs = Date.now();
              setLastSeenByUser((prev) => {
                const next = { ...prev };
                for (const uid of wentOffline) {
                  next[uid] = nowTs;
                }
                return next;
              });
            }
            setOnlineIds(Array.from(onlineSet));
            const nextVoiceRooms: Record<string, string[]> = {};
            const nextVideoRooms: Record<string, string[]> = {};
            for (const [gid, set] of Object.entries(voiceRoomsMap)) {
              nextVoiceRooms[gid] = Array.from(set);
            }
            for (const [gid, set] of Object.entries(videoRoomsMap)) {
              nextVideoRooms[gid] = Array.from(set);
            }
            setGroupVoiceRooms(nextVoiceRooms);
            setGroupVideoUsers(nextVideoRooms);

            const adminCalls: AdminActiveCallRecord[] = [];
            for (const [pairKey, dc] of directCallPairs.entries()) {
              const fallbackUser = translateText('İstifadəçi', langRef.current);
              const uA = usersRef.current.find((u) => u.id === dc.userA)?.username || fallbackUser;
              const uB = usersRef.current.find((u) => u.id === dc.userB)?.username || fallbackUser;
              adminCalls.push({
                id: `dcall-${pairKey}`,
                kind: 'direct',
                roomLabel: `${uA} ↔ ${uB}`,
                isVideo: dc.isVideo,
                participantIds: [dc.userA, dc.userB],
                startedAt: dc.startedAt,
              });
            }
            for (const [gid, pIds] of Object.entries(nextVoiceRooms)) {
              if (pIds.length === 0) continue;
              const gName =
                groupsRef.current.find((g) => g.id === gid)?.name ||
                translateText('Qrup otağı', langRef.current);
              adminCalls.push({
                id: `gcall-${gid}`,
                kind: 'group',
                roomLabel: gName,
                groupId: gid,
                isVideo: (nextVideoRooms[gid] || []).length > 0,
                participantIds: pIds,
                startedAt: voiceStartMap[gid] || Date.now(),
              });
            }
            setSupaActiveCalls(adminCalls);

            const myGid = joinedVoiceGroupRef.current;
            if (myGid) {
              const pIds = nextVoiceRooms[myGid] || [];
              for (const [peerId, pc] of groupPeersRef.current.entries()) {
                if (!pIds.includes(peerId)) {
                  pc.close();
                  groupPeersRef.current.delete(peerId);
                  groupRemoteStreamsRef.current.delete(peerId);
                  groupPendingIceRef.current.delete(peerId);
                  const aud = groupAudiosRef.current.get(peerId);
                  if (aud) {
                    aud.srcObject = null;
                    aud.remove();
                    groupAudiosRef.current.delete(peerId);
                  }
                  setGroupRemoteStreams((prev) => {
                    const copy = { ...prev };
                    delete copy[peerId];
                    return copy;
                  });
                }
              }
              for (const peerId of pIds) {
                if (
                  peerId !== meRef.current.id &&
                  !groupPeersRef.current.has(peerId) &&
                  meRef.current.id < peerId
                ) {
                  getOrCreateGroupPeerRef.current(myGid, peerId, true);
                }
              }
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              supaConnectedRef.current = true;
              trackSupabasePresenceRef.current();
            } else if (status === 'CHANNEL_ERROR' || status === 'CLOSED') {
              supaConnectedRef.current = false;
            }
          });
      } else {
        realtimeModeRef.current = 'ws';
        connectWebSocket();
      }
    }

    initRealtime();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (activeSupaChannel) {
        supaConnectedRef.current = false;
        activeSupaChannel.unsubscribe();
        supaChannelRef.current = null;
      }
      cleanupDirectCallRef.current();
      leaveGroupVoiceRef.current();
    };
  }, []);

  // --- DIRECT CALL ACTIONS (VOICE & VIDEO) ---
  async function waitForRealtimeConnection(timeoutMs = 2000): Promise<boolean> {
    if (isRealtimeConnected()) return true;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => window.setTimeout(r, 120));
      if (isRealtimeConnected()) return true;
    }
    return isRealtimeConnected();
  }

  async function startDirectCall(targetUser: PublicUser, isVideo = false) {
    if (callState || callStateRef.current) return;
    // Prime Android Chrome MediaSession + iOS play-and-record AudioSession inside user tap gesture
    ensureVoipAudioSession();
    primeCallKeepAlive(targetUser.username, isVideo);
    unlockRemoteAudio();

    let stream: MediaStream;
    try {
      stream = await requestMediaStream({ audio: true, video: isVideo });
    } catch (firstErr: unknown) {
      if (isVideo) {
        try {
          stream = await requestMediaStream({ audio: true, video: false });
        } catch (audioErr: unknown) {
          stopCallKeepAlive();
          showToast(
            translateText('Mikrofon xətası', langRef.current),
            audioErr instanceof Error
              ? localizeServerMessage(audioErr.message, langRef.current)
              : translateText('Zəng üçün mikrofona qoşulmaq mümkün olmadı.', langRef.current),
          );
          return;
        }
      } else {
        stopCallKeepAlive();
        showToast(
          translateText('Mikrofon xətası', langRef.current),
          firstErr instanceof Error
            ? localizeServerMessage(firstErr.message, langRef.current)
            : translateText('Zəng üçün cihaza qoşulmaq mümkün olmadı.', langRef.current),
        );
        return;
      }
    }

    try {
      const ready = await waitForRealtimeConnection(2000);
      if (!ready) {
        stream.getTracks().forEach((t) => t.stop());
        showToast(
          translateText('Bağlantı gözlənilir', langRef.current),
          translateText('Canlı bağlantı aktiv deyil, bir az sonra yenidən cəhd edin.', langRef.current),
        );
        return;
      }

      const hasLocalVideo = stream.getVideoTracks().length > 0;
      localStreamRef.current = stream;
      setLocalCallStream(stream);
      const nextSession: ActiveCallSession = {
        status: 'outgoing',
        peer: targetUser,
        isVideo,
        muted: false,
        videoOff: isVideo && !hasLocalVideo,
        connectedAt: null,
      };
      callStateRef.current = nextSession;
      setCallState(nextSession);

      const pc = createPeerConnection(targetUser.id);
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
      if (isVideo && !hasLocalVideo) {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const localDesc = pc.localDescription;
      const sentOffer = localDesc
        ? { type: localDesc.type, sdp: localDesc.sdp }
        : { type: offer.type, sdp: offer.sdp };
      const sent = sendRealtimeSignal({
        type: 'call:offer',
        targetUserId: targetUser.id,
        isVideo,
        offer: sentOffer,
      });
      if (!sent) {
        throw new Error(
          translateText('Canlı bağlantı aktiv deyil, bir az sonra yenidən cəhd edin.', langRef.current),
        );
      }
      apiFetch('/api/calls/notify', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'direct',
          targetUserId: targetUser.id,
          isVideo,
          action: 'incoming',
          offer: sentOffer,
        }),
      }).catch(() => {});
    } catch (err: unknown) {
      cleanupDirectCall();
      showToast(
        translateText('Zəng xətası', langRef.current),
        err instanceof Error
          ? localizeServerMessage(err.message, langRef.current)
          : translateText('Zəng başladılarkən xəta baş verdi.', langRef.current),
      );
    }
  }

  async function acceptIncomingCall() {
    const pending = pendingOfferRef.current;
    const current = callStateRef.current || callState;
    if (!pending || !current) return;
    // Prime Android Chrome MediaSession + iOS play-and-record AudioSession inside user tap gesture
    ensureVoipAudioSession();
    primeCallKeepAlive(current.peer.username, pending.isVideo);
    unlockRemoteAudio();

    let stream: MediaStream;
    try {
      stream = await requestMediaStream({ audio: true, video: pending.isVideo });
    } catch (firstErr: unknown) {
      // If incoming call was video and camera wasn't available, allow answering with audio
      if (pending.isVideo) {
        try {
          stream = await requestMediaStream({ audio: true, video: false });
        } catch (audioErr: unknown) {
          rejectIncomingCall();
          showToast(
            translateText('Mikrofon xətası', langRef.current),
            audioErr instanceof Error
              ? localizeServerMessage(audioErr.message, langRef.current)
              : translateText('Mikrofona qoşulmaq mümkün olmadı.', langRef.current),
          );
          return;
        }
      } else {
        rejectIncomingCall();
        showToast(
          translateText('Mikrofon xətası', langRef.current),
          firstErr instanceof Error
            ? localizeServerMessage(firstErr.message, langRef.current)
            : translateText('Mikrofona qoşulmaq mümkün olmadı.', langRef.current),
        );
        return;
      }
    }

    try {
      await waitForRealtimeConnection(2500);
      localStreamRef.current = stream;
      setLocalCallStream(stream);
      const pc = createPeerConnection(pending.fromUserId);
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
      await pc.setRemoteDescription(new RTCSessionDescription(pending.offer));
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const localDesc = pc.localDescription;
      sendRealtimeSignal({
        type: 'call:answer',
        targetUserId: pending.fromUserId,
        isVideo: pending.isVideo,
        answer: localDesc
          ? { type: localDesc.type, sdp: localDesc.sdp }
          : { type: answer.type, sdp: answer.sdp },
      });
      apiFetch('/api/calls/notify', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'direct',
          targetUserId: pending.fromUserId,
          action: 'answered',
        }),
      }).catch(() => {});
      const connectedSession: ActiveCallSession = {
        ...current,
        status: 'connected',
        videoOff: stream.getVideoTracks().length === 0,
        connectedAt: Date.now(),
      };
      callStateRef.current = connectedSession;
      setCallState(connectedSession);
    } catch (err: unknown) {
      rejectIncomingCall();
      showToast(
        translateText('Zəng xətası', langRef.current),
        err instanceof Error
          ? localizeServerMessage(err.message, langRef.current)
          : translateText('Zəngə cavab vermək mümkün olmadı.', langRef.current),
      );
    }
  }
  acceptIncomingCallRef.current = acceptIncomingCall;

  function rejectIncomingCall() {
    const targetId = pendingOfferRef.current?.fromUserId || callStateRef.current?.peer.id;
    if (targetId) {
      sendRealtimeSignal({
        type: 'call:reject',
        targetUserId: targetId,
        reason: translateText('Rədd edildi', langRef.current),
      });
      apiFetch('/api/calls/notify', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'direct',
          targetUserId: targetId,
          action: 'ended',
        }),
      }).catch(() => {});
    }
    cleanupDirectCall();
  }

  function hangupCall() {
    const curCall = callStateRef.current;
    const targetId = curCall?.peer.id;
    if (targetId) {
      sendRealtimeSignal({ type: 'call:end', targetUserId: targetId });
      apiFetch('/api/calls/notify', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'direct',
          targetUserId: targetId,
          action: 'ended',
        }),
      }).catch(() => {});
    }
    cleanupDirectCall();
  }

  function toggleCallMute() {
    if (!localStreamRef.current || !callState) return;
    const nextMuted = !callState.muted;
    for (const track of localStreamRef.current.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setCallState({ ...callState, muted: nextMuted });
  }

  function toggleCallVideo() {
    if (!localStreamRef.current || !callState) return;
    const videoTracks = localStreamRef.current.getVideoTracks();
    if (videoTracks.length === 0) return;
    const nextOff = !callState.videoOff;
    for (const track of videoTracks) {
      track.enabled = !nextOff;
    }
    setCallState({ ...callState, videoOff: nextOff });
  }

  async function toggleGroupVoice(groupId: string, withVideo = false) {
    if (joinedVoiceGroupId === groupId) {
      leaveGroupVoice();
      return;
    }
    if (joinedVoiceGroupId) leaveGroupVoice();
    const grpTitle = groupsRef.current.find((g) => g.id === groupId)?.name || tr('Qrup zəngi');
    ensureVoipAudioSession();
    primeCallKeepAlive(grpTitle, withVideo);
    unlockRemoteAudio();

    let stream: MediaStream;
    try {
      stream = await requestMediaStream({ audio: true, video: withVideo });
    } catch (err: unknown) {
      if (withVideo) {
        try {
          stream = await requestMediaStream({ audio: true, video: false });
        } catch (audioErr: unknown) {
          stopCallKeepAlive();
          showToast(
            tr('Mikrofon xətası'),
            audioErr instanceof Error
              ? localizeServerMessage(audioErr.message, lang)
              : tr('Qrup zənginə qoşulmaq mümkün olmadı.'),
          );
          return;
        }
      } else {
        stopCallKeepAlive();
        showToast(
          tr('Mikrofon xətası'),
          err instanceof Error
            ? localizeServerMessage(err.message, lang)
            : tr('Qrup zənginə qoşulmaq mümkün olmadı.'),
        );
        return;
      }
    }

    const activeHasVideo = stream.getVideoTracks().length > 0;
    groupStreamRef.current = stream;
    voiceJoinedAtRef.current = Date.now();
    setGroupLocalStream(stream);
    setGroupMuted(false);
    setGroupVideoOff(!activeHasVideo);
    setJoinedGroupWithVideo(activeHasVideo);
    setGroupCallFullscreen(activeHasVideo);
    setJoinedVoiceGroupId(groupId);
    sendRealtimeSignal({ type: 'voice:group-join', groupId, isVideo: activeHasVideo });
    apiFetch('/api/calls/notify', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'group',
        groupId,
        isVideo: activeHasVideo,
        action: 'incoming',
      }),
    }).catch(() => {});

    if (realtimeModeRef.current === 'supabase') {
      const existingPeers = (groupVoiceRoomsRef.current[groupId] || []).filter(
        (id) => id !== me.id,
      );
      for (const peerId of existingPeers) {
        if (!groupPeersRef.current.has(peerId) && me.id < peerId) {
          getOrCreateGroupPeer(groupId, peerId, true);
        }
      }
    }
  }

  function toggleGroupMute() {
    if (!groupStreamRef.current) return;
    const next = !groupMuted;
    for (const track of groupStreamRef.current.getAudioTracks()) {
      track.enabled = !next;
    }
    setGroupMuted(next);
  }

  async function toggleGroupVideo() {
    const gid = joinedVoiceGroupRef.current;
    if (!gid || !groupStreamRef.current) return;
    const existingVidTracks = groupStreamRef.current.getVideoTracks();
    if (existingVidTracks.length > 0) {
      const nextOff = !groupVideoOff;
      for (const track of existingVidTracks) {
        track.enabled = !nextOff;
      }
      setGroupVideoOff(nextOff);
      setJoinedGroupWithVideo(!nextOff);
      sendRealtimeSignal({ type: 'voice:video-state', groupId: gid, hasVideo: !nextOff });
      trackSupabasePresence();
      return;
    }

    // Upgrade active audio-only group call with camera
    try {
      const camStream = await requestMediaStream({ audio: false, video: true });
      const vidTrack = camStream.getVideoTracks()[0];
      if (!vidTrack) return;
      groupStreamRef.current.addTrack(vidTrack);
      setGroupLocalStream(new MediaStream(groupStreamRef.current.getTracks()));
      for (const pc of groupPeersRef.current.values()) {
        pc.addTrack(vidTrack, groupStreamRef.current);
      }
      setGroupVideoOff(false);
      setJoinedGroupWithVideo(true);
      sendRealtimeSignal({ type: 'voice:video-state', groupId: gid, hasVideo: true });
      trackSupabasePresence();
    } catch (err: unknown) {
      showToast(
        tr('Kamera xətası'),
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Kamera açıla bilmədi.'),
      );
    }
  }

  function controlGroupCallParticipant(
    groupId: string,
    targetUserId: string,
    action: 'mute' | 'video-off',
  ) {
    if (me.role !== 'admin') return;
    apiFetch('/api/admin/calls/control', {
      method: 'POST',
      body: JSON.stringify({ targetUserId, action, kind: 'group', groupId }),
    })
      .then(() => {
        const uname = usersMap.get(targetUserId)?.username || tr('İstifadəçi');
        showToast(
          tr('Admin əməliyyatı'),
          tr(action === 'mute' ? '{name} üçün mikrofon bağlandı.' : '{name} üçün kamera bağlandı.', {
            name: uname,
          }),
        );
      })
      .catch(() => {});
  }

  function kickUserFromGroupCall(groupId: string, targetUserId: string) {
    if (me.role !== 'admin') return;
    if (realtimeModeRef.current === 'supabase') {
      apiFetch('/api/admin/calls/kick', {
        method: 'POST',
        body: JSON.stringify({ targetUserId, kind: 'group', groupId }),
      }).catch(() => {});
      return;
    }
    sendRealtimeSignal({ type: 'voice:admin-kick', groupId, targetUserId });
  }

  // --- MESSAGING & MEDIA ---
  function handleSelectReplyMessage(msg: ChatMessage) {
    const senderName =
      msg.senderId === me.id
        ? me.username
        : usersMap.get(msg.senderId)?.username || tr('İstifadəçi');
    const fallbackLabel =
      msg.type === 'image'
        ? tr('Şəkil')
        : msg.type === 'video'
          ? tr('Video')
          : msg.type === 'audio'
            ? tr('Səsli mesaj')
            : '';
    const rawText = (msg.content || '').trim() || fallbackLabel;
    const normalized = rawText.replace(/\s+/g, ' ');
    const snippet = Array.from(normalized).slice(0, 15).join('');
    setReplyingTo({
      messageId: msg.id,
      senderName,
      snippet,
    });
    window.setTimeout(() => textInputRef.current?.focus(), 40);
  }

  async function sendChatMessage(
    type: 'text' | 'image' | 'video' | 'audio',
    content: string,
    mediaUrl?: string,
  ) {
    const targetRoomKey = activeRoomKey;
    if (!targetRoomKey) return;
    const activeReply = replyingTo;
    setReplyingTo(null);

    const tempId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `temp-${crypto.randomUUID()}`
        : `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      clientTempId: tempId,
      roomKey: targetRoomKey,
      senderId: me.id,
      type,
      content,
      mediaUrl: mediaUrl || null,
      msgTheme: me.activeMsgTheme || 'none',
      createdAt: Date.now(),
      replyTo: activeReply || null,
    };

    setLastMessages((prev) => ({ ...prev, [targetRoomKey]: optimisticMsg }));
    setMessagesByRoom((prev) => ({
      ...prev,
      [targetRoomKey]: [...(prev[targetRoomKey] || []), optimisticMsg],
    }));

    try {
      const res = await apiFetch<{ message: ChatMessage; receipts?: RoomReceipts }>(
        '/api/chat/messages',
        {
          method: 'POST',
          body: JSON.stringify({
            roomKey: targetRoomKey,
            type,
            content,
            mediaUrl,
            replyTo: activeReply || undefined,
            clientTempId: tempId,
          }),
        },
      );
      seenRealtimeMsgIdsRef.current.add(res.message.id);
      setLastMessages((prev) => {
        const cur = prev[targetRoomKey];
        if (cur && cur.id !== tempId && cur.createdAt > res.message.createdAt) {
          return prev;
        }
        return { ...prev, [targetRoomKey]: res.message };
      });
      setMessagesByRoom((prev) => {
        const list = prev[targetRoomKey] || [];
        const hasReal = list.some((m) => m.id === res.message.id);
        if (hasReal) {
          return {
            ...prev,
            [targetRoomKey]: list.filter((m) => m.id !== tempId),
          };
        }
        if (list.some((m) => m.id === tempId)) {
          return {
            ...prev,
            [targetRoomKey]: list.map((m) => (m.id === tempId ? res.message : m)),
          };
        }
        return { ...prev, [targetRoomKey]: [...list, res.message] };
      });
      if (res.receipts) {
        setReceiptsByRoom((prev) => ({ ...prev, [targetRoomKey]: res.receipts! }));
      }
    } catch (err) {
      setMessagesByRoom((prev) => ({
        ...prev,
        [targetRoomKey]: (prev[targetRoomKey] || []).filter((m) => m.id !== tempId),
      }));
      setLastMessages((prev) => {
        if (prev[targetRoomKey]?.id !== tempId) return prev;
        const copy = { ...prev };
        delete copy[targetRoomKey];
        return copy;
      });
      throw err;
    }
  }

  // --- FRIENDS & USER GROUPS ---
  async function handleAddFriend(targetUser: PublicUser) {
    setFriendBusyId(targetUser.id);
    try {
      const res = await apiFetch<{ friendIds: string[] }>('/api/friends', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      setFriendIds(res.friendIds);
      setUsers((prev) =>
        prev.some((u) => u.id === targetUser.id) ? prev : [...prev, targetUser],
      );
      setFriendSearchResults((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, isFriend: true } : u)),
      );
      showToast(
        tr('Dostluğa əlavə edildi'),
        tr('{name} dost siyahınıza əlavə olundu.', { name: targetUser.username }),
      );
    } catch (err: unknown) {
      showToast(
        tr('Xəta'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Əlavə etmək mümkün olmadı'),
      );
    } finally {
      setFriendBusyId(null);
    }
  }

  async function handleRemoveFriend(targetUser: PublicUser) {
    setFriendBusyId(targetUser.id);
    try {
      const res = await apiFetch<{ friendIds: string[] }>(
        `/api/friends/${encodeURIComponent(targetUser.id)}`,
        { method: 'DELETE' },
      );
      setFriendIds(res.friendIds);
      setFriendSearchResults((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, isFriend: false } : u)),
      );
      showToast(
        tr('Dostluqdan çıxarıldı'),
        tr('{name} dost siyahınızdan silindi.', { name: targetUser.username }),
      );
    } catch (err: unknown) {
      showToast(
        tr('Xəta'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Silmək mümkün olmadı'),
      );
    } finally {
      setFriendBusyId(null);
    }
  }

  function openAddFriendModal() {
    setShowPlusMenu(false);
    setFriendSearchQuery('');
    setFriendSearchResults([]);
    setShowAddFriendModal(true);
  }

  function openCreateGroupModal() {
    setShowPlusMenu(false);
    setGroupEditorError('');
    setGroupEditorName('');
    setGroupEditorAvatar(ASSETS.defaultGroup);
    setGroupEditorMemberSearch('');
    const adminIds = users
      .filter((u) => u.role === 'admin' || u.id === me.id)
      .map((u) => u.id);
    setGroupEditorMembers(Array.from(new Set([me.id, ...adminIds])));
    setGroupEditorModal({ mode: 'create' });
  }

  function openEditGroupModal(grp: GroupChat) {
    if (grp.createdBy !== me.id) return;
    setGroupEditorError('');
    setGroupEditorName(grp.name);
    setGroupEditorAvatar(grp.avatarUrl || ASSETS.defaultGroup);
    setGroupEditorMemberSearch('');
    setGroupEditorMembers(
      grp.memberIds.includes(me.id) ? grp.memberIds : [me.id, ...grp.memberIds],
    );
    setGroupEditorModal({ mode: 'edit', groupId: grp.id });
  }

  async function handleSaveUserGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupEditorModal) return;
    const cleanName = groupEditorName.trim();
    if (!cleanName) {
      setGroupEditorError(tr('Qrup adı yazın.'));
      return;
    }
    setGroupEditorSaving(true);
    setGroupEditorError('');
    try {
      const members = Array.from(new Set([me.id, ...groupEditorMembers]));
      if (groupEditorModal.mode === 'create') {
        const res = await apiFetch<{ group: GroupChat }>('/api/groups', {
          method: 'POST',
          body: JSON.stringify({
            name: cleanName,
            avatarUrl: groupEditorAvatar,
            memberIds: members,
          }),
        });
        setGroups((prev) =>
          prev.some((g) => g.id === res.group.id) ? prev : [res.group, ...prev],
        );
        setActiveTarget({ kind: 'group', groupId: res.group.id });
        setMobileSidebarOpen(false);
        setGroupEditorModal(null);
        showToast(tr('Qrup yaradıldı'), tr('{name} qrupu açıldı.', { name: res.group.name }));
      } else if (groupEditorModal.groupId) {
        const res = await apiFetch<{ group: GroupChat }>(
          `/api/groups/${encodeURIComponent(groupEditorModal.groupId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              name: cleanName,
              avatarUrl: groupEditorAvatar,
              memberIds: members,
            }),
          },
        );
        setGroups((prev) => prev.map((g) => (g.id === res.group.id ? res.group : g)));
        setGroupEditorModal(null);
        showToast(
          tr('Qrup yeniləndi'),
          tr('{name} dəyişiklikləri saxlanıldı.', { name: res.group.name }),
        );
      }
    } catch (err: unknown) {
      setGroupEditorError(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Qrup yadda saxlanılmadı'),
      );
    } finally {
      setGroupEditorSaving(false);
    }
  }

  async function handleDeleteUserGroup(groupId: string) {
    setGroupEditorSaving(true);
    setGroupEditorError('');
    try {
      await apiFetch(`/api/groups/${encodeURIComponent(groupId)}`, {
        method: 'DELETE',
      });
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      setActiveTarget((cur) =>
        cur?.kind === 'group' && cur.groupId === groupId ? null : cur,
      );
      setGroupEditorModal(null);
      setShowGroupMembersModal(false);
      showToast(tr('Qrup silindi'), tr('Qrup uğurla silindi.'));
    } catch (err: unknown) {
      setGroupEditorError(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Qrup silinmədi'),
      );
    } finally {
      setGroupEditorSaving(false);
    }
  }

  async function handleDeleteMessage(messageId: string) {
    try {
      const res = await apiFetch<{
        ok: boolean;
        messageId: string;
        roomKey: string;
        nextLastMessage: ChatMessage | null;
      }>(`/api/chat/messages/${encodeURIComponent(messageId)}`, {
        method: 'DELETE',
      });
      setMessagesByRoom((prev) => ({
        ...prev,
        [res.roomKey]: (prev[res.roomKey] || []).filter((m) => m.id !== res.messageId),
      }));
      setLastMessages((prev) => {
        const copy = { ...prev };
        if (res.nextLastMessage) copy[res.roomKey] = res.nextLastMessage;
        else delete copy[res.roomKey];
        return copy;
      });
    } catch (err: unknown) {
      showToast(
        tr('Silinmədi'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Mesaj silinə bilmədi.'),
      );
    }
  }

  function insertEmoji(emoji: string) {
    const el = textInputRef.current;
    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = textInput.slice(0, start) + emoji + textInput.slice(end);
      handleTyping(next);
      window.requestAnimationFrame(() => {
        el.focus();
        const pos = start + emoji.length;
        try {
          el.setSelectionRange(pos, pos);
        } catch {
          // Ignore selection errors
        }
      });
    } else {
      handleTyping(textInput + emoji);
    }
  }

  function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean || !activeRoomKey) return;
    setShowEmojiPicker(false);
    setTextInput('');
    try {
      sendRealtimeSignal({ type: 'chat:typing', roomKey: activeRoomKey, isTyping: false });
    } catch {
      // Ignore typing notification failure
    }
    sendChatMessage('text', clean).catch((err: unknown) => {
      setTextInput((cur) => (cur ? cur : clean));
      showToast(
        tr('Mesaj göndərilmədi'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Mesaj göndərilərkən xəta baş verdi.'),
      );
    });
  }

  function handleTyping(val: string) {
    setTextInput(val);
    if (!activeRoomKey || !isRealtimeConnected()) return;
    try {
      sendRealtimeSignal({
        type: 'chat:typing',
        roomKey: activeRoomKey,
        isTyping: val.length > 0,
      });
    } catch {
      // Ignore
    }
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      if (isRealtimeConnected()) {
        try {
          sendRealtimeSignal({
            type: 'chat:typing',
            roomKey: activeRoomKey,
            isTyping: false,
          });
        } catch {
          // Ignore
        }
      }
    }, 1800);
  }

  async function handleGalleryPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeRoomKey) return;
    setUploadingMedia(true);
    try {
      const uploaded = await uploadMediaFile(file);
      const msgType = uploaded.mediaType === 'video' ? 'video' : 'image';
      await sendChatMessage(msgType, '', uploaded.url);
    } catch (err: unknown) {
      showToast(
        tr('Yükləmə xətası'),
        err instanceof Error ? localizeServerMessage(err.message, lang) : tr('Fayl göndərilmədi'),
      );
    } finally {
      setUploadingMedia(false);
    }
  }

  async function startVoiceNote() {
    if (recordingAudio || !activeRoomKey) return;
    let stream: MediaStream;
    try {
      stream = await requestMediaStream({ audio: true });
    } catch (err: unknown) {
      showToast(
        tr('Mikrofon xətası'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Səsli mesaj yazmaq üçün mikrofona qoşulmaq alınmadı.'),
      );
      return;
    }

    try {
      const ctrl = await startUniversalVoiceRecorder(stream);
      voiceControllerRef.current = ctrl;
      setRecordingAudio(true);
      setAudioSeconds(0);
      if (audioTimerRef.current) window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = window.setInterval(() => {
        setAudioSeconds((s) => s + 1);
      }, 1000);
    } catch (err: unknown) {
      stream.getTracks().forEach((t) => t.stop());
      showToast(
        tr('Səs yazma xətası'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Brauzer səs yazmanı başlatmaqda çətinlik çəkdi.'),
      );
    }
  }

  async function stopAndSendVoiceNote() {
    if (audioTimerRef.current) {
      window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    const ctrl = voiceControllerRef.current;
    voiceControllerRef.current = null;
    setRecordingAudio(false);
    setAudioSeconds(0);
    if (!ctrl) return;

    setUploadingMedia(true);
    try {
      const result = await ctrl.stop();
      if (!result || result.blob.size < 64) {
        showToast(
          tr('Səs yazılmadı'),
          tr('Səsli mesaj çox qısa oldu və ya səs siqnalı gəlmədi.'),
        );
        return;
      }
      const uploaded = await uploadMediaFile(result.blob, result.filename);
      await sendChatMessage('audio', '', uploaded.url);
    } catch (err: unknown) {
      showToast(
        tr('Səsli mesaj xətası'),
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Səsli mesaj göndərilə bilmədi.'),
      );
    } finally {
      setUploadingMedia(false);
    }
  }

  function cancelVoiceNote() {
    if (audioTimerRef.current) {
      window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    const ctrl = voiceControllerRef.current;
    voiceControllerRef.current = null;
    if (ctrl) ctrl.cancel();
    setRecordingAudio(false);
    setAudioSeconds(0);
  }

  async function toggleQuickTheme() {
    const next = me.themeMode === 'dark' ? 'light' : 'dark';
    const res = await apiFetch<{ user: UserMe }>('/api/profile/update', {
      method: 'POST',
      body: JSON.stringify({ themeMode: next }),
    }).catch(() => null);
    if (res?.user) {
      setMe(res.user);
      onMeChange(res.user);
    }
  }

  async function markNotifsRead() {
    if (me.isGuest) return;
    setShowNotifs((v) => !v);
    if (notifications.some((n) => !n.isRead)) {
      await apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => {});
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  }

  async function handleEnablePushFromWorkspace() {
    if (pushStatus === 'ios-needs-install') {
      setShowIosGuideModal(true);
      return;
    }
    setEnablingPush(true);
    const res = await requestAndEnablePush();
    setPushStatus(res.status);
    setEnablingPush(false);
    if (res.ok) {
      showToast(
        tr('Bildirişlər aktivdir'),
        tr('Yeni mesaj və zənglər telefonunuza göndəriləcək.'),
      );
    } else if (res.error) {
      showToast(tr('Telefon bildirişi'), localizeServerMessage(res.error, lang));
    }
  }

  async function handleLogout() {
    cleanupDirectCall();
    leaveGroupVoice();
    sessionStorage.removeItem('rc_tab_alive');
    sessionStorage.removeItem(TEMP_PASSWORD_STORAGE_KEY);
    await signOutGoogle().catch(() => {});
    if (!me.isGuest) {
      await unsubscribeCurrentDevicePush().catch(() => {});
    }
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    onLoggedOut();
  }

  // Debounced search for "İstifadəçi əlavə et" modal
  useEffect(() => {
    if (!showAddFriendModal) return;
    const q = friendSearchQuery.trim();
    if (!q) {
      setFriendSearchResults([]);
      setFriendSearchLoading(false);
      return;
    }
    let active = true;
    setFriendSearchLoading(true);
    const timer = window.setTimeout(() => {
      apiFetch<{ users: Array<PublicUser & { isFriend: boolean }> }>(
        `/api/users/search?q=${encodeURIComponent(q)}`,
      )
        .then((res) => {
          if (active) setFriendSearchResults(res.users || []);
        })
        .catch(() => {
          if (active) setFriendSearchResults([]);
        })
        .finally(() => {
          if (active) setFriendSearchLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showAddFriendModal, friendSearchQuery]);

  const friendSet = useMemo(() => new Set(friendIds), [friendIds]);

  const otherUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (u.id === me.id) return false;
      const rKey = makeDmRoomKey(me.id, u.id);
      const hasChatHistory =
        Boolean(lastMessages[rKey]) ||
        (unreadByRoom[rKey] || 0) > 0 ||
        (activeTarget?.kind === 'dm' && activeTarget.userId === u.id);
      const visibleInList = friendSet.has(u.id) || hasChatHistory;
      if (!visibleInList) return false;
      return !q || u.username.toLowerCase().includes(q);
    });
  }, [users, me.id, searchQuery, friendSet, lastMessages, unreadByRoom, activeTarget]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => !q || g.name.toLowerCase().includes(q));
  }, [groups, searchQuery]);

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const activeDmUser =
    activeTarget?.kind === 'dm' ? usersMap.get(activeTarget.userId) : undefined;
  const activeGroup =
    activeTarget?.kind === 'group'
      ? groups.find((g) => g.id === activeTarget.groupId)
      : undefined;
  const activeMessages = activeRoomKey ? messagesByRoom[activeRoomKey] || [] : [];

  return (
    <div className="flex h-dvh max-h-dvh w-full max-w-full flex-col overflow-hidden bg-[#F6F7FB] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Hidden audio element for 1-on-1 WebRTC voice/video call */}
      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
        onPause={() => {
          if (callStateRef.current && remoteAudioRef.current?.srcObject) {
            remoteAudioRef.current.play().catch(() => {});
          }
        }}
      />

      {/* Top Navigation Bar (Safe-area solid header + clean mobile 2-row mode switcher) */}
      <header className="relative z-40 shrink-0 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)] dark:border-slate-800 dark:bg-[#131A26]">
        <div className="flex h-12 sm:h-16 items-center justify-between gap-3 px-2.5 sm:px-6">
          {/* Zone 1: Brand Title + Desktop Mode Switch */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {workspaceMode === 'chat' && (
              <button
                type="button"
                onClick={() => setMobileSidebarOpen((v) => !v)}
                className="rounded-xl p-1.5 sm:p-2 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 shrink-0"
                aria-label={tr('Menyu')}
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            <img
              src={ASSETS.logo}
              alt="WChat"
              referrerPolicy="no-referrer"
              className="h-9 sm:h-11 w-9 sm:w-11 object-contain shrink-0"
            />
            <span className="sr-only">WChat</span>

            {/* Desktop Söhbət / WScroll Mode Toggle */}
            <div className="hidden sm:flex items-center rounded-xl bg-slate-100 p-0.5 dark:bg-slate-900 shrink-0">
              <button
                type="button"
                onClick={() => setWorkspaceMode('chat')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  workspaceMode === 'chat'
                    ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-800 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                <span>{t.chatsTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('roscroll')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  workspaceMode === 'roscroll'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Clapperboard className="h-3.5 w-3.5 shrink-0" />
                <span>{t.scrollTab}</span>
              </button>
            </div>
          </div>

          {/* Zone 2: Concise single-line navigation links (lg+ full label so it never collides with WScroll) */}
          <nav className="hidden lg:flex mobile-compact-hide items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 shrink-0">
            <button
              type="button"
              onClick={toggleQuickTheme}
              className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              {me.themeMode === 'dark' ? <Sun className="h-4 w-4 text-amber-400 shrink-0" /> : <Moon className="h-4 w-4 text-blue-600 shrink-0" />}
              <span>{me.themeMode === 'dark' ? t.lightMode : t.darkMode}</span>
            </button>
          </nav>

          {/* Zone 3: Actions (Compact Theme Icon on <lg + Language + NOVA + Profile + Notifications + Admin İDARƏ + Logout) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleQuickTheme}
              aria-label={me.themeMode === 'dark' ? t.lightMode : t.darkMode}
              title={me.themeMode === 'dark' ? t.lightMode : t.darkMode}
              className="flex lg:hidden h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 shrink-0"
            >
              {me.themeMode === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-blue-600" />}
            </button>
            <LanguageSwitcher compact className="hidden sm:inline-block shrink-0" />
            {!me.isGuest && (
              <button
                type="button"
                onClick={() => {
                  setProfileInitialSection('nova');
                  setShowProfile(true);
                }}
                aria-label={tr('NOVA Balansı')}
                title={tr('NOVA Balansım və Mağaza')}
                className="inline-flex h-8 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-gradient-to-r from-amber-500/12 via-violet-500/10 to-cyan-500/12 px-2 sm:px-2.5 text-xs font-extrabold text-amber-700 shadow-sm transition hover:brightness-105 dark:border-amber-400/35 dark:text-amber-300 whitespace-nowrap shrink-0"
              >
                <NovaIcon sizeClass="h-4 w-4 shrink-0" />
                <span className="font-mono-num">{me.novaBalance ?? 0}</span>
                <span className="hidden lg:inline text-[10px] tracking-wide opacity-85">NOVA</span>
              </button>
            )}
            <button
              type="button"
              data-tour="profile-btn"
              onClick={() => {
                setProfileInitialSection(undefined);
                setShowProfile(true);
              }}
              aria-label={t.profileBtn}
              title={t.profileBtn}
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 lg:w-auto items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-0 lg:px-3 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <User className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="hidden lg:inline mobile-compact-hide">{t.profileBtn}</span>
            </button>
            {me.isGuest ? (
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent('rc-open-device-onboarding', { detail: { step: 3 } }))
                }
                aria-label={tr('Ana Ekrana Əlavə Et')}
                title={tr('Ana Ekrana Əlavə Et')}
                className="inline-flex h-8 w-8 sm:h-9 sm:w-9 lg:w-auto items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-0 lg:px-3 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 whitespace-nowrap shrink-0"
              >
                <PlusSquare className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">{tr('Ana Ekrana Əlavə Et')}</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={markNotifsRead}
                  aria-label={t.notificationsTitle}
                  className="relative flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {unreadNotifCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {showNotifs && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      className="fixed right-3 top-[calc(env(safe-area-inset-top)+3.25rem)] sm:absolute sm:right-0 sm:top-auto mt-1 sm:mt-2 w-[calc(100vw-1.5rem)] max-w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-[#131A26] z-50"
                    >
                      <div className="mb-2 flex items-center justify-between px-1">
                        <span className="text-xs font-bold">{t.notificationsTitle}</span>
                        <button
                          type="button"
                          onClick={() => setShowNotifs(false)}
                          className="text-xs text-slate-400 hover:text-slate-700"
                        >
                          {t.closeLabel}
                        </button>
                      </div>
                      <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900/90">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {tr('Telefon bildirişləri')}
                          </span>
                          {pushStatus === 'granted' ? (
                            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              {tr('Aktiv')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={enablingPush}
                              onClick={handleEnablePushFromWorkspace}
                              className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              {pushStatus === 'ios-needs-install'
                                ? tr('iPhone təlimatı')
                                : enablingPush
                                  ? tr('Gözləyin...')
                                  : tr('Aktiv et')}
                            </button>
                          )}
                        </div>
                        {canInstall && !isInstalled && (
                          <button
                            type="button"
                            onClick={() => promptInstall()}
                            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {tr('Tətbiqi telefona yüklə')}
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 space-y-2 overflow-y-auto overscroll-contain">
                        {notifications.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-400">
                            {tr('Yeni bildiriş yoxdur')}
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-xl border p-2.5 text-xs ${
                                n.type === 'announcement'
                                  ? 'border-amber-300/70 bg-amber-50/80 dark:border-amber-500/35 dark:bg-amber-950/25'
                                  : 'border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/70'
                              }`}
                            >
                              <div className="font-bold text-slate-900 dark:text-white">
                                {localizeServerMessage(n.title, lang)}
                              </div>
                              <div className="mt-0.5 whitespace-pre-wrap text-slate-600 dark:text-slate-300">
                                {localizeServerMessage(n.body, lang)}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-400 font-mono-num">
                                {formatTime(n.createdAt)}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {me.role === 'admin' && (
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={() => {
                  setShowAdmin(true);
                  setAdminPendingCount(0);
                }}
                className="relative hidden lg:inline-flex h-8 sm:h-auto items-center gap-1 sm:gap-1.5 rounded-xl bg-blue-600 px-2.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs font-bold text-white shadow-sm hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Shield className="h-3.5 w-3.5" />
                {tr('İDARƏ')}
                {adminPendingCount > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-extrabold text-slate-950">
                    {adminPendingCount}
                  </span>
                )}
              </motion.button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title={t.logoutBtn}
              aria-label={t.logoutBtn}
              className="hidden lg:inline-flex lg:h-9 lg:w-auto items-center justify-center gap-1.5 rounded-xl border border-slate-200 lg:px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden lg:inline mobile-compact-hide">{t.logoutBtn}</span>
            </button>
          </div>
        </div>

        {/* Mobile Dedicated 2nd Row Switcher: Söhbət / WScroll */}
        <div className="grid sm:hidden grid-cols-2 gap-1.5 px-2.5 pb-2">
          <button
            type="button"
            onClick={() => setWorkspaceMode('chat')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-bold transition-colors ${
              workspaceMode === 'chat'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{t.chatsTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceMode('roscroll')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-bold transition-colors ${
              workspaceMode === 'roscroll'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <Clapperboard className="h-3.5 w-3.5" />
            <span>{t.scrollTab}</span>
          </button>
        </div>
      </header>

      {/* Global MV_TOFİQ Broadcast Announcement (Duyuru) Banner */}
      <AnimatePresence>
        {activeAnnouncement && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="relative z-30 flex shrink-0 items-start justify-between gap-3 border-b border-amber-300/80 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 px-3 py-2.5 text-xs shadow-xs dark:border-amber-500/30 dark:from-amber-950/50 dark:via-slate-900 dark:to-amber-950/40 sm:px-6"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-xs">
                <Megaphone className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-extrabold text-amber-950 dark:text-amber-300">
                  {localizeServerMessage(activeAnnouncement.title, lang)}
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-800 dark:text-slate-100">
                  {localizeServerMessage(activeAnnouncement.body, lang)}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label={tr('Duyurunu bağla')}
              onClick={() => {
                markDismissedAnnouncement(activeAnnouncement.id);
                setActiveAnnouncement(null);
              }}
              className="rounded-lg p-1 text-amber-800/70 hover:bg-amber-200/60 hover:text-amber-950 dark:text-amber-300/70 dark:hover:bg-amber-900/40 dark:hover:text-amber-100"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live WebRTC Voice & Video Call Bar (docked cleanly below header) */}
      <CallOverlay
        call={callState}
        localStream={localCallStream}
        remoteStream={remoteCallStream}
        audioBlocked={audioBlocked}
        onUnlockAudio={unlockRemoteAudio}
        onAccept={acceptIncomingCall}
        onReject={rejectIncomingCall}
        onHangup={hangupCall}
        onToggleMute={toggleCallMute}
        onToggleVideo={toggleCallVideo}
      />

      {/* RoScroll Vertical Video Stage */}
      {workspaceMode === 'roscroll' && (
        <RoScrollView currentChatUser={me} refreshTrigger={roscrollRefreshTrigger} />
      )}

      {/* Main Workspace Split (kept mounted with CSS hidden while browsing RoScroll so active calls stay alive) */}
      <div
        className={
          workspaceMode === 'chat'
            ? 'relative flex min-h-0 flex-1 overflow-hidden'
            : 'hidden'
        }
      >
        {mobileSidebarOpen && (
          <div
            onClick={() => setMobileSidebarOpen(false)}
            className="absolute inset-0 z-20 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          />
        )}
        {/* Sidebar */}
        <aside
          className={`${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } absolute inset-y-0 left-0 z-30 lg:z-10 flex w-[min(19rem,84vw)] lg:w-76 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:inset-y-0 dark:border-slate-800 dark:bg-[#131A26]`}
        >
          {/* Search & + Action Menu (Qrup yarat / İstifadəçi əlavə et) */}
          <div className="relative p-3.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('Dost və ya qrup axtar...')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-base sm:text-xs outline-none focus:border-blue-600 dark:border-slate-700/80 dark:bg-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowPlusMenu((v) => !v)}
                title={tr('Yeni qrup yarat və ya istifadəçi əlavə et')}
                aria-label={tr('Əlavə et')}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                  showPlusMenu
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <AnimatePresence>
              {showPlusMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  className="absolute right-3.5 top-14 z-30 w-52 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#131A26]"
                >
                  <button
                    type="button"
                    onClick={openCreateGroupModal}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <Users className="h-4 w-4 text-blue-500" />
                    <span>{tr('Qrup yarat')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddFriendModal}
                    className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-emerald-700 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <UserPlus className="h-4 w-4 text-emerald-500" />
                    <span>{tr('İstifadəçi əlavə et')}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-5">
            {/* Groups */}
            <div>
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold text-slate-400">
                  {tr('Qruplar ({count})', { count: filteredGroups.length })}
                </span>
              </div>
              {filteredGroups.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-slate-400">
                  {me.role === 'admin'
                    ? tr('İDARƏ bölməsindən qrup yarada bilərsiniz.')
                    : tr('Hələ heç bir qrupa əlavə edilməmisiniz.')}
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredGroups.map((g) => {
                    const isSelected =
                      activeTarget?.kind === 'group' && activeTarget.groupId === g.id;
                    const last = lastMessages[`group:${g.id}`];
                    const voiceUsers = groupVoiceRooms[g.id] || [];
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setActiveTarget({ kind: 'group', groupId: g.id });
                          setMobileSidebarOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all ${
                          isSelected
                            ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Avatar src={g.avatarUrl} name={g.name} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-bold">{g.name}</span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {voiceUsers.length > 0 && (
                                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-500">
                                  <Volume2 className="h-3 w-3" />
                                  {voiceUsers.length}
                                </span>
                              )}
                              {(unreadByRoom[`group:${g.id}`] || 0) > 0 && (
                                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white shadow-sm font-mono-num">
                                  {unreadByRoom[`group:${g.id}`]}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {last
                              ? last.type === 'text'
                                ? last.content
                                : last.type === 'image'
                                  ? tr('Şəkil')
                                  : last.type === 'video'
                                    ? tr('Video')
                                    : tr('Səsli mesaj')
                              : tr('{count} üzv', { count: g.memberIds.length })}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Direct Message Users (Friends & Active Conversations) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold text-slate-400">
                <span>{tr('Dostlar ({count})', { count: otherUsers.length })}</span>
                <button
                  type="button"
                  onClick={openAddFriendModal}
                  className="text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                >
                  + {tr('Əlavə et')}
                </button>
              </div>
              {otherUsers.length === 0 ? (
                <div className="px-2 py-2 text-[11px] text-slate-400">
                  {tr('Hələ dostluqda istifadəçi yoxdur. Yuxarıdakı + düyməsindən istifadəçi adı ilə əlavə edin.')}
                </div>
              ) : (
                <div className="space-y-1">
                  {otherUsers.map((u) => {
                    const isSelected =
                      activeTarget?.kind === 'dm' && activeTarget.userId === u.id;
                    const isOnline = onlineIds.includes(u.id);
                    const isFriend = friendSet.has(u.id);
                    const rKey = makeDmRoomKey(me.id, u.id);
                    const last = lastMessages[rKey];
                    const unreadCount = unreadByRoom[rKey] || 0;
                    const lastSeenTs = lastSeenByUser[u.id] ?? u.lastSeenAt ?? null;
                    return (
                      <div
                        key={u.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setActiveTarget({ kind: 'dm', userId: u.id });
                          setMobileSidebarOpen(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setActiveTarget({ kind: 'dm', userId: u.id });
                            setMobileSidebarOpen(false);
                          }
                        }}
                        className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all ${
                          isSelected
                            ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <Avatar
                          src={u.avatarUrl}
                          name={u.username}
                          size="md"
                          online={isOnline}
                          borderId={u.activeAvatarBorder}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex min-w-0 items-center gap-1 truncate text-xs font-bold">
                              <span className="truncate">{u.username}</span>
                              <VerifiedBadges
                                badges={u.badges}
                                username={u.username}
                                userId={u.id}
                                isPlus={u.isPlus}
                                plusTier={u.plusTier}
                              />
                              {!isFriend && (
                                <button
                                  type="button"
                                  disabled={friendBusyId === u.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAddFriend(u);
                                  }}
                                  className="ml-1 shrink-0 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  {tr('Əlavə et')}
                                </button>
                              )}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {last && (
                                <span className="text-[10px] text-slate-400 font-mono-num">
                                  {formatTime(last.createdAt)}
                                </span>
                              )}
                              {unreadCount > 0 && (
                                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white shadow-sm font-mono-num">
                                  {unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {last
                              ? last.type === 'text'
                                ? last.content
                                : last.type === 'image'
                                  ? tr('Şəkil göndərdi')
                                  : last.type === 'video'
                                    ? tr('Video göndərdi')
                                    : tr('Səsli mesaj')
                              : isOnline
                                ? tr('Onlayn')
                                : formatLastSeen(lastSeenTs)}
                          </div>
                          {last && (
                            <div
                              className={`truncate text-[10px] ${
                                isOnline
                                  ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {isOnline ? tr('Onlayn') : formatLastSeen(lastSeenTs)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bottom User Card */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70"
            >
              <Avatar
                src={me.avatarUrl}
                name={me.username}
                size="sm"
                online={true}
                borderId={me.activeAvatarBorder}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1 truncate text-xs font-bold">
                  <span className="truncate">{me.username}</span>
                  <VerifiedBadges
                    badges={me.badges}
                    username={me.username}
                    userId={me.id}
                    isPlus={me.isPlus}
                    plusTier={me.plusTier}
                  />
                </div>
                <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {me.isGuest
                    ? tr('Tək istifadəlik hesab')
                    : (() => {
                        const activeTheme = MSG_THEME_CATALOG.find((th) => th.id === me.activeMsgTheme);
                        return activeTheme
                          ? tr('{label} aktiv', { label: tr(activeTheme.label) })
                          : tr('Profil və ayarlar');
                      })()}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setShowProfile(true)}
              title={tr('Profil ayarları')}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </aside>

        {/* Main Stage (isolated stacking context so animated message overlays never bleed over sidebar) */}
        <main className="relative z-0 isolate flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden bg-[#F6F7FB] dark:bg-[#0B0F17]">
          {!activeTarget ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-[#131A26]">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                  <MessageSquare className="h-7 w-7" />
                </div>
                <h2 className="mt-4 font-display text-lg font-bold">
                  {tr('WChat-a xoş gəldiniz')}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {tr('Yazışmaq və ya səsli zəng etmək üçün sol siyahıdan istifadəçi və ya qrup seçin.')}
                </p>
                {me.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setShowAdmin(true)}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Shield className="h-4 w-4" />
                    {tr('İDARƏ bölməsini aç')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-0 min-w-0 flex-col">
              {/* Chat Header */}
              <div className="flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5 sm:py-3.5 dark:border-slate-800 dark:bg-[#131A26]">
                {activeTarget.kind === 'dm' && activeDmUser && (
                  <>
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setInspectedUser(activeDmUser)}
                        title={tr('Profil məlumatlarına bax')}
                        className="flex items-center gap-2.5 sm:gap-3 min-w-0 rounded-xl p-1 -m-1 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/70"
                      >
                        <Avatar
                          src={activeDmUser.avatarUrl}
                          name={activeDmUser.username}
                          size="md"
                          online={onlineIds.includes(activeDmUser.id)}
                          borderId={activeDmUser.activeAvatarBorder}
                        />
                        <div className="min-w-0">
                          <h2 className="flex items-center gap-1 truncate font-display text-sm font-bold">
                            <span className="truncate">{activeDmUser.username}</span>
                            <VerifiedBadges
                              badges={activeDmUser.badges}
                              username={activeDmUser.username}
                              userId={activeDmUser.id}
                              isPlus={activeDmUser.isPlus}
                              plusTier={activeDmUser.plusTier}
                            />
                          </h2>
                          <p className="truncate text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                            {activeRoomKey && typingByRoom[activeRoomKey]
                              ? tr('{name} yazır...', { name: typingByRoom[activeRoomKey] })
                              : onlineIds.includes(activeDmUser.id)
                                ? tr('Onlayn · Canlı söhbət')
                                : formatLastSeen(
                                    lastSeenByUser[activeDmUser.id] ?? activeDmUser.lastSeenAt,
                                  )}
                          </p>
                        </div>
                      </button>

                      {!friendSet.has(activeDmUser.id) && (
                        <button
                          type="button"
                          disabled={friendBusyId === activeDmUser.id}
                          onClick={() => handleAddFriend(activeDmUser)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>{tr('Əlavə et')}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        disabled={Boolean(callState)}
                        onClick={() => startDirectCall(activeDmUser, false)}
                        aria-label={tr('Səsli zəng')}
                        title={tr('Səsli zəng')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-2 sm:px-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline mobile-compact-hide">{tr('Səsli zəng')}</span>
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        disabled={Boolean(callState)}
                        onClick={() => startDirectCall(activeDmUser, true)}
                        aria-label={tr('Görüntülü zəng')}
                        title={tr('Görüntülü zəng')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-2.5 py-2 sm:px-3 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline mobile-compact-hide">{tr('Görüntülü')}</span>
                      </motion.button>
                    </div>
                  </>
                )}

                {activeTarget.kind === 'group' && activeGroup && (
                  <>
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setShowGroupMembersModal(true)}
                        title={tr('Qrup üzvləri və məlumat')}
                        className="flex items-center gap-2.5 sm:gap-3 min-w-0 rounded-xl p-1 -m-1 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/70"
                      >
                        <Avatar
                          src={activeGroup.avatarUrl}
                          name={activeGroup.name}
                          size="md"
                        />
                        <div className="min-w-0">
                          <h2 className="flex items-center gap-1 truncate font-display text-sm font-bold">
                            <span className="truncate">{activeGroup.name}</span>
                            <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </h2>
                          <p className="truncate text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                            {activeRoomKey && typingByRoom[activeRoomKey]
                              ? tr('{name} yazır...', { name: typingByRoom[activeRoomKey] })
                              : tr('{count} üzv', { count: activeGroup.memberIds.length })}
                          </p>
                        </div>
                      </button>

                      {activeGroup.createdBy === me.id && (
                        <button
                          type="button"
                          onClick={() => openEditGroupModal(activeGroup)}
                          title={tr('Qrupu redaktə et')}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{tr('Redaktə et')}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      {joinedVoiceGroupId === activeGroup.id ? (
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          type="button"
                          onClick={() => toggleGroupVoice(activeGroup.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-2.5 py-2 sm:px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-red-700 whitespace-nowrap"
                        >
                          <PhoneOff className="h-3.5 w-3.5" />
                          <span>{tr('Çıx')}</span>
                        </motion.button>
                      ) : (
                        <>
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => toggleGroupVoice(activeGroup.id, false)}
                            aria-label={tr('Səsli otaq')}
                            title={tr('Səsli otaq')}
                            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-xl bg-emerald-600 px-2.5 py-2 sm:px-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 whitespace-nowrap"
                          >
                            <Users className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline mobile-compact-hide">{tr('Səsli otaq')}</span>
                            <span>({(groupVoiceRooms[activeGroup.id] || []).length})</span>
                          </motion.button>
                          <motion.button
                            whileTap={{ scale: 0.96 }}
                            type="button"
                            onClick={() => toggleGroupVoice(activeGroup.id, true)}
                            aria-label={tr('Görüntülü otaq')}
                            title={tr('Görüntülü otaq')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-2.5 py-2 sm:px-3 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 whitespace-nowrap"
                          >
                            <Video className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline mobile-compact-hide">{tr('Görüntülü otaq')}</span>
                          </motion.button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Group Voice/Video Room Active Banner + Controls + Admin Mute/Camera/Kick */}
              {activeGroup && (groupVoiceRooms[activeGroup.id] || []).length > 0 && (
                <div className="border-b border-emerald-200 bg-emerald-50/80 px-3 sm:px-5 py-2.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                      <Volume2 className="h-4 w-4 shrink-0" />
                      <span>{tr('Canlı otaq ({count}):', { count: (groupVoiceRooms[activeGroup.id] || []).length })}</span>
                    </div>

                    {joinedVoiceGroupId === activeGroup.id && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setGroupCallFullscreen(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-400/50 bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700"
                        >
                          <Maximize2 className="h-3 w-3" />
                          {tr('Tam ekran')}
                        </button>
                        <button
                          type="button"
                          onClick={toggleGroupMute}
                          title={groupMuted ? tr('Mikrofonu aç') : tr('Səsi bağla')}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                            groupMuted
                              ? 'border-amber-500/50 bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {groupMuted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={toggleGroupVideo}
                          title={groupVideoOff ? tr('Kameranı aç') : tr('Kameranı bağla')}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                            groupVideoOff || !joinedGroupWithVideo
                              ? 'border-amber-500/50 bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {groupVideoOff || !joinedGroupWithVideo ? (
                            <VideoOff className="h-3 w-3" />
                          ) : (
                            <Video className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(groupVoiceRooms[activeGroup.id] || []).map((pid) => {
                      const pu = usersMap.get(pid);
                      const uname = pu?.username || tr('İstifadəçi');
                      const hasVid = (groupVideoUsers[activeGroup.id] || []).includes(pid);
                      return (
                        <div
                          key={pid}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/70 bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:border-emerald-800/70 dark:bg-slate-900/85 dark:text-slate-100"
                        >
                          {hasVid && <Video className="h-3 w-3 text-blue-500" />}
                          <span>{uname}</span>
                          <VerifiedBadges
                            badges={pu?.badges}
                            username={uname}
                            userId={pid}
                            isPlus={pu?.isPlus}
                            plusTier={pu?.plusTier}
                          />
                          {me.role === 'admin' && pid !== me.id && (
                            <div className="ml-1 inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => controlGroupCallParticipant(activeGroup.id, pid, 'mute')}
                                title={tr('Səsini bağla')}
                                className="inline-flex items-center rounded-md bg-amber-500/20 px-1.5 py-0.5 text-amber-800 hover:bg-amber-500/35 dark:text-amber-300"
                              >
                                <MicOff className="h-2.5 w-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => controlGroupCallParticipant(activeGroup.id, pid, 'video-off')}
                                title={tr('Kameranı bağla')}
                                className="inline-flex items-center rounded-md bg-blue-500/20 px-1.5 py-0.5 text-blue-700 hover:bg-blue-500/35 dark:text-blue-300"
                              >
                                <VideoOff className="h-2.5 w-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => kickUserFromGroupCall(activeGroup.id, pid)}
                                title={tr('Zəngdən at')}
                                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-red-700"
                              >
                                <PhoneOff className="h-2.5 w-2.5" />
                                {tr('At')}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Compact Group Video Preview Strip when minimized */}
                  {joinedVoiceGroupId === activeGroup.id &&
                    !groupCallFullscreen &&
                    (joinedGroupWithVideo ||
                      Object.values(groupRemoteStreams).some(
                        (s) => s.getVideoTracks().length > 0,
                      )) && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1">
                        {groupLocalStream && joinedGroupWithVideo && !groupVideoOff && (
                          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-950 border border-emerald-400/50">
                            <video
                              autoPlay
                              muted
                              playsInline
                              ref={(el) => {
                                if (el && el.srcObject !== groupLocalStream) {
                                  el.srcObject = groupLocalStream;
                                  el.play().catch(() => {});
                                }
                              }}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute bottom-1 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              {tr('Siz')}
                            </span>
                          </div>
                        )}
                        {Object.entries(groupRemoteStreams)
                          .filter(([, stream]) => stream.getVideoTracks().length > 0)
                          .map(([peerId, stream]) => {
                            const pu = usersMap.get(peerId);
                            return (
                              <div
                                key={peerId}
                                className="relative aspect-video overflow-hidden rounded-xl bg-slate-950 border border-slate-700"
                              >
                                <video
                                  autoPlay
                                  muted
                                  playsInline
                                  ref={(el) => {
                                    const vids = stream.getVideoTracks();
                                    if (el && vids.length > 0) {
                                      const currentTrackId = (el.srcObject as MediaStream | null)?.getVideoTracks()[0]?.id;
                                      if (currentTrackId !== vids[0].id) {
                                        el.srcObject = new MediaStream(vids);
                                        el.play().catch(() => {});
                                      }
                                    }
                                  }}
                                  className="h-full w-full object-cover"
                                />
                                <span className="absolute bottom-1 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  {pu?.username || tr('İstifadəçi')}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    )}
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 sm:p-5 space-y-2.5">
                {activeMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 max-w-sm dark:border-slate-800 dark:bg-[#131A26]">
                      <h3 className="font-display text-sm font-bold">
                        {tr('Söhbətə başlayın')}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        {tr('Canlı mesaj yazın, qalereya və ya kameradan şəkil-video göndərin, yaxud səsli mesaj paylaşın.')}
                      </p>
                    </div>
                  </div>
                ) : (
                  activeMessages.map((m, idx) => {
                    const prev = idx > 0 ? activeMessages[idx - 1] : null;
                    const showHeader = !prev || prev.senderId !== m.senderId;
                    const isMine = m.senderId === me.id;
                    let deliveryState: MessageDeliveryState = 'sent';
                    if (isMine && activeRoomKey) {
                      const roomReceipts = receiptsByRoom[activeRoomKey];
                      const peerIds =
                        activeTarget.kind === 'dm'
                          ? [activeTarget.userId]
                          : (activeGroup?.memberIds || []).filter((id) => id !== me.id);
                      if (
                        peerIds.some(
                          (pid) => (roomReceipts?.readByUser?.[pid] || 0) >= m.createdAt,
                        )
                      ) {
                        deliveryState = 'read';
                      } else if (
                        peerIds.some(
                          (pid) => (roomReceipts?.deliveredByUser?.[pid] || 0) >= m.createdAt,
                        )
                      ) {
                        deliveryState = 'delivered';
                      }
                    }
                    return (
                      <ChatMessageBubble
                        key={m.id}
                        message={m}
                        sender={isMine ? me : usersMap.get(m.senderId)}
                        isMine={isMine}
                        canDelete={isMine || me.role === 'admin'}
                        showSenderHeader={showHeader}
                        deliveryState={deliveryState}
                        onImageClick={(url) => setLightboxUrl(url)}
                        onSenderClick={(u) => setInspectedUser(u)}
                        onReply={handleSelectReplyMessage}
                        onDeleteForEveryone={handleDeleteMessage}
                      />
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <div className="relative shrink-0 border-t border-slate-200 bg-white px-2.5 py-2.5 sm:px-4 sm:py-3 dark:border-slate-800 dark:bg-[#131A26]">
                <AnimatePresence>
                  {showEmojiPicker && !recordingAudio && (
                    <motion.div
                      ref={emojiPopoverRef}
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-2.5 bottom-full left-2.5 sm:left-auto sm:right-4 mb-2 z-30 sm:w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-[#131A26]"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 overflow-x-auto">
                          {EMOJI_CATEGORIES.map((cat, idx) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setEmojiCategoryIdx(idx)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                                emojiCategoryIdx === idx
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                              }`}
                            >
                              <span>{cat.icon}</span>
                              <span className="text-[11px]">{tr(cat.label)}</span>
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker(false)}
                          aria-label={tr('Bağla')}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto overscroll-contain pt-0.5">
                        {(EMOJI_CATEGORIES[emojiCategoryIdx] || EMOJI_CATEGORIES[0]).emojis.map(
                          (em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => insertEmoji(em)}
                              className="flex h-9 w-full items-center justify-center rounded-lg text-xl transition-transform hover:scale-110 hover:bg-slate-100 active:scale-95 dark:hover:bg-slate-800"
                            >
                              {em}
                            </button>
                          ),
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {replyingTo && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.16 }}
                      className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/35"
                    >
                      <div className="min-w-0 flex-1 border-l-2 border-blue-600 pl-2">
                        <div className="truncate font-bold text-blue-700 dark:text-blue-300">
                          {replyingTo.senderName}
                        </div>
                        <div className="truncate text-slate-600 dark:text-slate-300">
                          {replyingTo.snippet || tr('Media')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        aria-label={tr('Cavabdan imtina et')}
                        title={tr('Ləğv et')}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {recordingAudio ? (
                  <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 sm:px-4 dark:border-red-900/50 dark:bg-red-950/30">
                    <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600 animate-pulse" />
                      <span className="truncate">{tr('Səsli mesaj...')}</span>
                      <span className="font-mono-num shrink-0">{formatDuration(audioSeconds)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={cancelVoiceNote}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {tr('Ləğv et')}
                      </button>
                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        onClick={stopAndSendVoiceNote}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        {tr('Göndər')}
                      </motion.button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleTextSubmit} className="flex min-w-0 items-center gap-1 sm:gap-2">
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={handleGalleryPick}
                    />
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => galleryInputRef.current?.click()}
                      title={tr('Qalereyadan şəkil və ya video')}
                      className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ImageIcon className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => setCameraModal({ mode: 'chat' })}
                      title={tr('Kameradan şəkil və ya video')}
                      className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Camera className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={startVoiceNote}
                      title={tr('Səsli mesaj göndər')}
                      className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Mic className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker((v) => !v)}
                      title={tr('Emoji əlavə et')}
                      aria-label={tr('Emoji əlavə et')}
                      className={`flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        showEmojiPicker
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Smile className="h-4 w-4" />
                    </button>

                    <input
                      ref={textInputRef}
                      type="text"
                      value={textInput}
                      onChange={(e) => handleTyping(e.target.value)}
                      placeholder={
                        uploadingMedia
                          ? tr('Media yüklənir...')
                          : tr('Mesajınızı yazın...')
                      }
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:px-4 sm:py-2.5 text-base sm:text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />

                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      type="submit"
                      disabled={!textInput.trim() || uploadingMedia}
                      className="inline-flex h-9 sm:h-10 shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3 sm:px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      <span className="hidden sm:inline mobile-compact-hide">
                        {tr('Göndər')}
                      </span>
                    </motion.button>
                  </form>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Live Notification Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed right-4 bottom-4 z-50 max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-[#131A26]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {toast.title}
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {toast.body}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile & Settings Modal */}
      <AnimatePresence>
        {showProfile && (
          <ProfileModal
            me={me}
            pricing={pricing}
            friends={users.filter((u) => !u.isGuest && friendSet.has(u.id))}
            adminPendingCount={me.role === 'admin' ? adminPendingCount : 0}
            pendingPhoneRequest={pendingPhoneRequest}
            initialSection={profileInitialSection}
            tourMode={activeTourMode ?? 'onboarding'}
            isTourActive={Boolean(activeTourMode)}
            onOpenAdmin={
              me.role === 'admin'
                ? () => {
                    setShowProfile(false);
                    setProfileInitialSection(undefined);
                    setShowAdmin(true);
                    setAdminPendingCount(0);
                  }
                : undefined
            }
            onTourFieldsReadyChange={(ready) => {
              setTourFieldsReady(ready);
              if (!ready) setTourReadyToSave(false);
            }}
            onClose={() => {
              setShowProfile(false);
              setProfileInitialSection(undefined);
              setGmailTourActive(false);
              setTourReadyToSave(false);
              setTourFieldsReady(false);
            }}
            onUpdated={(u) => {
              setMe(u);
              onMeChange(u);
              if (u.email) {
                setGmailTourActive(false);
              }
            }}
            onPushStatusChanged={(next) => setPushStatus(next)}
            onPhoneRequested={() => setPendingPhoneRequest(true)}
            onOpenCameraForAvatar={(onCaptured) =>
              setCameraModal({ mode: 'avatar', onCaptured })
            }
            onLogout={handleLogout}
          />
        )}
      </AnimatePresence>

      {/* First-Login or Mandatory-Gmail Step-by-Step Spotlight Arrow Walkthrough */}
      {activeTourMode && !pauseTour && (
        <SpotlightTour
          step={!showProfile ? 1 : !tourReadyToSave ? 2 : 3}
          tourMode={activeTourMode}
          tourFieldsReady={tourFieldsReady}
          onAdvanceToSave={() => setTourReadyToSave(true)}
        />
      )}

      {/* Admin Console Modal (İDARƏ) */}
      <AnimatePresence>
        {showAdmin && me.role === 'admin' && (
          <AdminModal
            me={me}
            externalActiveCalls={supaActiveCalls}
            onClose={() => setShowAdmin(false)}
            onDataChanged={loadBootstrap}
          />
        )}
      </AnimatePresence>

      {/* Camera Photo/Video Modal */}
      <AnimatePresence>
        {cameraModal && (
          <CameraModal
            photoOnly={cameraModal.mode === 'avatar'}
            onClose={() => setCameraModal(null)}
            onCaptured={async (url, mediaType) => {
              if (cameraModal.mode === 'avatar') {
                cameraModal.onCaptured(url);
                setCameraModal(null);
              } else {
                setCameraModal(null);
                await sendChatMessage(mediaType, '', url);
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* WhatsApp-Style Full-Screen Group Voice/Video Call Overlay */}
      <AnimatePresence>
        {joinedVoiceGroupId && groupCallFullscreen && (() => {
          const joinedGrp = groups.find((g) => g.id === joinedVoiceGroupId);
          const participantIds = groupVoiceRooms[joinedVoiceGroupId] || [me.id];
          const allIds = participantIds.includes(me.id)
            ? participantIds
            : [me.id, ...participantIds];
          return (
            <motion.div
              key="group-call-fullscreen"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={unlockRemoteAudio}
              className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0f242e] via-[#0b141a] to-[#070d11] text-white"
            >
              {/* Top Bar + Top-Right Minimize Button */}
              <div className="flex items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-6">
                <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-black/35 px-3.5 py-1.5 backdrop-blur-md">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="truncate font-display text-xs sm:text-sm font-bold">
                    {joinedGrp?.name || tr('Qrup Zəngi')}
                  </span>
                  <span className="text-xs text-white/60">
                    {tr('· {count} nəfər', { count: allIds.length })}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setGroupCallFullscreen(false);
                  }}
                  title={tr('Pəncərəni kiçilt (zəng davam edəcək)')}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/20 bg-white/15 px-3 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-md hover:bg-white/25"
                >
                  <Minimize2 className="h-4 w-4" />
                  <span>{tr('Kiçilt')}</span>
                </button>
              </div>

              {/* Participant Video / Avatar Grid */}
              <div className="flex-1 overflow-y-auto px-4 py-2 sm:px-6">
                <div
                  className={`mx-auto grid h-full max-w-5xl gap-3 ${
                    allIds.length <= 1
                      ? 'grid-cols-1 max-w-lg'
                      : allIds.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-2 lg:grid-cols-3'
                  }`}
                >
                  {allIds.map((pid) => {
                    const isSelf = pid === me.id;
                    const pu = isSelf ? me : usersMap.get(pid);
                    const uname = isSelf
                      ? tr('{name} (Siz)', { name: me.username })
                      : pu?.username || tr('İstifadəçi');
                    const remoteStream = !isSelf ? groupRemoteStreams[pid] : undefined;
                    const showLocalVid =
                      isSelf &&
                      groupLocalStream &&
                      !groupVideoOff &&
                      groupLocalStream.getVideoTracks().length > 0;
                    const showRemoteVid =
                      !isSelf &&
                      remoteStream &&
                      remoteStream.getVideoTracks().length > 0 &&
                      (groupVideoUsers[joinedVoiceGroupId] || []).includes(pid);

                    return (
                      <div
                        key={pid}
                        className="relative flex min-h-[180px] items-center justify-center overflow-hidden rounded-3xl border border-white/15 bg-slate-900/90 shadow-xl"
                      >
                        {showLocalVid && (
                          <video
                            autoPlay
                            muted
                            playsInline
                            ref={(el) => {
                              if (el && el.srcObject !== groupLocalStream) {
                                el.srcObject = groupLocalStream;
                                el.play().catch(() => {});
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                        )}
                        {showRemoteVid && remoteStream && (
                          <video
                            autoPlay
                            muted
                            playsInline
                            ref={(el) => {
                              const vids = remoteStream.getVideoTracks();
                              if (el && vids.length > 0) {
                                const curId = (el.srcObject as MediaStream | null)?.getVideoTracks()[0]?.id;
                                if (curId !== vids[0].id) {
                                  el.srcObject = new MediaStream(vids);
                                  el.play().catch(() => {});
                                }
                              }
                            }}
                            className="h-full w-full object-cover"
                          />
                        )}
                        {!showLocalVid && !showRemoteVid && (
                          <div className="flex flex-col items-center justify-center gap-3 p-4">
                            <div className="scale-110">
                              <Avatar
                                src={pu?.avatarUrl}
                                name={pu?.username || uname}
                                size="xl"
                                borderId={pu?.activeAvatarBorder}
                              />
                            </div>
                            <span className="text-xs font-medium text-slate-400">
                              {tr('Kamera bağlıdır')}
                            </span>
                          </div>
                        )}

                        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 rounded-xl bg-black/55 px-2.5 py-1 text-xs font-bold backdrop-blur-md">
                            <span className="truncate">{uname}</span>
                            <VerifiedBadges
                              badges={pu?.badges}
                              username={pu?.username || ''}
                              userId={pid}
                              isPlus={pu?.isPlus}
                              plusTier={pu?.plusTier}
                            />
                          </div>

                          {me.role === 'admin' && !isSelf && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  controlGroupCallParticipant(joinedVoiceGroupId, pid, 'mute');
                                }}
                                title={tr('Səsini bağla')}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/85 text-slate-950 shadow hover:bg-amber-400"
                              >
                                <MicOff className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  controlGroupCallParticipant(joinedVoiceGroupId, pid, 'video-off');
                                }}
                                title={tr('Kameranı bağla')}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/85 text-white shadow hover:bg-blue-400"
                              >
                                <VideoOff className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  kickUserFromGroupCall(joinedVoiceGroupId, pid);
                                }}
                                title={tr('Zəngdən at')}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-600 text-white shadow hover:bg-red-700"
                              >
                                <PhoneOff className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Controls Dock */}
              <div className="flex justify-center px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center gap-5 rounded-3xl border border-white/15 bg-black/45 px-7 py-4 shadow-2xl backdrop-blur-xl">
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleGroupVideo();
                    }}
                    title={
                      groupVideoOff || !joinedGroupWithVideo
                        ? tr('Kameranı aç')
                        : tr('Kameranı bağla')
                    }
                    className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors ${
                      groupVideoOff || !joinedGroupWithVideo
                        ? 'bg-white text-slate-900'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {groupVideoOff || !joinedGroupWithVideo ? (
                      <VideoOff className="h-5 w-5" />
                    ) : (
                      <Video className="h-5 w-5" />
                    )}
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleGroupMute();
                    }}
                    title={groupMuted ? tr('Mikrofonu aç') : tr('Səsi bağla')}
                    className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors ${
                      groupMuted
                        ? 'bg-white text-slate-900'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {groupMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      leaveGroupVoice();
                    }}
                    title={tr('Otaqdan çıx')}
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-red-600 text-white shadow-xl hover:bg-red-700"
                  >
                    <PhoneOff className="h-6 w-6" />
                  </motion.button>
                </div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* iPhone Safari Add-to-Home-Screen Push Guide Modal */}
      <AnimatePresence>
        {showIosGuideModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowIosGuideModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2 font-display text-sm font-bold">
                  <BellRing className="h-4 w-4 text-blue-500" />
                  <span>{tr('iPhone Bildiriş Təlimatı')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIosGuideModal(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                <p>
                  {tr('Apple iOS qaydalarına görə bildirişlərin gəlməsi üçün sayt Ana Ekrana əlavə olunmalıdır:')}
                </p>
                <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-900">
                  {tr('1. Safari-də ekranın altındakı')}{' '}
                  <span className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400">
                    <Share className="inline h-3.5 w-3.5" /> {tr('Paylaş')}
                  </span>{' '}
                  {tr('düyməsinə toxunun.')}
                </div>
                <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-900">
                  <strong>2.</strong> {tr('Açılan menyudan')}{' '}
                  <strong>{tr('"Ana Ekrana Əlavə Et" (Add to Home Screen)')}</strong>{' '}
                  {tr('seçib')} <strong>{tr('Əlavə et')}</strong> {tr('deyin.')}
                </div>
                <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-900">
                  <strong>3.</strong> {tr('Ana ekranda yaranan')} <strong>WChat</strong>{' '}
                  {tr('ikonundan açın və')} <strong>"{tr('Aktiv et')}"</strong>{' '}
                  {tr('düyməsinə basın.')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuideModal(false)}
                className="mt-4 w-full rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                {tr('Başa düşdüm')}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <img
              src={lightboxUrl}
              alt={tr('Böyüdülmüş şəkil')}
              referrerPolicy="no-referrer"
              className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Friend Modal ("İstifadəçi əlavə et") */}
      <AnimatePresence>
        {showAddFriendModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAddFriendModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2 font-display text-sm font-bold">
                  <UserPlus className="h-4 w-4 text-emerald-500" />
                  <span>{tr('İstifadəçi əlavə et')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddFriendModal(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    value={friendSearchQuery}
                    onChange={(e) => setFriendSearchQuery(e.target.value)}
                    placeholder={tr('İstifadəçi adını yazın...')}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div className="mt-3 max-h-72 space-y-2 overflow-y-auto overscroll-contain">
                  {!friendSearchQuery.trim() ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {tr('Axtarmaq üçün istifadəçi adı daxil edin.')}
                    </div>
                  ) : friendSearchLoading ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {tr('Axtarılır...')}
                    </div>
                  ) : friendSearchResults.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {tr('Bu adda istifadəçi tapılmadı.')}
                    </div>
                  ) : (
                    friendSearchResults.map((u) => {
                      const isFriend = u.isFriend || friendSet.has(u.id);
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar
                              src={u.avatarUrl}
                              name={u.username}
                              size="md"
                              online={onlineIds.includes(u.id)}
                              borderId={u.activeAvatarBorder}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 truncate text-xs font-bold">
                                <span className="truncate">{u.username}</span>
                                <VerifiedBadges
                                  badges={u.badges}
                                  username={u.username}
                                  userId={u.id}
                                  isPlus={u.isPlus}
                                  plusTier={u.plusTier}
                                />
                              </div>
                              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {u.bio || (onlineIds.includes(u.id) ? tr('Onlayn') : formatLastSeen(u.lastSeenAt))}
                              </div>
                            </div>
                          </div>
                          {isFriend ? (
                            <button
                              type="button"
                              onClick={() => {
                                setShowAddFriendModal(false);
                                setActiveTarget({ kind: 'dm', userId: u.id });
                                setMobileSidebarOpen(false);
                              }}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                            >
                              <Check className="h-3 w-3" />
                              {tr('Mesaj yaz')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={friendBusyId === u.id}
                              onClick={() => handleAddFriend(u)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <Plus className="h-3 w-3" />
                              {tr('Əlavə et')}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit Group Modal (for All Users, Creator-only Editing) */}
      <AnimatePresence>
        {groupEditorModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGroupEditorModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2 font-display text-sm font-bold">
                  <Users className="h-4 w-4 text-blue-500" />
                  <span>
                    {groupEditorModal.mode === 'create'
                      ? tr('Yeni qrup yarat')
                      : tr('Qrupu redaktə et')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setGroupEditorModal(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveUserGroup} className="flex flex-1 flex-col overflow-y-auto p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <Avatar src={groupEditorAvatar} name={groupEditorName || tr('Qrup')} size="lg" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={groupEditorName}
                      onChange={(e) => setGroupEditorName(e.target.value)}
                      placeholder={tr('Qrupun adını yazın...')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                      <input
                        type="file"
                        accept="image/*"
                        disabled={groupEditorAvatarUploading}
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setGroupEditorAvatarUploading(true);
                          setGroupEditorError('');
                          try {
                            const up = await uploadMediaFile(file);
                            setGroupEditorAvatar(up.url);
                          } catch (err: unknown) {
                            setGroupEditorError(
                              err instanceof Error
                                ? localizeServerMessage(err.message, lang)
                                : tr('Şəkil yüklənmədi'),
                            );
                          } finally {
                            setGroupEditorAvatarUploading(false);
                          }
                        }}
                      />
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>
                        {groupEditorAvatarUploading ? tr('Yüklənir...') : tr('Qrup şəkli seç')}
                      </span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold">
                    {tr('Üzvləri seçin ({count})', { count: groupEditorMembers.length })}
                  </label>
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={groupEditorMemberSearch}
                      onChange={(e) => setGroupEditorMemberSearch(e.target.value)}
                      placeholder={tr('İstifadəçi axtar...')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="max-h-52 space-y-1.5 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 p-2 dark:border-slate-800">
                    {users
                      .filter(
                        (u) =>
                          !groupEditorMemberSearch.trim() ||
                          u.username
                            .toLowerCase()
                            .includes(groupEditorMemberSearch.trim().toLowerCase()),
                      )
                      .map((u) => {
                        const isMe = u.id === me.id;
                        const checked = isMe || groupEditorMembers.includes(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            disabled={isMe}
                            onClick={() => {
                              if (isMe) return;
                              setGroupEditorMembers((prev) =>
                                prev.includes(u.id)
                                  ? prev.filter((id) => id !== u.id)
                                  : [...prev, u.id],
                              );
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                              checked
                                ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <Avatar
                                src={u.avatarUrl}
                                name={u.username}
                                size="xs"
                                borderId={u.activeAvatarBorder}
                              />
                              <span className="truncate font-semibold">{u.username}</span>
                              <VerifiedBadges
                                badges={u.badges}
                                username={u.username}
                                userId={u.id}
                                isPlus={u.isPlus}
                                plusTier={u.plusTier}
                              />
                              {u.role === 'admin' && (
                                <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-bold text-blue-600 dark:text-blue-400">
                                  {tr('Admin')}
                                </span>
                              )}
                            </div>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                                checked
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>

                {groupEditorError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                    {groupEditorError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {groupEditorModal.mode === 'edit' && groupEditorModal.groupId ? (
                    <button
                      type="button"
                      disabled={groupEditorSaving}
                      onClick={() => handleDeleteUserGroup(groupEditorModal.groupId!)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {tr('Sil')}
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGroupEditorModal(null)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      {tr('Ləğv et')}
                    </button>
                    <button
                      type="submit"
                      disabled={groupEditorSaving}
                      className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {groupEditorSaving
                        ? tr('Saxlanılır...')
                        : groupEditorModal.mode === 'create'
                          ? tr('Qrupu yarat')
                          : tr('Saxla')}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Group Members & Info Modal */}
      <AnimatePresence>
        {showGroupMembersModal && activeGroup && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowGroupMembersModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={activeGroup.avatarUrl} name={activeGroup.name} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold">{activeGroup.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {tr('{count} üzv · Yaradıcı:', { count: activeGroup.memberIds.length })}{' '}
                      {usersMap.get(activeGroup.createdBy)?.username ||
                        (activeGroup.createdBy === me.id ? me.username : tr('Admin'))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGroupMembersModal(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {activeGroup.memberIds.map((uid) => {
                  const member = uid === me.id ? me : usersMap.get(uid);
                  if (!member) return null;
                  const isOnline = uid === me.id || onlineIds.includes(uid);
                  return (
                    <button
                      key={uid}
                      type="button"
                      onClick={() => {
                        setShowGroupMembersModal(false);
                        setInspectedUser(member);
                      }}
                      className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          src={member.avatarUrl}
                          name={member.username}
                          size="sm"
                          online={isOnline}
                          borderId={member.activeAvatarBorder}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 truncate text-xs font-bold">
                            <span className="truncate">{member.username}</span>
                            <VerifiedBadges
                              badges={member.badges}
                              username={member.username}
                              userId={member.id}
                              isPlus={member.isPlus}
                              plusTier={member.plusTier}
                            />
                            {uid === activeGroup.createdBy && (
                              <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[9px] font-bold text-blue-600 dark:text-blue-400">
                                {tr('Yaradıcı')}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-slate-500">
                            {isOnline
                              ? tr('Onlayn')
                              : formatLastSeen(lastSeenByUser[uid] ?? member.lastSeenAt)}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {tr('Profil')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeGroup.createdBy === me.id && (
                <div className="border-t border-slate-200 p-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowGroupMembersModal(false);
                      openEditGroupModal(activeGroup);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {tr('Qrupu redaktə et')}
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* User Profile Inspection Modal (Bio, Badges, Add/Remove Friend) */}
      <AnimatePresence>
        {inspectedUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setInspectedUser(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar
                    src={inspectedUser.avatarUrl}
                    name={inspectedUser.username}
                    size="xl"
                    online={
                      inspectedUser.id === me.id || onlineIds.includes(inspectedUser.id)
                    }
                    borderId={inspectedUser.activeAvatarBorder}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1 font-display text-base font-bold">
                      <span className="truncate">{inspectedUser.username}</span>
                      <VerifiedBadges
                        badges={inspectedUser.badges}
                        username={inspectedUser.username}
                        userId={inspectedUser.id}
                        isPlus={inspectedUser.isPlus}
                        plusTier={inspectedUser.plusTier}
                      />
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {inspectedUser.id === me.id || onlineIds.includes(inspectedUser.id)
                        ? tr('Onlayn')
                        : formatLastSeen(
                            lastSeenByUser[inspectedUser.id] ?? inspectedUser.lastSeenAt,
                          )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedUser(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {tr('Biyografi')}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {inspectedUser.bio?.trim()
                    ? inspectedUser.bio
                    : tr('Biyografi əlavə edilməyib.')}
                </p>
              </div>

              {inspectedUser.id !== me.id ? (
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTarget({ kind: 'dm', userId: inspectedUser.id });
                      setMobileSidebarOpen(false);
                      setInspectedUser(null);
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    {tr('Mesaj yaz')}
                  </button>
                  {friendSet.has(inspectedUser.id) ? (
                    <button
                      type="button"
                      disabled={friendBusyId === inspectedUser.id}
                      onClick={() => handleRemoveFriend(inspectedUser)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      {tr('Dostluqdan çıxart')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={friendBusyId === inspectedUser.id}
                      onClick={() => handleAddFriend(inspectedUser)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {tr('Əlavə et')}
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setInspectedUser(null);
                    setShowProfile(true);
                  }}
                  className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-bold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Settings className="h-3.5 w-3.5" />
                  {tr('Profil ayarlarına keç')}
                </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

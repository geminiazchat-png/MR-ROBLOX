import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  Clapperboard,
  Disc3,
  Eye,
  Heart,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  MessageCircle,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  UserCheck,
  UserPlus,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatTime, uploadMediaFile } from '../api';
import {
  getRoScrollMusicTrack,
  renderMusicTrackWavUrl,
  ROSCROLL_MUSIC_LIBRARY,
  RoScrollMusicTrack,
} from '../roscrollMusic';
import {
  RoScrollAccount,
  RoScrollComment,
  RoScrollPost,
  UserMe,
} from '../types';
import { localizeServerMessage, translateText, useLanguage, useTr } from '../i18n';
import { Avatar } from './Avatar';
import { VerifiedBadges } from './VerifiedBadge';
import { CameraModal } from './CameraModal';
import { NoSpaceInput } from './NoSpaceInput';

interface RoScrollViewProps {
  currentChatUser: UserMe;
  refreshTrigger?: number;
}

interface RoScrollSnapshotResponse {
  myAccount: RoScrollAccount | null;
  accounts: RoScrollAccount[];
  posts: RoScrollPost[];
  likedPostIds: string[];
  followingAccountIds: string[];
}

type RoScrollTab = 'feed' | 'upload' | 'profile';
type FeedFilter = 'all' | 'following';

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

// First-time Spotlight Tutorial for RoScroll account creation
function RoScrollOnboardingTour({
  step,
  onNext,
  onSkip,
}: {
  step: 1 | 2 | 3;
  onNext: () => void;
  onSkip: () => void;
}) {
  const tr = useTr();
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(
    null,
  );

  const info =
    step === 1
      ? {
          selector: '[data-rs-tour="identity"]',
          title: tr('Addım 1 / 3 — Ad və @Takma ad seçin'),
          body: tr('WScroll hesabınız üçün görünən adınızı və boşluqsuz @takma adınızı yazın (məs: tural_pro).'),
        }
      : step === 2
        ? {
            selector: '[data-rs-tour="security"]',
            title: tr('Addım 2 / 3 — WScroll şifrəsi və avatar'),
            body: tr('Burada ayrıca WScroll profil şəklinizi seçin və WScroll üçün şifrə təyin edin (saytdakı şifrənizdən ayrıdır).'),
          }
        : {
            selector: '[data-rs-tour="submit"]',
            title: tr('Addım 3 / 3 — Hesabı yaradın'),
            body: tr('Hazırsınız! «WScroll Hesabı Yarat» düyməsinə basıb videoları izləməyə və paylaşmağa başlayın.'),
          };

  useEffect(() => {
    let rafId = 0;
    const initialEl = document.querySelector(info.selector) as HTMLElement | null;
    if (initialEl) {
      initialEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    function measure() {
      const el = document.querySelector(info.selector) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        const pad = 6;
        setBox({
          top: Math.max(0, r.top - pad),
          left: Math.max(0, r.left - pad),
          width: r.width + pad * 2,
          height: r.height + pad * 2,
        });
      } else {
        setBox(null);
      }
      rafId = requestAnimationFrame(measure);
    }
    rafId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(rafId);
  }, [info.selector]);

  if (!box) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const tooltipWidth = Math.min(330, Math.max(240, vw - 24));
  const placeBelow = box.top + box.height + 178 < vh;
  const tooltipTop = placeBelow ? box.top + box.height + 14 : Math.max(14, box.top - 165);
  const tooltipLeft = Math.max(
    12,
    Math.min(box.left + box.width / 2 - tooltipWidth / 2, vw - tooltipWidth - 12),
  );

  return (
    <div className="fixed inset-0 z-[75] pointer-events-none">
      {/* Darkened surrounding regions */}
      <div
        className="fixed left-0 right-0 top-0 bg-slate-950/84 pointer-events-auto"
        style={{ height: box.top }}
      />
      <div
        className="fixed left-0 right-0 bottom-0 bg-slate-950/84 pointer-events-auto"
        style={{ top: box.top + box.height }}
      />
      <div
        className="fixed left-0 bg-slate-950/84 pointer-events-auto"
        style={{ top: box.top, height: box.height, width: box.left }}
      />
      <div
        className="fixed right-0 bg-slate-950/84 pointer-events-auto"
        style={{ top: box.top, height: box.height, left: box.left + box.width }}
      />

      {/* Glowing bright frame */}
      <motion.div
        animate={{
          boxShadow: [
            '0 0 0 3px rgba(244, 63, 94, 0.95), 0 0 24px rgba(244, 63, 94, 0.7)',
            '0 0 0 5px rgba(251, 113, 133, 1), 0 0 34px rgba(59, 130, 246, 0.85)',
            '0 0 0 3px rgba(244, 63, 94, 0.95), 0 0 24px rgba(244, 63, 94, 0.7)',
          ],
        }}
        transition={{ repeat: Infinity, duration: 1.5, ease: 'easeInOut' }}
        className="fixed rounded-2xl pointer-events-none"
        style={{
          top: box.top,
          left: box.left,
          width: box.width,
          height: box.height,
        }}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, scale: 0.94, y: placeBelow ? -8 : 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className="fixed pointer-events-auto flex flex-col"
          style={{ top: tooltipTop, left: tooltipLeft, width: tooltipWidth }}
        >
          <div className={`flex justify-center ${placeBelow ? 'mb-1.5' : 'order-2 mt-1.5'}`}>
            <motion.div
              animate={{ y: placeBelow ? [0, -7, 0] : [0, 7, 0] }}
              transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg ring-2 ring-white/80"
            >
              {placeBelow ? (
                <ArrowUp className="h-5 w-5 stroke-[2.6]" />
              ) : (
                <ArrowDown className="h-5 w-5 stroke-[2.6]" />
              )}
            </motion.div>
          </div>

          <div className="rounded-2xl border border-rose-400/50 bg-[#131A26] p-4 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-400">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span className="font-display text-xs font-extrabold">{info.title}</span>
              </div>
              <button
                type="button"
                onClick={onSkip}
                className="text-[11px] font-semibold text-slate-400 hover:text-white"
              >
                {tr('Bağla')}
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{info.body}</p>
            {step < 3 && (
              <button
                type="button"
                onClick={onNext}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                <span>{tr('Növbəti addım')}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// Single vertical TikTok-style Post Slide
function RoScrollFeedSlide({
  post,
  isActive,
  globalMuted,
  myAccount,
  currentChatUser,
  onToggleMute,
  onToggleLike,
  onToggleFollow,
  onOpenComments,
  onOpenAuthorProfile,
  onDeletePost,
  onCountView,
}: {
  post: RoScrollPost;
  isActive: boolean;
  globalMuted: boolean;
  myAccount: RoScrollAccount | null;
  currentChatUser: UserMe;
  onToggleMute: () => void;
  onToggleLike: (postId: string) => void;
  onToggleFollow: (accountId: string) => void;
  onOpenComments: (post: RoScrollPost) => void;
  onOpenAuthorProfile: (accountId: string) => void;
  onDeletePost: (postId: string) => void;
  onCountView: (postId: string) => void;
}) {
  const tr = useTr();
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicAudioRef = useRef<HTMLAudioElement>(null);
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const viewSentRef = useRef(false);

  const isGuest = Boolean(currentChatUser.isGuest);
  const isOwnPost = Boolean(
    (myAccount && post.authorId === myAccount.id) ||
      (post.authorChatUserId && post.authorChatUserId === currentChatUser.id),
  );

  const resolvedMusicSrc = useMemo(() => {
    if (post.musicUrl) return post.musicUrl;
    if (post.musicId) return renderMusicTrackWavUrl(post.musicId);
    return null;
  }, [post.musicId, post.musicUrl]);

  const musicMeta = useMemo(() => getRoScrollMusicTrack(post.musicId), [post.musicId]);
  const displayMusicTitle =
    post.musicTitle || (musicMeta ? `${musicMeta.title} · ${musicMeta.artist}` : null);

  // Sync play/pause on active slide change
  useEffect(() => {
    setPaused(false);
    const vid = videoRef.current;
    const aud = musicAudioRef.current;

    if (isActive) {
      if (vid) {
        vid.currentTime = 0;
        vid.play().catch(() => {});
      }
      if (aud && resolvedMusicSrc) {
        aud.currentTime = 0;
        aud.muted = globalMuted;
        aud.volume = 0.85;
        if (!globalMuted) aud.play().catch(() => {});
      }
    } else {
      if (vid) vid.pause();
      if (aud) aud.pause();
    }
  }, [isActive, resolvedMusicSrc, globalMuted]);

  // Keep music mute state synchronized
  useEffect(() => {
    const aud = musicAudioRef.current;
    if (!aud || !resolvedMusicSrc) return;
    aud.muted = globalMuted || paused;
    if (isActive && !paused && !globalMuted) {
      aud.play().catch(() => {});
    } else {
      aud.pause();
    }
  }, [globalMuted, paused, isActive, resolvedMusicSrc]);

  // Photo view rule: if viewer (other than creator) stays >= 3 seconds, count +1 view
  useEffect(() => {
    if (!isActive || post.mediaType !== 'image' || isOwnPost || viewSentRef.current) return;
    const timer = window.setTimeout(() => {
      if (!viewSentRef.current) {
        viewSentRef.current = true;
        onCountView(post.id);
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [isActive, post.id, post.mediaType, isOwnPost, onCountView]);

  function handleVideoTimeUpdate() {
    const vid = videoRef.current;
    if (!vid || !vid.duration || Number.isNaN(vid.duration)) return;
    const ratio = vid.currentTime / vid.duration;
    setProgressPct(Math.min(100, Math.max(0, ratio * 100)));
    // View rule: >= 50% watched by anyone other than creator -> +1 view
    if (!isOwnPost && !viewSentRef.current && ratio >= 0.5) {
      viewSentRef.current = true;
      onCountView(post.id);
    }
  }

  function togglePlayPause() {
    const vid = videoRef.current;
    const aud = musicAudioRef.current;
    const nextPaused = !paused;
    setPaused(nextPaused);
    if (vid) {
      if (nextPaused) vid.pause();
      else vid.play().catch(() => {});
    }
    if (aud && resolvedMusicSrc) {
      if (nextPaused || globalMuted) aud.pause();
      else aud.play().catch(() => {});
    }
  }

  const canDelete = isOwnPost || currentChatUser.role === 'admin';

  return (
    <div className="relative flex h-full w-full snap-start snap-always items-center justify-center overflow-hidden bg-[#07090F] select-none">
      {/* Media Surface */}
      <div
        onClick={togglePlayPause}
        className="relative flex h-full w-full items-center justify-center cursor-pointer"
      >
        {post.mediaType === 'video' ? (
          <video
            ref={videoRef}
            src={post.mediaUrl}
            loop
            playsInline
            muted={globalMuted || post.muteOriginalAudio}
            onTimeUpdate={handleVideoTimeUpdate}
            className="h-full w-full object-contain bg-black"
          />
        ) : (
          <img
            src={post.mediaUrl}
            alt={post.caption || tr('WScroll paylaşımı')}
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain bg-black"
          />
        )}

        {resolvedMusicSrc && <audio ref={musicAudioRef} src={resolvedMusicSrc} loop playsInline />}

        {/* Pause indicator overlay */}
        {paused && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md">
              <Play className="ml-1 h-8 w-8 fill-white" />
            </div>
          </div>
        )}
      </div>

      {/* Bottom dark gradient scrim for crisp contrast */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

      {/* Bottom-Left Metadata */}
      <div className="absolute right-20 bottom-5 left-4 z-10 flex flex-col gap-2 text-white">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenAuthorProfile(post.authorId)}
            className="inline-flex items-center gap-1 text-left font-display text-sm font-extrabold tracking-tight hover:underline"
          >
            <span>@{post.authorHandle}</span>
            <VerifiedBadges
              badges={post.authorBadges}
              username={post.authorDisplayName}
              userId={post.authorChatUserId}
              isPlus={post.authorIsPlus}
              plusTier={post.authorPlusTier}
              sizeClass="h-3.5 w-3.5"
            />
          </button>
          <span className="text-xs text-white/70">· {post.authorDisplayName}</span>
          {!isGuest && !isOwnPost && myAccount && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.authorId)}
              className={`ml-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                post.followedByMe
                  ? 'border border-white/25 bg-white/10 text-white/85'
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {post.followedByMe ? tr('İzlənilir') : tr('Takib et')}
            </button>
          )}
        </div>

        {post.caption && (
          <p className="line-clamp-3 text-[13px] leading-snug text-white/95 drop-shadow">
            {post.caption}
          </p>
        )}

        {displayMusicTitle && (
          <div className="flex items-center gap-2 text-xs text-white/90">
            <Disc3
              className={`h-4 w-4 shrink-0 text-rose-400 ${
                isActive && !paused ? 'animate-spin' : ''
              }`}
              style={{ animationDuration: '4s' }}
            />
            <span className="truncate font-medium">{displayMusicTitle}</span>
          </div>
        )}
      </div>

      {/* Right Vertical Action Rail (>= 44x44px hitboxes) */}
      <div className="absolute right-3 bottom-5 z-10 flex flex-col items-center gap-3.5 text-white">
        {/* Creator Avatar + Quick Follow */}
        <div className="relative mb-1">
          <button
            type="button"
            onClick={() => onOpenAuthorProfile(post.authorId)}
            aria-label={tr('Yaradıcı profili')}
            className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800 shadow-lg overflow-visible"
          >
            <Avatar
              src={post.authorAvatarUrl}
              name={post.authorDisplayName}
              size="lg"
              borderId={post.authorAvatarBorder}
            />
          </button>
          {!isGuest && !isOwnPost && myAccount && !post.followedByMe && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.authorId)}
              aria-label={tr('Takib et')}
              className="absolute -bottom-2 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full bg-rose-600 text-white shadow ring-2 ring-[#07090F] hover:bg-rose-500"
            >
              <Plus className="h-3.5 w-3.5 stroke-[3]" />
            </button>
          )}
        </div>

        {/* Like (interactive for normal accounts, read-only count for guest) */}
        {isGuest ? (
          <div className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 opacity-80">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
              <Heart className="h-6 w-6" />
            </div>
            <span className="font-mono-num text-[11px] font-bold drop-shadow">
              {formatCompactCount(post.likesCount)}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onToggleLike(post.id)}
            aria-label={tr('Bəyən')}
            className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1"
          >
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md transition-transform active:scale-90 ${
                post.likedByMe ? 'bg-rose-600/25 text-rose-500' : 'bg-black/45 text-white'
              }`}
            >
              <Heart className={`h-6 w-6 ${post.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`} />
            </div>
            <span className="font-mono-num text-[11px] font-bold drop-shadow">
              {formatCompactCount(post.likesCount)}
            </span>
          </button>
        )}

        {/* Comments */}
        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label={tr('Yorumlar')}
          className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-transform active:scale-90">
            <MessageCircle className="h-6 w-6" />
          </div>
          <span className="font-mono-num text-[11px] font-bold drop-shadow">
            {formatCompactCount(post.commentsCount)}
          </span>
        </button>

        {/* Views */}
        <div className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
            <Eye className="h-5 w-5" />
          </div>
          <span className="font-mono-num text-[11px] font-bold drop-shadow">
            {formatCompactCount(post.viewsCount)}
          </span>
        </div>

        {/* Sound Mute / Unmute */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={globalMuted ? tr('Səsi aç') : tr('Səsi bağla')}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-transform active:scale-90"
        >
          {globalMuted ? <VolumeX className="h-5 w-5 text-rose-400" /> : <Volume2 className="h-5 w-5" />}
        </button>

        {/* Delete (Author or Admin) */}
        {!isGuest && canDelete && (
          <button
            type="button"
            onClick={() => onDeletePost(post.id)}
            aria-label={tr('Sil')}
            title={tr('Paylaşımı sil')}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-red-400 backdrop-blur-md hover:bg-red-600 hover:text-white"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Subtle Bottom Progress Bar for Video */}
      {post.mediaType === 'video' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/15">
          <div
            className="h-full bg-rose-500 transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function RoScrollView({ currentChatUser, refreshTrigger = 0 }: RoScrollViewProps) {
  const [lang] = useLanguage();
  const tr = useTr();
  const [loading, setLoading] = useState(true);
  const [myAccount, setMyAccount] = useState<RoScrollAccount | null>(null);
  const [accounts, setAccounts] = useState<RoScrollAccount[]>([]);
  const [posts, setPosts] = useState<RoScrollPost[]>([]);
  const [followingAccountIds, setFollowingAccountIds] = useState<string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [tab, setTab] = useState<RoScrollTab>('feed');
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [globalMuted, setGlobalMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Onboarding / Login State
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [regDisplayName, setRegDisplayName] = useState(currentChatUser.username);
  const [regHandle, setRegHandle] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBio, setRegBio] = useState('');
  const [regAvatarUrl, setRegAvatarUrl] = useState<string | null>(null);
  const [loginHandle, setLoginHandle] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [tourStep, setTourStep] = useState<1 | 2 | 3 | null>(null);

  // Camera modal for RoScroll (avatar or post media)
  const [cameraTarget, setCameraTarget] = useState<
    'reg-avatar' | 'edit-avatar' | 'post-media' | null
  >(null);

  // Comments Drawer
  const [commentPost, setCommentPost] = useState<RoScrollPost | null>(null);
  const [comments, setComments] = useState<RoScrollComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Creator Profile Drawer
  const [viewingAccountId, setViewingAccountId] = useState<string | null>(null);

  // Profile Edit State (inside RoScroll Profile tab)
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Upload Post State
  const [uploadMediaType, setUploadMediaType] = useState<'video' | 'image' | null>(null);
  const [uploadMediaUrl, setUploadMediaUrl] = useState<string | null>(null);
  const [uploadCaption, setUploadCaption] = useState('');
  const [selectedMusic, setSelectedMusic] = useState<{
    id: string | null;
    title: string;
    url: string | null;
  } | null>(null);
  const [muteOriginalAudio, setMuteOriginalAudio] = useState(true);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [musicGenre, setMusicGenre] = useState<string>('Hamısı');
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [publishingPost, setPublishingPost] = useState(false);

  const regAvatarFileRef = useRef<HTMLInputElement>(null);
  const editAvatarFileRef = useRef<HTMLInputElement>(null);
  const postMediaFileRef = useRef<HTMLInputElement>(null);
  const customMusicFileRef = useRef<HTMLInputElement>(null);
  const feedContainerRef = useRef<HTMLDivElement>(null);

  const isGuest = Boolean(currentChatUser.isGuest);

  function flashToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? '' : cur)), 3200);
  }

  const applySnapshot = useCallback((snap: RoScrollSnapshotResponse) => {
    setMyAccount(snap.myAccount);
    setAccounts(snap.accounts);
    setPosts(snap.posts);
    setFollowingAccountIds(snap.followingAccountIds || []);
    if (snap.myAccount) {
      setEditDisplayName(snap.myAccount.displayName);
      setEditHandle(snap.myAccount.handle);
      setEditBio(snap.myAccount.bio || '');
      setEditAvatarUrl(snap.myAccount.avatarUrl);
    }
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/bootstrap');
      applySnapshot(data);
      if (!data.myAccount && !currentChatUser.isGuest) {
        const seenKey = `rs_tour_seen_${currentChatUser.id}`;
        if (!localStorage.getItem(seenKey)) {
          setTourStep(1);
        }
      } else {
        setTourStep(null);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('WScroll yüklənmədi', lang),
      );
    } finally {
      setLoading(false);
    }
  }, [applySnapshot, currentChatUser.id, currentChatUser.isGuest, lang]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap, refreshTrigger]);

  useEffect(() => {
    if (isGuest) {
      if (tab === 'upload') setTab('feed');
      if (feedFilter !== 'all') setFeedFilter('all');
    }
  }, [isGuest, tab, feedFilter]);

  const visiblePosts = useMemo(() => {
    if (!isGuest && feedFilter === 'following' && myAccount) {
      return posts.filter((p) => p.followedByMe || p.authorId === myAccount.id);
    }
    return posts;
  }, [posts, feedFilter, myAccount, isGuest]);

  // Track active slide via scroll position
  function handleFeedScroll() {
    const el = feedContainerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== activeIndex && idx >= 0 && idx < visiblePosts.length) {
      setActiveIndex(idx);
    }
  }

  // Music Preview helper
  function togglePreviewTrack(track: RoScrollMusicTrack) {
    const aud = previewAudioRef.current;
    if (!aud) return;
    if (previewPlayingId === track.id) {
      aud.pause();
      setPreviewPlayingId(null);
      return;
    }
    aud.src = renderMusicTrackWavUrl(track.id);
    aud.loop = true;
    aud.volume = 0.85;
    aud.play().catch(() => {});
    setPreviewPlayingId(track.id);
  }

  function stopPreviewMusic() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPreviewPlayingId(null);
  }

  // Register RoScroll Account
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setAuthBusy(true);
    try {
      const snap = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/account/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: regDisplayName,
          handle: regHandle,
          password: regPassword,
          avatarUrl: regAvatarUrl,
          bio: regBio,
        }),
      });
      localStorage.setItem(`rs_tour_seen_${currentChatUser.id}`, '1');
      setTourStep(null);
      setRegPassword('');
      applySnapshot(snap);
      setTab('feed');
      flashToast(translateText('WScroll hesabınız yaradıldı!', lang));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Hesab yaradıla bilmədi', lang),
      );
    } finally {
      setAuthBusy(false);
    }
  }

  // Login RoScroll Account
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setAuthBusy(true);
    try {
      const snap = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/account/login', {
        method: 'POST',
        body: JSON.stringify({
          handle: loginHandle,
          password: loginPassword,
        }),
      });
      localStorage.setItem(`rs_tour_seen_${currentChatUser.id}`, '1');
      setTourStep(null);
      setLoginPassword('');
      applySnapshot(snap);
      setTab('feed');
      flashToast(translateText('WScroll hesabına daxil oldunuz!', lang));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Giriş uğursuz oldu', lang),
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRoScrollLogout() {
    try {
      const snap = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/account/logout', {
        method: 'POST',
      });
      applySnapshot(snap);
      setAuthMode('login');
      setTourStep(null);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Çıxış zamanı xəta baş verdi', lang),
      );
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setErrorMsg('');
    try {
      const snap = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/account/update', {
        method: 'POST',
        body: JSON.stringify({
          displayName: editDisplayName,
          handle: editHandle,
          bio: editBio,
          avatarUrl: editAvatarUrl,
          password: editPassword || undefined,
        }),
      });
      applySnapshot(snap);
      setEditPassword('');
      flashToast(translateText('WScroll profiliniz yeniləndi!', lang));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Profil yenilənmədi', lang),
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUploadMediaFile(
    e: React.ChangeEvent<HTMLInputElement>,
    purpose: 'reg-avatar' | 'edit-avatar' | 'post-media' | 'custom-music',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFile(true);
    setErrorMsg('');
    try {
      const { url, mediaType: uploadedType } = await uploadMediaFile(file);
      if (purpose === 'reg-avatar') {
        setRegAvatarUrl(url);
      } else if (purpose === 'edit-avatar') {
        setEditAvatarUrl(url);
      } else if (purpose === 'custom-music') {
        setSelectedMusic({
          id: null,
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || translateText('Öz musiqim', lang),
          url,
        });
        setMusicPickerOpen(false);
        flashToast(translateText('Musiqi yükləndi!', lang));
      } else {
        setUploadMediaType(uploadedType === 'video' ? 'video' : 'image');
        setUploadMediaUrl(url);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Fayl yüklənmədi', lang),
      );
    } finally {
      setUploadingFile(false);
    }
  }

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadMediaUrl || !uploadMediaType) {
      setErrorMsg(translateText('Əvvəlcə video və ya şəkil seçin', lang));
      return;
    }
    setPublishingPost(true);
    setErrorMsg('');
    stopPreviewMusic();
    try {
      const snap = await apiFetch<RoScrollSnapshotResponse>('/api/roscroll/posts', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: uploadMediaType,
          mediaUrl: uploadMediaUrl,
          caption: uploadCaption,
          musicId: selectedMusic?.id || null,
          musicTitle: selectedMusic?.title || null,
          musicUrl: selectedMusic?.url || null,
          muteOriginalAudio,
        }),
      });
      applySnapshot(snap);
      setUploadMediaType(null);
      setUploadMediaUrl(null);
      setUploadCaption('');
      setSelectedMusic(null);
      setTab('feed');
      setFeedFilter('all');
      setActiveIndex(0);
      if (feedContainerRef.current) feedContainerRef.current.scrollTo({ top: 0 });
      flashToast(translateText('Paylaşımınız WScroll-da yayımlandı!', lang));
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Paylaşılmadı', lang),
      );
    } finally {
      setPublishingPost(false);
    }
  }

  const handleToggleLike = useCallback(
    async (postId: string) => {
      if (isGuest) return;
      try {
        const res = await apiFetch<{ liked: boolean; likesCount: number }>(
          `/api/roscroll/posts/${postId}/like`,
          { method: 'POST' },
        );
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId ? { ...p, likedByMe: res.liked, likesCount: res.likesCount } : p,
          ),
        );
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error
            ? localizeServerMessage(err.message, lang)
            : translateText('Bəyənmək mümkün olmadı', lang),
        );
      }
    },
    [isGuest, lang],
  );

  const handleToggleFollow = useCallback(
    async (targetAccountId: string) => {
      if (isGuest) return;
      if (myAccount && targetAccountId === myAccount.id) {
        flashToast(translateText('Özünüzü takib edə bilməzsiniz', lang));
        return;
      }
      try {
        const res = await apiFetch<{
          following: boolean;
          targetAccountId: string;
          followersCount: number;
        }>(`/api/roscroll/accounts/${targetAccountId}/follow`, { method: 'POST' });

        setPosts((prev) =>
          prev.map((p) =>
            p.authorId === targetAccountId ? { ...p, followedByMe: res.following } : p,
          ),
        );
        setAccounts((prev) =>
          prev.map((a) =>
            a.id === targetAccountId ? { ...a, followersCount: res.followersCount } : a,
          ),
        );
        setFollowingAccountIds((prev) =>
          res.following
            ? prev.includes(targetAccountId)
              ? prev
              : [...prev, targetAccountId]
            : prev.filter((id) => id !== targetAccountId),
        );
        if (myAccount) {
          setMyAccount((prev) =>
            prev
              ? {
                  ...prev,
                  followingCount: Math.max(0, prev.followingCount + (res.following ? 1 : -1)),
                }
              : prev,
          );
        }
      } catch (err: unknown) {
        flashToast(
          err instanceof Error
            ? localizeServerMessage(err.message, lang)
            : translateText('Takib edilmədi', lang),
        );
      }
    },
    [myAccount, isGuest, lang],
  );

  const handleCountView = useCallback(async (postId: string) => {
    try {
      const res = await apiFetch<{ counted: boolean; viewsCount: number }>(
        `/api/roscroll/posts/${postId}/view`,
        { method: 'POST' },
      );
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, viewsCount: res.viewsCount } : p)),
      );
    } catch {
      // Ignore silent view tracking failure
    }
  }, []);

  const handleDeletePost = useCallback(
    async (postId: string) => {
      if (isGuest) return;
      try {
        const snap = await apiFetch<RoScrollSnapshotResponse>(`/api/roscroll/posts/${postId}`, {
          method: 'DELETE',
        });
        applySnapshot(snap);
        flashToast(translateText('Paylaşım silindi.', lang));
      } catch (err: unknown) {
        setErrorMsg(
          err instanceof Error
            ? localizeServerMessage(err.message, lang)
            : translateText('Silinmədi', lang),
        );
      }
    },
    [applySnapshot, isGuest, lang],
  );

  const openComments = useCallback(async (post: RoScrollPost) => {
    setCommentPost(post);
    setComments([]);
    setLoadingComments(true);
    try {
      const data = await apiFetch<{ comments: RoScrollComment[] }>(
        `/api/roscroll/posts/${post.id}/comments`,
      );
      setComments(data.comments);
    } catch {
      // Ignore
    } finally {
      setLoadingComments(false);
    }
  }, []);

  async function handleSendComment(e: React.FormEvent) {
    e.preventDefault();
    if (isGuest || !commentPost || !commentInput.trim()) return;
    setSendingComment(true);
    try {
      const res = await apiFetch<{ comment: RoScrollComment }>(
        `/api/roscroll/posts/${commentPost.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ content: commentInput.trim() }),
        },
      );
      setComments((prev) => [res.comment, ...prev]);
      setCommentInput('');
      setPosts((prev) =>
        prev.map((p) =>
          p.id === commentPost.id ? { ...p, commentsCount: p.commentsCount + 1 } : p,
        ),
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : translateText('Yorum göndərilmədi', lang),
      );
    } finally {
      setSendingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    if (isGuest || !commentPost) return;
    try {
      await apiFetch(`/api/roscroll/comments/${commentId}`, { method: 'DELETE' });
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === commentPost.id ? { ...p, commentsCount: Math.max(0, p.commentsCount - 1) } : p,
        ),
      );
    } catch {
      // Ignore
    }
  }

  const genres = useMemo(() => {
    const set = new Set<string>(['Hamısı']);
    for (const t of ROSCROLL_MUSIC_LIBRARY) set.add(t.genre);
    return Array.from(set);
  }, []);

  const filteredLibrary = useMemo(() => {
    if (musicGenre === 'Hamısı') return ROSCROLL_MUSIC_LIBRARY;
    return ROSCROLL_MUSIC_LIBRARY.filter((t) => t.genre === musicGenre);
  }, [musicGenre]);

  const viewingAccount = useMemo(
    () => (viewingAccountId ? accounts.find((a) => a.id === viewingAccountId) || null : null),
    [viewingAccountId, accounts],
  );

  const viewingAccountPosts = useMemo(
    () => (viewingAccountId ? posts.filter((p) => p.authorId === viewingAccountId) : []),
    [viewingAccountId, posts],
  );

  const myPosts = useMemo(
    () => (myAccount ? posts.filter((p) => p.authorId === myAccount.id) : []),
    [myAccount, posts],
  );

  const searchedAccounts = useMemo(() => {
    const q = userSearchQuery.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return accounts.slice(0, 12);
    return accounts.filter(
      (a) =>
        a.handle.toLowerCase().includes(q) ||
        a.displayName.toLowerCase().includes(q),
    );
  }, [accounts, userSearchQuery]);

  function jumpToPostInFeed(postId: string) {
    setFeedFilter('all');
    setViewingAccountId(null);
    setTab('feed');
    window.setTimeout(() => {
      const idx = posts.findIndex((p) => p.id === postId);
      if (idx >= 0 && feedContainerRef.current) {
        setActiveIndex(idx);
        feedContainerRef.current.scrollTo({
          top: idx * feedContainerRef.current.clientHeight,
          behavior: 'smooth',
        });
      }
    }, 60);
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center bg-[#07090F] text-sm font-medium text-slate-400">
        {tr('WScroll yüklənir...')}
      </div>
    );
  }

  // ONBOARDING / ACCOUNT GATE (Mandatory WScroll Account + Interactive Spotlight Tutorial)
  if (!myAccount && !isGuest) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-y-auto bg-[#07090F] p-4 text-white">
        {tourStep && (
          <RoScrollOnboardingTour
            step={tourStep}
            onNext={() => setTourStep((s) => (s === 1 ? 2 : 3))}
            onSkip={() => {
              localStorage.setItem(`rs_tour_seen_${currentChatUser.id}`, '1');
              setTourStep(null);
            }}
          />
        )}

        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111827] p-6 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-indigo-600 text-white shadow-lg">
                <Clapperboard className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-xl font-extrabold tracking-tight">WScroll</h1>
                <p className="text-xs text-slate-400">
                  {tr('Qısa videolar · Şəkillər · Musiqi axını')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setTourStep(1);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-white/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {tr('Öyrədici mod')}
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-black/40 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setErrorMsg('');
              }}
              className={`rounded-xl py-2.5 text-xs font-bold transition-colors ${
                authMode === 'register'
                  ? 'bg-rose-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tr('WScroll hesabı aç')}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setTourStep(null);
                setErrorMsg('');
              }}
              className={`rounded-xl py-2.5 text-xs font-bold transition-colors ${
                authMode === 'login'
                  ? 'bg-rose-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tr('Mövcud hesaba gir')}
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2.5 text-xs font-semibold text-red-300">
              {errorMsg}
            </div>
          )}

          {authMode === 'register' ? (
            <form onSubmit={handleRegister} className="mt-5 space-y-4">
              <div data-rs-tour="identity" className="space-y-3 rounded-2xl bg-white/[0.03] p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    {tr('Görünən ad')}
                  </label>
                  <input
                    type="text"
                    required
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="xxxxxxxx"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    {tr('Takma ad (@handle)')}
                  </label>
                  <NoSpaceInput
                    value={regHandle}
                    onChange={(v) => setRegHandle(v.replace(/^@+/, '').toLowerCase())}
                    placeholder="xxxxxxxx"
                  />
                </div>
              </div>

              <div data-rs-tour="security" className="space-y-3 rounded-2xl bg-white/[0.03] p-3.5">
                <div className="flex items-center gap-3">
                  <Avatar
                    src={regAvatarUrl}
                    name={regDisplayName || 'RS'}
                    size="lg"
                    borderId={currentChatUser.activeAvatarBorder}
                  />
                  <div className="flex flex-1 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => regAvatarFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-rose-400" />
                      {tr('Şəkil seç')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraTarget('reg-avatar')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"
                    >
                      <Camera className="h-3.5 w-3.5 text-blue-400" />
                      {tr('Kamera')}
                    </button>
                    <input
                      ref={regAvatarFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadMediaFile(e, 'reg-avatar')}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    {tr('WScroll şifrəsi (minimum 4 simvol, boşluqsuz)')}
                  </label>
                  <NoSpaceInput
                    type="password"
                    value={regPassword}
                    onChange={setRegPassword}
                    placeholder={tr('Şifrənizi yazın')}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    {tr('Qısa bio (istəyə bağlı)')}
                  </label>
                  <input
                    type="text"
                    value={regBio}
                    onChange={(e) => setRegBio(e.target.value)}
                    placeholder={tr('WChat oyunçusu və video yaradıcı')}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              <button
                data-rs-tour="submit"
                type="submit"
                disabled={authBusy || uploadingFile}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 py-3.5 text-sm font-extrabold text-white shadow-lg hover:from-rose-500 hover:to-pink-500 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {authBusy ? tr('Yaradılır...') : tr('WScroll Hesabı Yarat')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  {tr('Takma ad (@handle)')}
                </label>
                <NoSpaceInput
                  value={loginHandle}
                  onChange={(v) => setLoginHandle(v.replace(/^@+/, '').toLowerCase())}
                  placeholder="xxxxxxxx"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  {tr('WScroll şifrəsi')}
                </label>
                <NoSpaceInput
                  type="password"
                  value={loginPassword}
                  onChange={setLoginPassword}
                  placeholder={tr('Şifrənizi yazın')}
                />
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 py-3.5 text-sm font-extrabold text-white shadow-lg hover:bg-rose-700 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {authBusy ? tr('Yoxlanılır...') : tr('WScroll-a daxil ol')}
              </button>
            </form>
          )}
        </div>

        {cameraTarget === 'reg-avatar' && (
          <CameraModal
            photoOnly={true}
            onClose={() => setCameraTarget(null)}
            onCaptured={(url) => {
              setRegAvatarUrl(url);
              setCameraTarget(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center bg-[#07090F] text-white overflow-hidden">
      {/* Hidden audio element for music library preview */}
      <audio ref={previewAudioRef} />

      {/* Floating Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed top-[calc(env(safe-area-inset-top)+5.5rem)] left-1/2 z-[65] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#162033] px-4 py-2 text-xs font-bold text-white shadow-2xl"
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Stage (Mobile-aspect centered cinema stage) */}
      <div className="relative flex min-h-0 w-full max-w-[480px] flex-1 flex-col overflow-hidden bg-[#07090F] md:border-x md:border-white/10">
        {tab === 'feed' && (
          <>
            {/* Top Feed Switcher + Search Trigger */}
            <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center px-3">
              <div className="flex w-full items-center justify-between gap-2">
                <div className="w-9 shrink-0" />
                <div className="flex items-center justify-center gap-4">
                  {!isGuest && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setFeedFilter('following');
                          setActiveIndex(0);
                        }}
                        className={`pointer-events-auto pb-1 text-sm font-extrabold transition-colors drop-shadow ${
                          feedFilter === 'following'
                            ? 'border-b-2 border-white text-white'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {tr('İzlədiklərim')}
                      </button>
                      <span className="text-white/30">·</span>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFeedFilter('all');
                      setActiveIndex(0);
                    }}
                    className={`pointer-events-auto pb-1 text-sm font-extrabold transition-colors drop-shadow ${
                      feedFilter === 'all'
                        ? 'border-b-2 border-white text-white'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {tr('Kəşf et')}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  aria-label={tr('İstifadəçi axtar')}
                  title={tr('WScroll istifadəçi axtar')}
                  className="pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/45 text-white backdrop-blur-md hover:bg-black/70"
                >
                  {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
                </button>
              </div>

              <AnimatePresence>
                {searchOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="pointer-events-auto mt-2.5 w-full rounded-2xl border border-white/15 bg-[#0F1522]/95 p-3 shadow-2xl backdrop-blur-xl"
                  >
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        autoFocus
                        value={userSearchQuery}
                        onChange={(e) => setUserSearchQuery(e.target.value)}
                        placeholder={tr('İstifadəçi və ya @handle axtar...')}
                        className="w-full rounded-xl border border-white/15 bg-black/45 py-2 pr-8 pl-8 text-xs text-white placeholder:text-slate-400 outline-none focus:border-rose-500"
                      />
                      {userSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setUserSearchQuery('')}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="mt-2 max-h-60 overflow-y-auto space-y-1">
                      {searchedAccounts.length === 0 ? (
                        <div className="py-4 text-center text-xs text-slate-400">
                          {tr('İstifadəçi tapılmadı.')}
                        </div>
                      ) : (
                        searchedAccounts.map((acc) => {
                          const isFollowingAcc = followingAccountIds.includes(acc.id);
                          return (
                            <div
                              key={acc.id}
                              onClick={() => {
                                setSearchOpen(false);
                                setViewingAccountId(acc.id);
                              }}
                              className="flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 hover:bg-white/10"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Avatar
                                  src={acc.avatarUrl}
                                  name={acc.displayName}
                                  size="sm"
                                  borderId={acc.avatarBorder}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 text-xs font-bold text-white truncate">
                                    <span className="truncate">{acc.displayName}</span>
                                    <VerifiedBadges
                                      badges={acc.badges}
                                      isPlus={acc.isPlus}
                                      plusTier={acc.plusTier}
                                      sizeClass="h-3 w-3"
                                    />
                                  </div>
                                  <div className="truncate text-[11px] text-rose-400">
                                    {tr('@{handle} · {count} takibçi', {
                                      handle: acc.handle,
                                      count: formatCompactCount(acc.followersCount),
                                    })}
                                  </div>
                                </div>
                              </div>

                              {!isGuest && myAccount && acc.id !== myAccount.id && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleFollow(acc.id);
                                  }}
                                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                    isFollowingAcc
                                      ? 'border border-white/20 bg-white/10 text-white'
                                      : 'bg-rose-600 text-white hover:bg-rose-700'
                                  }`}
                                >
                                  {isFollowingAcc ? tr('İzlənilir') : tr('Takib et')}
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {visiblePosts.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white/5 text-rose-400">
                  <Clapperboard className="h-8 w-8" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold">
                  {feedFilter === 'following'
                    ? tr('İzlədiyiniz hesablarda paylaşım yoxdur')
                    : tr('Hələ WScroll videosu yoxdur')}
                </h3>
                <p className="mt-2 max-w-xs text-xs text-slate-400">
                  {isGuest
                    ? tr('Hazırda izləmək üçün paylaşım yoxdur.')
                    : feedFilter === 'following'
                      ? tr('«Kəşf et» bölməsinə keçib digər oyunçuları takib edə bilərsiniz.')
                      : tr('İlk videonu və ya şəkli musiqi ilə paylaşmaq üçün aşağıdakı «+» düyməsinə basın.')}
                </p>
                {!isGuest && (
                  <button
                    type="button"
                    onClick={() => (feedFilter === 'following' ? setFeedFilter('all') : setTab('upload'))}
                    className="mt-5 rounded-2xl bg-rose-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700"
                  >
                    {feedFilter === 'following' ? tr('Kəşf et-ə bax') : tr('İlk paylaşımı et')}
                  </button>
                )}
              </div>
            ) : (
              <div
                ref={feedContainerRef}
                onScroll={handleFeedScroll}
                className="flex-1 snap-y snap-mandatory overflow-y-scroll overscroll-contain scrollbar-none"
              >
                {visiblePosts.map((post, idx) => (
                  <RoScrollFeedSlide
                    key={post.id}
                    post={post}
                    isActive={tab === 'feed' && idx === activeIndex}
                    globalMuted={globalMuted}
                    myAccount={myAccount}
                    currentChatUser={currentChatUser}
                    onToggleMute={() => setGlobalMuted((m) => !m)}
                    onToggleLike={handleToggleLike}
                    onToggleFollow={handleToggleFollow}
                    onOpenComments={openComments}
                    onOpenAuthorProfile={(accId) => setViewingAccountId(accId)}
                    onDeletePost={handleDeletePost}
                    onCountView={handleCountView}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* UPLOAD VIDEO / PHOTO + 28 MUSIC TRACKS OR CUSTOM AUDIO */}
        {!isGuest && tab === 'upload' && (
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-extrabold">{tr('Yeni WScroll Paylaşımı')}</h2>
                <p className="text-xs text-slate-400">
                  {tr('Video və ya şəkil yükləyin, üzərinə musiqi əlavə edin')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopPreviewMusic();
                  setTab('feed');
                }}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handlePublishPost} className="space-y-4">
              {/* Media Picker / Live Preview */}
              {!uploadMediaUrl ? (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => postMediaFileRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-6 text-center hover:border-rose-500 hover:bg-rose-500/10"
                  >
                    <Upload className="h-7 w-7 text-rose-400" />
                    <span className="text-xs font-bold">
                      {uploadingFile ? tr('Yüklənir...') : tr('Qalereyadan Video / Şəkil')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => setCameraTarget('post-media')}
                    className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] p-6 text-center hover:border-blue-500 hover:bg-blue-500/10"
                  >
                    <Camera className="h-7 w-7 text-blue-400" />
                    <span className="text-xs font-bold">{tr('Kamera ilə çək')}</span>
                  </button>
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black">
                  {uploadMediaType === 'video' ? (
                    <video
                      src={uploadMediaUrl}
                      controls
                      muted={Boolean(selectedMusic && muteOriginalAudio)}
                      playsInline
                      className="max-h-72 w-full object-contain"
                    />
                  ) : (
                    <img
                      src={uploadMediaUrl}
                      alt={tr('Ön baxış')}
                      className="max-h-72 w-full object-contain"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUploadMediaUrl(null);
                      setUploadMediaType(null);
                    }}
                    className="absolute top-2 right-2 rounded-full bg-black/75 p-2 text-white hover:bg-red-600"
                    aria-label={tr('Mediyanı dəyiş')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <input
                ref={postMediaFileRef}
                type="file"
                accept="video/*,image/*"
                className="hidden"
                onChange={(e) => handleUploadMediaFile(e, 'post-media')}
              />

              {/* Caption */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  {tr('Açıqlama yazın')}
                </label>
                <textarea
                  rows={3}
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder={tr('Videonuz və ya şəkliniz haqqında yazın...')}
                  className="w-full resize-none rounded-2xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white outline-none focus:border-rose-500"
                />
              </div>

              {/* Music Attachment Bar */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Music className="h-4 w-4 shrink-0 text-rose-400" />
                    <span className="truncate text-xs font-bold">
                      {selectedMusic ? selectedMusic.title : tr('Musiqi əlavə et (28 hazır + yükləmə)')}
                    </span>
                  </div>
                  {selectedMusic ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopPreviewMusic();
                        setSelectedMusic(null);
                      }}
                      className="text-xs font-semibold text-red-400 hover:text-red-300"
                    >
                      {tr('Sil')}
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setMusicPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/15"
                  >
                    <Disc3 className="h-3.5 w-3.5 text-rose-400" />
                    {tr('Hazır musiqilər ({count})', { count: ROSCROLL_MUSIC_LIBRARY.length })}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => customMusicFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600/20 px-3 py-2 text-xs font-bold text-blue-300 hover:bg-blue-600/30"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {tr('Öz musiqini yüklə')}
                  </button>
                  <input
                    ref={customMusicFileRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => handleUploadMediaFile(e, 'custom-music')}
                  />
                </div>

                {selectedMusic && uploadMediaType === 'video' && (
                  <label className="flex items-center gap-2 pt-1 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={muteOriginalAudio}
                      onChange={(e) => setMuteOriginalAudio(e.target.checked)}
                      className="h-4 w-4 rounded accent-rose-600"
                    />
                    {tr('Videonun orijinal səsini bağla (yalnız seçilən musiqi səslənsin)')}
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={publishingPost || uploadingFile || !uploadMediaUrl}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 py-3.5 text-sm font-extrabold text-white shadow-lg hover:from-rose-500 hover:to-pink-500 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {publishingPost ? tr('Paylaşılır...') : tr('Paylaş')}
              </button>
            </form>
          </div>
        )}

        {/* ROSCROLL OWN PROFILE & SEPARATE PASSWORD SETTINGS */}
        {tab === 'profile' && (
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">{tr('WScroll Profilim')}</h2>
              {!isGuest && (
                <button
                  type="button"
                  onClick={handleRoScrollLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {tr('Hesabdan çıx')}
                </button>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-300">
                {errorMsg}
              </div>
            )}

            {/* Stats & Identity */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-center">
              <div className="flex justify-center">
                <Avatar
                  src={isGuest ? null : editAvatarUrl}
                  name={myAccount?.displayName || currentChatUser.username}
                  size="xl"
                  borderId={
                    isGuest ? 'none' : myAccount?.avatarBorder ?? currentChatUser.activeAvatarBorder
                  }
                />
              </div>
              <div className="mt-3 flex items-center justify-center gap-1 font-display text-lg font-extrabold">
                <span>{myAccount?.displayName || currentChatUser.username}</span>
                {!isGuest && myAccount && (
                  <VerifiedBadges
                    badges={myAccount.badges ?? currentChatUser.badges}
                    username={currentChatUser.username}
                    userId={currentChatUser.id}
                    isPlus={myAccount.isPlus ?? currentChatUser.isPlus}
                    plusTier={myAccount.plusTier ?? currentChatUser.plusTier}
                  />
                )}
              </div>
              <div className="text-xs font-semibold text-rose-400">
                @{myAccount?.handle || currentChatUser.username.toLowerCase()}
              </div>
              {!isGuest && myAccount?.bio && (
                <p className="mt-2 text-xs text-slate-400">{myAccount.bio}</p>
              )}

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
                <div>
                  <div className="font-mono-num text-base font-extrabold">
                    {formatCompactCount(myAccount?.followersCount || 0)}
                  </div>
                  <div className="text-[11px] text-slate-400">{tr('Takibçi')}</div>
                </div>
                <div>
                  <div className="font-mono-num text-base font-extrabold">
                    {formatCompactCount(myAccount?.followingCount || 0)}
                  </div>
                  <div className="text-[11px] text-slate-400">{tr('Takib')}</div>
                </div>
                <div>
                  <div className="font-mono-num text-base font-extrabold">
                    {formatCompactCount(myAccount?.totalLikesCount || 0)}
                  </div>
                  <div className="text-[11px] text-slate-400">{tr('Bəyənmə')}</div>
                </div>
              </div>
            </div>

            {isGuest ? (
              <div className="rounded-3xl border border-indigo-400/25 bg-indigo-500/10 p-4 text-xs leading-relaxed text-indigo-100">
                {tr('Tək istifadəlik hesabda yalnız WScroll videolarını izləmək mümkündür. Profil şəkli, istifadəçi adı, takma ad, biografi və paylaşım funksiyaları bağlıdır; hesabdan çıxdıqda bütün məlumatlar silinir.')}
              </div>
            ) : (
              <>
                {/* Edit WScroll Profile + Independent WScroll Password */}
                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-200">
                    <Settings className="h-4 w-4 text-rose-400" />
                    {tr('Profil və WScroll şifrə ayarları')}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => editAvatarFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-rose-400" />
                      {tr('WScroll şəkli seç')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraTarget('edit-avatar')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:bg-white/10"
                    >
                      <Camera className="h-3.5 w-3.5 text-blue-400" />
                      {tr('Kamera')}
                    </button>
                    <input
                      ref={editAvatarFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadMediaFile(e, 'edit-avatar')}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">{tr('Ad')}</label>
                      <input
                        type="text"
                        required
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-rose-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                        {tr('Takma ad (@handle)')}
                      </label>
                      <NoSpaceInput
                        value={editHandle}
                        onChange={(v) => setEditHandle(v.replace(/^@+/, '').toLowerCase())}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">{tr('Bio')}</label>
                    <input
                      type="text"
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      placeholder={tr('Özünüz haqqında...')}
                      className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-rose-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                      {tr('Yeni WScroll şifrəsi (WChat şifrənizə təsir etmir)')}
                    </label>
                    <NoSpaceInput
                      type="password"
                      value={editPassword}
                      onChange={setEditPassword}
                      placeholder={tr('Dəyişmək istəmirsinizsə boş buraxın')}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile || uploadingFile}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    {savingProfile ? tr('Yadda saxlanılır...') : tr('WScroll profilini yenilə')}
                  </button>
                </form>

                {/* User's own posts grid */}
                <div>
                  <h3 className="mb-2.5 text-xs font-bold text-slate-300">
                    {tr('Paylaşımlarım ({count})', { count: myPosts.length })}
                  </h3>
                  {myPosts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
                      {tr('Hələ paylaşım etməmisiniz.')}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      {myPosts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => jumpToPostInFeed(p.id)}
                          className="group relative aspect-[9/14] overflow-hidden rounded-xl bg-black"
                        >
                          {p.mediaType === 'video' ? (
                            <video src={p.mediaUrl} muted className="h-full w-full object-cover" />
                          ) : (
                            <img
                              src={p.mediaUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          )}
                          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1 text-[10px] font-bold">
                            <span className="inline-flex items-center gap-0.5">
                              <Eye className="h-3 w-3" />
                              {formatCompactCount(p.viewsCount)}
                            </span>
                            {p.mediaType === 'video' && <Video className="h-3 w-3 text-rose-400" />}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Bottom Dock Navigation (< 15% viewport height, clean dock) */}
        <nav className="z-20 flex h-14 shrink-0 items-center justify-around border-t border-white/10 bg-[#0B0F17]/95 px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              stopPreviewMusic();
              setTab('feed');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-4 text-[11px] font-bold ${
              tab === 'feed' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clapperboard className={`h-5 w-5 ${tab === 'feed' ? 'text-rose-500' : ''}`} />
            <span>{tr('Axın')}</span>
          </button>

          {!isGuest && (
            <button
              type="button"
              onClick={() => setTab('upload')}
              aria-label={tr('Yüklə')}
              className="flex h-10 w-14 items-center justify-center rounded-2xl bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-lg hover:from-rose-500 hover:to-pink-500"
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopPreviewMusic();
              setTab('profile');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-4 text-[11px] font-bold ${
              tab === 'profile' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserIcon className={`h-5 w-5 ${tab === 'profile' ? 'text-rose-500' : ''}`} />
            <span>{tr('Profilim')}</span>
          </button>
        </nav>
      </div>

      {/* 28-TRACK MUSIC PICKER MODAL */}
      <AnimatePresence>
        {musicPickerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="flex h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#111827] text-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <h3 className="font-display text-sm font-extrabold">
                    {tr('WScroll Musiqi Kitabxanası ({count})', { count: ROSCROLL_MUSIC_LIBRARY.length })}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {tr('Dinləyin və paylaşımınıza əlavə edin')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    stopPreviewMusic();
                    setMusicPickerOpen(false);
                  }}
                  className="rounded-xl p-2 text-slate-400 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 px-4 py-2.5">
                {genres.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setMusicGenre(g)}
                    className={`rounded-xl px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors ${
                      musicGenre === g
                        ? 'bg-rose-600 text-white'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {g === 'Hamısı' ? tr('Hamısı') : g}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {filteredLibrary.map((track) => {
                  const isPlaying = previewPlayingId === track.id;
                  const isSelected = selectedMusic?.id === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl p-2.5 transition-colors ${
                        isSelected
                          ? 'border border-rose-500/60 bg-rose-500/15'
                          : 'bg-white/[0.03] hover:bg-white/[0.07]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => togglePreviewTrack(track)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow"
                        style={{ backgroundColor: track.accentColor }}
                        aria-label={isPlaying ? tr('Dayandır') : tr('Dinlə')}
                      >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">{track.title}</div>
                        <div className="truncate text-[11px] text-slate-400">
                          {track.artist} · {track.genre} · {track.bpm} BPM
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          stopPreviewMusic();
                          setSelectedMusic({
                            id: track.id,
                            title: `${track.title} · ${track.artist}`,
                            url: null,
                          });
                          setMusicPickerOpen(false);
                        }}
                        className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                      >
                        {isSelected ? tr('Seçilib') : tr('Seç')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* COMMENTS DRAWER */}
      <AnimatePresence>
        {commentPost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCommentPost(null)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs"
          >
            <motion.div
              initial={{ y: 300 }}
              animate={{ y: 0 }}
              exit={{ y: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-[68dvh] w-full max-w-[480px] flex-col rounded-t-3xl border-t border-white/15 bg-[#111827] text-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                <span className="font-display text-sm font-extrabold">
                  {tr('Yorumlar ({count})', { count: comments.length })}
                </span>
                <button
                  type="button"
                  onClick={() => setCommentPost(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingComments ? (
                  <div className="py-10 text-center text-xs text-slate-400">{tr('Yüklənir...')}</div>
                ) : comments.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    {isGuest ? tr('Hələ yorum yoxdur.') : tr('Hələ yorum yoxdur. İlk yorumu siz yazın!')}
                  </div>
                ) : (
                  comments.map((c) => {
                    const canDel =
                      !isGuest &&
                      (currentChatUser.role === 'admin' ||
                        (myAccount &&
                          (c.authorId === myAccount.id || commentPost.authorId === myAccount.id)));
                    return (
                      <div key={c.id} className="flex items-start gap-2.5">
                        <Avatar
                          src={c.authorAvatarUrl}
                          name={c.authorDisplayName}
                          size="sm"
                          borderId={c.authorAvatarBorder}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-200">
                              <span>@{c.authorHandle}</span>
                              <VerifiedBadges
                                badges={c.authorBadges}
                                isPlus={c.authorIsPlus}
                                plusTier={c.authorPlusTier}
                                sizeClass="h-3.5 w-3.5"
                              />
                            </span>
                            <span className="font-mono-num text-[10px] text-slate-500">
                              {formatTime(c.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-300 break-words">{c.content}</p>
                        </div>
                        {canDel && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(c.id)}
                            className="p-1 text-slate-500 hover:text-red-400"
                            aria-label={tr('Yorumu sil')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {!isGuest && (
                <form
                  onSubmit={handleSendComment}
                  className="flex items-center gap-2 border-t border-white/10 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                >
                  <input
                    type="text"
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder={tr('Yorum yazın...')}
                    className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-xs text-white outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingComment || !commentInput.trim()}
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CREATOR PROFILE SHEET */}
      <AnimatePresence>
        {viewingAccount && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="flex h-[84dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#111827] text-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setViewingAccountId(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {tr('Geri')}
                </button>
                <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                  <span>@{viewingAccount.handle}</span>
                  <VerifiedBadges
                    badges={viewingAccount.badges}
                    isPlus={viewingAccount.isPlus}
                    plusTier={viewingAccount.plusTier}
                    sizeClass="h-3.5 w-3.5"
                  />
                </span>
                <div className="w-10" />
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div className="flex flex-col items-center text-center">
                  <Avatar
                    src={viewingAccount.avatarUrl}
                    name={viewingAccount.displayName}
                    size="xl"
                    borderId={viewingAccount.avatarBorder}
                  />
                  <h3 className="mt-3 flex items-center justify-center gap-1 font-display text-lg font-extrabold">
                    <span>{viewingAccount.displayName}</span>
                    <VerifiedBadges
                      badges={viewingAccount.badges}
                      isPlus={viewingAccount.isPlus}
                      plusTier={viewingAccount.plusTier}
                    />
                  </h3>
                  <div className="text-xs font-semibold text-rose-400">@{viewingAccount.handle}</div>
                  {viewingAccount.bio && (
                    <p className="mt-2 max-w-xs text-xs text-slate-300">{viewingAccount.bio}</p>
                  )}

                  <div className="mt-4 grid w-full grid-cols-3 gap-2 rounded-2xl bg-white/[0.04] p-3">
                    <div>
                      <div className="font-mono-num text-base font-extrabold">
                        {formatCompactCount(viewingAccount.followersCount)}
                      </div>
                      <div className="text-[11px] text-slate-400">{tr('Takibçi')}</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-base font-extrabold">
                        {formatCompactCount(viewingAccount.followingCount)}
                      </div>
                      <div className="text-[11px] text-slate-400">{tr('Takib')}</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-base font-extrabold">
                        {formatCompactCount(viewingAccount.totalLikesCount)}
                      </div>
                      <div className="text-[11px] text-slate-400">{tr('Bəyənmə')}</div>
                    </div>
                  </div>

                  {!isGuest && myAccount && viewingAccount.id !== myAccount.id && (
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(viewingAccount.id)}
                      className={`mt-4 inline-flex items-center gap-2 rounded-2xl px-6 py-2.5 text-xs font-extrabold transition-colors ${
                        followingAccountIds.includes(viewingAccount.id)
                          ? 'border border-white/20 bg-white/10 text-white'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
                      }`}
                    >
                      {followingAccountIds.includes(viewingAccount.id) ? (
                        <>
                          <UserCheck className="h-4 w-4" />
                          {tr('İzlənilir')}
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          {tr('Takib et')}
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {viewingAccountPosts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => jumpToPostInFeed(p.id)}
                      className="relative aspect-[9/14] overflow-hidden rounded-xl bg-black"
                    >
                      {p.mediaType === 'video' ? (
                        <video src={p.mediaUrl} muted className="h-full w-full object-cover" />
                      ) : (
                        <img src={p.mediaUrl} alt="" className="h-full w-full object-cover" />
                      )}
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-0.5">
                          <Eye className="h-3 w-3" />
                          {formatCompactCount(p.viewsCount)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CAMERA MODAL FOR EDIT AVATAR OR VIDEO/PHOTO CAPTURE */}
      {(cameraTarget === 'edit-avatar' || cameraTarget === 'post-media') && (
        <CameraModal
          photoOnly={cameraTarget === 'edit-avatar'}
          onClose={() => setCameraTarget(null)}
          onCaptured={(url, mediaType) => {
            if (cameraTarget === 'edit-avatar') {
              setEditAvatarUrl(url);
            } else {
              setUploadMediaUrl(url);
              setUploadMediaType(mediaType);
            }
            setCameraTarget(null);
          }}
        />
      )}
    </div>
  );
}

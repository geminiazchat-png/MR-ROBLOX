import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, CheckCheck, CornerUpLeft, Pause, Play, Trash2, Volume2, X } from 'lucide-react';
import { formatTime } from '../api';
import { useTr } from '../i18n';
import { ChatMessage, GAMING_MSG_THEMES, GamingMsgTheme, MessageDeliveryState, PublicUser } from '../types';
import { Avatar } from './Avatar';
import { MessageThemeFrame } from './MessageThemeFrame';
import { VerifiedBadges } from './VerifiedBadge';

interface ChatMessageBubbleProps {
  message: ChatMessage;
  sender: PublicUser | undefined;
  isMine: boolean;
  canDelete: boolean;
  showSenderHeader: boolean;
  deliveryState?: MessageDeliveryState;
  onImageClick: (url: string) => void;
  onReply?: (message: ChatMessage) => void;
  onSenderClick?: (sender: PublicUser) => void;
  onDeleteForEveryone: (messageId: string) => Promise<void>;
}

function VoiceNotePlayer({
  url,
  isDarkText,
}: {
  url: string;
  isDarkText: boolean;
}) {
  const tr = useTr();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playError, setPlayError] = useState(false);

  async function togglePlay(e: React.MouseEvent) {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    setPlayError(false);
    if (audio.paused) {
      try {
        audio.muted = false;
        audio.volume = 1;
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
        setPlayError(true);
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  return (
    <div className="flex min-w-[175px] sm:min-w-[215px] max-w-full items-center gap-2.5 py-0.5">
      <audio
        ref={audioRef}
        src={url}
        preload="auto"
        playsInline
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setProgress((e.currentTarget.currentTime / d) * 100);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
        onError={() => {
          setPlaying(false);
          setPlayError(true);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${
          isDarkText
            ? 'bg-slate-900/15 text-slate-900 hover:bg-slate-900/25'
            : 'bg-white/20 text-current hover:bg-white/30'
        }`}
      >
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
      </button>
      <div className="flex-1 space-y-1">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/20">
          <div
            className="h-full rounded-full bg-current transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] opacity-85 font-mono-num">
          <span className="flex items-center gap-1">
            <Volume2 className="h-3 w-3" />
            {playError ? tr('Səs oxunmadı') : tr('Səsli mesaj')}
          </span>
          <span>{duration ? `${Math.max(1, Math.round(duration))}s` : tr('Səs')}</span>
        </div>
      </div>
    </div>
  );
}

const SWIPE_TRIGGER_PX = 38;
const SWIPE_MAX_PX = 66;

export function ChatMessageBubble({
  message,
  sender,
  isMine,
  canDelete,
  showSenderHeader,
  deliveryState,
  onImageClick,
  onReply,
  onSenderClick,
  onDeleteForEveryone,
}: ChatMessageBubbleProps) {
  const tr = useTr();
  const theme = message.msgTheme || 'none';
  const isGamingTheme = GAMING_MSG_THEMES.includes(theme as GamingMsgTheme);
  const isGamingDarkScreen = theme === 'cyber_mech';
  const isGamingLightScreen = isGamingTheme && !isGamingDarkScreen;
  const isFrameTheme = theme === 'rainbow' || theme === 'neon';
  const isGold = theme === 'gold';
  const isGradientFill =
    theme === 'aurora' ||
    theme === 'crimson' ||
    theme === 'ocean' ||
    theme === 'galaxy' ||
    theme === 'emerald_pulse' ||
    theme === 'sunset_velvet';

  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragXRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const swipeRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    axis: 'pending' | 'horizontal' | 'vertical';
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    axis: 'pending',
  });
  const justHeldRef = useRef(false);
  const justSwipedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  function clearHoldTimer() {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }

  function handlePointerDown(e: React.PointerEvent) {
    if (e.button === 2) return;
    justHeldRef.current = false;
    justSwipedRef.current = false;
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      axis: 'pending',
    };
    if (canDelete) {
      clearHoldTimer();
      holdTimerRef.current = window.setTimeout(() => {
        justHeldRef.current = true;
        setMenuOpen(true);
      }, 480);
    }
  }

  function handlePointerMove(e: React.PointerEvent) {
    const s = swipeRef.current;
    if (s.pointerId !== e.pointerId) return;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;

    if (Math.abs(dx) > 9 || Math.abs(dy) > 9) {
      clearHoldTimer();
    }

    if (s.axis === 'vertical') return;

    if (s.axis === 'pending') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        s.axis = 'vertical';
        return;
      }
      if (dx > 10 && dx > Math.abs(dy) * 1.15 && onReply) {
        s.axis = 'horizontal';
        setDragging(true);
      } else {
        return;
      }
    }

    if (s.axis === 'horizontal') {
      const clamped = Math.max(0, Math.min(SWIPE_MAX_PX, dx * 0.72));
      dragXRef.current = clamped;
      setDragX(clamped);
    }
  }

  function handlePointerEnd(e: React.PointerEvent) {
    clearHoldTimer();
    const s = swipeRef.current;
    if (s.pointerId !== e.pointerId) return;

    const finalX = dragXRef.current;
    if (s.axis === 'horizontal') {
      justSwipedRef.current = true;
      if (finalX >= SWIPE_TRIGGER_PX && onReply) {
        try {
          navigator.vibrate?.(12);
        } catch {
          // Ignore vibration restriction
        }
        onReply(message);
      }
    }

    s.pointerId = null;
    s.axis = 'pending';
    dragXRef.current = 0;
    setDragging(false);
    setDragX(0);
  }

  function handleContextMenu(e: React.MouseEvent) {
    if (!canDelete) return;
    e.preventDefault();
    setMenuOpen((v) => !v);
  }

  async function confirmDelete(e: React.MouseEvent) {
    e.stopPropagation();
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeleteForEveryone(message.id);
      setMenuOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  const innerContent = (
    <div
      className={`${
        isGamingTheme ? 'text-sm leading-relaxed select-none sm:select-text' : 'px-3.5 py-2.5 text-sm leading-relaxed select-none sm:select-text'
      } ${
        isGamingTheme
          ? 'relative z-10'
          : isFrameTheme
            ? isMine
              ? 'rounded-[15px] bg-slate-900 text-white dark:bg-[#0D131F]'
              : 'rounded-[15px] bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100'
            : isGold || isGradientFill
              ? 'relative z-10'
              : isMine
                ? 'rounded-2xl rounded-br-sm bg-blue-600 text-white'
                : 'rounded-2xl rounded-bl-sm border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-[#161F2E] dark:text-slate-100'
      }`}
    >
      {/* Quoted Reply Header */}
      {message.replyTo && (
        <div
          className={`mb-1.5 rounded-lg border-l-2 px-2 py-1 text-[11px] leading-snug ${
            isGold
              ? 'border-amber-950/60 bg-amber-950/10 text-amber-950'
              : isGamingLightScreen
                ? 'border-blue-600 bg-slate-900/10 text-slate-800'
                : isGamingDarkScreen
                  ? 'border-emerald-300 bg-emerald-950/60 text-emerald-100'
                  : isMine || isFrameTheme || isGradientFill
                    ? 'border-white/70 bg-black/20 text-white'
                    : 'border-blue-500 bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200'
          }`}
        >
          <div className="font-bold truncate">{message.replyTo.senderName}</div>
          <div className="truncate opacity-85">
            {message.replyTo.snippet || tr('Media')}
          </div>
        </div>
      )}

      {message.type === 'image' && message.mediaUrl && (
        <button
          type="button"
          onClick={() => {
            if (justHeldRef.current || justSwipedRef.current) {
              justHeldRef.current = false;
              justSwipedRef.current = false;
              return;
            }
            onImageClick(message.mediaUrl!);
          }}
          className="mb-1.5 block overflow-hidden rounded-xl"
        >
          <img
            src={message.mediaUrl}
            alt={tr('Paylaşılan şəkil')}
            referrerPolicy="no-referrer"
            draggable={false}
            className="max-h-64 w-auto max-w-full rounded-xl object-cover transition-transform duration-200 hover:scale-[1.02]"
          />
        </button>
      )}

      {message.type === 'video' && message.mediaUrl && (
        <div className="mb-1.5 overflow-hidden rounded-xl bg-black">
          <video
            src={message.mediaUrl}
            controls
            playsInline
            className="max-h-64 w-full sm:max-w-[300px] rounded-xl"
          />
        </div>
      )}

      {message.type === 'audio' && message.mediaUrl && (
        <VoiceNotePlayer
          url={message.mediaUrl}
          isDarkText={isGold || isGamingLightScreen}
        />
      )}

      {message.content && (
        <p
          className={`whitespace-pre-wrap break-words ${
            /^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D\s]{1,12}$/u.test(
              message.content.trim(),
            ) &&
            !/[0-9a-zA-Z#*]/.test(message.content.trim())
              ? 'text-2xl leading-snug py-0.5'
              : ''
          }`}
        >
          {message.content}
        </p>
      )}

      <div
        className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono-num ${
          isGold
            ? 'text-amber-950/75'
            : isGamingLightScreen
              ? 'text-slate-600'
              : isGamingDarkScreen
                ? 'text-emerald-200/80'
                : isMine || isFrameTheme || isGradientFill
                  ? 'text-white/75'
                  : 'text-slate-400 dark:text-slate-500'
        }`}
      >
        <span>{formatTime(message.createdAt)}</span>
        {isMine && deliveryState && (
          <span
            title={
              deliveryState === 'read'
                ? tr('Oxundu')
                : deliveryState === 'delivered'
                  ? tr('Çatdırıldı')
                  : tr('Göndərildi')
            }
            className="inline-flex items-center"
          >
            {deliveryState === 'read' ? (
              <CheckCheck className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            ) : deliveryState === 'delivered' ? (
              <CheckCheck className="h-3.5 w-3.5 opacity-80 shrink-0" />
            ) : (
              <Check className="h-3.5 w-3.5 opacity-70 shrink-0" />
            )}
          </span>
        )}
      </div>
    </div>
  );

  const swipeReady = dragX >= SWIPE_TRIGGER_PX;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      style={{
        touchAction: 'pan-y',
        transform: dragX > 0 ? `translate3d(${dragX}px, 0, 0)` : undefined,
        transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onContextMenu={handleContextMenu}
      className={`relative flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
    >
      {/* Left Swipe Reply Indicator */}
      {dragX > 6 && (
        <div
          style={{
            opacity: Math.min(1, dragX / SWIPE_TRIGGER_PX),
            transform: `translate3d(${-dragX + 6}px, -50%, 0) scale(${swipeReady ? 1.12 : 0.9})`,
          }}
          className={`pointer-events-none absolute top-1/2 left-0 flex h-8 w-8 items-center justify-center rounded-full shadow-md transition-colors ${
            swipeReady
              ? 'bg-blue-600 text-white'
              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <CornerUpLeft className="h-4 w-4" />
        </div>
      )}

      {!isMine && (
        <div className="w-8 shrink-0">
          {showSenderHeader && (
            <Avatar
              src={sender?.avatarUrl}
              name={sender?.username || '?'}
              size="xs"
              borderId={sender?.activeAvatarBorder}
              onClick={sender && onSenderClick ? () => onSenderClick(sender) : undefined}
            />
          )}
        </div>
      )}

      <div
        title={
          canDelete
            ? tr('Cavab vermək üçün sağa sürüşdürün · Silmək üçün basılı saxlayın')
            : tr('Cavab vermək üçün sağa sürüşdürün')
        }
        className={`relative flex max-w-[78%] sm:max-w-[66%] flex-col ${
          isMine ? 'items-end' : 'items-start'
        }`}
      >
        {showSenderHeader && !isMine && (
          <button
            type="button"
            onClick={() => sender && onSenderClick?.(sender)}
            className="mb-1 ml-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:underline dark:text-slate-400"
          >
            <span>{sender?.username || tr('İstifadəçi')}</span>
            <VerifiedBadges
              badges={sender?.badges}
              username={sender?.username}
              userId={sender?.id}
              isPlus={sender?.isPlus}
              plusTier={sender?.plusTier}
            />
          </button>
        )}

        <AnimatePresence>
          {menuOpen && canDelete && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.94 }}
              className={`z-30 mb-1.5 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900 ${
                isMine ? 'self-end' : 'self-start'
              }`}
            >
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? tr('Silinir...') : tr('Hamıdan sil')}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label={tr('Bağla')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {isGamingTheme ? (
          <MessageThemeFrame theme={theme as GamingMsgTheme}>
            {innerContent}
          </MessageThemeFrame>
        ) : theme !== 'none' ? (
          <div className={`msg-theme-${theme}`}>{innerContent}</div>
        ) : (
          innerContent
        )}
      </div>
    </motion.div>
  );
}

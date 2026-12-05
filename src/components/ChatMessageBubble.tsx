import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Pause, Play, Trash2, Volume2, X } from 'lucide-react';
import { formatTime } from '../api';
import { ChatMessage, PublicUser } from '../types';
import { Avatar } from './Avatar';
import { isVerifiedAccount, VerifiedBadge } from './VerifiedBadge';

interface ChatMessageBubbleProps {
  message: ChatMessage;
  sender: PublicUser | undefined;
  isMine: boolean;
  canDelete: boolean;
  showSenderHeader: boolean;
  onImageClick: (url: string) => void;
  onDeleteForEveryone: (messageId: string) => Promise<void>;
}

function VoiceNotePlayer({ url, isGold }: { url: string; isGold: boolean }) {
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
          isGold
            ? 'bg-amber-950/20 text-amber-950 hover:bg-amber-950/30'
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
            {playError ? 'Səs oxunmadı' : 'Səsli mesaj'}
          </span>
          <span>{duration ? `${Math.max(1, Math.round(duration))}s` : 'Səs'}</span>
        </div>
      </div>
    </div>
  );
}

export function ChatMessageBubble({
  message,
  sender,
  isMine,
  canDelete,
  showSenderHeader,
  onImageClick,
  onDeleteForEveryone,
}: ChatMessageBubbleProps) {
  const theme = message.msgTheme || 'none';
  const isFrameTheme = theme === 'rainbow' || theme === 'neon';
  const isGold = theme === 'gold';
  const isGradientFill =
    theme === 'aurora' || theme === 'crimson' || theme === 'ocean' || theme === 'galaxy';

  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const justHeldRef = useRef(false);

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
    if (!canDelete) return;
    if (e.button === 2) return;
    justHeldRef.current = false;
    holdOriginRef.current = { x: e.clientX, y: e.clientY };
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      justHeldRef.current = true;
      setMenuOpen(true);
    }, 480);
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!holdOriginRef.current) return;
    const dx = Math.abs(e.clientX - holdOriginRef.current.x);
    const dy = Math.abs(e.clientY - holdOriginRef.current.y);
    if (dx > 10 || dy > 10) {
      clearHoldTimer();
    }
  }

  function handlePointerEnd() {
    clearHoldTimer();
    holdOriginRef.current = null;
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
      className={`px-3.5 py-2.5 text-sm leading-relaxed select-none sm:select-text ${
        isFrameTheme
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
      {message.type === 'image' && message.mediaUrl && (
        <button
          type="button"
          onClick={() => {
            if (justHeldRef.current) {
              justHeldRef.current = false;
              return;
            }
            onImageClick(message.mediaUrl!);
          }}
          className="mb-1.5 block overflow-hidden rounded-xl"
        >
          <img
            src={message.mediaUrl}
            alt="Paylaşılan şəkil"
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
        <VoiceNotePlayer url={message.mediaUrl} isGold={isGold} />
      )}

      {message.content && (
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
      )}

      <div
        className={`mt-1 text-right text-[10px] font-mono-num ${
          isGold
            ? 'text-amber-950/75'
            : isMine || isFrameTheme || isGradientFill
              ? 'text-white/75'
              : 'text-slate-400 dark:text-slate-500'
        }`}
      >
        {formatTime(message.createdAt)}
      </div>
    </div>
  );

  const senderVerified = isVerifiedAccount(sender?.username, sender?.id);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`relative flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
    >
      {!isMine && (
        <div className="w-8 shrink-0">
          {showSenderHeader && (
            <Avatar src={sender?.avatarUrl} name={sender?.username || '?'} size="xs" />
          )}
        </div>
      )}

      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onContextMenu={handleContextMenu}
        title={canDelete ? 'Silmək üçün basılı saxlayın' : undefined}
        className={`relative flex max-w-[78%] sm:max-w-[66%] flex-col ${
          isMine ? 'items-end' : 'items-start'
        }`}
      >
        {showSenderHeader && !isMine && (
          <span className="mb-1 ml-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>{sender?.username || 'İstifadəçi'}</span>
            {senderVerified && <VerifiedBadge />}
          </span>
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
                {deleting ? 'Silinir...' : 'Hamıdan sil'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Bağla"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {theme !== 'none' ? (
          <div className={`msg-theme-${theme}`}>{innerContent}</div>
        ) : (
          innerContent
        )}
      </div>
    </motion.div>
  );
}

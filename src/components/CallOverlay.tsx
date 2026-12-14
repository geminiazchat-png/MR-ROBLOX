import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { formatDuration } from '../api';
import { localizeServerMessage, useLanguage, useTr } from '../i18n';
import { PublicUser } from '../types';
import { Avatar } from './Avatar';
import { VerifiedBadges } from './VerifiedBadge';

export interface ActiveCallSession {
  status: 'outgoing' | 'incoming' | 'connected';
  peer: PublicUser;
  isVideo: boolean;
  muted: boolean;
  videoOff: boolean;
  connectedAt: number | null;
  error?: string;
}

interface CallOverlayProps {
  call: ActiveCallSession | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  audioBlocked?: boolean;
  onUnlockAudio?: () => void;
  onAccept: () => void;
  onReject: () => void;
  onHangup: () => void;
  onToggleMute: () => void;
  onToggleVideo: () => void;
}

export function CallOverlay({
  call,
  localStream,
  remoteStream,
  audioBlocked = false,
  onUnlockAudio,
  onAccept,
  onReject,
  onHangup,
  onToggleMute,
  onToggleVideo,
}: CallOverlayProps) {
  const tr = useTr();
  const [lang] = useLanguage();
  const [elapsed, setElapsed] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  const remoteVideoCount = remoteStream ? remoteStream.getVideoTracks().length : 0;
  const localVideoCount = localStream ? localStream.getVideoTracks().length : 0;

  // Always open full-screen when a new call starts or ends
  const callPeerId = call?.peer.id ?? null;
  useEffect(() => {
    setMinimized(false);
  }, [callPeerId]);

  useEffect(() => {
    const el = remoteVideoRef.current;
    if (!el) return;
    if (remoteStream && remoteStream.getVideoTracks().length > 0) {
      el.srcObject = new MediaStream(remoteStream.getVideoTracks());
      el.muted = true;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [remoteStream, remoteVideoCount, call?.isVideo, call?.status, minimized]);

  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    if (localStream && localStream.getVideoTracks().length > 0) {
      el.srcObject = new MediaStream(localStream.getVideoTracks());
      el.muted = true;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [localStream, localVideoCount, call?.isVideo, call?.status, minimized]);

  useEffect(() => {
    if (!call || call.status !== 'connected' || !call.connectedAt) {
      setElapsed(0);
      return;
    }
    const tick = () => {
      setElapsed(Math.max(0, Math.floor((Date.now() - call.connectedAt!) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [call]);

  // Distinct dual-tone telephone ringtone for incoming/outgoing calls
  useEffect(() => {
    if (!call || call.status === 'connected') return;
    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;
    const isIncoming = call.status === 'incoming';

    function playRingBurst() {
      try {
        if (!ctx) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          ctx = new AudioCtx();
        }
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        const freqs = isIncoming ? [440, 480] : [400, 450];
        const bursts = isIncoming ? [0, 0.28] : [0];

        for (const offset of bursts) {
          const dur = isIncoming ? 0.22 : 0.48;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(isIncoming ? 0.14 : 0.06, now + offset + 0.025);
          gain.gain.setValueAtTime(isIncoming ? 0.14 : 0.06, now + offset + dur - 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
          gain.connect(ctx.destination);

          for (const f of freqs) {
            const osc = ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, now + offset);
            osc.connect(gain);
            osc.start(now + offset);
            osc.stop(now + offset + dur + 0.02);
          }
        }
      } catch {
        // Autoplay restriction before user gesture
      }
    }

    playRingBurst();
    intervalId = window.setInterval(playRingBurst, isIncoming ? 1750 : 2100);

    return () => {
      if (intervalId) window.clearInterval(intervalId);
      if (ctx) ctx.close().catch(() => {});
    };
  }, [call?.status]);

  const showVideoStage = Boolean(call?.isVideo && call.status === 'connected');

  return (
    <AnimatePresence>
      {call && !minimized && (
        <motion.div
          key="call-fullscreen"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => {
            if (call.status === 'connected') onUnlockAudio?.();
          }}
          className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0f242e] via-[#0b141a] to-[#070d11] text-white"
        >
          {/* Fullscreen Remote Video Backdrop when connected video call */}
          {showVideoStage && (
            <div className="absolute inset-0 z-0 bg-slate-950">
              <video
                ref={remoteVideoRef}
                autoPlay
                muted
                playsInline
                onLoadedMetadata={(e) => {
                  e.currentTarget.play().catch(() => {});
                }}
                className="h-full w-full object-cover"
              />
              {remoteVideoCount === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-b from-[#0f242e] via-[#0b141a] to-[#070d11]">
                  <div className="relative">
                    <motion.span
                      animate={{ scale: [1, 1.32], opacity: [0.45, 0] }}
                      transition={{ repeat: Infinity, duration: 1.6, ease: 'easeOut' }}
                      className="absolute inset-0 rounded-2xl bg-emerald-500/35"
                    />
                    <Avatar
                      src={call.peer.avatarUrl}
                      name={call.peer.username}
                      size="xl"
                      borderId={call.peer.activeAvatarBorder}
                    />
                  </div>
                  <div className="text-sm font-medium text-slate-300">
                    {tr('Qarşı tərəfin kamerası gözlənilir...')}
                  </div>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 to-transparent" />
            </div>
          )}

          {/* Top Bar with Top-Right Minimize Button */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 rounded-2xl bg-black/30 px-3 py-1.5 backdrop-blur-md border border-white/10">
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
              <span className="truncate text-xs font-semibold text-white/90">
                {call.isVideo ? tr('WChat · Görüntülü Zəng') : tr('WChat · Səsli Zəng')}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMinimized(true);
              }}
              title={tr('Pəncərəni bağla (zəng davam edəcək)')}
              aria-label={tr('Pəncərəni bağla (zəng davam edəcək)')}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/20 bg-white/15 px-3 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-white/25 active:scale-95"
            >
              <Minimize2 className="h-4 w-4" />
              <span>{tr('Kiçilt')}</span>
            </button>
          </div>

          {/* Center Stage (WhatsApp Style Info & Voice Avatar) */}
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
            {!showVideoStage ? (
              <div className="flex flex-col items-center">
                <div className="relative mb-6">
                  {call.status !== 'connected' && (
                    <>
                      <motion.span
                        animate={{ scale: [1, 1.55], opacity: [0.5, 0] }}
                        transition={{ repeat: Infinity, duration: 1.7, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-2xl bg-emerald-400/35"
                      />
                      <motion.span
                        animate={{ scale: [1, 1.32], opacity: [0.6, 0] }}
                        transition={{ repeat: Infinity, duration: 1.7, delay: 0.45, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-2xl bg-emerald-400/40"
                      />
                    </>
                  )}
                  <div className="scale-125 sm:scale-150 transform">
                    <Avatar
                      src={call.peer.avatarUrl}
                      name={call.peer.username}
                      size="xl"
                      borderId={call.peer.activeAvatarBorder}
                    />
                  </div>
                </div>

                <h2 className="mt-4 flex items-center justify-center gap-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  <span>{call.peer.username}</span>
                  <VerifiedBadges
                    badges={call.peer.badges}
                    username={call.peer.username}
                    userId={call.peer.id}
                    isPlus={call.peer.isPlus}
                    plusTier={call.peer.plusTier}
                  />
                </h2>

                <div className="mt-2 flex items-center justify-center gap-2 text-sm font-semibold">
                  {call.status === 'incoming' && (
                    <span className="text-emerald-400">
                      {call.isVideo
                        ? tr('Gələn canlı görüntülü zəng...')
                        : tr('Gələn canlı səsli zəng...')}
                    </span>
                  )}
                  {call.status === 'outgoing' && (
                    <span className="text-sky-300">
                      {call.isVideo ? tr('Görüntülü zəng gedir...') : tr('Zəng gedir...')}
                    </span>
                  )}
                  {call.status === 'connected' && (
                    <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-1 text-emerald-300 backdrop-blur-md">
                      <Volume2 className="h-4 w-4" />
                      <span className="font-mono-num text-base">{formatDuration(elapsed)}</span>
                    </span>
                  )}
                </div>

                {call.status === 'connected' && !call.isVideo && (
                  <div className="mt-6 flex h-7 items-center justify-center gap-1.5">
                    {Array.from({ length: 20 }).map((_, idx) => (
                      <motion.span
                        key={idx}
                        animate={
                          call.muted
                            ? { height: 5 }
                            : { height: [6, 14 + ((idx * 7) % 14), 6] }
                        }
                        transition={{
                          repeat: Infinity,
                          duration: 0.75 + (idx % 4) * 0.14,
                          ease: 'easeInOut',
                        }}
                        className={`w-1.5 rounded-full ${
                          call.muted ? 'bg-slate-500' : 'bg-emerald-400'
                        }`}
                      />
                    ))}
                  </div>
                )}

                {call.error && (
                  <div className="mt-3 rounded-xl bg-red-500/20 px-3.5 py-1.5 text-xs font-semibold text-red-200">
                    {localizeServerMessage(call.error, lang)}
                  </div>
                )}
              </div>
            ) : (
              /* Connected video top-center peer badge */
              <div className="mb-auto mt-1 flex flex-col items-center">
                <div className="inline-flex items-center gap-1.5 rounded-2xl bg-black/45 px-4 py-1.5 backdrop-blur-md border border-white/15">
                  <span className="font-display text-sm sm:text-base font-bold">{call.peer.username}</span>
                  <VerifiedBadges
                    badges={call.peer.badges}
                    username={call.peer.username}
                    userId={call.peer.id}
                    isPlus={call.peer.isPlus}
                    plusTier={call.peer.plusTier}
                  />
                  <span className="text-white/50">·</span>
                  <span className="font-mono-num text-xs sm:text-sm font-semibold text-emerald-300">
                    {formatDuration(elapsed)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Local Camera Self-View PiP in Video Call */}
          {showVideoStage && (
            <div className="relative z-10 flex justify-end px-4 pb-3 sm:px-6">
              <div className="h-36 w-26 sm:h-44 sm:w-32 overflow-hidden rounded-2xl border-2 border-white/30 bg-slate-900 shadow-2xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => {});
                  }}
                  className={`h-full w-full object-cover ${
                    call.videoOff || localVideoCount === 0 ? 'hidden' : ''
                  }`}
                />
                {(call.videoOff || localVideoCount === 0) && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[11px] font-semibold text-slate-400">
                    <VideoOff className="h-5 w-5 text-slate-500" />
                    <span>{tr('Kamera bağlıdır')}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Dock (WhatsApp-style circular buttons) */}
          <div className="relative z-10 flex flex-col items-center gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {audioBlocked && call.status === 'connected' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnlockAudio?.();
                }}
                className="flex items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:bg-amber-300"
              >
                <Volume2 className="h-4 w-4" />
                {tr('Səsi aktivləşdirmək üçün toxunun')}
              </button>
            )}

            <div className="flex items-center justify-center gap-5 rounded-3xl border border-white/15 bg-black/45 px-7 py-4 shadow-2xl backdrop-blur-xl">
              {call.status === 'incoming' ? (
                <>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReject();
                    }}
                    title={tr('Rədd et')}
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-red-600 text-white shadow-xl hover:bg-red-700"
                  >
                    <PhoneOff className="h-6 w-6" />
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAccept();
                    }}
                    title={tr('Cavab ver')}
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl hover:bg-emerald-600"
                  >
                    {call.isVideo ? <Video className="h-6 w-6" /> : <Phone className="h-6 w-6" />}
                  </motion.button>
                </>
              ) : (
                <>
                  {call.status === 'connected' && call.isVideo && (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleVideo();
                      }}
                      title={call.videoOff ? tr('Kameranı aç') : tr('Kameranı bağla')}
                      className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors ${
                        call.videoOff
                          ? 'bg-white text-slate-900'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {call.videoOff ? (
                        <VideoOff className="h-5 w-5" />
                      ) : (
                        <Video className="h-5 w-5" />
                      )}
                    </motion.button>
                  )}
                  {call.status === 'connected' && (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMute();
                      }}
                      title={call.muted ? tr('Mikrofonu aç') : tr('Səsi bağla')}
                      className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors ${
                        call.muted
                          ? 'bg-white text-slate-900'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {call.muted ? (
                        <MicOff className="h-5 w-5" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </motion.button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onHangup();
                    }}
                    title={tr('Zəngi bitir')}
                    className="flex h-15 w-15 items-center justify-center rounded-full bg-red-600 text-white shadow-xl hover:bg-red-700"
                  >
                    <PhoneOff className="h-6 w-6" />
                  </motion.button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* Minimized Docked Call Bar (never ends call!) */}
      {call && minimized && (
        <motion.div
          key="call-minimized"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={() => {
            if (call.status === 'connected') onUnlockAudio?.();
          }}
          className="relative z-20 shrink-0 overflow-hidden border-b border-slate-200 bg-white/95 px-2.5 py-2 sm:px-6 sm:py-2.5 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-[#131A26]/95"
        >
          <div className="mx-auto max-w-2xl">
            {audioBlocked && call.status === 'connected' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnlockAudio?.();
                }}
                className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-400"
              >
                <Volume2 className="h-4 w-4" />
                {tr('Səsi aktivləşdirmək üçün toxunun')}
              </button>
            )}

            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <button
                type="button"
                onClick={() => setMinimized(false)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <div className="relative shrink-0">
                  <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#131A26]" />
                  <Avatar
                    src={call.peer.avatarUrl}
                    name={call.peer.username}
                    size="md"
                    borderId={call.peer.activeAvatarBorder}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 truncate font-display text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    <span className="truncate">{call.peer.username}</span>
                    <VerifiedBadges
                      badges={call.peer.badges}
                      username={call.peer.username}
                      userId={call.peer.id}
                      isPlus={call.peer.isPlus}
                      plusTier={call.peer.plusTier}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {call.status === 'connected' ? (
                      <>
                        <span>{call.isVideo ? tr('Görüntülü zəng') : tr('Səsli zəng')}</span>
                        <span>·</span>
                        <span className="font-mono-num">{formatDuration(elapsed)}</span>
                      </>
                    ) : (
                      <span>{call.status === 'incoming' ? tr('Gələn zəng...') : tr('Zəng gedir...')}</span>
                    )}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMinimized(false)}
                  title={tr('Tam ekran aç')}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tr('Tam ekran')}</span>
                </button>
                {call.status === 'connected' && call.isVideo && (
                  <button
                    type="button"
                    onClick={onToggleVideo}
                    title={call.videoOff ? tr('Kameranı aç') : tr('Kameranı bağla')}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                      call.videoOff
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {call.videoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  </button>
                )}
                {call.status === 'connected' && (
                  <button
                    type="button"
                    onClick={onToggleMute}
                    title={call.muted ? tr('Mikrofonu aç') : tr('Səsi bağla')}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                      call.muted
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {call.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={call.status === 'incoming' ? onReject : onHangup}
                  title={tr('Zəngi bitir')}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 text-white hover:bg-red-700"
                >
                  <PhoneOff className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

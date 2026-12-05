import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { formatDuration } from '../api';
import { PublicUser } from '../types';
import { Avatar } from './Avatar';
import { isVerifiedAccount, VerifiedBadge } from './VerifiedBadge';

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
  const [elapsed, setElapsed] = useState(0);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  const remoteVideoCount = remoteStream ? remoteStream.getVideoTracks().length : 0;
  const localVideoCount = localStream ? localStream.getVideoTracks().length : 0;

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
  }, [remoteStream, remoteVideoCount, call?.isVideo, call?.status]);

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
  }, [localStream, localVideoCount, call?.isVideo, call?.status]);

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

  // Subtle Web Audio ringtone when incoming or outgoing
  useEffect(() => {
    if (!call || call.status === 'connected') return;
    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;

    function playTone() {
      try {
        if (!ctx) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          ctx = new AudioCtx();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(call?.status === 'incoming' ? 520 : 420, ctx.currentTime);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.48);
      } catch {
        // Autoplay restriction before user gesture
      }
    }

    playTone();
    intervalId = window.setInterval(playTone, 1900);

    return () => {
      if (intervalId) window.clearInterval(intervalId);
      if (ctx) ctx.close().catch(() => {});
    };
  }, [call?.status]);

  const peerVerified = call ? isVerifiedAccount(call.peer.username, call.peer.id) : false;
  const showVideoStage = Boolean(call?.isVideo && call.status === 'connected');

  return (
    <AnimatePresence>
      {call && (
        <motion.div
          initial={{ opacity: 0, y: -24, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -24, scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          onClick={() => {
            if (call.status === 'connected') onUnlockAudio?.();
          }}
          className={`fixed top-4 right-4 left-4 z-50 mx-auto rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:border-slate-700/80 dark:bg-[#131A26]/95 ${
            showVideoStage ? 'max-w-lg' : 'max-w-md'
          }`}
        >
          {showVideoStage && (
            <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-xl bg-slate-950">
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
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/90 text-slate-300">
                  <Avatar src={call.peer.avatarUrl} name={call.peer.username} size="lg" />
                  <span className="text-xs font-medium">Kamera gözlənilir...</span>
                </div>
              )}

              {/* Local self-view PiP */}
              <div className="absolute right-2.5 bottom-2.5 h-24 w-32 overflow-hidden rounded-xl border border-white/25 bg-slate-900 shadow-lg">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  onLoadedMetadata={(e) => {
                    e.currentTarget.play().catch(() => {});
                  }}
                  className={`h-full w-full object-cover ${call.videoOff || localVideoCount === 0 ? 'hidden' : ''}`}
                />
                {(call.videoOff || localVideoCount === 0) && (
                  <div className="flex h-full w-full items-center justify-center px-1 text-center text-[11px] font-semibold text-slate-400">
                    Kamera bağlıdır
                  </div>
                )}
              </div>
            </div>
          )}

          {audioBlocked && call.status === 'connected' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUnlockAudio?.();
              }}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 shadow-sm hover:bg-amber-400"
            >
              <Volume2 className="h-4 w-4" />
              Səsi aktivləşdirmək üçün toxunun
            </button>
          )}

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="relative shrink-0">
              {call.status !== 'connected' && (
                <motion.span
                  animate={{ scale: [1, 1.38], opacity: [0.55, 0] }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-xl bg-emerald-500/40"
                />
              )}
              <Avatar src={call.peer.avatarUrl} name={call.peer.username} size="lg" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                <span className="truncate">{call.peer.username}</span>
                {peerVerified && <VerifiedBadge />}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                {call.status === 'incoming' && (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    {call.isVideo
                      ? 'Gələn canlı görüntülü zəng...'
                      : 'Gələn canlı səsli zəng...'}
                  </span>
                )}
                {call.status === 'outgoing' && (
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {call.isVideo ? 'Görüntülü zəng gedir...' : 'Zəng gedir...'}
                  </span>
                )}
                {call.status === 'connected' && (
                  <>
                    {call.isVideo ? (
                      <Video className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    )}
                    <span className="truncate font-semibold text-emerald-600 dark:text-emerald-400">
                      {call.isVideo ? 'Canlı görüntülü danışıq' : 'Canlı səsli danışıq'}
                    </span>
                    <span>·</span>
                    <span className="font-mono-num">{formatDuration(elapsed)}</span>
                  </>
                )}
              </div>
              {call.error && (
                <div className="mt-1 text-[11px] font-medium text-red-500">{call.error}</div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {call.status === 'incoming' ? (
                <>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={onReject}
                    title="Rədd et"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm hover:bg-red-700"
                  >
                    <PhoneOff className="h-4 w-4" />
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={onAccept}
                    title="Cavab ver"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                  >
                    {call.isVideo ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                  </motion.button>
                </>
              ) : (
                <>
                  {call.status === 'connected' && call.isVideo && (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={onToggleVideo}
                      title={call.videoOff ? 'Kameranı aç' : 'Kameranı bağla'}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                        call.videoOff
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {call.videoOff ? (
                        <VideoOff className="h-4 w-4" />
                      ) : (
                        <Video className="h-4 w-4" />
                      )}
                    </motion.button>
                  )}
                  {call.status === 'connected' && (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={onToggleMute}
                      title={call.muted ? 'Mikrofonu aç' : 'Səsi bağla'}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                        call.muted
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {call.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </motion.button>
                  )}
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={onHangup}
                    title="Zəngi bitir"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm hover:bg-red-700"
                  >
                    <PhoneOff className="h-4 w-4" />
                  </motion.button>
                </>
              )}
            </div>
          </div>

          {call.status === 'connected' && !call.isVideo && (
            <div className="mt-3 flex h-5 items-center justify-center gap-1 overflow-hidden rounded-lg bg-slate-100 px-3 dark:bg-slate-900/90">
              {Array.from({ length: 18 }).map((_, idx) => (
                <motion.span
                  key={idx}
                  animate={
                    call.muted
                      ? { height: 4 }
                      : { height: [4, 10 + ((idx * 7) % 10), 4] }
                  }
                  transition={{
                    repeat: Infinity,
                    duration: 0.75 + (idx % 4) * 0.14,
                    ease: 'easeInOut',
                  }}
                  className={`w-1 rounded-full ${
                    call.muted ? 'bg-slate-400' : 'bg-emerald-500'
                  }`}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

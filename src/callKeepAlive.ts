// Device-aware VoIP call keep-alive for iPhone (iOS Safari PWA), Android (Chrome), Windows & macOS
// Prevents background audio muting (both incoming playback and outgoing microphone capture)
// while keeping calls active until the browser/PWA itself is closed.

import { DeviceType, getSelectedDevice } from './deviceProfile';
import { translateText } from './i18n';

let audioCtx: AudioContext | null = null;
let oscNode: OscillatorNode | null = null;
let gainNode: GainNode | null = null;
let keepAliveAudioEl: HTMLAudioElement | null = null;
let keepAliveBlobUrl: string | null = null;
let keepAliveHeartbeatId: number | null = null;
let wakeLockSentinel: { release: () => Promise<void> } | null = null;
let activeKeepAlive = false;
let keepAliveStartedAt = 0;
let activeDeviceProfile: DeviceType = getSelectedDevice();

// Track failover WebAudio remote stream mirrors only when <audio>.play() is blocked in background
const failoverMirrors = new Map<
  HTMLMediaElement,
  { source: MediaStreamAudioSourceNode; gain: GainNode }
>();

export function setCallDeviceProfile(device: DeviceType) {
  activeDeviceProfile = device;
  ensureVoipAudioSession();
}

export function getCallDeviceProfile(): DeviceType {
  return activeDeviceProfile;
}

export function isIphoneCallMode(): boolean {
  if (activeDeviceProfile === 'iphone') return true;
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    const isClassicIos = /iphone|ipad|ipod/i.test(ua);
    const isIpadOs =
      navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
    return isClassicIos || isIpadOs;
  }
  return false;
}

export function ensureVoipAudioSession() {
  if (typeof navigator === 'undefined') return;
  try {
    const navAny = navigator as unknown as { audioSession?: { type?: string } };
    if (navAny.audioSession && 'type' in navAny.audioSession) {
      if (navAny.audioSession.type !== 'play-and-record') {
        navAny.audioSession.type = 'play-and-record';
      }
    }
  } catch {
    // Ignore if AudioSession API is unavailable or read-only
  }
}

function createSubAudibleWavBlobUrl(): string {
  // 2 seconds of 8kHz 16-bit mono PCM with an 18Hz sub-audible sine wave (+/- 180 / 32767)
  // Above Chromium/Android silence-detection floor so Android Foreground Media Service
  // does not suspend WebRTC microphone capture or remote audio playback when backgrounded.
  const sampleRate = 8000;
  const numSamples = sampleRate * 2;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 18 * i) / sampleRate) * 180);
    view.setInt16(44 + i * 2, sample, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function ensureKeepAliveAudioElement() {
  if (typeof document === 'undefined') return;
  // On iOS Safari, an extra <audio> element competes with WebRTC play-and-record audio route;
  // rely on navigator.audioSession = 'play-and-record' + MediaSession instead.
  if (isIphoneCallMode()) return;

  if (!keepAliveBlobUrl) {
    keepAliveBlobUrl = createSubAudibleWavBlobUrl();
  }
  if (!keepAliveAudioEl) {
    const el = document.createElement('audio');
    el.src = keepAliveBlobUrl;
    el.loop = true;
    el.volume = 0.25;
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    el.style.display = 'none';
    el.onpause = () => {
      if (activeKeepAlive && !isIphoneCallMode()) {
        el.play().catch(() => {});
      }
    };
    document.body.appendChild(el);
    keepAliveAudioEl = el;
  }
  keepAliveAudioEl.muted = false;
  keepAliveAudioEl.volume = 0.25;
  keepAliveAudioEl.play().catch(() => {});
}

function ensureAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function attachRemoteAudioFailover(el: HTMLAudioElement | null) {
  if (!el || !el.srcObject || failoverMirrors.has(el)) return;
  if (!(el.srcObject instanceof MediaStream)) return;
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const source = ctx.createMediaStreamSource(el.srcObject);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1, ctx.currentTime);
    source.connect(gain);
    gain.connect(ctx.destination);
    failoverMirrors.set(el, { source, gain });
  } catch {
    // Ignore WebAudio mirror failure
  }
}

export function detachRemoteAudioFailover(el: HTMLAudioElement | null) {
  if (!el) return;
  const entry = failoverMirrors.get(el);
  if (!entry) return;
  try {
    entry.source.disconnect();
    entry.gain.disconnect();
  } catch {
    // Ignore
  }
  failoverMirrors.delete(el);
}

export async function requestCallWakeLock() {
  if (!activeKeepAlive || document.visibilityState !== 'visible') return;
  try {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock && !wakeLockSentinel) {
      wakeLockSentinel = await nav.wakeLock.request('screen');
    }
  } catch {
    // Unsupported or denied
  }
}

export function resumeKeepAliveAudio() {
  if (!activeKeepAlive) return;
  ensureVoipAudioSession();
  try {
    if (!isIphoneCallMode() && keepAliveAudioEl && keepAliveAudioEl.paused) {
      keepAliveAudioEl.play().catch(() => {});
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  } catch {
    // Ignore
  }
}

export function primeCallKeepAlive(peerTitle: string, isVideo: boolean, onHangup?: () => void) {
  ensureVoipAudioSession();
  startCallKeepAlive(peerTitle, isVideo, onHangup);
}

export function startCallKeepAlive(
  peerTitle: string,
  isVideo: boolean,
  onHangup?: () => void,
) {
  if (!activeKeepAlive) {
    keepAliveStartedAt = Date.now();
  }
  activeKeepAlive = true;

  // 0. Lock iOS/WebKit AudioSession to duplex VoIP play-and-record
  ensureVoipAudioSession();

  // 1. Sub-audible looped PCM <audio> element holds Android/Desktop Media Foreground Service
  ensureKeepAliveAudioElement();

  // 2. MediaSession API signals Android Chrome, Desktop & iOS Safari that an active call is running
  try {
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: peerTitle,
          artist: 'WChat',
          album: translateText(isVideo ? 'Canlı Görüntülü Zəng' : 'Canlı Səsli Zəng'),
        });
      }
      ms.playbackState = 'playing';
      try {
        ms.setPositionState?.({
          duration: 86400,
          playbackRate: 1,
          position: Math.max(0, Math.floor((Date.now() - keepAliveStartedAt) / 1000)),
        });
      } catch {
        // Ignore if setPositionState unsupported
      }
      const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        try {
          ms.setActionHandler(action, handler);
        } catch {
          // Action not supported in this browser
        }
      };
      safeSet('play', () => {
        resumeKeepAliveAudio();
      });
      safeSet('pause', () => {
        ms.playbackState = 'playing';
        resumeKeepAliveAudio();
      });
      safeSet('stop', () => {
        onHangup?.();
      });
      safeSet('hangup' as MediaSessionAction, () => {
        onHangup?.();
      });
    }
  } catch {
    // Ignore MediaSession errors
  }

  // 3. Secondary Web Audio oscillator prevents OS audio thread suspension (non-iOS only)
  if (!isIphoneCallMode()) {
    try {
      const ctx = ensureAudioContext();
      if (ctx && !oscNode) {
        oscNode = ctx.createOscillator();
        gainNode = ctx.createGain();
        oscNode.frequency.setValueAtTime(19, ctx.currentTime);
        gainNode.gain.setValueAtTime(0.0005, ctx.currentTime);
        oscNode.connect(gainNode);
        gainNode.connect(ctx.destination);
        oscNode.start();
      }
    } catch {
      // Ignore Web Audio errors
    }
  }

  // 4. Frequent 3-second heartbeat while call is active keeps Android/Desktop audio threads awake
  if (!keepAliveHeartbeatId) {
    keepAliveHeartbeatId = window.setInterval(() => {
      if (!activeKeepAlive) return;
      resumeKeepAliveAudio();
      try {
        if ('mediaSession' in navigator) {
          navigator.mediaSession.setPositionState?.({
            duration: 86400,
            playbackRate: 1,
            position: Math.max(0, Math.floor((Date.now() - keepAliveStartedAt) / 1000)),
          });
        }
      } catch {
        // Ignore
      }
    }, 3000);
  }

  // 5. Screen WakeLock
  requestCallWakeLock();
}

export function stopCallKeepAlive() {
  activeKeepAlive = false;

  if (keepAliveHeartbeatId) {
    window.clearInterval(keepAliveHeartbeatId);
    keepAliveHeartbeatId = null;
  }

  Array.from(failoverMirrors.keys()).forEach((el) => detachRemoteAudioFailover(el));

  if (keepAliveAudioEl) {
    try {
      keepAliveAudioEl.onpause = null;
      keepAliveAudioEl.pause();
      keepAliveAudioEl.src = '';
      keepAliveAudioEl.remove();
    } catch {
      // Ignore
    }
    keepAliveAudioEl = null;
  }
  if (keepAliveBlobUrl) {
    try {
      URL.revokeObjectURL(keepAliveBlobUrl);
    } catch {
      // Ignore
    }
    keepAliveBlobUrl = null;
  }

  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
      const actions: MediaSessionAction[] = ['play', 'pause', 'stop'];
      for (const a of actions) {
        try {
          navigator.mediaSession.setActionHandler(a, null);
        } catch {
          // Ignore
        }
      }
      try {
        navigator.mediaSession.setActionHandler('hangup' as MediaSessionAction, null);
      } catch {
        // Ignore
      }
    }
  } catch {
    // Ignore
  }

  try {
    if (oscNode) {
      oscNode.stop();
      oscNode.disconnect();
      oscNode = null;
    }
    if (gainNode) {
      gainNode.disconnect();
      gainNode = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  } catch {
    // Ignore
  }

  try {
    if (wakeLockSentinel) {
      wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
  } catch {
    // Ignore
  }
}

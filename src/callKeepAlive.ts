// Helper to keep WebRTC calls alive in background on iOS Safari & Android Chrome
// using a real looped PCM WAV <audio> element (Android Foreground Media Service lock),
// MediaSession metadata + position state, Web Audio keepalive, and Screen WakeLock.

let audioCtx: AudioContext | null = null;
let oscNode: OscillatorNode | null = null;
let gainNode: GainNode | null = null;
let keepAliveAudioEl: HTMLAudioElement | null = null;
let keepAliveBlobUrl: string | null = null;
let keepAliveHeartbeatId: number | null = null;
let wakeLockSentinel: { release: () => Promise<void> } | null = null;
let activeKeepAlive = false;
let keepAliveStartedAt = 0;

function createInaudibleWavBlobUrl(): string {
  // 2 seconds of 8kHz 16-bit mono PCM with ultra-low 1-LSB alternating dither
  // so Android Chrome does not treat it as zero-audio and keeps Media Foreground Service alive.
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
    // Alternating +/- 2 out of 32767 (-84 dB, completely inaudible yet non-silent stream)
    view.setInt16(44 + i * 2, i % 2 === 0 ? 2 : -2, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function ensureKeepAliveAudioElement() {
  if (typeof document === 'undefined') return;
  if (!keepAliveBlobUrl) {
    keepAliveBlobUrl = createInaudibleWavBlobUrl();
  }
  if (!keepAliveAudioEl) {
    const el = document.createElement('audio');
    el.src = keepAliveBlobUrl;
    el.loop = true;
    el.volume = 0.03;
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    el.style.display = 'none';
    el.onpause = () => {
      if (activeKeepAlive) {
        el.play().catch(() => {});
      }
    };
    document.body.appendChild(el);
    keepAliveAudioEl = el;
  }
  keepAliveAudioEl.muted = false;
  keepAliveAudioEl.volume = 0.03;
  keepAliveAudioEl.play().catch(() => {});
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
  try {
    if (keepAliveAudioEl && keepAliveAudioEl.paused) {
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

  // 1. Real looped PCM <audio> element holds Android Chrome Foreground Media Service in background
  ensureKeepAliveAudioElement();

  // 2. MediaSession API signals Android Chrome & iOS Safari that an active call is running
  try {
    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: peerTitle,
          artist: 'ROBLOX CHAT',
          album: isVideo ? 'Canlı Görüntülü Zəng' : 'Canlı Səsli Zəng',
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

  // 3. Secondary Web Audio oscillator prevents OS audio thread suspension
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
        oscNode = audioCtx.createOscillator();
        gainNode = audioCtx.createGain();
        oscNode.frequency.setValueAtTime(110, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.00015, audioCtx.currentTime);
        oscNode.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscNode.start();
      }
    } else if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore Web Audio errors
  }

  // 4. Periodic heartbeat while call is active to keep Android MediaSession alive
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
    }, 10000);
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

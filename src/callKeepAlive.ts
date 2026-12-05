// Helper to keep WebRTC calls alive in background on iOS Safari & Android Chrome
// using MediaSession metadata, a near-silent Web Audio keepalive node, and Screen WakeLock.

let audioCtx: AudioContext | null = null;
let oscNode: OscillatorNode | null = null;
let gainNode: GainNode | null = null;
let wakeLockSentinel: { release: () => Promise<void> } | null = null;
let activeKeepAlive = false;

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
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore
  }
}

export function startCallKeepAlive(
  peerTitle: string,
  isVideo: boolean,
  onHangup?: () => void,
) {
  activeKeepAlive = true;

  // 1. MediaSession API signals iOS Safari & Android Chrome that an active voice call is running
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
        // Keep playing in background
        ms.playbackState = 'playing';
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

  // 2. Near-silent Web Audio node prevents mobile OS from suspending the audio thread when switching apps
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
        oscNode = audioCtx.createOscillator();
        gainNode = audioCtx.createGain();
        oscNode.frequency.setValueAtTime(120, audioCtx.currentTime);
        gainNode.gain.setValueAtTime(0.00001, audioCtx.currentTime);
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

  // 3. Screen WakeLock
  requestCallWakeLock();
}

export function stopCallKeepAlive() {
  activeKeepAlive = false;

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

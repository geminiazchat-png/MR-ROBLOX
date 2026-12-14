import { translateText } from './i18n';

export async function requestMediaStream(
  constraints: MediaStreamConstraints,
): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error(
      translateText('Brauzeriniz kamera və ya mikrofon girişini dəstəkləmir.'),
    );
  }

  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err: unknown) {
    const domErr = err as { name?: string; message?: string };
    const name = domErr?.name || '';

    // Retry with relaxed constraints if OverconstrainedError occurs
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: Boolean(constraints.audio),
          video: Boolean(constraints.video),
        });
      } catch (retryErr: unknown) {
        const retryDom = retryErr as { name?: string; message?: string };
        throw new Error(formatMediaErrorMessage(retryDom?.name, retryDom?.message));
      }
    }

    throw new Error(formatMediaErrorMessage(name, domErr?.message));
  }
}

function formatMediaErrorMessage(name?: string, rawMessage?: string): string {
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return translateText(
        'İcazə rədd edilib. Brauzerin yuxarı hissəsindəki kamera/mikrofon işarəsindən icazəni aktiv edin.',
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return translateText('Cihazınızda aktiv mikrofon və ya kamera tapılmadı.');
    case 'NotReadableError':
    case 'TrackStartError':
      return translateText('Mikrofon və ya kamera başqa tətbiq tərəfindən istifadə olunur.');
    case 'SecurityError':
      return translateText('Təhlükəsizlik məhdudiyyəti: mikrofon/kamera yalnız HTTPS üzərində işləyir.');
    case 'AbortError':
      return translateText('Cihaza qoşulma dayandırıldı. Yenidən cəhd edin.');
    default:
      return rawMessage
        ? translateText('Cihaz xətası: {rawMessage}', undefined, { rawMessage })
        : translateText('Mikrofon və ya kameraya qoşulmaq mümkün olmadı.');
  }
}

export function pickVideoRecorderOptions(): { mimeType?: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { ext: 'webm' };
  }
  const candidates = [
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, ext: c.ext };
      }
    } catch {
      // Ignore
    }
  }
  return { ext: 'webm' };
}

function pickAudioRecorderOptions(): { mimeType?: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { ext: 'webm' };
  }
  const candidates = [
    { mime: 'audio/webm;codecs=opus', ext: 'webm' },
    { mime: 'audio/webm', ext: 'webm' },
    { mime: 'audio/mp4', ext: 'm4a' },
    { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mime: 'audio/ogg', ext: 'ogg' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, ext: c.ext };
      }
    } catch {
      // Ignore
    }
  }
  return { ext: 'webm' };
}

function downsampleAndEncodeWav(
  chunks: Float32Array[],
  inputSampleRate: number,
  targetSampleRate = 24000,
): Blob {
  let totalLength = 0;
  for (const ch of chunks) totalLength += ch.length;

  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.length;
  }

  let samples = merged;
  let sampleRate = inputSampleRate;

  if (inputSampleRate > targetSampleRate && merged.length > 0) {
    const ratio = inputSampleRate / targetSampleRate;
    const newLength = Math.max(1, Math.round(merged.length / ratio));
    const resampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += merged[j];
        count++;
      }
      resampled[i] = count > 0 ? sum / count : merged[Math.min(start, merged.length - 1)];
    }
    samples = resampled;
    sampleRate = targetSampleRate;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  function writeStr(pos: number, str: string) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  }

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let writeOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(writeOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    writeOffset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface VoiceRecorderController {
  stop: () => Promise<{ blob: Blob; filename: string } | null>;
  cancel: () => void;
}

export async function startUniversalVoiceRecorder(
  stream: MediaStream,
): Promise<VoiceRecorderController> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (AudioCtx) {
    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      const pcmChunks: Float32Array[] = [];
      let stopped = false;

      processor.onaudioprocess = (ev) => {
        if (stopped) return;
        const input = ev.inputBuffer.getChannelData(0);
        if (input && input.length > 0) {
          pcmChunks.push(new Float32Array(input));
        }
      };

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      const cleanup = () => {
        stopped = true;
        try {
          processor.disconnect();
          silentGain.disconnect();
          source.disconnect();
        } catch {
          // Ignore
        }
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      };

      return {
        stop: async () => {
          const sampleRate = ctx.sampleRate || 44100;
          cleanup();
          if (pcmChunks.length === 0) return null;
          const blob = downsampleAndEncodeWav(pcmChunks, sampleRate);
          return { blob, filename: 'voice.wav' };
        },
        cancel: () => {
          pcmChunks.length = 0;
          cleanup();
        },
      };
    } catch {
      // Fall back to MediaRecorder below
    }
  }

  // Fallback: standard MediaRecorder with safe MIME negotiation
  const picked = pickAudioRecorderOptions();
  const recorder = picked.mimeType
    ? new MediaRecorder(stream, { mimeType: picked.mimeType })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start(200);

  return {
    stop: () =>
      new Promise((resolve) => {
        if (recorder.state === 'inactive') {
          stream.getTracks().forEach((t) => t.stop());
          resolve(null);
          return;
        }
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (chunks.length === 0) {
            resolve(null);
            return;
          }
          const mime = recorder.mimeType || picked.mimeType || 'audio/webm';
          const blob = new Blob(chunks, { type: mime });
          resolve({ blob, filename: `voice.${picked.ext}` });
        };
        recorder.stop();
      }),
    cancel: () => {
      chunks.length = 0;
      if (recorder.state !== 'inactive') {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
        };
        recorder.stop();
      } else {
        stream.getTracks().forEach((t) => t.stop());
      }
    },
  };
}

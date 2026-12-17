import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  getLocaleForLanguage,
  getStoredLanguage,
  localizeServerMessage,
  translateText,
} from './i18n';
import { PHONE_COUNTRIES } from './types';

export const ASSETS = {
  logo: '/wchat-logo.png',
  defaultGroup: '/src/assets/images/default_group_avatar_1796471596205.jpg',
  loginHero: '/src/assets/images/login_hero_art_1796471595981.jpg',
};

export interface RuntimeConfig {
  mode: 'supabase' | 'sqlite';
  realtimeMode: 'supabase' | 'ws';
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
};

let cachedRuntimeConfigPromise: Promise<RuntimeConfig> | null = null;
let cachedSupabaseClient: { key: string; client: SupabaseClient } | null = null;

export function fetchRuntimeConfig(): Promise<RuntimeConfig> {
  if (!cachedRuntimeConfigPromise) {
    cachedRuntimeConfigPromise = apiFetch<RuntimeConfig>('/api/config').catch(() => {
      const envUrl = import.meta.env.VITE_SUPABASE_URL || null;
      const envAnon = import.meta.env.VITE_SUPABASE_ANON_KEY || null;
      const hasRealtimeEnv = Boolean(envUrl && envAnon);
      return {
        mode: hasRealtimeEnv ? 'supabase' : 'sqlite',
        realtimeMode: hasRealtimeEnv ? 'supabase' : 'ws',
        supabaseUrl: envUrl,
        supabaseAnonKey: envAnon,
      };
    });
  }
  return cachedRuntimeConfigPromise;
}

export function getBrowserSupabaseClient(url: string, anonKey: string): SupabaseClient {
  const cacheKey = `${url}::${anonKey}`;
  if (!cachedSupabaseClient || cachedSupabaseClient.key !== cacheKey) {
    cachedSupabaseClient = {
      key: cacheKey,
      client: createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }
  return cachedSupabaseClient.client;
}

function inferMimeType(file: Blob | File, filename: string): string {
  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw) return raw;
  const nameToUse = file instanceof File ? file.name : filename;
  const ext = nameToUse.split('.').pop()?.toLowerCase() || '';
  return EXT_TO_MIME[ext] || 'application/octet-stream';
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'RobloxChat');
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (res.ok) {
        throw new Error(translateText('Serverdən gözlənilməz cavab formatı gəldi'));
      }
    }
  }
  if (!res.ok) {
    const lang = getStoredLanguage();
    const rawErr = typeof data.error === 'string' ? data.error : '';
    const errMsg = rawErr
      ? localizeServerMessage(rawErr, lang)
      : translateText('Xəta baş verdi ({status})', lang, { status: res.status });
    const err = new Error(errMsg) as Error & {
      rawMessage?: string;
      data?: Record<string, unknown>;
    };
    if (rawErr) err.rawMessage = rawErr;
    err.data = data;
    throw err;
  }
  return data as T;
}

const STANDARD_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

async function prepareUploadFile(
  file: Blob | File,
  filename: string,
): Promise<{ payload: Blob | File; filename: string; mimeType: string }> {
  const mimeType = inferMimeType(file, filename);
  const nameToUse = file instanceof File ? file.name : filename;
  const needsCanvasConversion =
    mimeType.startsWith('image/') &&
    mimeType !== 'image/gif' &&
    (!STANDARD_IMAGE_MIMES.has(mimeType) || file.size > 3.5 * 1024 * 1024);

  if (needsCanvasConversion && typeof document !== 'undefined') {
    try {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('decode-failed'));
          el.src = objectUrl;
        });
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const converted = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
          );
          if (converted && converted.size > 0) {
            const base = nameToUse.replace(/\.[^.]+$/, '') || 'image';
            const jpegFile = new File([converted], `${base}.jpg`, { type: 'image/jpeg' });
            return { payload: jpegFile, filename: `${base}.jpg`, mimeType: 'image/jpeg' };
          }
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      // Fall back to original file if browser cannot canvas-decode
    }
  }

  return { payload: file, filename: nameToUse, mimeType };
}

export async function uploadMediaFile(
  file: Blob | File,
  filename = 'media.bin',
): Promise<{ url: string; mediaType: 'image' | 'video' | 'audio'; mimeType: string }> {
  const prepared = await prepareUploadFile(file, filename);
  const inferredMime = prepared.mimeType;

  try {
    const signRes = await apiFetch<
      | { mode: 'multipart' }
      | {
          mode: 'supabase-signed';
          path: string;
          token: string;
          publicUrl: string;
          mediaType: 'image' | 'video' | 'audio';
          mimeType: string;
        }
    >('/api/upload/sign', {
      method: 'POST',
      body: JSON.stringify({ mimeType: inferredMime }),
    });

    if (signRes.mode === 'supabase-signed') {
      const cfg = await fetchRuntimeConfig();
      if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
        const supabase = getBrowserSupabaseClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
        const { error } = await supabase.storage
          .from('roblox-chat-media')
          .uploadToSignedUrl(signRes.path, signRes.token, prepared.payload, {
            contentType: signRes.mimeType,
          });
        if (!error) {
          return {
            url: signRes.publicUrl,
            mediaType: signRes.mediaType,
            mimeType: signRes.mimeType,
          };
        }
      }
    }
  } catch (err: unknown) {
    // Only halt early on explicit unsupported-format validation errors; otherwise fall back to /api/upload
    const rawMsg =
      err instanceof Error
        ? (err as Error & { rawMessage?: string }).rawMessage || err.message
        : '';
    if (rawMsg.includes('Dəstəklənməyən')) {
      throw err;
    }
  }

  const form = new FormData();
  if (prepared.payload instanceof File) {
    form.append('file', prepared.payload);
  } else {
    form.append('file', prepared.payload, prepared.filename);
  }

  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: {
      'X-Requested-With': 'RobloxChat',
    },
    body: form,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const lang = getStoredLanguage();
    const errMsg =
      typeof data.error === 'string'
        ? localizeServerMessage(data.error, lang)
        : translateText('Fayl yüklənə bilmədi', lang);
    throw new Error(errMsg);
  }
  return data;
}

export function stripSpaces(value: string): string {
  return value.replace(/\s+/g, '');
}

export function formatPhoneMask(raw: string, prevValue = ''): string {
  let input = raw;
  if (
    prevValue &&
    input.length === prevValue.length - 1 &&
    prevValue.endsWith('-') &&
    !input.endsWith('-')
  ) {
    input = input.slice(0, -1);
  }
  const digits = input.replace(/\D/g, '').slice(0, 9);
  if (digits.length === 0) return '';
  if (digits.length < 2) return digits;
  if (digits.length === 2) return `${digits}-`;
  if (digits.length < 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  if (digits.length === 5) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-`;
  if (digits.length < 7) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
  if (digits.length === 7) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5, 7)}-`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5, 7)}-${digits.slice(7, 9)}`;
}

const SORTED_DIAL_CODES = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

export function formatPhoneDisplay(raw: string): string {
  const clean = String(raw || '').replace(/\s+/g, '');
  if (!clean) return '';
  for (const c of SORTED_DIAL_CODES) {
    if (clean.startsWith(c.dialCode)) {
      const localMasked = formatPhoneMask(clean.slice(c.dialCode.length)).replace(/-+$/, '');
      return localMasked ? `${c.dialCode} ${localMasked}` : c.dialCode;
    }
  }
  const masked = formatPhoneMask(clean).replace(/-+$/, '');
  return masked || clean;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(getLocaleForLanguage(), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatLastSeen(ts?: number | null): string {
  const lang = getStoredLanguage();
  if (!ts || !Number.isFinite(ts) || ts <= 0) return translateText('Oflayn', lang);
  const d = new Date(ts);
  const now = new Date();
  const timeStr = d.toLocaleTimeString(getLocaleForLanguage(lang), {
    hour: '2-digit',
    minute: '2-digit',
  });
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / (24 * 60 * 60 * 1000));

  if (dayDiff === 0) {
    return translateText('Son görülmə: bugün {time}', lang, { time: timeStr });
  }
  if (dayDiff === 1) {
    return translateText('Son görülmə: dünən {time}', lang, { time: timeStr });
  }
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  if (d.getFullYear() === now.getFullYear()) {
    return translateText('Son görülmə: {date} · {time}', lang, {
      date: `${dd}.${mm}`,
      time: timeStr,
    });
  }
  return translateText('Son görülmə: {date} · {time}', lang, {
    date: `${dd}.${mm}.${d.getFullYear()}`,
    time: timeStr,
  });
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ASSETS = {
  logo: '/src/assets/images/roblox_chat_logo_1796471595954.jpg',
  defaultGroup: '/src/assets/images/default_group_avatar_1796471596205.jpg',
  loginHero: '/src/assets/images/login_hero_art_1796471595981.jpg',
};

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
        throw new Error('Serverdən gözlənilməz cavab formatı gəldi');
      }
    }
  }
  if (!res.ok) {
    const errMsg = typeof data.error === 'string' ? data.error : `Xəta baş verdi (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function uploadMediaFile(
  file: Blob | File,
  filename = 'media.bin',
): Promise<{ url: string; mediaType: 'image' | 'video' | 'audio'; mimeType: string }> {
  const form = new FormData();
  if (file instanceof File) {
    form.append('file', file);
  } else {
    form.append('file', file, filename);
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
    throw new Error(data.error || 'Fayl yüklənə bilmədi');
  }
  return data;
}

export function stripSpaces(value: string): string {
  return value.replace(/\s+/g, '');
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('az-AZ', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

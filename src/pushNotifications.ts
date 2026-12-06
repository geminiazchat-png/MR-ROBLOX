import { useEffect, useState } from 'react';
import { apiFetch } from './api';

export type PushCapabilityStatus =
  | 'unsupported'
  | 'ios-needs-install'
  | 'default'
  | 'granted'
  | 'denied';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iphone|ipad|ipod/i.test(ua);
  const isIpadOs =
    navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
  return isClassicIos || isIpadOs;
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const displayStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as { standalone?: boolean }).standalone);
  return displayStandalone || iosStandalone;
}

export function getPushCapabilityStatus(): PushCapabilityStatus {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unsupported';
  }
  if (isIosDevice() && !isStandaloneMode()) {
    return 'ios-needs-install';
  }
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof Notification === 'undefined'
  ) {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted') return 'granted';
  if (perm === 'denied') return 'denied';
  return 'default';
}

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegisterPromise) {
    swRegisterPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => null);
  }
  return swRegisterPromise;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function subscribeWithRegistration(reg: ServiceWorkerRegistration): Promise<void> {
  const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/vapid-public-key');
  if (!publicKey) throw new Error('Bildiriş açarı tapılmadı');

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Cihaz bildiriş abunəliyi yaradıla bilmədi');
  }

  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    }),
  });
}

export async function syncPushSubscription(): Promise<{
  ok: boolean;
  status: PushCapabilityStatus;
}> {
  const status = getPushCapabilityStatus();
  if (status !== 'granted') {
    return { ok: false, status };
  }
  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg) return { ok: false, status: 'unsupported' };
    await subscribeWithRegistration(reg);
    return { ok: true, status: 'granted' };
  } catch {
    return { ok: false, status };
  }
}

export async function requestAndEnablePush(): Promise<{
  ok: boolean;
  status: PushCapabilityStatus;
  error?: string;
}> {
  const current = getPushCapabilityStatus();
  if (current === 'ios-needs-install') {
    return {
      ok: false,
      status: current,
      error:
        'iPhone-da bildiriş almaq üçün əvvəlcə Safari-də Paylaş -> "Ana Ekrana Əlavə Et" edin və tətbiqi Ana ekrandan açın.',
    };
  }
  if (current === 'unsupported') {
    return {
      ok: false,
      status: current,
      error: 'Bu brauzer telefon bildirişlərini dəstəkləmir.',
    };
  }
  if (current === 'denied') {
    return {
      ok: false,
      status: current,
      error:
        'Bildiriş icazəsi əvvəllər rədd edilib. Telefonunuzun/brauzerinizin ayarlarından ROBLOX CHAT bildirişlərinə icazə verin.',
    };
  }

  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg) {
      return {
        ok: false,
        status: 'unsupported',
        error: 'Service Worker işə salına bilmədi.',
      };
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        status: permission === 'denied' ? 'denied' : 'default',
        error:
          permission === 'denied'
            ? 'Bildiriş icazəsi bloklandı. Ayarlardan icazə verə bilərsiniz.'
            : 'Bildiriş icazəsi təsdiqlənmədi.',
      };
    }

    await subscribeWithRegistration(reg);
    return { ok: true, status: 'granted' };
  } catch (err: unknown) {
    return {
      ok: false,
      status: getPushCapabilityStatus(),
      error:
        err instanceof Error ? err.message : 'Bildiriş abunəliyi aktiv edilə bilmədi.',
    };
  }
}

export async function unsubscribeCurrentDevicePush(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg || !reg.pushManager) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  } catch {
    // Ignore
  }
}

export function clearRoomNotifications(roomKey: string | null): void {
  if (!roomKey || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const ctrl = navigator.serviceWorker.controller;
  if (ctrl) {
    ctrl.postMessage({ type: 'rc-clear-room-notifs', roomKey });
    return;
  }
  navigator.serviceWorker.ready
    .then((reg) => {
      reg.active?.postMessage({ type: 'rc-clear-room-notifs', roomKey });
    })
    .catch(() => {});
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneMode());
  const isIOS = isIosDevice();

  useEffect(() => {
    registerServiceWorker();

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const installedHandler = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  async function promptInstall(): Promise<boolean> {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
      return true;
    }
    return false;
  }

  return {
    canInstall: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}

import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { translateText } from './i18n';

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

export interface PendingPushNavigation {
  roomKey: string;
  kind: 'message' | 'call';
  callerId?: string;
  groupId?: string;
  isVideo?: boolean;
  autoAccept?: boolean;
  ts: number;
}

const PENDING_NAV_STORAGE_KEY = 'rc_pending_push_nav';
let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let swMessageListenerBound = false;

function savePendingPushNav(nav: PendingPushNavigation) {
  try {
    sessionStorage.setItem(PENDING_NAV_STORAGE_KEY, JSON.stringify(nav));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('rc-push-nav', { detail: nav }));
  }
}

function bindSwMessageListener() {
  if (swMessageListenerBound || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swMessageListenerBound = true;
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object' || msg.type !== 'rc-open-room') return;
    const roomKey = typeof msg.roomKey === 'string' ? msg.roomKey : '';
    const kind = msg.kind === 'call' ? 'call' : 'message';
    if (!roomKey && kind !== 'call') return;
    savePendingPushNav({
      roomKey,
      kind,
      callerId: typeof msg.callerId === 'string' ? msg.callerId : undefined,
      groupId: typeof msg.groupId === 'string' ? msg.groupId : undefined,
      isVideo: Boolean(msg.isVideo),
      autoAccept: Boolean(msg.autoAccept),
      ts: typeof msg.ts === 'number' ? msg.ts : Date.now(),
    });
  });
}

export function readAndClearPendingPushNav(): PendingPushNavigation | null {
  if (typeof window === 'undefined') return null;

  // 1) Check query string from openWindow()
  try {
    const url = new URL(window.location.href);
    const room = url.searchParams.get('room') || '';
    const isCall = url.searchParams.get('call') === '1';
    const callerId = url.searchParams.get('callerId') || '';
    const groupId = url.searchParams.get('groupId') || '';
    const isVideo = url.searchParams.get('video') === '1';
    const autoAccept = url.searchParams.get('autoAccept') === '1';
    if (room || isCall || callerId) {
      url.searchParams.delete('room');
      url.searchParams.delete('call');
      url.searchParams.delete('callerId');
      url.searchParams.delete('groupId');
      url.searchParams.delete('video');
      url.searchParams.delete('autoAccept');
      const cleaned = url.pathname + (url.search ? url.search : '') + url.hash;
      window.history.replaceState({}, '', cleaned || '/');
      try {
        sessionStorage.removeItem(PENDING_NAV_STORAGE_KEY);
      } catch {
        // Ignore
      }
      return {
        roomKey: room,
        kind: isCall ? 'call' : 'message',
        callerId: callerId || undefined,
        groupId: groupId || undefined,
        isVideo,
        autoAccept,
        ts: Date.now(),
      };
    }
  } catch {
    // Ignore URL errors
  }

  // 2) Check sessionStorage saved by early SW message listener
  try {
    const raw = sessionStorage.getItem(PENDING_NAV_STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_NAV_STORAGE_KEY);
    const parsed = JSON.parse(raw) as PendingPushNavigation;
    if (parsed && typeof parsed.ts === 'number' && Date.now() - parsed.ts < 60_000) {
      return parsed;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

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
  bindSwMessageListener();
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
  if (!publicKey) throw new Error(translateText('Bildiriş açarı tapılmadı'));

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error(translateText('Cihaz bildiriş abunəliyi yaradıla bilmədi'));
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
      error: translateText(
        'iPhone-da bildiriş almaq üçün əvvəlcə Safari-də Paylaş -> "Ana Ekrana Əlavə Et" edin və tətbiqi Ana ekrandan açın.',
      ),
    };
  }
  if (current === 'unsupported') {
    return {
      ok: false,
      status: current,
      error: translateText('Bu brauzer telefon bildirişlərini dəstəkləmir.'),
    };
  }
  if (current === 'denied') {
    return {
      ok: false,
      status: current,
      error: translateText(
        'Bildiriş icazəsi əvvəllər rədd edilib. Telefonunuzun/brauzerinizin ayarlarından WChat bildirişlərinə icazə verin.',
      ),
    };
  }

  try {
    const reg = (await registerServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg) {
      return {
        ok: false,
        status: 'unsupported',
        error: translateText('Service Worker işə salına bilmədi.'),
      };
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        status: permission === 'denied' ? 'denied' : 'default',
        error:
          permission === 'denied'
            ? translateText('Bildiriş icazəsi bloklandı. Ayarlardan icazə verə bilərsiniz.')
            : translateText('Bildiriş icazəsi təsdiqlənmədi.'),
      };
    }

    await subscribeWithRegistration(reg);
    return { ok: true, status: 'granted' };
  } catch (err: unknown) {
    return {
      ok: false,
      status: getPushCapabilityStatus(),
      error:
        err instanceof Error
          ? err.message
          : translateText('Bildiriş abunəliyi aktiv edilə bilmədi.'),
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

let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
let globalInstallListenersBound = false;
const installSubscribers = new Set<() => void>();

function notifyInstallSubscribers() {
  installSubscribers.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore
    }
  });
}

export function initGlobalPWAInstallListener(): void {
  if (globalInstallListenersBound || typeof window === 'undefined') return;
  globalInstallListenersBound = true;
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyInstallSubscribers();
  });
  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    notifyInstallSubscribers();
  });
}

if (typeof window !== 'undefined') {
  initGlobalPWAInstallListener();
}

export async function triggerGlobalPWAInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!globalDeferredPrompt) return 'unavailable';
  try {
    await globalDeferredPrompt.prompt();
    const choice = await globalDeferredPrompt.userChoice;
    globalDeferredPrompt = null;
    notifyInstallSubscribers();
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt,
  );
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneMode());
  const isIOS = isIosDevice();

  useEffect(() => {
    registerServiceWorker();
    initGlobalPWAInstallListener();

    const sync = () => {
      setDeferredPrompt(globalDeferredPrompt);
      setIsInstalled(isStandaloneMode());
    };
    installSubscribers.add(sync);
    sync();
    return () => {
      installSubscribers.delete(sync);
    };
  }, []);

  async function promptInstall(): Promise<boolean> {
    const res = await triggerGlobalPWAInstall();
    if (res === 'accepted') {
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

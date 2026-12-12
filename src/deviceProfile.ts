import { useEffect, useState } from 'react';

export type DeviceType = 'iphone' | 'android' | 'windows' | 'macos';
export type DeviceCategory = 'phone' | 'computer';

const DEVICE_STORAGE_KEY = 'rc_selected_device_v1';
const ONBOARDING_DONE_KEY = 'rc_device_onboarding_v1';

export const DEVICE_META: Record<
  DeviceType,
  {
    id: DeviceType;
    category: DeviceCategory;
    label: string;
    shortLabel: string;
    subtitle: string;
  }
> = {
  iphone: {
    id: 'iphone',
    category: 'phone',
    label: 'iPhone',
    shortLabel: 'iPhone (iOS)',
    subtitle: 'Safari • Paylaş → Ana Ekrana Əlavə Et',
  },
  android: {
    id: 'android',
    category: 'phone',
    label: 'Digər cihazlar',
    shortLabel: 'Android / Digər telefon',
    subtitle: 'Chrome • Birbaşa quraşdırma və arxa fon dəstəyi',
  },
  windows: {
    id: 'windows',
    category: 'computer',
    label: 'Windows',
    shortLabel: 'Windows PC',
    subtitle: 'Chrome / Edge • Masaüstü tətbiqi kimi quraşdır',
  },
  macos: {
    id: 'macos',
    category: 'computer',
    label: 'macOS',
    shortLabel: 'MacBook / iMac',
    subtitle: 'Safari (Dock-a əlavə et) və ya Chrome quraşdırması',
  },
};

export function detectDefaultDevice(): DeviceType {
  if (typeof navigator === 'undefined') return 'android';
  const ua = navigator.userAgent || '';
  const isIpadOs =
    navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
  if (/iphone|ipad|ipod/i.test(ua) || isIpadOs) return 'iphone';
  if (/android/i.test(ua)) return 'android';
  if (/macintosh|mac os x/i.test(ua)) return 'macos';
  if (/windows/i.test(ua)) return 'windows';
  return 'android';
}

export function getSelectedDevice(): DeviceType {
  if (typeof window === 'undefined') return 'android';
  try {
    const raw = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (raw === 'iphone' || raw === 'android' || raw === 'windows' || raw === 'macos') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return detectDefaultDevice();
}

export function setSelectedDevice(device: DeviceType): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEVICE_STORAGE_KEY, device);
  } catch {
    // Ignore
  }
  window.dispatchEvent(new CustomEvent('rc-device-changed', { detail: device }));
}

export function hasCompletedDeviceOnboarding(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markDeviceOnboardingCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    // Ignore
  }
}

export function resetDeviceOnboarding(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ONBOARDING_DONE_KEY);
  } catch {
    // Ignore
  }
}

export function openDeviceOnboardingModal(step: 1 | 3 = 1): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('rc-open-device-onboarding', { detail: { step } }));
}

export function useSelectedDevice(): DeviceType {
  const [device, setDevice] = useState<DeviceType>(() => getSelectedDevice());

  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<DeviceType>;
      if (custom.detail) {
        setDevice(custom.detail);
      } else {
        setDevice(getSelectedDevice());
      }
    };
    window.addEventListener('rc-device-changed', handler);
    return () => window.removeEventListener('rc-device-changed', handler);
  }, []);

  return device;
}

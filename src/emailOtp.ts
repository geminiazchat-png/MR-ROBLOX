import { getLocaleForLanguage, translateText } from './i18n';
import type { OrderReceiptPayload } from './types';

export const EMAILJS_PUBLIC_KEY = 'LD5DPvJ20wrLNuK4q';
export const EMAILJS_SERVICE_ID = 'service_2zl1igd';
export const EMAILJS_TEMPLATE_ID = 'template_7om9pcg';
export const EMAILJS_ORDER_TEMPLATE_ID = 'template_one5e8k';
export const EMAILJS_CDN_URL = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
export const OTP_DEVICE_ID_KEY = 'hichat_otp_dev_id_v1';

export function getOrCreateOtpDeviceId(): string {
  try {
    const existing = localStorage.getItem(OTP_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(OTP_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return 'dev_fallback_client';
  }
}

interface EmailJsGlobal {
  init: (opts: string | { publicKey: string }) => void;
  send: (
    serviceId: string,
    templateId: string,
    templateParams: Record<string, unknown>,
    options?: { publicKey?: string },
  ) => Promise<{ status: number; text: string }>;
}

declare global {
  interface Window {
    emailjs?: EmailJsGlobal;
  }
}

let sdkLoadPromise: Promise<EmailJsGlobal> | null = null;

async function ensureEmailJsSdk(): Promise<EmailJsGlobal> {
  if (typeof window === 'undefined') {
    throw new Error(translateText('EmailJS yalnız brauzerdə işləyir'));
  }
  if (window.emailjs && typeof window.emailjs.send === 'function') {
    try {
      window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
    } catch {
      // Ignore re-init if already initialized
    }
    return window.emailjs;
  }

  if (!sdkLoadPromise) {
    sdkLoadPromise = new Promise<EmailJsGlobal>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src*="emailjs/browser"]`,
      );
      if (existing) {
        existing.addEventListener('load', () => {
          if (window.emailjs) {
            window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
            resolve(window.emailjs);
          } else {
            reject(new Error(translateText('EmailJS yüklənə bilmədi')));
          }
        });
        existing.addEventListener('error', () => {
          reject(new Error(translateText('EmailJS skripti yüklənə bilmədi')));
        });
        return;
      }

      const script = document.createElement('script');
      script.src = EMAILJS_CDN_URL;
      script.async = true;
      script.onload = () => {
        if (window.emailjs) {
          window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
          resolve(window.emailjs);
        } else {
          reject(new Error(translateText('EmailJS yüklənə bilmədi')));
        }
      };
      script.onerror = () => reject(new Error(translateText('EmailJS skripti yüklənə bilmədi')));
      document.head.appendChild(script);
    }).catch((err) => {
      sdkLoadPromise = null;
      throw err;
    });
  }

  return sdkLoadPromise;
}

export function formatOtpExpiryClock(expiresAt: number): string {
  try {
    return new Intl.DateTimeFormat(getLocaleForLanguage(), {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(expiresAt));
  } catch {
    const d = new Date(expiresAt);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export async function sendRegistrationOtpEmail(params: {
  email: string;
  passcode: string;
  expiresAt: number;
  fallbackTimeText?: string;
}): Promise<{ timeText: string }> {
  const sdk = await ensureEmailJsSdk();
  const timeText = formatOtpExpiryClock(params.expiresAt) || params.fallbackTimeText || '';
  await sdk.send(
    EMAILJS_SERVICE_ID,
    EMAILJS_TEMPLATE_ID,
    {
      email: params.email,
      passcode: params.passcode,
      time: timeText,
    },
    { publicKey: EMAILJS_PUBLIC_KEY },
  );
  return { timeText };
}

const FALLBACK_PUBLIC_LOGO_URL =
  'https://ais-pre-qa4kn3ejvcckefoycecppo-117339472351.europe-west2.run.app/wchat-logo.png';

export function getWChatLogoPublicUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (origin.startsWith('https://') && !origin.includes('localhost')) {
      return `${origin}/wchat-logo.png`;
    }
  }
  return FALLBACK_PUBLIC_LOGO_URL;
}

export async function sendOrderReceiptEmail(params: OrderReceiptPayload): Promise<void> {
  const cleanEmail = typeof params.email === 'string' ? params.email.trim().toLowerCase() : '';
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(cleanEmail)) {
    return;
  }
  const sdk = await ensureEmailJsSdk();
  const numericVal =
    typeof params.price === 'number'
      ? params.price
      : Number.isFinite(Number(params.price))
        ? Number(params.price)
        : 0;
  const formattedPrice = Math.max(0, numericVal).toFixed(2);
  const logoUrl = getWChatLogoPublicUrl();

  await sdk.send(
    EMAILJS_SERVICE_ID,
    EMAILJS_ORDER_TEMPLATE_ID,
    {
      email: cleanEmail,
      order_id: params.orderId,
      orders: [
        {
          name: params.itemName,
          birim: 1,
          units: 1,
          price: formattedPrice,
          image_url: logoUrl,
        },
      ],
      cost: {
        shipping: formattedPrice,
        tax: '0.00',
        total: formattedPrice,
      },
    },
    { publicKey: EMAILJS_PUBLIC_KEY },
  );
}


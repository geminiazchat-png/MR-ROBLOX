import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { translateText } from './i18n';

const GOOGLE_REDIRECT_CTX_KEY = 'hichat_google_redirect_ctx_v1';
export type GooglePickerContext = 'login' | 'profile';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedAuthorizedDomains: string[] | null = null;

function shouldUseSameOriginAuthProxy(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol !== 'https:') return false;
  const host = window.location.hostname.toLowerCase();
  // AI Studio / Cloud Run URLs already have /__/auth/handler authorized on the OAuth client
  return host.endsWith('.run.app');
}

function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
    throw new Error(translateText('Google giriş konfiqurasiyası mövcud deyil.'));
  }
  const existing = getApps();
  const effectiveConfig = shouldUseSameOriginAuthProxy()
    ? { ...firebaseConfig, authDomain: window.location.host }
    : firebaseConfig;
  cachedApp = existing.length > 0 ? existing[0] : initializeApp(effectiveConfig);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

async function fetchAuthorizedDomains(): Promise<string[] | null> {
  if (cachedAuthorizedDomains) return cachedAuthorizedDomains;
  if (!firebaseConfig?.apiKey) return null;
  try {
    const resp = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { authorizedDomains?: unknown };
    if (Array.isArray(data.authorizedDomains)) {
      cachedAuthorizedDomains = data.authorizedDomains.filter(
        (d): d is string => typeof d === 'string',
      );
      return cachedAuthorizedDomains;
    }
  } catch {
    // Network issue; let Firebase Auth attempt directly
  }
  return null;
}

function matchesAuthorizedDomain(hostname: string, authorizedDomains: string[]): boolean {
  const lower = hostname.toLowerCase();
  return authorizedDomains.some((pattern) => {
    const p = pattern.toLowerCase();
    return lower === p || lower.endsWith(`.${p}`);
  });
}

function isStandaloneOrIosBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  const ua = nav.userAgent || '';
  const isIos = /iPad|iPhone|iPod/i.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  return isStandalone || isIos;
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

function saveRedirectContext(ctx: GooglePickerContext) {
  try {
    sessionStorage.setItem(GOOGLE_REDIRECT_CTX_KEY, ctx);
  } catch {
    // Ignore storage issues
  }
}

export function peekGoogleRedirectContext(): GooglePickerContext | null {
  try {
    const val = sessionStorage.getItem(GOOGLE_REDIRECT_CTX_KEY);
    return val === 'login' || val === 'profile' ? val : null;
  } catch {
    return null;
  }
}

function clearRedirectContext() {
  try {
    sessionStorage.removeItem(GOOGLE_REDIRECT_CTX_KEY);
  } catch {
    // Ignore
  }
}

export async function consumeGoogleRedirectResult(
  expectedContext?: GooglePickerContext,
): Promise<{ email: string; idToken: string; context: GooglePickerContext | null } | null> {
  const ctx = peekGoogleRedirectContext();
  if (expectedContext && ctx && ctx !== expectedContext) {
    return null;
  }
  try {
    const auth = getFirebaseAuth();
    const res = await getRedirectResult(auth);
    if (!res?.user) {
      if (ctx && (!expectedContext || ctx === expectedContext)) {
        clearRedirectContext();
      }
      return null;
    }
    const email = (res.user.email || res.user.providerData?.[0]?.email || '').trim().toLowerCase();
    const idToken = email ? await res.user.getIdToken() : '';
    await signOut(auth).catch(() => {});
    clearRedirectContext();
    if (!email) return null;
    return { email, idToken, context: ctx };
  } catch {
    if (ctx && (!expectedContext || ctx === expectedContext)) {
      clearRedirectContext();
    }
    return null;
  }
}

export async function pickGmailWithGoogle(
  context: GooglePickerContext = 'login',
): Promise<{ email: string; idToken: string } | { redirected: true }> {
  const auth = getFirebaseAuth();
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const domains = await fetchAuthorizedDomains();

  if (domains && hostname && !matchesAuthorizedDomain(hostname, domains)) {
    throw new Error(
      translateText(
        'Bu domen ({hostname}) Google giriş siyahısında aktiv deyil. Gmail ünvanınızı aşağıdakı xanaya yazaraq daxil ola bilərsiniz.',
        undefined,
        { hostname },
      ),
    );
  }

  const provider = buildGoogleProvider();

  // On iPhone/iPad Home Screen PWA or iOS Safari, popups lose window.opener and immediately fail/close;
  // redirect flow returns cleanly to the same app when /__/auth/* is same-origin.
  if (isStandaloneOrIosBrowser() && shouldUseSameOriginAuthProxy()) {
    saveRedirectContext(context);
    await signInWithRedirect(auth, provider);
    return { redirected: true };
  }

  try {
    const cred = await signInWithPopup(auth, provider);
    const email = (cred.user.email || cred.user.providerData?.[0]?.email || '').trim().toLowerCase();
    if (!email) {
      throw new Error(translateText('Google hesabından Gmail ünvanı alına bilmədi.'));
    }
    const idToken = await cred.user.getIdToken();
    await signOut(auth).catch(() => {});
    return { email, idToken };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    if (
      (code === 'auth/popup-blocked' ||
        code === 'auth/web-storage-unsupported' ||
        code === 'auth/operation-not-supported-in-this-environment') &&
      shouldUseSameOriginAuthProxy()
    ) {
      saveRedirectContext(context);
      await signInWithRedirect(auth, provider);
      return { redirected: true };
    }

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(translateText('Google seçimi ləğv edildi.'));
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        translateText(
          'Brauzer açılan pəncərəni (popup) blokladı. İcazə verin və ya Gmail-i aşağıdakı xanaya yazın.',
        ),
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        translateText(
          'Bu domen ({hostname}) Google giriş siyahısında aktiv deyil. Gmail ünvanınızı aşağıdakı xanaya yazaraq daxil ola bilərsiniz.',
          undefined,
          { hostname },
        ),
      );
    }
    throw err instanceof Error ? err : new Error(translateText('Google ilə Gmail seçilə bilmədi.'));
  }
}

export async function signOutGoogle(): Promise<void> {
  clearRedirectContext();
  try {
    if (getApps().length > 0) {
      await signOut(getAuth(getApps()[0]));
    }
  } catch {
    // Ignore sign-out errors
  }
}

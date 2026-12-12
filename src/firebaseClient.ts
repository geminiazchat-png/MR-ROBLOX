import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
    throw new Error('Google giriş konfiqurasiyası mövcud deyil.');
  }
  const existing = getApps();
  cachedApp = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
  cachedAuth = getAuth(cachedApp);
  return cachedAuth;
}

export async function pickGmailWithGoogle(): Promise<{ email: string; idToken: string }> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const cred = await signInWithPopup(auth, provider);
    const email = (cred.user.email || cred.user.providerData?.[0]?.email || '').trim().toLowerCase();
    if (!email) {
      throw new Error('Google hesabından Gmail ünvanı alına bilmədi.');
    }
    const idToken = await cred.user.getIdToken();
    // Sign out of Firebase right away so browser state never retains third-party tokens
    await signOut(auth).catch(() => {});
    return { email, idToken };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google seçimi ləğv edildi.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Brauzer açılan pəncərəni (popup) blokladı. Zəhmət olmasa icazə verin və ya Gmail-i aşağıdakı xanaya yazın.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error('Bu domen Google popup üçün aktiv deyil. Gmail ünvanınızı aşağıdakı xanaya yazaraq da daxil ola bilərsiniz.');
    }
    throw err instanceof Error ? err : new Error('Google ilə Gmail seçilə bilmədi.');
  }
}

export async function signOutGoogle(): Promise<void> {
  try {
    if (getApps().length > 0) {
      await signOut(getAuth(getApps()[0]));
    }
  } catch {
    // Ignore sign-out errors
  }
}

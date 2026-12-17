import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  XCircle,
  Zap,
} from 'lucide-react';
import { ASSETS, apiFetch } from '../api';
import {
  formatCountdownMmSs,
  formatOtpExpiryClock,
  getOrCreateOtpDeviceId,
  sendRegistrationOtpEmail,
} from '../emailOtp';
import { consumeGoogleRedirectResult, pickGmailWithGoogle } from '../firebaseClient';
import { LanguageSwitcher, localizeServerMessage, translateText, useLanguage, useT, useTr } from '../i18n';
import { UserMe } from '../types';
import { NoSpaceInput } from './NoSpaceInput';
import { PhoneCountryInput } from './PhoneCountryInput';

interface LoginScreenProps {
  onSuccess: (user: UserMe, opts?: { isNewRegistration?: boolean; isGuest?: boolean }) => void;
}

const REG_REQ_STORAGE_KEY = 'hichat_reg_req_v1';
const OTP_DRAFT_STORAGE_KEY = 'hichat_otp_reg_draft_v1';
export const TEMP_PASSWORD_STORAGE_KEY = 'hichat_temp_password_v1';

interface SavedRegistrationRequest {
  requestId: string;
  claimToken: string;
  requestedName: string;
}

interface SavedOtpDraft {
  username: string;
  email: string;
  challengeId?: string;
  expiresAt?: number;
  limitBlockedDateKey?: string;
}

interface OtpQuotaResponse {
  dateKey: string;
  count: number;
  limit: number;
  remaining: number;
  limitReached: boolean;
  nextAllowedAt?: number;
  cooldownRemainingMs?: number;
  loginLockActive?: boolean;
  loginNextAllowedAt?: number;
  loginCooldownRemainingMs?: number;
}

interface RegistrationStatusResponse {
  requestId: string;
  status: 'pending' | 'approved_manual' | 'approved_auto' | 'rejected';
  requestedName: string;
  username: string | null;
  password: string | null;
  claimed: boolean;
}

const isValidComEmail = (v: string) =>
  !/\s/.test(v) && /^[^\s@]+@[^\s@]+\.com$/i.test(v);

function GoogleLogo({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.19-2.08H12z"
      />
      <path
        fill="#4285F4"
        d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.91.61-2.08.98-3.32.98-2.55 0-4.71-1.72-5.48-4.04H3.11v2.64C4.76 19.86 8.12 22 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.52 13.96A5.99 5.99 0 0 1 6.2 12c0-.68.12-1.34.32-1.96V7.4H3.11A9.99 9.99 0 0 0 2 12c0 1.61.39 3.13 1.11 4.6l3.41-2.64z"
      />
      <path
        fill="#34A853"
        d="M12 6c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.01 14.69 2 12 2 8.12 2 4.76 4.14 3.11 7.4l3.41 2.64C7.29 7.72 9.45 6 12 6z"
      />
    </svg>
  );
}

function readOtpDraft(): SavedOtpDraft | null {
  try {
    const raw = localStorage.getItem(OTP_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedOtpDraft;
    if (parsed && typeof parsed.username === 'string' && typeof parsed.email === 'string') {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveOtpDraft(draft: SavedOtpDraft | null) {
  try {
    if (!draft) {
      localStorage.removeItem(OTP_DRAFT_STORAGE_KEY);
    } else {
      localStorage.setItem(OTP_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    }
  } catch {
    // Ignore storage write errors
  }
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const t = useT();
  const tr = useTr();
  const [lang] = useLanguage();
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'guest'>('login');
  const [loginMode, setLoginMode] = useState<'username' | 'phone' | 'email'>('username');

  const [usernameInput, setUsernameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [googleIdToken, setGoogleIdToken] = useState('');
  const [googlePickedEmail, setGooglePickedEmail] = useState('');
  const [pickingGoogle, setPickingGoogle] = useState(false);

  const [password, setPassword] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [guestError, setGuestError] = useState('');

  // 5th Failed Login -> Gmail Verification State
  const [loginEmailVerifyRequired, setLoginEmailVerifyRequired] = useState(false);
  const [loginVerifyEmail, setLoginVerifyEmail] = useState('');
  const [loginOtpChallengeId, setLoginOtpChallengeId] = useState<string | null>(null);
  const [loginOtpExpiresAt, setLoginOtpExpiresAt] = useState<number | null>(null);
  const [loginOtpRemainingMs, setLoginOtpRemainingMs] = useState<number>(0);
  const [loginOtpCooldownUntil, setLoginOtpCooldownUntil] = useState<number>(0);
  const [loginOtpCooldownRemainingMs, setLoginOtpCooldownRemainingMs] = useState<number>(0);
  const [loginOtpCode, setLoginOtpCode] = useState('');
  const [loginOtpSending, setLoginOtpSending] = useState(false);
  const [loginOtpVerifying, setLoginOtpVerifying] = useState(false);
  const [loginPickingGoogle, setLoginPickingGoogle] = useState(false);
  const [loginVerifyError, setLoginVerifyError] = useState('');
  const [loginVerifyInfo, setLoginVerifyInfo] = useState('');
  const loginOtpInputRef = useRef<HTMLInputElement | null>(null);
  const loginVerifyBoxRef = useRef<HTMLDivElement | null>(null);

  // OTP Registration State
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpRemainingMs, setOtpRemainingMs] = useState<number>(0);
  const [otpCooldownUntil, setOtpCooldownUntil] = useState<number>(0);
  const [otpCooldownRemainingMs, setOtpCooldownRemainingMs] = useState<number>(0);
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [regError, setRegError] = useState('');
  const [regInfo, setRegInfo] = useState('');
  const [nextDayResume, setNextDayResume] = useState(false);
  const [quota, setQuota] = useState<OtpQuotaResponse | null>(null);

  // Legacy pending approval tracker (only shown if a pending request already exists in localStorage)
  const [savedReq, setSavedReq] = useState<SavedRegistrationRequest | null>(() => {
    try {
      const raw = localStorage.getItem(REG_REQ_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SavedRegistrationRequest;
      return parsed?.requestId && parsed?.claimToken ? parsed : null;
    } catch {
      return null;
    }
  });
  const [regStatus, setRegStatus] = useState<RegistrationStatusResponse | null>(null);
  const [claiming, setClaiming] = useState(false);

  const syncQuotaAndDraft = useCallback(async (openTabIfPending = false) => {
    try {
      const devId = getOrCreateOtpDeviceId();
      const q = await apiFetch<OtpQuotaResponse>(
        `/api/auth/otp/quota?deviceId=${encodeURIComponent(devId)}`,
      );
      setQuota(q);

      const cooldownMs = Math.max(
        0,
        q.cooldownRemainingMs ?? (q.nextAllowedAt ? q.nextAllowedAt - Date.now() : 0),
      );
      if (cooldownMs > 0) {
        setOtpCooldownUntil(q.nextAllowedAt || Date.now() + cooldownMs);
        setOtpCooldownRemainingMs(cooldownMs);
      } else {
        setOtpCooldownUntil(0);
        setOtpCooldownRemainingMs(0);
      }

      if (q.loginLockActive) {
        setLoginEmailVerifyRequired(true);
      }
      const loginCooldownMs = Math.max(
        0,
        q.loginCooldownRemainingMs ?? (q.loginNextAllowedAt ? q.loginNextAllowedAt - Date.now() : 0),
      );
      if (loginCooldownMs > 0) {
        setLoginOtpCooldownUntil(q.loginNextAllowedAt || Date.now() + loginCooldownMs);
        setLoginOtpCooldownRemainingMs(loginCooldownMs);
      } else {
        setLoginOtpCooldownUntil(0);
        setLoginOtpCooldownRemainingMs(0);
      }

      const draft = readOtpDraft();
      if (!draft) return;

      if (draft.limitBlockedDateKey) {
        if (openTabIfPending) setAuthTab('register');
        setRegUsername((prev) => prev || draft.username);
        setRegEmail((prev) => prev || draft.email);

        if (q.limitReached && q.dateKey === draft.limitBlockedDateKey) {
          setNextDayResume(false);
          setRegError(translateText('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız'));
        } else if (!q.limitReached) {
          // New day & daily limit reset -> notify user and keep "OTP Göndər" active
          setRegError('');
          setNextDayResume(true);
        }
        return;
      }

      if (draft.challengeId && draft.expiresAt && openTabIfPending) {
        setAuthTab('register');
        setRegUsername((prev) => prev || draft.username);
        setRegEmail((prev) => prev || draft.email);
        setOtpChallengeId((prev) => prev || draft.challengeId || null);
        setOtpExpiresAt((prev) => prev || draft.expiresAt || null);
        setOtpRemainingMs(Math.max(0, draft.expiresAt - Date.now()));
      }
    } catch {
      // Ignore transient quota check failure
    }
  }, []);

  useEffect(() => {
    syncQuotaAndDraft(true);
  }, [syncQuotaAndDraft]);

  // Live 15:00 countdown timer while OTP challenge is active
  useEffect(() => {
    if (!otpChallengeId || !otpExpiresAt) {
      setOtpRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, otpExpiresAt - Date.now());
      setOtpRemainingMs(left);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [otpChallengeId, otpExpiresAt]);

  // Live 15:00 countdown timer for 5th-attempt login Gmail OTP verification
  useEffect(() => {
    if (!loginOtpChallengeId || !loginOtpExpiresAt) {
      setLoginOtpRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, loginOtpExpiresAt - Date.now());
      setLoginOtpRemainingMs(left);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [loginOtpChallengeId, loginOtpExpiresAt]);

  // Live 7:00 per-device cooldown countdown timer
  useEffect(() => {
    if (!otpCooldownUntil || otpCooldownUntil <= Date.now()) {
      setOtpCooldownRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, otpCooldownUntil - Date.now());
      setOtpCooldownRemainingMs(left);
      if (left <= 0) {
        setOtpCooldownUntil(0);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [otpCooldownUntil]);

  // Live 30s login-unlock resend cooldown timer
  useEffect(() => {
    if (!loginOtpCooldownUntil || loginOtpCooldownUntil <= Date.now()) {
      setLoginOtpCooldownRemainingMs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, loginOtpCooldownUntil - Date.now());
      setLoginOtpCooldownRemainingMs(left);
      if (left <= 0) {
        setLoginOtpCooldownUntil(0);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [loginOtpCooldownUntil]);

  useEffect(() => {
    if (!savedReq) {
      setRegStatus(null);
      return;
    }
    let cancelled = false;

    async function checkStatus() {
      if (!savedReq) return;
      try {
        const res = await apiFetch<RegistrationStatusResponse>(
          `/api/auth/registration-status?requestId=${encodeURIComponent(savedReq.requestId)}&claimToken=${encodeURIComponent(savedReq.claimToken)}`,
        );
        if (cancelled) return;
        setRegStatus(res);
      } catch {
        // Ignore transient poll errors
      }
    }

    checkStatus();
    const timer = window.setInterval(() => {
      if (regStatus?.status === 'pending' || !regStatus) {
        checkStatus();
      }
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [savedReq, regStatus?.status]);

  async function handleClaimAccount() {
    if (!savedReq || claiming) return;
    setClaiming(true);
    setRegError('');
    try {
      const res = await apiFetch<{ user: UserMe; sessionPersistent: boolean }>(
        '/api/auth/registration-claim',
        {
          method: 'POST',
          body: JSON.stringify({
            requestId: savedReq.requestId,
            claimToken: savedReq.claimToken,
          }),
        },
      );
      localStorage.removeItem(REG_REQ_STORAGE_KEY);
      sessionStorage.setItem('rc_tab_alive', '1');
      onSuccess(res.user);
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : tr('Hesaba daxil olmaq mümkün olmadı'));
    } finally {
      setClaiming(false);
    }
  }

  function resetSavedRequest() {
    localStorage.removeItem(REG_REQ_STORAGE_KEY);
    setSavedReq(null);
    setRegStatus(null);
    setRegError('');
  }

  function switchAuthTab(next: 'login' | 'register' | 'guest') {
    setAuthTab(next);
    setError('');
    setRegError('');
    setGuestError('');
    if (next === 'register') {
      syncQuotaAndDraft(false);
    }
  }

  async function handleOpenGuestAccount() {
    if (guestLoading) return;
    setGuestError('');
    setGuestLoading(true);
    try {
      const res = await apiFetch<{ user: UserMe; sessionPersistent: boolean }>(
        '/api/auth/guest',
        { method: 'POST' },
      );
      sessionStorage.setItem('rc_tab_alive', '1');
      sessionStorage.removeItem(TEMP_PASSWORD_STORAGE_KEY);
      onSuccess(res.user, { isGuest: true });
    } catch (err: unknown) {
      setGuestError(
        err instanceof Error ? err.message : tr('Tək istifadəlik hesab açıla bilmədi'),
      );
    } finally {
      setGuestLoading(false);
    }
  }

  function switchLoginMode(next: 'username' | 'phone' | 'email') {
    setLoginMode(next);
    setPassword('');
    setError('');
  }

  useEffect(() => {
    let cancelled = false;
    consumeGoogleRedirectResult('login').then((picked) => {
      if (cancelled || !picked) return;
      setAuthTab('login');
      setLoginMode('email');
      setEmailInput(picked.email);
      setLoginVerifyEmail((prev) => prev || picked.email);
      setGooglePickedEmail(picked.email);
      setGoogleIdToken(picked.idToken);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handlePickGoogleGmail() {
    setError('');
    setPickingGoogle(true);
    try {
      const picked = await pickGmailWithGoogle('login');
      if ('redirected' in picked) {
        return;
      }
      setEmailInput(picked.email);
      setLoginVerifyEmail((prev) => prev || picked.email);
      setGooglePickedEmail(picked.email);
      setGoogleIdToken(picked.idToken);
      setPickingGoogle(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tr('Google hesabı seçilə bilmədi'));
      setPickingGoogle(false);
    }
  }

  async function handlePickGoogleForLoginVerify() {
    setLoginVerifyError('');
    setLoginPickingGoogle(true);
    try {
      const picked = await pickGmailWithGoogle('login');
      if ('redirected' in picked) {
        return;
      }
      setLoginVerifyEmail(picked.email);
      setLoginPickingGoogle(false);
    } catch (err: unknown) {
      setLoginVerifyError(
        err instanceof Error ? err.message : tr('Google hesabı seçilə bilmədi'),
      );
      setLoginPickingGoogle(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const identifier =
      loginMode === 'username'
        ? usernameInput
        : loginMode === 'phone'
          ? phoneInput
          : emailInput;

    if (!identifier || !password) {
      setError(tr('Zəhmət olmasa tələb olunan bütün sahələri doldurun.'));
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserMe }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode: loginMode,
          identifier,
          password,
          deviceId: getOrCreateOtpDeviceId(),
          googleIdToken:
            loginMode === 'email' &&
            googleIdToken &&
            googlePickedEmail.toLowerCase() === emailInput.trim().toLowerCase()
              ? googleIdToken
              : undefined,
          keepSignedIn,
        }),
      });
      setLoginEmailVerifyRequired(false);
      setLoginOtpChallengeId(null);
      setLoginOtpExpiresAt(null);
      setLoginOtpCode('');
      sessionStorage.setItem('rc_tab_alive', '1');
      sessionStorage.removeItem(TEMP_PASSWORD_STORAGE_KEY);
      onSuccess(res.user);
    } catch (err: unknown) {
      const errObj = err as Error & { data?: Record<string, unknown> };
      if (errObj?.data?.requiresEmailVerification) {
        setLoginEmailVerifyRequired(true);
        if (loginMode === 'email' && isValidComEmail(emailInput.trim())) {
          setLoginVerifyEmail((prev) => prev || emailInput.trim().toLowerCase());
        }
        setError('');
        window.setTimeout(() => {
          loginVerifyBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      } else {
        setError(err instanceof Error ? err.message : tr('Giriş zamanı xəta baş verdi'));
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSendLoginOtp() {
    setLoginVerifyError('');
    setLoginVerifyInfo('');

    if (/\s/.test(loginVerifyEmail)) {
      setLoginVerifyError(tr('Gmail ünvanında boşluq (SPACE) ola bilməz.'));
      return;
    }
    const cleanEmail = loginVerifyEmail.trim().toLowerCase();
    if (!isValidComEmail(cleanEmail)) {
      setLoginVerifyError(tr('Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com).'));
      return;
    }

    if (loginOtpCooldownRemainingMs > 0) {
      setLoginVerifyError(
        tr('Növbəti OTP kodu üçün {time} gözləyin.', {
          time: formatCountdownMmSs(loginOtpCooldownRemainingMs),
        }),
      );
      return;
    }

    if (quota?.limitReached) {
      setLoginVerifyError(tr('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız'));
      return;
    }

    setLoginOtpSending(true);
    try {
      const devId = getOrCreateOtpDeviceId();
      const res = await fetch('/api/auth/login/otp-request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RobloxChat',
        },
        body: JSON.stringify({
          email: cleanEmail,
          deviceId: devId,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        limitReached?: boolean;
        cooldownActive?: boolean;
        requestUnavailable?: boolean;
        nextAllowedAt?: number;
        cooldownRemainingMs?: number;
        dateKey?: string;
        count?: number;
        limit?: number;
        remaining?: number;
        challengeId?: string;
        passcode?: string;
        expiresAt?: number;
        timeText?: string;
        error?: string;
      };

      if (!res.ok || payload.limitReached || payload.cooldownActive || payload.requestUnavailable) {
        if (payload.cooldownActive) {
          const until =
            payload.nextAllowedAt || Date.now() + Math.max(0, payload.cooldownRemainingMs || 0);
          setLoginOtpCooldownUntil(until);
          setLoginOtpCooldownRemainingMs(Math.max(0, until - Date.now()));
          setLoginVerifyError(
            payload.error
              ? localizeServerMessage(payload.error, lang)
              : tr('Növbəti OTP kodu göndərmək üçün gözləmə müddəti hələ bitməyib'),
          );
          return;
        }
        if (payload.requestUnavailable) {
          setLoginVerifyError(
            payload.error
              ? localizeServerMessage(payload.error, lang)
              : tr('Hazırda kod göndərmək mümkün deyil. Zəhmət olmasa daha sonra cəhd edin.'),
          );
          return;
        }
        if (payload.limitReached) {
          const blockedDate = payload.dateKey || quota?.dateKey || new Date().toISOString().slice(0, 10);
          setQuota({
            dateKey: blockedDate,
            count: payload.count ?? 200,
            limit: payload.limit ?? 200,
            remaining: 0,
            limitReached: true,
          });
          setLoginVerifyError(tr('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız'));
          return;
        }
        throw new Error(
          payload.error
            ? localizeServerMessage(payload.error, lang)
            : tr('OTP kodu yaradıla bilmədi'),
        );
      }

      if (!payload.challengeId || !payload.passcode || !payload.expiresAt) {
        throw new Error(tr('OTP məlumatı tam alınmadı'));
      }

      await sendRegistrationOtpEmail({
        email: cleanEmail,
        passcode: payload.passcode,
        expiresAt: payload.expiresAt,
        fallbackTimeText: payload.timeText,
      });

      setQuota({
        dateKey: payload.dateKey || '',
        count: payload.count ?? 0,
        limit: payload.limit ?? 200,
        remaining: payload.remaining ?? 0,
        limitReached: (payload.remaining ?? 0) <= 0,
      });
      if (payload.nextAllowedAt && payload.nextAllowedAt > Date.now()) {
        setLoginOtpCooldownUntil(payload.nextAllowedAt);
        setLoginOtpCooldownRemainingMs(
          payload.cooldownRemainingMs ?? Math.max(0, payload.nextAllowedAt - Date.now()),
        );
      }
      setLoginOtpChallengeId(payload.challengeId);
      setLoginOtpExpiresAt(payload.expiresAt);
      setLoginOtpRemainingMs(Math.max(0, payload.expiresAt - Date.now()));
      setLoginOtpCode('');
      setLoginVerifyInfo(
        tr('{email} ünvanına 8 rəqəmli təsdiq kodu göndərildi (bitmə saatı: {clock}).', {
          email: cleanEmail,
          clock: formatOtpExpiryClock(payload.expiresAt),
        }),
      );
      window.setTimeout(() => {
        loginOtpInputRef.current?.focus();
      }, 60);
    } catch (err: unknown) {
      setLoginVerifyError(
        err instanceof Error
          ? err.message
          : tr('OTP kodu göndərilə bilmədi. Gmail ünvanınızı yoxlayın.'),
      );
    } finally {
      setLoginOtpSending(false);
    }
  }

  async function handleVerifyLoginOtp() {
    setLoginVerifyError('');

    if (!loginOtpChallengeId || !loginOtpExpiresAt) {
      setLoginVerifyError(tr('Əvvəlcə Gmail ünvanınıza OTP kodu göndərin.'));
      return;
    }

    if (Date.now() > loginOtpExpiresAt || loginOtpRemainingMs <= 0) {
      setLoginVerifyError(
        tr('Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən OTP kodu göndərin.'),
      );
      return;
    }

    const cleanOtp = loginOtpCode.trim();
    if (!/^\d{8}$/.test(cleanOtp)) {
      setLoginVerifyError(tr('8 rəqəmli OTP təsdiq kodunu tam daxil edin.'));
      return;
    }

    setLoginOtpVerifying(true);
    try {
      const res = await apiFetch<{ user: UserMe; sessionPersistent: boolean }>(
        '/api/auth/login/otp-verify',
        {
          method: 'POST',
          body: JSON.stringify({
            email: loginVerifyEmail.trim().toLowerCase(),
            challengeId: loginOtpChallengeId,
            otpCode: cleanOtp,
            keepSignedIn,
            deviceId: getOrCreateOtpDeviceId(),
          }),
        },
      );
      setLoginEmailVerifyRequired(false);
      setLoginOtpChallengeId(null);
      setLoginOtpExpiresAt(null);
      setLoginOtpCode('');
      sessionStorage.setItem('rc_tab_alive', '1');
      sessionStorage.removeItem(TEMP_PASSWORD_STORAGE_KEY);
      onSuccess(res.user);
    } catch (err: unknown) {
      setLoginVerifyError(
        err instanceof Error ? err.message : tr('OTP doğrulaması uğursuz oldu'),
      );
    } finally {
      setLoginOtpVerifying(false);
    }
  }

  async function handleSendOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setRegError('');
    setRegInfo('');

    if (/\s/.test(regUsername)) {
      setRegError(tr('İstifadəçi adında boşluq (SPACE) ola bilməz.'));
      return;
    }
    const cleanUsername = regUsername.trim();
    if (cleanUsername.length < 2 || cleanUsername.length > 32) {
      setRegError(tr('İstifadəçi adı 2-32 simvol arasında olmalıdır.'));
      return;
    }

    if (/\s/.test(regEmail)) {
      setRegError(tr('Gmail ünvanında boşluq (SPACE) ola bilməz.'));
      return;
    }
    const cleanEmail = regEmail.trim().toLowerCase();
    if (!isValidComEmail(cleanEmail)) {
      setRegError(tr('Düzgün Gmail ünvanı daxil edin (məs: ad@gmail.com).'));
      return;
    }

    // Respect active 7-minute device cooldown without calling EmailJS
    if (otpCooldownRemainingMs > 0) {
      setRegError(
        tr('Növbəti OTP kodu üçün {time} gözləyin.', {
          time: formatCountdownMmSs(otpCooldownRemainingMs),
        }),
      );
      return;
    }

    // Do not call EmailJS if today's 200 limit is already reached
    if (quota?.limitReached) {
      saveOtpDraft({
        username: cleanUsername,
        email: cleanEmail,
        limitBlockedDateKey: quota.dateKey,
      });
      setNextDayResume(false);
      setRegError(tr('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız'));
      return;
    }

    setOtpSending(true);
    try {
      const devId = getOrCreateOtpDeviceId();
      const res = await fetch('/api/auth/otp/request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RobloxChat',
        },
        body: JSON.stringify({
          username: cleanUsername,
          email: cleanEmail,
          deviceId: devId,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        limitReached?: boolean;
        cooldownActive?: boolean;
        requestUnavailable?: boolean;
        nextAllowedAt?: number;
        cooldownRemainingMs?: number;
        dateKey?: string;
        count?: number;
        limit?: number;
        remaining?: number;
        challengeId?: string;
        passcode?: string;
        expiresAt?: number;
        timeText?: string;
        error?: string;
      };

      if (!res.ok || payload.limitReached || payload.cooldownActive || payload.requestUnavailable) {
        if (payload.cooldownActive) {
          const until =
            payload.nextAllowedAt || Date.now() + Math.max(0, payload.cooldownRemainingMs || 0);
          setOtpCooldownUntil(until);
          setOtpCooldownRemainingMs(Math.max(0, until - Date.now()));
          setRegError(
            payload.error
              ? localizeServerMessage(payload.error, lang)
              : tr('Növbəti OTP kodu göndərmək üçün gözləmə müddəti hələ bitməyib'),
          );
          return;
        }
        if (payload.requestUnavailable) {
          setRegError(
            payload.error
              ? localizeServerMessage(payload.error, lang)
              : tr('Hazırda kod göndərmək mümkün deyil. Zəhmət olmasa daha sonra cəhd edin.'),
          );
          return;
        }
        if (payload.limitReached) {
          const blockedDate = payload.dateKey || quota?.dateKey || new Date().toISOString().slice(0, 10);
          setQuota({
            dateKey: blockedDate,
            count: payload.count ?? 200,
            limit: payload.limit ?? 200,
            remaining: 0,
            limitReached: true,
          });
          saveOtpDraft({
            username: cleanUsername,
            email: cleanEmail,
            limitBlockedDateKey: blockedDate,
          });
          setNextDayResume(false);
          setRegError(tr('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız'));
          return;
        }
        throw new Error(
          payload.error
            ? localizeServerMessage(payload.error, lang)
            : tr('OTP kodu yaradıla bilmədi'),
        );
      }

      if (!payload.challengeId || !payload.passcode || !payload.expiresAt) {
        throw new Error(tr('OTP məlumatı tam alınmadı'));
      }

      await sendRegistrationOtpEmail({
        email: cleanEmail,
        passcode: payload.passcode,
        expiresAt: payload.expiresAt,
        fallbackTimeText: payload.timeText,
      });

      setQuota({
        dateKey: payload.dateKey || '',
        count: payload.count ?? 0,
        limit: payload.limit ?? 200,
        remaining: payload.remaining ?? 0,
        limitReached: (payload.remaining ?? 0) <= 0,
      });
      if (payload.nextAllowedAt && payload.nextAllowedAt > Date.now()) {
        setOtpCooldownUntil(payload.nextAllowedAt);
        setOtpCooldownRemainingMs(
          payload.cooldownRemainingMs ?? Math.max(0, payload.nextAllowedAt - Date.now()),
        );
      }
      setOtpChallengeId(payload.challengeId);
      setOtpExpiresAt(payload.expiresAt);
      setOtpRemainingMs(Math.max(0, payload.expiresAt - Date.now()));
      setOtpCode('');
      setNextDayResume(false);
      setRegInfo(
        tr('{email} ünvanına 8 rəqəmli təsdiq kodu göndərildi (bitmə saatı: {clock}).', {
          email: cleanEmail,
          clock: formatOtpExpiryClock(payload.expiresAt),
        }),
      );
      saveOtpDraft({
        username: cleanUsername,
        email: cleanEmail,
        challengeId: payload.challengeId,
        expiresAt: payload.expiresAt,
      });
    } catch (err: unknown) {
      setRegError(
        err instanceof Error
          ? err.message
          : tr('OTP kodu göndərilə bilmədi. Gmail ünvanınızı yoxlayın.'),
      );
    } finally {
      setOtpSending(false);
    }
  }

  async function handleVerifyOtpAndRegister(e: React.FormEvent) {
    e.preventDefault();
    setRegError('');

    if (!otpChallengeId || !otpExpiresAt) {
      setRegError(tr('Əvvəlcə Gmail ünvanınıza OTP kodu göndərin.'));
      return;
    }

    if (Date.now() > otpExpiresAt || otpRemainingMs <= 0) {
      setRegError(
        tr('Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən OTP kodu göndərin.'),
      );
      return;
    }

    const cleanOtp = otpCode.trim();
    if (!/^\d{8}$/.test(cleanOtp)) {
      setRegError(tr('8 rəqəmli OTP təsdiq kodunu tam daxil edin.'));
      return;
    }

    setOtpVerifying(true);
    try {
      const res = await apiFetch<{
        user: UserMe;
        generatedPassword: string;
        sessionPersistent: boolean;
        isNewRegistration?: boolean;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername.trim(),
          email: regEmail.trim().toLowerCase(),
          challengeId: otpChallengeId,
          otpCode: cleanOtp,
          keepSignedIn,
        }),
      });
      saveOtpDraft(null);
      sessionStorage.setItem('rc_tab_alive', '1');
      if (res.generatedPassword) {
        sessionStorage.setItem(TEMP_PASSWORD_STORAGE_KEY, res.generatedPassword);
      }
      onSuccess(res.user, { isNewRegistration: true });
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : tr('OTP doğrulaması uğursuz oldu'));
    } finally {
      setOtpVerifying(false);
    }
  }

  function handleResetOtpFlow() {
    setOtpChallengeId(null);
    setOtpExpiresAt(null);
    setOtpRemainingMs(0);
    setOtpCode('');
    setRegInfo('');
    setRegError('');
    saveOtpDraft(null);
  }

  const isOtpStage = Boolean(otpChallengeId && otpExpiresAt);
  const isOtpExpired = isOtpStage && otpRemainingMs <= 0;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-[#F6F7FB] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 flex items-stretch pt-[env(safe-area-inset-top)]">
      {/* Left Hero Column */}
      <div className="relative hidden lg:flex lg:w-7/12 overflow-hidden bg-slate-950">
        <motion.img
          initial={{ scale: 1.06, opacity: 0 }}
          animate={{ scale: 1, opacity: 0.88 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          src={ASSETS.loginHero}
          alt="WChat"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
        <div className="relative z-10 mt-auto p-12 max-w-2xl">
          <motion.div
            initial={{ y: 18, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.15, duration: 0.55 }}
            className="flex items-center gap-3.5 mb-5"
          >
            <img
              src={ASSETS.logo}
              alt="WChat"
              referrerPolicy="no-referrer"
              className="h-14 w-14 object-contain drop-shadow-md"
            />
          </motion.div>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.25, duration: 0.55 }}
            className="font-display text-4xl font-bold leading-tight text-white text-balance"
          >
            {t.heroTitle}
          </motion.h1>
          <motion.p
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.35, duration: 0.55 }}
            className="mt-4 text-base text-slate-300 leading-relaxed max-w-xl"
          >
            {t.heroSub}
          </motion.p>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex w-full lg:w-5/12 items-center justify-center p-4 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-[#131A26]"
        >
          {/* Top Logo + Language Switcher */}
          <div className="mb-5 flex items-center justify-between gap-2">
            <img
              src={ASSETS.logo}
              alt="WChat"
              referrerPolicy="no-referrer"
              className="h-10 w-10 object-contain lg:hidden"
            />
            <div className="hidden lg:flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Globe className="h-3.5 w-3.5 text-blue-500" />
              <span>{t.languageLabel}</span>
            </div>
            <LanguageSwitcher />
          </div>

          {/* Primary 3 Choice Tabs: Giriş et / Qeydiyyatdan keç / Tək istifadəlik */}
          <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => switchAuthTab('login')}
              className={`relative rounded-lg px-2 py-2.5 text-[11px] sm:text-xs font-bold transition-colors ${
                authTab === 'login'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {authTab === 'login' && (
                <motion.span
                  layoutId="auth-main-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                <Lock className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                <span className="truncate">{t.signInTab}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchAuthTab('register')}
              className={`relative rounded-lg px-2 py-2.5 text-[11px] sm:text-xs font-bold transition-colors ${
                authTab === 'register'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {authTab === 'register' && (
                <motion.span
                  layoutId="auth-main-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                <UserPlus className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span className="truncate">{t.registerTab}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchAuthTab('guest')}
              className={`relative rounded-lg px-2 py-2.5 text-[11px] sm:text-xs font-bold transition-colors ${
                authTab === 'guest'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {authTab === 'guest' && (
                <motion.span
                  layoutId="auth-main-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span className="truncate">{t.guestTab}</span>
              </span>
            </button>
          </div>

          {authTab === 'login' ? (
            <>
              <div className="mb-4">
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {t.signInTitle}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {t.signInSub}
                </p>
              </div>

              {/* 3 Login Sub-Modes: Username / Phone / Gmail */}
              <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => switchLoginMode('username')}
                  className={`relative rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                    loginMode === 'username'
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {loginMode === 'username' && (
                    <motion.span
                      layoutId="login-sub-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                    <User className="h-3 w-3 shrink-0" />
                    <span className="truncate">{t.byUsername}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => switchLoginMode('phone')}
                  className={`relative rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                    loginMode === 'phone'
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {loginMode === 'phone' && (
                    <motion.span
                      layoutId="login-sub-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                    <Phone className="h-3 w-3 shrink-0" />
                    <span className="truncate">{t.byPhone}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => switchLoginMode('email')}
                  className={`relative rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                    loginMode === 'email'
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {loginMode === 'email' && (
                    <motion.span
                      layoutId="login-sub-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center gap-1 truncate">
                    <Mail className="h-3 w-3 shrink-0" />
                    <span className="truncate">{t.byGmail}</span>
                  </span>
                </button>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <AnimatePresence mode="wait">
                  {loginMode === 'username' && (
                    <motion.div
                      key="mode-username"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <NoSpaceInput
                        id="login-username"
                        label={t.usernameLabel}
                        value={usernameInput}
                        onChange={setUsernameInput}
                        placeholder="xxxxxxxx"
                        autoComplete="username"
                        icon={<User className="h-4 w-4" />}
                      />
                      <NoSpaceInput
                        id="login-password-u"
                        label={t.passwordLabel}
                        type="password"
                        value={password}
                        onChange={setPassword}
                        placeholder="xxxxxxxx"
                        autoComplete="current-password"
                        icon={<Lock className="h-4 w-4" />}
                      />
                    </motion.div>
                  )}

                  {loginMode === 'phone' && (
                    <motion.div
                      key="mode-phone"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-4"
                    >
                      <PhoneCountryInput
                        id="login-phone-main"
                        label={t.phoneLabel}
                        value={phoneInput}
                        onChange={setPhoneInput}
                        placeholder="xx-xxx-xx-xx"
                        autoComplete="tel"
                      />
                      <NoSpaceInput
                        id="login-password-p"
                        label={t.passwordLabel}
                        type="password"
                        value={password}
                        onChange={setPassword}
                        placeholder="xxxxxxxx"
                        autoComplete="current-password"
                        icon={<Lock className="h-4 w-4" />}
                      />
                    </motion.div>
                  )}

                  {loginMode === 'email' && (
                    <motion.div
                      key="mode-email"
                      initial={{ opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -8 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-3.5"
                    >
                      <button
                        type="button"
                        disabled={pickingGoogle}
                        onClick={handlePickGoogleGmail}
                        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                      >
                        <GoogleLogo className="h-4 w-4 shrink-0" />
                        <span>{pickingGoogle ? t.pickingGoogleBtn : t.pickGoogleBtn}</span>
                      </button>

                      {googlePickedEmail &&
                        googlePickedEmail.toLowerCase() === emailInput.trim().toLowerCase() && (
                          <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {t.googleSelectedBadge}: {googlePickedEmail}
                            </span>
                          </div>
                        )}

                      <NoSpaceInput
                        id="login-email-main"
                        label={t.gmailLabel}
                        type="email"
                        value={emailInput}
                        onChange={(v) => {
                          setEmailInput(v);
                          if (v.trim().toLowerCase() !== googlePickedEmail.toLowerCase()) {
                            setGoogleIdToken('');
                          }
                        }}
                        placeholder="xxxxxxxx"
                        autoComplete="email"
                        icon={<Mail className="h-4 w-4" />}
                      />

                      <NoSpaceInput
                        id="login-password-e"
                        label={t.passwordLabel}
                        type="password"
                        value={password}
                        onChange={setPassword}
                        placeholder="xxxxxxxx"
                        autoComplete="current-password"
                        icon={<Lock className="h-4 w-4" />}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/70">
                  <input
                    type="checkbox"
                    checked={keepSignedIn}
                    onChange={(e) => setKeepSignedIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {t.keepSignedInTitle}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.keepSignedInSub}
                    </div>
                  </div>
                </label>

                {error && !loginEmailVerifyRequired && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    {error}
                  </motion.div>
                )}

                <motion.button
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  <span>{loading ? t.signingInBtn : t.signInBtn}</span>
                  <ArrowRight className="h-4 w-4" />
                </motion.button>
              </form>

              {loginEmailVerifyRequired && (
                <motion.div
                  ref={loginVerifyBoxRef}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-4 space-y-3 rounded-2xl border border-amber-300 bg-amber-50/95 p-4 text-xs shadow-sm dark:border-amber-700/70 dark:bg-amber-950/45"
                >
                  <div className="flex items-start gap-2 font-bold text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <span>
                      {tr('5 dəfə istifadəçi adı və ya şifrə səhv daxil edildi. Hesaba giriş etmək üçün «Gmail-ə kod göndər» düyməsinə basıb hesabınızı doğrulayın.')}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={loginPickingGoogle}
                      onClick={handlePickGoogleForLoginVerify}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                    >
                      <GoogleLogo className="h-4 w-4 shrink-0" />
                      <span>{loginPickingGoogle ? t.pickingGoogleBtn : t.pickGoogleBtn}</span>
                    </button>

                    <div
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendLoginOtp();
                        }
                      }}
                    >
                      <NoSpaceInput
                        id="login-verify-email"
                        label={t.gmailLabel}
                        type="email"
                        value={loginVerifyEmail}
                        onChange={setLoginVerifyEmail}
                        placeholder="xxxxxxxx@gmail.com"
                        autoComplete="email"
                        icon={<Mail className="h-4 w-4" />}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={
                        loginOtpSending ||
                        Boolean(quota?.limitReached) ||
                        loginOtpCooldownRemainingMs > 0
                      }
                      onClick={handleSendLoginOtp}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                    >
                      <Mail className="h-4 w-4" />
                      <span>
                        {loginOtpSending
                          ? tr('Göndərilir...')
                          : loginOtpCooldownRemainingMs > 0
                            ? tr('Növbəti kod üçün: {time}', {
                                time: formatCountdownMmSs(loginOtpCooldownRemainingMs),
                              })
                            : loginOtpChallengeId
                              ? tr('Yenidən kod göndər')
                              : tr('Gmail-ə kod göndər')}
                      </span>
                    </button>

                    {loginOtpChallengeId && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-300/70 bg-blue-50/85 px-3 py-2 text-[11px] font-bold text-slate-800 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-slate-100">
                        <span>
                          {loginOtpRemainingMs <= 0
                            ? tr('Kodun müddəti bitdi')
                            : tr('OTP Doğrulama')}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 font-mono-num text-[11px] font-extrabold text-white">
                          <Clock className="h-3 w-3" />
                          {formatCountdownMmSs(loginOtpRemainingMs)}
                        </span>
                      </div>
                    )}

                    {loginVerifyInfo && (!loginOtpChallengeId || loginOtpRemainingMs > 0) && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
                        {loginVerifyInfo}
                      </div>
                    )}

                    <div className="space-y-1.5 pt-0.5">
                      <label
                        htmlFor="login-verify-otp-code"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {tr('8 rəqəmli OTP kodu')}
                      </label>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          ref={loginOtpInputRef}
                          id="login-verify-otp-code"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={8}
                          autoComplete="one-time-code"
                          disabled={Boolean(loginOtpChallengeId) && loginOtpRemainingMs <= 0}
                          value={loginOtpCode}
                          onKeyDown={(e) => {
                            if (e.key === ' ') {
                              e.preventDefault();
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleVerifyLoginOtp();
                            }
                          }}
                          onChange={(e) =>
                            setLoginOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))
                          }
                          placeholder="00000000"
                          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-center font-mono-num text-base font-extrabold tracking-[0.26em] text-slate-900 caret-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:caret-white dark:placeholder:text-slate-500"
                        />
                      </div>
                    </div>

                    {loginVerifyError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {loginVerifyError}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={
                        loginOtpVerifying ||
                        !loginOtpChallengeId ||
                        loginOtpRemainingMs <= 0 ||
                        loginOtpCode.length !== 8
                      }
                      onClick={handleVerifyLoginOtp}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {loginOtpVerifying
                          ? tr('Yoxlanılır...')
                          : tr('Kodu təsdiqlə və daxil ol')}
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </>
          ) : authTab === 'register' ? (
            <>
              <div className="mb-4">
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {t.registerTitle}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {t.registerSub}
                </p>
              </div>

              {nextDayResume && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                >
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <span>
                    {tr('Dünən gündəlik limit dolduğu üçün qeydiyyatınız yarımçıq qalmışdı. Bu gün limit yeniləndi — aşağıdakı «OTP Göndər» düyməsinə basaraq doğrulamanı tamamlaya bilərsiniz.')}
                  </span>
                </motion.div>
              )}

              {!isOtpStage ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <NoSpaceInput
                    id="reg-username"
                    label={t.usernameLabel}
                    value={regUsername}
                    onChange={setRegUsername}
                    placeholder="xxxxxxxx"
                    autoComplete="username"
                    icon={<UserPlus className="h-4 w-4" />}
                  />

                  <NoSpaceInput
                    id="reg-email"
                    label={t.gmailLabel}
                    type="email"
                    value={regEmail}
                    onChange={setRegEmail}
                    placeholder="xxxxxxxx@gmail.com"
                    autoComplete="email"
                    icon={<Mail className="h-4 w-4" />}
                    helperText={t.registerHint}
                  />

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-slate-100/80 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:bg-slate-800/70">
                    <input
                      type="checkbox"
                      checked={keepSignedIn}
                      onChange={(e) => setKeepSignedIn(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        {t.keepSignedInTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.keepSignedInSub}
                      </div>
                    </div>
                  </label>

                  {(regError || quota?.limitReached) && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {quota?.limitReached
                          ? tr('Bu gün limit bittiği için yarın OTP doğrulamayı yapmalısınız')
                          : regError}
                      </span>
                    </motion.div>
                  )}

                  <motion.button
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.985 }}
                    type="submit"
                    disabled={otpSending || Boolean(quota?.limitReached) || otpCooldownRemainingMs > 0}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {otpCooldownRemainingMs > 0 ? (
                      <>
                        <Clock className="h-4 w-4" />
                        <span className="font-mono-num">
                          {tr('Növbəti kod üçün: {time}', {
                            time: formatCountdownMmSs(otpCooldownRemainingMs),
                          })}
                        </span>
                      </>
                    ) : (
                      <>
                        <Mail className="h-4 w-4" />
                        <span>{otpSending ? t.registeringBtn : tr('OTP Göndər')}</span>
                      </>
                    )}
                  </motion.button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtpAndRegister} className="space-y-4">
                  {/* Active Countdown Banner */}
                  <div
                    className={`rounded-2xl border p-3.5 text-xs ${
                      isOtpExpired
                        ? 'border-red-300 bg-red-50/90 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
                        : 'border-blue-300/70 bg-blue-50/80 text-slate-800 dark:border-blue-500/40 dark:bg-blue-950/35 dark:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-bold">
                        <ShieldCheck
                          className={`h-4 w-4 shrink-0 ${
                            isOtpExpired ? 'text-red-500' : 'text-blue-500'
                          }`}
                        />
                        <span>{isOtpExpired ? tr('Kodun müddəti bitdi') : tr('OTP Doğrulama')}</span>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono-num text-xs font-extrabold ${
                          isOtpExpired
                            ? 'bg-red-600 text-white'
                            : otpRemainingMs <= 60_000
                              ? 'bg-amber-500 text-white animate-pulse'
                              : 'bg-blue-600 text-white'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatCountdownMmSs(otpRemainingMs)}</span>
                      </div>
                    </div>

                    <p className="mt-1.5 text-[11px] leading-relaxed opacity-90">
                      {isOtpExpired ? (
                        tr('15 dəqiqəlik müddət bitdiyi üçün bu kod etibarsızdır. Zəhmət olmasa aşağıdakı düymə ilə yenidən OTP kodu göndərin.')
                      ) : (
                        <>
                          {tr('{email} ünvanına göndərilən 8 rəqəmli təsdiq kodunu daxil edin:', {
                            email: regEmail,
                          })}{' '}
                          ({tr('Hesab')}: <strong>{regUsername}</strong>)
                        </>
                      )}
                    </p>

                    {otpCooldownRemainingMs > 0 && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-amber-300/80 bg-amber-50/90 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-200">
                        <span>{tr('Növbəti kod üçün gözləmə:')}</span>
                        <span className="inline-flex items-center gap-1 font-mono-num font-bold">
                          <Clock className="h-3 w-3" />
                          {formatCountdownMmSs(otpCooldownRemainingMs)}
                        </span>
                      </div>
                    )}
                  </div>

                  {regInfo && !isOtpExpired && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
                      {regInfo}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-otp-code"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {tr('8 rəqəmli OTP kodu')}
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reg-otp-code"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={8}
                        autoComplete="one-time-code"
                        disabled={isOtpExpired}
                        value={otpCode}
                        onKeyDown={(e) => {
                          if (e.key === ' ') e.preventDefault();
                        }}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                        placeholder="00000000"
                        className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-center font-mono-num text-lg font-extrabold tracking-[0.26em] sm:tracking-[0.34em] text-slate-900 caret-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:caret-white dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900 dark:focus:ring-blue-500/25"
                      />
                    </div>
                  </div>

                  {regError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                    >
                      {regError}
                    </motion.div>
                  )}

                  {!isOtpExpired ? (
                    <motion.button
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      type="submit"
                      disabled={otpVerifying || otpCode.length !== 8}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {otpVerifying ? tr('Yoxlanılır...') : tr('Kodu təsdiqlə və hesab yarat')}
                      </span>
                    </motion.button>
                  ) : (
                    <motion.button
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.985 }}
                      type="button"
                      disabled={otpSending || Boolean(quota?.limitReached) || otpCooldownRemainingMs > 0}
                      onClick={() => handleSendOtp()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-55"
                    >
                      <RefreshCw className={`h-4 w-4 ${otpSending ? 'animate-spin' : ''}`} />
                      <span>
                        {otpSending
                          ? tr('Göndərilir...')
                          : otpCooldownRemainingMs > 0
                            ? tr('Gözləyin ({time})', {
                                time: formatCountdownMmSs(otpCooldownRemainingMs),
                              })
                            : tr('Yenidən OTP Göndər')}
                      </span>
                    </motion.button>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                    <button
                      type="button"
                      onClick={handleResetOtpFlow}
                      className="font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {tr('← Məlumatları dəyiş')}
                    </button>
                    {!isOtpExpired && (
                      <button
                        type="button"
                        disabled={otpSending || Boolean(quota?.limitReached) || otpCooldownRemainingMs > 0}
                        onClick={() => handleSendOtp()}
                        className="font-mono-num font-semibold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
                      >
                        {otpSending
                          ? tr('Göndərilir...')
                          : otpCooldownRemainingMs > 0
                            ? tr('Yenidən göndər ({time})', {
                                time: formatCountdownMmSs(otpCooldownRemainingMs),
                              })
                            : tr('Yenidən kod göndər')}
                      </button>
                    )}
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight">
                  {t.guestTitle}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.guestSub}
                </p>
              </div>

              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs text-slate-700 space-y-2 dark:border-amber-800/50 dark:bg-amber-950/25 dark:text-slate-200">
                <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                  <Zap className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>{tr('Anında təsadüfi hesab: guestXXXXXX')}</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <li>• {tr('Şifrə, telefon və ya Gmail yazmadan birbaşa söhbətə daxil olun.')}</li>
                  <li>• {tr('Hesabdan çıxdığınız anda bütün mesajlar və məlumatlar tamamilə silinir.')}</li>
                  <li>• {tr('Mağaza, ödənişli paketlər və NOVA qazanma bu rejimdə deaktivdir.')}</li>
                </ul>
              </div>

              {guestError && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {guestError}
                </motion.div>
              )}

              <motion.button
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.985 }}
                type="button"
                disabled={guestLoading}
                onClick={handleOpenGuestAccount}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 shadow-sm transition-colors hover:bg-amber-400 disabled:opacity-60"
              >
                <Zap className="h-4 w-4" />
                <span>{guestLoading ? tr('Hesab açılır...') : t.guestOpenBtn}</span>
                <ArrowRight className="h-4 w-4" />
              </motion.button>
            </div>
          )}

          {/* Existing Pending Request Resume Box (if an older browser session has one) */}
          {authTab !== 'guest' && savedReq && regStatus && (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/70 space-y-2.5">
              {regStatus.status === 'pending' && (
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 text-amber-600 dark:text-amber-400">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 animate-pulse" />
                    <div>
                      <div className="font-bold">{tr('Əvvəlki müraciət gözləmədədir')}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tr('Ad:')}{' '}
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {regStatus.requestedName}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={resetSavedRequest}
                    className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                  >
                    {tr('Sil')}
                  </button>
                </div>
              )}

              {(regStatus.status === 'approved_manual' || regStatus.status === 'approved_auto') && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 font-display text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{tr('Hesabınız açılmışdır!')}</span>
                  </div>
                  <button
                    type="button"
                    disabled={claiming}
                    onClick={handleClaimAccount}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{claiming ? tr('Daxil olunur...') : tr('Hesaba daxil ol')}</span>
                  </button>
                </div>
              )}

              {regStatus.status === 'rejected' && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-red-600 dark:text-red-400">
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>{tr('Əvvəlki müraciət rədd edilmişdir.')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={resetSavedRequest}
                    className="text-[11px] font-semibold text-slate-400 hover:text-slate-600"
                  >
                    {tr('Bağla')}
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  BellRing,
  Camera,
  Check,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Download,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Moon,
  Phone,
  PlusSquare,
  RefreshCw,
  Send,
  Share,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Ticket,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, stripSpaces, uploadMediaFile } from '../api';
import {
  formatCountdownMmSs,
  formatOtpExpiryClock,
  getOrCreateOtpDeviceId,
  sendRegistrationOtpEmail,
} from '../emailOtp';
import { consumeGoogleRedirectResult, pickGmailWithGoogle } from '../firebaseClient';
import { LanguageSwitcher, useT } from '../i18n';
import {
  DEVICE_META,
  openDeviceOnboardingModal,
  useSelectedDevice,
} from '../deviceProfile';
import {
  getPushCapabilityStatus,
  PushCapabilityStatus,
  requestAndEnablePush,
  usePWAInstall,
} from '../pushNotifications';
import {
  BADGE_CATALOG,
  BORDER_CATALOG,
  BorderId,
  BorderRequestRecord,
  GamingMsgTheme,
  getNovaCashbackForAzn,
  getNovaCostForAzn,
  LockedBorderId,
  MSG_COLOR_CATALOG,
  MSG_GAMING_THEME_CATALOG,
  MsgTheme,
  NOVA_CYCLE_DURATION_MS,
  NOVA_DAILY_MAX_EARN,
  NOVA_PACK_CATALOG,
  NOVA_TIME_MILESTONES,
  NovaPackId,
  NovaPurchaseRequestRecord,
  PlusPaymentMethod,
  PlusPlan,
  PlusRequestRecord,
  PlusTier,
  PricingMap,
  PublicUser,
  ThemeMode,
  ThemeRequestRecord,
  UserMe,
} from '../types';
import { Avatar } from './Avatar';
import { TEMP_PASSWORD_STORAGE_KEY } from './LoginScreen';
import { MessageThemeFrame } from './MessageThemeFrame';
import { NoSpaceInput } from './NoSpaceInput';
import { PhoneCountryInput } from './PhoneCountryInput';
import {
  NovaIcon,
  PlusBadge,
  resolveAccountBadges,
  UltraPlusBadge,
  VerifiedBadge,
  VerifiedBadges,
} from './VerifiedBadge';

const M10_TARGET_NUMBER = '+994 (60) 579-65-91';
const BANK_CARD_TARGET_NUMBER = '5243 7544 5171 7290';

interface ProfileModalProps {
  me: UserMe;
  pendingPhoneRequest: boolean;
  pricing?: PricingMap;
  friends?: PublicUser[];
  adminPendingCount?: number;
  initialSection?: 'nova' | 'gmail';
  tourMode?: 'onboarding' | 'gmail';
  onClose: () => void;
  onUpdated: (user: UserMe) => void;
  onPhoneRequested: () => void;
  onOpenCameraForAvatar: (onCaptured: (url: string) => void) => void;
  onOpenAdmin?: () => void;
  onTourFieldsReadyChange?: (ready: boolean) => void;
  onPushStatusChanged?: (status: PushCapabilityStatus) => void;
  isTourActive?: boolean;
}

const isValidComEmail = (v: string) =>
  !/\s/.test(v) && /^[^\s@]+@[^\s@]+\.com$/i.test(v);

export function ProfileModal({
  me,
  pendingPhoneRequest,
  pricing:  initialPricing,
  friends = [],
  adminPendingCount = 0,
  initialSection,
  tourMode = 'onboarding',
  onClose,
  onUpdated,
  onPhoneRequested,
  onOpenCameraForAvatar,
  onOpenAdmin,
  onTourFieldsReadyChange,
  onPushStatusChanged,
  isTourActive = false,
}: ProfileModalProps) {
  const t = useT();
  const [username, setUsername] = useState(me.username);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState(me.email || '');
  const [pickingGoogleEmail, setPickingGoogleEmail] = useState(false);
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpChallengedEmail, setOtpChallengedEmail] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpRemainingMs, setOtpRemainingMs] = useState(0);
  const [otpCooldownUntil, setOtpCooldownUntil] = useState(0);
  const [otpCooldownRemainingMs, setOtpCooldownRemainingMs] = useState(0);
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpInfo, setOtpInfo] = useState('');
  const [tempPassword, setTempPassword] = useState(() => {
    try {
      return sessionStorage.getItem(TEMP_PASSWORD_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [phone, setPhone] = useState(me.phone);
  const [bio, setBio] = useState(me.bio || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me.avatarUrl);
  const [themeMode, setThemeMode] = useState<ThemeMode>(me.themeMode);
  const [activeMsgTheme, setActiveMsgTheme] = useState<MsgTheme>(me.activeMsgTheme);
  const [activeAvatarBorder, setActiveAvatarBorder] = useState<BorderId>(
    me.activeAvatarBorder || 'none',
  );
  const [pricingMap, setPricingMap] = useState<PricingMap>(initialPricing || {});
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reqLoading, setReqLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [pushStatus, setPushStatus] = useState<PushCapabilityStatus>(() =>
    getPushCapabilityStatus(),
  );
  const [enablingPush, setEnablingPush] = useState(false);
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();
  const selectedDevice = useSelectedDevice();
  const myBadges = resolveAccountBadges(me.badges, me.username, me.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const plusSectionRef = useRef<HTMLDivElement>(null);
  const novaSectionRef = useRef<HTMLDivElement>(null);
  const gmailSectionRef = useRef<HTMLDivElement>(null);
  const [novaBusyKey, setNovaBusyKey] = useState<string | null>(null);

  const [plusStatus, setPlusStatus] = useState<{
    stripeConfigured: boolean;
    active: boolean;
    tier: PlusTier;
    expiresAt: number | null;
    monthsPurchased: number;
    ultraMonthsPurchased: number;
    introMonthsRemaining: number;
    nextPriceAzn: number;
    isIntroPrice: boolean;
    ultraIntroMonthsRemaining: number;
    ultraNextPriceAzn: number;
    ultraIsIntroPrice: boolean;
    pendingRequest: PlusRequestRecord | null;
  } | null>(null);
  const [plusBusy, setPlusBusy] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<PlusPlan | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PlusPaymentMethod | null>(null);
  const [senderLast4, setSenderLast4] = useState('');
  const [copiedRequisite, setCopiedRequisite] = useState<'m10' | 'card' | null>(null);
  const [unlockingThemeId, setUnlockingThemeId] = useState<string | null>(null);

  // Gaming Mesaj Temaları Purchase State
  const [pendingThemeReqs, setPendingThemeReqs] = useState<ThemeRequestRecord[]>([]);
  const [checkoutThemeId, setCheckoutThemeId] = useState<GamingMsgTheme | null>(null);
  const [themePayMethod, setThemePayMethod] = useState<PlusPaymentMethod | null>(null);
  const [themeLast4, setThemeLast4] = useState('');
  const [themePayBusy, setThemePayBusy] = useState(false);
  const themeCheckoutRef = useRef<HTMLDivElement>(null);

  // Profil Kənarlıqları (Avatar Borders) Purchase State
  const [pendingBorderReqs, setPendingBorderReqs] = useState<BorderRequestRecord[]>([]);
  const [checkoutBorderId, setCheckoutBorderId] = useState<LockedBorderId | null>(null);
  const [borderPayMethod, setBorderPayMethod] = useState<PlusPaymentMethod | null>(null);
  const [borderLast4, setBorderLast4] = useState('');
  const [borderPayBusy, setBorderPayBusy] = useState(false);
  const borderCheckoutRef = useRef<HTMLDivElement>(null);

  // NOVA Packages Purchase State
  const [pendingNovaReqs, setPendingNovaReqs] = useState<NovaPurchaseRequestRecord[]>([]);
  const [checkoutNovaPackId, setCheckoutNovaPackId] = useState<NovaPackId | null>(null);
  const [novaPayMethod, setNovaPayMethod] = useState<PlusPaymentMethod | null>(null);
  const [novaLast4, setNovaLast4] = useState('');
  const [novaPayBusy, setNovaPayBusy] = useState(false);
  const novaCheckoutRef = useRef<HTMLDivElement>(null);

  // Secret Promo Code & Friend NOVA Transfer State
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [promoSuccess, setPromoSuccess] = useState('');

  const eligibleFriends = React.useMemo(
    () => friends.filter((f) => !f.isGuest && f.id !== me.id),
    [friends, me.id],
  );
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferAmountInput, setTransferAmountInput] = useState('');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [transferSuccess, setTransferSuccess] = useState('');

  useEffect(() => {
    if (eligibleFriends.length === 0) {
      if (transferTargetId) setTransferTargetId('');
    } else if (!eligibleFriends.some((f) => f.id === transferTargetId)) {
      setTransferTargetId(eligibleFriends[0].id);
    }
  }, [eligibleFriends, transferTargetId]);

  const existingCleanEmail = (me.email || '').trim().toLowerCase();
  const typedCleanEmail = email.trim().toLowerCase();
  const needsEmailOtp = !existingCleanEmail || typedCleanEmail !== existingCleanEmail;
  const hasActiveOtpForTypedEmail = Boolean(
    otpChallengeId && otpExpiresAt && otpChallengedEmail === typedCleanEmail,
  );
  const isProfileOtpExpired = hasActiveOtpForTypedEmail && otpRemainingMs <= 0;

  useEffect(() => {
    if (me.isGuest) return;
    if (initialSection === 'nova') {
      const id = window.setTimeout(() => {
        novaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(id);
    }
    if (initialSection === 'gmail') {
      const id = window.setTimeout(() => {
        gmailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return () => window.clearTimeout(id);
    }
  }, [initialSection, me.isGuest]);

  useEffect(() => {
    if (me.isGuest) return;
    const devId = getOrCreateOtpDeviceId();
    apiFetch<{ nextAllowedAt?: number; cooldownRemainingMs?: number }>(
      `/api/auth/otp/quota?deviceId=${encodeURIComponent(devId)}`,
    )
      .then((q) => {
        const cooldownMs = Math.max(
          0,
          q.cooldownRemainingMs ?? (q.nextAllowedAt ? q.nextAllowedAt - Date.now() : 0),
        );
        if (cooldownMs > 0) {
          setOtpCooldownUntil(q.nextAllowedAt || Date.now() + cooldownMs);
          setOtpCooldownRemainingMs(cooldownMs);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!otpChallengeId || !otpExpiresAt) {
      setOtpRemainingMs(0);
      return;
    }
    const tick = () => {
      setOtpRemainingMs(Math.max(0, otpExpiresAt - Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [otpChallengeId, otpExpiresAt]);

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

  useEffect(() => {
    if (initialPricing && Object.keys(initialPricing).length > 0) {
      setPricingMap(initialPricing);
    }
  }, [initialPricing]);

  useEffect(() => {
    setActiveAvatarBorder(me.activeAvatarBorder || 'none');
  }, [me.activeAvatarBorder]);

  useEffect(() => {
    const emailFormatOk = isValidComEmail(email.trim());
    const emailVerifiedReady =
      emailFormatOk &&
      (!needsEmailOtp ||
        (hasActiveOtpForTypedEmail && otpRemainingMs > 0 && /^\d{8}$/.test(otpCode.trim())));
    const passwordReady =
      tourMode === 'gmail'
        ? password.length === 0 || (password.length >= 4 && !/\s/.test(password))
        : password.length >= 4 && !/\s/.test(password);
    onTourFieldsReadyChange?.(emailVerifiedReady && passwordReady);
  }, [
    password,
    email,
    needsEmailOtp,
    hasActiveOtpForTypedEmail,
    otpRemainingMs,
    otpCode,
    tourMode,
    onTourFieldsReadyChange,
  ]);

  useEffect(() => {
    if (me.isGuest) return;
    apiFetch<{
      stripeConfigured: boolean;
      active: boolean;
      tier: PlusTier;
      expiresAt: number | null;
      monthsPurchased: number;
      ultraMonthsPurchased: number;
      introMonthsRemaining: number;
      nextPriceAzn: number;
      isIntroPrice: boolean;
      ultraIntroMonthsRemaining: number;
      ultraNextPriceAzn: number;
      ultraIsIntroPrice: boolean;
      pendingRequest: PlusRequestRecord | null;
    }>('/api/plus/status')
      .then((res) => setPlusStatus(res))
      .catch(() => {});

    apiFetch<{ pendingRequests: ThemeRequestRecord[] }>('/api/themes/status')
      .then((res) => setPendingThemeReqs(res.pendingRequests || []))
      .catch(() => {});

    apiFetch<{ pendingRequests: BorderRequestRecord[] }>('/api/borders/status')
      .then((res) => setPendingBorderReqs(res.pendingRequests || []))
      .catch(() => {});

    apiFetch<{ pendingRequests: NovaPurchaseRequestRecord[] }>('/api/nova/status')
      .then((res) => setPendingNovaReqs(res.pendingRequests || []))
      .catch(() => {});

    if (!initialPricing || Object.keys(initialPricing).length === 0) {
      apiFetch<{ pricing: PricingMap }>('/api/pricing')
        .then((res) => {
          if (res.pricing) setPricingMap(res.pricing);
        })
        .catch(() => {});
    }
  }, [
    me.isGuest,
    me.isPlus,
    me.plusTier,
    me.plusInfo?.monthsPurchased,
    me.plusInfo?.ultraMonthsPurchased,
    me.unlockedThemes.length,
    me.unlockedBorders?.length,
    me.novaBalance,
    initialPricing,
  ]);

  function getLivePrice(itemKey: string, fallbackPrice: number) {
    const entry = pricingMap[itemKey];
    if (!entry) {
      const fallbackNova = getNovaCostForAzn(fallbackPrice);
      return {
        priceAzn: fallbackPrice,
        regularPriceAzn: fallbackPrice,
        isPromoActive: false,
        promoExpiresAt: null as number | null,
        novaPrice: fallbackNova,
        regularNovaPrice: fallbackNova,
        isNovaPromoActive: false,
      };
    }
    const fallbackNova = getNovaCostForAzn(entry.priceAzn);
    return {
      priceAzn: entry.priceAzn,
      regularPriceAzn: entry.regularPriceAzn ?? entry.permanentPriceAzn ?? fallbackPrice,
      isPromoActive: Boolean(entry.isPromoActive),
      promoExpiresAt: entry.promoExpiresAt ?? null,
      novaPrice: typeof entry.novaPrice === 'number' ? entry.novaPrice : fallbackNova,
      regularNovaPrice:
        typeof entry.regularNovaPrice === 'number' ? entry.regularNovaPrice : fallbackNova,
      isNovaPromoActive: Boolean(entry.isNovaPromoActive),
    };
  }

  async function handleEnablePhonePush() {
    setEnablingPush(true);
    setError('');
    setSuccess('');
    const res = await requestAndEnablePush();
    setPushStatus(res.status);
    onPushStatusChanged?.(res.status);
    setEnablingPush(false);
    if (res.ok) {
      setSuccess('Telefon bildirişləri aktiv edildi!');
    } else if (res.error) {
      setError(res.error);
    }
  }

  const phoneEditable = me.role === 'admin' || me.canChangePhone || !me.phone;

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError('');
    try {
      const uploaded = await uploadMediaFile(file);
      setAvatarUrl(uploaded.url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Şəkil yüklənə bilmədi');
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleProfileEmailChange(nextVal: string) {
    setEmail(nextVal);
    setOtpError('');
    if (nextVal.trim().toLowerCase() !== otpChallengedEmail) {
      setOtpChallengeId(null);
      setOtpChallengedEmail('');
      setOtpExpiresAt(null);
      setOtpRemainingMs(0);
      setOtpCode('');
      setOtpInfo('');
    }
  }

  useEffect(() => {
    let cancelled = false;
    consumeGoogleRedirectResult('profile').then((picked) => {
      if (cancelled || !picked) return;
      handleProfileEmailChange(picked.email);
      setSuccess(`Google hesabınızdan seçildi: ${picked.email}. İndi OTP kodu göndərərək təsdiqləyin.`);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handlePickGoogleForProfile() {
    setError('');
    setPickingGoogleEmail(true);
    try {
      const picked = await pickGmailWithGoogle('profile');
      if ('redirected' in picked) {
        return;
      }
      handleProfileEmailChange(picked.email);
      setPickingGoogleEmail(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google hesabı seçilə bilmədi');
      setPickingGoogleEmail(false);
    }
  }

  async function handleSendProfileOtp() {
    setOtpError('');
    setOtpInfo('');
    setError('');

    if (!email.trim()) {
      setOtpError('Gmail ünvanınızı daxil edin.');
      return;
    }
    if (/\s/.test(email)) {
      setOtpError('Gmail ünvanında boşluq (SPACE) ola bilməz.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidComEmail(cleanEmail)) {
      setOtpError('Gmail ünvanı düzgün olmalı və sonu .com ilə bitməlidir (məs: ad@gmail.com).');
      return;
    }
    if (!needsEmailOtp) {
      setOtpInfo('Bu Gmail ünvanı artıq hesabınızda təsdiqlənib.');
      return;
    }

    setOtpSending(true);
    try {
      const devId = getOrCreateOtpDeviceId();
      const resp = await fetch('/api/auth/otp/profile-request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RobloxChat',
          'x-device-id': devId,
        },
        body: JSON.stringify({
          email: cleanEmail,
          deviceId: devId,
        }),
      });
      const payload = (await resp.json().catch(() => ({}))) as {
        error?: string;
        cooldownActive?: boolean;
        cooldownRemainingMs?: number;
        nextAllowedAt?: number;
        challengeId?: string;
        passcode?: string;
        expiresAt?: number;
        timeText?: string;
      };

      if (!resp.ok) {
        if (payload.cooldownActive && payload.cooldownRemainingMs) {
          const nextAt = payload.nextAllowedAt || Date.now() + payload.cooldownRemainingMs;
          setOtpCooldownUntil(nextAt);
          setOtpCooldownRemainingMs(payload.cooldownRemainingMs);
        }
        setOtpError(payload.error || 'OTP kodu göndərilə bilmədi.');
        return;
      }

      if (!payload.challengeId || !payload.passcode || !payload.expiresAt) {
        setOtpError('Serverdən natamam OTP məlumatı gəldi.');
        return;
      }

      await sendRegistrationOtpEmail({
        email: cleanEmail,
        passcode: payload.passcode,
        expiresAt: payload.expiresAt,
        fallbackTimeText: payload.timeText,
      });

      const cdMs = Math.max(
        0,
        payload.cooldownRemainingMs ?? (payload.nextAllowedAt ? payload.nextAllowedAt - Date.now() : 0),
      );
      if (cdMs > 0) {
        setOtpCooldownUntil(payload.nextAllowedAt || Date.now() + cdMs);
        setOtpCooldownRemainingMs(cdMs);
      }

      setOtpChallengeId(payload.challengeId);
      setOtpChallengedEmail(cleanEmail);
      setOtpExpiresAt(payload.expiresAt);
      setOtpRemainingMs(Math.max(0, payload.expiresAt - Date.now()));
      setOtpCode('');
      setOtpInfo(
        `${cleanEmail} ünvanına 8 rəqəmli təsdiq kodu göndərildi (bitmə saatı: ${formatOtpExpiryClock(payload.expiresAt)}).`,
      );
    } catch (err: unknown) {
      setOtpError(
        err instanceof Error
          ? err.message
          : 'OTP kodu göndərilə bilmədi. Gmail ünvanınızı yoxlayın.',
      );
    } finally {
      setOtpSending(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setOtpError('');
    setSuccess('');

    if (me.isGuest) {
      setSaving(true);
      try {
        const res = await apiFetch<{ user: UserMe }>('/api/profile/update', {
          method: 'POST',
          body: JSON.stringify({
            themeMode,
          }),
        });
        onUpdated(res.user);
        setSuccess('Ayarlar yadda saxlanıldı!');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Yeniləmə alınmadı');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!email.trim()) {
      setError('Gmail ünvanı mütləq daxil edilməlidir (məs: ad@gmail.com).');
      gmailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (/\s/.test(email)) {
      setError('Gmail ünvanında boşluq (SPACE) ola bilməz.');
      return;
    }
    if (!isValidComEmail(email.trim())) {
      setError('Gmail ünvanı düzgün olmalı və sonu .com ilə bitməlidir.');
      return;
    }

    if (needsEmailOtp) {
      if (!hasActiveOtpForTypedEmail) {
        setError('Gmail ünvanını təsdiqləmək üçün əvvəlcə «OTP Göndər» düyməsinə basın.');
        gmailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (isProfileOtpExpired) {
        setError('Kodun 15 dəqiqəlik müddəti bitdi (kod etibarsızdır). Zəhmət olmasa yenidən OTP kodu göndərin.');
        return;
      }
      if (!/^\d{8}$/.test(otpCode.trim())) {
        setError('Gmail ünvanınıza göndərilən 8 rəqəmli OTP təsdiq kodunu tam daxil edin.');
        return;
      }
    }

    if (isTourActive && !me.firstLoginCompleted) {
      if (password.length < 4 || /\s/.test(password)) {
        setError('İlk girişdə yeni şifrənizi daxil etməlisiniz (minimum 4 simvol, boşluqsuz).');
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        username,
        bio: bio.trim(),
        avatarUrl,
        themeMode,
        activeMsgTheme,
        activeAvatarBorder,
        email: email.trim().toLowerCase(),
      };
      if (needsEmailOtp && otpChallengeId) {
        payload.emailChallengeId = otpChallengeId;
        payload.emailOtpCode = otpCode.trim();
      }
      if (password) {
        payload.password = password;
        if (!me.firstLoginCompleted) {
          payload.firstLoginCompleted = true;
        }
      }
      if (phoneEditable && phone.length > 0) {
        payload.phone = phone;
      }

      const res = await apiFetch<{ user: UserMe }>('/api/profile/update', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onUpdated(res.user);
      setPassword('');
      setOtpChallengeId(null);
      setOtpChallengedEmail('');
      setOtpExpiresAt(null);
      setOtpRemainingMs(0);
      setOtpCode('');
      setOtpInfo('');
      setOtpError('');
      if (res.user.firstLoginCompleted) {
        try {
          sessionStorage.removeItem(TEMP_PASSWORD_STORAGE_KEY);
        } catch {
          // ignore
        }
        setTempPassword('');
      }
      onTourFieldsReadyChange?.(false);
      setSuccess('Profil məlumatlarınız yadda saxlanıldı!');
      if (isTourActive && (tourMode === 'gmail' ? Boolean(res.user.email) : res.user.firstLoginCompleted)) {
        onClose();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Yadda saxlanıla bilmədi');
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestPhone() {
    setReqLoading(true);
    setError('');
    setSuccess('');
    try {
      await apiFetch('/api/profile/request-phone-change', { method: 'POST' });
      onPhoneRequested();
      setSuccess('Nömrə dəyişdirmə istəyi WChat Admin hesabına göndərildi!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'İstək göndərilə bilmədi');
    } finally {
      setReqLoading(false);
    }
  }

  function handleStartPlanPurchase(plan: PlusPlan) {
    setError('');
    setSuccess('');
    setCheckoutPlan(plan);
    setPaymentMethod(null);
    setSenderLast4('');
    setCopiedRequisite(null);
  }

  async function handleCopyRequisite(kind: 'm10' | 'card', text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRequisite(kind);
      window.setTimeout(() => setCopiedRequisite((prev) => (prev === kind ? null : prev)), 1800);
    } catch {
      // ignore
    }
  }

  async function handleSubmitManualPlusRequest() {
    if (!checkoutPlan) return;
    if (!paymentMethod) {
      setError('Zəhmət olmasa ödəniş üsulunu seçin (m10 və ya Bank kartı).');
      return;
    }
    if (!/^\d{4}$/.test(senderLast4)) {
      setError(
        paymentMethod === 'm10'
          ? 'Nömrənizin son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).'
          : 'Göndərən kartın son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).',
      );
      return;
    }
    setPlusBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; request: PlusRequestRecord }>('/api/plus/request', {
        method: 'POST',
        body: JSON.stringify({
          plan: checkoutPlan,
          paymentMethod,
          last4: senderLast4,
        }),
      });
      setPlusStatus((prev) =>
        prev ? { ...prev, pendingRequest: res.request } : prev,
      );
      const planLabel = checkoutPlan === 'ultraplus' ? 'UltraPlus' : 'Plus';
      setCheckoutPlan(null);
      setPaymentMethod(null);
      setSenderLast4('');
      setSuccess(`Sifarişiniz qeydə alındı! Yoxlamadan sonra ${planLabel} aktivləşdiriləcək.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sifariş göndərilə bilmədi');
    } finally {
      setPlusBusy(false);
    }
  }

  async function handleUnlockPlusTheme(themeId: MsgTheme) {
    const myTier: PlusTier = me.plusTier ?? (me.isPlus ? 'plus' : 'none');
    if (myTier === 'none') {
      setError('Bu mesaj rəngini açmaq üçün WChat Plus və ya UltraPlus əldə edin.');
      plusSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setUnlockingThemeId(themeId);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ user: UserMe }>('/api/plus/unlock-theme', {
        method: 'POST',
        body: JSON.stringify({ themeId }),
      });
      onUpdated(res.user);
      setActiveMsgTheme(res.user.activeMsgTheme);
      setSuccess('Mesaj rəngi açıldı və aktivləşdirildi!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Rəng açıla bilmədi');
    } finally {
      setUnlockingThemeId(null);
    }
  }

  function handleStartThemePurchase(themeId: GamingMsgTheme) {
    setError('');
    setSuccess('');
    setCheckoutThemeId(themeId);
    setThemePayMethod(null);
    setThemeLast4('');
    window.setTimeout(() => {
      themeCheckoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  async function handleSubmitThemeRequest() {
    if (!checkoutThemeId) return;
    if (!themePayMethod) {
      setError('Zəhmət olmasa ödəniş üsulunu seçin (m10 və ya Bank kartı).');
      return;
    }
    if (!/^\d{4}$/.test(themeLast4)) {
      setError(
        themePayMethod === 'm10'
          ? 'Nömrənizin son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).'
          : 'Göndərən kartın son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).',
      );
      return;
    }
    setThemePayBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; request: ThemeRequestRecord }>(
        '/api/themes/request',
        {
          method: 'POST',
          body: JSON.stringify({
            themeId: checkoutThemeId,
            paymentMethod: themePayMethod,
            last4: themeLast4,
          }),
        },
      );
      setPendingThemeReqs((prev) => [res.request, ...prev]);
      const themeMeta = MSG_GAMING_THEME_CATALOG.find((t) => t.id === checkoutThemeId);
      setCheckoutThemeId(null);
      setThemePayMethod(null);
      setThemeLast4('');
      setSuccess(
        `Sifarişiniz qeydə alındı! Yoxlamadan sonra ${themeMeta?.label || 'tema'} aktivləşdiriləcək.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sifariş göndərilə bilmədi');
    } finally {
      setThemePayBusy(false);
    }
  }

  function handleStartBorderPurchase(borderId: LockedBorderId) {
    setError('');
    setSuccess('');
    setCheckoutBorderId(borderId);
    setBorderPayMethod(null);
    setBorderLast4('');
    window.setTimeout(() => {
      borderCheckoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  async function handleSubmitBorderRequest() {
    if (!checkoutBorderId) return;
    if (!borderPayMethod) {
      setError('Zəhmət olmasa ödəniş üsulunu seçin (m10 və ya Bank kartı).');
      return;
    }
    if (!/^\d{4}$/.test(borderLast4)) {
      setError(
        borderPayMethod === 'm10'
          ? 'Nömrənizin son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).'
          : 'Göndərən kartın son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).',
      );
      return;
    }
    setBorderPayBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; request: BorderRequestRecord }>(
        '/api/borders/request',
        {
          method: 'POST',
          body: JSON.stringify({
            borderId: checkoutBorderId,
            paymentMethod: borderPayMethod,
            last4: borderLast4,
          }),
        },
      );
      setPendingBorderReqs((prev) => [res.request, ...prev]);
      const borderMeta = BORDER_CATALOG.find((b) => b.id === checkoutBorderId);
      setCheckoutBorderId(null);
      setBorderPayMethod(null);
      setBorderLast4('');
      setSuccess(
        `Sifarişiniz qeydə alındı! Yoxlamadan sonra ${borderMeta?.label || 'profil kənarlığı'} aktivləşdiriləcək.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sifariş göndərilə bilmədi');
    } finally {
      setBorderPayBusy(false);
    }
  }

  function handleStartNovaPackPurchase(packId: NovaPackId) {
    setError('');
    setSuccess('');
    setCheckoutNovaPackId(packId);
    setNovaPayMethod(null);
    setNovaLast4('');
    window.setTimeout(() => {
      novaCheckoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  async function handleSubmitNovaRequest() {
    if (!checkoutNovaPackId) return;
    if (!novaPayMethod) {
      setError('Zəhmət olmasa ödəniş üsulunu seçin (m10 və ya Bank kartı).');
      return;
    }
    if (!/^\d{4}$/.test(novaLast4)) {
      setError(
        novaPayMethod === 'm10'
          ? 'Nömrənizin son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).'
          : 'Göndərən kartın son 4 rəqəmini qeyd edin (yalnız 4 rəqəm, boşluqsuz).',
      );
      return;
    }
    setNovaPayBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; request: NovaPurchaseRequestRecord }>(
        '/api/nova/request',
        {
          method: 'POST',
          body: JSON.stringify({
            packId: checkoutNovaPackId,
            paymentMethod: novaPayMethod,
            last4: novaLast4,
          }),
        },
      );
      setPendingNovaReqs((prev) => [res.request, ...prev]);
      const packMeta = NOVA_PACK_CATALOG.find((p) => p.id === checkoutNovaPackId);
      setCheckoutNovaPackId(null);
      setNovaPayMethod(null);
      setNovaLast4('');
      setSuccess(
        `Sifarişiniz qeydə alındı! Yoxlamadan sonra ${packMeta?.label || 'NOVA'} balansınıza əlavə ediləcək.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sifariş göndərilə bilmədi');
    } finally {
      setNovaPayBusy(false);
    }
  }

  async function handlePurchaseWithNova(
    kind: 'plus' | 'ultraplus' | 'theme' | 'border',
    itemId: string | undefined,
    label: string,
    novaCost: number,
  ) {
    const myBalance = Math.max(0, Math.floor(me.novaBalance ?? 0));
    if (myBalance < novaCost) {
      setSuccess('');
      setError(
        `Kifayət qədər NOVA yoxdur (${novaCost} NOVA lazımdır, balansınız: ${myBalance} NOVA).`,
      );
      novaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const busyKey = `${kind}:${itemId || kind}`;
    setNovaBusyKey(busyKey);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; user: UserMe; spentNova: number }>(
        '/api/nova/purchase',
        {
          method: 'POST',
          body: JSON.stringify({ kind, itemId }),
        },
      );
      onUpdated(res.user);
      if (kind === 'theme') {
        setActiveMsgTheme(res.user.activeMsgTheme);
        if (checkoutThemeId === itemId) setCheckoutThemeId(null);
      } else if (kind === 'border') {
        setActiveAvatarBorder(res.user.activeAvatarBorder || 'none');
        if (checkoutBorderId === itemId) setCheckoutBorderId(null);
      } else if (checkoutPlan === kind) {
        setCheckoutPlan(null);
      }
      setSuccess(`"${label}" ${res.spentNova} NOVA ilə dərhal aktiv edildi!`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'NOVA ilə alış tamamlana bilmədi');
    } finally {
      setNovaBusyKey(null);
    }
  }

  async function handleRedeemPromoCode() {
    if (me.isGuest || promoBusy) return;
    setPromoError('');
    setPromoSuccess('');
    if (/\s/.test(promoCodeInput)) {
      setPromoError('Kod daxilində boşluq (SPACE) işlətmək olmaz');
      return;
    }
    const cleanCode = stripSpaces(promoCodeInput);
    if (!cleanCode) {
      setPromoError('Zəhmət olmasa kodu daxil edin');
      return;
    }
    setPromoBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; rewardNova: number; user: UserMe }>(
        '/api/nova/redeem-code',
        {
          method: 'POST',
          body: JSON.stringify({ code: cleanCode }),
        },
      );
      onUpdated(res.user);
      setPromoCodeInput('');
      setPromoSuccess(`Təbriklər! +${res.rewardNova} NOVA balansınıza əlavə edildi!`);
    } catch (err: unknown) {
      setPromoError(err instanceof Error ? err.message : 'Kod tətbiq edilə bilmədi');
    } finally {
      setPromoBusy(false);
    }
  }

  async function handleTransferNovaToFriend() {
    if (me.isGuest || transferBusy) return;
    setTransferError('');
    setTransferSuccess('');
    if (me.canSendNova === false) {
      setTransferError('Hesabınızdan NOVA göndərmək icazəsi admin tərəfindən bağlanıb.');
      return;
    }
    if (!transferTargetId) {
      setTransferError('Zəhmət olmasa dostunuzu seçin');
      return;
    }
    const cleanAmount = Math.trunc(Number(stripSpaces(transferAmountInput)));
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
      setTransferError('Ən azı 1 NOVA miqdarı daxil edin');
      return;
    }
    const myBal = Math.max(0, Math.floor(me.novaBalance ?? 0));
    if (cleanAmount > myBal) {
      setTransferError(`Kifayət qədər NOVA yoxdur (balansınız: ${myBal} NOVA)`);
      return;
    }
    setTransferBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        sentAmount: number;
        recipientUsername: string;
        user: UserMe;
      }>('/api/nova/transfer', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: transferTargetId, amount: cleanAmount }),
      });
      onUpdated(res.user);
      setTransferAmountInput('');
      setTransferSuccess(`${res.recipientUsername} hesabına ${res.sentAmount} NOVA göndərildi.`);
    } catch (err: unknown) {
      setTransferError(err instanceof Error ? err.message : 'NOVA göndərilə bilmədi');
    } finally {
      setTransferBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-[#131A26]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800 gap-2">
          <div>
            <h2 className="font-display text-lg font-bold">{t.profileTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.profileSub}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {me.role === 'admin' && !me.isGuest && onOpenAdmin && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-500/35 bg-gradient-to-r from-blue-600/10 via-indigo-600/10 to-blue-600/10 px-4 py-3 dark:border-blue-500/30">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-blue-700 dark:text-blue-300">
                <Shield className="h-4 w-4 shrink-0" />
                <span>Admin İdarə Paneli</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                Hesablar, sorğular, icazələr və sistem idarəsi
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="relative inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>İDARƏ</span>
              {adminPendingCount > 0 && (
                <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-extrabold text-slate-950">
                  {adminPendingCount}
                </span>
              )}
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          {/* Avatar Section */}
          <div className="flex flex-wrap items-center gap-4">
            <Avatar
              src={me.isGuest ? null : avatarUrl}
              name={me.isGuest ? me.username : username}
              size="xl"
              borderId={me.isGuest ? 'none' : activeAvatarBorder}
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                <span>{me.isGuest ? me.username : username}</span>
                {!me.isGuest && (
                  <VerifiedBadges
                    badges={me.badges}
                    username={me.username}
                    userId={me.id}
                    isPlus={me.isPlus}
                    plusTier={me.plusTier}
                  />
                )}
              </div>
              {!me.isGuest && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarUpload}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    {uploadingAvatar ? 'Yüklənir...' : 'Qalereyadan seç'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCameraForAvatar((capturedUrl) => setAvatarUrl(capturedUrl))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Kamera ilə çək
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Language & Light/Dark Switch */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Görünüş rejimi
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setThemeMode('light')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                    themeMode === 'light'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                  {t.lightMode}
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode('dark')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                    themeMode === 'dark'
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 text-blue-400" />
                  {t.darkMode}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5 text-blue-500" />
                {t.languageLabel}
              </label>
              <LanguageSwitcher className="w-full py-2.5" />
            </div>
          </div>

          {!me.isGuest && tempPassword && !me.firstLoginCompleted && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs dark:border-amber-600/40 dark:bg-amber-950/30">
              <div className="font-bold text-amber-800 dark:text-amber-300">
                {t.tempPasswordTitle}: <span className="font-mono-num select-all">{tempPassword}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-amber-700/90 dark:text-amber-200/80">
                Təhlükəsizlik üçün aşağıda yeni şifrə təyin edin və Gmail ünvanınızı təsdiqləyin. Telefon istəyə bağlıdır.
              </div>
            </div>
          )}

          {me.isGuest && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2.5 text-xs font-medium text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/35 dark:text-indigo-200">
              Tək istifadəlik hesab aktivdir — hesabdan çıxdıqda bütün məlumatlarınız avtomatik silinəcək.
            </div>
          )}

          {/* Account Credentials */}
          <div className="space-y-4">
            {me.isGuest ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.usernameLabel}
                </label>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200">
                  <span className="inline-flex items-center gap-2">
                    <User className="h-4 w-4 text-slate-400" />
                    <span className="font-mono-num">{me.username}</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-400">Sabit</span>
                </div>
              </div>
            ) : (
              <NoSpaceInput
                id="prof-username"
                label={t.usernameLabel}
                value={username}
                onChange={setUsername}
                placeholder="xxxxxxxx"
                icon={<User className="h-4 w-4" />}
              />
            )}

            {!me.isGuest && (
              <div
                data-tour="profile-onboarding-fields"
                className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-900/35"
              >
              <div data-tour="profile-password" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="prof-password"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {isTourActive && !me.firstLoginCompleted
                      ? 'Yeni şifrə *'
                      : 'Yeni şifrə (dəyişmək üçün)'}
                  </label>
                  {isTourActive && !me.firstLoginCompleted && (
                    <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                      {t.requiredTag}
                    </span>
                  )}
                </div>
                <NoSpaceInput
                  id="prof-password"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  placeholder="xxxxxxxx"
                  helperText="Minimum 4 simvol, boşluqsuz."
                  icon={<Lock className="h-4 w-4" />}
                />
              </div>

              {/* Phone Field (Optional during onboarding, editable with permission otherwise) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.phoneLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    {isTourActive && !me.firstLoginCompleted && (
                      <>
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {t.optionalTag}
                        </span>
                        {phone && (
                          <button
                            type="button"
                            onClick={() => setPhone('')}
                            className="text-[10px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {t.skipLabel}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <PhoneCountryInput
                  id="prof-phone"
                  value={phone}
                  onChange={setPhone}
                  disabled={!phoneEditable}
                  placeholder="xxxxxxxx"
                />
                {me.role !== 'admin' && me.canChangePhone && me.phone && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                    1 dəfəlik icazə aktivdir. Nömrəni dəyişdirib yadda saxladıqdan sonra növbəti dəyişiklik üçün yenidən icazə almalısınız.
                  </div>
                )}
                {!phoneEditable && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Bunun üçün <strong className="text-slate-900 dark:text-white">WChat Admin</strong>-dən icazə almalısınız
                    </span>
                    <button
                      type="button"
                      disabled={reqLoading || pendingPhoneRequest}
                      onClick={handleRequestPhone}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {pendingPhoneRequest ? 'İstək göndərilib' : reqLoading ? 'Göndərilir...' : 'İcazə istə'}
                    </button>
                  </div>
                )}
              </div>

              {/* Mandatory Gmail Field with OTP Verification */}
              <div
                ref={gmailSectionRef}
                data-tour="profile-gmail-section"
                className="space-y-2.5 rounded-xl border border-slate-200/90 bg-white/80 p-3 dark:border-slate-700/80 dark:bg-slate-950/40"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="prof-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.gmailLabel} *
                  </label>
                  <div className="flex items-center gap-2">
                    {!needsEmailOtp ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                        <Check className="h-3 w-3" />
                        Təsdiqlənib
                      </span>
                    ) : (
                      <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                        {t.requiredTag}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={pickingGoogleEmail}
                      onClick={handlePickGoogleForProfile}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {pickingGoogleEmail ? t.pickingGoogleBtn : t.pickGoogleBtn}
                    </button>
                  </div>
                </div>
                <NoSpaceInput
                  id="prof-email"
                  type="email"
                  value={email}
                  onChange={handleProfileEmailChange}
                  placeholder="xxxxxxxx@gmail.com"
                  helperText={
                    needsEmailOtp
                      ? 'Məcburidir: boşluqsuz və sonu .com ilə bitməlidir, sonra 8 rəqəmli OTP kodu ilə təsdiqləyin.'
                      : 'Təsdiqlənmiş Gmail ünvanınız. Dəyişdirsəniz yenidən OTP kodu tələb olunacaq.'
                  }
                  icon={<Mail className="h-4 w-4" />}
                />

                {needsEmailOtp && (
                  <div className="space-y-2.5 pt-1">
                    {!hasActiveOtpForTypedEmail ? (
                      <button
                        type="button"
                        disabled={
                          otpSending ||
                          otpCooldownRemainingMs > 0 ||
                          !isValidComEmail(email.trim())
                        }
                        onClick={handleSendProfileOtp}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {otpCooldownRemainingMs > 0 ? (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            <span className="font-mono-num">
                              Növbəti kod üçün: {formatCountdownMmSs(otpCooldownRemainingMs)}
                            </span>
                          </>
                        ) : (
                          <>
                            <Mail className="h-3.5 w-3.5" />
                            <span>{otpSending ? 'Kod göndərilir...' : 'OTP Göndər'}</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="space-y-2.5">
                        <div
                          className={`rounded-xl border p-2.5 text-[11px] ${
                            isProfileOtpExpired
                              ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
                              : 'border-blue-300/70 bg-blue-50/80 text-slate-800 dark:border-blue-500/40 dark:bg-blue-950/35 dark:text-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold">
                              <ShieldCheck
                                className={`h-3.5 w-3.5 ${
                                  isProfileOtpExpired ? 'text-red-500' : 'text-blue-500'
                                }`}
                              />
                              {isProfileOtpExpired ? 'Kodun müddəti bitdi' : '8 rəqəmli OTP Kodu'}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono-num text-[11px] font-extrabold text-white ${
                                isProfileOtpExpired
                                  ? 'bg-red-600'
                                  : otpRemainingMs <= 60_000
                                    ? 'bg-amber-500 animate-pulse'
                                    : 'bg-blue-600'
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {formatCountdownMmSs(otpRemainingMs)}
                            </span>
                          </div>
                          {otpInfo && !isProfileOtpExpired && (
                            <p className="mt-1 text-[11px] leading-snug text-emerald-700 dark:text-emerald-300">
                              {otpInfo}
                            </p>
                          )}
                          {isProfileOtpExpired && (
                            <p className="mt-1 text-[11px] leading-snug">
                              15 dəqiqəlik müddət bitdiyi üçün kod etibarsızdır. Yenidən kod göndərin.
                            </p>
                          )}
                        </div>

                        <div className="relative">
                          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            id="prof-otp-code"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={8}
                            autoComplete="one-time-code"
                            disabled={isProfileOtpExpired}
                            value={otpCode}
                            onKeyDown={(e) => {
                              if (e.key === ' ') e.preventDefault();
                            }}
                            onChange={(e) =>
                              setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))
                            }
                            placeholder="00000000"
                            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-center font-mono-num text-base font-extrabold tracking-[0.26em] text-slate-900 caret-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:caret-white dark:placeholder:text-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900 dark:focus:ring-blue-500/25"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={otpSending || otpCooldownRemainingMs > 0}
                            onClick={handleSendProfileOtp}
                            className="inline-flex items-center gap-1 font-mono-num text-[11px] font-bold text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
                          >
                            <RefreshCw className={`h-3 w-3 ${otpSending ? 'animate-spin' : ''}`} />
                            {otpSending
                              ? 'Göndərilir...'
                              : otpCooldownRemainingMs > 0
                                ? `Yenidən göndər (${formatCountdownMmSs(otpCooldownRemainingMs)})`
                                : 'Yenidən kod göndər'}
                          </button>
                        </div>
                      </div>
                    )}

                    {otpError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {otpError}
                      </div>
                    )}
                  </div>
                )}
              </div>
              </div>
            )}
          </div>

          {!me.isGuest && (
            <>
              {/* Bio Field */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="prof-bio"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Biyografi (özünüz haqqında)
                  </label>
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {bio.length}/220
                  </span>
                </div>
                <textarea
                  id="prof-bio"
                  rows={2}
                  maxLength={220}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="xxxxxxxx"
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {/* Phone Push Notifications & PWA Install */}
              <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Bell className="h-3.5 w-3.5 text-blue-500" />
                    Telefon Bildirişləri (iPhone və Android)
                  </span>
                  {pushStatus === 'granted' && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3 w-3" />
                      Aktivdir
                    </span>
                  )}
                </div>

                {pushStatus === 'ios-needs-install' ? (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 text-xs text-slate-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-slate-200 space-y-1.5">
                    <div className="font-bold text-blue-700 dark:text-blue-300">
                      iPhone-da bildiriş almaq üçün 2 addım:
                    </div>
                    <p className="leading-relaxed">
                      1. Safari-də aşağıdakı <strong className="inline-flex items-center gap-1"><Share className="inline h-3 w-3" /> Paylaş</strong> düyməsinə toxunun və <strong>"Ana Ekrana Əlavə Et"</strong> seçin.
                    </p>
                    <p className="leading-relaxed">
                      2. Ana ekranda yaranan <strong>WChat</strong> ikonundan açın və bildirişlərə icazə verin.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {pushStatus === 'granted'
                        ? 'Yeni mesaj və zənglər telefonunuza profil şəkli ilə gələcək.'
                        : pushStatus === 'denied'
                          ? 'Bildiriş bloklanıb — telefon/brauzer ayarlarından açın.'
                          : pushStatus === 'unsupported'
                            ? 'Bu brauzerdə bildiriş dəstəyi yoxdur.'
                            : 'Mesaj, səs, şəkil, video və zənglər telefona bildiriş kimi gəlsin.'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {(pushStatus === 'default' || pushStatus === 'granted') && (
                        <button
                          type="button"
                          disabled={enablingPush}
                          onClick={handleEnablePhonePush}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                        >
                          <BellRing className="h-3.5 w-3.5" />
                          {enablingPush
                            ? 'Aktiv edilir...'
                            : pushStatus === 'granted'
                              ? 'Cihazı yenilə'
                              : 'Bildirişləri aktiv et'}
                        </button>
                      )}
                      {canInstall && !isInstalled && (
                        <button
                          type="button"
                          onClick={() => promptInstall()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Tətbiqi yüklə
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Selected Device & Add to Home Screen */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                {selectedDevice === 'windows' || selectedDevice === 'macos' ? (
                  <Laptop className="h-3.5 w-3.5 text-indigo-500" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 text-indigo-500" />
                )}
                Cihazım və Ana Ekran ({DEVICE_META[selectedDevice].shortLabel})
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {DEVICE_META[selectedDevice].subtitle}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {canInstall && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => promptInstall()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tətbiqi yüklə
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openDeviceOnboardingModal(1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  Cihazı dəyiş
                </button>
                <button
                  type="button"
                  onClick={() => openDeviceOnboardingModal(3)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                >
                  <PlusSquare className="h-3.5 w-3.5" />
                  Ana Ekrana Əlavə Et
                </button>
              </div>
            </div>
          </div>

          {!me.isGuest && (
            <>
              {/* 3-Color Verification Ticks Legend */}
              <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Hesab Tikləri və Mənaları
              </span>
              <span className="text-[11px] text-slate-400">
                1 hesaba max 3 tik verilə bilər
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {BADGE_CATALOG.map((item) => {
                const owned = myBadges.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                      owned
                        ? `${item.bgClass} ${item.borderClass}`
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60'
                    }`}
                  >
                    <VerifiedBadge badge={item.id} sizeClass="h-4.5 w-4.5" />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                        <span>{item.title}</span>
                        {owned && (
                          <span className="rounded bg-emerald-500/20 px-1 py-0.2 text-[9px] font-bold text-emerald-500">
                            Sizdə var
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.meaning}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* NOVA Currency Wallet, Daily Milestones & Purchase Packages */}
          {(() => {
            const myNova = Math.max(0, Math.floor(me.novaBalance ?? 0));
            const cycleActiveMs = Math.max(0, Number(me.novaCycleActiveMs ?? 0));
            const claimedIdx =
              typeof me.novaClaimedTierIndex === 'number' ? me.novaClaimedTierIndex : -1;
            const dailyEarned = Math.min(
              NOVA_DAILY_MAX_EARN,
              Math.max(
                0,
                Math.floor(
                  me.novaDailyEarned ??
                    (claimedIdx >= NOVA_TIME_MILESTONES.length - 1 ? NOVA_DAILY_MAX_EARN : 0),
                ),
              ),
            );
            const dailyLimitReached =
              dailyEarned >= NOVA_DAILY_MAX_EARN ||
              claimedIdx >= NOVA_TIME_MILESTONES.length - 1;
            const cycleProgressPct = Math.min(
              100,
              Math.round((cycleActiveMs / NOVA_CYCLE_DURATION_MS) * 100),
            );
            const activeMinutes = Math.min(40, Math.floor(cycleActiveMs / 60_000));
            const nextMilestone = NOVA_TIME_MILESTONES.find((_, idx) => idx > claimedIdx) || null;
            const remainingToNextMin = nextMilestone
              ? Math.max(0, Math.ceil((nextMilestone.ms - cycleActiveMs) / 60_000))
              : 0;

            return (
              <div
                ref={novaSectionRef}
                className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
              >
                <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-br from-amber-500/12 via-violet-500/10 to-cyan-500/12 p-4 dark:border-amber-400/35">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-white/80 shadow-sm dark:bg-slate-900/80">
                        <NovaIcon sizeClass="h-7 w-7" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                          <span>NOVA Balansım</span>
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            Gündə max {NOVA_DAILY_MAX_EARN} NOVA
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          40 dəq aktiv vaxtda gündə maksimum {NOVA_DAILY_MAX_EARN} NOVA qazanın və ya NOVA paketi alın
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-white/90 px-3 py-1.5 shadow-sm dark:bg-slate-900/90">
                      <NovaIcon sizeClass="h-5 w-5" />
                      <span className="font-mono-num text-lg font-extrabold text-amber-600 dark:text-amber-300">
                        {myNova}
                      </span>
                      <span className="text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-300">
                        NOVA
                      </span>
                    </div>
                  </div>

                  {/* Active Time Cycle Progress Bar */}
                  <div className="mt-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>
                        Bugünkü aktiv vaxt: {activeMinutes} / 40 dəq · Limit: {dailyEarned} /{' '}
                        {NOVA_DAILY_MAX_EARN} NOVA
                      </span>
                      {dailyLimitReached || !nextMilestone ? (
                        <span className="font-bold text-emerald-600 dark:text-emerald-300">
                          Bugünkü limit doldu · 00:00-da yenilənir
                        </span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300">
                          Növbəti: {nextMilestone.label} (+{nextMilestone.reward} NOVA
                          {remainingToNextMin > 0 ? ` · ~${remainingToNextMin} dəq` : ''})
                        </span>
                      )}
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 via-violet-500 to-cyan-400 transition-all duration-500"
                        style={{ width: `${cycleProgressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* 3 Daily Time Reward Milestones (10m +1, +10m +2, +20m +5 = 8/day) */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {NOVA_TIME_MILESTONES.map((m, idx) => {
                      const claimed = idx <= claimedIdx || dailyEarned >= NOVA_DAILY_MAX_EARN;
                      return (
                        <div
                          key={m.minutes}
                          className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition ${
                            claimed
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200/80 bg-white/75 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200'
                          }`}
                        >
                          <span className="text-[11px] font-bold">{m.label}</span>
                          <span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400">
                            {m.stepLabel}
                          </span>
                          <span className="mt-0.5 inline-flex items-center gap-0.5 font-mono-num text-xs font-extrabold text-amber-600 dark:text-amber-300">
                            <NovaIcon sizeClass="h-3.5 w-3.5" />+{m.reward}
                          </span>
                          {claimed && (
                            <span className="mt-0.5 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                              ✓ Alındı
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 rounded-xl border border-amber-400/25 bg-white/65 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-900/65 dark:text-slate-300">
                    10 dəq keçdikdə +1, əlavə 10 dəq (20 dəq) +2, əlavə 20 dəq (40 dəq) +5 NOVA
                    olmaqla gündə max <strong>8 NOVA</strong> qazana bilərsiniz (gecə saat 00:00-dan
                    sonra yenilənir). {t.novaActiveHint}.
                  </div>

                  {/* Secret Promo Code Section (Kod Bölməsi) */}
                  <div className="mt-3.5 space-y-2 border-t border-amber-400/25 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                        <Ticket className="h-3.5 w-3.5 text-violet-500" />
                        <span>Kod Bölməsi</span>
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Boşluqsuz daxil edin
                      </span>
                    </div>
                    <div
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleRedeemPromoCode();
                        }
                      }}
                    >
                      <div className="flex-1">
                        <NoSpaceInput
                          id="nova-promo-code-input"
                          value={promoCodeInput}
                          onChange={(val) => {
                            setPromoCodeInput(val);
                            if (promoError) setPromoError('');
                            if (promoSuccess) setPromoSuccess('');
                          }}
                          placeholder="Kodu daxil edin"
                          autoComplete="off"
                          icon={<Ticket className="h-4 w-4 text-violet-500" />}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={promoBusy || !promoCodeInput}
                        onClick={handleRedeemPromoCode}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{promoBusy ? 'Yoxlanılır...' : 'Kodu Tətbiq Et'}</span>
                      </button>
                    </div>
                    {promoError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {promoError}
                      </div>
                    )}
                    {promoSuccess && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {promoSuccess}
                      </div>
                    )}
                  </div>

                  {/* Send NOVA to Friend Section */}
                  <div className="mt-3.5 space-y-2 border-t border-amber-400/25 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                        <Send className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                        <span>Dosta NOVA Göndər</span>
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Balans: {myNova} NOVA
                      </span>
                    </div>

                    {me.canSendNova === false ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-[11px] font-semibold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-300">
                        Hesabınızdan NOVA göndərmək icazəsi admin tərəfindən bağlanıb.
                      </div>
                    ) : eligibleFriends.length === 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-white/75 px-3 py-2 text-[11px] text-slate-500 dark:border-slate-700/80 dark:bg-slate-900/65 dark:text-slate-400">
                        NOVA göndərmək üçün əvvəlcə dost siyahınıza istifadəçi əlavə edin.
                      </div>
                    ) : (
                      <div
                        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_auto]"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleTransferNovaToFriend();
                          }
                        }}
                      >
                        <select
                          aria-label="Dost seçin"
                          value={transferTargetId}
                          onChange={(e) => {
                            setTransferTargetId(e.target.value);
                            if (transferError) setTransferError('');
                            if (transferSuccess) setTransferSuccess('');
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {eligibleFriends.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.username}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={transferAmountInput}
                          onKeyDown={(e) => {
                            if (e.key === ' ') e.preventDefault();
                          }}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/\D/g, '');
                            setTransferAmountInput(digitsOnly);
                            if (transferError) setTransferError('');
                            if (transferSuccess) setTransferSuccess('');
                          }}
                          placeholder="Miqdar"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono-num text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={transferBusy || !transferTargetId || !transferAmountInput}
                          onClick={handleTransferNovaToFriend}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-cyan-700 disabled:opacity-50"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>{transferBusy ? 'Göndərilir...' : 'Göndər'}</span>
                        </button>
                      </div>
                    )}

                    {transferError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                        {transferError}
                      </div>
                    )}
                    {transferSuccess && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {transferSuccess}
                      </div>
                    )}
                  </div>

                  {/* NOVA Purchase Packages */}
                  <div className="mt-3.5 space-y-2.5 border-t border-amber-400/25 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        NOVA Al (Paketlər)
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Balansınızı dərhal artırın
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {NOVA_PACK_CATALOG.map((pack) => {
                        const livePack = getLivePrice(`nova:${pack.id}`, pack.priceAzn);
                        const pendingPackReq = pendingNovaReqs.find((r) => r.packId === pack.id);
                        return (
                          <div
                            key={pack.id}
                            className={`flex flex-col justify-between gap-2 rounded-xl border p-3 transition ${
                              pendingPackReq
                                ? 'border-amber-400/60 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/30'
                                : 'border-amber-300/60 bg-white/85 hover:border-amber-400 dark:border-amber-500/30 dark:bg-slate-900/80'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-center gap-1.5">
                                <NovaIcon sizeClass="h-5 w-5" />
                                <div>
                                  <div className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                                    {pack.novaAmount}
                                  </div>
                                  <div className="text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                    NOVA
                                  </div>
                                </div>
                              </div>
                              {pack.badge && (
                                <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-700 dark:text-amber-300">
                                  {pack.badge}
                                </span>
                              )}
                            </div>

                            {pendingPackReq ? (
                              <span className="rounded-lg bg-amber-500/20 px-2 py-1.5 text-center text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                Yoxlanılır...
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartNovaPackPurchase(pack.id)}
                                className="inline-flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                {livePack.isPromoActive && (
                                  <span className="text-[10px] line-through opacity-75">
                                    {livePack.regularPriceAzn.toFixed(2)}
                                  </span>
                                )}
                                <span>{livePack.priceAzn.toFixed(2)} ₼</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {pendingNovaReqs.length > 0 && (
                      <div className="space-y-1.5">
                        {pendingNovaReqs.map((nr) => (
                          <div
                            key={nr.id}
                            className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                          >
                            <strong>{nr.novaAmount} NOVA</strong> paketi üçün ödəniş sorğunuz (
                            {nr.priceAzn.toFixed(2)} ₼ ·{' '}
                            {nr.paymentMethod === 'm10' ? 'm10' : 'Bank kartı'} · son 4: {nr.last4}
                            ) qeydə alınıb. Yoxlamadan sonra balansınıza əlavə ediləcək.
                          </div>
                        ))}
                      </div>
                    )}

                    {checkoutNovaPackId &&
                      (() => {
                        const selectedPackMeta = NOVA_PACK_CATALOG.find(
                          (p) => p.id === checkoutNovaPackId,
                        );
                        if (!selectedPackMeta) return null;
                        const livePack = getLivePrice(
                          `nova:${selectedPackMeta.id}`,
                          selectedPackMeta.priceAzn,
                        );
                        return (
                          <div
                            ref={novaCheckoutRef}
                            className="space-y-3 rounded-2xl border border-amber-400/70 bg-slate-50/95 p-3.5 text-xs dark:border-amber-500/40 dark:bg-slate-900/95"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {selectedPackMeta.label} paketi — ödəniş üsulunu seçin (
                                {livePack.priceAzn.toFixed(2)} ₼)
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCheckoutNovaPackId(null);
                                  setNovaPayMethod(null);
                                  setNovaLast4('');
                                }}
                                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                              >
                                Bağla
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setNovaPayMethod('m10');
                                  setNovaLast4('');
                                  setError('');
                                }}
                                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                                  novaPayMethod === 'm10'
                                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <Wallet className="h-4 w-4 text-emerald-500" />
                                <span>m10</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setNovaPayMethod('card');
                                  setNovaLast4('');
                                  setError('');
                                }}
                                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                                  novaPayMethod === 'card'
                                    ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <CreditCard className="h-4 w-4 text-blue-500" />
                                <span>Bank kartı</span>
                              </button>
                            </div>

                            {novaPayMethod && (
                              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950/70">
                                <div>
                                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                    Ödənişi bu hesaba göndərin ({livePack.priceAzn.toFixed(2)} ₼):
                                  </div>
                                  <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                                    <span className="font-mono-num text-sm font-extrabold tracking-wide text-slate-900 dark:text-white select-all">
                                      {novaPayMethod === 'm10'
                                        ? M10_TARGET_NUMBER
                                        : BANK_CARD_TARGET_NUMBER}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyRequisite(
                                          novaPayMethod,
                                          novaPayMethod === 'm10'
                                            ? M10_TARGET_NUMBER
                                            : BANK_CARD_TARGET_NUMBER,
                                        )
                                      }
                                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                      {copiedRequisite === novaPayMethod ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                                          <span>Kopyalandı</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3.5 w-3.5" />
                                          <span>Kopyala</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="nova-sender-last4"
                                    className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
                                  >
                                    {novaPayMethod === 'm10'
                                      ? 'Nömrənizin son 4 rəqəmini qeyd edin'
                                      : 'Göndərən kartın son 4 rəqəmini qeyd edin'}
                                  </label>
                                  <input
                                    id="nova-sender-last4"
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    maxLength={4}
                                    value={novaLast4}
                                    onKeyDown={(e) => {
                                      if (e.key === ' ') e.preventDefault();
                                    }}
                                    onChange={(e) =>
                                      setNovaLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                                    }
                                    placeholder="xxxx"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold tracking-widest text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                                  />
                                </div>

                                <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Yoxlamadan sonra {selectedPackMeta.novaAmount} NOVA balansınıza əlavə
                                  ediləcək.
                                </div>

                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCheckoutNovaPackId(null);
                                      setNovaPayMethod(null);
                                      setNovaLast4('');
                                    }}
                                    className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    Ləğv et
                                  </button>
                                  <button
                                    type="button"
                                    disabled={novaPayBusy || novaLast4.length !== 4}
                                    onClick={handleSubmitNovaRequest}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {novaPayBusy ? 'Göndərilir...' : 'Ödənişi etdim'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* WChat Plus & UltraPlus Subscription Storefront */}
          {(() => {
            const myTier: PlusTier = me.plusTier ?? (me.isPlus ? 'plus' : 'none');
            const myNovaBalance = Math.max(0, Math.floor(me.novaBalance ?? 0));
            const plusIsIntro =
              plusStatus?.isIntroPrice ?? me.plusInfo?.isIntroPrice ?? true;
            const plusIntroLeft =
              plusStatus?.introMonthsRemaining ??
              me.plusInfo?.introMonthsRemaining ??
              3;
            const plusLive = getLivePrice(
              plusIsIntro ? 'plus:plus_intro' : 'plus:plus_regular',
              plusStatus?.nextPriceAzn ?? me.plusInfo?.nextPriceAzn ?? (plusIsIntro ? 0.99 : 2.99),
            );
            const plusNextPrice = plusLive.priceAzn;
            const plusCashback = getNovaCashbackForAzn(plusNextPrice);
            const plusNovaCost = plusLive.novaPrice;

            const ultraIsIntro =
              plusStatus?.ultraIsIntroPrice ?? me.plusInfo?.ultraIsIntroPrice ?? true;
            const ultraIntroLeft =
              plusStatus?.ultraIntroMonthsRemaining ??
              me.plusInfo?.ultraIntroMonthsRemaining ??
              3;
            const ultraLive = getLivePrice(
              ultraIsIntro ? 'plus:ultra_intro' : 'plus:ultra_regular',
              plusStatus?.ultraNextPriceAzn ??
                me.plusInfo?.ultraNextPriceAzn ??
                (ultraIsIntro ? 4.99 : 9.99),
            );
            const ultraNextPrice = ultraLive.priceAzn;
            const ultraCashback = getNovaCashbackForAzn(ultraNextPrice);
            const ultraNovaCost = ultraLive.novaPrice;

            const selectedPrice =
              checkoutPlan === 'ultraplus' ? ultraNextPrice : plusNextPrice;
            const selectedPlanLabel =
              checkoutPlan === 'ultraplus' ? 'UltraPlus' : 'Plus';

            return (
              <div
                id="wchat-plus-card"
                ref={plusSectionRef}
                className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    WChat Plus və UltraPlus Abunəlikləri
                  </span>
                  {myTier !== 'none' && (plusStatus?.expiresAt || me.plusInfo?.expiresAt) && (
                    <span className="font-mono-num text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                      Bitmə tarixi:{' '}
                      {new Date(
                        (plusStatus?.expiresAt || me.plusInfo?.expiresAt) as number,
                      ).toLocaleDateString('az-AZ')}
                    </span>
                  )}
                </div>

                {/* Two Plan Cards: Plus & UltraPlus */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Standard Plus */}
                  <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-br from-amber-500/12 via-pink-500/10 to-violet-600/15 p-3.5 dark:border-amber-400/35">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <PlusBadge sizeClass="h-7 w-7" />
                          <div>
                            <div className="flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                              <span>WChat Plus</span>
                              {myTier === 'plus' && (
                                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                                  Aktivdir
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {plusIsIntro
                                ? `İlk 3 ay ${plusNextPrice.toFixed(2)} ₼ (${plusIntroLeft} ay qalıb)`
                                : `Sonrakı aylar: ${plusNextPrice.toFixed(2)} ₼ / ay`}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono-num text-sm font-extrabold text-amber-600 dark:text-amber-300">
                          {plusLive.isPromoActive && (
                            <div className="text-[10px] line-through opacity-60">
                              {plusLive.regularPriceAzn.toFixed(2)} ₼
                            </div>
                          )}
                          <div>
                            {plusNextPrice.toFixed(2)} ₼
                            <span className="text-[10px] font-semibold opacity-80">/ay</span>
                          </div>
                          {plusLive.isPromoActive && (
                            <span className="mt-0.5 inline-block rounded bg-rose-500/20 px-1.5 py-0.2 text-[9px] font-extrabold text-rose-500">
                              Kampaniya
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        <NovaIcon sizeClass="h-3.5 w-3.5" />
                        <span>Manatla alışda +{plusCashback} NOVA qazandırır</span>
                      </div>

                      <ul className="mt-2.5 space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
                        <li className="flex items-center gap-1.5">
                          <PlusBadge sizeClass="h-3.5 w-3.5" />
                          <span>Adın qarşısında Plus işarəsi</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span>2 özəl Plus mesaj rəngi (Zümrüd &amp; Qürub)</span>
                        </li>
                      </ul>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {!plusStatus?.pendingRequest && (
                        <button
                          type="button"
                          disabled={plusBusy}
                          onClick={() => handleStartPlanPurchase('plus')}
                          className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-pink-500 to-violet-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {myTier === 'plus'
                            ? `Plus uzat (${plusNextPrice.toFixed(2)} ₼)`
                            : `WChat Plus al (${plusNextPrice.toFixed(2)} ₼)`}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={novaBusyKey === 'plus:plus'}
                        onClick={() =>
                          handlePurchaseWithNova('plus', undefined, 'WChat Plus', plusNovaCost)
                        }
                        className={`inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                          myNovaBalance >= plusNovaCost
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                            : 'border-slate-300/80 bg-white/60 text-slate-500 hover:border-amber-400/50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400'
                        }`}
                      >
                        <NovaIcon sizeClass="h-3.5 w-3.5" />
                        <span>
                          {novaBusyKey === 'plus:plus'
                            ? 'Alınır...'
                            : `${plusNovaCost} NOVA ilə al`}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* UltraPlus */}
                  <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-cyan-400/55 bg-gradient-to-br from-cyan-500/15 via-indigo-500/15 to-amber-400/15 p-3.5 dark:border-cyan-400/40">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <UltraPlusBadge sizeClass="h-7 w-7" />
                          <div>
                            <div className="flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                              <span>UltraPlus</span>
                              {myTier === 'ultraplus' && (
                                <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                                  Aktivdir
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              {ultraIsIntro
                                ? `İlk 3 ay ${ultraNextPrice.toFixed(2)} ₼ (${ultraIntroLeft} ay qalıb)`
                                : `Sonrakı aylar: ${ultraNextPrice.toFixed(2)} ₼ / ay`}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono-num text-sm font-extrabold text-cyan-600 dark:text-cyan-300">
                          {ultraLive.isPromoActive && (
                            <div className="text-[10px] line-through opacity-60">
                              {ultraLive.regularPriceAzn.toFixed(2)} ₼
                            </div>
                          )}
                          <div>
                            {ultraNextPrice.toFixed(2)} ₼
                            <span className="text-[10px] font-semibold opacity-80">/ay</span>
                          </div>
                          {ultraLive.isPromoActive && (
                            <span className="mt-0.5 inline-block rounded bg-rose-500/20 px-1.5 py-0.2 text-[9px] font-extrabold text-rose-500">
                              Kampaniya
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        <NovaIcon sizeClass="h-3.5 w-3.5" />
                        <span>Manatla alışda +{ultraCashback} NOVA qazandırır</span>
                      </div>

                      <ul className="mt-2.5 space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
                        <li className="flex items-center gap-1.5">
                          <UltraPlusBadge sizeClass="h-3.5 w-3.5" />
                          <span>Adın qarşısında parlaq UltraPlus nişanı</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>
                            <strong>Bütün mesaj rəngləri və canlı profil kənarlıqları</strong> dərhal açılır
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {!plusStatus?.pendingRequest && (
                        <button
                          type="button"
                          disabled={plusBusy}
                          onClick={() => handleStartPlanPurchase('ultraplus')}
                          className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-amber-500 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60"
                        >
                          <Crown className="h-3.5 w-3.5" />
                          {myTier === 'ultraplus'
                            ? `UltraPlus uzat (${ultraNextPrice.toFixed(2)} ₼)`
                            : `UltraPlus al (${ultraNextPrice.toFixed(2)} ₼)`}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={novaBusyKey === 'ultraplus:ultraplus'}
                        onClick={() =>
                          handlePurchaseWithNova(
                            'ultraplus',
                            undefined,
                            'WChat UltraPlus',
                            ultraNovaCost,
                          )
                        }
                        className={`inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                          myNovaBalance >= ultraNovaCost
                            ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                            : 'border-slate-300/80 bg-white/60 text-slate-500 hover:border-amber-400/50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400'
                        }`}
                      >
                        <NovaIcon sizeClass="h-3.5 w-3.5" />
                        <span>
                          {novaBusyKey === 'ultraplus:ultraplus'
                            ? 'Alınır...'
                            : `${ultraNovaCost} NOVA ilə al`}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Pending Order Status (NO mention of admin) */}
                {plusStatus?.pendingRequest && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    {plusStatus.pendingRequest.plan === 'ultraplus' ? 'UltraPlus' : 'Plus'} ödəniş sorğunuz (
                    {plusStatus.pendingRequest.priceAzn.toFixed(2)} ₼
                    {plusStatus.pendingRequest.paymentMethod
                      ? ` · ${plusStatus.pendingRequest.paymentMethod === 'm10' ? 'm10' : 'Bank kartı'}`
                      : ''}
                    {plusStatus.pendingRequest.last4
                      ? ` · son 4: ${plusStatus.pendingRequest.last4}`
                      : ''}
                    ) qeydə alınıb. Yoxlamadan sonra{' '}
                    {plusStatus.pendingRequest.plan === 'ultraplus' ? 'UltraPlus' : 'Plus'} aktivləşdiriləcək.
                  </div>
                )}

                {/* 2-Step Payment Selector: m10 & Bank kartı */}
                {checkoutPlan && !plusStatus?.pendingRequest && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/90">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {selectedPlanLabel} ödəniş üsulunu seçin ({selectedPrice.toFixed(2)} ₼)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutPlan(null);
                          setPaymentMethod(null);
                          setSenderLast4('');
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                      >
                        Bağla
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('m10');
                          setSenderLast4('');
                          setError('');
                        }}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                          paymentMethod === 'm10'
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <Wallet className="h-4 w-4 text-emerald-500" />
                        <span>m10</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('card');
                          setSenderLast4('');
                          setError('');
                        }}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                          paymentMethod === 'card'
                            ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <CreditCard className="h-4 w-4 text-blue-500" />
                        <span>Bank kartı</span>
                      </button>
                    </div>

                    {paymentMethod && (
                      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950/70">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Ödənişi bu karta göndərin:
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                            <span className="font-mono-num text-sm font-extrabold tracking-wide text-slate-900 dark:text-white select-all">
                              {paymentMethod === 'm10'
                                ? M10_TARGET_NUMBER
                                : BANK_CARD_TARGET_NUMBER}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyRequisite(
                                  paymentMethod,
                                  paymentMethod === 'm10'
                                    ? M10_TARGET_NUMBER
                                    : BANK_CARD_TARGET_NUMBER,
                                )
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {copiedRequisite === paymentMethod ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  <span>Kopyalandı</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Kopyala</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="plus-sender-last4"
                            className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
                          >
                            {paymentMethod === 'm10'
                              ? 'Nömrənizin son 4 rəqəmini qeyd edin'
                              : 'Göndərən kartın son 4 rəqəmini qeyd edin'}
                          </label>
                          <input
                            id="plus-sender-last4"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={4}
                            value={senderLast4}
                            onKeyDown={(e) => {
                              if (e.key === ' ') e.preventDefault();
                            }}
                            onChange={(e) =>
                              setSenderLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                            }
                            placeholder="xxxx"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold tracking-widest text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Yoxlamadan sonra {selectedPlanLabel} aktivləşdiriləcək.
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCheckoutPlan(null);
                              setPaymentMethod(null);
                              setSenderLast4('');
                            }}
                            className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Ləğv et
                          </button>
                          <button
                            type="button"
                            disabled={plusBusy || senderLast4.length !== 4}
                            onClick={handleSubmitManualPlusRequest}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {plusBusy ? 'Göndərilir...' : 'Ödənişi etdim'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Section 1: Mesaj Rəngləri (Colors — unlocked by Plus / UltraPlus) */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mesaj Rəngləri (Plus / UltraPlus)
              </span>
              <span className="text-[11px] text-slate-400">
                Göndərdiyiniz mesajlarda görünür
              </span>
            </div>

            <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3">
              {/* Normal */}
              <button
                type="button"
                onClick={() => setActiveMsgTheme('none')}
                className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                  activeMsgTheme === 'none'
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-bold">Standart</span>
                  {activeMsgTheme === 'none' && <Check className="h-3.5 w-3.5 text-blue-600" />}
                </div>
                <div className="w-full rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white">
                  Salam dostum!
                </div>
              </button>

              {MSG_COLOR_CATALOG.map((themeItem) => {
                const myTier: PlusTier = me.plusTier ?? (me.isPlus ? 'plus' : 'none');
                const isPlusTheme = Boolean(themeItem.requiresPlus);
                const unlocked =
                  myTier === 'ultraplus' ||
                  (isPlusTheme
                    ? myTier === 'plus' && me.unlockedThemes.includes(themeItem.id)
                    : me.unlockedThemes.includes(themeItem.id));
                const canClaimWithPlus =
                  (isPlusTheme && myTier === 'plus' && !unlocked) ||
                  (myTier === 'ultraplus' && !me.unlockedThemes.includes(themeItem.id));
                const selected = activeMsgTheme === themeItem.id;
                return (
                  <button
                    key={themeItem.id}
                    type="button"
                    onClick={() => {
                      if (canClaimWithPlus) {
                        handleUnlockPlusTheme(themeItem.id);
                        return;
                      }
                      if (unlocked) {
                        setActiveMsgTheme(themeItem.id);
                        return;
                      }
                      setError(
                        isPlusTheme
                          ? 'Bu rəngi açmaq üçün WChat Plus və ya UltraPlus əldə edin.'
                          : 'Bütün mesaj rənglərini açmaq üçün UltraPlus əldə edin.',
                      );
                      plusSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                      !unlocked && !isPlusTheme
                        ? 'border-cyan-300/45 bg-slate-100/70 opacity-85 hover:border-cyan-400 dark:border-cyan-500/25 dark:bg-slate-900/60'
                        : isPlusTheme && myTier === 'none'
                          ? 'border-amber-300/60 bg-amber-50/40 hover:border-amber-400 dark:border-amber-500/30 dark:bg-amber-950/20'
                          : selected
                            ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="flex items-center gap-1 truncate text-xs font-bold">
                        {themeItem.id === 'gold' && (
                          <Sparkles className="h-3 w-3 shrink-0 text-amber-500" />
                        )}
                        {isPlusTheme ? (
                          <PlusBadge sizeClass="h-3.5 w-3.5" />
                        ) : (
                          !unlocked && <UltraPlusBadge sizeClass="h-3.5 w-3.5" />
                        )}
                        <span className="truncate">{themeItem.label}</span>
                      </span>
                      {!unlocked ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : selected ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                      ) : null}
                    </div>
                    {themeItem.wrappedInner ? (
                      <div className={`${themeItem.cssClass} w-full`}>
                        <div className="rounded-[15px] bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white">
                          {themeItem.preview}
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`${themeItem.cssClass} w-full px-2.5 py-1.5 text-[11px] font-semibold`}
                      >
                        {unlockingThemeId === themeItem.id
                          ? 'Açılır...'
                          : canClaimWithPlus
                            ? 'Plus ilə aç'
                            : isPlusTheme && myTier === 'none'
                              ? 'Plus tələb edir'
                              : !unlocked
                                ? 'UltraPlus ilə açılır'
                                : themeItem.preview}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Mesaj Temaları (Dedicated 6 Gaming Themes: 1.99 AZN & 3.99 AZN) */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Mesaj Temaları
              </span>
              <span className="text-[11px] text-slate-400">
                Özəl dizayn çərçivələri (1.99 ₼ · 3.99 ₼)
              </span>
            </div>

            <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2">
              {MSG_GAMING_THEME_CATALOG.map((gTheme) => {
                const unlocked = me.unlockedThemes.includes(gTheme.id);
                const pendingReq = pendingThemeReqs.find((r) => r.themeId === gTheme.id);
                const selected = activeMsgTheme === gTheme.id;
                const live = getLivePrice(`theme:${gTheme.id}`, gTheme.priceAzn);
                const cashbackNova = getNovaCashbackForAzn(live.priceAzn);
                const costNova = live.novaPrice;
                const myNovaBalance = Math.max(0, Math.floor(me.novaBalance ?? 0));
                const themeBusy = novaBusyKey === `theme:${gTheme.id}`;
                return (
                  <div
                    key={gTheme.id}
                    onClick={() => {
                      if (unlocked) {
                        setActiveMsgTheme(gTheme.id);
                      } else if (pendingReq) {
                        setError('');
                        setSuccess(
                          `"${gTheme.label}" sifarişiniz yoxlamadadır. Yoxlamadan sonra tema aktivləşdiriləcək.`,
                        );
                      }
                    }}
                    className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/30 dark:border-blue-500 dark:bg-blue-950/30'
                        : pendingReq
                          ? 'border-amber-400/60 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-950/20'
                          : unlocked
                            ? 'cursor-pointer border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                            : 'border-slate-200/90 bg-slate-50/80 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-indigo-500/50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                        {gTheme.label}
                      </span>
                      {unlocked ? (
                        selected ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            <Check className="h-3 w-3" />
                            Seçildi
                          </span>
                        ) : (
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                            Açıqdır
                          </span>
                        )
                      ) : pendingReq ? (
                        <span className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          Yoxlanılır
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 font-mono-num text-[11px] font-extrabold text-white dark:bg-indigo-600">
                          <Lock className="h-2.5 w-2.5" />
                          {live.isPromoActive && (
                            <span className="line-through opacity-60 text-[9px]">
                              {live.regularPriceAzn.toFixed(2)}
                            </span>
                          )}
                          <span>{live.priceAzn.toFixed(2)} ₼</span>
                        </span>
                      )}
                    </div>

                    <div className="w-full px-1 py-2">
                      <MessageThemeFrame theme={gTheme.id} compact>
                        <div className="font-semibold">Salam! {gTheme.label}</div>
                      </MessageThemeFrame>
                    </div>

                    <div className="flex w-full flex-wrap items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{gTheme.preview}</span>
                      {!unlocked && (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-300">
                          <NovaIcon sizeClass="h-3 w-3" />+{cashbackNova} NOVA qazandırır
                        </span>
                      )}
                    </div>

                    {!unlocked && !pendingReq && (
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleStartThemePurchase(gTheme.id)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-2 py-1.5 text-[10px] font-bold text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                        >
                          <CreditCard className="h-3 w-3" />
                          <span>{live.priceAzn.toFixed(2)} ₼</span>
                        </button>
                        <button
                          type="button"
                          disabled={themeBusy}
                          onClick={() =>
                            handlePurchaseWithNova('theme', gTheme.id, gTheme.label, costNova)
                          }
                          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-extrabold transition ${
                            myNovaBalance >= costNova
                              ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                              : 'border-slate-300/80 bg-white/70 text-slate-500 hover:border-amber-400/50 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400'
                          }`}
                        >
                          <NovaIcon sizeClass="h-3 w-3" />
                          <span>{themeBusy ? 'Alınır...' : `${costNova} NOVA`}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pending Gaming Theme Orders (NO mention of admin) */}
            {pendingThemeReqs.length > 0 && (
              <div className="space-y-1.5">
                {pendingThemeReqs.map((tr) => (
                  <div
                    key={tr.id}
                    className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <strong>{tr.themeLabel}</strong> teması üçün ödəniş sorğunuz (
                    {tr.priceAzn.toFixed(2)} ₼ ·{' '}
                    {tr.paymentMethod === 'm10' ? 'm10' : 'Bank kartı'} · son 4: {tr.last4}) qeydə
                    alınıb. Yoxlamadan sonra tema aktivləşdiriləcək.
                  </div>
                ))}
              </div>
            )}

            {/* 2-Step Checkout for Selected Gaming Theme */}
            {checkoutThemeId && (() => {
              const selectedThemeMeta = MSG_GAMING_THEME_CATALOG.find(
                (t) => t.id === checkoutThemeId,
              );
              if (!selectedThemeMeta) return null;
              const liveTheme = getLivePrice(
                `theme:${selectedThemeMeta.id}`,
                selectedThemeMeta.priceAzn,
              );
              return (
                <div
                  ref={themeCheckoutRef}
                  className="space-y-3 rounded-2xl border border-indigo-300/70 bg-slate-50/95 p-3.5 text-xs dark:border-indigo-500/40 dark:bg-slate-900/95"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedThemeMeta.label} teması — ödəniş üsulunu seçin (
                      {liveTheme.priceAzn.toFixed(2)} ₼)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutThemeId(null);
                        setThemePayMethod(null);
                        setThemeLast4('');
                      }}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    >
                      Bağla
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setThemePayMethod('m10');
                        setThemeLast4('');
                        setError('');
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                        themePayMethod === 'm10'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <Wallet className="h-4 w-4 text-emerald-500" />
                      <span>m10</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setThemePayMethod('card');
                        setThemeLast4('');
                        setError('');
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                        themePayMethod === 'card'
                          ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <CreditCard className="h-4 w-4 text-blue-500" />
                      <span>Bank kartı</span>
                    </button>
                  </div>

                  {themePayMethod && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950/70">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Ödənişi bu karta göndərin ({getLivePrice(`theme:${selectedThemeMeta.id}`, selectedThemeMeta.priceAzn).priceAzn.toFixed(2)} ₼):
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                          <span className="font-mono-num text-sm font-extrabold tracking-wide text-slate-900 dark:text-white select-all">
                            {themePayMethod === 'm10'
                              ? M10_TARGET_NUMBER
                              : BANK_CARD_TARGET_NUMBER}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyRequisite(
                                themePayMethod,
                                themePayMethod === 'm10'
                                  ? M10_TARGET_NUMBER
                                  : BANK_CARD_TARGET_NUMBER,
                              )
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {copiedRequisite === themePayMethod ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Kopyalandı</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Kopyala</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="theme-sender-last4"
                          className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          {themePayMethod === 'm10'
                            ? 'Nömrənizin son 4 rəqəmini qeyd edin'
                            : 'Göndərən kartın son 4 rəqəmini qeyd edin'}
                        </label>
                        <input
                          id="theme-sender-last4"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          value={themeLast4}
                          onKeyDown={(e) => {
                            if (e.key === ' ') e.preventDefault();
                          }}
                          onChange={(e) =>
                            setThemeLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="xxxx"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold tracking-widest text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Yoxlamadan sonra tema aktivləşdiriləcək.
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutThemeId(null);
                            setThemePayMethod(null);
                            setThemeLast4('');
                          }}
                          className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Ləğv et
                        </button>
                        <button
                          type="button"
                          disabled={themePayBusy || themeLast4.length !== 4}
                          onClick={handleSubmitThemeRequest}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {themePayBusy ? 'Göndərilir...' : 'Ödənişi etdim'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Section 3: Profil Kənarlıqları (6 Animated Avatar Borders) */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Profil Kənarlıqları
              </span>
              <div className="flex items-center gap-2">
                {activeAvatarBorder !== 'none' && (
                  <button
                    type="button"
                    onClick={() => setActiveAvatarBorder('none')}
                    className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Kənarlığı çıxart
                  </button>
                )}
                <span className="text-[11px] text-slate-400">
                  Canlı avatar çərçivələri (5.99 · 8.99 · 11.99 ₼ · UltraPlus ilə hamısı açıq)
                </span>
              </div>
            </div>

            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
              {BORDER_CATALOG.map((bItem) => {
                const unlocked = (me.unlockedBorders || []).includes(bItem.id);
                const pendingReq = pendingBorderReqs.find((r) => r.borderId === bItem.id);
                const selected = activeAvatarBorder === bItem.id;
                const live = getLivePrice(`border:${bItem.id}`, bItem.priceAzn);
                const cashbackNova = getNovaCashbackForAzn(live.priceAzn);
                const costNova = live.novaPrice;
                const myNovaBalance = Math.max(0, Math.floor(me.novaBalance ?? 0));
                const borderBusy = novaBusyKey === `border:${bItem.id}`;
                return (
                  <div
                    key={bItem.id}
                    onClick={() => {
                      if (unlocked) {
                        setActiveAvatarBorder(selected ? 'none' : bItem.id);
                      } else if (pendingReq) {
                        setError('');
                        setSuccess(
                          `"${bItem.label}" sifarişiniz yoxlamadadır. Yoxlamadan sonra profil kənarlığı aktivləşdiriləcək.`,
                        );
                      }
                    }}
                    className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 pl-4 text-left transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-500/30 dark:border-blue-500 dark:bg-blue-950/30'
                        : pendingReq
                          ? 'border-amber-400/60 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-950/20'
                          : unlocked
                            ? 'cursor-pointer border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
                            : bItem.isDeluxeLive
                              ? 'border-indigo-300/60 bg-gradient-to-br from-indigo-50/60 to-cyan-50/40 hover:border-indigo-400 dark:border-indigo-500/30 dark:from-indigo-950/30 dark:to-cyan-950/20 dark:hover:border-indigo-400/60'
                              : 'border-slate-200/90 bg-slate-50/80 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-indigo-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <Avatar
                          src={avatarUrl}
                          name={username}
                          size="lg"
                          borderId={bItem.id}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 truncate text-xs font-extrabold text-slate-900 dark:text-white">
                            <span className="truncate">{bItem.label}</span>
                          </div>
                          <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {bItem.preview}
                          </div>
                          {!unlocked && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                              <NovaIcon sizeClass="h-3 w-3" />
                              <span>Alışda +{cashbackNova} NOVA</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {unlocked ? (
                          selected ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              <Check className="h-3 w-3" />
                              Aktiv
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                              Tax
                            </span>
                          )
                        ) : pendingReq ? (
                          <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Yoxlanılır
                          </span>
                        ) : (
                          <div className="flex flex-col items-end">
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-0.5 font-mono-num text-[11px] font-extrabold text-white dark:bg-indigo-600">
                              <Lock className="h-2.5 w-2.5" />
                              {live.isPromoActive && (
                                <span className="line-through opacity-60 text-[9px]">
                                  {live.regularPriceAzn.toFixed(2)}
                                </span>
                              )}
                              <span>{live.priceAzn.toFixed(2)} ₼</span>
                            </span>
                            {live.isPromoActive && (
                              <span className="mt-0.5 text-[9px] font-extrabold text-rose-500">
                                Kampaniya
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {!unlocked && !pendingReq && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartBorderPurchase(bItem.id)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-2 py-1.5 text-[10px] font-bold text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                        >
                          <CreditCard className="h-3 w-3" />
                          <span>{live.priceAzn.toFixed(2)} ₼</span>
                        </button>
                        <button
                          type="button"
                          disabled={borderBusy}
                          onClick={() =>
                            handlePurchaseWithNova('border', bItem.id, bItem.label, costNova)
                          }
                          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[10px] font-extrabold transition ${
                            myNovaBalance >= costNova
                              ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                              : 'border-slate-300/80 bg-white/70 text-slate-500 hover:border-amber-400/50 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-400'
                          }`}
                        >
                          <NovaIcon sizeClass="h-3 w-3" />
                          <span>{borderBusy ? 'Alınır...' : `${costNova} NOVA`}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {pendingBorderReqs.length > 0 && (
              <div className="space-y-1.5">
                {pendingBorderReqs.map((br) => (
                  <div
                    key={br.id}
                    className="rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <strong>{br.borderLabel}</strong> profil kənarlığı üçün ödəniş sorğunuz (
                    {br.priceAzn.toFixed(2)} ₼ ·{' '}
                    {br.paymentMethod === 'm10' ? 'm10' : 'Bank kartı'} · son 4: {br.last4}) qeydə
                    alınıb. Yoxlamadan sonra kənarlıq aktivləşdiriləcək.
                  </div>
                ))}
              </div>
            )}

            {checkoutBorderId && (() => {
              const selectedBorderMeta = BORDER_CATALOG.find(
                (b) => b.id === checkoutBorderId,
              );
              if (!selectedBorderMeta) return null;
              const liveBorder = getLivePrice(
                `border:${selectedBorderMeta.id}`,
                selectedBorderMeta.priceAzn,
              );
              return (
                <div
                  ref={borderCheckoutRef}
                  className="space-y-3 rounded-2xl border border-indigo-300/70 bg-slate-50/95 p-3.5 text-xs dark:border-indigo-500/40 dark:bg-slate-900/95"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {selectedBorderMeta.label} kənarlığı — ödəniş üsulunu seçin (
                      {liveBorder.priceAzn.toFixed(2)} ₼)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCheckoutBorderId(null);
                        setBorderPayMethod(null);
                        setBorderLast4('');
                      }}
                      className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    >
                      Bağla
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBorderPayMethod('m10');
                        setBorderLast4('');
                        setError('');
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                        borderPayMethod === 'm10'
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <Wallet className="h-4 w-4 text-emerald-500" />
                      <span>m10</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBorderPayMethod('card');
                        setBorderLast4('');
                        setError('');
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                        borderPayMethod === 'card'
                          ? 'border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <CreditCard className="h-4 w-4 text-blue-500" />
                      <span>Bank kartı</span>
                    </button>
                  </div>

                  {borderPayMethod && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950/70">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Ödənişi bu karta göndərin ({liveBorder.priceAzn.toFixed(2)} ₼):
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                          <span className="font-mono-num text-sm font-extrabold tracking-wide text-slate-900 dark:text-white select-all">
                            {borderPayMethod === 'm10'
                              ? M10_TARGET_NUMBER
                              : BANK_CARD_TARGET_NUMBER}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyRequisite(
                                borderPayMethod,
                                borderPayMethod === 'm10'
                                  ? M10_TARGET_NUMBER
                                  : BANK_CARD_TARGET_NUMBER,
                              )
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {copiedRequisite === borderPayMethod ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Kopyalandı</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Kopyala</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="border-sender-last4"
                          className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          {borderPayMethod === 'm10'
                            ? 'Nömrənizin son 4 rəqəmini qeyd edin'
                            : 'Göndərən kartın son 4 rəqəmini qeyd edin'}
                        </label>
                        <input
                          id="border-sender-last4"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={4}
                          value={borderLast4}
                          onKeyDown={(e) => {
                            if (e.key === ' ') e.preventDefault();
                          }}
                          onChange={(e) =>
                            setBorderLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="xxxx"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono-num text-sm font-bold tracking-widest text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Yoxlamadan sonra profil kənarlığı aktivləşdiriləcək.
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutBorderId(null);
                            setBorderPayMethod(null);
                            setBorderLast4('');
                          }}
                          className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Ləğv et
                        </button>
                        <button
                          type="button"
                          disabled={borderPayBusy || borderLast4.length !== 4}
                          onClick={handleSubmitBorderRequest}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {borderPayBusy ? 'Göndərilir...' : 'Ödənişi etdim'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
            </>
          )}

          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {success}
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Bağla
            </button>
            <motion.button
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={saving}
              data-tour="profile-save"
              className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Yadda saxlanılır...' : 'Yadda saxla'}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

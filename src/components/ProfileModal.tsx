import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  BellRing,
  Camera,
  Check,
  CreditCard,
  Crown,
  Download,
  Image as ImageIcon,
  Laptop,
  Lock,
  Moon,
  Phone,
  PlusSquare,
  Send,
  Share,
  Smartphone,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../api';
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
  MSG_THEME_CATALOG,
  MsgTheme,
  PlusRequestRecord,
  ThemeMode,
  UserMe,
} from '../types';
import { Avatar } from './Avatar';
import { NoSpaceInput } from './NoSpaceInput';
import { PlusBadge, resolveAccountBadges, VerifiedBadge, VerifiedBadges } from './VerifiedBadge';

interface ProfileModalProps {
  me: UserMe;
  pendingPhoneRequest: boolean;
  onClose: () => void;
  onUpdated: (user: UserMe) => void;
  onPhoneRequested: () => void;
  onOpenCameraForAvatar: (onCaptured: (url: string) => void) => void;
  onPasswordLengthChange?: (len: number) => void;
  onPushStatusChanged?: (status: PushCapabilityStatus) => void;
  isTourActive?: boolean;
}

export function ProfileModal({
  me,
  pendingPhoneRequest,
  onClose,
  onUpdated,
  onPhoneRequested,
  onOpenCameraForAvatar,
  onPasswordLengthChange,
  onPushStatusChanged,
  isTourActive = false,
}: ProfileModalProps) {
  const [username, setUsername] = useState(me.username);
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(me.phone);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me.avatarUrl);
  const [themeMode, setThemeMode] = useState<ThemeMode>(me.themeMode);
  const [activeMsgTheme, setActiveMsgTheme] = useState<MsgTheme>(me.activeMsgTheme);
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

  const [plusStatus, setPlusStatus] = useState<{
    stripeConfigured: boolean;
    active: boolean;
    expiresAt: number | null;
    monthsPurchased: number;
    introMonthsRemaining: number;
    nextPriceAzn: number;
    isIntroPrice: boolean;
    pendingRequest: PlusRequestRecord | null;
  } | null>(null);
  const [plusBusy, setPlusBusy] = useState(false);
  const [plusNote, setPlusNote] = useState('');
  const [showManualPlusForm, setShowManualPlusForm] = useState(false);
  const [unlockingThemeId, setUnlockingThemeId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{
      stripeConfigured: boolean;
      active: boolean;
      expiresAt: number | null;
      monthsPurchased: number;
      introMonthsRemaining: number;
      nextPriceAzn: number;
      isIntroPrice: boolean;
      pendingRequest: PlusRequestRecord | null;
    }>('/api/plus/status')
      .then((res) => setPlusStatus(res))
      .catch(() => {});
  }, [me.isPlus, me.plusInfo?.monthsPurchased]);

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

  const phoneEditable = me.role === 'admin' || me.canChangePhone;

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

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (isTourActive && !me.firstLoginCompleted && password.length < 4) {
      setError('İlk girişdə yeni şifrənizi daxil etməlisiniz (minimum 4 simvol).');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        username,
        avatarUrl,
        themeMode,
        activeMsgTheme,
      };
      if (password) {
        payload.password = password;
        if (!me.firstLoginCompleted) {
          payload.firstLoginCompleted = true;
        }
      }
      if (phoneEditable) payload.phone = phone;

      const res = await apiFetch<{ user: UserMe }>('/api/profile/update', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onUpdated(res.user);
      setPassword('');
      onPasswordLengthChange?.(0);
      setSuccess('Profil məlumatlarınız yadda saxlanıldı!');
      if (isTourActive && res.user.firstLoginCompleted) {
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
      setSuccess('Nömrə dəyişdirmə istəyi HiChat Admin hesabına göndərildi!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'İstək göndərilə bilmədi');
    } finally {
      setReqLoading(false);
    }
  }

  async function handleStartPlusPurchase() {
    setPlusBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{
        mode: 'stripe' | 'manual';
        checkoutUrl?: string;
        priceAzn?: number;
      }>('/api/plus/checkout', { method: 'POST' });
      if (res.mode === 'stripe' && res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }
      setShowManualPlusForm(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ödəniş başlatıla bilmədi');
    } finally {
      setPlusBusy(false);
    }
  }

  async function handleSubmitManualPlusRequest() {
    setPlusBusy(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch<{ ok: boolean; request: PlusRequestRecord }>('/api/plus/request', {
        method: 'POST',
        body: JSON.stringify({ note: plusNote }),
      });
      setPlusStatus((prev) =>
        prev ? { ...prev, pendingRequest: res.request } : prev,
      );
      setShowManualPlusForm(false);
      setPlusNote('');
      setSuccess('HiChat Plus sifarişiniz admin təsdiqinə göndərildi!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sifariş göndərilə bilmədi');
    } finally {
      setPlusBusy(false);
    }
  }

  async function handleUnlockPlusTheme(themeId: MsgTheme) {
    if (!me.isPlus) {
      setError('Bu mesaj rəngini almaq üçün əvvəlcə yuxarıdan HiChat Plus abunəliyi alın.');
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
      setSuccess('Plus özəl mesaj rəngi açıldı və aktivləşdirildi!');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Rəng açıla bilmədi');
    } finally {
      setUnlockingThemeId(null);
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
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold">Profil və Ayarlar</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Profil şəkli, görünüş rejimi və kilidli mesaj temaları
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          {/* Avatar Section */}
          <div className="flex flex-wrap items-center gap-4">
            <Avatar src={avatarUrl} name={username} size="xl" />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                <span>{username}</span>
                <VerifiedBadges
                  badges={me.badges}
                  username={me.username}
                  userId={me.id}
                  isPlus={me.isPlus}
                />
              </div>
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
            </div>
          </div>

          {/* Light / Dark Mode Switch */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Görünüş rejimi
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setThemeMode('light')}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-all ${
                  themeMode === 'light'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Sun className="h-4 w-4 text-amber-500" />
                Açıq rejim (Light)
              </button>
              <button
                type="button"
                onClick={() => setThemeMode('dark')}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition-all ${
                  themeMode === 'dark'
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Moon className="h-4 w-4 text-blue-400" />
                Qaranlıq rejim (Dark)
              </button>
            </div>
          </div>

          {/* Account Credentials */}
          <div className="grid gap-4 sm:grid-cols-2">
            <NoSpaceInput
              id="prof-username"
              label="İstifadəçi adı"
              value={username}
              onChange={setUsername}
              icon={<User className="h-4 w-4" />}
            />
            <div data-tour="profile-password" className="rounded-xl">
              <NoSpaceInput
                id="prof-password"
                label="Yeni şifrə (dəyişmək üçün)"
                type="password"
                value={password}
                onChange={(val) => {
                  setPassword(val);
                  onPasswordLengthChange?.(val.length);
                }}
                placeholder="Yeni şifrə yazın"
                icon={<Lock className="h-4 w-4" />}
              />
            </div>
          </div>

          {/* Phone Field with MR ROBLOX CHAT permission lock */}
          <div className="space-y-2">
            <NoSpaceInput
              id="prof-phone"
              label="Əlaqə nömrəsi"
              type="tel"
              value={phone}
              onChange={setPhone}
              disabled={!phoneEditable}
              icon={<Phone className="h-4 w-4" />}
            />
            {me.role !== 'admin' && me.canChangePhone && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                1 dəfəlik icazə aktivdir. Nömrəni dəyişdirib yadda saxladıqdan sonra növbəti dəyişiklik üçün yenidən icazə almalısınız.
              </div>
            )}
            {!phoneEditable && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/80">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  Bunun üçün <strong className="text-slate-900 dark:text-white">HiChat Admin</strong>-dən icazə almalısınız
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
                  2. Ana ekranda yaranan <strong>HiChat</strong> ikonundan açın və bildirişlərə icazə verin.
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

          {/* HiChat Plus Subscription Storefront */}
          <div
            id="hichat-plus-card"
            ref={plusSectionRef}
            className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800"
          >
            <div className="relative overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/12 via-pink-500/10 to-violet-600/15 p-4 dark:border-amber-400/35">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <PlusBadge sizeClass="h-8 w-8" />
                  <div>
                    <div className="flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                      <span>HiChat Plus</span>
                      {me.isPlus && (
                        <span className="rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                          Aktivdir
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Adının qarşısında Plus işarəsi + 2 özəl canlı mesaj rəngi
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  {(() => {
                    const nextPrice =
                      plusStatus?.nextPriceAzn ?? me.plusInfo?.nextPriceAzn ?? 0.99;
                    const isIntro =
                      plusStatus?.isIntroPrice ?? me.plusInfo?.isIntroPrice ?? true;
                    const introLeft =
                      plusStatus?.introMonthsRemaining ??
                      me.plusInfo?.introMonthsRemaining ??
                      3;
                    return (
                      <div>
                        <div className="font-mono-num text-base font-extrabold text-amber-600 dark:text-amber-300">
                          {nextPrice.toFixed(2)} ₼{' '}
                          <span className="text-[11px] font-semibold opacity-80">/ ay</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {isIntro
                            ? `İlk 3 ay 0.99 ₼ (${introLeft} endirimli ay qalıb)`
                            : 'Standart qiymət: 2.99 ₼ / ay'}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-2 text-[11px]">
                <div className="flex items-center gap-2 rounded-xl bg-white/75 px-3 py-2 text-slate-800 dark:bg-slate-900/75 dark:text-slate-200">
                  <PlusBadge sizeClass="h-4 w-4" />
                  <span>Hesab adının qarşısında Plus nişanı</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-white/75 px-3 py-2 text-slate-800 dark:bg-slate-900/75 dark:text-slate-200">
                  <Crown className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>2 özəl Plus mesaj rəngi (Zümrüd &amp; Qürub)</span>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>
                  Qiymət siyasəti: <strong>İlk 3 ay 0.99 ₼</strong>, sonrakı aylar{' '}
                  <strong>2.99 ₼</strong>
                </span>
                {me.isPlus && (plusStatus?.expiresAt || me.plusInfo?.expiresAt) && (
                  <span className="font-mono-num font-semibold text-emerald-600 dark:text-emerald-300">
                    Bitmə tarixi:{' '}
                    {new Date(
                      (plusStatus?.expiresAt || me.plusInfo?.expiresAt) as number,
                    ).toLocaleDateString('az-AZ')}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {plusStatus?.pendingRequest ? (
                  <div className="w-full rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    HiChat Plus sifarişiniz ({plusStatus.pendingRequest.priceAzn.toFixed(2)} ₼) admin təsdiqi gözləyir.
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={plusBusy}
                    onClick={handleStartPlusPurchase}
                    className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-pink-500 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow-md transition hover:brightness-110 disabled:opacity-60"
                  >
                    <CreditCard className="h-4 w-4" />
                    {plusBusy
                      ? 'Hazırlanır...'
                      : me.isPlus
                        ? `Plus müddətini uzat (${(plusStatus?.nextPriceAzn ?? me.plusInfo?.nextPriceAzn ?? 0.99).toFixed(2)} ₼)`
                        : `HiChat Plus al (${(plusStatus?.nextPriceAzn ?? me.plusInfo?.nextPriceAzn ?? 0.99).toFixed(2)} ₼)`}
                  </button>
                )}
              </div>

              {showManualPlusForm && !plusStatus?.pendingRequest && (
                <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white/90 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/90">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Ödəniş və Admin Təsdiqi ({(plusStatus?.nextPriceAzn ?? 0.99).toFixed(2)} ₼)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Kart və ya m10 ilə ödəniş etdikdən sonra istəyə bağlı qeyd/çek məlumatı yazıb sorğu göndərin — Admin təsdiqlədikdə Plus dərhal açılacaq.
                  </p>
                  <input
                    type="text"
                    value={plusNote}
                    onChange={(e) => setPlusNote(e.target.value)}
                    placeholder="Ödəniş qeydi (məs: m10 köçürmə, son 4 rəqəm)"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowManualPlusForm(false)}
                      className="rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Ləğv et
                    </button>
                    <button
                      type="button"
                      disabled={plusBusy}
                      onClick={handleSubmitManualPlusRequest}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {plusBusy ? 'Göndərilir...' : 'Plus Sifarişi Göndər'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Locked Message Themes */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mesaj Temaları (Admin və ya HiChat Plus)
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

              {MSG_THEME_CATALOG.map((themeItem) => {
                const isPlusTheme = Boolean(themeItem.requiresPlus);
                const unlocked = isPlusTheme
                  ? Boolean(me.isPlus) && me.unlockedThemes.includes(themeItem.id)
                  : me.unlockedThemes.includes(themeItem.id);
                const canClaimWithPlus = isPlusTheme && Boolean(me.isPlus) && !unlocked;
                const selected = activeMsgTheme === themeItem.id;
                return (
                  <button
                    key={themeItem.id}
                    type="button"
                    disabled={!unlocked && !isPlusTheme}
                    onClick={() => {
                      if (isPlusTheme && !me.isPlus) {
                        handleUnlockPlusTheme(themeItem.id);
                        return;
                      }
                      if (canClaimWithPlus) {
                        handleUnlockPlusTheme(themeItem.id);
                        return;
                      }
                      if (unlocked) setActiveMsgTheme(themeItem.id);
                    }}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                      !unlocked && !isPlusTheme
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-65 dark:border-slate-800 dark:bg-slate-900/60'
                        : isPlusTheme && !me.isPlus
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
                        {isPlusTheme && <PlusBadge sizeClass="h-3.5 w-3.5" />}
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
                            : isPlusTheme && !me.isPlus
                              ? 'Plus tələb edir'
                              : themeItem.preview}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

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

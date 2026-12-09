import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { ASSETS, apiFetch } from '../api';
import { UserMe } from '../types';
import { NoSpaceInput } from './NoSpaceInput';

interface LoginScreenProps {
  onSuccess: (user: UserMe) => void;
}

const REG_REQ_STORAGE_KEY = 'hichat_reg_req_v1';

interface SavedRegistrationRequest {
  requestId: string;
  claimToken: string;
  requestedName: string;
}

interface RegistrationStatusResponse {
  requestId: string;
  status: 'pending' | 'approved_manual' | 'approved_auto' | 'rejected';
  requestedName: string;
  username: string | null;
  password: string | null;
  claimed: boolean;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [mode, setMode] = useState<'username' | 'phone'>('username');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [phoneHelper, setPhoneHelper] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Registration request state
  const [regOpen, setRegOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');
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
        // Ignore transient network errors during poll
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

  async function handleRegistrationSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRegError('');
    if (/\s/.test(regName)) {
      setRegError('Ad hissəsində boşluq (SPACE) ola bilməz.');
      return;
    }
    const trimmed = regName.trim();
    if (trimmed.length < 2 || trimmed.length > 40) {
      setRegError('Ad 2-40 simvol arasında olmalıdır.');
      return;
    }
    setRegBusy(true);
    try {
      const res = await apiFetch<{
        requestId: string;
        claimToken: string;
        status: 'pending';
        requestedName: string;
      }>('/api/auth/registration-request', {
        method: 'POST',
        body: JSON.stringify({ requestedName: trimmed }),
      });
      const next: SavedRegistrationRequest = {
        requestId: res.requestId,
        claimToken: res.claimToken,
        requestedName: res.requestedName,
      };
      localStorage.setItem(REG_REQ_STORAGE_KEY, JSON.stringify(next));
      setSavedReq(next);
      setRegStatus({
        requestId: res.requestId,
        status: 'pending',
        requestedName: res.requestedName,
        username: null,
        password: null,
        claimed: false,
      });
      setRegName('');
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : 'Müraciət göndərilmədi');
    } finally {
      setRegBusy(false);
    }
  }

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
      setRegError(err instanceof Error ? err.message : 'Hesaba daxil olmaq mümkün olmadı');
    } finally {
      setClaiming(false);
    }
  }

  function resetRegistrationRequest() {
    localStorage.removeItem(REG_REQ_STORAGE_KEY);
    setSavedReq(null);
    setRegStatus(null);
    setRegError('');
    setRegOpen(true);
  }

  function switchMode(next: 'username' | 'phone') {
    setMode(next);
    setIdentifier('');
    setPassword('');
    setPhoneHelper('');
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!identifier || !password) {
      setError('Zəhmət olmasa tələb olunan bütün sahələri doldurun.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserMe }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          identifier,
          password,
          phone: mode === 'username' ? phoneHelper : identifier,
          keepSignedIn,
        }),
      });
      sessionStorage.setItem('rc_tab_alive', '1');
      onSuccess(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Giriş zamanı xəta baş verdi');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-[#F6F7FB] text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 flex items-stretch pt-[env(safe-area-inset-top)]">
      {/* Left Hero Column */}
      <div className="relative hidden lg:flex lg:w-7/12 overflow-hidden bg-slate-950">
        <motion.img
          initial={{ scale: 1.06, opacity: 0 }}
          animate={{ scale: 1, opacity: 0.88 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          src={ASSETS.loginHero}
          alt="HiChat sosial dünyası"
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
              alt="HiChat"
              referrerPolicy="no-referrer"
              className="h-12 w-auto object-contain"
            />
          </motion.div>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.25, duration: 0.55 }}
            className="font-display text-4xl font-bold leading-tight text-white text-balance"
          >
            Dostlarınla canlı yazış, səsli zəng et və HiScroll dünyasını paylaş.
          </motion.h1>
          <motion.p
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.35, duration: 0.55 }}
            className="mt-4 text-base text-slate-300 leading-relaxed max-w-xl"
          >
            Qalereyadan və kameradan şəkil-video göndər, səsli mesajlar paylaş və qruplarda dostlarınla canlı danış.
          </motion.p>
        </div>
      </div>

      {/* Right Login Column */}
      <div className="flex w-full lg:w-5/12 items-center justify-center p-4 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-[#131A26]"
        >
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <img
              src={ASSETS.logo}
              alt="HiChat"
              referrerPolicy="no-referrer"
              className="h-10 w-auto object-contain"
            />
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold tracking-tight">
              Daxil ol
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Mövcud hesab məlumatlarınızla HiChat-ə qoşulun.
            </p>
          </div>

          {/* 2 Login Mode Tabs */}
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => switchMode('username')}
              className={`relative rounded-lg px-2 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'username'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {mode === 'username' && (
                <motion.span
                  layoutId="login-tab-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1.5">
                <User className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">İstifadəçi adı ilə</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchMode('phone')}
              className={`relative rounded-lg px-2 sm:px-3 py-2 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'phone'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {mode === 'phone' && (
                <motion.span
                  layoutId="login-tab-pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-slate-800"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1.5">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Nömrə ilə</span>
              </span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <AnimatePresence mode="wait">
              {mode === 'username' ? (
                <motion.div
                  key="mode-username"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  <NoSpaceInput
                    id="login-username"
                    label="İstifadəçi adı"
                    value={identifier}
                    onChange={setIdentifier}
                    placeholder="Məsələn: TOFİQ"
                    autoComplete="username"
                    icon={<User className="h-4 w-4" />}
                  />
                  <NoSpaceInput
                    id="login-password-u"
                    label="Şifrə"
                    type="password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Şifrənizi daxil edin"
                    autoComplete="current-password"
                    icon={<Lock className="h-4 w-4" />}
                  />
                  <NoSpaceInput
                    id="login-phone-opt"
                    label="Əlaqə nömrəsi"
                    type="tel"
                    value={phoneHelper}
                    onChange={setPhoneHelper}
                    placeholder="60-200-30-30"
                    autoComplete="tel"
                    icon={<Phone className="h-4 w-4" />}
                    helperText="Telefon nömrəsinin doğru və ya yanlış olduğunu yoxlamırıq, ancaq bu sizə digər girişlərdə və şifrəni unutduqda və ya hesabınızın bərpası üçün kömək edəcəkdir."
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="mode-phone"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  <NoSpaceInput
                    id="login-phone-main"
                    label="Əlaqə nömrəsi"
                    type="tel"
                    value={identifier}
                    onChange={setIdentifier}
                    placeholder="60-200-30-30"
                    autoComplete="tel"
                    icon={<Phone className="h-4 w-4" />}
                    helperText="Telefon nömrəsinin doğru və ya yanlış olduğunu yoxlamırıq, ancaq bu sizə digər girişlərdə və şifrəni unutduqda və ya hesabınızın bərpası üçün kömək edəcəkdir."
                  />
                  <NoSpaceInput
                    id="login-password-p"
                    label="Şifrə"
                    type="password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Şifrənizi daxil edin"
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
                  Profili açıq tut
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  İşarələsəniz bu cihazda saytdan çıxıb yenidən daxil olduqda hesabınız açıq qalacaq.
                </div>
              </div>
            </label>

            {error && (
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
              <span>{loading ? 'Yoxlanılır...' : 'Daxil ol'}</span>
              <ArrowRight className="h-4 w-4" />
            </motion.button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800 space-y-3">
            {savedReq && regStatus ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/70 space-y-2.5">
                {regStatus.status === 'pending' && (
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 text-amber-600 dark:text-amber-400">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 animate-pulse" />
                      <div>
                        <div className="font-bold">Qeydiyyat müraciətiniz gözləmədədir</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Ad: <span className="font-semibold text-slate-700 dark:text-slate-200">{regStatus.requestedName}</span> · Təsdiqlənəndə hesabınız burada avtomatik açılacaq.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={resetRegistrationRequest}
                      className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                    >
                      Ləğv et
                    </button>
                  </div>
                )}

                {(regStatus.status === 'approved_manual' || regStatus.status === 'approved_auto') && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 font-display text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Hesabınız açılmışdır!</span>
                    </div>
                    {regStatus.username && (
                      <div className="rounded-xl bg-white px-3 py-2 font-mono-num text-[11px] text-slate-800 shadow-xs dark:bg-slate-950 dark:text-slate-200 space-y-1">
                        <div>
                          İstifadəçi adı:{' '}
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {regStatus.username}
                          </span>
                        </div>
                        {regStatus.password && (
                          <div>
                            Şifrə:{' '}
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {regStatus.password}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                    {regError && (
                      <div className="text-[11px] font-semibold text-red-500">{regError}</div>
                    )}
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={handleClaimAccount}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>{claiming ? 'Daxil olunur...' : 'Hesaba daxil ol və öyrən'}</span>
                    </button>
                  </div>
                )}

                {regStatus.status === 'rejected' && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-red-600 dark:text-red-400">
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>Qeydiyyat müraciətiniz rədd edildi.</span>
                    </div>
                    <button
                      type="button"
                      onClick={resetRegistrationRequest}
                      className="rounded-xl bg-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Yenidən müraciət et
                    </button>
                  </div>
                )}
              </div>
            ) : regOpen ? (
              <form
                onSubmit={handleRegistrationSubmit}
                className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-500/25 dark:bg-blue-950/25 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-slate-800 dark:text-white">
                    Qeydiyyat üçün müraciət
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRegOpen(false);
                      setRegError('');
                    }}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  >
                    Bağla
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={regName}
                  onKeyDown={(e) => {
                    if (e.key === ' ') e.preventDefault();
                  }}
                  onChange={(e) => setRegName(e.target.value.replace(/\s+/g, ''))}
                  placeholder="Adınızı yazın (boşluqsuz, məs: Əli)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                {regError && (
                  <div className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {regError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={regBusy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{regBusy ? 'Göndərilir...' : 'Müraciət et'}</span>
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Hesabınız yoxdur?</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRegOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Qeydiyyat üçün müraciət et</span>
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

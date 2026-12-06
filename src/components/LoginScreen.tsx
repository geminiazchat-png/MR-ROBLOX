import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Lock, Phone, User, ArrowRight, ShieldCheck } from 'lucide-react';
import { ASSETS, apiFetch } from '../api';
import { UserMe } from '../types';
import { NoSpaceInput } from './NoSpaceInput';

interface LoginScreenProps {
  onSuccess: (user: UserMe) => void;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [mode, setMode] = useState<'username' | 'phone'>('username');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [phoneHelper, setPhoneHelper] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
          alt="ROBLOX CHAT sosial dünyası"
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
              alt="ROBLOX CHAT"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-2xl object-cover shadow-lg ring-1 ring-white/20"
            />
            <span className="font-display text-2xl font-extrabold tracking-tight text-white">
              ROBLOX CHAT
            </span>
          </motion.div>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.25, duration: 0.55 }}
            className="font-display text-4xl font-bold leading-tight text-white text-balance"
          >
            Dostlarınla canlı yazış, səsli zəng et və Roblox dünyasını paylaş.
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
              alt="ROBLOX CHAT"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-xl object-cover"
            />
            <span className="font-display text-xl font-extrabold tracking-tight">
              ROBLOX CHAT
            </span>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold tracking-tight">
              Daxil ol
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Mövcud hesab məlumatlarınızla ROBLOX CHAT-ə qoşulun.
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

          <div className="mt-6 flex items-center gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              Yeni hesablar yalnız idarəçi (İDARƏ) tərəfindən yaradılır. Boşluq (SPACE) istifadəsi qadağandır.
            </span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

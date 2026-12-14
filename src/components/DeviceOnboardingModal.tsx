import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  Download,
  Laptop,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEVICE_META,
  DeviceCategory,
  DeviceType,
  getSelectedDevice,
  markDeviceOnboardingCompleted,
  setSelectedDevice,
} from '../deviceProfile';
import { setCallDeviceProfile } from '../callKeepAlive';
import { useTr } from '../i18n';
import { usePWAInstall } from '../pushNotifications';

interface DeviceOnboardingModalProps {
  open: boolean;
  initialStep?: 1 | 3;
  allowClose?: boolean;
  onComplete: (device: DeviceType) => void;
  onClose?: () => void;
}

const ASSETS = {
  phone: '/src/assets/images/device_phone_card_1796642772479.jpg',
  computer: '/src/assets/images/device_computer_card_1796642772459.jpg',
  windows: '/src/assets/images/platform_windows_card_1796642774044.jpg',
  macos: '/src/assets/images/platform_apple_mac_1796642775114.jpg',
  homescreen: '/src/assets/images/pwa_homescreen_guide_1796642774253.jpg',
};

export function DeviceOnboardingModal({
  open,
  initialStep = 1,
  allowClose = false,
  onComplete,
  onClose,
}: DeviceOnboardingModalProps) {
  const tr = useTr();
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();
  const [step, setStep] = useState<1 | 2 | 3>(initialStep);
  const [category, setCategory] = useState<DeviceCategory>(() =>
    DEVICE_META[getSelectedDevice()].category,
  );
  const [device, setDevice] = useState<DeviceType>(() => getSelectedDevice());
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!open) return;
    const saved = getSelectedDevice();
    setDevice(saved);
    setCategory(DEVICE_META[saved].category);
    setStep(initialStep);
    setInstallFeedback(null);
  }, [open, initialStep]);

  if (!open) return null;

  function chooseCategory(cat: DeviceCategory) {
    setCategory(cat);
    setInstallFeedback(null);
    setStep(2);
  }

  function chooseDevice(nextDevice: DeviceType) {
    setDevice(nextDevice);
    setSelectedDevice(nextDevice);
    setCallDeviceProfile(nextDevice);
    setInstallFeedback(null);
    setStep(3);
  }

  function finishOnboarding() {
    setSelectedDevice(device);
    setCallDeviceProfile(device);
    markDeviceOnboardingCompleted();
    onComplete(device);
  }

  async function handleAddHomeScreenClick() {
    setInstallFeedback(null);
    setSelectedDevice(device);
    setCallDeviceProfile(device);

    if (isInstalled) {
      setInstallFeedback(tr('Tətbiq artıq Ana Ekrana / Cihaza quraşdırılıb!'));
      return;
    }

    if (canInstall) {
      setInstalling(true);
      try {
        const accepted = await promptInstall();
        if (accepted) {
          setInstallFeedback(tr('WChat uğurla Ana Ekrana əlavə edildi!'));
        } else {
          setInstallFeedback(tr('Quraşdırma ləğv edildi. Aşağıdakı qısa yolla da əlavə edə bilərsiniz.'));
        }
      } finally {
        setInstalling(false);
      }
      return;
    }

    if (device === 'iphone') {
      setInstallFeedback(
        tr('iPhone Safari-də aşağıdakı Paylaş (↑) düyməsini sıxıb "Ana Ekrana Əlavə Et" seçin.'),
      );
    } else if (device === 'macos') {
      setInstallFeedback(
        tr('macOS Safari-də yuxarı menyudan File → "Add to Dock..." (və ya Chrome-da ünvan sətirində Quraşdır ikonu) seçin.'),
      );
    } else if (device === 'windows') {
      setInstallFeedback(
        tr('Brauzerin yuxarı sağ küncündə (ünvan sətirində) Quraşdır / (+) ikonuna və ya 3-nöqtə → "Tətbiqi quraşdır" seçiminə klikləyin.'),
      );
    } else {
      setInstallFeedback(
        tr('Android Chrome-da sağ yuxarıdakı 3-nöqtə (⋮) menyusuna basıb "Ana ekrana əlavə et" / "Tətbiqi quraşdır" seçin.'),
      );
    }
  }

  const meta = DEVICE_META[device];

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-[#070B12]/90 p-4 backdrop-blur-xl">
      {/* Decorative ambient glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          animate={{ scale: [1, 1.12, 1], opacity: [0.35, 0.55, 0.35] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-600/25 blur-3xl"
        />
        <motion.div
          animate={{ scale: [1.1, 1, 1.1], opacity: [0.25, 0.45, 0.25] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-sky-500/20 blur-3xl"
        />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl border border-white/15 bg-[#0F1624]/95 shadow-[0_30px_80px_rgba(0,0,0,0.65)]"
      >
        {/* Top bar + animated step indicator */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(step === 3 ? 2 : 1)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-slate-200 transition hover:bg-white/20"
                title={tr('Geri')}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400">
                <Sparkles className="h-4 w-4" />
              </div>
            )}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                {tr('WChat • Addım {step} / 3', { step })}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                {[1, 2, 3].map((idx) => (
                  <motion.div
                    key={idx}
                    animate={{
                      width: step === idx ? 26 : 10,
                      backgroundColor:
                        step >= idx ? 'rgb(99 102 241)' : 'rgba(255,255,255,0.16)',
                    }}
                    transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                    className="h-1.5 rounded-full"
                  />
                ))}
              </div>
            </div>
          </div>

          {allowClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              title={tr('Bağla')}
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Animated step content */}
        <div className="p-5 sm:p-6">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
              >
                <div className="mb-5 text-center">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    {tr('Cihaz seç')}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {tr('Mobil və ya Kompüter seçin — seçiminiz yadda saxlanılacaq')}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Telefon Card */}
                  <motion.button
                    type="button"
                    whileHover={{ y: -4, scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => chooseCategory('phone')}
                    className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-slate-800/80 to-slate-900/95 p-3 text-left transition hover:border-indigo-400/70 hover:shadow-[0_14px_34px_rgba(99,102,241,0.28)]"
                  >
                    <div className="relative h-40 w-full overflow-hidden rounded-xl bg-slate-950">
                      <img
                        src={ASSETS.phone}
                        alt={tr('Telefon')}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-indigo-600/90 px-2.5 py-1 text-xs font-bold text-white shadow">
                        <Smartphone className="h-3.5 w-3.5" />
                        {tr('Mobil')}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between px-1">
                      <div>
                        <p className="text-lg font-extrabold text-white">{tr('Telefon')}</p>
                        <p className="text-xs text-slate-400">{tr('iPhone və Android cihazlar')}</p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-indigo-400" />
                    </div>
                  </motion.button>

                  {/* Komputer Card */}
                  <motion.button
                    type="button"
                    whileHover={{ y: -4, scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => chooseCategory('computer')}
                    className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-slate-800/80 to-slate-900/95 p-3 text-left transition hover:border-sky-400/70 hover:shadow-[0_14px_34px_rgba(56,189,248,0.26)]"
                  >
                    <div className="relative h-40 w-full overflow-hidden rounded-xl bg-slate-950">
                      <img
                        src={ASSETS.computer}
                        alt={tr('Kompüter')}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-lg bg-sky-600/90 px-2.5 py-1 text-xs font-bold text-white shadow">
                        <Laptop className="h-3.5 w-3.5" />
                        {tr('Masaüstü')}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between px-1">
                      <div>
                        <p className="text-lg font-extrabold text-white">{tr('Kompüter')}</p>
                        <p className="text-xs text-slate-400">{tr('Windows və macOS sistemləri')}</p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-sky-400" />
                    </div>
                  </motion.button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key={`step-2-${category}`}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
              >
                <div className="mb-5 text-center">
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    {category === 'phone' ? tr('Hansı telefonu işlədirsiniz?') : tr('Hansı əməliyyat sistemidir?')}
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {category === 'phone'
                      ? tr('Arxa fon zəng səsi və Ana Ekran təlimatı buna görə seçiləcək')
                      : tr('Kompüterinizə uyğun proqram quraşdırma addımları açılacaq')}
                  </p>
                </div>

                {category === 'phone' ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <motion.button
                      type="button"
                      whileHover={{ y: -4, scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => chooseDevice('iphone')}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/90 p-3 text-left transition hover:border-indigo-400 hover:shadow-[0_14px_30px_rgba(99,102,241,0.28)]"
                    >
                      <div className="relative h-36 w-full overflow-hidden rounded-xl bg-slate-950">
                        <img
                          src={ASSETS.phone}
                          alt="iPhone"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                        <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                          Apple iOS
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between px-1">
                        <div>
                          <p className="text-lg font-extrabold text-white">iPhone</p>
                          <p className="text-xs text-slate-400">iOS Safari • Play-and-Record VoIP</p>
                        </div>
                        <ArrowRight className="h-5 w-5 text-slate-400 group-hover:translate-x-1 group-hover:text-indigo-400" />
                      </div>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ y: -4, scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => chooseDevice('android')}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/90 p-3 text-left transition hover:border-emerald-400 hover:shadow-[0_14px_30px_rgba(16,185,129,0.25)]"
                    >
                      <div className="relative h-36 w-full overflow-hidden rounded-xl bg-slate-950">
                        <img
                          src={ASSETS.homescreen}
                          alt={tr('Digər cihazlar')}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                        <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-emerald-500/85 px-2.5 py-1 text-xs font-bold text-white shadow">
                          {tr('Android / Digər')}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between px-1">
                        <div>
                          <p className="text-lg font-extrabold text-white">{tr('Digər cihazlar')}</p>
                          <p className="text-xs text-slate-400">Android, Honor, Samsung, Xiaomi</p>
                        </div>
                        <ArrowRight className="h-5 w-5 text-slate-400 group-hover:translate-x-1 group-hover:text-emerald-400" />
                      </div>
                    </motion.button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <motion.button
                      type="button"
                      whileHover={{ y: -4, scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => chooseDevice('windows')}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/90 p-3 text-left transition hover:border-sky-400 hover:shadow-[0_14px_30px_rgba(56,189,248,0.28)]"
                    >
                      <div className="relative h-36 w-full overflow-hidden rounded-xl bg-slate-950">
                        <img
                          src={ASSETS.windows}
                          alt="Windows"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                        <span className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-lg bg-sky-600/90 px-2.5 py-1 text-xs font-bold text-white shadow">
                          <Monitor className="h-3.5 w-3.5" />
                          PC
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between px-1">
                        <div>
                          <p className="text-lg font-extrabold text-white">Windows</p>
                          <p className="text-xs text-slate-400">Windows 10 / 11 • Chrome & Edge</p>
                        </div>
                        <ArrowRight className="h-5 w-5 text-slate-400 group-hover:translate-x-1 group-hover:text-sky-400" />
                      </div>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ y: -4, scale: 1.015 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => chooseDevice('macos')}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/90 p-3 text-left transition hover:border-indigo-400 hover:shadow-[0_14px_30px_rgba(99,102,241,0.28)]"
                    >
                      <div className="relative h-36 w-full overflow-hidden rounded-xl bg-slate-950">
                        <img
                          src={ASSETS.macos}
                          alt="macOS"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                        <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                          Apple Mac
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between px-1">
                        <div>
                          <p className="text-lg font-extrabold text-white">macOS</p>
                          <p className="text-xs text-slate-400">MacBook / iMac • Safari & Chrome</p>
                        </div>
                        <ArrowRight className="h-5 w-5 text-slate-400 group-hover:translate-x-1 group-hover:text-indigo-400" />
                      </div>
                    </motion.button>
                  </div>
                )}
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key={`step-3-${device}`}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="space-y-4"
              >
                <div className="flex flex-col items-center text-center">
                  <motion.div
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                    className="mb-3 inline-flex items-center gap-2 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-1.5 text-xs font-bold text-indigo-300"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    {tr('Seçilmiş cihaz: {label}', { label: tr(meta.shortLabel) })}
                  </motion.div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    {tr('ANA EKRANA ƏLAVƏ ET')}
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    {tr('Saytı proqram kimi əlavə etdikdə tam ekran açılır, bildirişlər və arxa fon zəngləri daha stabil işləyir.')}
                  </p>
                </div>

                {/* Big Animated Add to Home Screen Button */}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleAddHomeScreenClick}
                  disabled={installing}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500 px-5 py-4 text-base font-extrabold tracking-wide text-white shadow-[0_12px_32px_rgba(99,102,241,0.42)] transition hover:brightness-110 disabled:opacity-70"
                >
                  {isInstalled ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                      {tr('ARTIQ ANA EKRANDADIR')}
                    </>
                  ) : (
                    <>
                      <Download className="h-5 w-5" />
                      {installing ? tr('QURAŞDIRILIR...') : tr('ANA EKRANA ƏLAVƏ ET')}
                    </>
                  )}
                </motion.button>

                {installFeedback && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-2.5 text-center text-xs font-medium text-sky-200"
                  >
                    {installFeedback}
                  </motion.div>
                )}

                {/* Visual Device-Specific Guide */}
                <div className="overflow-hidden rounded-2xl border border-white/12 bg-slate-900/90">
                  <div className="grid grid-cols-1 sm:grid-cols-[175px_1fr]">
                    <div className="relative h-36 w-full sm:h-auto">
                      <img
                        src={
                          device === 'windows'
                            ? ASSETS.windows
                            : device === 'macos'
                              ? ASSETS.macos
                              : ASSETS.homescreen
                        }
                        alt={tr(meta.shortLabel)}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent sm:bg-gradient-to-r sm:from-transparent sm:to-slate-900/80" />
                    </div>

                    <div className="space-y-2.5 p-4 text-xs text-slate-300">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                        {tr('{label} üçün vizual əlavə etmə yolu:', { label: tr(meta.label) })}
                      </p>

                      {device === 'iphone' && (
                        <ol className="space-y-2">
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              1
                            </span>
                            <span>
                              {tr('Safari-də ekranın altındakı')}{' '}
                              <strong className="inline-flex items-center gap-1 text-white">
                                <Share className="h-3.5 w-3.5 text-sky-400" /> {tr('Paylaş')}
                              </strong>{' '}
                              {tr('ikonuna toxunun.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              2
                            </span>
                            <span>
                              {tr('Aşağı sürüşdürüb')}{' '}
                              <strong className="inline-flex items-center gap-1 text-white">
                                <PlusSquare className="h-3.5 w-3.5 text-emerald-400" />{' '}
                                {tr('Ana Ekrana Əlavə Et')}
                              </strong>{' '}
                              {tr('seçin.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              3
                            </span>
                            <span>{tr('Sağ yuxarıda «Əlavə et» düyməsini sıxın.')}</span>
                          </li>
                        </ol>
                      )}

                      {device === 'android' && (
                        <ol className="space-y-2">
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/20 font-bold text-emerald-300">
                              1
                            </span>
                            <span>
                              {tr('Yuxarıdakı')} <strong>{tr('ANA EKRANA ƏLAVƏ ET')}</strong>{' '}
                              {tr('düyməsinə basın (brauzer avtomatik pəncərə açacaq).')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/20 font-bold text-emerald-300">
                              2
                            </span>
                            <span>
                              {tr('Əgər avtomatik açılmasa Chrome-un sağ yuxarısındakı')}{' '}
                              <strong className="inline-flex items-center gap-0.5 text-white">
                                <MoreVertical className="h-3.5 w-3.5 text-emerald-400" />{' '}
                                {tr('menyuya')}
                              </strong>{' '}
                              {tr('toxunun.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/20 font-bold text-emerald-300">
                              3
                            </span>
                            <span>
                              <strong>{tr('«Ana ekrana əlavə et»')}</strong> {tr('və ya')}{' '}
                              <strong>{tr('«Tətbiqi quraşdır»')}</strong> {tr('seçin.')}
                            </span>
                          </li>
                        </ol>
                      )}

                      {device === 'windows' && (
                        <ol className="space-y-2">
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500/20 font-bold text-sky-300">
                              1
                            </span>
                            <span>
                              {tr('Chrome və ya Edge-də yuxarıdakı')}{' '}
                              <strong>{tr('ANA EKRANA ƏLAVƏ ET')}</strong>{' '}
                              {tr('düyməsinə klikləyin.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500/20 font-bold text-sky-300">
                              2
                            </span>
                            <span>
                              {tr('Ünvan sətrinin sağ küncündəki')}{' '}
                              <strong className="text-white">
                                {tr('Quraşdır (Monitor + ox)')}
                              </strong>{' '}
                              {tr('ikonuna da klikləyə bilərsiniz.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-500/20 font-bold text-sky-300">
                              3
                            </span>
                            <span>{tr('«Quraşdır» seçdikdən sonra iş masasında qısa yol yaranacaq.')}</span>
                          </li>
                        </ol>
                      )}

                      {device === 'macos' && (
                        <ol className="space-y-2">
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              1
                            </span>
                            <span>
                              <strong>{tr('Safari:')}</strong> {tr('Yuxarı menyuda')}{' '}
                              <strong className="text-white">File → Add to Dock...</strong>{' '}
                              {tr('klikləyin.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              2
                            </span>
                            <span>
                              <strong>{tr('Chrome:')}</strong> {tr('Yuxarıdakı')}{' '}
                              <strong>{tr('ANA EKRANA ƏLAVƏ ET')}</strong>{' '}
                              {tr('düyməsini və ya ünvan sətirindəki Quraşdır ikonunu seçin.')}
                            </span>
                          </li>
                          <li className="flex items-start gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 font-bold text-indigo-300">
                              3
                            </span>
                            <span>{tr('WChat birbaşa Mac Dock panelinə əlavə ediləcək.')}</span>
                          </li>
                        </ol>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
                  >
                    {tr('Cihazı dəyiş')}
                  </button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={finishOnboarding}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-500"
                  >
                    {tr('Sayta davam et')}
                    <ArrowRight className="h-4 w-4" />
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

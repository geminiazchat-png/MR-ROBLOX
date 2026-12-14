import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, Smartphone, X } from 'lucide-react';
import { useTr } from '../i18n';

export type PromptNoticeKind = 'device' | 'gmail';

interface PromptNoticeModalProps {
  kind: PromptNoticeKind | null;
  onConfirm: () => void;
  onDismiss: () => void;
}

const PROMPT_CONTENT: Record<
  PromptNoticeKind,
  {
    imageUrl: string;
    imageAlt: string;
    title: string;
    body: string;
    confirmLabel: string;
    dismissLabel: string;
    accentClass: string;
    badgeBgClass: string;
  }
> = {
  device: {
    imageUrl: '/src/assets/images/device_phone_card_1796642772479.jpg',
    imageAlt: 'Cihaz seçimi',
    title: 'Cihazınızı seçin',
    body: 'Səsli zənglər, bildirişlər və ana ekrana əlavə etmə cihazınıza uyğun tənzimlənəcək.',
    confirmLabel: 'Cihaz seç',
    dismissLabel: 'Sonra',
    accentClass: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/25',
    badgeBgClass: 'bg-indigo-600 text-white',
  },
  gmail: {
    imageUrl: '/src/assets/images/gmail_security_prompt_1797162134233.jpg',
    imageAlt: 'Hesabınızı güvənli edin',
    title: 'Hesabınızı güvənli edin',
    body: 'Hesabınızın təhlükəsizliyi üçün profilinizə Gmail ünvanı əlavə edin və göndərilən kodla təsdiqləyin.',
    confirmLabel: 'Gmail əlavə et',
    dismissLabel: 'Sonra',
    accentClass: 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/25',
    badgeBgClass: 'bg-blue-600 text-white',
  },
};

export function PromptNoticeModal({
  kind,
  onConfirm,
  onDismiss,
}: PromptNoticeModalProps) {
  const tr = useTr();

  return (
    <AnimatePresence>
      {kind && (() => {
        const meta = PROMPT_CONTENT[kind];
        return (
          <motion.div
            key={`prompt-notice-${kind}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onDismiss}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-2xl dark:border-white/15 dark:bg-[#131A26]/95"
            >
              {/* Compact 16:9 header illustration */}
              <div className="relative h-32 sm:h-36 w-full overflow-hidden bg-slate-900">
                <img
                  src={meta.imageUrl}
                  alt={tr(meta.imageAlt)}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                <button
                  type="button"
                  onClick={onDismiss}
                  aria-label={tr('Bağla')}
                  className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white/85 backdrop-blur-sm transition hover:bg-black/65 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
                <div
                  className={`absolute bottom-2.5 left-3.5 inline-flex h-8 w-8 items-center justify-center rounded-xl shadow-lg ${meta.badgeBgClass}`}
                >
                  {kind === 'device' ? (
                    <Smartphone className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                </div>
              </div>

              {/* Compact info & actions */}
              <div className="p-4 sm:p-5">
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {tr(meta.title)}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {tr(meta.body)}
                </p>

                <div className="mt-4 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {tr(meta.dismissLabel)}
                  </button>
                  <button
                    type="button"
                    onClick={onConfirm}
                    className={`flex-[1.35] rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition active:scale-[0.98] ${meta.accentClass}`}
                  >
                    {tr(meta.confirmLabel)}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
}

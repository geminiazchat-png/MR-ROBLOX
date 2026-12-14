import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowDown, ArrowRight, ArrowUp, KeyRound } from 'lucide-react';
import { useT, useTr } from '../i18n';

interface SpotlightTourProps {
  step: 1 | 2 | 3;
  tourMode?: 'onboarding' | 'gmail';
  tourFieldsReady: boolean;
  onAdvanceToSave: () => void;
}

interface TargetBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function SpotlightTour({
  step,
  tourMode = 'onboarding',
  tourFieldsReady,
  onAdvanceToSave,
}: SpotlightTourProps) {
  const t = useT();
  const tr = useTr();
  const [box, setBox] = useState<TargetBox | null>(null);

  const stepInfo = (
    tourMode === 'gmail'
      ? {
          1: {
            selector: '[data-tour="profile-btn"]',
            title: tr('Addım 1 / 3 — Profilə daxil olun'),
            body: tr('Hesabınızı güvənli etmək üçün Profilə daxil olub Gmail ünvanınızı əlavə edin.'),
          },
          2: {
            selector: '[data-tour="profile-gmail-section"]',
            title: tr('Addım 2 / 3 — Gmail və OTP Kodu'),
            body: tr('Gmail ünvanınızı daxil edib «OTP Göndər» düyməsinə basın və gələn 8 rəqəmli kodu yazın.'),
          },
          3: {
            selector: '[data-tour="profile-save"]',
            title: tr('Addım 3 / 3 — Yadda saxlayın'),
            body: tr('Gmail ünvanınızı təsdiqləmək üçün «Yadda saxla» düyməsinə basın.'),
          },
        }
      : {
          1: {
            selector: '[data-tour="profile-btn"]',
            title: t.tourStep1Title,
            body: t.tourStep1Body,
          },
          2: {
            selector: '[data-tour="profile-onboarding-fields"]',
            title: t.tourStep2Title,
            body: t.tourStep2Body,
          },
          3: {
            selector: '[data-tour="profile-save"]',
            title: t.tourStep3Title,
            body: t.tourStep3Body,
          },
        }
  )[step];

  useEffect(() => {
    let rafId = 0;
    const initialEl = document.querySelector(stepInfo.selector) as HTMLElement | null;
    if (initialEl) {
      initialEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function measure() {
      const el = document.querySelector(stepInfo.selector) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        const pad = 6;
        setBox({
          top: Math.max(0, r.top - pad),
          left: Math.max(0, r.left - pad),
          width: r.width + pad * 2,
          height: r.height + pad * 2,
        });
      } else {
        setBox(null);
      }
      rafId = requestAnimationFrame(measure);
    }

    rafId = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(rafId);
  }, [stepInfo.selector]);

  if (!box) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const tooltipWidth = Math.min(330, Math.max(240, vw - 24));
  const placeBelow = box.top + box.height + 175 < vh;
  const tooltipTop = placeBelow
    ? Math.min(box.top + box.height + 16, Math.max(12, vh - 190))
    : Math.max(12, Math.min(box.top - 168, vh - 190));
  const tooltipLeft = Math.max(
    12,
    Math.min(box.left + box.width / 2 - tooltipWidth / 2, vw - tooltipWidth - 12),
  );

  return (
    <div className="fixed inset-0 z-[70] pointer-events-none">
      {/* 4 Darkened Panels around the bright target hole */}
      <div
        className="fixed left-0 right-0 top-0 bg-slate-950/82 pointer-events-auto transition-all duration-200"
        style={{ height: box.top }}
      />
      <div
        className="fixed left-0 right-0 bottom-0 bg-slate-950/82 pointer-events-auto transition-all duration-200"
        style={{ top: box.top + box.height }}
      />
      <div
        className="fixed left-0 bg-slate-950/82 pointer-events-auto transition-all duration-200"
        style={{ top: box.top, height: box.height, width: box.left }}
      />
      <div
        className="fixed right-0 bg-slate-950/82 pointer-events-auto transition-all duration-200"
        style={{ top: box.top, height: box.height, left: box.left + box.width }}
      />

      {/* Bright Highlight Frame around target (transparent inside, clicks pass through!) */}
      <motion.div
        animate={{
          boxShadow: [
            '0 0 0 3px rgba(59, 130, 246, 0.95), 0 0 24px rgba(96, 165, 250, 0.75)',
            '0 0 0 5px rgba(147, 197, 253, 1), 0 0 34px rgba(59, 130, 246, 0.9)',
            '0 0 0 3px rgba(59, 130, 246, 0.95), 0 0 24px rgba(96, 165, 250, 0.75)',
          ],
        }}
        transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
        className="fixed rounded-2xl pointer-events-none"
        style={{
          top: box.top,
          left: box.left,
          width: box.width,
          height: box.height,
        }}
      />

      {/* Animated Pointing Arrow + Instruction Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, scale: 0.94, y: placeBelow ? -8 : 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className="fixed pointer-events-auto"
          style={{ top: tooltipTop, left: tooltipLeft, width: tooltipWidth }}
        >
          {/* Animated Arrow pointing at the bright element */}
          <div className={`flex justify-center ${placeBelow ? 'mb-1.5' : 'order-2 mt-1.5'}`}>
            <motion.div
              animate={{ y: placeBelow ? [0, -7, 0] : [0, 7, 0] }}
              transition={{ repeat: Infinity, duration: 0.95, ease: 'easeInOut' }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-500 text-white shadow-lg ring-2 ring-white/80"
            >
              {placeBelow ? (
                <ArrowUp className="h-5 w-5 stroke-[2.6]" />
              ) : (
                <ArrowDown className="h-5 w-5 stroke-[2.6]" />
              )}
            </motion.div>
          </div>

          <div className="rounded-2xl border border-blue-400/50 bg-white p-4 text-slate-900 shadow-2xl dark:border-blue-500/50 dark:bg-[#162033] dark:text-white">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
              <KeyRound className="h-4 w-4 shrink-0" />
              <span className="font-display text-xs font-extrabold">{stepInfo.title}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {stepInfo.body}
            </p>

            {step === 2 && tourFieldsReady && (
              <motion.button
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={onAdvanceToSave}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
              >
                <span>{t.tourNextBtn}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </motion.button>
            )}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

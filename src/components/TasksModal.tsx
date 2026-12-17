import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Lock,
  RefreshCw,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../api';
import { localizeServerMessage, useLanguage, useTr } from '../i18n';
import { CompleteTaskResponse, TaskItem, TasksOverviewResponse, UserMe } from '../types';
import { NovaIcon } from './VerifiedBadge';

interface TasksModalProps {
  me: UserMe;
  initialState?: TasksOverviewResponse | null;
  onClose: () => void;
  onUserUpdated: (user: UserMe) => void;
  onStateUpdated?: (state: TasksOverviewResponse) => void;
}

type VerifyModalState =
  | { phase: 'ask_username'; task: TaskItem; input: string; err: string }
  | { phase: 'verifying'; task: TaskItem; robloxUsername: string }
  | { phase: 'approved'; task: TaskItem; rewardNova: number; robloxUsername: string }
  | { phase: 'rejected'; task: TaskItem; reason: string; robloxUsername: string };

/**
 * Animated live-moving analog clock illustration used inside the verification screen.
 */
function LiveMovingClock() {
  const [angles, setAngles] = useState(() => {
    const d = new Date();
    const ms = d.getMilliseconds();
    const sec = d.getSeconds() + ms / 1000;
    const min = d.getMinutes() + sec / 60;
    const hr = (d.getHours() % 12) + min / 60;
    return {
      secDeg: sec * 6,
      minDeg: min * 6,
      hrDeg: hr * 30,
    };
  });

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const d = new Date();
      const ms = d.getMilliseconds();
      const sec = d.getSeconds() + ms / 1000;
      const min = d.getMinutes() + sec / 60;
      const hr = (d.getHours() % 12) + min / 60;
      setAngles({
        secDeg: sec * 6,
        minDeg: min * 6,
        hrDeg: hr * 30,
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
      <div className="absolute inset-0 animate-ping rounded-full bg-amber-400/20" />
      <svg
        viewBox="0 0 100 100"
        className="relative h-24 w-24 drop-shadow-md"
        aria-hidden="true"
      >
        {/* Outer bezel */}
        <circle
          cx="50"
          cy="50"
          r="46"
          className="fill-white stroke-amber-500 dark:fill-slate-900 dark:stroke-amber-400"
          strokeWidth="4"
        />
        <circle
          cx="50"
          cy="50"
          r="40"
          className="fill-amber-50/40 stroke-slate-200 dark:fill-slate-950 dark:stroke-slate-800"
          strokeWidth="1.5"
        />

        {/* 12 hour markers */}
        {Array.from({ length: 12 }).map((_, idx) => {
          const deg = idx * 30;
          const isQuarter = idx % 3 === 0;
          return (
            <line
              key={idx}
              x1="50"
              y1={isQuarter ? 12 : 14}
              x2="50"
              y2={isQuarter ? 19 : 18}
              stroke="currentColor"
              strokeWidth={isQuarter ? 2.6 : 1.5}
              strokeLinecap="round"
              className={
                isQuarter
                  ? 'text-slate-700 dark:text-slate-200'
                  : 'text-slate-400 dark:text-slate-500'
              }
              transform={`rotate(${deg} 50 50)`}
            />
          );
        })}

        {/* Hour hand */}
        <line
          x1="50"
          y1="50"
          x2="50"
          y2="29"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
          className="text-slate-800 dark:text-white"
          transform={`rotate(${angles.hrDeg} 50 50)`}
        />

        {/* Minute hand */}
        <line
          x1="50"
          y1="50"
          x2="50"
          y2="21"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          className="text-blue-600 dark:text-blue-400"
          transform={`rotate(${angles.minDeg} 50 50)`}
        />

        {/* Live Second hand */}
        <line
          x1="50"
          y1="56"
          x2="50"
          y2="16"
          stroke="#F59E0B"
          strokeWidth="1.8"
          strokeLinecap="round"
          transform={`rotate(${angles.secDeg} 50 50)`}
        />

        {/* Center cap */}
        <circle cx="50" cy="50" r="3.6" fill="#F59E0B" />
        <circle cx="50" cy="50" r="1.4" fill="#FFFFFF" />
      </svg>
    </div>
  );
}

export function TasksModal({
  me,
  initialState = null,
  onClose,
  onUserUpdated,
  onStateUpdated,
}: TasksModalProps) {
  const [lang] = useLanguage();
  const tr = useTr();
  const storageKey = `wchat_roblox_username_${me.id}`;
  const [state, setState] = useState<TasksOverviewResponse | null>(initialState);
  const [loading, setLoading] = useState(!initialState);
  const [robloxUsername, setRobloxUsername] = useState(() => {
    try {
      return localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });
  const [verifyModal, setVerifyModal] = useState<VerifyModalState | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    try {
      if (robloxUsername.trim()) {
        localStorage.setItem(storageKey, robloxUsername.trim());
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [robloxUsername, storageKey]);

  async function loadTasks(silent = false) {
    if (!silent) setLoading(true);
    try {
      const data = await apiFetch<TasksOverviewResponse>('/api/tasks');
      setState(data);
      onStateUpdated?.(data);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Görevlər yüklənə bilmədi'),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTasks(Boolean(initialState));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function executeVerification(task: TaskItem, usernameToVerify: string) {
    const cleanName = usernameToVerify.replace(/\s+/g, '').trim();
    if (!cleanName) return;

    setRobloxUsername(cleanName);
    setErrorMsg('');
    setSuccessMsg('');
    setVerifyModal({
      phase: 'verifying',
      task,
      robloxUsername: cleanName,
    });

    try {
      const res = await apiFetch<CompleteTaskResponse>(
        `/api/tasks/${encodeURIComponent(task.id)}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({ robloxUsername: cleanName }),
        },
      );

      if (res.taskState) {
        setState(res.taskState);
        onStateUpdated?.(res.taskState);
      }

      if (res.ok && res.verified) {
        if (res.user) {
          onUserUpdated(res.user);
        }
        const awarded = res.rewardNova ?? task.rewardNova;
        setVerifyModal({
          phase: 'approved',
          task,
          rewardNova: awarded,
          robloxUsername: cleanName,
        });
        setSuccessMsg(
          tr('Təbriklər! Görev tamamlandı və +{reward} NOVA balansınıza əlavə edildi!', {
            reward: awarded,
          }),
        );
      } else {
        setVerifyModal({
          phase: 'rejected',
          task,
          robloxUsername: cleanName,
          reason: res.error
            ? localizeServerMessage(res.error, lang)
            : tr('Görev tamamlana bilmədi'),
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? localizeServerMessage(err.message, lang)
          : tr('Görev tamamlana bilmədi');
      setVerifyModal({
        phase: 'rejected',
        task,
        robloxUsername: cleanName,
        reason: msg,
      });
      await loadTasks(true);
    }
  }

  function handleTaskDoneClick(task: TaskItem) {
    const clean = robloxUsername.replace(/\s+/g, '').trim();
    if (!clean) {
      setVerifyModal({
        phase: 'ask_username',
        task,
        input: '',
        err: '',
      });
      return;
    }
    void executeVerification(task, clean);
  }

  const dailyLimit = state?.dailyLimit ?? 2;
  const completedToday = state?.completedTodayCount ?? 0;
  const limitReached = Boolean(state?.limitReached);
  const completedIds = new Set(state?.completedTaskIds ?? []);
  const tasks = state?.tasks ?? [];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Görevlər')}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0B1220]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-300">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                {tr('Görevlər')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Görevləri tamamlayın və dərhal NOVA qazanın')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-50/90 px-2.5 py-1.5 dark:bg-amber-950/35">
              <NovaIcon sizeClass="h-4 w-4" />
              <span className="font-mono-num text-xs font-extrabold text-amber-700 dark:text-amber-300">
                {Math.max(0, Math.floor(me.novaBalance ?? 0))} NOVA
              </span>
            </div>
            <button
              type="button"
              onClick={() => loadTasks(false)}
              title={tr('Yenilə')}
              aria-label={tr('Yenilə')}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Bağla')}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Daily Limit & Roblox Username Bar */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/50 space-y-3">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                <span>
                  {tr('Bugünkü görev limiti: {done} / {limit}', {
                    done: completedToday,
                    limit: dailyLimit,
                  })}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5 text-blue-500" />
                <span>{tr('Yenilənmə: gecə saat 00:00-dan sonra')}</span>
              </div>
            </div>

            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  limitReached
                    ? 'bg-slate-400 dark:bg-slate-600'
                    : 'bg-gradient-to-r from-amber-500 to-orange-500'
                }`}
                style={{
                  width: `${Math.min(100, Math.round((completedToday / Math.max(1, dailyLimit)) * 100))}%`,
                }}
              />
            </div>

            {limitReached && (
              <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-200/80 px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300">
                <Lock className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span>
                  {tr(
                    'Gündəlik {limit} görev limitiniz dolub. Növbəti görevləri gecə saat 00:00-dan sonra edə bilərsiniz.',
                    { limit: dailyLimit },
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Player Roblox Username Input */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70">
            <label
              htmlFor="tasks-roblox-username"
              className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <UserCheck className="h-3.5 w-3.5 text-blue-500" />
              <span>{tr('Roblox istifadəçi adınız')}:</span>
            </label>
            <input
              id="tasks-roblox-username"
              type="text"
              maxLength={32}
              value={robloxUsername}
              onKeyDown={(e) => {
                if (e.key === ' ') e.preventDefault();
              }}
              onChange={(e) => setRobloxUsername(e.target.value.replace(/\s+/g, ''))}
              placeholder={tr('Roblox hesab adınızı yazın (məs: mv_tofiq)')}
              className="w-full bg-transparent text-xs font-semibold text-slate-900 placeholder:text-slate-400 outline-none dark:text-white"
            />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {successMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {successMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {loading && tasks.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">{tr('Yüklənir...')}</div>
          ) : tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500 dark:border-slate-800">
              {tr('Hazırda aktiv görev yoxdur.')}
            </div>
          ) : (
            <div className="grid gap-3.5">
              {tasks.map((task) => {
                const isDone = completedIds.has(task.id);
                const isLockedByLimit = limitReached && !isDone;
                const isGrayedOut = isLockedByLimit;
                const isVerifyingThis =
                  verifyModal?.phase === 'verifying' && verifyModal.task.id === task.id;

                return (
                  <div
                    key={task.id}
                    className={`flex flex-col sm:flex-row gap-3.5 rounded-2xl border p-3.5 transition-all ${
                      isGrayedOut
                        ? 'grayscale opacity-55 border-slate-300 bg-slate-100/90 dark:border-slate-800 dark:bg-slate-900/60'
                        : isDone
                          ? 'border-emerald-400/50 bg-emerald-50/40 dark:border-emerald-700/40 dark:bg-emerald-950/20'
                          : 'border-slate-200 bg-white hover:border-amber-400/60 dark:border-slate-800 dark:bg-slate-900/80'
                    }`}
                  >
                    {/* Task Image */}
                    <div className="relative h-32 w-full sm:h-28 sm:w-36 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                      <img
                        src={task.imageUrl || '/src/assets/images/task_nova_crystal_1797434836023.jpg'}
                        alt={task.title}
                        className="h-full w-full object-cover"
                      />
                    </div>

                    {/* Task Details */}
                    <div className="flex flex-1 flex-col justify-between gap-2.5 min-w-0">
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                            {tr(task.title)}
                          </h3>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 font-mono-num text-xs font-extrabold ${
                              isGrayedOut
                                ? 'border-slate-300 bg-slate-200 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                : 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            <NovaIcon sizeClass="h-3.5 w-3.5" />+{task.rewardNova} NOVA
                          </span>
                        </div>

                        {task.description && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {tr(task.description)}
                          </p>
                        )}

                        {/* Estimated Duration with Clock Icon */}
                        <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                          <span>{tr(task.durationText || '3-5 dəqiqə')}</span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {task.actionUrl ? (
                          isGrayedOut ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-500 cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                              <ExternalLink className="h-3.5 w-3.5" />
                              <span>{tr('Görevi aç')}</span>
                            </span>
                          ) : (
                            <a
                              href={task.actionUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-blue-500" />
                              <span>{tr('Görevi aç')}</span>
                            </a>
                          )
                        ) : (
                          <span />
                        )}

                        {isDone ? (
                          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>{tr('Tamamlandı')}</span>
                          </span>
                        ) : isGrayedOut ? (
                          <button
                            type="button"
                            disabled
                            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-slate-300 px-3.5 py-2 text-xs font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            <span>{tr('00:00-dan sonra')}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isVerifyingThis}
                            onClick={() => handleTaskDoneClick(task)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              {isVerifyingThis
                                ? tr('Sorğunuz Doğrulanır')
                                : tr('Görevi etdim (+{reward} NOVA)', { reward: task.rewardNova })}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>

      {/* Verification Notification Popup Overlay */}
      <AnimatePresence>
        {verifyModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 14 }}
              className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-[#0F172A]"
            >
              {verifyModal.phase === 'ask_username' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = verifyModal.input.replace(/\s+/g, '').trim();
                    if (!/^[a-zA-Z0-9_]{2,32}$/.test(clean)) {
                      setVerifyModal({
                        ...verifyModal,
                        err: tr('Roblox istifadəçi adı düzgün deyil.'),
                      });
                      return;
                    }
                    void executeVerification(verifyModal.task, clean);
                  }}
                  className="space-y-4"
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-400">
                    <UserCheck className="h-7 w-7" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                      {tr('Roblox istifadəçi adınız')}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Görevi doğrulamaq üçün Roblox hesab adınızı daxil edin.')}
                    </p>
                  </div>

                  <input
                    type="text"
                    autoFocus
                    maxLength={32}
                    value={verifyModal.input}
                    onKeyDown={(e) => {
                      if (e.key === ' ') e.preventDefault();
                    }}
                    onChange={(e) =>
                      setVerifyModal({
                        ...verifyModal,
                        input: e.target.value.replace(/\s+/g, ''),
                        err: '',
                      })
                    }
                    placeholder="mv_tofiq"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-center text-sm font-bold text-slate-900 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />

                  {verifyModal.err && (
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      {verifyModal.err}
                    </p>
                  )}

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setVerifyModal(null)}
                      className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      {tr('Ləğv et')}
                    </button>
                    <button
                      type="submit"
                      className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:brightness-105"
                    >
                      {tr('Doğrula')}
                    </button>
                  </div>
                </form>
              )}

              {verifyModal.phase === 'verifying' && (
                <div className="space-y-4">
                  <LiveMovingClock />
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                      {tr('Sorğunuz Doğrulanır')}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('Roblox hesabınız yoxlanılır:')} @{verifyModal.robloxUsername}
                    </p>
                  </div>
                </div>
              )}

              {verifyModal.phase === 'approved' && (
                <div className="space-y-4">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-10 w-10" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                      {tr('Sorğu Təsdiqləndi')}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {tr('Təbriklər! Görev tamamlandı və +{reward} NOVA balansınıza əlavə edildi!', {
                        reward: verifyModal.rewardNova,
                      })}
                    </p>
                  </div>
                  <div className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 font-mono-num text-sm font-extrabold text-amber-700 dark:text-amber-300">
                    <NovaIcon sizeClass="h-4 w-4" />+{verifyModal.rewardNova} NOVA
                  </div>
                  <button
                    type="button"
                    onClick={() => setVerifyModal(null)}
                    className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                  >
                    {tr('Bağla')}
                  </button>
                </div>
              )}

              {verifyModal.phase === 'rejected' && (
                <div className="space-y-4">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-400">
                    <XCircle className="h-10 w-10" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-extrabold text-red-700 dark:text-red-300">
                      {tr('Sorğu İmtina Edildi')}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {verifyModal.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVerifyModal(null)}
                      className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {tr('Bağla')}
                    </button>
                    <button
                      type="button"
                      onClick={() => executeVerification(verifyModal.task, verifyModal.robloxUsername)}
                      className="flex-1 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-amber-700"
                    >
                      {tr('Yenidən yoxla')}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

import { useId } from 'react';
import { BADGE_CATALOG, BadgeType, PlusTier } from '../types';

export function isVerifiedAccount(username?: string | null, userId?: string | null): boolean {
  if (userId === 'user-tofiq-admin') return true;
  if (!username) return false;
  const upper = username.trim().toLocaleUpperCase('az');
  return upper === 'TOFİQ' || upper === 'TOFIQ';
}

export function resolveAccountBadges(
  badges?: BadgeType[] | null,
  username?: string | null,
  userId?: string | null,
): BadgeType[] {
  if (Array.isArray(badges)) {
    const clean: BadgeType[] = [];
    for (const b of badges) {
      if ((b === 'blue' || b === 'yellow' || b === 'green') && !clean.includes(b)) {
        clean.push(b);
        if (clean.length >= 3) break;
      }
    }
    return clean;
  }
  return isVerifiedAccount(username, userId) ? ['blue'] : [];
}

const BADGE_META_MAP = new Map(BADGE_CATALOG.map((b) => [b.id, b]));

export function VerifiedBadge({
  badge = 'blue',
  className = '',
  sizeClass = 'h-4 w-4',
}: {
  badge?: BadgeType;
  className?: string;
  sizeClass?: string;
}) {
  const meta = BADGE_META_MAP.get(badge) || BADGE_CATALOG[0];
  const colorClass =
    badge === 'yellow'
      ? 'text-[#F59E0B] drop-shadow-[0_1px_2px_rgba(245,158,11,0.35)]'
      : badge === 'green'
        ? 'text-[#10B981] drop-shadow-[0_1px_2px_rgba(16,185,129,0.35)]'
        : 'text-[#1D9BF0] drop-shadow-[0_1px_2px_rgba(29,155,240,0.35)]';

  return (
    <span
      title={`${meta.title} — ${meta.meaning}`}
      aria-label={`${meta.title} (${meta.meaning})`}
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={`${sizeClass} ${colorClass}`}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z" />
      </svg>
    </span>
  );
}

export function PlusBadge({
  className = '',
  sizeClass = 'h-4 w-4',
}: {
  className?: string;
  sizeClass?: string;
}) {
  return (
    <span
      title="HiChat Plus üzvü"
      aria-label="HiChat Plus üzvü"
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={`${sizeClass} drop-shadow-[0_1px_2px_rgba(245,158,11,0.45)]`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hc-plus-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="55%" stopColor="#EC4899" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#hc-plus-grad)" />
        <path
          d="M12 7v10M7 12h10"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function UltraPlusBadge({
  className = '',
  sizeClass = 'h-4 w-4',
}: {
  className?: string;
  sizeClass?: string;
}) {
  return (
    <span
      title="HiChat UltraPlus üzvü"
      aria-label="HiChat UltraPlus üzvü"
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={`${sizeClass} drop-shadow-[0_1px_4px_rgba(34,211,238,0.65)]`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hc-ultraplus-grad" x1="1" y1="1" x2="23" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22D3EE" />
            <stop offset="48%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#FACC15" />
          </linearGradient>
          <linearGradient id="hc-ultraplus-rim" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <path
          d="M12 1.2L15.1 4.1L19.4 3.7L19.9 7.9L22.8 11.1L20.8 14.9L21.9 19.1L17.8 20.4L14.9 23.2L12 21.4L9.1 23.2L6.2 20.4L2.1 19.1L3.2 14.9L1.2 11.1L4.1 7.9L4.6 3.7L8.9 4.1L12 1.2Z"
          fill="url(#hc-ultraplus-grad)"
          stroke="url(#hc-ultraplus-rim)"
          strokeWidth="1.2"
        />
        <path
          d="M12 7.2v9.6M7.2 12h9.6"
          stroke="#FFFFFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="17.8" cy="6.2" r="1.3" fill="#FEF08A" />
      </svg>
    </span>
  );
}

export function VerifiedBadges({
  badges,
  username,
  userId,
  isPlus = false,
  plusTier,
  className = '',
  sizeClass = 'h-4 w-4',
}: {
  badges?: BadgeType[] | null;
  username?: string | null;
  userId?: string | null;
  isPlus?: boolean;
  plusTier?: PlusTier;
  className?: string;
  sizeClass?: string;
}) {
  const list = resolveAccountBadges(badges, username, userId);
  const tier: PlusTier = plusTier ?? (isPlus ? 'plus' : 'none');
  if (list.length === 0 && tier === 'none') return null;
  return (
    <span className={`inline-flex shrink-0 items-center gap-0.5 align-middle ${className}`}>
      {tier === 'ultraplus' ? (
        <UltraPlusBadge sizeClass={sizeClass} />
      ) : tier === 'plus' ? (
        <PlusBadge sizeClass={sizeClass} />
      ) : null}
      {list.map((b) => (
        <VerifiedBadge key={b} badge={b} sizeClass={sizeClass} />
      ))}
    </span>
  );
}

export function NovaIcon({
  className = '',
  sizeClass = 'h-4 w-4',
}: {
  className?: string;
  sizeClass?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const bgId = `nova-bg-${uid}`;
  const rimId = `nova-rim-${uid}`;
  const starId = `nova-star-${uid}`;

  return (
    <span
      title="NOVA — HiChat Valyutası"
      aria-label="NOVA"
      className={`inline-flex shrink-0 items-center justify-center align-middle ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className={`${sizeClass} drop-shadow-[0_1px_4px_rgba(245,158,11,0.5)]`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="48%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
          <linearGradient id={rimId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="55%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id={starId} x1="6" y1="5" x2="18" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E0F2FE" />
          </linearGradient>
        </defs>
        <path
          d="M12 1.6L20.8 6.7V17.3L12 22.4L3.2 17.3V6.7L12 1.6Z"
          fill={`url(#${bgId})`}
          stroke={`url(#${rimId})`}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M12 4.3L18.4 8V16L12 19.7L5.6 16V8L12 4.3Z"
          stroke="#FFFFFF"
          strokeOpacity="0.28"
          strokeWidth="0.9"
        />
        <path
          d="M12 5.4L13.7 10.3L18.6 12L13.7 13.7L12 18.6L10.3 13.7L5.4 12L10.3 10.3L12 5.4Z"
          fill={`url(#${starId})`}
        />
        <circle cx="16.3" cy="7.4" r="0.95" fill="#FEF9C3" />
      </svg>
    </span>
  );
}


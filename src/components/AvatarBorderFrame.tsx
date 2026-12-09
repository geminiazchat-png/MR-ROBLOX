import React from 'react';
import { BorderId } from '../types';

interface AvatarBorderFrameProps {
  borderId?: BorderId | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}

const ACCENT_SCALE: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', number> = {
  xs: 0.65,
  sm: 0.78,
  md: 0.9,
  lg: 1.05,
  xl: 1.45,
};

export function AvatarBorderFrame({
  borderId,
  size = 'md',
  children,
}: AvatarBorderFrameProps) {
  if (!borderId || borderId === 'none') {
    return <>{children}</>;
  }

  const scale = ACCENT_SCALE[size] ?? 0.9;
  const cornerSize = Math.round(13 * scale);
  const topWidth = Math.round(18 * scale);

  return (
    <div className={`relative inline-flex shrink-0 overflow-visible avatar-border-${borderId}`}>
      <div className="relative overflow-hidden rounded-[0.65rem] bg-slate-900/10">{children}</div>

      {borderId === 'retro_pixel' && (
        <>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 avatar-accent-float drop-shadow"
            aria-hidden="true"
          >
            <rect x="6" y="1" width="4" height="4" rx="1" fill="#EF4444" />
            <rect x="7" y="5" width="2" height="5" fill="#94A3B8" />
            <rect x="3" y="9" width="10" height="4" rx="1" fill="#4F46E5" stroke="#1E1B4B" strokeWidth="1" />
          </svg>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 avatar-accent-pulse drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M8 14s-5-3.4-5-7.1A3.1 3.1 0 0 1 8 4.8a3.1 3.1 0 0 1 5 2.1C13 10.6 8 14 8 14Z"
              fill="#F43F5E"
              stroke="#1E1B4B"
              strokeWidth="1.1"
            />
          </svg>
          <svg
            width={Math.round(cornerSize * 0.92)}
            height={Math.round(cornerSize * 0.92)}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -bottom-1 -left-1 z-10 avatar-accent-sparkle"
            aria-hidden="true"
          >
            <path
              d="M8 1l2 4.6 5 .5-3.8 3.3 1.1 4.9L8 11.8 3.7 14.3l1.1-4.9L1 6.1l5-.5Z"
              fill="#FACC15"
              stroke="#1E1B4B"
              strokeWidth="1"
            />
          </svg>
        </>
      )}

      {borderId === 'controller' && (
        <>
          <svg
            width={topWidth}
            height={Math.round(topWidth * 0.72)}
            viewBox="0 0 24 16"
            className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-10 avatar-accent-float drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M5 13V9a7 7 0 0 1 14 0v4"
              fill="none"
              stroke="#1E293B"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <rect x="2.5" y="8" width="3.5" height="6.5" rx="1.6" fill="#3B82F6" stroke="#0F172A" strokeWidth="1" />
            <rect x="18" y="8" width="3.5" height="6.5" rx="1.6" fill="#38BDF8" stroke="#0F172A" strokeWidth="1" />
          </svg>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1 -right-1 z-10"
            aria-hidden="true"
          >
            <circle cx="8" cy="4" r="2" fill="#FACC15" />
            <circle cx="12" cy="8" r="2" fill="#EF4444" />
            <circle cx="4" cy="8" r="2" fill="#3B82F6" />
            <circle cx="8" cy="12" r="2" fill="#22C55E" />
          </svg>
        </>
      )}

      {borderId === 'rgb_neon' && (
        <>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 avatar-accent-pulse drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M9 1L3 9h4.5L6.5 15 13 7H8.5L9 1Z"
              fill="#FACC15"
              stroke="#EC4899"
              strokeWidth="1"
            />
          </svg>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -bottom-1.5 -left-1.5 z-10 avatar-accent-sparkle drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M8 1l2 4.6 5 .5-3.8 3.3 1.1 4.9L8 11.8 3.7 14.3l1.1-4.9L1 6.1l5-.5Z"
              fill="#22D3EE"
              stroke="#6366F1"
              strokeWidth="1"
            />
          </svg>
        </>
      )}

      {borderId === 'cyber_mech' && (
        <>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1.5 -left-1.5 z-10 drop-shadow"
            aria-hidden="true"
          >
            <path d="M2 2l6 6M2 2h4M2 2v4" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
            <circle cx="2.5" cy="2.5" r="1.8" fill="#6EE7B7" />
          </svg>
          <svg
            width={cornerSize}
            height={cornerSize}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -top-1.5 -right-1.5 z-10 drop-shadow"
            aria-hidden="true"
          >
            <path d="M14 2l-6 6M14 2h-4M14 2v4" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
            <circle cx="13.5" cy="2.5" r="1.8" fill="#6EE7B7" />
          </svg>
          <span className="pointer-events-none absolute bottom-0 left-1/2 h-1 w-3 -translate-x-1/2 translate-y-1/2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
        </>
      )}

      {borderId === 'gamer_cat' && (
        <>
          <svg
            width={topWidth}
            height={Math.round(topWidth * 0.72)}
            viewBox="0 0 28 18"
            className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-10 avatar-accent-float drop-shadow"
            aria-hidden="true"
          >
            <path d="M3 16L6 3l6 6h4l6-6 3 13Z" fill="#334155" stroke="#38BDF8" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M6.5 6.5L5.2 12l4-2Z" fill="#F472B6" />
            <path d="M21.5 6.5l1.3 5.5-4-2Z" fill="#F472B6" />
            <rect x="8.5" y="10.5" width="11" height="4" rx="1.5" fill="#0F172A" stroke="#38BDF8" strokeWidth="0.9" />
          </svg>
          <svg
            width={Math.round(cornerSize * 0.9)}
            height={Math.round(cornerSize * 0.9)}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -bottom-1 -left-1 z-10 avatar-accent-pulse"
            aria-hidden="true"
          >
            <circle cx="8" cy="10.5" r="3.2" fill="#A855F7" stroke="#0F172A" strokeWidth="1" />
            <circle cx="4.5" cy="6" r="1.3" fill="#38BDF8" />
            <circle cx="8" cy="4.6" r="1.3" fill="#38BDF8" />
            <circle cx="11.5" cy="6" r="1.3" fill="#38BDF8" />
          </svg>
        </>
      )}

      {borderId === 'level_up' && (
        <>
          <svg
            width={Math.round(cornerSize * 1.2)}
            height={Math.round(cornerSize * 1.2)}
            viewBox="0 0 18 18"
            className="pointer-events-none absolute -top-2 -left-2 z-10 avatar-accent-float drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M3 12c-1-4 1-8 5-9l2 3 4-2c1 3 0 6-3 7l-3 5-5-4Z"
              fill="#34D399"
              stroke="#1E293B"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <circle cx="10.5" cy="6.5" r="1.1" fill="#FACC15" />
          </svg>
          <svg
            width={Math.round(cornerSize * 1.35)}
            height={Math.round(cornerSize * 1.05)}
            viewBox="0 0 24 18"
            className="pointer-events-none absolute -top-1.5 -right-2 z-10 avatar-accent-pulse drop-shadow"
            aria-hidden="true"
          >
            <path
              d="M2 4l4-2h12l4 2-2 10-8 3-8-3L2 4Z"
              fill="#7C3AED"
              stroke="#FACC15"
              strokeWidth="1.5"
            />
            <text
              x="12"
              y="11.5"
              textAnchor="middle"
              fill="#FEF08A"
              fontSize="6.5"
              fontWeight="800"
              fontFamily="sans-serif"
            >
              LVL
            </text>
          </svg>
          <svg
            width={Math.round(cornerSize * 0.85)}
            height={Math.round(cornerSize * 0.85)}
            viewBox="0 0 16 16"
            className="pointer-events-none absolute -bottom-1 -right-1 z-10 avatar-accent-sparkle"
            aria-hidden="true"
          >
            <path d="M8 1l1.8 4.8L14.5 8l-4.7 2.2L8 15l-1.8-4.8L1.5 8l4.7-2.2Z" fill="#34D399" />
          </svg>
        </>
      )}
    </div>
  );
}

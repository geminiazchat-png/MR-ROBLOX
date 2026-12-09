import React from 'react';
import { GamingMsgTheme } from '../types';

interface MessageThemeFrameProps {
  theme: GamingMsgTheme;
  compact?: boolean;
  children: React.ReactNode;
}

export function MessageThemeFrame({
  theme,
  compact = false,
  children,
}: MessageThemeFrameProps) {
  if (theme === 'retro_pixel') {
    return (
      <div className={`relative isolate overflow-visible ${compact ? 'mt-5 mb-2' : 'mt-8 mb-3'}`}>
        {/* Top arcade deck sitting flush on bubble: periwinkle bar, red joystick left, yellow/green/red pixel buttons right */}
        <svg
          viewBox="0 0 128 38"
          className={`pointer-events-none absolute left-4 z-20 ${
            compact ? '-top-5 h-6 w-auto' : '-top-8 h-9 w-auto'
          }`}
          aria-hidden="true"
        >
          {/* Console deck block */}
          <path
            d="M12 18 H116 V22 H122 V35 H6 V22 H12 Z"
            fill="#7B9BE6"
            stroke="#2D3260"
            strokeWidth="3"
            strokeLinejoin="miter"
          />
          <rect x="13" y="21" width="102" height="4" fill="#A9C1FA" />
          <rect x="9" y="30" width="110" height="3" fill="#5B7BCE" />

          {/* Joystick stem + base */}
          <rect x="27" y="21" width="14" height="4" fill="#2D3260" />
          <rect x="32" y="10" width="4" height="12" fill="#94A3B8" stroke="#2D3260" strokeWidth="1.5" />
          {/* Glossy red pixel ball */}
          <path
            d="M28 2 H40 V5 H42 V12 H40 V15 H28 V12 H26 V5 H28 Z"
            fill="#F43F5E"
            stroke="#2D3260"
            strokeWidth="2.2"
          />
          <rect x="29" y="5" width="4" height="4" fill="#FDA4AF" />

          {/* 3 colorful rectangular pixel buttons (Yellow, Green, Red) */}
          <rect x="64" y="24" width="11" height="7" fill="#FACC15" stroke="#2D3260" strokeWidth="2" />
          <rect x="81" y="24" width="11" height="7" fill="#4ADE80" stroke="#2D3260" strokeWidth="2" />
          <rect x="98" y="24" width="11" height="7" fill="#FB7185" stroke="#2D3260" strokeWidth="2" />
        </svg>

        {/* Top-right chunky pixel red heart */}
        <svg
          viewBox="0 0 32 28"
          className={`pointer-events-none absolute right-1 z-20 ${
            compact ? '-top-4 h-5 w-5' : '-top-6 h-7 w-7'
          } drop-shadow-[0_3px_4px_rgba(244,63,94,0.3)]`}
          aria-hidden="true"
        >
          <path
            d="M4 5 H12 V8 H14 V10 H18 V8 H20 V5 H28 V13 H25 V17 H22 V20 H19 V23 H13 V20 H10 V17 H7 V13 H4 Z"
            fill="#FB3B64"
            stroke="#2D3260"
            strokeWidth="2.4"
            strokeLinejoin="miter"
          />
          <rect x="7" y="7" width="4" height="4" fill="#FDA4AF" />
        </svg>

        {/* Stepped Pixel Bubble */}
        <div
          className={`msg-theme-retro_pixel relative z-10 ${
            compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2.5 text-sm'
          }`}
        >
          {children}
        </div>

        {/* Bottom-left chunky pixel speech tail */}
        <svg
          viewBox="0 0 28 18"
          className={`pointer-events-none absolute left-5 z-20 ${
            compact ? '-bottom-2.5 h-3 w-5' : '-bottom-3.5 h-4 w-7'
          }`}
          aria-hidden="true"
        >
          <path
            d="M2 0 H22 V5 H16 V10 H10 V15 H2 Z"
            fill="#C9D9FF"
            stroke="#2D3260"
            strokeWidth="3"
            strokeLinejoin="miter"
          />
          <rect x="3" y="0" width="18" height="3.5" fill="#C9D9FF" />
        </svg>
      </div>
    );
  }

  if (theme === 'controller') {
    return (
      <div className={`relative isolate overflow-visible ${compact ? 'mt-4 mx-2 mb-1.5' : 'mt-7 mx-3 sm:mx-4 mb-2.5'}`}>
        {/* Top-center gaming headset straddling top edge */}
        <svg
          viewBox="0 0 76 46"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 ${
            compact ? '-top-4 h-6 w-10' : '-top-7 h-9 w-16'
          }`}
          aria-hidden="true"
        >
          {/* Headband */}
          <path
            d="M17 29 C17 10, 59 10, 59 29"
            fill="none"
            stroke="#334155"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M20 28 C20 13, 56 13, 56 28"
            fill="none"
            stroke="#818CF8"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Blue-purple earcups */}
          <rect x="10" y="21" width="10" height="16" rx="5" fill="#4F46E5" stroke="#1E293B" strokeWidth="2.2" />
          <rect x="12" y="23" width="4" height="10" rx="2" fill="#60A5FA" />
          <rect x="56" y="21" width="10" height="16" rx="5" fill="#4F46E5" stroke="#1E293B" strokeWidth="2.2" />
          <rect x="60" y="23" width="4" height="10" rx="2" fill="#60A5FA" />
          {/* Curved boom mic */}
          <path
            d="M58 34 C53 41, 45 42, 37 40"
            fill="none"
            stroke="#1E293B"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="36" cy="40" r="2.6" fill="#1E293B" />
        </svg>

        {/* Ergonomic Controller Shell with Real Downward Curved Grip Horns */}
        <div className="relative flex items-stretch">
          {/* Left Curved Grip Horn + Cross D-Pad */}
          <svg
            viewBox="0 0 48 64"
            preserveAspectRatio="none"
            className={`pointer-events-none relative z-10 -mr-[1px] shrink-0 overflow-visible ${
              compact ? 'w-8 self-stretch' : 'w-12 sm:w-14 self-stretch'
            }`}
            aria-hidden="true"
          >
            <path
              d="M48 2 H28 C14 2, 7 13, 4 32 C1 49, 4 61, 13 62 C21 63, 27 52, 35 49 H48 Z"
              fill="#E8EDF4"
              stroke="#394861"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Mask right seam stroke cleanly */}
            <rect x="44" y="3.5" width="5" height="44" fill="#E8EDF4" />
            {/* Dark slate Cross D-pad */}
            <g transform="translate(8, 12)">
              <path
                d="M11 3 H17 V10 H24 V16 H17 V23 H11 V16 H4 V10 H11 Z"
                fill="#475569"
                stroke="#293548"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <circle cx="14" cy="13" r="2.2" fill="#334155" />
            </g>
          </svg>

          {/* Center Controller Chassis & Recessed Screen */}
          <div
            className={`msg-theme-controller-body relative z-10 flex min-w-0 flex-1 items-center ${
              compact ? 'px-1 py-1.5 text-[11px]' : 'px-2 py-2.5 text-sm'
            }`}
          >
            <div
              className={`w-full min-w-0 rounded-xl border border-slate-300 bg-[#F9FBFF] text-slate-900 shadow-inner ${
                compact ? 'px-2 py-1' : 'px-3 py-1.5'
              }`}
            >
              {children}
            </div>
          </div>

          {/* Right Curved Grip Horn + 4-Color ABXY Buttons */}
          <svg
            viewBox="0 0 48 64"
            preserveAspectRatio="none"
            className={`pointer-events-none relative z-10 -ml-[1px] shrink-0 overflow-visible ${
              compact ? 'w-8 self-stretch' : 'w-12 sm:w-14 self-stretch'
            }`}
            aria-hidden="true"
          >
            <path
              d="M0 2 H20 C34 2, 41 13, 44 32 C47 49, 44 61, 35 62 C27 63, 21 52, 13 49 H0 Z"
              fill="#E8EDF4"
              stroke="#394861"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Mask left seam stroke cleanly */}
            <rect x="-1" y="3.5" width="5" height="44" fill="#E8EDF4" />
            {/* 4 Colored Buttons (Yellow top, Red right, Green bottom, Blue left) */}
            <circle cx="24" cy="14" r="4.1" fill="#FACC15" stroke="#293548" strokeWidth="1.5" />
            <circle cx="33" cy="23" r="4.1" fill="#EF4444" stroke="#293548" strokeWidth="1.5" />
            <circle cx="24" cy="32" r="4.1" fill="#22C55E" stroke="#293548" strokeWidth="1.5" />
            <circle cx="15" cy="23" r="4.1" fill="#3B82F6" stroke="#293548" strokeWidth="1.5" />
          </svg>
        </div>
      </div>
    );
  }

  if (theme === 'rgb_neon') {
    return (
      <div className={`relative isolate overflow-visible ${compact ? 'my-0.5' : 'my-1'}`}>
        <div
          className={`msg-theme-rgb_neon relative z-10 flex items-center gap-1.5 ${
            compact ? 'px-2 py-1.5 text-[11px]' : 'px-3 py-2.5 text-sm'
          }`}
        >
          {/* Left dark bezel: top cyan thumbstick + bottom cyan-outlined D-pad */}
          <svg
            viewBox="0 0 30 52"
            className={`shrink-0 ${compact ? 'h-8 w-4.5' : 'h-12 w-7'}`}
            aria-hidden="true"
          >
            <circle cx="15" cy="13" r="8" fill="#0B0F1A" stroke="#22D3EE" strokeWidth="2.2" />
            <circle cx="15" cy="13" r="4" fill="#1E293B" stroke="#67E8F9" strokeWidth="1.2" />
            <path
              d="M12 29 H18 V35 H24 V41 H18 V47 H12 V41 H6 V35 H12 Z"
              fill="#111827"
              stroke="#38BDF8"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </svg>

          {/* Center bright frosted iridescent pastel screen */}
          <div
            className={`min-w-0 flex-1 rounded-xl border border-white/75 bg-gradient-to-r from-[#D5F5FF] via-[#F2EAFF] to-[#FFDDF2] text-slate-900 shadow-inner ${
              compact ? 'px-2 py-1' : 'px-3 py-2'
            }`}
          >
            {children}
          </div>

          {/* Right dark bezel: top 4 RGB buttons + bottom magenta thumbstick */}
          <svg
            viewBox="0 0 30 52"
            className={`shrink-0 ${compact ? 'h-8 w-4.5' : 'h-12 w-7'}`}
            aria-hidden="true"
          >
            <circle cx="15" cy="7" r="3" fill="#38BDF8" />
            <circle cx="22.5" cy="14" r="3" fill="#F43F5E" />
            <circle cx="15" cy="21" r="3" fill="#4ADE80" />
            <circle cx="7.5" cy="14" r="3" fill="#FACC15" />
            <circle cx="15" cy="39" r="8" fill="#0B0F1A" stroke="#EC4899" strokeWidth="2.2" />
            <circle cx="15" cy="39" r="4" fill="#1E293B" stroke="#F472B6" strokeWidth="1.2" />
          </svg>
        </div>
      </div>
    );
  }

  if (theme === 'cyber_mech') {
    return (
      <div className={`relative isolate overflow-visible ${compact ? 'mt-6 mb-1' : 'mt-9 mb-2'}`}>
        {/* Top-center Live Animated Chibi Cyber Mech Robot Head */}
        <svg
          viewBox="0 0 84 48"
          className={`anim-mech-head pointer-events-none absolute left-1/2 z-20 ${
            compact ? '-top-5.5 h-7 w-auto' : '-top-8.5 h-10 w-auto'
          }`}
          aria-hidden="true"
        >
          {/* Sharp Robotic Antenna Ears */}
          <path d="M16 24 L5 4 L24 14 Z" fill="#CBD5E1" stroke="#1E293B" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M15 20 L10 9 L20 15 Z" fill="#34D399" />
          <path d="M68 24 L79 4 L60 14 Z" fill="#CBD5E1" stroke="#1E293B" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M69 20 L74 9 L64 15 Z" fill="#34D399" />

          {/* Glowing side ear cores */}
          <rect x="8" y="21" width="7" height="13" rx="2.5" fill="#34D399" stroke="#1E293B" strokeWidth="2" className="anim-mech-core" />
          <rect x="69" y="21" width="7" height="13" rx="2.5" fill="#34D399" stroke="#1E293B" strokeWidth="2" className="anim-mech-core" />

          {/* Helmet body */}
          <path
            d="M17 17 C17 9, 27 7, 42 7 C57 7, 67 9, 67 17 V34 C67 41, 58 43, 42 43 C26 43, 17 41, 17 34 Z"
            fill="#E2E8F0"
            stroke="#1E293B"
            strokeWidth="2.5"
          />
          {/* Forehead emerald crest */}
          <path d="M31 7 L42 16 L53 7 Z" fill="#34D399" stroke="#1E293B" strokeWidth="2" strokeLinejoin="round" />

          {/* Dark rounded visor */}
          <rect x="23" y="18" width="38" height="17" rx="8" fill="#0B141A" stroke="#334155" strokeWidth="1.8" />

          {/* Animated blinking neon-green slanted eyes */}
          <g className="anim-mech-eyes">
            <path d="M28 24 L37 26.5 L34 30 L28 28.5 Z" fill="#4ADE80" />
            <path d="M56 24 L47 26.5 L50 30 L56 28.5 Z" fill="#4ADE80" />
            <circle cx="31" cy="26" r="1.2" fill="#ECFDF5" />
            <circle cx="53" cy="26" r="1.2" fill="#ECFDF5" />
          </g>
        </svg>

        {/* Armored Chamfered Cyber Mech Frame */}
        <div
          className={`msg-theme-cyber_mech relative z-10 ${
            compact ? 'p-1.5 text-[11px]' : 'p-2.5 text-sm'
          }`}
        >
          {/* Glowing Emerald Corner & Side Energy Bars */}
          <span className="anim-mech-core pointer-events-none absolute -top-1 left-4 h-1.5 w-6 rounded-full bg-emerald-400" />
          <span className="anim-mech-core pointer-events-none absolute -top-1 right-4 h-1.5 w-6 rounded-full bg-emerald-400" />
          <span className="anim-mech-core pointer-events-none absolute -bottom-1 left-4 h-1.5 w-6 rounded-full bg-emerald-400" />
          <span className="anim-mech-core pointer-events-none absolute -bottom-1 right-4 h-1.5 w-6 rounded-full bg-emerald-400" />
          <span className="anim-mech-core pointer-events-none absolute top-1/2 -left-1 -translate-y-1/2 h-7 w-1.5 rounded-full bg-emerald-400" />
          <span className="anim-mech-core pointer-events-none absolute top-1/2 -right-1 -translate-y-1/2 h-7 w-1.5 rounded-full bg-emerald-400" />

          {/* Dark Digital Screen with Live Emerald Scanline */}
          <div
            className={`relative overflow-hidden rounded-xl border-2 border-emerald-400/75 bg-gradient-to-br from-[#071D1D] via-[#0D2E2A] to-[#051718] text-emerald-50 shadow-[inset_0_0_16px_rgba(16,185,129,0.34)] ${
              compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
            }`}
          >
            <div
              aria-hidden="true"
              className="anim-mech-scanline pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-transparent via-emerald-400/25 to-transparent"
            />
            <div className="relative z-10">{children}</div>
          </div>
        </div>
      </div>
    );
  }

  if (theme === 'gamer_cat') {
    return (
      <div className={`relative isolate overflow-visible ${compact ? 'mt-6 mb-1.5' : 'mt-10 mb-2.5'}`}>
        {/* Top-left Animated Floating Speech Bubble with Purple Heart */}
        <svg
          viewBox="0 0 38 34"
          className={`anim-cat-heart pointer-events-none absolute z-20 ${
            compact ? '-top-5 left-1.5 h-5 w-6' : '-top-8 left-2.5 h-7 w-8'
          } drop-shadow-sm`}
          aria-hidden="true"
        >
          <circle cx="19" cy="14" r="12.5" fill="#FFFFFF" stroke="#475569" strokeWidth="2" />
          <path d="M21 25 L25 30 L25 24 Z" fill="#FFFFFF" stroke="#475569" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="20" y="22.5" width="4.5" height="3" fill="#FFFFFF" />
          <path
            d="M19 20.5 C19 20.5 12.5 16 12.5 12.1 C12.5 10 14.2 8.7 16 8.7 C17.3 8.7 18.3 9.4 19 10.4 C19.7 9.4 20.7 8.7 22 8.7 C23.8 8.7 25.5 10 25.5 12.1 C25.5 16 19 20.5 19 20.5 Z"
            fill="#A855F7"
          />
        </svg>

        {/* Top-center Live Animated Chibi Gamer Cat with Sunglasses, Headset, Bandana & Paws */}
        <svg
          viewBox="0 0 92 54"
          className={`anim-cat-head pointer-events-none absolute left-1/2 z-20 ${
            compact ? '-top-6 h-7 w-auto' : '-top-9.5 h-11 w-auto'
          }`}
          aria-hidden="true"
        >
          <defs>
            <clipPath id="cat-lens-clip">
              <rect x="29" y="23" width="13" height="8.5" rx="2.5" />
              <rect x="46" y="23" width="13" height="8.5" rx="2.5" />
            </clipPath>
          </defs>

          {/* Bandana ribbons fluttering right */}
          <path d="M58 34 L73 30 L67 36 Z" fill="#334155" stroke="#1E293B" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M58 36 L71 39 L64 42 Z" fill="#475569" stroke="#1E293B" strokeWidth="1.6" strokeLinejoin="round" />

          {/* Headset band */}
          <path d="M21 29 C21 8, 67 8, 67 29" fill="none" stroke="#1E293B" strokeWidth="6" strokeLinecap="round" />
          <path d="M23 28 C23 11, 65 11, 65 28" fill="none" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />

          {/* Grey-striped cat ears */}
          <polygon points="26,22 29,8 38,16" fill="#E2E8F0" stroke="#1E293B" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="62,22 59,8 50,16" fill="#E2E8F0" stroke="#1E293B" strokeWidth="2" strokeLinejoin="round" />

          {/* Cat head */}
          <ellipse cx="44" cy="29" rx="17" ry="13.5" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2.2" />
          {/* Cute grey forehead patch & stripes */}
          <path d="M36 16 Q44 13 52 16 L49 21 Q44 19 39 21 Z" fill="#94A3B8" />

          {/* Headset Earcups */}
          <rect x="17" y="22" width="9" height="14" rx="4.5" fill="#334155" stroke="#1E293B" strokeWidth="2" />
          <rect x="19" y="25" width="3.5" height="8" rx="1.5" fill="#38BDF8" />
          <rect x="62" y="22" width="9" height="14" rx="4.5" fill="#334155" stroke="#1E293B" strokeWidth="2" />
          <rect x="65.5" y="25" width="3.5" height="8" rx="1.5" fill="#38BDF8" />

          {/* Cool Black Sunglasses */}
          <rect x="29" y="23" width="13" height="8.5" rx="2.5" fill="#0F172A" stroke="#020617" strokeWidth="1" />
          <rect x="46" y="23" width="13" height="8.5" rx="2.5" fill="#0F172A" stroke="#020617" strokeWidth="1" />
          <line x1="42" y1="26" x2="46" y2="26" stroke="#0F172A" strokeWidth="2.4" />

          {/* Animated Lens Glint */}
          <g clipPath="url(#cat-lens-clip)">
            <rect
              x="29"
              y="21"
              width="5"
              height="14"
              transform="skewX(-22)"
              fill="rgba(255,255,255,0.75)"
              className="anim-cat-glint"
            />
          </g>

          {/* Cute :3 Mouth */}
          <path d="M40.5 34.5 Q42.5 37 44 34.5 Q45.5 37 47.5 34.5" fill="none" stroke="#1E293B" strokeWidth="1.7" strokeLinecap="round" />

          {/* White resting paws */}
          <ellipse cx="32" cy="44" rx="5.2" ry="3.6" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2" />
          <ellipse cx="56" cy="44" rx="5.2" ry="3.6" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2" />
        </svg>

        {/* Top-right Gaming Mouse + Cable */}
        <svg
          viewBox="0 0 42 28"
          className={`pointer-events-none absolute right-2 z-20 ${
            compact ? '-top-3.5 h-5 w-7' : '-top-5 h-6.5 w-9'
          }`}
          aria-hidden="true"
        >
          <path d="M8 16 C4 19, 3 24, 9 25" fill="none" stroke="#1E293B" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="22" cy="14" rx="13" ry="8" fill="#334155" stroke="#0F172A" strokeWidth="2" />
          <line x1="22" y1="6.5" x2="22" y2="15" stroke="#38BDF8" strokeWidth="1.6" />
          <rect x="20" y="9" width="4" height="4.5" rx="1.5" fill="#38BDF8" className="anim-mech-core" />
        </svg>

        {/* Bottom-left Animated Wagging Cat Tail */}
        <svg
          viewBox="0 0 30 26"
          className={`anim-cat-tail pointer-events-none absolute z-20 ${
            compact ? '-bottom-2 -left-2 h-5 w-6' : '-bottom-2.5 -left-2.5 h-7 w-8'
          }`}
          aria-hidden="true"
        >
          <path
            d="M24 16 C15 24, 4 21, 6 12 C7.5 7, 13 8.5, 13 13"
            fill="none"
            stroke="#1E293B"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M24 16 C15 24, 4 21, 6 12 C7.5 7, 13 8.5, 13 13"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.8"
            strokeLinecap="round"
          />
        </svg>

        {/* Sci-fi Gamer Cat Frame */}
        <div
          className={`msg-theme-gamer_cat relative z-10 ${
            compact ? 'p-1.5 text-[11px]' : 'p-2.5 text-sm'
          }`}
        >
          <span className="pointer-events-none absolute top-2 -left-1 h-4 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]" />
          <span className="pointer-events-none absolute top-2 -right-1 h-4 w-1.5 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]" />

          <div
            className={`relative overflow-hidden rounded-xl border border-sky-300/90 bg-gradient-to-br from-[#EAF4FF] via-[#F2F8FF] to-[#DFEEFF] text-slate-900 shadow-inner ${
              compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2'
            }`}
          >
            {/* Pastel Blue Paw Watermark */}
            <svg
              viewBox="0 0 32 32"
              className="pointer-events-none absolute right-2 bottom-1 h-5 w-5 opacity-25"
              aria-hidden="true"
            >
              <circle cx="9" cy="11" r="2.6" fill="#0284C7" />
              <circle cx="16" cy="8" r="2.6" fill="#0284C7" />
              <circle cx="23" cy="11" r="2.6" fill="#0284C7" />
              <ellipse cx="16" cy="20" rx="6" ry="4.8" fill="#0284C7" />
            </svg>
            <div className="relative z-10">{children}</div>
          </div>
        </div>
      </div>
    );
  }

  // theme === 'level_up' (3.99 AZN — Animated!)
  return (
    <div
      className={`relative isolate overflow-visible ${
        compact ? 'mt-3.5 ml-2.5 mr-1.5 mb-2' : 'mt-5 ml-5 mr-3 mb-3'
      }`}
    >
      {/* Top-right Animated Winged "LVL UP" Purple Shield */}
      <svg
        viewBox="0 0 80 48"
        className={`anim-lvlup-badge pointer-events-none absolute -right-2.5 z-20 ${
          compact ? '-top-3.5 h-6 w-auto' : '-top-5.5 h-9 w-auto'
        } drop-shadow-[0_3px_8px_rgba(124,58,237,0.48)]`}
        aria-hidden="true"
      >
        {/* Fluttering Left Angel Wing */}
        <path
          d="M25 18 L5 7 L11 16 L6 22 L15 25 L10 30 L26 28 Z"
          fill="#F8FAFC"
          stroke="#475569"
          strokeWidth="1.7"
          strokeLinejoin="round"
          className="anim-wing-l"
        />
        {/* Fluttering Right Angel Wing */}
        <path
          d="M55 18 L75 7 L69 16 L74 22 L65 25 L70 30 L54 28 Z"
          fill="#F8FAFC"
          stroke="#475569"
          strokeWidth="1.7"
          strokeLinejoin="round"
          className="anim-wing-r"
        />
        {/* Beveled Purple Shield */}
        <path
          d="M24 6 H56 V25 C56 35 40 42 40 42 C40 42 24 35 24 25 Z"
          fill="#7C3AED"
          stroke="#E2E8F0"
          strokeWidth="2.4"
        />
        <path
          d="M27 9 H53 V24 C53 32 40 38 40 38 C40 38 27 32 27 24 Z"
          fill="#6D28D9"
        />
        <text
          x="40"
          y="20.5"
          textAnchor="middle"
          fill="#FDE047"
          fontSize="10"
          fontWeight="900"
          fontFamily="sans-serif"
        >
          LVL
        </text>
        <text
          x="40"
          y="31.5"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="10"
          fontWeight="900"
          fontFamily="sans-serif"
        >
          UP
        </text>
      </svg>

      {/* Bottom-left Animated Chibi Dragon with Neon-Green Headphones */}
      <svg
        viewBox="0 0 58 58"
        className={`anim-dragon-idle pointer-events-none absolute -bottom-2 z-20 ${
          compact ? '-left-3.5 h-8 w-8' : '-left-5.5 h-12 w-12'
        } drop-shadow-md`}
        aria-hidden="true"
      >
        {/* Little dragon wing */}
        <polygon points="12,30 2,17 16,23" fill="#475569" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Dragon body & mint belly */}
        <ellipse cx="28" cy="42" rx="12" ry="11" fill="#525B7A" stroke="#0F172A" strokeWidth="2.1" />
        <ellipse cx="29" cy="43" rx="7" ry="7.5" fill="#6EE7B7" />
        {/* Cute feet */}
        <ellipse cx="21" cy="51.5" rx="4.5" ry="2.8" fill="#475569" stroke="#0F172A" strokeWidth="1.7" />
        <ellipse cx="35" cy="51.5" rx="4.5" ry="2.8" fill="#475569" stroke="#0F172A" strokeWidth="1.7" />
        {/* Head */}
        <ellipse cx="28" cy="24" rx="12.5" ry="10.5" fill="#525B7A" stroke="#0F172A" strokeWidth="2.1" />
        {/* Horns */}
        <polygon points="19,15 15,5 24,13" fill="#94A3B8" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
        <polygon points="37,15 41,5 32,13" fill="#94A3B8" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
        {/* Green Headphones */}
        <path d="M15.5 23 C15.5 10, 40.5 10, 40.5 23" fill="none" stroke="#1E293B" strokeWidth="3.8" />
        <rect x="11" y="19" width="6.5" height="10" rx="3" fill="#22C55E" stroke="#0F172A" strokeWidth="1.7" className="anim-mech-core" />
        <rect x="38.5" y="19" width="6.5" height="10" rx="3" fill="#22C55E" stroke="#0F172A" strokeWidth="1.7" className="anim-mech-core" />
        {/* Cute Dragon Eyes */}
        <circle cx="24" cy="25" r="2.4" fill="#0F172A" />
        <circle cx="32" cy="25" r="2.4" fill="#0F172A" />
        <circle cx="24.7" cy="24.3" r="0.9" fill="#6EE7B7" />
        <circle cx="32.7" cy="24.3" r="0.9" fill="#6EE7B7" />
      </svg>

      {/* Twinkling Emerald 4-Point Sparkles */}
      <svg
        viewBox="0 0 20 20"
        className="anim-sparkle pointer-events-none absolute -top-2.5 -left-2 z-20 h-4 w-4 text-emerald-400"
        aria-hidden="true"
      >
        <path d="M10 0 L12.5 7.5 L20 10 L12.5 12.5 L10 20 L7.5 12.5 L0 10 L7.5 7.5 Z" fill="currentColor" />
      </svg>
      <svg
        viewBox="0 0 20 20"
        style={{ animationDelay: '0.9s' }}
        className="anim-sparkle pointer-events-none absolute -right-2 -bottom-2 z-20 h-3.5 w-3.5 text-emerald-400"
        aria-hidden="true"
      >
        <path d="M10 0 L12.5 7.5 L20 10 L12.5 12.5 L10 20 L7.5 12.5 L0 10 L7.5 7.5 Z" fill="currentColor" />
      </svg>

      {/* Level Up Frame */}
      <div
        className={`msg-theme-level_up relative z-10 ${
          compact ? 'p-1.5 text-[11px]' : 'p-2.5 text-sm'
        }`}
      >
        <div
          className={`rounded-xl border border-emerald-300/80 bg-gradient-to-br from-[#F2F6FB] via-[#F7FAFE] to-[#EDE9FE] text-slate-900 shadow-inner ${
            compact ? 'pl-5 pr-2 py-1.5' : 'pl-7 pr-3.5 py-2'
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

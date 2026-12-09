import React, { useId } from 'react';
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

const DELUXE_LIVE_BORDER_SET = new Set<string>([
  'arcade_pixel_live',
  'gamepad_pro_live',
  'cyber_mech_live',
  'gamer_cat_live',
  'rgb_neon_live',
  'level_up_live',
]);

const DELUXE_MARGIN: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string> = {
  xs: 'm-1',
  sm: 'm-1.5',
  md: 'm-2',
  lg: 'm-2.5',
  xl: 'm-4',
};

export function AvatarBorderFrame({
  borderId,
  size = 'md',
  children,
}: AvatarBorderFrameProps) {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  if (!borderId || borderId === 'none') {
    return <>{children}</>;
  }

  // Full-frame animated 11.99 AZN replicas (exact match to attached reference sheet)
  if (DELUXE_LIVE_BORDER_SET.has(borderId)) {
    return (
      <div
        className={`relative inline-flex shrink-0 overflow-visible select-none ${DELUXE_MARGIN[size]}`}
      >
        <div className="relative z-10 overflow-hidden rounded-[0.65rem] bg-slate-900/15">
          {children}
        </div>

        <svg
          viewBox="-24 -28 148 148"
          style={{ left: '-24%', top: '-28%', width: '148%', height: '148%' }}
          className="pointer-events-none absolute z-20 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`px-body-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#A855F7" />
              <stop offset="50%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#4F46E5" />
            </linearGradient>
            <linearGradient id={`pad-body-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B4559" />
              <stop offset="55%" stopColor="#262F40" />
              <stop offset="100%" stopColor="#1B2230" />
            </linearGradient>
            <linearGradient id={`mech-armor-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="48%" stopColor="#475569" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
            <linearGradient id={`cat-frame-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#A855F7" />
            </linearGradient>
            <linearGradient id={`rgb-tube-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="28%" stopColor="#818CF8" />
              <stop offset="56%" stopColor="#EC4899" />
              <stop offset="82%" stopColor="#FB923C" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
            <linearGradient id={`lvl-stone-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#5B5E76" />
              <stop offset="50%" stopColor="#3F4258" />
              <stop offset="100%" stopColor="#2B2E40" />
            </linearGradient>
            <linearGradient id={`lvl-gold-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id={`lvl-dragon-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="55%" stopColor="#1E293B" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>

          {/* 1. RETRO PIXEL (CANLI) — 11.99 AZN */}
          {borderId === 'arcade_pixel_live' && (
            <g shapeRendering="crispEdges">
              {/* Outer Arcade Pixel Housing with open center [3..97, 3..97] */}
              <path
                fillRule="evenodd"
                d="M -10 -14 H 110 V -8 H 113 V 107 H 107 V 113 H -7 V 107 H -13 V -8 H -10 Z M 3 3 V 97 H 97 V 3 Z"
                fill={`url(#px-body-${uid})`}
                stroke="#1E1B4B"
                strokeWidth="3"
              />
              {/* Inner Cyan & Indigo Pixel Bevel */}
              <rect
                x="1"
                y="1"
                width="98"
                height="98"
                fill="none"
                stroke="#93C5FD"
                strokeWidth="2.5"
              />
              <rect
                x="-6"
                y="-5"
                width="112"
                height="110"
                fill="none"
                stroke="#6366F1"
                strokeWidth="2"
              />

              {/* Top Console Control Deck */}
              <rect x="-8" y="-15" width="116" height="14" fill="#818CF8" stroke="#1E1B4B" strokeWidth="2.2" />
              <rect x="-4" y="-12" width="108" height="4" fill="#C4B5FD" />

              {/* Animated Joystick (Top-Left) */}
              <rect x="3" y="-11" width="14" height="5" fill="#1E1B4B" />
              <g className="live-border-joy">
                <rect x="8.5" y="-21" width="3" height="11" fill="#CBD5E1" stroke="#1E1B4B" strokeWidth="1" />
                <circle cx="10" cy="-23" r="4.6" fill="#EF4444" stroke="#1E1B4B" strokeWidth="1.6" />
                <rect x="8" y="-25.5" width="2" height="2" fill="#FCA5A5" />
              </g>

              {/* 3 Arcade Console Buttons (Blue, Yellow, Red) */}
              <rect x="23" y="-10" width="7" height="5" fill="#3B82F6" stroke="#1E1B4B" strokeWidth="1.2" className="live-border-btn-1" />
              <rect x="32" y="-10" width="7" height="5" fill="#FACC15" stroke="#1E1B4B" strokeWidth="1.2" className="live-border-btn-2" />
              <rect x="41" y="-10" width="7" height="5" fill="#EF4444" stroke="#1E1B4B" strokeWidth="1.2" className="live-border-btn-3" />

              {/* 4 Pixel Hearts Top-Right (3 glowing pink/red + 1 dark) */}
              {[
                { x: 56, fill: '#F43F5E', cls: 'live-border-btn-1' },
                { x: 70, fill: '#F43F5E', cls: 'live-border-btn-2' },
                { x: 84, fill: '#F43F5E', cls: 'live-border-btn-3' },
                { x: 98, fill: '#4338CA', cls: '' },
              ].map((h, i) => (
                <g key={i} transform={`translate(${h.x}, -14)`} className={h.cls}>
                  <path
                    d="M 1 2 H 4 V 1 H 6 V 2 H 7 V 1 H 9 V 2 H 11 V 5 H 9 V 7 H 7 V 9 H 5 V 7 H 3 V 5 H 1 Z"
                    fill={h.fill}
                    stroke="#1E1B4B"
                    strokeWidth="1.4"
                  />
                  {h.fill === '#F43F5E' && <rect x="2.5" y="2.5" width="2" height="2" fill="#FDA4AF" />}
                </g>
              ))}

              {/* Floating Pixel Stars (Left & Right) */}
              <g transform="translate(-21, 56)" className="avatar-accent-sparkle">
                <path
                  d="M 7 0 L 9 5 L 14 5 L 10 8.5 L 11.5 14 L 7 10.5 L 2.5 14 L 4 8.5 L 0 5 L 5 5 Z"
                  fill="#FACC15"
                  stroke="#1E1B4B"
                  strokeWidth="1.4"
                />
              </g>
              <g transform="translate(106, 15)" className="avatar-accent-sparkle">
                <path
                  d="M 7 0 L 9 5 L 14 5 L 10 8.5 L 11.5 14 L 7 10.5 L 2.5 14 L 4 8.5 L 0 5 L 5 5 Z"
                  fill="#FACC15"
                  stroke="#1E1B4B"
                  strokeWidth="1.4"
                />
              </g>
              {/* Pixel Spark Dots */}
              <rect x="-17" y="18" width="4" height="4" fill="#FACC15" className="live-border-btn-1" />
              <rect x="-15" y="34" width="3" height="3" fill="#EC4899" className="live-border-btn-2" />
              <rect x="114" y="42" width="4" height="4" fill="#38BDF8" className="live-border-btn-3" />
              <rect x="115" y="72" width="4" height="4" fill="#FACC15" className="live-border-btn-4" />

              {/* Bottom Arcade Trim & LED Indicator Bars */}
              <rect x="-4" y="103" width="4" height="4" fill="#312E81" />
              <rect x="100" y="103" width="4" height="4" fill="#312E81" />
              <rect x="70" y="103" width="8" height="4" fill="#FACC15" className="live-border-btn-1" />
              <rect x="81" y="103" width="8" height="4" fill="#38BDF8" className="live-border-btn-2" />
              <rect x="92" y="103" width="8" height="4" fill="#F43F5E" className="live-border-btn-3" />
            </g>
          )}

          {/* 2. CONTROLLER (CANLI) — 11.99 AZN */}
          {borderId === 'gamepad_pro_live' && (
            <g>
              {/* Gamepad Frame Housing with open center */}
              <path
                fillRule="evenodd"
                d="M -6 -10 C 6 -13 94 -13 106 -10 C 115 -8 120 4 120 20 L 122 82 C 122 102 110 116 96 114 C 86 112 80 107 70 107 H 30 C 20 107 14 112 4 114 C -10 116 -22 102 -22 82 L -20 20 C -20 4 -15 -8 -6 -10 Z M 4 4 V 96 H 96 V 4 Z"
                fill={`url(#pad-body-${uid})`}
                stroke="#0F172A"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* Glowing Inner Cyan & Amber Rim */}
              <rect
                x="2"
                y="2"
                width="96"
                height="96"
                rx="9"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.2"
                className="avatar-accent-pulse"
              />
              {/* Side Cyan & Amber LED Accent Strips */}
              <line x1="-14" y1="30" x2="-14" y2="52" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" className="live-border-btn-1" />
              <line x1="-14" y1="56" x2="-14" y2="66" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" className="live-border-btn-2" />
              <line x1="114" y1="30" x2="114" y2="52" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" className="live-border-btn-3" />
              <line x1="114" y1="56" x2="114" y2="66" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" className="live-border-btn-4" />

              {/* Top-Left Analog Stick */}
              <circle cx="-8" cy="11" r="8.5" fill="#0F172A" stroke="#64748B" strokeWidth="1.6" />
              <circle cx="-8" cy="11" r="5.2" fill="#334155" stroke="#475569" strokeWidth="1" />

              {/* Bottom-Left D-Pad */}
              <path
                d="M -11 72 H -5 V 79 H 2 V 85 H -5 V 92 H -11 V 85 H -18 V 79 H -11 Z"
                fill="#475569"
                stroke="#0F172A"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />

              {/* Top-Right 4 Glowing ABXY Buttons */}
              <circle cx="108" cy="4" r="3.4" fill="#FACC15" stroke="#0F172A" strokeWidth="1.1" className="live-border-btn-1" />
              <circle cx="115" cy="11" r="3.4" fill="#EF4444" stroke="#0F172A" strokeWidth="1.1" className="live-border-btn-2" />
              <circle cx="101" cy="11" r="3.4" fill="#3B82F6" stroke="#0F172A" strokeWidth="1.1" className="live-border-btn-3" />
              <circle cx="108" cy="18" r="3.4" fill="#22C55E" stroke="#0F172A" strokeWidth="1.1" className="live-border-btn-4" />

              {/* Bottom-Right Analog Stick */}
              <circle cx="108" cy="84" r="8.5" fill="#0F172A" stroke="#64748B" strokeWidth="1.6" />
              <circle cx="108" cy="84" r="5.2" fill="#334155" stroke="#475569" strokeWidth="1" />

              {/* Top Gaming Headset Arch & RGB Earcups */}
              <g className="avatar-accent-float">
                <path
                  d="M 28 -10 C 28 -27 72 -27 72 -10"
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />
                <path
                  d="M 33 -13 C 35 -25 65 -25 67 -13"
                  fill="none"
                  stroke="#64748B"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Left Earcup */}
                <rect x="20" y="-14" width="11" height="17" rx="4.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.6" />
                <line x1="25.5" y1="-10.5" x2="25.5" y2="0" stroke="#22D3EE" strokeWidth="2.4" strokeLinecap="round" className="live-border-btn-1" />
                {/* Right Earcup */}
                <rect x="69" y="-14" width="11" height="17" rx="4.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.6" />
                <line x1="74.5" y1="-10.5" x2="74.5" y2="0" stroke="#EC4899" strokeWidth="2.4" strokeLinecap="round" className="live-border-btn-3" />
              </g>
            </g>
          )}

          {/* 3. CYBER MECH (CANLI) — 11.99 AZN */}
          {borderId === 'cyber_mech_live' && (
            <g>
              {/* Twin Top Corner Antennas */}
              <g className="avatar-accent-pulse">
                <path d="M 4 -8 L -11 -24 L -6 -24 L 11 -10 Z" fill="#64748B" stroke="#0F172A" strokeWidth="1.6" />
                <circle cx="-9.5" cy="-22.5" r="2.6" fill="#34D399" />
                <path d="M 96 -8 L 111 -24 L 106 -24 L 89 -10 Z" fill="#64748B" stroke="#0F172A" strokeWidth="1.6" />
                <circle cx="109.5" cy="-22.5" r="2.6" fill="#34D399" />
              </g>

              {/* Octagonal Chamfered Titanium Armor Frame */}
              <path
                fillRule="evenodd"
                d="M 10 -14 H 90 L 114 10 V 90 L 90 114 H 10 L -14 90 V 10 Z M 3 3 V 97 H 97 V 3 Z"
                fill={`url(#mech-armor-${uid})`}
                stroke="#0F172A"
                strokeWidth="3"
                strokeLinejoin="round"
              />

              {/* Segmented Armored Plates & Bolts */}
              <path d="M 22 -14 L 26 -4 H 74 L 78 -14" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
              <path d="M 22 114 L 26 104 H 74 L 78 114" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
              <path d="M -14 22 L -4 26 V 74 L -14 78" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />
              <path d="M 114 22 L 104 26 V 74 L 114 78" fill="#334155" stroke="#0F172A" strokeWidth="1.4" />

              {/* Glowing Emerald Energy Core Frame & Vent Strips */}
              <rect
                x="1.5"
                y="1.5"
                width="97"
                height="97"
                rx="6"
                fill="none"
                stroke="#34D399"
                strokeWidth="2.8"
                className="avatar-accent-pulse"
              />
              {/* Corner & Side Glowing Emerald Vents */}
              <line x1="28" y1="-8" x2="46" y2="-8" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" className="live-border-btn-1" />
              <line x1="54" y1="-8" x2="72" y2="-8" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" className="live-border-btn-2" />
              <line x1="28" y1="108" x2="46" y2="108" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" className="live-border-btn-3" />
              <line x1="54" y1="108" x2="72" y2="108" stroke="#6EE7B7" strokeWidth="2.8" strokeLinecap="round" className="live-border-btn-4" />
              <line x1="-8" y1="30" x2="-8" y2="70" stroke="#34D399" strokeWidth="3" strokeLinecap="round" className="live-border-btn-1" />
              <line x1="108" y1="30" x2="108" y2="70" stroke="#34D399" strokeWidth="3" strokeLinecap="round" className="live-border-btn-3" />

              {/* Metallic Corner Rivets */}
              <circle cx="8" cy="-8" r="2" fill="#CBD5E1" />
              <circle cx="92" cy="-8" r="2" fill="#CBD5E1" />
              <circle cx="8" cy="108" r="2" fill="#CBD5E1" />
              <circle cx="92" cy="108" r="2" fill="#CBD5E1" />
            </g>
          )}

          {/* 4. GAMER CAT (CANLI) — 11.99 AZN */}
          {borderId === 'gamer_cat_live' && (
            <g>
              {/* Cat-Ear Tech Frame Outer Bezel */}
              <path
                fillRule="evenodd"
                d="M -12 -10 L 6 -20 L 22 -10 H 78 L 94 -20 L 112 -10 V 104 C 112 110 107 114 100 114 H 0 C -7 114 -12 110 -12 104 Z M 3 3 V 97 H 97 V 3 Z"
                fill="#1E293B"
                stroke={`url(#cat-frame-${uid})`}
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* Inner Cyan Neon Hairline */}
              <rect x="2" y="2" width="96" height="96" rx="8" fill="none" stroke="#38BDF8" strokeWidth="2" />

              {/* Top-Right Ear Cyan Paw Diamond */}
              <polygon points="94,-11 101,-5 94,1 87,-5" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.2" />
              <circle cx="94" cy="-4.5" r="1.7" fill="#38BDF8" />

              {/* Animated Equalizer Sound Waves (Left, Right, Bottom) */}
              <g stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" fill="none">
                <polyline points="-18,48 -13,48 -11,38 -9,58 -7,42 -5,52 -2,48" className="live-border-eq" />
                <polyline points="102,48 106,48 108,39 110,58 112,41 114,52 118,48" className="live-border-eq" />
                <polyline points="30,107 40,107 44,101 48,113 52,102 56,112 60,107 70,107" stroke="#A855F7" className="live-border-eq" />
              </g>

              {/* Cute Sunglasses Gamer Cat Mascot (Top Center) */}
              <g className="live-border-cat">
                {/* Cat Headset Band */}
                <path d="M 33 -10 C 33 -26 67 -26 67 -10" fill="none" stroke="#1E1B4B" strokeWidth="4.8" />
                <rect x="28.5" y="-12" width="6.5" height="11" rx="3" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.2" />
                <rect x="65" y="-12" width="6.5" height="11" rx="3" fill="#38BDF8" stroke="#0F172A" strokeWidth="1.2" />

                {/* Cat Ears & Head */}
                <polygon points="37,-15 39,-25 46,-17" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.4" />
                <polygon points="63,-15 61,-25 54,-17" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.4" />
                <ellipse cx="50" cy="-10" rx="14" ry="11" fill="#F8FAFC" stroke="#0F172A" strokeWidth="1.5" />

                {/* Dark Cool Gaming Sunglasses */}
                <path
                  d="M 38.5 -13 H 48.5 L 47 -6.5 H 39.5 Z M 51.5 -13 H 61.5 L 60.5 -6.5 H 53 Z"
                  fill="#0F172A"
                  stroke="#38BDF8"
                  strokeWidth="1"
                />
                <line x1="40.5" y1="-11" x2="45" y2="-8" stroke="#7DD3FC" strokeWidth="1.2" />
                <line x1="53.5" y1="-11" x2="58" y2="-8" stroke="#7DD3FC" strokeWidth="1.2" />

                {/* Cute Whiskers & Nose + Blue Bandana */}
                <path d="M 48.5 -5 L 51.5 -5 L 50 -3.2 Z" fill="#F472B6" />
                <path d="M 41 0 Q 50 7 59 0 L 54 6 L 50 8 L 46 6 Z" fill="#6366F1" stroke="#0F172A" strokeWidth="1.1" />
                <path d="M 65 -2 Q 61 1 56 0" fill="none" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
              </g>

              {/* Bottom-Left & Bottom-Right Glowing Paw Print Medallions */}
              {[
                { cx: 1, cy: 103, cls: 'live-border-btn-1' },
                { cx: 99, cy: 103, cls: 'live-border-btn-3' },
              ].map((p, idx) => (
                <g key={idx} className={p.cls}>
                  <circle cx={p.cx} cy={p.cy} r="10.5" fill="#1E1B4B" stroke="#38BDF8" strokeWidth="1.8" />
                  <ellipse cx={p.cx} cy={p.cy + 2.5} rx="3.8" ry="3" fill="#A855F7" />
                  <circle cx={p.cx - 4} cy={p.cy - 2} r="1.5" fill="#38BDF8" />
                  <circle cx={p.cx} cy={p.cy - 3.6} r="1.5" fill="#38BDF8" />
                  <circle cx={p.cx + 4} cy={p.cy - 2} r="1.5" fill="#38BDF8" />
                </g>
              ))}
            </g>
          )}

          {/* 5. RGB NEON (CANLI) — 11.99 AZN */}
          {borderId === 'rgb_neon_live' && (
            <g>
              {/* Dark Sleek Tech Housing */}
              <path
                fillRule="evenodd"
                d="M 4 -12 H 96 C 107 -12 114 -5 114 6 V 94 C 114 105 107 112 96 112 H 4 C -7 112 -14 105 -14 94 V 6 C -14 -5 -7 -12 4 -12 Z M 4 4 V 96 H 96 V 4 Z"
                fill="#181826"
                stroke="#090910"
                strokeWidth="2"
              />

              {/* Animated Rainbow RGB Neon Outer & Inner Tubes */}
              <g className="live-border-hue">
                <rect
                  x="-11"
                  y="-9"
                  width="122"
                  height="118"
                  rx="16"
                  fill="none"
                  stroke={`url(#rgb-tube-${uid})`}
                  strokeWidth="4.2"
                />
                <rect
                  x="2"
                  y="2"
                  width="96"
                  height="96"
                  rx="9"
                  fill="none"
                  stroke={`url(#rgb-tube-${uid})`}
                  strokeWidth="2.4"
                />
                {/* Side Diagonal LED Circuit Slits */}
                <line x1="-8" y1="32" x2="-4" y2="38" stroke="#22D3EE" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="-8" y1="58" x2="-4" y2="64" stroke="#EC4899" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="104" y1="38" x2="108" y2="32" stroke="#EC4899" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="104" y1="64" x2="108" y2="58" stroke="#FB923C" strokeWidth="2.2" strokeLinecap="round" />
              </g>

              {/* Top-Left Glowing Neon Controller Badge */}
              <g transform="translate(-7, -8)" className="live-border-btn-1">
                <rect x="0" y="0" width="22" height="14" rx="6" fill="#0F172A" stroke="#22D3EE" strokeWidth="2" />
                <path d="M 6 4 V 10 M 3 7 H 9" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="15" cy="5.5" r="1.3" fill="#EC4899" />
                <circle cx="17.5" cy="8" r="1.3" fill="#FACC15" />
              </g>

              {/* Top-Right Glowing Lightning Bolt */}
              <g transform="translate(94, -12)" className="live-border-btn-2">
                <polygon
                  points="10,0 2,11 8,11 6,20 16,8 10,8"
                  fill="#FACC15"
                  stroke="#F43F5E"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </g>

              {/* Bottom-Left Amber Star */}
              <g transform="translate(-8, 92)" className="avatar-accent-sparkle">
                <polygon
                  points="10,0 13,6.5 20,7.5 14.8,12 16.2,19 10,15.5 3.8,19 5.2,12 0,7.5 7,6.5"
                  fill="#F59E0B"
                  stroke="#FEF08A"
                  strokeWidth="1.3"
                />
              </g>

              {/* Bottom-Right Cyan Star */}
              <g transform="translate(88, 92)" className="avatar-accent-sparkle">
                <polygon
                  points="10,0 13,6.5 20,7.5 14.8,12 16.2,19 10,15.5 3.8,19 5.2,12 0,7.5 7,6.5"
                  fill="#22D3EE"
                  stroke="#A5F3FC"
                  strokeWidth="1.3"
                />
              </g>
            </g>
          )}

          {/* 6. LEVEL UP (CANLI) — 11.99 AZN */}
          {borderId === 'level_up_live' && (
            <g>
              {/* Ornate Fantasy Stone & Gold RPG Frame */}
              <path
                fillRule="evenodd"
                d="M -6 -10 H 106 L 112 -4 V 104 L 106 110 H -6 L -12 104 V -4 Z M 3 3 V 97 H 97 V 3 Z"
                fill={`url(#lvl-stone-${uid})`}
                stroke="#1E1B4B"
                strokeWidth="2.6"
              />
              {/* Gold Outer & Inner Rim Trim */}
              <rect x="-10" y="-8" width="120" height="116" rx="4" fill="none" stroke={`url(#lvl-gold-${uid})`} strokeWidth="2.2" />
              <rect x="2" y="2" width="96" height="96" rx="6" fill="none" stroke="#34D399" strokeWidth="1.8" className="avatar-accent-pulse" />

              {/* Swirling Emerald Magic Vines & Sparks */}
              <path
                d="M -14 82 C -20 96 -6 114 20 112 M 114 78 C 122 96 106 114 80 112"
                fill="none"
                stroke="#34D399"
                strokeWidth="3"
                strokeLinecap="round"
                className="avatar-accent-pulse"
              />
              <circle cx="-15" cy="64" r="2.2" fill="#6EE7B7" className="live-border-btn-1" />
              <circle cx="115" cy="56" r="2.2" fill="#6EE7B7" className="live-border-btn-2" />
              <circle cx="112" cy="86" r="2.6" fill="#A7F3D0" className="live-border-btn-3" />
              <circle cx="-13" cy="96" r="2.4" fill="#A7F3D0" className="live-border-btn-4" />

              {/* Ornate Bottom Center Golden Winged Diamond Gem Clasp */}
              <g transform="translate(32, 97)">
                <path d="M 0 11 L 10 3 L 26 3 L 36 11 L 26 17 L 10 17 Z" fill={`url(#lvl-gold-${uid})`} stroke="#451A03" strokeWidth="1.4" />
                <polygon points="18,2 24,10 18,18 12,10" fill="#A855F7" stroke="#FEF08A" strokeWidth="1.3" />
              </g>

              {/* Top-Right Golden-Winged Purple "LVL UP" Shield */}
              <g transform="translate(76, -24)" className="live-border-shield">
                {/* Left & Right Golden Wings */}
                <path d="M 4 12 L -7 4 L -3 14 L -6 19 L 4 18 Z" fill={`url(#lvl-gold-${uid})`} stroke="#78350F" strokeWidth="1" />
                <path d="M 32 12 L 43 4 L 39 14 L 42 19 L 32 18 Z" fill={`url(#lvl-gold-${uid})`} stroke="#78350F" strokeWidth="1" />
                {/* Purple Hex Shield */}
                <path
                  d="M 4 5 L 18 0 L 32 5 V 18 L 18 27 L 4 18 Z"
                  fill="#6D28D9"
                  stroke={`url(#lvl-gold-${uid})`}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                <text
                  x="18"
                  y="12.5"
                  textAnchor="middle"
                  fill="#FEF08A"
                  fontSize="7.8"
                  fontWeight="900"
                  fontFamily="sans-serif"
                >
                  LVL
                </text>
                <text
                  x="18"
                  y="20.5"
                  textAnchor="middle"
                  fill="#FDE047"
                  fontSize="7.8"
                  fontWeight="900"
                  fontFamily="sans-serif"
                >
                  UP
                </text>
              </g>

              {/* Top-Left Winged Emerald Dragon */}
              <g transform="translate(-23, -24)">
                {/* Flapping Dragon Wings */}
                <g className="live-border-wing">
                  <path
                    d="M 18 18 L 1 4 L 4 15 L 0 21 L 12 24 Z"
                    fill="#334155"
                    stroke="#34D399"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M 22 14 L 18 1 L 26 9 L 30 3 L 28 15 Z"
                    fill="#1E293B"
                    stroke="#34D399"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />
                </g>
                {/* Curled Dragon Tail & Body Hugging Left Corner */}
                <path
                  d="M 14 24 C 6 38 6 56 14 68 C 10 60 11 46 18 34 Z"
                  fill={`url(#lvl-dragon-${uid})`}
                  stroke="#0F172A"
                  strokeWidth="1.4"
                />
                {/* Dragon Head & Snout */}
                <path
                  d="M 14 20 C 16 11 26 8 34 11 L 42 13 L 36 19 L 28 21 L 24 30 L 14 28 Z"
                  fill={`url(#lvl-dragon-${uid})`}
                  stroke="#0F172A"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                {/* Horns & Glowing Emerald Eye */}
                <path d="M 22 11 L 18 4 M 27 10 L 25 4" stroke="#6EE7B7" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="31" cy="14" r="1.8" fill="#4ADE80" />
                <path d="M 17 24 L 22 24 M 16 28 L 21 28" stroke="#34D399" strokeWidth="1.4" strokeLinecap="round" />
              </g>
            </g>
          )}
        </svg>
      </div>
    );
  }

  // Previous 6 compact borders (5.99 AZN / 8.99 AZN — preserved as requested)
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

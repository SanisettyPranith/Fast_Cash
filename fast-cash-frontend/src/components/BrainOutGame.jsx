import React, { useEffect, useRef, useState } from 'react';

// ============================================================================
// Creative SVG Illustration & Puzzle Engine for Brain Out (15 Easy, 15 Med, 15 Hard)
// Mechanics supported:
//  - drag_to_target: drag the right item onto a target zone (decoys bounce back)
//  - drag_away: drag a blocking object off a target zone to reveal/trigger it
//  - multi_tap: tap a specific object N times to crack/pump/shake/scrub it
//  - sequence: perform step 1 (e.g. tap/open/uncover) then step 2 (drag item or tap)
//  - multi_toggle: toggle switches / valves / lamps to satisfy a rule
// ============================================================================

const VIEW_W = 400;
const VIEW_H = 230;

// Reusable crisp vector icon/object artwork inside SVG <g> centered around (0, 0)
function SceneObjectArt({ kind, state = {} }) {
  switch (kind) {
    case 'tent':
      return (
        <g>
          <polygon points="-44,24 0,-30 44,24" fill={state.warm ? '#F59E0B' : '#3B82F6'} stroke="#1E293B" strokeWidth="2.2" strokeLinejoin="round" />
          <polygon points="0,-30 18,24 -12,24" fill={state.warm ? '#FDE68A' : '#60A5FA'} opacity="0.65" />
          <polygon points="-11,24 0,-2 11,24" fill={state.warm ? '#FEF08A' : '#1E293B'} />
          <line x1="-2" y1="-30" x2="8" y2="-40" stroke="#475569" strokeWidth="2" />
          <line x1="2" y1="-30" x2="-8" y2="-40" stroke="#475569" strokeWidth="2" />
        </g>
      );
    case 'wood':
      return (
        <g>
          <ellipse cx="0" cy="14" rx="28" ry="8" fill="#64748B" opacity="0.25" />
          <g transform="rotate(-14)">
            <rect x="-24" y="-6" width="48" height="12" rx="5" fill="#92400E" stroke="#451A03" strokeWidth="1.8" />
            <circle cx="-21" cy="0" r="5" fill="#FDE68A" stroke="#78350F" strokeWidth="1.5" />
          </g>
          <g transform="rotate(15) translate(2, 4)">
            <rect x="-23" y="-6" width="46" height="12" rx="5" fill="#B45309" stroke="#451A03" strokeWidth="1.8" />
            <circle cx="20" cy="0" r="5" fill="#FEF3C7" stroke="#78350F" strokeWidth="1.5" />
          </g>
          {state.burning && (
            <g transform="translate(0, -16)">
              <path d="M0,-28 C14,-14 18,4 0,14 C-18,4 -14,-14 0,-28 Z" fill="#F97316" />
              <path d="M0,-18 C8,-8 10,4 0,11 C-10,4 -8,-8 0,-18 Z" fill="#FACC15" />
            </g>
          )}
        </g>
      );
    case 'matchbox':
      return (
        <g>
          <rect x="-20" y="-12" width="40" height="24" rx="4" fill="#DC2626" stroke="#7F1D1D" strokeWidth="2" />
          <rect x="-15" y="-7" width="30" height="14" rx="2" fill="#FEF3C7" />
          <path d="M0,-5 C4,-1 5,4 0,6 C-5,4 -4,-1 0,-5 Z" fill="#EA580C" />
          <rect x="-22" y="-3" width="6" height="6" rx="1" fill="#451A03" />
          <line x1="-26" y1="15" x2="18" y2="15" stroke="#D97706" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="19" cy="15" r="4" fill="#B91C1C" />
        </g>
      );
    case 'ice_cube':
      return (
        <g>
          <rect x="-16" y="-16" width="32" height="32" rx="6" fill="#BAE6FD" stroke="#0284C7" strokeWidth="2" />
          <path d="M-10,-8 L-2,-12 M-9,0 L4,-6" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case 'leaf':
      return (
        <g>
          <path d="M-14,10 C-18,-8 2,-20 18,-14 C20,4 6,18 -14,10 Z" fill="#22C55E" stroke="#15803D" strokeWidth="2" />
          <line x1="-14" y1="10" x2="12" y2="-10" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'sun':
      return (
        <g>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="0"
              y1="-25"
              x2="0"
              y2="-33"
              stroke="#F59E0B"
              strokeWidth="3.2"
              strokeLinecap="round"
              transform={`rotate(${deg})`}
            />
          ))}
          <circle cx="0" cy="0" r="20" fill="#FACC15" stroke="#D97706" strokeWidth="2.2" />
          <circle cx="-6" cy="-4" r="2" fill="#78350F" />
          <circle cx="6" cy="-4" r="2" fill="#78350F" />
          <path d="M-5,4 Q0,9 5,4" fill="none" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'cloud_dark':
      return (
        <g>
          <path
            d="M-32,12 C-42,12 -46,-2 -34,-8 C-34,-22 -14,-28 -2,-18 C8,-28 28,-22 28,-6 C40,-4 40,12 26,12 Z"
            fill={state.rain ? '#475569' : '#64748B'}
            stroke="#334155"
            strokeWidth="2.2"
          />
          {state.rain && (
            <g stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round">
              <line x1="-16" y1="17" x2="-20" y2="27" />
              <line x1="0" y1="17" x2="-4" y2="27" />
              <line x1="16" y1="17" x2="12" y2="27" />
            </g>
          )}
        </g>
      );
    case 'cloud_white':
      return (
        <g>
          <path
            d="M-28,10 C-36,10 -40,-2 -30,-7 C-29,-19 -12,-24 -1,-16 C8,-24 25,-18 25,-4 C35,-2 35,10 22,10 Z"
            fill="#F8FAFC"
            stroke="#94A3B8"
            strokeWidth="2"
          />
        </g>
      );
    case 'flower':
      return (
        <g>
          <line x1="0" y1="26" x2="0" y2="-4" stroke="#16A34A" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M0,14 C10,12 14,4 4,4" fill="#22C55E" />
          {state.bloomed ? (
            <g transform="translate(0, -10)">
              {[0, 60, 120, 180, 240, 300].map((d) => (
                <circle key={d} cx={Math.cos((d * Math.PI) / 180) * 10} cy={Math.sin((d * Math.PI) / 180) * 10} r="7" fill="#F472B6" />
              ))}
              <circle cx="0" cy="0" r="6" fill="#FACC15" />
            </g>
          ) : (
            <g transform="translate(0, -4)">
              <path d="M-6,4 C-8,-6 0,-12 0,-12 C0,-12 8,-6 6,4 Z" fill="#86EFAC" stroke="#16A34A" strokeWidth="1.5" />
            </g>
          )}
        </g>
      );
    case 'vault':
      return (
        <g>
          <rect x="-32" y="-30" width="64" height="60" rx="8" fill="#475569" stroke="#1E293B" strokeWidth="2.5" />
          <rect x="-24" y="-22" width="48" height="44" rx="4" fill="#94A3B8" stroke="#334155" strokeWidth="1.8" />
          {state.open ? (
            <g>
              <rect x="-18" y="-14" width="36" height="28" rx="3" fill="#0F172A" />
              <polygon points="-8,6 0,-8 8,6" fill="#FACC15" />
              <circle cx="0" cy="6" r="6" fill="#F59E0B" />
              <circle cx="-10" cy="8" r="4" fill="#FDE047" />
              <circle cx="10" cy="8" r="4" fill="#FDE047" />
            </g>
          ) : (
            <g>
              <circle cx="0" cy="0" r="11" fill="#CBD5E1" stroke="#334155" strokeWidth="2" />
              <line x1="-6" y1="0" x2="6" y2="0" stroke="#334155" strokeWidth="2.5" />
              <line x1="0" y1="-6" x2="0" y2="6" stroke="#334155" strokeWidth="2.5" />
            </g>
          )}
        </g>
      );
    case 'key':
      return (
        <g transform="rotate(-25)">
          <circle cx="-12" cy="0" r="9" fill="#FACC15" stroke="#B45309" strokeWidth="2" />
          <circle cx="-12" cy="0" r="3.5" fill="#FFFBEB" />
          <rect x="-3" y="-3" width="26" height="6" rx="2" fill="#FACC15" stroke="#B45309" strokeWidth="1.6" />
          <rect x="13" y="3" width="4" height="6" fill="#FACC15" stroke="#B45309" strokeWidth="1.4" />
          <rect x="19" y="3" width="4" height="8" fill="#FACC15" stroke="#B45309" strokeWidth="1.4" />
        </g>
      );
    case 'rock':
      return (
        <g>
          <path
            d="M-34,18 L-28,-10 L-6,-22 L22,-16 L36,6 L28,20 Z"
            fill="#94A3B8"
            stroke="#475569"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M-14,-8 L-4,2 L10,-6" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'umbrella':
      return (
        <g>
          <path d="M-28,0 C-26,-22 26,-22 28,0 Z" fill="#EC4899" stroke="#9D174D" strokeWidth="2" />
          <line x1="0" y1="0" x2="0" y2="24" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
          <path d="M0,24 C0,29 -7,29 -7,24" fill="none" stroke="#78350F" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'icecream':
      return (
        <g>
          <polygon points="-12,2 12,2 0,28" fill="#F59E0B" stroke="#B45309" strokeWidth="1.8" />
          <circle cx="-6" cy="-4" r="10" fill="#F9A8D4" stroke="#DB2777" strokeWidth="1.6" />
          <circle cx="7" cy="-4" r="9" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.6" />
          <circle cx="0" cy="-12" r="9" fill="#FEF08A" stroke="#CA8A04" strokeWidth="1.6" />
        </g>
      );
    case 'egg': {
      const cracks = state.taps || 0;
      return (
        <g>
          <ellipse cx="0" cy="24" rx="22" ry="6" fill="#64748B" opacity="0.22" />
          {state.hatched ? (
            <g>
              <circle cx="0" cy="-4" r="17" fill="#FDE047" stroke="#CA8A04" strokeWidth="2" />
              <circle cx="-6" cy="-7" r="2.3" fill="#1E293B" />
              <circle cx="6" cy="-7" r="2.3" fill="#1E293B" />
              <polygon points="-3,-2 3,-2 0,4" fill="#EA580C" />
              <path d="M-18,8 L-10,20 L0,13 L10,20 L18,8 L18,22 C12,27 -12,27 -18,22 Z" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.8" />
            </g>
          ) : (
            <g>
              <path
                d="M0,-28 C16,-28 22,-4 22,10 C22,22 12,26 0,26 C-12,26 -22,22 -22,10 C-22,-4 -16,-28 0,-28 Z"
                fill="#FEF9C3"
                stroke="#CA8A04"
                strokeWidth="2.2"
              />
              {cracks >= 1 && <path d="M-8,-6 L0,0 L-5,6" fill="none" stroke="#78350F" strokeWidth="2.2" strokeLinecap="round" />}
              {cracks >= 2 && <path d="M10,-8 L2,-1 L8,7" fill="none" stroke="#78350F" strokeWidth="2.2" strokeLinecap="round" />}
              {cracks >= 3 && <path d="M-2,2 L4,10 L-4,16" fill="none" stroke="#78350F" strokeWidth="2.2" strokeLinecap="round" />}
            </g>
          )}
        </g>
      );
    }
    case 'bridge_gap':
      return (
        <g>
          <rect x="-110" y="10" width="76" height="24" rx="4" fill="#78350F" stroke="#451A03" strokeWidth="2" />
          <rect x="34" y="10" width="76" height="24" rx="4" fill="#78350F" stroke="#451A03" strokeWidth="2" />
          <path d="M-34,34 Q0,22 34,34 L34,42 L-34,42 Z" fill="#38BDF8" opacity="0.65" />
          {state.fixed && (
            <rect x="-38" y="8" width="76" height="12" rx="3" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          )}
        </g>
      );
    case 'plank':
      return (
        <g>
          <rect x="-34" y="-7" width="68" height="14" rx="3" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          <line x1="-24" y1="-2" x2="24" y2="-2" stroke="#92400E" strokeWidth="1.4" />
        </g>
      );
    case 'car':
      return (
        <g>
          <path d="M-26,6 L-20,-10 L10,-10 L22,0 L28,6 L28,16 L-26,16 Z" fill="#EF4444" stroke="#991B1B" strokeWidth="2" />
          <rect x="-14" y="-7" width="20" height="9" rx="2" fill="#BAE6FD" />
          <circle cx="-14" cy="17" r="6" fill="#1E293B" />
          <circle cx="15" cy="17" r="6" fill="#1E293B" />
        </g>
      );
    case 'bucket_water':
      return (
        <g>
          <path d="M-16,-12 C-16,-24 16,-24 16,-12" fill="none" stroke="#64748B" strokeWidth="2.4" />
          <polygon points="-16,-12 16,-12 12,18 -12,18" fill="#0284C7" stroke="#075985" strokeWidth="2" />
          <ellipse cx="0" cy="-12" rx="16" ry="4" fill="#7DD3FC" stroke="#075985" strokeWidth="1.6" />
        </g>
      );
    case 'fire_camp':
      return (
        <g>
          {state.out ? (
            <g>
              <rect x="-20" y="6" width="40" height="8" rx="3" fill="#475569" />
              <path d="M-6,-2 Q0,-12 6,-2" fill="none" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          ) : (
            <g>
              <path d="M0,-28 C18,-10 20,10 0,18 C-20,10 -18,-10 0,-28 Z" fill="#EF4444" />
              <path d="M0,-16 C10,-4 12,10 0,16 C-12,10 -10,-4 0,-16 Z" fill="#FACC15" />
            </g>
          )}
        </g>
      );
    case 'rabbit':
      return (
        <g>
          <ellipse cx="-7" cy="-22" rx="5" ry="14" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2" />
          <ellipse cx="7" cy="-22" rx="5" ry="14" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="0" cy="-2" r="16" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="-5" cy="-4" r="2" fill="#1E293B" />
          <circle cx="5" cy="-4" r="2" fill="#1E293B" />
          <ellipse cx="0" cy="2" rx="3" ry="2" fill="#F472B6" />
          {state.happy && <path d="M-4,7 Q0,11 4,7" fill="none" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" />}
        </g>
      );
    case 'carrot':
      return (
        <g transform="rotate(-30)">
          <path d="M-12,-4 L18,0 L-12,4 Z" fill="#F97316" stroke="#C2410C" strokeWidth="1.8" />
          <path d="M-12,0 L-22,-6 M-12,0 L-23,0 M-12,0 L-22,6" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'flashlight':
      return (
        <g>
          <rect x="-24" y="-8" width="32" height="16" rx="4" fill="#334155" stroke="#0F172A" strokeWidth="2" />
          <polygon points="8,-8 20,-13 20,13 8,8" fill="#64748B" stroke="#0F172A" strokeWidth="2" />
          {state.lit && <polygon points="20,-12 72,-28 72,28 20,12" fill="#FEF08A" opacity="0.65" />}
        </g>
      );
    case 'battery':
      return (
        <g>
          <rect x="-16" y="-10" width="30" height="20" rx="3" fill="#22C55E" stroke="#15803D" strokeWidth="2" />
          <rect x="14" y="-5" width="4" height="10" rx="1" fill="#94A3B8" />
          <text x="-1" y="4" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFFFF">+</text>
        </g>
      );
    case 'apple_tree':
      return (
        <g>
          <rect x="-9" y="0" width="18" height="44" rx="4" fill="#78350F" />
          <circle cx="0" cy="-16" r="34" fill="#22C55E" stroke="#15803D" strokeWidth="2" />
          <circle cx="-22" cy="-6" r="22" fill="#16A34A" />
          <circle cx="22" cy="-6" r="22" fill="#16A34A" />
          {!state.dropped && (
            <g transform="translate(8, -14)">
              <circle cx="0" cy="0" r="8" fill="#EF4444" stroke="#991B1B" strokeWidth="1.5" />
              <line x1="0" y1="-8" x2="2" y2="-13" stroke="#78350F" strokeWidth="2" />
            </g>
          )}
        </g>
      );
    case 'apple':
      return (
        <g>
          <circle cx="0" cy="2" r="10" fill="#EF4444" stroke="#991B1B" strokeWidth="1.8" />
          <path d="M0,-8 Q3,-14 7,-12" fill="none" stroke="#16A34A" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'tire': {
      const psi = state.taps || 0;
      const flat = psi < (state.maxTaps || 4);
      return (
        <g>
          <ellipse cx="0" cy={flat ? 6 : 0} rx={flat ? 28 : 24} ry={flat ? 17 : 24} fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
          <ellipse cx="0" cy={flat ? 6 : 0} rx={flat ? 14 : 12} ry={flat ? 8 : 12} fill="#CBD5E1" />
        </g>
      );
    }
    case 'pump':
      return (
        <g>
          <rect x="-12" y="-14" width="24" height="34" rx="4" fill="#EF4444" stroke="#991B1B" strokeWidth="2" />
          <line x1="0" y1="-26" x2="0" y2="-14" stroke="#475569" strokeWidth="4" />
          <line x1="-12" y1="-26" x2="12" y2="-26" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    case 'window_mud': {
      const cleanLevel = state.taps || 0;
      const opacity = Math.max(0, 1 - cleanLevel / 4);
      return (
        <g>
          <rect x="-38" y="-32" width="76" height="64" rx="6" fill="#BAE6FD" stroke="#78350F" strokeWidth="4" />
          <circle cx="18" cy="-14" r="9" fill="#FACC15" />
          <path d="M-34,26 L-10,2 L12,20 L34,-2 L34,28 L-34,28 Z" fill="#22C55E" />
          {opacity > 0 && (
            <g opacity={opacity}>
              <ellipse cx="-12" cy="-4" rx="20" ry="14" fill="#78350F" />
              <ellipse cx="14" cy="8" rx="18" ry="14" fill="#92400E" />
              <ellipse cx="0" cy="-12" rx="16" ry="10" fill="#713F12" />
            </g>
          )}
          <line x1="0" y1="-32" x2="0" y2="32" stroke="#78350F" strokeWidth="3" />
          <line x1="-38" y1="0" x2="38" y2="0" stroke="#78350F" strokeWidth="3" />
        </g>
      );
    }
    case 'sponge':
      return (
        <g>
          <rect x="-20" y="-12" width="40" height="24" rx="5" fill="#FDE047" stroke="#CA8A04" strokeWidth="2" />
          <circle cx="-9" cy="-3" r="2.2" fill="#CA8A04" />
          <circle cx="4" cy="3" r="2.6" fill="#CA8A04" />
          <circle cx="10" cy="-5" r="1.8" fill="#CA8A04" />
        </g>
      );
    case 'fridge':
      return (
        <g>
          <rect x="-32" y="-50" width="64" height="100" rx="8" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.5" />
          {state.open ? (
            <g>
              <rect x="-26" y="-44" width="52" height="88" rx="4" fill="#BAE6FD" />
              <line x1="-26" y1="-8" x2="26" y2="-8" stroke="#94A3B8" strokeWidth="2" />
              <line x1="-26" y1="18" x2="26" y2="18" stroke="#94A3B8" strokeWidth="2" />
              <rect x="30" y="-48" width="18" height="96" rx="4" fill="#F8FAFC" stroke="#64748B" strokeWidth="2" />
            </g>
          ) : (
            <g>
              <line x1="-32" y1="-12" x2="32" y2="-12" stroke="#94A3B8" strokeWidth="2.5" />
              <line x1="20" y1="-34" x2="20" y2="-20" stroke="#475569" strokeWidth="3.5" strokeLinecap="round" />
              <line x1="20" y1="0" x2="20" y2="20" stroke="#475569" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          )}
        </g>
      );
    case 'elephant':
      return (
        <g>
          <circle cx="-12" cy="-2" r="11" fill="#94A3B8" stroke="#475569" strokeWidth="1.8" />
          <ellipse cx="4" cy="4" rx="18" ry="14" fill="#CBD5E1" stroke="#475569" strokeWidth="1.8" />
          <circle cx="-6" cy="-4" r="12" fill="#CBD5E1" stroke="#475569" strokeWidth="1.8" />
          <path d="M-16,-2 Q-26,6 -20,14" fill="none" stroke="#CBD5E1" strokeWidth="6" strokeLinecap="round" />
          <circle cx="-10" cy="-6" r="2" fill="#0F172A" />
        </g>
      );
    case 'plug':
      return (
        <g>
          <rect x="-14" y="-10" width="20" height="20" rx="4" fill="#1E293B" />
          <line x1="6" y1="-5" x2="18" y2="-5" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="6" y1="5" x2="18" y2="5" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      );
    case 'socket':
      return (
        <g>
          <rect x="-20" y="-20" width="40" height="40" rx="6" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="-6" cy="0" r="3.5" fill="#1E293B" />
          <circle cx="6" cy="0" r="3.5" fill="#1E293B" />
          {state.powered && <circle cx="0" cy="-12" r="3" fill="#22C55E" />}
        </g>
      );
    case 'tv':
      return (
        <g>
          <rect x="-42" y="-28" width="84" height="54" rx="7" fill="#1E293B" stroke="#0F172A" strokeWidth="2.5" />
          <rect x="-35" y="-21" width="70" height="40" rx="3" fill={state.on ? '#38BDF8' : '#334155'} />
          {state.on && (
            <text x="0" y="3" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#FFFFFF">ON AIR!</text>
          )}
          <rect x="-14" y="26" width="28" height="6" fill="#475569" />
        </g>
      );
    case 'box':
      return (
        <g>
          <rect x="-26" y="-20" width="52" height="40" rx="5" fill="#D97706" stroke="#78350F" strokeWidth="2.2" />
          <line x1="-26" y1="-4" x2="26" y2="-4" stroke="#92400E" strokeWidth="2" />
          <line x1="0" y1="-20" x2="0" y2="20" stroke="#B45309" strokeWidth="3" />
        </g>
      );
    case 'diamond':
      return (
        <g>
          <polygon points="-14,-8 14,-8 22,2 0,20 -22,2" fill="#22D3EE" stroke="#0284C7" strokeWidth="2" />
          <polyline points="-22,2 22,2" stroke="#E0F2FE" strokeWidth="1.5" />
          <polyline points="-14,-8 -6,2 0,20 6,2 14,-8" fill="none" stroke="#E0F2FE" strokeWidth="1.5" />
        </g>
      );
    case 'magnet':
      return (
        <g>
          <path d="M-16,-14 L-16,4 C-16,18 16,18 16,4 L16,-14" fill="none" stroke="#EF4444" strokeWidth="9" strokeLinecap="butt" />
          <rect x="-20" y="-18" width="9" height="8" fill="#E2E8F0" />
          <rect x="11" y="-18" width="9" height="8" fill="#E2E8F0" />
        </g>
      );
    case 'balloon':
      return (
        <g>
          <ellipse cx="0" cy="-8" rx="16" ry="20" fill="#EC4899" stroke="#BE185D" strokeWidth="2" />
          <polygon points="-3,12 3,12 0,16" fill="#BE185D" />
          <path d="M0,16 Q-4,24 2,32" fill="none" stroke="#64748B" strokeWidth="1.8" />
        </g>
      );
    case 'crate_heavy':
      return (
        <g>
          <rect x="-28" y="-24" width="56" height="48" rx="4" fill="#92400E" stroke="#451A03" strokeWidth="2.4" />
          <line x1="-24" y1="-20" x2="24" y2="20" stroke="#78350F" strokeWidth="4" />
          <line x1="24" y1="-20" x2="-24" y2="20" stroke="#78350F" strokeWidth="4" />
          <text x="0" y="5" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FEF3C7">500kg</text>
        </g>
      );
    case 'nail_pipe':
      return (
        <g>
          <rect x="-28" y="-14" width="56" height="28" rx="4" fill="#94A3B8" stroke="#475569" strokeWidth="2" />
          <circle cx="0" cy="0" r="10" fill="#1E293B" />
          {!state.extracted && (
            <g>
              <circle cx="0" cy="0" r="4" fill="#FACC15" />
              <rect x="-12" y="-2" width="24" height="4" rx="1" fill="#CBD5E1" />
            </g>
          )}
        </g>
      );
    case 'rocket':
      return (
        <g>
          <path d="M0,-36 C12,-20 14,4 10,18 L-10,18 C-14,4 -12,-20 0,-36 Z" fill="#F8FAFC" stroke="#334155" strokeWidth="2" />
          <polygon points="-11,8 -22,22 -10,18" fill="#EF4444" />
          <polygon points="11,8 22,22 10,18" fill="#EF4444" />
          <circle cx="0" cy="-10" r="6" fill="#38BDF8" stroke="#0284C7" strokeWidth="1.5" />
          {state.launched && (
            <polygon points="-8,18 8,18 0,40" fill="#F97316" />
          )}
        </g>
      );
    case 'scale':
      return (
        <g>
          <polygon points="-16,32 16,32 0,4" fill="#475569" />
          <g transform={`rotate(${state.balanced ? 0 : -14})`}>
            <rect x="-66" y="-4" width="132" height="7" rx="3" fill="#64748B" />
            <line x1="-54" y1="2" x2="-54" y2="20" stroke="#475569" strokeWidth="2" />
            <rect x="-72" y="18" width="36" height="7" rx="2" fill="#F59E0B" />
            <text x="-54" y="13" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#0F172A">10kg</text>
            <line x1="54" y1="2" x2="54" y2="20" stroke="#475569" strokeWidth="2" />
            <rect x="36" y="18" width="36" height="7" rx="2" fill="#F59E0B" />
            <text x="54" y="13" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0F172A">{state.balanced ? '10kg' : '4kg'}</text>
          </g>
        </g>
      );
    case 'weight_6':
      return (
        <g>
          <polygon points="-14,-8 14,-8 18,16 -18,16" fill="#334155" stroke="#0F172A" strokeWidth="2" />
          <text x="0" y="9" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFFFF">6kg</text>
        </g>
      );
    case 'weight_2':
      return (
        <g>
          <polygon points="-12,-6 12,-6 14,14 -14,14" fill="#64748B" stroke="#1E293B" strokeWidth="2" />
          <text x="0" y="8" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#FFFFFF">2kg</text>
        </g>
      );
    case 'owl':
      return (
        <g>
          <ellipse cx="0" cy="4" rx="18" ry="22" fill="#92400E" stroke="#451A03" strokeWidth="2" />
          <circle cx="-7" cy="-6" r="6" fill="#FEF3C7" />
          <circle cx="7" cy="-6" r="6" fill="#FEF3C7" />
          {state.awake ? (
            <g>
              <circle cx="-7" cy="-6" r="2.5" fill="#0F172A" />
              <circle cx="7" cy="-6" r="2.5" fill="#0F172A" />
            </g>
          ) : (
            <g>
              <path d="M-10,-6 Q-7,-3 -4,-6" fill="none" stroke="#0F172A" strokeWidth="2" />
              <path d="M4,-6 Q7,-3 10,-6" fill="none" stroke="#0F172A" strokeWidth="2" />
            </g>
          )}
          <polygon points="-3,-1 3,-1 0,5" fill="#F59E0B" />
        </g>
      );
    case 'moon':
      return (
        <g>
          <path d="M8,-20 C-10,-20 -20,-4 -16,12 C-12,24 4,28 16,20 C2,22 -6,10 -4,-4 C-2,-12 4,-17 8,-20 Z" fill="#FDE047" stroke="#CA8A04" strokeWidth="1.8" />
        </g>
      );
    case 'cat':
      return (
        <g>
          <polygon points="-14,-10 -8,-24 0,-12" fill="#F97316" stroke="#C2410C" strokeWidth="1.6" />
          <polygon points="14,-10 8,-24 0,-12" fill="#F97316" stroke="#C2410C" strokeWidth="1.6" />
          <circle cx="0" cy="0" r="15" fill="#FB923C" stroke="#C2410C" strokeWidth="2" />
          <circle cx="-5" cy="-2" r="2" fill="#1E293B" />
          <circle cx="5" cy="-2" r="2" fill="#1E293B" />
          <polygon points="-2,3 2,3 0,6" fill="#F472B6" />
        </g>
      );
    case 'fish':
      return (
        <g>
          <ellipse cx="2" cy="0" rx="16" ry="10" fill="#38BDF8" stroke="#0284C7" strokeWidth="2" />
          <polygon points="-14,0 -24,-9 -24,9" fill="#0EA5E9" stroke="#0284C7" strokeWidth="1.8" />
          <circle cx="9" cy="-2" r="2" fill="#0F172A" />
        </g>
      );
    case 'bowl':
      return (
        <g>
          <path d="M-24,-4 L24,-4 C24,18 -24,18 -24,-4 Z" fill="#E2E8F0" stroke="#475569" strokeWidth="2" />
          {state.filled && <ellipse cx="0" cy="-4" rx="22" ry="5" fill="#7DD3FC" />}
        </g>
      );
    case 'candle':
      return (
        <g>
          <rect x="-8" y="-8" width="16" height="30" rx="2" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.8" />
          <line x1="0" y1="-8" x2="0" y2="-13" stroke="#1E293B" strokeWidth="2" />
          {state.lit && (
            <path d="M0,-28 C6,-20 7,-13 0,-11 C-7,-13 -6,-20 0,-28 Z" fill="#F97316" />
          )}
        </g>
      );
    case 'cheese':
      return (
        <g>
          <polygon points="-18,10 18,10 14,-12" fill="#FACC15" stroke="#CA8A04" strokeWidth="1.8" />
          <circle cx="2" cy="2" r="3" fill="#EAB308" />
          <circle cx="10" cy="4" r="2.2" fill="#EAB308" />
        </g>
      );
    case 'mouse':
      return (
        <g>
          <ellipse cx="0" cy="4" rx="15" ry="10" fill="#CBD5E1" stroke="#64748B" strokeWidth="2" />
          <circle cx="-10" cy="-6" r="6" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.8" />
          <circle cx="6" cy="-6" r="6" fill="#CBD5E1" stroke="#64748B" strokeWidth="1.8" />
          <circle cx="-6" cy="2" r="1.8" fill="#0F172A" />
          <circle cx="-15" cy="5" r="2" fill="#F472B6" />
        </g>
      );
    case 'hammer':
      return (
        <g transform="rotate(-35)">
          <rect x="-3" y="-6" width="6" height="32" rx="2" fill="#92400E" />
          <rect x="-16" y="-14" width="32" height="11" rx="3" fill="#64748B" stroke="#1E293B" strokeWidth="1.8" />
        </g>
      );
    case 'piggy':
      return (
        <g>
          <ellipse cx="0" cy="2" rx="24" ry="18" fill="#F472B6" stroke="#BE185D" strokeWidth="2" />
          <circle cx="-22" cy="2" r="6" fill="#F9A8D4" stroke="#BE185D" strokeWidth="1.8" />
          <rect x="-6" y="-16" width="12" height="4" rx="1.5" fill="#831843" />
          <circle cx="-10" cy="-3" r="2" fill="#1E293B" />
          {state.broken && (
            <path d="M-8,-8 L4,4 L-2,12" stroke="#831843" strokeWidth="2.5" fill="none" />
          )}
        </g>
      );
    case 'coin':
      return (
        <g>
          <circle cx="0" cy="0" r="13" fill="#FACC15" stroke="#B45309" strokeWidth="2" />
          <text x="0" y="4" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#78350F">₹</text>
        </g>
      );
    case 'mirror_cover':
      return (
        <g>
          <rect x="-30" y="-36" width="60" height="72" rx="8" fill="#991B1B" stroke="#450A0A" strokeWidth="2" />
          <line x1="-15" y1="-34" x2="-15" y2="34" stroke="#7F1D1D" strokeWidth="3" />
          <line x1="0" y1="-34" x2="0" y2="34" stroke="#7F1D1D" strokeWidth="3" />
          <line x1="15" y1="-34" x2="15" y2="34" stroke="#7F1D1D" strokeWidth="3" />
        </g>
      );
    case 'mirror':
      return (
        <g>
          <rect x="-26" y="-32" width="52" height="64" rx="10" fill="#E0F2FE" stroke="#D97706" strokeWidth="4" />
          <line x1="-12" y1="-16" x2="6" y2="-2" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          <line x1="-10" y1="4" x2="12" y2="20" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case 'dam':
      return (
        <g>
          <rect x="-38" y="-30" width="76" height="64" rx="4" fill="#64748B" stroke="#334155" strokeWidth="2.2" />
          {!state.sealed ? (
            <g>
              <path d="M-8,-14 L4,-2 L-6,10 L4,22" fill="none" stroke="#38BDF8" strokeWidth="4" strokeLinecap="round" />
            </g>
          ) : (
            <rect x="-16" y="-12" width="32" height="24" rx="5" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          )}
        </g>
      );
    case 'sandbag':
      return (
        <g>
          <rect x="-18" y="-11" width="36" height="22" rx="8" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          <line x1="-8" y1="-11" x2="-8" y2="11" stroke="#92400E" strokeWidth="1.5" />
          <line x1="8" y1="-11" x2="8" y2="11" stroke="#92400E" strokeWidth="1.5" />
        </g>
      );
    case 'bandage':
      return (
        <g transform="rotate(-20)">
          <rect x="-18" y="-7" width="36" height="14" rx="6" fill="#FDBA74" stroke="#C2410C" strokeWidth="1.6" />
          <rect x="-6" y="-7" width="12" height="14" fill="#FFEDD5" />
        </g>
      );
    case 'seed':
      return (
        <g>
          <path d="M0,-10 C8,-2 8,10 0,12 C-8,10 -8,-2 0,-10 Z" fill="#92400E" stroke="#451A03" strokeWidth="1.8" />
        </g>
      );
    case 'pot':
      return (
        <g>
          <polygon points="-24,-10 24,-10 18,22 -18,22" fill="#EA580C" stroke="#9A3412" strokeWidth="2" />
          <rect x="-27" y="-16" width="54" height="8" rx="3" fill="#C2410C" />
          {state.grown && (
            <g transform="translate(0, -28)">
              <line x1="0" y1="12" x2="0" y2="-6" stroke="#16A34A" strokeWidth="3.5" />
              <circle cx="-7" cy="-4" r="7" fill="#22C55E" />
              <circle cx="7" cy="-4" r="7" fill="#22C55E" />
              <circle cx="0" cy="-12" r="7" fill="#FACC15" />
            </g>
          )}
        </g>
      );
    case 'water_can':
      return (
        <g>
          <rect x="-16" y="-8" width="26" height="22" rx="4" fill="#3B82F6" stroke="#1D4ED8" strokeWidth="2" />
          <line x1="10" y1="-2" x2="24" y2="-12" stroke="#1D4ED8" strokeWidth="4" strokeLinecap="round" />
          <path d="M-16,-4 C-24,-4 -24,10 -16,10" fill="none" stroke="#1D4ED8" strokeWidth="3" />
        </g>
      );
    case 'paintbrush':
      return (
        <g transform="rotate(-35)">
          <rect x="-4" y="0" width="8" height="22" rx="3" fill="#92400E" />
          <rect x="-10" y="-12" width="20" height="12" rx="2" fill="#EC4899" stroke="#9D174D" strokeWidth="1.6" />
        </g>
      );
    case 'fence':
      return (
        <g>
          {[-24, -8, 8, 24].map((x) => (
            <polygon
              key={x}
              points={`${x - 6},24 ${x - 6},-16 ${x},-26 ${x + 6},-16 ${x + 6},24`}
              fill={state.painted ? '#F472B6' : '#E2E8F0'}
              stroke="#64748B"
              strokeWidth="1.6"
            />
          ))}
        </g>
      );
    case 'envelope':
      return (
        <g>
          <rect x="-26" y="-16" width="52" height="34" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="2" />
          {state.open ? (
            <g>
              <polygon points="-26,-16 0,-34 26,-16" fill="#FDE68A" stroke="#D97706" strokeWidth="2" />
              <rect x="-16" y="-26" width="32" height="20" rx="2" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.5" />
              <text x="0" y="-13" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#16A34A">CODE: 7</text>
            </g>
          ) : (
            <polyline points="-26,-16 0,4 26,-16" fill="none" stroke="#D97706" strokeWidth="2" />
          )}
        </g>
      );
    case 'stamp':
      return (
        <g>
          <rect x="-14" y="4" width="28" height="8" rx="2" fill="#EF4444" stroke="#991B1B" strokeWidth="1.8" />
          <rect x="-5" y="-12" width="10" height="16" rx="3" fill="#78350F" />
        </g>
      );
    case 'safe_lock':
      return (
        <g>
          <path d="M-14,-8 L-14,-22 C-14,-34 14,-34 14,-22 L14,-8" fill="none" stroke="#94A3B8" strokeWidth="6" />
          <rect x="-22" y="-8" width="44" height="34" rx="6" fill={state.unlocked ? '#22C55E' : '#F59E0B'} stroke="#78350F" strokeWidth="2" />
          <circle cx="0" cy="8" r="5" fill="#1E293B" />
        </g>
      );
    case 'glasses':
      return (
        <g>
          <circle cx="-13" cy="0" r="9" fill="#BAE6FD" fillOpacity="0.6" stroke="#1E293B" strokeWidth="2.4" />
          <circle cx="13" cy="0" r="9" fill="#BAE6FD" fillOpacity="0.6" stroke="#1E293B" strokeWidth="2.4" />
          <line x1="-4" y1="0" x2="4" y2="0" stroke="#1E293B" strokeWidth="2.4" />
        </g>
      );
    case 'book':
      return (
        <g>
          <rect x="-24" y="-18" width="48" height="36" rx="4" fill="#3B82F6" stroke="#1D4ED8" strokeWidth="2" />
          <rect x="-18" y="-12" width="36" height="24" rx="2" fill="#F8FAFC" />
          <text x="0" y="3" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#1E293B">
            {state.readable ? 'SOLVED' : '?????'}
          </text>
        </g>
      );
    case 'bone':
      return (
        <g>
          <rect x="-14" y="-4" width="28" height="8" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.6" />
          <circle cx="-15" cy="-4" r="4.5" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.4" />
          <circle cx="-15" cy="4" r="4.5" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.4" />
          <circle cx="15" cy="-4" r="4.5" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.4" />
          <circle cx="15" cy="4" r="4.5" fill="#FEF9C3" stroke="#94A3B8" strokeWidth="1.4" />
        </g>
      );
    case 'dog':
      return (
        <g>
          <ellipse cx="-14" cy="-2" rx="6" ry="12" fill="#92400E" />
          <ellipse cx="14" cy="-2" rx="6" ry="12" fill="#92400E" />
          <circle cx="0" cy="-2" r="15" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          <circle cx="-5" cy="-5" r="2" fill="#0F172A" />
          <circle cx="5" cy="-5" r="2" fill="#0F172A" />
          <ellipse cx="0" cy="1" r="3" fill="#0F172A" />
          {state.happy && <ellipse cx="0" cy="8" rx="3" ry="5" fill="#F472B6" />}
        </g>
      );
    case 'sleeping_mask':
      return (
        <g>
          <rect x="-22" y="-8" width="44" height="16" rx="8" fill="#6366F1" stroke="#312E81" strokeWidth="2" />
        </g>
      );
    case 'fan':
      return (
        <g>
          <circle cx="0" cy="0" r="22" fill="#E2E8F0" stroke="#475569" strokeWidth="2" />
          <g className={state.spinning ? 'animate-spin origin-center' : ''}>
            <ellipse cx="0" cy="-10" rx="5" ry="9" fill="#0284C7" />
            <ellipse cx="10" cy="6" rx="9" ry="5" fill="#0284C7" />
            <ellipse cx="-10" cy="6" rx="9" ry="5" fill="#0284C7" />
          </g>
          <circle cx="0" cy="0" r="4" fill="#1E293B" />
        </g>
      );
    case 'hot_soup':
      return (
        <g>
          <path d="M-26,-2 L26,-2 C24,20 -24,20 -26,-2 Z" fill="#F97316" stroke="#9A3412" strokeWidth="2" />
          <ellipse cx="0" cy="-2" rx="26" ry="6" fill={state.cooled ? '#FDE68A' : '#EF4444'} stroke="#9A3412" strokeWidth="1.8" />
          {!state.cooled && (
            <g stroke="#94A3B8" strokeWidth="2" fill="none" strokeLinecap="round">
              <path d="M-8,-12 Q-12,-20 -6,-26" />
              <path d="M6,-12 Q2,-20 8,-26" />
            </g>
          )}
        </g>
      );
    case 'bush':
      return (
        <g>
          <circle cx="-12" cy="4" r="14" fill="#16A34A" />
          <circle cx="12" cy="4" r="14" fill="#16A34A" />
          <circle cx="0" cy="-6" r="16" fill="#22C55E" stroke="#15803D" strokeWidth="1.8" />
        </g>
      );
    case 'bomb':
      return (
        <g>
          <circle cx="0" cy="4" r="18" fill="#1E293B" stroke="#0F172A" strokeWidth="2" />
          <rect x="-5" y="-18" width="10" height="6" fill="#475569" />
          <path d="M0,-18 Q8,-28 16,-24" fill="none" stroke="#D97706" strokeWidth="2.5" />
          {!state.defused && <circle cx="16" cy="-24" r="4" fill="#EF4444" />}
        </g>
      );
    case 'scissors':
      return (
        <g>
          <line x1="-14" y1="6" x2="18" y2="-8" stroke="#94A3B8" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="-14" y1="-6" x2="18" y2="8" stroke="#64748B" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="-18" cy="-8" r="6" fill="none" stroke="#EF4444" strokeWidth="2.5" />
          <circle cx="-18" cy="8" r="6" fill="none" stroke="#EF4444" strokeWidth="2.5" />
        </g>
      );
    case 'tape':
      return (
        <g>
          <circle cx="0" cy="0" r="15" fill="#FDE047" stroke="#CA8A04" strokeWidth="2" />
          <circle cx="0" cy="0" r="6" fill="#FFFFFF" stroke="#CA8A04" strokeWidth="1.5" />
        </g>
      );
    case 'mirror_sun':
      return (
        <g>
          <polygon points="-16,-14 16,-14 16,14 -16,14" fill="#BAE6FD" stroke="#F59E0B" strokeWidth="3" />
          <line x1="-8" y1="-6" x2="8" y2="6" stroke="#FFFFFF" strokeWidth="3" />
        </g>
      );
    case 'solar_panel':
      return (
        <g>
          <polygon points="-30,12 -18,-14 30,-14 18,12" fill={state.charged ? '#0284C7' : '#1E293B'} stroke="#64748B" strokeWidth="2" />
          <line x1="-6" y1="-14" x2="-12" y2="12" stroke="#94A3B8" strokeWidth="1.5" />
          <line x1="12" y1="-14" x2="6" y2="12" stroke="#94A3B8" strokeWidth="1.5" />
        </g>
      );
    case 'gear':
      return (
        <g>
          <circle cx="0" cy="0" r="15" fill="#94A3B8" stroke="#334155" strokeWidth="2" strokeDasharray="6 3" />
          <circle cx="0" cy="0" r="6" fill="#F8FAFC" stroke="#334155" strokeWidth="1.5" />
        </g>
      );
    case 'clock':
      return (
        <g>
          <circle cx="0" cy="0" r="28" fill="#FFFFFF" stroke="#334155" strokeWidth="3" />
          <line x1="0" y1="0" x2="0" y2="-16" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="0" y1="0" x2={state.fixed ? 14 : -10} y2={state.fixed ? 0 : 10} stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="0" cy="0" r="3" fill="#1E293B" />
        </g>
      );
    default:
      return <circle cx="0" cy="0" r="16" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />;
  }
}

// ============================================================================
// 45 Creative Brain Out Puzzles (15 Easy + 15 Medium + 15 Hard)
// ============================================================================
export const BRAIN_OUT_LEVELS = {
  easy: [
    {
      id: 'e1',
      question: 'The forest camp is freezing at night. How can you make it warm?',
      bg: '#0F172A',
      ground: '#1E293B',
      type: 'drag_to_target',
      target: { id: 'wood', kind: 'wood', label: 'Camp Wood', x: 205, y: 162, r: 44 },
      props: [
        { id: 'tent', kind: 'tent', label: 'Camp Tent', x: 118, y: 146 },
      ],
      items: [
        { id: 'matchbox', kind: 'matchbox', label: 'Matchbox', x: 325, y: 92, correct: true },
        { id: 'ice_cube', kind: 'ice_cube', label: 'Ice Cube', x: 325, y: 162, correct: false },
        { id: 'leaf', kind: 'leaf', label: 'Leaf', x: 56, y: 82, correct: false },
      ],
      solvedMsg: 'Fire lit! The camp is warm and cozy.',
    },
    {
      id: 'e2',
      question: 'Why won’t the little flower bloom in the garden?',
      bg: '#E0F2FE',
      ground: '#BBF7D0',
      type: 'drag_away',
      blocker: { id: 'cloud_dark', kind: 'cloud_dark', label: 'Dark Cloud', x: 195, y: 62, r: 52 },
      target: { id: 'sun', kind: 'sun', label: 'Sun', x: 195, y: 62 },
      props: [{ id: 'flower', kind: 'flower', label: 'Flower', x: 195, y: 165 }],
      solvedMsg: 'Sunshine reached the flower!',
    },
    {
      id: 'e3',
      question: 'How can you stop the hungry fire from spreading in the room?',
      bg: '#FEF3C7',
      ground: '#FDE68A',
      type: 'drag_to_target',
      target: { id: 'fire_camp', kind: 'fire_camp', label: 'Fire', x: 145, y: 155, r: 44 },
      props: [],
      items: [
        { id: 'bucket_water', kind: 'bucket_water', label: 'Water Bucket', x: 315, y: 150, correct: true },
        { id: 'wood', kind: 'wood', label: 'Dry Wood', x: 315, y: 78, correct: false },
        { id: 'matchbox', kind: 'matchbox', label: 'Matchbox', x: 65, y: 78, correct: false },
      ],
      solvedMsg: 'Splash! The fire is safely out.',
    },
    {
      id: 'e4',
      question: 'The golden vault is locked tight. How do you open it?',
      bg: '#F1F5F9',
      ground: '#CBD5E1',
      type: 'drag_to_target',
      target: { id: 'vault', kind: 'vault', label: 'Locked Vault', x: 155, y: 138, r: 48 },
      props: [],
      items: [
        { id: 'key', kind: 'key', label: 'Gold Key', x: 320, y: 152, correct: true },
        { id: 'leaf', kind: 'leaf', label: 'Leaf', x: 320, y: 74, correct: false },
        { id: 'carrot', kind: 'carrot', label: 'Carrot', x: 64, y: 160, correct: false },
      ],
      solvedMsg: 'Click! Vault unlocked and treasures revealed.',
    },
    {
      id: 'e5',
      question: 'The hot sun is melting the ice cream cone! Save the ice cream!',
      bg: '#FFFBEB',
      ground: '#FED7AA',
      type: 'drag_to_target',
      target: { id: 'icecream', kind: 'icecream', label: 'Ice Cream', x: 150, y: 155, r: 42 },
      props: [{ id: 'sun', kind: 'sun', label: 'Hot Sun', x: 145, y: 52 }],
      items: [
        { id: 'umbrella', kind: 'umbrella', label: 'Umbrella', x: 320, y: 136, correct: true },
        { id: 'matchbox', kind: 'matchbox', label: 'Matchbox', x: 320, y: 66, correct: false },
      ],
      solvedMsg: 'Shaded and saved from melting!',
    },
    {
      id: 'e6',
      question: 'A little chick wants to come out of this egg. Can you help it?',
      bg: '#FEFCE8',
      ground: '#DCFCE7',
      type: 'multi_tap',
      tapTarget: { id: 'egg', kind: 'egg', label: 'Egg', x: 200, y: 132, needed: 4 },
      props: [{ id: 'flower', kind: 'flower', label: 'Flower', x: 80, y: 160 }],
      solvedMsg: 'Crack, crack, peep! The chick hatched!',
    },
    {
      id: 'e7',
      question: 'The red car needs to cross the broken bridge. Fix the road!',
      bg: '#E0F2FE',
      ground: '#BBF7D0',
      type: 'drag_to_target',
      target: { id: 'bridge_gap', kind: 'bridge_gap', label: 'Broken Bridge', x: 235, y: 152, r: 46 },
      props: [{ id: 'car', kind: 'car', label: 'Red Car', x: 85, y: 145 }],
      items: [
        { id: 'plank', kind: 'plank', label: 'Wood Plank', x: 235, y: 64, correct: true },
        { id: 'ice_cube', kind: 'ice_cube', label: 'Ice Block', x: 345, y: 74, correct: false },
      ],
      solvedMsg: 'Bridge repaired! Safe crossing ahead.',
    },
    {
      id: 'e8',
      question: 'This bunny looks hungry. How can you make the bunny happy?',
      bg: '#F0FDF4',
      ground: '#86EFAC',
      type: 'drag_to_target',
      target: { id: 'rabbit', kind: 'rabbit', label: 'Bunny', x: 145, y: 150, r: 44 },
      props: [],
      items: [
        { id: 'carrot', kind: 'carrot', label: 'Carrot', x: 318, y: 154, correct: true },
        { id: 'rock', kind: 'rock', label: 'Rock', x: 318, y: 76, correct: false },
        { id: 'key', kind: 'key', label: 'Key', x: 64, y: 76, correct: false },
      ],
      solvedMsg: 'Yum! Happy bunny munched the carrot.',
    },
    {
      id: 'e9',
      question: 'The flashlight will not turn on in the dark cave. Why?',
      bg: '#1E293B',
      ground: '#0F172A',
      type: 'drag_to_target',
      target: { id: 'flashlight', kind: 'flashlight', label: 'Flashlight', x: 155, y: 135, r: 44 },
      props: [],
      items: [
        { id: 'battery', kind: 'battery', label: 'Battery', x: 325, y: 148, correct: true },
        { id: 'coin', kind: 'coin', label: 'Coin', x: 325, y: 72, correct: false },
        { id: 'cheese', kind: 'cheese', label: 'Cheese', x: 64, y: 72, correct: false },
      ],
      solvedMsg: 'Powered up! Bright beam illuminates the cave.',
    },
    {
      id: 'e10',
      question: 'Can you shake an apple down from this tall tree?',
      bg: '#ECFEFF',
      ground: '#BBF7D0',
      type: 'multi_tap',
      tapTarget: { id: 'apple_tree', kind: 'apple_tree', label: 'Apple Tree', x: 195, y: 128, needed: 3 },
      props: [],
      solvedMsg: 'Thud! Fresh apple dropped onto the grass.',
    },
    {
      id: 'e11',
      question: 'The muddy window blocks the view outside. How can you see clearly?',
      bg: '#F1F5F9',
      ground: '#E2E8F0',
      type: 'multi_tap',
      tapTarget: { id: 'window_mud', kind: 'window_mud', label: 'Muddy Window', x: 195, y: 122, needed: 4 },
      props: [{ id: 'sponge', kind: 'sponge', label: 'Sponge', x: 325, y: 152 }],
      solvedMsg: 'Sparkling clean! Sunny hills are visible again.',
    },
    {
      id: 'e12',
      question: 'The flat bicycle tire is stuck on the ground. Pump it back up!',
      bg: '#F8FAFC',
      ground: '#CBD5E1',
      type: 'multi_tap',
      tapTarget: { id: 'tire', kind: 'tire', label: 'Flat Tire', x: 165, y: 148, needed: 4 },
      props: [{ id: 'pump', kind: 'pump', label: 'Air Pump', x: 300, y: 146 }],
      solvedMsg: 'Full pressure! Ready to ride.',
    },
    {
      id: 'e13',
      question: 'The puppy is sad with an empty tummy. Give it a treat!',
      bg: '#FFF7ED',
      ground: '#FED7AA',
      type: 'drag_to_target',
      target: { id: 'dog', kind: 'dog', label: 'Puppy', x: 145, y: 148, r: 44 },
      props: [],
      items: [
        { id: 'bone', kind: 'bone', label: 'Dog Bone', x: 320, y: 152, correct: true },
        { id: 'hammer', kind: 'hammer', label: 'Hammer', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Woof! Tail wagging non-stop.',
    },
    {
      id: 'e14',
      question: 'Where did the shiny blue diamond hide?',
      bg: '#EEF2FF',
      ground: '#C7D2FE',
      type: 'drag_away',
      blocker: { id: 'rock', kind: 'rock', label: 'Heavy Rock', x: 195, y: 146, r: 48 },
      target: { id: 'diamond', kind: 'diamond', label: 'Hidden Diamond', x: 195, y: 146 },
      props: [],
      solvedMsg: 'Found it hidden right under the heavy rock!',
    },
    {
      id: 'e15',
      question: 'The white garden fence looks dull. Give it a fresh splash of color!',
      bg: '#F0FDF4',
      ground: '#BBF7D0',
      type: 'drag_to_target',
      target: { id: 'fence', kind: 'fence', label: 'Fence', x: 155, y: 146, r: 48 },
      props: [],
      items: [
        { id: 'paintbrush', kind: 'paintbrush', label: 'Paint Brush', x: 320, y: 148, correct: true },
        { id: 'sponge', kind: 'sponge', label: 'Sponge', x: 320, y: 76, correct: false },
      ],
      solvedMsg: 'Lovely pink coat painted on the fence!',
    },
  ],

  medium: [
    {
      id: 'm1',
      question: 'How do you fit this big elephant into the fridge?',
      bg: '#F1F5F9',
      ground: '#CBD5E1',
      type: 'sequence',
      step1: { id: 'fridge', kind: 'fridge', label: 'Fridge', x: 140, y: 122, actionLabel: 'Tap fridge door to open it' },
      step2Item: { id: 'elephant', kind: 'elephant', label: 'Elephant', x: 315, y: 148 },
      decoyItems: [{ id: 'cheese', kind: 'cheese', label: 'Cheese', x: 315, y: 74 }],
      solvedMsg: 'Step 1: Open fridge. Step 2: Put elephant inside!',
    },
    {
      id: 'm2',
      question: 'The treasure key is missing! Where could someone have hidden it?',
      bg: '#FEFCE8',
      ground: '#FDE047',
      type: 'sequence',
      step1: { id: 'rock', kind: 'rock', label: 'Suspicious Rock', x: 96, y: 154, dragAway: true },
      step2Item: { id: 'key', kind: 'key', label: 'Key', x: 96, y: 154 },
      step2Target: { id: 'vault', kind: 'vault', label: 'Vault', x: 292, y: 136, r: 48 },
      solvedMsg: 'Clever! You uncovered the key and opened the vault!',
    },
    {
      id: 'm3',
      question: 'The balance scale is tilted! Which weight makes both sides equal?',
      bg: '#F8FAFC',
      ground: '#E2E8F0',
      type: 'drag_to_target',
      target: { id: 'scale', kind: 'scale', label: 'Balance Scale (Right Pan)', x: 175, y: 136, r: 58 },
      props: [],
      items: [
        { id: 'weight_6', kind: 'weight_6', label: '6kg Weight', x: 328, y: 152, correct: true },
        { id: 'weight_2', kind: 'weight_2', label: '2kg Weight', x: 328, y: 74, correct: false },
      ],
      solvedMsg: '4kg + 6kg = 10kg! Perfectly balanced.',
    },
    {
      id: 'm4',
      question: 'How do you retrieve the metal bolt stuck deep inside the pipe without touching it?',
      bg: '#F1F5F9',
      ground: '#94A3B8',
      type: 'drag_to_target',
      target: { id: 'nail_pipe', kind: 'nail_pipe', label: 'Pipe', x: 150, y: 144, r: 44 },
      props: [],
      items: [
        { id: 'magnet', kind: 'magnet', label: 'Magnet', x: 320, y: 146, correct: true },
        { id: 'scissors', kind: 'scissors', label: 'Scissors', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Magnetic pull! Bolt rescued cleanly.',
    },
    {
      id: 'm5',
      question: 'The 500kg wooden crate is way too heavy to lift by hand. How can it float?',
      bg: '#EFF6FF',
      ground: '#DBEAFE',
      type: 'drag_to_target',
      target: { id: 'crate_heavy', kind: 'crate_heavy', label: '500kg Crate', x: 150, y: 148, r: 46 },
      props: [],
      items: [
        { id: 'balloon', kind: 'balloon', label: 'Magic Balloon', x: 320, y: 112, correct: true },
        { id: 'hammer', kind: 'hammer', label: 'Hammer', x: 320, y: 180, correct: false },
      ],
      solvedMsg: 'Up it goes! Floating gently in the air.',
    },
    {
      id: 'm6',
      question: 'The television screen is pitch black. How do you watch the show?',
      bg: '#F8FAFC',
      ground: '#CBD5E1',
      type: 'drag_to_target',
      target: { id: 'socket', kind: 'socket', label: 'Wall Socket', x: 255, y: 145, r: 38 },
      props: [{ id: 'tv', kind: 'tv', label: 'TV', x: 118, y: 132 }],
      items: [
        { id: 'plug', kind: 'plug', label: 'Power Plug', x: 345, y: 145, correct: true },
        { id: 'tape', kind: 'tape', label: 'Tape', x: 345, y: 72, correct: false },
      ],
      solvedMsg: 'Plugged in! Live broadcast is on.',
    },
    {
      id: 'm7',
      question: 'How can you read the blurred secret words inside this book?',
      bg: '#FFFBEB',
      ground: '#FDE68A',
      type: 'drag_to_target',
      target: { id: 'book', kind: 'book', label: 'Blurred Book', x: 155, y: 138, r: 42 },
      props: [],
      items: [
        { id: 'glasses', kind: 'glasses', label: 'Reading Glasses', x: 320, y: 148, correct: true },
        { id: 'sleeping_mask', kind: 'sleeping_mask', label: 'Sleep Mask', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Crystal clear! Now you can read every word.',
    },
    {
      id: 'm8',
      question: 'Water is leaking fast through a crack in the dam! Stop the leak!',
      bg: '#ECFEFF',
      ground: '#94A3B8',
      type: 'drag_to_target',
      target: { id: 'dam', kind: 'dam', label: 'Cracked Dam', x: 145, y: 138, r: 46 },
      props: [],
      items: [
        { id: 'sandbag', kind: 'sandbag', label: 'Sandbag', x: 320, y: 154, correct: true },
        { id: 'leaf', kind: 'leaf', label: 'Leaf', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Crack sealed! The village below is safe.',
    },
    {
      id: 'm9',
      question: 'The cute kitty has an empty bowl. What does it want inside?',
      bg: '#FFF1F2',
      ground: '#FECDD3',
      type: 'drag_to_target',
      target: { id: 'bowl', kind: 'bowl', label: 'Kitty Bowl', x: 185, y: 158, r: 38 },
      props: [{ id: 'cat', kind: 'cat', label: 'Kitty', x: 95, y: 145 }],
      items: [
        { id: 'fish', kind: 'fish', label: 'Fresh Fish', x: 320, y: 154, correct: true },
        { id: 'bone', kind: 'bone', label: 'Bone', x: 320, y: 76, correct: false },
      ],
      solvedMsg: 'Purr! Delicious fish dinner.',
    },
    {
      id: 'm10',
      question: 'How do you open this piggy bank to collect the coins inside?',
      bg: '#FDF2F8',
      ground: '#FBCFE8',
      type: 'drag_to_target',
      target: { id: 'piggy', kind: 'piggy', label: 'Piggy Bank', x: 150, y: 144, r: 44 },
      props: [],
      items: [
        { id: 'hammer', kind: 'hammer', label: 'Hammer', x: 320, y: 146, correct: true },
        { id: 'coin', kind: 'coin', label: 'Coin', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Smash! Savings unlocked.',
    },
    {
      id: 'm11',
      question: 'The hot soup is burning the tongue! How can you cool it quickly?',
      bg: '#FFF7ED',
      ground: '#FFEDD5',
      type: 'drag_to_target',
      target: { id: 'hot_soup', kind: 'hot_soup', label: 'Hot Soup', x: 150, y: 148, r: 44 },
      props: [],
      items: [
        { id: 'fan', kind: 'fan', label: 'Cooling Fan', x: 320, y: 140, correct: true },
        { id: 'candle', kind: 'candle', label: 'Candle', x: 320, y: 70, correct: false },
      ],
      solvedMsg: 'Breeze cooled the soup down nicely!',
    },
    {
      id: 'm12',
      question: 'The hungry little mouse is hiding because it wants dinner. Bring its favorite snack!',
      bg: '#FEFCE8',
      ground: '#FEF08A',
      type: 'drag_to_target',
      target: { id: 'mouse', kind: 'mouse', label: 'Mouse', x: 145, y: 152, r: 42 },
      props: [],
      items: [
        { id: 'cheese', kind: 'cheese', label: 'Cheese Wedge', x: 320, y: 152, correct: true },
        { id: 'cat', kind: 'cat', label: 'Cat Toy', x: 320, y: 76, correct: false },
      ],
      solvedMsg: 'Squeak! Cheese delivered right on time.',
    },
    {
      id: 'm13',
      question: 'It is midnight and the owl is wide asleep! Why does it think it is still daytime?',
      bg: '#0F172A',
      ground: '#1E293B',
      type: 'drag_away',
      blocker: { id: 'sleeping_mask', kind: 'sleeping_mask', label: 'Sleep Mask', x: 195, y: 120, r: 42 },
      target: { id: 'owl', kind: 'owl', label: 'Owl', x: 195, y: 126 },
      props: [{ id: 'moon', kind: 'moon', label: 'Moon', x: 75, y: 55 }],
      solvedMsg: 'Mask removed! The owl wakes up for night watch.',
    },
    {
      id: 'm14',
      question: 'How can you find what is reflected in the dusty covered wall?',
      bg: '#F8FAFC',
      ground: '#E2E8F0',
      type: 'drag_away',
      blocker: { id: 'mirror_cover', kind: 'mirror_cover', label: 'Red Curtain', x: 195, y: 125, r: 52 },
      target: { id: 'mirror', kind: 'mirror', label: 'Golden Mirror', x: 195, y: 125 },
      props: [],
      solvedMsg: 'Curtain pulled aside! Golden mirror shines.',
    },
    {
      id: 'm15',
      question: 'The letter inside this sealed envelope has the secret code. How do you read it?',
      bg: '#FFFBEB',
      ground: '#FDE68A',
      type: 'multi_tap',
      tapTarget: { id: 'envelope', kind: 'envelope', label: 'Sealed Envelope', x: 195, y: 132, needed: 2 },
      props: [{ id: 'stamp', kind: 'stamp', label: 'Stamp', x: 320, y: 146 }],
      solvedMsg: 'Envelope opened! Secret code is 7.',
    },
  ],

  hard: [
    {
      id: 'h1',
      question: 'The bomb timer is ticking! Which wire cut or tool stops it safely?',
      bg: '#1E293B',
      ground: '#0F172A',
      type: 'drag_to_target',
      target: { id: 'bomb', kind: 'bomb', label: 'Ticking Bomb', x: 145, y: 144, r: 44 },
      props: [],
      items: [
        { id: 'scissors', kind: 'scissors', label: 'Wire Cutters', x: 320, y: 150, correct: true },
        { id: 'matchbox', kind: 'matchbox', label: 'Matchbox', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Snip! Fuse cut just in time.',
    },
    {
      id: 'h2',
      question: 'The wall clock stopped running at 8 o’clock! How do you fix its mechanism?',
      bg: '#F8FAFC',
      ground: '#CBD5E1',
      type: 'drag_to_target',
      target: { id: 'clock', kind: 'clock', label: 'Broken Clock', x: 150, y: 128, r: 46 },
      props: [],
      items: [
        { id: 'gear', kind: 'gear', label: 'Missing Gear', x: 320, y: 148, correct: true },
        { id: 'sponge', kind: 'sponge', label: 'Sponge', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Tick-tock! Clock springs back to 3 o’clock.',
    },
    {
      id: 'h3',
      question: 'The solar panel sits in the shade! How can sunlight reach it without moving the panel?',
      bg: '#EFF6FF',
      ground: '#DBEAFE',
      type: 'drag_to_target',
      target: { id: 'solar_panel', kind: 'solar_panel', label: 'Solar Panel', x: 145, y: 156, r: 46 },
      props: [{ id: 'sun', kind: 'sun', label: 'Sun', x: 315, y: 55 }],
      items: [
        { id: 'mirror_sun', kind: 'mirror_sun', label: 'Sun Mirror', x: 315, y: 148, correct: true },
        { id: 'cloud_white', kind: 'cloud_white', label: 'Cloud', x: 75, y: 70, correct: false },
      ],
      solvedMsg: 'Reflected beam! Solar power hits 100%.',
    },
    {
      id: 'h4',
      question: 'First plant the seed into the soil? No, unlock the pot under the rock first!',
      bg: '#F0FDF4',
      ground: '#BBF7D0',
      type: 'sequence',
      step1: { id: 'rock', kind: 'rock', label: 'Blocking Rock', x: 145, y: 136, dragAway: true },
      step2Item: { id: 'water_can', kind: 'water_can', label: 'Water Can', x: 320, y: 148 },
      step2Target: { id: 'pot', kind: 'pot', label: 'Flower Pot', x: 145, y: 144, r: 44 },
      solvedMsg: 'Rock cleared and plant watered! It sprouted!',
    },
    {
      id: 'h5',
      question: 'This room has 3 switches, but the padlock on the vault still needs the hidden key! Where is it?',
      bg: '#EEF2FF',
      ground: '#C7D2FE',
      type: 'sequence',
      step1: { id: 'bush', kind: 'bush', label: 'Secret Bush', x: 96, y: 152, dragAway: true },
      step2Item: { id: 'key', kind: 'key', label: 'Hidden Key', x: 96, y: 152 },
      step2Target: { id: 'safe_lock', kind: 'safe_lock', label: 'Padlock', x: 295, y: 136, r: 44 },
      solvedMsg: 'Right behind the bush! Padlock clicked open.',
    },
    {
      id: 'h6',
      question: 'How do you launch the rocket without touching the ignition switch?',
      bg: '#0F172A',
      ground: '#1E293B',
      type: 'drag_to_target',
      target: { id: 'rocket', kind: 'rocket', label: 'Space Rocket', x: 150, y: 138, r: 48 },
      props: [{ id: 'moon', kind: 'moon', label: 'Moon', x: 72, y: 52 }],
      items: [
        { id: 'matchbox', kind: 'matchbox', label: 'Igniter Match', x: 320, y: 154, correct: true },
        { id: 'bucket_water', kind: 'bucket_water', label: 'Water', x: 320, y: 74, correct: false },
      ],
      solvedMsg: '3, 2, 1... Liftoff into orbit!',
    },
    {
      id: 'h7',
      question: 'Three white clouds block the sun. Which one hides the real thunderbolt storm?',
      bg: '#F1F5F9',
      ground: '#CBD5E1',
      type: 'drag_away',
      blocker: { id: 'cloud_white', kind: 'cloud_white', label: 'Fluffy Cloud', x: 200, y: 80, r: 48 },
      target: { id: 'sun', kind: 'sun', label: 'Hidden Sun', x: 200, y: 80 },
      props: [
        { id: 'cloud_dark', kind: 'cloud_dark', label: 'Corner Cloud', x: 76, y: 65 },
        { id: 'flower', kind: 'flower', label: 'Garden Flower', x: 200, y: 168 },
      ],
      solvedMsg: 'Right behind the middle cloud! Bright sun shines.',
    },
    {
      id: 'h8',
      question: 'Turn all 3 security lights GREEN at the exact same time to open the vault door!',
      bg: '#0F172A',
      ground: '#1E293B',
      type: 'multi_toggle',
      switches: [
        { id: 's1', label: 'S1', target: true, initial: false },
        { id: 's2', label: 'S2', target: true, initial: true },
        { id: 's3', label: 'S3', target: true, initial: false },
      ],
      solvedMsg: 'All 3 lights green! Security override complete.',
    },
    {
      id: 'h9',
      question: 'Only the even-numbered circuits power the generator. Set the panel cleanly!',
      bg: '#1E1B4B',
      ground: '#312E81',
      type: 'multi_toggle',
      switches: [
        { id: 'c1', label: 'CH-1', target: false, initial: true },
        { id: 'c2', label: 'CH-2', target: true, initial: false },
        { id: 'c3', label: 'CH-3', target: false, initial: false },
        { id: 'c4', label: 'CH-4', target: true, initial: false },
      ],
      solvedMsg: 'CH-2 & CH-4 active! Generator humming smoothly.',
    },
    {
      id: 'h10',
      question: 'The candle must stay lit, but the room fan is blowing air! How do you stop the draft?',
      bg: '#FFFBEB',
      ground: '#FDE68A',
      type: 'drag_away',
      blocker: { id: 'fan', kind: 'fan', label: 'Draft Fan', x: 250, y: 135, r: 44 },
      target: { id: 'candle', kind: 'candle', label: 'Candle', x: 115, y: 145 },
      props: [],
      solvedMsg: 'Moved the fan away! Candle flame stays steady.',
    },
    {
      id: 'h11',
      question: 'How do you repair the torn kite string? Seal the break with the right tool!',
      bg: '#E0F2FE',
      ground: '#BBF7D0',
      type: 'drag_to_target',
      target: { id: 'dam', kind: 'dam', label: 'Broken Pipe', x: 150, y: 138, r: 46 },
      props: [],
      items: [
        { id: 'tape', kind: 'tape', label: 'Duct Tape', x: 320, y: 150, correct: true },
        { id: 'scissors', kind: 'scissors', label: 'Scissors', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Patched with strong tape!',
    },
    {
      id: 'h12',
      question: 'The treasure envelope has a faint stamp and needs a gentle double-check. Open it up!',
      bg: '#FFF1F2',
      ground: '#FFE4E6',
      type: 'sequence',
      step1: { id: 'mirror_cover', kind: 'mirror_cover', label: 'Folder Cover', x: 145, y: 130, dragAway: true },
      step2Item: { id: 'glasses', kind: 'glasses', label: 'Lens', x: 320, y: 148 },
      step2Target: { id: 'book', kind: 'book', label: 'Secret Note', x: 145, y: 136, r: 46 },
      solvedMsg: 'Uncovered and decoded with the reading lens!',
    },
    {
      id: 'h13',
      question: 'First wake up the tired night owl, Wait—can you give the sleepy cat something to chase?',
      bg: '#FFF7ED',
      ground: '#FFEDD5',
      type: 'drag_to_target',
      target: { id: 'mouse', kind: 'mouse', label: 'Toy Mouse', x: 150, y: 152, r: 44 },
      props: [{ id: 'cat', kind: 'cat', label: 'Cat', x: 75, y: 148 }],
      items: [
        { id: 'cheese', kind: 'cheese', label: 'Bait Cheese', x: 320, y: 152, correct: true },
        { id: 'carrot', kind: 'carrot', label: 'Carrot', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Mouse popped out and the chase is on!',
    },
    {
      id: 'h14',
      question: 'Balance the heavy beam! Pick ONLY the combinations summing to target 10 (tap exact switches: 2, 3, 5).',
      bg: '#F8FAFC',
      ground: '#E2E8F0',
      type: 'multi_toggle',
      switches: [
        { id: 'w2', label: '+2', target: true, initial: false },
        { id: 'w3', label: '+3', target: true, initial: false },
        { id: 'w4', label: '+4', target: false, initial: true },
        { id: 'w5', label: '+5', target: true, initial: false },
      ],
      solvedMsg: '2 + 3 + 5 = 10! Vault lock released.',
    },
    {
      id: 'h15',
      question: 'How do you patch the cracked vase in the museum without water spilling?',
      bg: '#FDF4FF',
      ground: '#F5D0FE',
      type: 'drag_to_target',
      target: { id: 'pot', kind: 'pot', label: 'Cracked Pot', x: 150, y: 142, r: 44 },
      props: [],
      items: [
        { id: 'bandage', kind: 'bandage', label: 'Seal Strip', x: 320, y: 148, correct: true },
        { id: 'hammer', kind: 'hammer', label: 'Hammer', x: 320, y: 74, correct: false },
      ],
      solvedMsg: 'Carefully sealed! Museum piece saved.',
    },
  ],
};

// ============================================================================
// Interactive SVG Scene Renderer + Pointer Drag-and-Drop Controller
// ============================================================================
export default function BrainOutGame({ level, onBestUpdate }) {
  const puzzles = BRAIN_OUT_LEVELS[level] || BRAIN_OUT_LEVELS.easy;
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [solvedIds, setSolvedIds] = useState({});
  const [itemPositions, setItemPositions] = useState({});
  const [tapCount, setTapCount] = useState(0);
  const [step1Done, setStep1Done] = useState(false);
  const [switchStates, setSwitchStates] = useState({});
  const [feedback, setFeedback] = useState('');
  const [draggingId, setDraggingId] = useState(null);

  const svgRef = useRef(null);
  const dragMetaRef = useRef(null);
  const latestPosRef = useRef({});

  const puzzle = puzzles[puzzleIdx] || puzzles[0];
  const isSolved = Boolean(solvedIds[puzzle.id]);
  const levelSolvedCount = puzzles.filter((p) => solvedIds[p.id]).length;

  // Reset puzzle-local state cleanly whenever puzzle or difficulty changes
  useEffect(() => {
    setTapCount(0);
    setStep1Done(false);
    setFeedback('');
    setDraggingId(null);

    const initPos = {};
    (puzzle.items || []).forEach((it) => {
      initPos[it.id] = { x: it.x, y: it.y };
    });
    if (puzzle.blocker) {
      initPos[puzzle.blocker.id] = { x: puzzle.blocker.x, y: puzzle.blocker.y };
    }
    if (puzzle.step1?.dragAway) {
      initPos[puzzle.step1.id] = { x: puzzle.step1.x, y: puzzle.step1.y };
    }
    if (puzzle.step2Item) {
      initPos[puzzle.step2Item.id] = { x: puzzle.step2Item.x, y: puzzle.step2Item.y };
    }
    (puzzle.decoyItems || []).forEach((it) => {
      initPos[it.id] = { x: it.x, y: it.y };
    });
    latestPosRef.current = initPos;
    setItemPositions(initPos);

    if (puzzle.type === 'multi_toggle') {
      const initSw = {};
      puzzle.switches.forEach((sw) => {
        initSw[sw.id] = Boolean(sw.initial);
      });
      setSwitchStates(initSw);
    } else {
      setSwitchStates({});
    }
  }, [puzzle]);

  useEffect(() => {
    setPuzzleIdx(0);
  }, [level]);

  const markSolved = () => {
    setSolvedIds((prev) => {
      if (prev[puzzle.id]) return prev;
      const next = { ...prev, [puzzle.id]: true };
      const total = puzzles.filter((p) => next[p.id]).length;
      onBestUpdate('brainout', level, total);
      return next;
    });
    setFeedback(puzzle.solvedMsg);
  };

  // Convert client pointer coordinates cleanly into SVG viewBox coordinates
  const clientDeltaToSvg = (dxPx, dyPx) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { dx: dxPx, dy: dyPx };
    }
    return {
      dx: (dxPx / rect.width) * VIEW_W,
      dy: (dyPx / rect.height) * VIEW_H,
    };
  };

  const getClientCoords = (e) => ({
    x: Number.isFinite(e.clientX) ? e.clientX : (e.touches?.[0]?.clientX ?? 0),
    y: Number.isFinite(e.clientY) ? e.clientY : (e.touches?.[0]?.clientY ?? 0),
  });

  const handlePointerDown = (e, itemObj, dragOptions = {}) => {
    if (isSolved || dragOptions.disabled || dragMetaRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const cur = latestPosRef.current[itemObj.id] || itemPositions[itemObj.id] || { x: itemObj.x, y: itemObj.y };
    const { x: startClientX, y: startClientY } = getClientCoords(e);
    try {
      if (e.pointerId !== undefined) {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    } catch (_) {
      // jsdom does not implement setPointerCapture
    }
    setDraggingId(itemObj.id);
    dragMetaRef.current = {
      id: itemObj.id,
      itemObj,
      dragOptions,
      startClientX,
      startClientY,
      startX: cur.x,
      startY: cur.y,
    };
  };

  const getDragProps = (itemObj, dragOptions = {}) => ({
    onPointerDown: (e) => handlePointerDown(e, itemObj, dragOptions),
    onMouseDown: (e) => handlePointerDown(e, itemObj, dragOptions),
  });

  const handlePointerMove = (e) => {
    const meta = dragMetaRef.current;
    if (!meta) return;
    e.preventDefault();
    const { x: cx, y: cy } = getClientCoords(e);
    const { dx, dy } = clientDeltaToSvg(cx - meta.startClientX, cy - meta.startClientY);
    const nx = Math.max(24, Math.min(VIEW_W - 24, meta.startX + dx));
    const ny = Math.max(24, Math.min(VIEW_H - 24, meta.startY + dy));
    latestPosRef.current[meta.id] = { x: nx, y: ny };
    setItemPositions((prev) => ({
      ...prev,
      [meta.id]: { x: nx, y: ny },
    }));
  };

  const handlePointerUp = () => {
    const meta = dragMetaRef.current;
    if (!meta) return;
    dragMetaRef.current = null;
    setDraggingId(null);

    const pos = latestPosRef.current[meta.id] || itemPositions[meta.id] || { x: meta.startX, y: meta.startY };
    const { itemObj, dragOptions } = meta;

    // Case 1: drag_to_target
    if (puzzle.type === 'drag_to_target') {
      const dist = Math.hypot(pos.x - puzzle.target.x, pos.y - puzzle.target.y);
      if (dist <= puzzle.target.r + 14) {
        if (itemObj.correct) {
          setItemPositions((prev) => ({
            ...prev,
            [meta.id]: { x: puzzle.target.x, y: puzzle.target.y },
          }));
          markSolved();
          return;
        } else {
          setFeedback(`Nope! ${itemObj.label} does not fix this.`);
        }
      }
      // Bounce back to original spot if not solved
      setItemPositions((prev) => ({
        ...prev,
        [meta.id]: { x: itemObj.x, y: itemObj.y },
      }));
      return;
    }

    // Case 2: drag_away (blocker must be dragged far enough away from target)
    if (puzzle.type === 'drag_away') {
      const dist = Math.hypot(pos.x - puzzle.target.x, pos.y - puzzle.target.y);
      if (dist >= 72) {
        markSolved();
      } else {
        setFeedback('Drag it further away to clear the path!');
      }
      return;
    }

    // Case 3: sequence
    if (puzzle.type === 'sequence') {
      if (dragOptions.isStep1Blocker) {
        const dist = Math.hypot(pos.x - puzzle.step1.x, pos.y - puzzle.step1.y);
        if (dist >= 62) {
          setStep1Done(true);
          setFeedback('Nice! Something was hidden underneath...');
        }
        return;
      }
      if (dragOptions.isStep2) {
        const target = puzzle.step2Target || { x: puzzle.step1.x, y: puzzle.step1.y, r: 48 };
        const dist = Math.hypot(pos.x - target.x, pos.y - target.y);
        if (dist <= (target.r || 48) + 14) {
          if (!step1Done) {
            setFeedback(puzzle.step1.actionLabel || 'Complete the first step before dragging!');
            setItemPositions((prev) => ({
              ...prev,
              [meta.id]: { x: itemObj.x, y: itemObj.y },
            }));
            return;
          }
          if (dragOptions.isDecoy) {
            setFeedback(`Not ${itemObj.label}! Try the right object.`);
            setItemPositions((prev) => ({
              ...prev,
              [meta.id]: { x: itemObj.x, y: itemObj.y },
            }));
            return;
          }
          setItemPositions((prev) => ({
            ...prev,
            [meta.id]: { x: target.x, y: target.y },
          }));
          markSolved();
          return;
        }
        setItemPositions((prev) => ({
          ...prev,
          [meta.id]: { x: itemObj.x, y: itemObj.y },
        }));
      }
    }
  };

  const handleMultiTap = () => {
    if (isSolved || puzzle.type !== 'multi_tap') return;
    const next = tapCount + 1;
    setTapCount(next);
    if (next >= puzzle.tapTarget.needed) {
      markSolved();
    } else {
      setFeedback(`Keep going! (${next}/${puzzle.tapTarget.needed})`);
    }
  };

  const handleSequenceTapStep1 = () => {
    if (isSolved || puzzle.type !== 'sequence' || puzzle.step1.dragAway || step1Done) return;
    setStep1Done(true);
    setFeedback('Opened! Now drag the right object in.');
  };

  const handleToggleSwitch = (swId) => {
    if (isSolved || puzzle.type !== 'multi_toggle') return;
    setSwitchStates((prev) => {
      const next = { ...prev, [swId]: !prev[swId] };
      const allMatched = puzzle.switches.every((sw) => Boolean(next[sw.id]) === sw.target);
      if (allMatched) {
        markSolved();
      }
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Status Bar — No Clue Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span
          className="text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          Puzzle {puzzleIdx + 1} / {puzzles.length}
        </span>
        <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
          Solved in {level}: <strong style={{ color: 'var(--success)' }}>{levelSolvedCount} / {puzzles.length}</strong>
        </div>
      </div>

      {/* Plain Uniform Question Sentence (No Highlighted Word & No Clue) */}
      <div
        className="rounded-2xl border px-4 py-3.5 text-center"
        style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)' }}
      >
        <p className="text-sm sm:text-base font-extrabold leading-relaxed" style={{ color: 'var(--text)' }}>
          {puzzle.question}
        </p>
      </div>

      {/* Interactive Illustrated SVG Scene */}
      <div className="select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onMouseLeave={handlePointerUp}
          className="w-full max-w-lg mx-auto rounded-2xl border shadow-inner touch-none"
          style={{
            borderColor: isSolved ? 'var(--success)' : 'var(--border)',
            background: puzzle.bg,
          }}
        >
          {/* Ground horizon */}
          <rect
            x="0"
            y="164"
            width={VIEW_W}
            height={VIEW_H - 164}
            fill={puzzle.ground}
          />

          {/* Decorative stars for night scenes */}
          {(puzzle.bg === '#0F172A' || puzzle.bg === '#1E293B' || puzzle.bg === '#1E1B4B') && (
            <g fill="#FDE68A" opacity="0.65">
              <circle cx="42" cy="34" r="1.8" />
              <circle cx="112" cy="24" r="1.4" />
              <circle cx="242" cy="30" r="2" />
              <circle cx="355" cy="40" r="1.6" />
              <circle cx="285" cy="18" r="1.3" />
            </g>
          )}

          {/* Static Decorative / Contextual Props */}
          {(puzzle.props || []).map((pr) => (
            <g key={pr.id} transform={`translate(${pr.x}, ${pr.y})`}>
              <SceneObjectArt kind={pr.kind} state={{ warm: isSolved }} />
            </g>
          ))}

          {/* DRAG-TO-TARGET SCENE */}
          {puzzle.type === 'drag_to_target' && (
            <>
              <g
                transform={`translate(${puzzle.target.x}, ${puzzle.target.y})`}
                aria-label={puzzle.target.label}
              >
                <SceneObjectArt
                  kind={puzzle.target.kind}
                  state={{
                    burning: isSolved,
                    out: isSolved,
                    open: isSolved,
                    lit: isSolved,
                    happy: isSolved,
                    painted: isSolved,
                    balanced: isSolved,
                    extracted: isSolved,
                    powered: isSolved,
                    readable: isSolved,
                    sealed: isSolved,
                    filled: isSolved,
                    broken: isSolved,
                    cooled: isSolved,
                    defused: isSolved,
                    fixed: isSolved,
                    charged: isSolved,
                    launched: isSolved,
                    grown: isSolved,
                  }}
                />
                {isSolved && puzzle.target.kind === 'icecream' && (
                  <g transform="translate(0, -34)">
                    <SceneObjectArt kind="umbrella" />
                  </g>
                )}
              </g>

              {(puzzle.items || []).map((it) => {
                const pos = itemPositions[it.id] || { x: it.x, y: it.y };
                const hideOnSolve = isSolved && it.correct && ['matchbox', 'bucket_water', 'key', 'umbrella', 'plank', 'carrot', 'battery', 'bone', 'paintbrush', 'weight_6', 'magnet', 'plug', 'glasses', 'sandbag', 'fish', 'hammer', 'fan', 'cheese', 'scissors', 'gear', 'tape', 'bandage'].includes(it.kind);
                if (hideOnSolve) return null;
                return (
                  <g
                    key={it.id}
                    transform={`translate(${pos.x}, ${pos.y}) ${draggingId === it.id ? 'scale(1.08)' : ''}`}
                    style={{ cursor: isSolved ? 'default' : 'grab' }}
                    role="button"
                    tabIndex={0}
                    aria-label={it.label}
                    {...getDragProps(it)}
                  >
                    <circle cx="0" cy="0" r="28" fill="transparent" />
                    <SceneObjectArt kind={it.kind} />
                  </g>
                );
              })}
            </>
          )}

          {/* DRAG-AWAY SCENE */}
          {puzzle.type === 'drag_away' && (
            <>
              <g transform={`translate(${puzzle.target.x}, ${puzzle.target.y})`} aria-label={puzzle.target.label}>
                <SceneObjectArt
                  kind={puzzle.target.kind}
                  state={{ awake: isSolved, bloomed: isSolved }}
                />
              </g>
              {puzzle.blocker && (
                <g
                  transform={`translate(${(itemPositions[puzzle.blocker.id] || puzzle.blocker).x}, ${(itemPositions[puzzle.blocker.id] || puzzle.blocker).y})`}
                  style={{ cursor: isSolved ? 'default' : 'grab' }}
                  role="button"
                  tabIndex={0}
                  aria-label={puzzle.blocker.label}
                  {...getDragProps(puzzle.blocker)}
                >
                  <circle cx="0" cy="0" r="34" fill="transparent" />
                  <SceneObjectArt kind={puzzle.blocker.kind} />
                </g>
              )}
            </>
          )}

          {/* MULTI-TAP SCENE */}
          {puzzle.type === 'multi_tap' && puzzle.tapTarget && (
            <g
              transform={`translate(${puzzle.tapTarget.x}, ${puzzle.tapTarget.y})`}
              style={{ cursor: isSolved ? 'default' : 'pointer' }}
              role="button"
              tabIndex={0}
              aria-label={puzzle.tapTarget.label}
              onClick={handleMultiTap}
            >
              <circle cx="0" cy="0" r="40" fill="transparent" />
              <SceneObjectArt
                kind={puzzle.tapTarget.kind}
                state={{
                  taps: tapCount,
                  maxTaps: puzzle.tapTarget.needed,
                  hatched: isSolved,
                  dropped: isSolved,
                  open: isSolved,
                }}
              />
              {puzzle.tapTarget.kind === 'apple_tree' && isSolved && (
                <g transform="translate(22, 40)">
                  <SceneObjectArt kind="apple" />
                </g>
              )}
            </g>
          )}

          {/* SEQUENCE SCENE */}
          {puzzle.type === 'sequence' && (
            <>
              {puzzle.step2Target && (
                <g transform={`translate(${puzzle.step2Target.x}, ${puzzle.step2Target.y})`} aria-label={puzzle.step2Target.label}>
                  <SceneObjectArt
                    kind={puzzle.step2Target.kind}
                    state={{ open: isSolved, unlocked: isSolved, grown: isSolved, readable: isSolved }}
                  />
                </g>
              )}

              {/* Step 1 object: either clickable opener (fridge) or dragAway blocker (rock/bush/cover) */}
              {puzzle.step1 && (
                puzzle.step1.dragAway ? (
                  <>
                    {/* Underneath revealed item when dragged away */}
                    {puzzle.step2Item && (
                      <g
                        transform={`translate(${(itemPositions[puzzle.step2Item.id] || puzzle.step2Item).x}, ${(itemPositions[puzzle.step2Item.id] || puzzle.step2Item).y})`}
                        style={{ cursor: step1Done && !isSolved ? 'grab' : 'default' }}
                        role="button"
                        tabIndex={0}
                        aria-label={puzzle.step2Item.label}
                        {...getDragProps(puzzle.step2Item, { isStep2: true, disabled: !step1Done })}
                      >
                        <circle cx="0" cy="0" r="28" fill="transparent" />
                        <SceneObjectArt kind={puzzle.step2Item.kind} />
                      </g>
                    )}
                    <g
                      transform={`translate(${(itemPositions[puzzle.step1.id] || puzzle.step1).x}, ${(itemPositions[puzzle.step1.id] || puzzle.step1).y})`}
                      style={{ cursor: isSolved ? 'default' : 'grab' }}
                      role="button"
                      tabIndex={0}
                      aria-label={puzzle.step1.label}
                      {...getDragProps(puzzle.step1, { isStep1Blocker: true })}
                    >
                      <circle cx="0" cy="0" r="34" fill="transparent" />
                      <SceneObjectArt kind={puzzle.step1.kind} />
                    </g>
                  </>
                ) : (
                  <g
                    transform={`translate(${puzzle.step1.x}, ${puzzle.step1.y})`}
                    style={{ cursor: !step1Done && !isSolved ? 'pointer' : 'default' }}
                    role="button"
                    tabIndex={0}
                    aria-label={puzzle.step1.label}
                    onClick={handleSequenceTapStep1}
                  >
                    <SceneObjectArt kind={puzzle.step1.kind} state={{ open: step1Done || isSolved }} />
                  </g>
                )
              )}

              {/* Step 2 draggable item (if not underneath dragAway blocker) */}
              {!puzzle.step1?.dragAway && puzzle.step2Item && !isSolved && (
                <g
                  transform={`translate(${(itemPositions[puzzle.step2Item.id] || puzzle.step2Item).x}, ${(itemPositions[puzzle.step2Item.id] || puzzle.step2Item).y})`}
                  style={{ cursor: 'grab' }}
                  role="button"
                  tabIndex={0}
                  aria-label={puzzle.step2Item.label}
                  {...getDragProps(puzzle.step2Item, { isStep2: true })}
                >
                  <circle cx="0" cy="0" r="28" fill="transparent" />
                  <SceneObjectArt kind={puzzle.step2Item.kind} />
                </g>
              )}

              {(puzzle.decoyItems || []).map((it) => {
                const pos = itemPositions[it.id] || { x: it.x, y: it.y };
                return (
                  <g
                    key={it.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    style={{ cursor: isSolved ? 'default' : 'grab' }}
                    role="button"
                    tabIndex={0}
                    aria-label={it.label}
                    {...getDragProps(it, { isStep2: true, isDecoy: true })}
                  >
                    <circle cx="0" cy="0" r="26" fill="transparent" />
                    <SceneObjectArt kind={it.kind} />
                  </g>
                );
              })}
            </>
          )}

          {/* MULTI-TOGGLE CIRCUIT / SCALE PUZZLE */}
          {puzzle.type === 'multi_toggle' && (
            <g transform="translate(200, 114)">
              <rect x="-140" y="-56" width="280" height="112" rx="14" fill="#1E293B" stroke="#475569" strokeWidth="2.5" />
              {puzzle.switches.map((sw, idx) => {
                const count = puzzle.switches.length;
                const spacing = count === 3 ? 82 : 64;
                const sx = (idx - (count - 1) / 2) * spacing;
                const on = Boolean(switchStates[sw.id]);
                return (
                  <g
                    key={sw.id}
                    transform={`translate(${sx}, 0)`}
                    style={{ cursor: isSolved ? 'default' : 'pointer' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Switch ${sw.label}`}
                    onClick={() => handleToggleSwitch(sw.id)}
                  >
                    <circle cx="0" cy="-24" r="9" fill={on ? '#22C55E' : '#EF4444'} stroke="#0F172A" strokeWidth="2" />
                    <rect x="-18" y="-6" width="36" height="40" rx="8" fill={on ? '#16A34A' : '#334155'} stroke="#94A3B8" strokeWidth="1.8" />
                    <text x="0" y="18" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFFFF">{sw.label}</text>
                  </g>
                );
              })}
            </g>
          )}
        </svg>
      </div>

      {/* Feedback Banner */}
      {(isSolved || feedback) && (
        <div
          className="rounded-xl px-4 py-2.5 text-center text-xs sm:text-sm font-bold border"
          style={{
            backgroundColor: isSolved ? 'rgba(16,185,129,0.12)' : 'var(--surface-2)',
            borderColor: isSolved ? 'var(--success)' : 'var(--border)',
            color: isSolved ? 'var(--success)' : 'var(--text-muted)',
          }}
        >
          {isSolved ? `✅ Solved! ${puzzle.solvedMsg}` : feedback}
        </div>
      )}

      {/* Puzzle Navigation & Quick Level Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setPuzzleIdx((idx) => (idx - 1 + puzzles.length) % puzzles.length)}
          className="px-3.5 py-2 rounded-xl border text-xs font-bold"
          style={{ backgroundColor: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }}
        >
          ← Previous
        </button>

        <div className="flex flex-wrap justify-center gap-1">
          {puzzles.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPuzzleIdx(idx)}
              className="w-6 h-6 rounded-lg text-[10px] font-extrabold border transition"
              style={{
                backgroundColor: idx === puzzleIdx ? 'var(--primary)' : solvedIds[p.id] ? 'var(--success)' : 'var(--surface-2)',
                color: idx === puzzleIdx || solvedIds[p.id] ? '#FFFFFF' : 'var(--text-muted)',
                borderColor: 'var(--border)',
              }}
              aria-label={`Go to puzzle ${idx + 1}`}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPuzzleIdx((idx) => (idx + 1) % puzzles.length)}
          className="px-3.5 py-2 rounded-xl text-xs font-extrabold"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-contrast)' }}
        >
          Next Puzzle →
        </button>
      </div>
    </div>
  );
}

import React from 'react';

interface LaptekLogoIconProps {
  className?: string;
  glowOnHover?: boolean;
  withText?: boolean;
  size?: number;
}

/**
 * High-Tech LAPTEK Shield Emblem Icon
 * Reworked with cybernetic PCB circuit traces, amber/gold metallic gradients,
 * central computer mouse, rooftop apex, cogwheel and dynamic hover neon glow.
 */
export const LaptekLogoIcon: React.FC<LaptekLogoIconProps> = ({
  className = 'h-10 w-10',
  glowOnHover = true,
  withText = false,
  size,
}) => {
  return (
    <div
      className={`relative flex items-center justify-center select-none ${className} ${
        glowOnHover ? 'group' : ''
      }`}
      style={size ? { width: size, height: size } : undefined}
    >
      {/* Outer Neon Glow Aura that flares on hover */}
      <div
        className="pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-r from-amber-500/25 via-orange-500/30 to-yellow-400/25 blur-md opacity-50 transition-all duration-300 group-hover:opacity-100 group-hover:blur-lg group-hover:scale-125"
        aria-hidden="true"
      />

      {/* Cybernetic Shimmer / Light Beam Sweep on Hover */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl opacity-0 transition-opacity duration-300 group-hover:opacity-100 z-20"
        aria-hidden="true"
      >
        <div className="absolute -inset-full top-0 h-full w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent group-hover:animate-[pulse_1.5s_ease-in-out_infinite]" />
      </div>

      {/* SVG Vector Emblem */}
      <svg
        viewBox={withText ? "0 0 512 512" : "60 20 392 375"}
        className="relative z-10 h-full w-full drop-shadow-[0_2px_10px_rgba(245,158,11,0.25)] transition-all duration-300 group-hover:drop-shadow-[0_0_22px_rgba(249,115,22,0.95)] group-hover:scale-105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Amber Gold Gradient */}
          <linearGradient id="laptekGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="30%" stopColor="#fbbf24" />
            <stop offset="70%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>

          {/* Vibrant Circuit Gradient */}
          <linearGradient id="laptekCircuit" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="50%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>

          {/* Shield Edge Gradient */}
          <linearGradient id="laptekShieldBorder" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="30%" stopColor="#f59e0b" />
            <stop offset="75%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#7c2d12" />
          </linearGradient>

          {/* Inner Core Shield Radial Gradient */}
          <radialGradient id="laptekInnerCore" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#2b1a10" />
            <stop offset="60%" stopColor="#14151e" />
            <stop offset="100%" stopColor="#090a0f" />
          </radialGradient>

          {/* Glow Filter */}
          <filter id="circuitGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Ambient Core Shield Halo */}
        <circle cx="256" cy="220" r="110" fill="#f97316" opacity="0.12" filter="url(#circuitGlow)" />

        {/* ======================================================== */}
        {/* 1. PCB CIRCUIT BOARD TRACES & SOLDER PADS (Top & Sides)  */}
        {/* ======================================================== */}
        <g
          stroke="url(#laptekCircuit)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#circuitGlow)"
          className="transition-all duration-300 group-hover:stroke-[#fbbf24]"
        >
          {/* Top Center Lead */}
          <path d="M 256 100 L 256 38" />
          <circle cx="256" cy="34" r="6" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" className="transition-all duration-300 group-hover:fill-white group-hover:r-7" />

          {/* Top Left Leads */}
          <path d="M 226 106 L 226 62 L 204 62 L 204 46" />
          <circle cx="204" cy="42" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          <path d="M 188 114 L 188 80 L 158 80 L 158 64" />
          <circle cx="158" cy="60" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          {/* Top Right Leads */}
          <path d="M 286 106 L 286 62 L 308 62 L 308 46" />
          <circle cx="308" cy="42" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          <path d="M 324 114 L 324 80 L 354 80 L 354 64" />
          <circle cx="354" cy="60" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          {/* Left Lateral Circuits */}
          <path d="M 132 150 L 86 150 L 70 134" />
          <circle cx="66" cy="130" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          <path d="M 120 195 L 68 195" />
          <circle cx="62" cy="195" r="6" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />

          <path d="M 134 246 L 94 246 L 80 270 L 80 292" />
          <circle cx="80" cy="296" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          {/* Right Lateral Circuits */}
          <path d="M 380 150 L 426 150 L 442 134" />
          <circle cx="446" cy="130" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />

          <path d="M 392 195 L 444 195" />
          <circle cx="450" cy="195" r="6" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />

          <path d="M 378 246 L 418 246 L 432 270 L 432 292" />
          <circle cx="432" cy="296" r="5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
        </g>

        {/* ======================================================== */}
        {/* 2. DUAL-LAYER METALLIC SHIELD FRAME                      */}
        {/* ======================================================== */}
        {/* Outer Beveled Shield */}
        <path
          d="M 256 94 
             L 374 122 
             L 384 236 
             C 384 316 256 364 256 364 
             C 256 364 128 316 128 236 
             L 138 122 Z"
          fill="#13141d"
          stroke="url(#laptekShieldBorder)"
          strokeWidth="7"
          strokeLinejoin="round"
          className="transition-all duration-300 group-hover:stroke-amber-400"
        />

        {/* Inner Glowing Shield Border */}
        <path
          d="M 256 116 
             L 352 138 
             L 360 230 
             C 360 295 256 338 256 338 
             C 256 338 152 295 152 230 
             L 160 138 Z"
          fill="url(#laptekInnerCore)"
          stroke="#f59e0b"
          strokeWidth="4.5"
          strokeLinejoin="round"
          opacity="0.95"
        />

        {/* Inner Core Border Highlight */}
        <path
          d="M 256 130 
             L 338 150 
             L 344 226 
             C 344 278 256 316 256 316 
             C 256 316 168 278 168 226 
             L 174 150 Z"
          fill="#0c0d12"
          stroke="url(#laptekCircuit)"
          strokeWidth="2.5"
          opacity="0.85"
        />

        {/* Subtle Shield Core Radiance */}
        <path
          d="M 256 145 L 320 162 L 324 220 C 324 256 256 290 256 290 C 256 290 188 256 188 220 L 192 162 Z"
          fill="url(#laptekGold)"
          opacity="0.18"
          className="transition-opacity duration-300 group-hover:opacity-30"
        />

        {/* ======================================================== */}
        {/* 3. CENTER EMBLEM: ROOF, MOUSE, GEAR & CONNECTOR          */}
        {/* ======================================================== */}
        <g filter="url(#circuitGlow)">
          {/* House Roof (Gable Chevron) */}
          <path
            d="M 256 152 
               L 214 186 
               L 225 192 
               L 256 167 
               L 287 192 
               L 298 186 Z"
            fill="url(#laptekGold)"
          />
          <rect x="272" y="158" width="8" height="14" fill="url(#laptekGold)" rx="1.5" />

          {/* High-Tech Computer Mouse */}
          <g transform="translate(226, 196)">
            {/* Mouse Body Shell */}
            <rect
              x="0"
              y="0"
              width="60"
              height="84"
              rx="26"
              fill="#181924"
              stroke="url(#laptekGold)"
              strokeWidth="4"
              className="transition-all duration-300 group-hover:stroke-amber-300"
            />

            {/* Split Line between buttons */}
            <line x1="30" y1="0" x2="30" y2="34" stroke="#f59e0b" strokeWidth="2.5" />

            {/* Mouse Wheel */}
            <rect
              x="25"
              y="10"
              width="10"
              height="20"
              rx="5"
              fill="#f59e0b"
              stroke="#ffffff"
              strokeWidth="1.5"
              className="transition-all duration-300 group-hover:fill-white"
            />

            {/* Mouse Palm Grip Accent */}
            <ellipse cx="30" cy="58" rx="16" ry="12" fill="url(#laptekCircuit)" opacity="0.45" />
          </g>

          {/* Mechanical Gear Cog on the Right */}
          <g
            transform="translate(300, 240) scale(0.9)"
            stroke="url(#laptekGold)"
            strokeWidth="2"
            fill="url(#laptekGold)"
          >
            <circle cx="16" cy="16" r="8" fill="#14151e" stroke="url(#laptekGold)" strokeWidth="3" />
            <path d="M 14 2 L 18 2 L 18 6 L 14 6 Z" />
            <path d="M 14 26 L 18 26 L 18 30 L 14 30 Z" />
            <path d="M 2 14 L 6 14 L 6 18 L 2 18 Z" />
            <path d="M 26 14 L 30 14 L 30 18 L 26 18 Z" />
            <path d="M 6 6 L 9 9 L 6 12 L 3 9 Z" />
            <path d="M 23 23 L 26 26 L 23 29 L 20 26 Z" />
            <path d="M 6 26 L 9 23 L 12 26 L 9 29 Z" />
            <path d="M 26 6 L 23 9 L 26 12 L 29 9 Z" />
          </g>

          {/* Spanner/Circuit Lead on the Left */}
          <g
            transform="translate(186, 240) scale(0.9)"
            stroke="url(#laptekGold)"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          >
            <path d="M 18 4 L 18 28" />
            <path d="M 10 10 L 18 16 L 26 10" />
            <circle cx="18" cy="28" r="3" fill="#f59e0b" />
          </g>
        </g>

        {/* Lower Shield Wing Outlines */}
        <path
          d="M 194 340 L 256 384 L 318 340"
          stroke="url(#laptekShieldBorder)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity="0.85"
        />

        {/* ======================================================== */}
        {/* 4. OPTIONAL TYPOGRAPHY & DIVIDERS (When withText is on)  */}
        {/* ======================================================== */}
        {withText && (
          <g transform="translate(0, 390)">
            <line
              x1="120"
              y1="12"
              x2="392"
              y2="12"
              stroke="url(#laptekCircuit)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx="120" cy="12" r="6" fill="#f59e0b" stroke="#fff" strokeWidth="2" />
            <circle cx="392" cy="12" r="6" fill="#f59e0b" stroke="#fff" strokeWidth="2" />

            <text
              x="256"
              y="66"
              textAnchor="middle"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="900"
              fontSize="52"
              letterSpacing="9"
              fill="#14161f"
              stroke="url(#laptekGold)"
              strokeWidth="3"
            >
              LAPTEK
            </text>

            <line
              x1="160"
              y1="88"
              x2="352"
              y2="88"
              stroke="url(#laptekCircuit)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <circle cx="160" cy="88" r="5" fill="#f59e0b" stroke="#fff" strokeWidth="2" />
            <circle cx="352" cy="88" r="5" fill="#f59e0b" stroke="#fff" strokeWidth="2" />
          </g>
        )}
      </svg>
    </div>
  );
};

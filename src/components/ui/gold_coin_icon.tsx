'use client';

import React, { useId } from 'react';

export interface GoldCoinIconProps {
  /** Pixel width & height of the coin SVG (default 15px for crisp inline text pairing). */
  size?: number;
  className?: string;
  title?: string;
}

/**
 * High-contrast RPG Star Gold Coin SVG icon (Design 1).
 * Engineered to stay crisp and readable from 12px inline badges up to 48px showcase modals,
 * across dark HUDs, parchment quest boards, and golden buttons.
 */
export function GoldCoinIcon({ size = 15, className = '', title }: GoldCoinIconProps) {
  const uid = useId().replace(/:/g, '');
  const rimId = `gc-rim-${uid}`;
  const inId = `gc-in-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`inline-block align-[-0.18em] shrink-0 select-none ${className}`.trim()}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={rimId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="45%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id={inId} x1="7" y1="6" x2="25" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14.2" fill={`url(#${rimId})`} stroke="#78350f" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="10.2" fill={`url(#${inId})`} stroke="#b45309" strokeWidth="1.3" />
      <path
        d="M9.5 10.2C11.2 8.2 13.7 7.2 16.5 7.3"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.82"
      />
      <path
        d="M16 9.3L17.9 14.1L22.7 16L17.9 17.9L16 22.7L14.1 17.9L9.3 16L14.1 14.1Z"
        fill="#fffbeb"
        stroke="#92400e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const COIN_EMOJI_SPLIT_RE = /(💰|🪙)/g;

/**
 * Renders any dynamic string (API messages, toasts, labels) replacing `💰` / `🪙`
 * inline with `<GoldCoinIcon />` while keeping plain text intact.
 */
export function CoinText({
  text,
  size = 14,
  iconClassName = '',
}: {
  text: string;
  size?: number;
  iconClassName?: string;
}) {
  if (!text || (!text.includes('💰') && !text.includes('🪙'))) {
    return <>{text}</>;
  }
  const parts = text.split(COIN_EMOJI_SPLIT_RE);
  return (
    <>
      {parts.map((part, idx) =>
        part === '💰' || part === '🪙' ? (
          <GoldCoinIcon key={idx} size={size} className={iconClassName} />
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

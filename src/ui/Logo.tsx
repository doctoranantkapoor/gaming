import { GAME_NAME } from '../titan/brand';

/** Brand mark: a faceted gem with a play arrow struck through it, in neon. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="logo-mark">
      <defs>
        <linearGradient id="pf-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22e3c4" />
          <stop offset="0.5" stopColor="#7c5cff" />
          <stop offset="1" stopColor="#ff3d7f" />
        </linearGradient>
        <linearGradient id="pf-s" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M32 3 L57 18 L57 46 L32 61 L7 46 L7 18 Z" fill="url(#pf-g)" />
      <path d="M32 3 L57 18 L32 26 L7 18 Z" fill="url(#pf-s)" opacity="0.55" />
      <path d="M7 46 L32 38 L57 46 L32 61 Z" fill="#0b0a1a" opacity="0.22" />
      <path d="M25 20 L45 32 L25 44 Z" fill="#ffffff" />
      <path d="M25 20 L45 32 L25 32 Z" fill="#ffffff" opacity="0.6" />
    </svg>
  );
}

export function Logo({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <span className={`logo ${className ?? ''}`} translate="no">
      <LogoMark size={size} />
      <span className="wordmark">
        <b>{GAME_NAME}</b>
      </span>
    </span>
  );
}

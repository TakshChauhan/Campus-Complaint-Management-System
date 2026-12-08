import { useId } from 'react';
import './brand.css';

/**
 * CCMS "Voice to resolution" mark: a speech bubble (the student's voice) with a
 * check mark that starts inside it and breaks out of it (the resolution).
 * Static copies for the README and the favicon live in docs/branding/ and
 * public/favicon.svg; keep the paths below in step with them.
 *
 * Inline SVG (no extra request). A mask cuts a gap out of the bubble where the
 * check crosses it, so the mark works on any background without a halo.
 * `tone="dark"` is for forest backgrounds.
 */
const BUBBLE = 'M14 10h24a10 10 0 0 1 10 10v14a10 10 0 0 1-10 10H22l-10 10V43.4A10 10 0 0 1 4 34V20a10 10 0 0 1 10-10z';
const CHECK = 'M15 27l9 9L58 5';

const TONES = {
  light: { bubble: 'var(--forest-700)', check: 'var(--gold-500)' },
  dark: { bubble: 'var(--forest-50)', check: 'var(--gold-400)' },
} as const;

export function BrandMark({ size = 40, tone = 'light', className }: { size?: number; tone?: 'light' | 'dark'; className?: string }) {
  const maskId = `ccms-cut-${useId().replace(/:/g, '')}`;
  const c = TONES[tone];
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <path fill="none" stroke="#000" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" d={CHECK} />
      </mask>
      <path fill={c.bubble} mask={`url(#${maskId})`} d={BUBBLE} />
      <path fill="none" stroke={c.check} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" d={CHECK} />
    </svg>
  );
}

/** Mark + "CCMS" + a second line (tagline or university), as real text for screen readers and fonts. */
export function BrandLockup({
  tone = 'light',
  size = 40,
  secondary = 'Report. Resolve. Improve.',
  className,
}: { tone?: 'light' | 'dark'; size?: number; secondary?: string; className?: string }) {
  return (
    <span className={['brand-lockup', `brand-lockup--${tone}`, className].filter(Boolean).join(' ')}>
      <BrandMark size={size} tone={tone} />
      <span className="brand-lockup__text">
        <span className="brand-lockup__name">CCMS</span>
        <span className="brand-lockup__secondary">{secondary}</span>
      </span>
    </span>
  );
}

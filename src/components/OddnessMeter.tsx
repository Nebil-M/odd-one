import type { CSSProperties } from 'react';

const BANDS = ['white', 'black', 'blue', 'red', 'gold'] as const;

/**
 * Horizontal gauge from "crowd pick" (left, white) to "odd one" (right, gold),
 * using the target-face colours as the scale. `value` is 0–100 oddness.
 */
export function OddnessMeter({ value, armed }: { value: number | null; armed: boolean }) {
  const position = value === null ? 0 : Math.max(1.5, Math.min(98.5, value));
  return (
    <div
      className={`oddness-meter${value === null ? ' is-empty' : ''}${armed ? ' is-armed' : ''}`}
      role="meter"
      aria-label="Oddness"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? 0}
      aria-valuetext={value === null ? 'No reading' : `${value} out of 100`}
      style={{ '--needle': `${position}%` } as CSSProperties}
    >
      <div className="oddness-meter-head">
        <span>Oddness</span>
        <strong>{value === null ? '—' : value}</strong>
      </div>
      <div className="oddness-meter-track">
        {BANDS.map((band) => <span key={band} className={`oddness-band oddness-band--${band}`} />)}
        {value !== null && <span className="oddness-needle" />}
      </div>
      <div className="oddness-meter-scale" aria-hidden="true">
        <span>Crowd pick</span>
        <span>Odd one</span>
      </div>
    </div>
  );
}

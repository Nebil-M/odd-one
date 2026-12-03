import type { CSSProperties } from 'react';
import type { Shot } from '../lib/shot';

const BANDS = ['white', 'black', 'blue', 'red', 'gold'] as const;
const POINTS = ['5 pts', '10–20', '35', '50–65', '80–100'];

/**
 * The target face unrolled into a bar: white (outer rings, crowd picks) on the
 * left, gold (centre, deep cuts) on the right. The needle sits at the same
 * radius the arrow landed at, so its colour always matches the ring hit.
 */
export function OddnessMeter({ shot, armed }: { shot: Shot; armed: boolean }) {
  const onFace = shot.ring > 0;
  const radius = Math.hypot(shot.x, shot.y);
  const position = onFace ? Math.max(1.5, Math.min(98.5, (1 - radius) * 100)) : 0;
  return (
    <div
      className={`oddness-meter${onFace ? '' : ' is-empty'}${armed ? ' is-armed' : ''}`}
      role="meter"
      aria-label="Oddness"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(position)}
      aria-valuetext={onFace ? `${Math.round(position)} out of 100` : 'No reading'}
      style={{ '--needle': `${position}%` } as CSSProperties}
    >
      <div className="oddness-meter-head">
        <span>Oddness</span>
        <strong>{onFace ? '' : 'No reading'}</strong>
      </div>
      <div className="oddness-meter-track">
        {BANDS.map((band) => <span key={band} className={`oddness-band oddness-band--${band}`} />)}
        {onFace && <span className="oddness-needle" />}
      </div>
      <div className="oddness-meter-scale" aria-hidden="true">
        {POINTS.map((label) => <span key={label}>{label}</span>)}
      </div>
      <div className="oddness-meter-ends" aria-hidden="true">
        <span>Everyone says it</span>
        <span>Nobody says it</span>
      </div>
    </div>
  );
}

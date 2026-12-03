import type { RingZone } from '../lib/shot';

export type PlacedArrow = {
  id: string;
  x: number;
  y: number;
  zone: RingZone;
  label?: string;
  fresh?: boolean;
  dim?: boolean;
};

// World Archery ten-zone face, outermost first.
const RINGS: Array<{ r: number; fill: string; line: string }> = [
  { r: 1.0, fill: 'var(--ring-white)', line: 'var(--ink)' },
  { r: 0.9, fill: 'var(--ring-white)', line: 'var(--ink)' },
  { r: 0.8, fill: 'var(--ring-black)', line: 'var(--ring-white)' },
  { r: 0.7, fill: 'var(--ring-black)', line: 'var(--ring-white)' },
  { r: 0.6, fill: 'var(--ring-blue)', line: 'var(--ink)' },
  { r: 0.5, fill: 'var(--ring-blue)', line: 'var(--ink)' },
  { r: 0.4, fill: 'var(--ring-red)', line: 'var(--ink)' },
  { r: 0.3, fill: 'var(--ring-red)', line: 'var(--ink)' },
  { r: 0.2, fill: 'var(--ring-gold)', line: 'var(--ink)' },
  { r: 0.1, fill: 'var(--ring-gold)', line: 'var(--ink)' },
];

/** Front-on target face. `R` is the face radius in the parent SVG's units. */
export function TargetFace({
  cx,
  cy,
  R,
  arrows = [],
  numbered = false,
}: {
  cx: number;
  cy: number;
  R: number;
  arrows?: PlacedArrow[];
  numbered?: boolean;
}) {
  const stroke = Math.max(0.6, R / 140);
  return (
    <g className="target-face">
      {RINGS.map((ring) => (
        <circle key={ring.r} cx={cx} cy={cy} r={ring.r * R} fill={ring.fill} stroke={ring.line} strokeWidth={stroke} />
      ))}
      <circle cx={cx} cy={cy} r={0.05 * R} fill="none" stroke="var(--ink)" strokeWidth={stroke * 0.8} />
      <path
        d={`M${cx - 0.018 * R} ${cy}h${0.036 * R}M${cx} ${cy - 0.018 * R}v${0.036 * R}`}
        stroke="var(--ink)"
        strokeWidth={stroke * 0.8}
      />
      {numbered && [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
        const r = (1 - (n - 0.5) / 10) * R;
        const dark = n === 3 || n === 4;
        return (
          <text
            key={n}
            x={cx + r}
            y={cy}
            className="ring-number"
            fill={dark ? 'var(--ring-white)' : 'var(--ink)'}
            fontSize={R * 0.06}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {n}
          </text>
        );
      })}
      {arrows.map((arrow) => (
        <StuckArrow key={arrow.id} x={cx + arrow.x * R} y={cy + arrow.y * R} scale={(R / 100) * (arrow.fresh ? 1.35 : 1)} fresh={arrow.fresh} dim={arrow.dim} label={arrow.label} zone={arrow.zone} />
      ))}
    </g>
  );
}

/** An arrow seen from behind the shooting line: a hole plus fletching angled toward the viewer. */
export function StuckArrow({
  x,
  y,
  scale = 1,
  fresh = false,
  dim = false,
  label,
  zone,
}: {
  x: number;
  y: number;
  scale?: number;
  fresh?: boolean;
  dim?: boolean;
  label?: string;
  zone?: RingZone;
}) {
  const s = scale;
  return (
    <g className={`stuck-arrow${fresh ? ' is-fresh' : ''}${dim ? ' is-dim' : ''}`} transform={`translate(${x} ${y})`}>
      {fresh && <circle className={`impact-pulse impact-pulse--${zone ?? 'none'}`} r={6 * s} />}
      <circle r={3.2 * s} fill="var(--ink)" stroke="var(--ring-white)" strokeWidth={1.1 * s} />
      <g className="stuck-arrow-shaft">
        <line x1={0} y1={0} x2={-14 * s} y2={8 * s} stroke="var(--ink)" strokeWidth={2.4 * s} strokeLinecap="round" />
        <path d={`M${-10 * s} ${5.7 * s} l${-7 * s} ${-1 * s} l${1.6 * s} ${4 * s} z`} fill="var(--fletch)" stroke="var(--ink)" strokeWidth={0.8 * s} />
        <path d={`M${-10 * s} ${5.7 * s} l${-2.4 * s} ${6.4 * s} l${-3.2 * s} ${-2.4 * s} z`} fill="var(--fletch-2)" stroke="var(--ink)" strokeWidth={0.8 * s} />
      </g>
      {label && (
        <g className="arrow-label">
          <rect x={4 * s} y={-15 * s} width={(label.length * 6.4 + 8) * s} height={13 * s} rx={2 * s} />
          <text x={8 * s} y={-5.6 * s} fontSize={9 * s}>{label}</text>
        </g>
      )}
    </g>
  );
}

/** Standalone target used on home and results. */
export function Target({
  arrows = [],
  numbered = false,
  className,
  title,
}: {
  arrows?: PlacedArrow[];
  numbered?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <svg className={className} viewBox="-122 -122 244 244" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <rect className="target-boss" x={-120} y={-120} width={240} height={240} rx={8} />
      <TargetFace cx={0} cy={0} R={100} arrows={arrows} numbered={numbered} />
    </svg>
  );
}

export function RingChip({ zone, label }: { zone: RingZone; label: string }) {
  return <span className={`ring-chip ring-chip--${zone}${label ? '' : ' ring-chip--dot'}`}>{label}</span>;
}

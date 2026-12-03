/**
 * Maps an answer's curated rarity to where an arrow lands on a
 * ten-ring target face. Rarer answer → closer to the gold.
 *
 * Coordinates are in face units: (0,0) is the centre, radius 1 is the
 * edge of the white ring. Misses land on the straw boss outside r = 1.
 */

export type RingZone = 'gold' | 'red' | 'blue' | 'black' | 'white' | 'miss' | 'none';

export type Shot = {
  /** Unit-face coordinates; null when no arrow was loosed (skip / timeout). */
  x: number;
  y: number;
  /** 10..1 for rings, 11 for the inner X, 0 for a miss, -1 for no shot. */
  ring: number;
  zone: RingZone;
  /** 0–100, how odd the answer was (100 − rarity). Null without a valid answer. */
  oddness: number | null;
};

// Score tiers from scoreAnswer() mapped to the ring the arrow lands in.
const SCORE_TO_RING: Array<[score: number, ring: number]> = [
  [100, 11],
  [90, 10],
  [80, 9],
  [65, 8],
  [50, 7],
  [35, 5],
  [20, 4],
  [10, 3],
  [5, 2],
];

function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const RING_CENTRE: Record<number, number> = {
  11: 0.02, 10: 0.075, 9: 0.15, 8: 0.26, 7: 0.34, 6: 0.45, 5: 0.5, 4: 0.66, 3: 0.74, 2: 0.88, 1: 0.95,
};

export function ringZone(ring: number): RingZone {
  if (ring < 0) return 'none';
  if (ring === 0) return 'miss';
  if (ring >= 9) return 'gold';
  if (ring >= 7) return 'red';
  if (ring >= 5) return 'blue';
  if (ring >= 3) return 'black';
  return 'white';
}

export function ringName(ring: number): string {
  if (ring === 11) return 'X';
  if (ring <= 0) return 'M';
  return String(ring);
}

export function zoneLabel(zone: RingZone): string {
  switch (zone) {
    case 'gold': return 'Gold';
    case 'red': return 'Red';
    case 'blue': return 'Blue';
    case 'black': return 'Black';
    case 'white': return 'White';
    case 'miss': return 'Off the face';
    default: return 'No shot';
  }
}

export function zoneVerdict(zone: RingZone): string {
  switch (zone) {
    case 'gold': return 'Deep cut';
    case 'red': return 'Rare pick';
    case 'blue': return 'Solid odd one';
    case 'black': return 'Familiar';
    case 'white': return 'Crowd pick';
    default: return '';
  }
}

export function scoreToRing(score: number): number {
  for (const [threshold, ring] of SCORE_TO_RING) {
    if (score >= threshold) return ring;
  }
  return 0;
}

export function computeShot({
  seed,
  score,
  rarity,
  loosed,
}: {
  seed: string;
  score: number;
  rarity: number | null;
  /** false for skip / timeout: the archer never released. */
  loosed: boolean;
}): Shot {
  if (!loosed) return { x: 0, y: 0, ring: -1, zone: 'none', oddness: null };

  const h = hash(seed);
  const angle = ((h % 3600) / 3600) * Math.PI * 2;
  const jitter = ((h >>> 12) % 1000) / 1000; // 0..1 inside the ring

  if (rarity === null || score <= 0) {
    // Not a valid answer: the arrow thuds into the boss just off the face.
    const r = 1.08 + jitter * 0.07;
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r, ring: 0, zone: 'miss', oddness: null };
  }

  const ring = scoreToRing(score);
  // Each tier sits well inside its colour zone, never on a boundary line,
  // so the colour the arrow visibly lands in always matches the score.
  const centre = RING_CENTRE[ring] ?? 0.5;
  const spread = ring === 11 ? 0.01 : 0.012;
  const r = centre + (jitter * 2 - 1) * spread;
  return {
    x: Math.cos(angle) * r,
    y: Math.sin(angle) * r,
    ring,
    zone: ringZone(ring),
    oddness: Math.max(0, Math.min(100, 100 - rarity)),
  };
}

export function shareGlyph(zone: RingZone): string {
  switch (zone) {
    case 'gold': return '🟡';
    case 'red': return '🔴';
    case 'blue': return '🔵';
    case 'black': return '⚫';
    case 'white': return '⚪';
    case 'miss': return '❌';
    default: return '➖';
  }
}

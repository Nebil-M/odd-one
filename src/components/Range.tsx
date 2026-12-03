import { useEffect, useRef, useState } from 'react';
import { zoneLabel, type Shot } from '../lib/shot';
import { TargetFace, type PlacedArrow } from './Target';

const FACE = { cx: 520, cy: 124, R: 78 };
const NOCK_Y = 124;
const ARROW_LEN = 92;
const REST_NOCK_X = 156;
const FULL_DRAW_NOCK_X = 100;
const WIDE = [0, 22, 640, 250];
const CLOSE = [FACE.cx - 228, FACE.cy - 89, 456, 178];

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

type Stage = 'aim' | 'flying' | 'landed';

/**
 * The shooting line: an archer pictogram on the left, a target on its stand
 * on the right. While the player types, the archer draws the bow; when an
 * answer resolves, the arrow is loosed and lands where the answer's rarity
 * puts it.
 */
export function Range({
  tension,
  shot,
  shotKey,
  previous,
  remaining,
  onLanded,
}: {
  /** 0..1 draw weight while answering. */
  tension: number;
  /** The shot to fire, or null while answering. */
  shot: Shot | null;
  /** Changes once per question so the same shot never refires. */
  shotKey: string;
  /** Earlier arrows of this end, left in the face. */
  previous: PlacedArrow[];
  /** Arrows left in the quiver on the archer's back. */
  remaining: number;
  onLanded?: () => void;
}) {
  const [stage, setStage] = useState<Stage>('aim');
  const arrowRef = useRef<SVGGElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const landedCb = useRef(onLanded);
  landedCb.current = onLanded;

  const loosed = Boolean(shot && shot.ring >= 0);
  const draw = stage === 'aim' ? (shot && !loosed ? 0 : tension) : 0;
  const nockX = REST_NOCK_X - draw * (REST_NOCK_X - FULL_DRAW_NOCK_X);
  // After release the draw hand follows through past the jaw.
  const released = stage !== 'aim';
  const elbow = released ? { x: 58, y: 116 } : { x: 128 - 66 * draw, y: 140 - 22 * draw };
  const hand = released ? { x: 84, y: 112 } : { x: nockX, y: NOCK_Y };

  useEffect(() => {
    if (!shot) {
      setStage('aim');
      return;
    }
    if (shot.ring < 0) {
      setStage('aim');
      landedCb.current?.();
      return;
    }

    const end = { x: FACE.cx + shot.x * FACE.R, y: FACE.cy + shot.y * FACE.R };
    if (prefersReducedMotion()) {
      setStage('landed');
      landedCb.current?.();
      return;
    }

    setStage('flying');
    const start = { x: FULL_DRAW_NOCK_X + ARROW_LEN, y: NOCK_Y };
    const control = { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - 46 };
    const duration = 560;
    let frame = 0;
    const t0 = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      const u = 1 - t;
      const x = u * u * start.x + 2 * u * t * control.x + t * t * end.x;
      const y = u * u * start.y + 2 * u * t * control.y + t * t * end.y;
      const dx = 2 * u * (control.x - start.x) + 2 * t * (end.x - control.x);
      const dy = 2 * u * (control.y - start.y) + 2 * t * (end.y - control.y);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const scale = 1 - 0.5 * t;
      arrowRef.current?.setAttribute('transform', `translate(${x} ${y}) rotate(${angle}) scale(${scale})`);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        setStage('landed');
        landedCb.current?.();
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [shot, shotKey]);

  // Broadcast-style cut: once the arrow lands, push in on the target face.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (stage !== 'landed') {
      svg.setAttribute('viewBox', WIDE.join(' '));
      return;
    }
    if (prefersReducedMotion()) {
      svg.setAttribute('viewBox', CLOSE.join(' '));
      return;
    }
    let frame = 0;
    let t0 = 0;
    const delay = 260;
    const duration = 520;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.max(0, Math.min(1, (now - t0 - delay) / duration));
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      svg.setAttribute('viewBox', WIDE.map((value, index) => value + (CLOSE[index] - value) * e).join(' '));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  const arrows: PlacedArrow[] = previous.map((arrow) => ({ ...arrow, dim: true }));
  if (shot && loosed && stage === 'landed') {
    arrows.push({ id: `fresh-${shotKey}`, x: shot.x, y: shot.y, zone: shot.zone, fresh: true, label: shot.ring > 0 ? zoneLabel(shot.zone) : 'Miss' });
  }

  return (
    <svg ref={svgRef} className={`range range--${stage}${shot && !loosed ? ' range--rested' : ''}`} viewBox={WIDE.join(' ')} aria-hidden="true">
      {/* lane */}
      <line className="range-lane" x1="0" y1="258" x2="640" y2="258" />
      <line className="range-shooting-line" x1="40" y1="258" x2="40" y2="270" />
      {Array.from({ length: 11 }, (_, index) => (
        <line key={index} className="range-tick" x1={140 + index * 30} y1="258" x2={140 + index * 30} y2="263" />
      ))}

      {/* target stand + boss */}
      <g className={`range-target${stage === 'landed' ? ' is-hit' : ''}`}>
        <line className="range-stand" x1="452" y1="206" x2="428" y2="258" />
        <line className="range-stand" x1="588" y1="206" x2="612" y2="258" />
        <line className="range-stand" x1="520" y1="206" x2="520" y2="258" />
        <rect className="range-boss" x="426" y="30" width="188" height="188" rx="6" />
        <TargetFace cx={FACE.cx} cy={FACE.cy} R={FACE.R} arrows={arrows} />
      </g>

      {/* quiver on the archer's back, one fletching per arrow left */}
      <g className="archer-quiver">
        {Array.from({ length: Math.max(0, Math.min(7, remaining)) }, (_, index) => (
          <g key={index} transform={`rotate(-18 72 150) translate(${64 + index * 2.8} ${112 - (index % 2) * 4})`}>
            <line className="quiver-shaft" x1="0" y1="0" x2="0" y2="10" />
            <rect className={index % 2 ? 'quiver-fletch quiver-fletch--b' : 'quiver-fletch'} x="-1.6" y="-2" width="3.2" height="6" rx="0.8" />
          </g>
        ))}
        <rect x="62" y="118" width="22" height="64" rx="4" transform="rotate(-18 72 150)" />
      </g>

      {/* archer */}
      <g className="archer">
        <line x1="88" y1="190" x2="60" y2="256" />
        <line x1="88" y1="190" x2="114" y2="256" />
        <line x1="88" y1="190" x2="94" y2="130" />
        <circle className="archer-head" cx="99" cy="101" r="14" />
        <line x1="94" y1="130" x2="172" y2="124" />
        <polyline points={`94,130 ${elbow.x},${elbow.y} ${hand.x},${hand.y}`} />
      </g>
      <path className="bow" d="M156 56 Q 198 124 156 192" />
      <polyline className="bow-string" points={`156,56 ${nockX},${NOCK_Y} 156,192`} />

      {stage === 'aim' && (shot === null || loosed) && (
        <g transform={`translate(${nockX + ARROW_LEN} ${NOCK_Y})`}>
          <FlightArrow />
        </g>
      )}
      {stage === 'flying' && (
        <g ref={arrowRef} transform={`translate(${FULL_DRAW_NOCK_X + ARROW_LEN} ${NOCK_Y})`}>
          <FlightArrow />
        </g>
      )}
      {shot && !loosed && (
        <g className="grounded-arrow" transform="translate(196 255) rotate(-4)">
          <FlightArrow />
        </g>
      )}
    </svg>
  );
}

/** Side-on arrow with its tip at the origin, pointing along +x. */
function FlightArrow() {
  return (
    <g className="flight-arrow">
      <line x1={-ARROW_LEN} y1="0" x2="-8" y2="0" />
      <path className="flight-arrow-point" d="M0 0 L-11 -4.5 L-11 4.5 Z" />
      <path className="flight-arrow-fletch" d={`M${-ARROW_LEN + 2} 0 l-8 -7 h16 l6 7 z`} />
      <path className="flight-arrow-fletch flight-arrow-fletch--b" d={`M${-ARROW_LEN + 2} 0 l-8 7 h16 l6 -7 z`} />
    </g>
  );
}

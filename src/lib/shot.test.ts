import { describe, expect, it } from 'vitest';
import { computeShot, ringZone, scoreToRing } from './shot';
import { scoreAnswer } from './game';

describe('archer shot placement', () => {
  it('maps every score tier to a ring that gets closer to gold as answers get rarer', () => {
    const rarities = [1, 8, 15, 30, 45, 60, 75, 85, 95];
    const rings = rarities.map((rarity) => scoreToRing(scoreAnswer({ text: 'x', rarity })));
    expect(rings).toEqual([11, 10, 9, 8, 7, 5, 4, 3, 2]);
    expect(ringZone(rings[0])).toBe('gold');
    expect(ringZone(rings.at(-1)!)).toBe('white');
  });

  it('lands each arrow inside the radius band of its ring', () => {
    for (const rarity of [3, 9, 18, 33, 48, 63, 78, 88, 97]) {
      const score = scoreAnswer({ text: 'x', rarity });
      const shot = computeShot({ seed: `seed-${rarity}`, score, rarity, loosed: true });
      const r = Math.hypot(shot.x, shot.y);
      if (shot.ring === 11) {
        expect(r).toBeLessThan(0.05);
      } else {
        expect(r).toBeGreaterThan((10 - shot.ring) / 10);
        expect(r).toBeLessThan((11 - shot.ring) / 10);
      }
      expect(shot.oddness).toBe(100 - rarity);
    }
  });

  it('puts unlisted answers off the face and skips in the quiver', () => {
    const miss = computeShot({ seed: 'm', score: 0, rarity: null, loosed: true });
    expect(miss.zone).toBe('miss');
    expect(Math.hypot(miss.x, miss.y)).toBeGreaterThan(1);
    const skip = computeShot({ seed: 's', score: 0, rarity: null, loosed: false });
    expect(skip.zone).toBe('none');
    expect(skip.oddness).toBeNull();
  });

  it('is deterministic for a given seed', () => {
    const a = computeShot({ seed: 'same', score: 65, rarity: 30, loosed: true });
    const b = computeShot({ seed: 'same', score: 65, rarity: 30, loosed: true });
    expect(a).toEqual(b);
  });
});

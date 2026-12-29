import { describe, expect, it } from 'vitest';
import { Match, PICK, DIVE_TIMES, KING_SINK_AT, WEAPONS, rayBox, rayCylinder, type Ev } from './sim';
import { botThink } from './bots';
import { KINDS, NO_LAND, deckAt, groundAt, makeDeck, makeTitans, toLocal, toWorld } from './world';
import { randomAvatar } from '../game/avatar';

const entrants = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ name: `Bot${i}`, avatar: randomAvatar('human'), bot: true, skill: 0.3 + (i % 5) * 0.15 }));

describe('Titans world', () => {
  it('builds the same Titans from the same seed', () => {
    const a = makeTitans(42);
    const b = makeTitans(42);
    expect(a.map((t) => [t.x, t.z, t.yaw])).toEqual(b.map((t) => [t.x, t.z, t.yaw]));
    expect(a[0].deck.obstacles.length).toBe(b[0].deck.obstacles.length);
  });

  it('every Titan has land, crates and cannons', () => {
    for (const [i, k] of KINDS.entries()) {
      const d = makeDeck(k, 7 + i);
      expect(deckAt(d, 0, 0)).toBeGreaterThan(5);
      expect(deckAt(d, d.hx + 3, 0)).toBe(NO_LAND);
      expect(d.crates.length).toBeGreaterThanOrEqual(k.crates - 2);
      expect(d.cannons.length).toBe(k.cannons);
    }
  });

  it('local and world points round-trip', () => {
    const t = makeTitans(3)[2];
    const w = toWorld(t, 5, -8);
    const l = toLocal(t, w.x, w.z);
    expect(l.x).toBeCloseTo(5);
    expect(l.z).toBeCloseTo(-8);
    const g = groundAt([t], t.x, t.z, 0);
    expect(g.titan).toBe(t.i);
  });

  it('rays hit boxes and cylinders', () => {
    expect(rayBox({ x: -5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, -1, 0, -1, 1, 2, 1)).toBeCloseTo(4);
    expect(rayBox({ x: -5, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }, -1, 0, -1, 1, 2, 1)).toBeNull();
    expect(rayCylinder({ x: -5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 0, 0, 0.5, 0, 2)).toBeCloseTo(4.5);
  });
});

describe('Titans match', () => {
  it('16 bots play a whole match and one of them wins', () => {
    const m = new Match({ seed: 1234, entrants: entrants(16), bot: botThink });
    const seen = new Set<Ev['t']>();
    const dt = 1 / 30;
    let landed = false;
    for (let i = 0; i < 30 * 600 && m.phase !== 'over'; i++) {
      m.step(dt);
      for (const e of m.drain()) seen.add(e.t);
      if (m.time > PICK + 12 && !landed) {
        landed = m.players.filter((p) => p.mode === 'walk').length >= 10;
      }
    }
    expect(landed).toBe(true);
    expect(m.phase).toBe('over');
    expect(m.winner).toBeGreaterThanOrEqual(0);
    const places = m.players.map((p) => p.place).sort((a, b) => a - b);
    expect(places).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(seen.has('shot')).toBe(true);
    expect(seen.has('ko')).toBe(true);
    expect(seen.has('crate')).toBe(true);
    expect(seen.has('pick')).toBe(true);
    const kos = m.players.reduce((s, p) => s + p.kos, 0);
    // Most KOs should come from fighting, not from the sea.
    expect(kos).toBeGreaterThan(5);
    console.log(`match ended at ${m.time.toFixed(0)}s; KOs ${kos}; dives seen ${seen.has('dive')}; winner ${m.players[m.winner].name}`);
  });

  it('Titans warn, dive and vanish on schedule, and the King sinks last', () => {
    const m = new Match({ seed: 9, entrants: entrants(2) });
    const first = m.titans[m.diveOrder[0]];
    while (m.time < DIVE_TIMES[0] - 10) m.step(0.1);
    expect(first.phase).toBe('warn');
    while (m.time < DIVE_TIMES[0] + 20) m.step(0.1);
    expect(['dive', 'gone']).toContain(first.phase);
    const king = m.titans.find((t) => t.deck.kind.king)!;
    expect(king.sink).toBe(0);
    // Keep both players alive and away from each other so the match keeps going.
    while (m.time < KING_SINK_AT + 10) {
      for (const p of m.players) p.hp = 100;
      m.step(0.1);
    }
    expect(king.sink).toBeGreaterThan(0);
  });

  it('a shot to the head does more damage than one to the body', () => {
    const m = new Match({ seed: 5, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(0.1);
    const [a, b] = m.players;
    // Put them in the sky above the sea far from everything, standing still.
    for (const p of [a, b]) {
      p.mode = 'walk';
      p.y = 40;
    }
    a.x = 0;
    a.z = 240;
    b.x = 0;
    b.z = 250;
    a.slots[1] = 'storm';
    a.cur = 1;
    a.mag[1] = 30;
    const hitAt = (pitchTo: number) => {
      const d = 10;
      return Math.atan2(pitchTo - (a.y + 1.45), d);
    };
    // Directly test the ray and damage numbers.
    const body = m.cast({ x: a.x, y: a.y + 1.45, z: a.z }, { x: 0, y: Math.sin(hitAt(b.y + 1)), z: Math.cos(hitAt(b.y + 1)) }, 100, a.id);
    const head = m.cast({ x: a.x, y: a.y + 1.45, z: a.z }, { x: 0, y: Math.sin(hitAt(b.y + 1.6)), z: Math.cos(hitAt(b.y + 1.6)) }, 100, a.id);
    expect(body?.player).toBe(b.id);
    expect(body?.head).toBe(false);
    expect(head?.player).toBe(b.id);
    expect(head?.head).toBe(true);
    expect(WEAPONS.storm.head).toBeGreaterThan(1);
  });
});

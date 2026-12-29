import { describe, expect, it } from 'vitest';
import { Match, PICK, DIVE_TIMES, KING_SINK_AT, SECOND_CHANCE, WEAPONS, rayBox, rayCylinder, type Ev } from './sim';
import { botThink } from './bots';
import { KINDS, NO_LAND, deckAt, groundAt, makeDeck, makeTitans, titanLift, toLocal, toWorld } from './world';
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

describe('Titans: driving and second chances', () => {
  /** Put a player standing on a Titan's back, right next to its wheel. */
  const atWheel = (m: Match, ti: number, id = 0) => {
    const p = m.players[id];
    const h = m.helmWorld(ti);
    p.mode = 'walk';
    p.on = ti;
    p.x = h.x;
    p.z = h.z;
    p.y = m.support(h.x, h.z).h;
    return p;
  };

  it('a player at the wheel steers the Titan where they push, and faster', () => {
    const m = new Match({ seed: 21, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(1 / 60);
    const ti = m.titans.findIndex((t) => !t.deck.kind.king);
    const t = m.titans[ti];
    const p = atWheel(m, ti);
    expect(m.canDrive(p)).toBe(ti);
    p.cmd = { ...p.cmd, helm: true };
    m.step(1 / 60);
    expect(p.drive).toBe(ti);
    expect(m.driver(ti)).toBe(p.id);
    // Push the stick to the Titan's left (90° from where it heads) for a while.
    const want = t.yaw + Math.PI / 2;
    p.cmd = { ...p.cmd, helm: false, mx: Math.sin(want), mz: Math.cos(want) };
    for (let i = 0; i < 60 * 12; i++) {
      p.hp = 100;
      m.step(1 / 60);
    }
    expect(p.drive).toBe(ti);
    expect(Math.abs(Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)))).toBeLessThan(0.3);
    expect(t.sp).toBeGreaterThan(Math.min(7.5, t.deck.kind.speed * 2.5));
    // The driver stays at the wheel, on the Titan.
    const spot = m.driveSpot(ti);
    expect(Math.hypot(spot.x - p.x, spot.z - p.z)).toBeLessThan(0.05);
    // Jumping lets go of the wheel.
    p.cmd = { ...p.cmd, jump: true, mx: 0, mz: 0 };
    m.step(1 / 60);
    expect(p.drive).toBe(-1);
    p.cmd = { ...p.cmd, jump: false };
    m.step(1 / 60);
    expect(t.drive).toBeNull();
  });

  it('only one player can hold a wheel', () => {
    const m = new Match({ seed: 22, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(1 / 60);
    const ti = m.titans.findIndex((t) => !t.deck.kind.king);
    const a = atWheel(m, ti, 0);
    const b = atWheel(m, ti, 1);
    a.cmd = { ...a.cmd, helm: true };
    m.step(1 / 60);
    expect(a.drive).toBe(ti);
    a.cmd = { ...a.cmd, helm: false };
    expect(m.canDrive(b)).toBe(-1);
  });

  it('knocked out early: you parachute back in once; the next knock-out is final', () => {
    const m = new Match({ seed: 23, entrants: entrants(3) });
    while (m.phase === 'pick') m.step(1 / 60);
    const p = m.players[0];
    const evs: Ev[] = [];
    m.hurt(p, 500, 1, false, 'shot', 'storm');
    evs.push(...m.events);
    expect(p.alive).toBe(true);
    expect(p.mode).toBe('drop');
    expect(p.hp).toBe(100);
    expect(p.slots).toEqual(['zapper', null, null]);
    expect(m.players[1].kos).toBe(1);
    expect(evs.some((e) => e.t === 'ko' && e.p === 0 && e.back)).toBe(true);
    m.hurt(p, 500, 1, false, 'shot', 'storm');
    expect(p.alive).toBe(false);
    expect(p.place).toBe(3);
  });

  it('a knock-out after the first 90 seconds is final', () => {
    const m = new Match({ seed: 24, entrants: entrants(3) });
    while (m.time < SECOND_CHANCE + 1) {
      for (const q of m.players) q.hp = 100;
      m.step(0.1);
    }
    const p = m.players.find((q) => q.alive)!;
    m.hurt(p, 500, -1, false, 'shot', null);
    expect(p.alive).toBe(false);
  });
});

describe('Titans: buildings you can walk into', () => {
  /** A match paused in the play phase with one player put on a Titan that has houses. */
  const setup = () => {
    const m = new Match({ seed: 31, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(1 / 60);
    const ti = m.titans.findIndex((t) => t.deck.buildings.some((b) => b.kind === 'house') && !t.deck.kind.king);
    const t = m.titans[ti];
    // Keep the Titans still so local and world line up for the whole test.
    for (const tt of m.titans) (tt as { diveAt: number }).diveAt = Infinity;
    const b = t.deck.buildings.find((q) => q.kind === 'house')!;
    const p = m.players[0];
    m.players[1].mode = 'wait';
    const put = (lx: number, lz: number, ly?: number) => {
      const w = toWorld(t, lx, lz);
      p.mode = 'walk';
      p.on = ti;
      p.x = w.x;
      p.z = w.z;
      p.vx = p.vz = p.vy = 0;
      p.y = ly !== undefined ? ly + titanLift(t, m.time) : m.support(w.x, w.z, b.floor + titanLift(t, m.time) + 0.6).h;
    };
    /** Walk towards a local point for a while (re-aiming every step, as the Titan swims). */
    const walkTo = (lx: number, lz: number, secs: number) => {
      for (let i = 0; i < secs * 60; i++) {
        const w = toWorld(t, lx, lz);
        const dx = w.x - p.x;
        const dz = w.z - p.z;
        const d = Math.hypot(dx, dz);
        p.cmd = { ...p.cmd, mx: d > 0.2 ? dx / d : 0, mz: d > 0.2 ? dz / d : 0, sprint: false, jump: false };
        p.hp = 100;
        m.step(1 / 60);
      }
    };
    const local = () => {
      const l = toLocal(t, p.x, p.z);
      return { x: l.x, z: l.z, y: p.y - titanLift(t, m.time) };
    };
    return { m, t, ti, b, p, put, walkTo, local };
  };

  it('every house has rooms, two doors, stairs and loot inside', () => {
    for (const [i, k] of KINDS.entries()) {
      const d = makeDeck(k, 40 + i);
      const houses = d.buildings.filter((b) => b.kind === 'house');
      expect(houses.length).toBeGreaterThan(0);
      for (const b of houses) {
        expect(b.doors.length).toBe(2);
        expect(b.rooms.length).toBeGreaterThan(0);
        expect(b.stairs).not.toBeNull();
        expect(b.top - b.floor).toBeGreaterThan(3);
        const inside = d.crates.filter((c) => b.rooms.some((r) => c.x > r.x0 && c.x < r.x1 && c.z > r.z0 && c.z < r.z1));
        expect(inside.length).toBeGreaterThan(0);
      }
      if (k.king) expect(d.buildings.some((b) => b.kind === 'tower')).toBe(true);
    }
  });

  it('you walk in through the front door and out the back', () => {
    const { b, put, walkTo, local } = setup();
    const [front, back] = b.doors;
    put(front.x + front.nx * 2, front.z + front.nz * 2);
    walkTo(front.x - front.nx * 1.2, front.z - front.nz * 1.2, 2.5);
    let l = local();
    expect(b.rooms.some((r) => l.x > r.x0 && l.x < r.x1 && l.z > r.z0 && l.z < r.z1)).toBe(true);
    expect(l.y).toBeCloseTo(b.floor, 0);
    // Through the doorway between the rooms, and out the back.
    for (const g of b.gaps) walkTo(g.x, g.z, 3);
    walkTo(back.x - back.nx * 0.8, back.z - back.nz * 0.8, 3);
    walkTo(back.x + back.nx * 2, back.z + back.nz * 2, 2.5);
    l = local();
    expect(Math.hypot(l.x - (back.x + back.nx * 2), l.z - (back.z + back.nz * 2))).toBeLessThan(0.6);
  });

  it('walls stop you', () => {
    const { b, put, walkTo, local } = setup();
    const r = b.rooms[0];
    // Outside, next to the middle of a long wall: try to walk straight through it.
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const wide = r.x1 - r.x0 > r.z1 - r.z0;
    const ox = wide ? cx : b.lo.x - 1.2;
    const oz = wide ? b.lo.z - 1.2 : cz;
    put(ox, oz);
    walkTo(cx, cz, 2);
    const l = local();
    expect(l.x > r.x0 && l.x < r.x1 && l.z > r.z0 && l.z < r.z1).toBe(false);
  });

  it('bullets stop at walls but fly through windows and doors', () => {
    const { m, t, b } = setup();
    const lift = titanLift(t, m.time);
    const shoot = (fx: number, fz: number, y: number, tx: number, tz: number) => {
      const a = toWorld(t, fx, fz);
      const c = toWorld(t, tx, tz);
      const dx = c.x - a.x;
      const dz = c.z - a.z;
      const d = Math.hypot(dx, dz);
      const hit = m.cast({ x: a.x, y: y + lift, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d, -1, false);
      return hit ? hit.t / d : 1;
    };
    const win = b.holes.find((h) => !h.door)!;
    const y = (win.y0 + win.y1) / 2;
    // Through the window.
    expect(shoot(win.x + win.nx * 4, win.z + win.nz * 4, y, win.x - win.nx * 1, win.z - win.nz * 1)).toBe(1);
    // Beside the window, through solid wall.
    const sx = -win.nz;
    const sz = win.nx;
    const off = win.w / 2 + 0.5;
    expect(shoot(win.x + win.nx * 4 + sx * off, win.z + win.nz * 4 + sz * off, y, win.x - win.nx + sx * off, win.z - win.nz + sz * off)).toBeLessThan(1);
    // Through the front door.
    const door = b.holes.find((h) => h.door)!;
    expect(shoot(door.x + door.nx * 4, door.z + door.nz * 4, b.floor + 1.2, door.x - door.nx, door.z - door.nz)).toBe(1);
  });

  it('inside, you stand on the floor (not the roof); the outside stairs take you up to the roof', () => {
    const { m, t, b, put, walkTo, local } = setup();
    const r = b.rooms[0];
    const w = toWorld(t, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
    const lift = titanLift(t, m.time);
    expect(m.support(w.x, w.z, b.floor + lift + 1).h - lift).toBeCloseTo(b.floor, 3);
    expect(m.support(w.x, w.z).h - lift).toBeCloseTo(b.top, 3);
    const s = b.stairs!;
    put(s.foot.x, s.foot.z);
    walkTo(s.top.x, s.top.z, 4);
    walkTo(s.roof.x, s.roof.z, 2);
    expect(local().y).toBeCloseTo(b.top, 0);
  });

  it("you can climb the King's tower to the top", () => {
    const m = new Match({ seed: 33, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(1 / 60);
    for (const tt of m.titans) (tt as { diveAt: number }).diveAt = Infinity;
    const ti = m.titans.findIndex((t) => t.deck.kind.king);
    const t = m.titans[ti];
    const b = t.deck.buildings.find((q) => q.kind === 'tower')!;
    const p = m.players[0];
    m.players[1].mode = 'wait';
    const door = b.doors[0];
    const w0 = toWorld(t, door.x + door.nx * 2.5, door.z + door.nz * 2.5);
    Object.assign(p, { mode: 'walk', on: ti, x: w0.x, z: w0.z, vx: 0, vy: 0, vz: 0 });
    p.y = m.support(w0.x, w0.z, b.floor + titanLift(t, m.time) + 0.6).h;
    const walkTo = (lx: number, lz: number, secs: number) => {
      for (let i = 0; i < secs * 60; i++) {
        const w = toWorld(t, lx, lz);
        const dx = w.x - p.x;
        const dz = w.z - p.z;
        const d = Math.hypot(dx, dz);
        p.cmd = { ...p.cmd, mx: d > 0.2 ? dx / d : 0, mz: d > 0.2 ? dz / d : 0, jump: false, sprint: false };
        p.hp = 100;
        m.step(1 / 60);
      }
    };
    const y = () => p.y - titanLift(t, m.time);
    const { x: cx, z: cz } = b;
    walkTo(door.x, door.z + 1.2, 2);
    walkTo(cx - 0.6, cz - 2.0, 1.5);
    walkTo(cx - 2.1, cz - 2.45, 1.5);
    expect(y()).toBeCloseTo(b.floor, 0);
    walkTo(cx - 2.1, cz + 2.1, 3);
    expect(y()).toBeCloseTo(b.floor + 4.2, 0);
    walkTo(cx + 0.5, cz + 2.0, 2);
    walkTo(cx + 2.1, cz + 2.0, 1);
    walkTo(cx + 2.1, cz - 2.2, 3);
    expect(y()).toBeCloseTo(b.top, 0);
  });

  it('jumping indoors, you bump your head on the ceiling', () => {
    const { b, p, put, m, local } = setup();
    const r = b.rooms[0];
    put((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
    let maxY = 0;
    p.cmd = { ...p.cmd, mx: 0, mz: 0, jump: true };
    m.step(1 / 60);
    p.cmd = { ...p.cmd, jump: false };
    for (let i = 0; i < 90; i++) {
      m.step(1 / 60);
      maxY = Math.max(maxY, local().y);
    }
    expect(maxY + 1.8).toBeLessThanOrEqual(b.top - 0.3 + 0.01);
    expect(local().y).toBeCloseTo(b.floor, 1);
  });
});

describe('Titans: jet skis', () => {
  const setup = (seed = 41) => {
    const m = new Match({ seed, entrants: entrants(2) });
    while (m.phase === 'pick') m.step(1 / 60);
    for (const t of m.titans) (t as { diveAt: number }).diveAt = Infinity;
    m.players[1].mode = 'wait';
    return { m, p: m.players[0] };
  };
  const press = (m: Match, p: Match['players'][0], c: Partial<Match['players'][0]['cmd']>) => {
    p.cmd = { ...p.cmd, ...c };
    m.step(1 / 60);
    p.cmd = { ...p.cmd, helm: false, jump: false };
  };

  it('every Titan has jet skis parked in the water by its edge, and they move with it', () => {
    const { m } = setup();
    for (const t of m.titans) {
      const mine = m.skis.filter((k) => k.dock === t.i);
      expect(mine.length).toBeGreaterThanOrEqual(3);
      for (const k of mine) {
        const g = groundAt(m.titans, k.x, k.z, m.time);
        expect(g.h === NO_LAND || g.h < -0.6).toBe(true);
        // Close to the shore: a few steps from land.
        const l = toLocal(t, k.x, k.z);
        let near = false;
        for (let r = 0.5; r < 4.5; r += 0.5)
          for (let a = 0; a < Math.PI * 2; a += 0.2) if (deckAt(t.deck, l.x + Math.sin(a) * r, l.z + Math.cos(a) * r) !== NO_LAND) near = true;
        expect(near).toBe(true);
      }
    }
    const k = m.skis[0];
    const t = m.titans[k.dock];
    const before = toLocal(t, k.x, k.z);
    for (let i = 0; i < 300; i++) m.step(1 / 60);
    const after = toLocal(t, k.x, k.z);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
  });

  it('hop on from the shore, race to another Titan fast and dry, and run up onto its beach', () => {
    const { m, p } = setup();
    const from = m.titans.findIndex((t) => !t.deck.kind.king);
    const k = m.skis.find((q) => q.dock === from)!;
    const king = m.titans.find((t) => t.deck.kind.king)!;
    Object.assign(p, { mode: 'swim', on: -1, x: k.x + 1.5, z: k.z, y: -0.6, hp: 100 });
    press(m, p, { helm: true });
    expect(p.mode).toBe('ride');
    expect(p.ski).toBe(k.id);
    const start = m.time;
    let top = 0;
    for (let i = 0; i < 60 * 30 && p.mode === 'ride'; i++) {
      const dx = king.x - p.x;
      const dz = king.z - p.z;
      const d = Math.hypot(dx, dz);
      p.cmd = { ...p.cmd, mx: dx / d, mz: dz / d };
      m.step(1 / 60);
      top = Math.max(top, Math.hypot(p.vx, p.vz));
    }
    expect(top).toBeGreaterThan(18);
    expect(p.mode).toBe('walk');
    expect(p.on).toBe(king.i);
    expect(p.hp).toBe(100);
    expect(m.time - start).toBeLessThan(15);
    // The ski stays at the shore for the next person.
    expect(k.rider).toBe(-1);
    expect(Math.hypot(k.x - p.x, k.z - p.z)).toBeLessThan(6);
  });

  it('jump off into the sea, climb back on; only one rider per ski; a knock-out frees the ski', () => {
    const { m, p } = setup();
    const k = m.skis[2];
    // A loose ski out in open water, well away from every Titan.
    let spot = { x: 0, z: 0 };
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      const c = { x: Math.sin(a) * 235, z: Math.cos(a) * 235 };
      if (m.titans.every((t) => Math.hypot(t.x - c.x, t.z - c.z) > t.deck.reach + 30)) spot = c;
    }
    Object.assign(k, { dock: -1, x: spot.x, z: spot.z, v: 0 });
    Object.assign(p, { mode: 'swim', on: -1, x: k.x, z: k.z + 1, y: -0.6 });
    press(m, p, { helm: true });
    expect(p.mode).toBe('ride');
    press(m, p, { jump: true });
    expect(p.ski).toBe(-1);
    expect(p.mode).toBe('air');
    for (let i = 0; i < 90; i++) m.step(1 / 60);
    expect(p.mode).toBe('swim');
    const q = m.players[1];
    Object.assign(q, { mode: 'swim', on: -1, x: k.x - 1, z: k.z, y: -0.6, alive: true });
    press(m, q, { helm: true });
    expect(q.ski).toBe(k.id);
    Object.assign(p, { x: k.x + 1, z: k.z });
    press(m, p, { helm: true });
    expect(p.ski).not.toBe(k.id);
    ;(m as unknown as { time: number }).time = SECOND_CHANCE + 1;
    q.hp = 1;
    q.shield = 0;
    (m as unknown as { hurt: (...a: unknown[]) => void }).hurt(q, 50, p.id, false, 'shot', 'zapper');
    expect(q.alive).toBe(false);
    expect(k.rider).toBe(-1);
  });

  it("when a Titan dives, its parked skis float free (so you can still grab one)", () => {
    const { m } = setup();
    const ti = m.titans.findIndex((t) => !t.deck.kind.king);
    (m.titans[ti] as { diveAt: number }).diveAt = m.time + 0.1;
    for (let i = 0; i < 60 * 3; i++) m.step(1 / 60);
    const mine = m.skis.filter((k) => k.lx !== 0 && m.titans[ti].deck.docks.some((d) => d.x === k.lx && d.z === k.lz));
    expect(mine.length).toBeGreaterThan(0);
    for (const k of mine) expect(k.dock).toBe(-1);
  });
});


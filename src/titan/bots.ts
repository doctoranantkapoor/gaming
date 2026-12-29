/**
 * Computer players for Titans. They pick a Titan to land on, open crates, fight whoever they can
 * see, heal up, and escape when their Titan is about to dive (by cannon, by gliding across, or by
 * swimming to the nearest one). Skill (0..1) sets how well they aim and how fast they react.
 */
import { EYE, WEAPONS, type Match, type Player, type WeaponId } from './sim';
import { NO_LAND, titanLift, titanRadius, toLocal, toWorld, wrapAngle, type Building, type Spot } from './world';

interface Brain {
  think: number;
  goal: 'loot' | 'fight' | 'escape' | 'roam' | 'heal' | 'hunt';
  target: number;
  tx: number;
  tz: number;
  /** How high the thing we're walking to is (a crate upstairs, someone on a roof), if we know. */
  ty?: number;
  /** Local landing spot on the Titan we drop onto. */
  lx: number;
  lz: number;
  strafe: number;
  strafeT: number;
  errYaw: number;
  errPitch: number;
  react: number;
  burst: number;
  jump: number;
  stuckT: number;
  lastX: number;
  lastZ: number;
  escapeTo: number;
  cannon: number;
  hunted: { x: number; y: number; z: number; t: number } | null;
  landedAt?: number;
  hurtAt: number;
  hp: number;
}

function brain(m: Match, p: Player): Brain {
  if (!p.brain) {
    const t = m.titans[p.dropOn];
    p.brain = {
      think: 0,
      goal: 'loot',
      target: -1,
      tx: p.x,
      tz: p.z,
      lx: (Math.random() * 2 - 1) * t.deck.hx * 0.6,
      lz: (Math.random() * 2 - 1) * t.deck.hz * 0.6,
      strafe: Math.random() < 0.5 ? 1 : -1,
      strafeT: 0,
      errYaw: 0,
      errPitch: 0,
      react: 0,
      burst: 0,
      jump: 0,
      stuckT: 0,
      lastX: p.x,
      lastZ: p.z,
      escapeTo: -1,
      cannon: -1,
      hunted: null,
      hurtAt: -99,
      hp: p.hp + p.shield,
    } satisfies Brain;
  }
  return p.brain as Brain;
}

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;

/** Best weapon slot for this distance. */
function pickSlot(p: Player, dist: number): 0 | 1 | 2 {
  let best: 0 | 1 | 2 = 0;
  let bestScore = -1;
  p.slots.forEach((id, i) => {
    if (!id) return;
    const w = WEAPONS[id];
    const s = i as 0 | 1 | 2;
    if (p.mag[s] <= 0 && p.spare[s] <= 0) return;
    let score = w.tier;
    if (id === 'thunder') score += dist < 14 ? 3 : -2;
    if (id === 'sky') score += dist > 45 ? 3 : -1.5;
    if (id === 'buzz') score += dist < 30 ? 1 : -1;
    if (id === 'boom') score += dist > 10 && dist < 70 ? 1.5 : -3;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  });
  return best;
}

export function botThink(m: Match, p: Player, dt: number) {
  const b = brain(m, p);
  const c = p.cmd;
  c.fire = false;
  c.jump = false;
  c.reload = false;
  c.use = null;
  c.zoom = false;
  c.slot = -1;
  c.sprint = true;
  c.helm = false;

  // In the sky: glide down onto our chosen Titan (or the nearest safe one).
  if (p.mode === 'drop' || p.mode === 'glide' || p.mode === 'fly' || p.mode === 'wait') {
    let ti = p.dropOn;
    if (!m.safe(ti) || p.mode !== 'drop') {
      const g = m.support(p.x, p.z);
      ti = g.titan >= 0 && m.safe(g.titan) ? g.titan : nearestSafe(m, p);
    }
    if (ti >= 0) {
      const t = m.titans[ti];
      const w = ti === p.dropOn ? toWorld(t, b.lx, b.lz) : { x: t.x, z: t.z };
      steer(c, w.x - p.x, w.z - p.z, 1);
    }
    return;
  }

  // On a jet ski: head for a safe Titan and run up onto its beach.
  if (p.mode === 'ride') {
    let ti = b.escapeTo;
    if (ti < 0 || !m.safe(ti)) ti = b.escapeTo = nearestSafe(m, p);
    if (ti >= 0) {
      const t = m.titans[ti];
      steer(c, t.x - p.x, t.z - p.z, 1);
    }
    // Stuck against a high side: hop off and climb up.
    if (Math.hypot(p.vx, p.vz) < 1.2) {
      b.stuckT += dt;
      if (b.stuckT > 1.5) {
        c.jump = true;
        b.stuckT = 0;
      }
    } else b.stuckT = 0;
    return;
  }

  if (b.landedAt === undefined) b.landedAt = m.time;
  if (p.hp + p.shield < b.hp - 0.5) b.hurtAt = m.time;
  b.hp = p.hp + p.shield;
  b.think -= dt;
  b.strafeT -= dt;
  b.react -= dt;
  b.jump -= dt;
  const eye = { x: p.x, y: p.y + EYE, z: p.z };
  let foe: Player | null = b.target >= 0 ? m.players[b.target] : null;
  if (foe && !foe.alive) foe = null;

  if (b.think <= 0) {
    b.think = 0.22 + Math.random() * 0.12;
    // Who can we see?
    // Early on, bots are busy looting and only notice people close by (or who shoot them).
    const landedFor = m.time - (b.landedAt ?? m.time);
    const calm = landedFor < 45 + (1 - p.skill) * 25;
    const range = calm ? 11 : Math.min(28 + p.skill * 40, Math.max(40, ...p.slots.filter(Boolean).map((id) => WEAPONS[id as WeaponId].range * 0.9)));
    let best: Player | null = null;
    let bestD = Infinity;
    for (const q of m.players) {
      if (!q.alive || q.id === p.id || q.mode === 'wait') continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      const shotMe = q.id === p.lastHitBy && m.time - b.hurtAt < 4;
      // Rather pick on other computer players than on people.
      const dd = q.bot || shotMe ? d : d * 1.35;
      if ((d > range && !(shotMe && d < 70)) || dd > bestD) continue;
      // Notice people in front more easily than behind.
      const ang = Math.abs(wrapAngle(Math.atan2(q.x - p.x, q.z - p.z) - p.yaw));
      if (ang > 1.6 && d > 10 && !(q.id === p.lastHitBy && m.time - b.hurtAt < 4)) continue;
      if (!m.canSee(eye, { x: q.x, y: q.y + 1.2, z: q.z })) continue;
      best = q;
      bestD = dd;
    }
    if (best && (!foe || best.id !== foe.id)) {
      b.react = 0.75 - p.skill * 0.4 + Math.random() * 0.3;
      b.errYaw = gauss() * (0.32 - p.skill * 0.2);
      b.errPitch = gauss() * (0.16 - p.skill * 0.09);
      // Slower and shakier against real people, so a new player gets a chance to fight back.
      if (!best.bot) {
        b.react += 0.45;
        b.errYaw *= 1.6;
        b.errPitch *= 1.6;
      }
    }
    foe = best;
    b.target = best ? best.id : -1;
    if (best) b.hunted = { x: best.x, y: best.y, z: best.z, t: m.time };

    // What to do.
    const here = p.on >= 0 ? m.titans[p.on] : null;
    const danger = p.mode === 'swim' || (here && here.phase !== 'roam' && !here.deck.kind.king) || (here?.deck.kind.king && m.kingSinking && false);
    if (danger) {
      b.goal = 'escape';
      b.escapeTo = nearestSafe(m, p);
    } else if (!foe && ((p.hp < 60 && p.meds > 0) || (p.shield < 50 && p.juices > 0))) b.goal = 'heal';
    else if (foe) b.goal = 'fight';
    else if (!p.slots[1] || !p.slots[2] || Math.random() < 0.5) b.goal = 'loot';
    else if (b.hunted && m.time - b.hunted.t < 12 && Math.random() < p.skill) b.goal = 'hunt';
    else b.goal = 'roam';

    if (b.goal === 'loot') {
      const spot = nearestLoot(m, p);
      if (spot) {
        b.tx = spot.x;
        b.tz = spot.z;
        b.ty = spot.y;
      } else b.goal = 'roam';
    }
    if (b.goal === 'roam' && (Math.hypot(b.tx - p.x, b.tz - p.z) < 3 || Math.random() < 0.1)) {
      if (here) {
        // Somewhere on our Titan (not inside a wall); near the middle late in the match.
        const k = m.kingSinking && here.deck.kind.king ? 0.15 : 0.6;
        for (let tries = 0; tries < 6; tries++) {
          const lx = (Math.random() * 2 - 1) * here.deck.hx * k;
          const lz = (Math.random() * 2 - 1) * here.deck.hz * k;
          if (here.deck.buildings.some((q) => inRect(q.core, lx, lz, 1))) continue;
          const w = toWorld(here, lx, lz);
          b.tx = w.x;
          b.tz = w.z;
          b.ty = undefined;
          break;
        }
      }
    }
    if (b.goal === 'hunt' && b.hunted) {
      b.tx = b.hunted.x;
      b.tz = b.hunted.z;
      b.ty = b.hunted.y;
    }
  }

  // Moving.
  let mx = 0;
  let mz = 0;
  if (b.goal === 'escape') {
    const to = b.escapeTo >= 0 ? m.titans[b.escapeTo] : null;
    if (to) {
      const here0 = p.on >= 0 ? m.titans[p.on] : null;
      const touching = !!here0 && Math.hypot(to.x - here0.x, to.z - here0.z) < titanRadius(here0) + titanRadius(to) + 5;
      const ski = nearSki(m, p, p.mode === 'swim' ? 25 : 32);
      if (p.mode === 'swim') {
        // In the water: a jet ski close by beats swimming.
        if (ski) {
          steerTo(ski.x, ski.z);
          if (m.canRide(p) >= 0) c.helm = true;
        } else steerTo(to.x, to.z);
      } else if (p.drive >= 0 && here0) {
        // At the wheel: drive our Titan right up to the safe one, then let go and run across.
        if (touching) c.helm = true;
        else {
          const l = Math.hypot(to.x - here0.x, to.z - here0.z) || 1;
          mx = (to.x - here0.x) / l;
          mz = (to.z - here0.z) / l;
        }
      } else if (ski && !touching) {
        // A jet ski at the edge: run to it and hop on.
        walkTo(ski.x, ski.z);
        if (m.canRide(p) >= 0) c.helm = true;
      } else if (here0 && !touching && here0.phase === 'warn' && m.driver(here0.i) < 0 && Math.hypot(m.helmWorld(here0.i).x - p.x, m.helmWorld(here0.i).z - p.z) < 16) {
        // The wheel is close: grab it.
        const hw = m.helmWorld(here0.i);
        steerTo(hw.x, hw.z);
        if (m.canDrive(p) >= 0) c.helm = true;
      } else {
        // A cannon on this Titan, if there is one close enough; otherwise run for the edge nearest the safe Titan.
        const here = m.titans[p.on];
        let cw: { x: number; z: number } | null = null;
        let cd = Infinity;
        if (here)
          here.deck.cannons.forEach((_, ci) => {
            const w = m.cannonWorld(here.i, ci);
            const d = Math.hypot(w.x - p.x, w.z - p.z);
            if (d < cd) {
              cd = d;
              cw = w;
            }
          });
        const gap = Math.hypot(to.x - p.x, to.z - p.z) - to.deck.reach * 0.7;
        if (cw && (gap > 22 || cd < 25)) {
          const w = cw as { x: number; z: number };
          walkTo(w.x, w.z);
          if (cd < 1.6) {
            c.yaw = Math.atan2(to.x - p.x, to.z - p.z);
            c.jump = true;
            return;
          }
        } else walkTo(to.x, to.z);
      }
    }
  } else if (b.goal === 'fight' && foe) {
    const d = Math.hypot(foe.x - p.x, foe.z - p.z);
    const id = p.slots[p.cur]!;
    const want = id === 'thunder' ? 6 : id === 'sky' ? 40 : id === 'buzz' ? 12 : 18;
    const toX = (foe.x - p.x) / (d || 1);
    const toZ = (foe.z - p.z) / (d || 1);
    const close = d > want + 6 ? 1 : d < want - 4 ? -0.7 : 0;
    if (b.strafeT <= 0) {
      b.strafe = Math.random() < 0.5 ? 1 : -1;
      b.strafeT = 0.6 + Math.random() * 1.2;
    }
    mx = toX * close + -toZ * b.strafe * 0.8;
    mz = toZ * close + toX * b.strafe * 0.8;
    c.sprint = d > want + 10;
    if (p.skill > 0.5 && b.jump <= 0 && Math.random() < 0.02) {
      c.jump = true;
      b.jump = 2;
    }
  } else if (b.goal === 'heal') {
    if (p.hp < 60 && p.meds > 0) c.use = 'med';
    else if (p.juices > 0) c.use = 'juice';
  } else walkTo(b.tx, b.tz, b.ty);

  /** Head for a spot on foot: through doors, round houses and up or down stairs on the way. */
  function walkTo(x: number, z: number, y?: number) {
    const w = route(m, p, x, z, y);
    steerTo(w.x, w.z);
  }

  function steerTo(x: number, z: number) {
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.5) {
      mx = dx / d;
      mz = dz / d;
    }
  }

  // Don't walk off the edge into the sea by mistake.
  if (p.mode === 'walk' && b.goal !== 'escape' && (mx || mz)) {
    const ahead = m.support(p.x + mx * 3, p.z + mz * 3);
    if (ahead.h === NO_LAND || ahead.h < 0.3) {
      const here = m.titans[p.on];
      if (here) {
        mx = here.x - p.x;
        mz = here.z - p.z;
        const l = Math.hypot(mx, mz) || 1;
        mx /= l;
        mz /= l;
      }
    }
  }
  // Busy with something else: let go of the wheel.
  if (p.drive >= 0 && b.goal !== 'escape') c.helm = true;
  // Stuck against something: hop and sidestep.
  if (Math.hypot(p.x - b.lastX, p.z - b.lastZ) < 0.04 && (mx || mz) && p.mode === 'walk' && p.drive < 0) {
    b.stuckT += dt;
    if (b.stuckT > 0.6) {
      c.jump = true;
      b.strafe = -b.strafe;
      b.stuckT = 0;
      const sx = -mz * b.strafe;
      mz = mx * b.strafe;
      mx = sx;
    }
  } else b.stuckT = 0;
  b.lastX = p.x;
  b.lastZ = p.z;
  c.mx = mx;
  c.mz = mz;

  // Aiming and shooting.
  if (foe && b.goal === 'fight') {
    const d = Math.hypot(foe.x - p.x, foe.y - p.y, foe.z - p.z);
    const slot = pickSlot(p, d);
    if (slot !== p.cur) c.slot = slot;
    const w = WEAPONS[p.slots[p.cur]!];
    const lead = w.rocket ? d / 48 : 0;
    const ax = foe.x + foe.vx * lead;
    const az = foe.z + foe.vz * lead;
    const ay = foe.y + (Math.random() < p.skill * 0.25 ? 1.6 : 1.15);
    const wantYaw = Math.atan2(ax - p.x, az - p.z) + b.errYaw;
    const wantPitch = Math.atan2(ay - (p.y + EYE), Math.hypot(ax - p.x, az - p.z)) + b.errPitch;
    const turn = (3 + p.skill * 6) * dt;
    const dy = wrapAngle(wantYaw - c.yaw);
    c.yaw = wrapAngle(c.yaw + Math.max(-turn, Math.min(turn, dy)));
    c.pitch += Math.max(-turn, Math.min(turn, wantPitch - c.pitch));
    // Aim gets better the longer we track them, but never perfect (and worse far away).
    const floor = (0.05 - p.skill * 0.035) * (1 + d / 40) * (foe.bot ? 1 : 1.7);
    b.errYaw = b.errYaw * Math.exp(-dt * (0.4 + p.skill * 1.1)) + gauss() * floor * dt * 6;
    b.errPitch = b.errPitch * Math.exp(-dt * (0.4 + p.skill * 1.1)) + gauss() * floor * 0.5 * dt * 6;
    c.zoom = w.id === 'sky' && d > 30;
    b.burst -= dt;
    const onTarget = Math.abs(dy) < 0.12 + 2 / Math.max(4, d);
    if (b.react <= 0 && onTarget && d < w.range) {
      if (b.burst > -0.35 + p.skill * 0.3) c.fire = true;
      if (b.burst < -0.5) b.burst = 0.5 + p.skill;
    }
  } else {
    if (mx || mz) c.yaw = wrapAngle(c.yaw + wrapAngle(Math.atan2(mx, mz) - c.yaw) * Math.min(1, dt * 5));
    c.pitch *= 1 - Math.min(1, dt * 3);
    if (p.mag[p.cur] < WEAPONS[p.slots[p.cur]!].mag * 0.5) c.reload = true;
    if (p.cur === 0 && (p.slots[1] || p.slots[2])) c.slot = pickSlot(p, 20);
  }
}

function steer(c: Player['cmd'], dx: number, dz: number, k: number) {
  const d = Math.hypot(dx, dz);
  if (d < 1) {
    c.mx = c.mz = 0;
    return;
  }
  c.mx = (dx / d) * k;
  c.mz = (dz / d) * k;
  c.yaw = Math.atan2(dx, dz);
}

/* ---------------- finding the way in and out of houses ---------------- */

type Rect = { x0: number; z0: number; x1: number; z1: number };
type P2 = { x: number; z: number };

function inRect(r: Rect, x: number, z: number, pad = 0) {
  return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
}

/** Does the line from a to b cross this box (grown by pad)? */
function crosses(r: Rect, a: P2, b: P2, pad: number) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  for (const [p, q] of [
    [-dx, a.x - (r.x0 - pad)],
    [dx, r.x1 + pad - a.x],
    [-dz, a.z - (r.z0 - pad)],
    [dz, r.z1 + pad - a.z],
  ]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

const PAD = 0.5;

/** Walking on open ground: go round any house in the way (by its nearest corner). */
function around(bs: Building[], me: P2, to: P2): P2 {
  let hit: Building | null = null;
  let hd = Infinity;
  for (const b of bs) {
    if (inRect(b.core, me.x, me.z, PAD) || !crosses(b.core, me, to, PAD)) continue;
    const d = Math.hypot((b.core.x0 + b.core.x1) / 2 - me.x, (b.core.z0 + b.core.z1) / 2 - me.z);
    if (d < hd) {
      hd = d;
      hit = b;
    }
  }
  if (!hit) return to;
  const r = hit.core;
  const g = PAD + 0.9;
  let best = to;
  let bd = Infinity;
  for (const c of [
    { x: r.x0 - g, z: r.z0 - g },
    { x: r.x1 + g, z: r.z0 - g },
    { x: r.x0 - g, z: r.z1 + g },
    { x: r.x1 + g, z: r.z1 + g },
  ]) {
    if (crosses(r, me, c, PAD)) continue;
    const d = Math.hypot(c.x - me.x, c.z - me.z) + Math.hypot(to.x - c.x, to.z - c.z);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

/** Follow a path of spots (up or down stairs): the next spot after the stretch we're on. */
function follow(path: Spot[], me: P2, my: number): P2 {
  let bi = -1;
  let bd = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const c = path[i + 1];
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((me.x - a.x) * dx + (me.z - a.z) * dz) / l2));
    const d = Math.hypot(a.x + dx * t - me.x, a.z + dz * t - me.z, (a.y + (c.y - a.y) * t - my) * 1.5);
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  if (bi < 0 || bd > 1.6) return path[0];
  const next = path[bi + 1];
  if (Math.hypot(next.x - me.x, next.z - me.z) < 0.5 && bi + 2 < path.length) return path[bi + 2];
  return next;
}

type Place = { b: number; room: number; up: boolean } | null;

/** Which house (and room) a spot is in, or up on (a roof, the stairs, an upper floor). */
function placeOf(bs: Building[], x: number, z: number, y: number | undefined): Place {
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (!inRect(b.core, x, z)) continue;
    if (y !== undefined && y > b.floor + 1.2) return { b: i, room: -1, up: true };
    for (let r = 0; r < b.rooms.length; r++) if (inRect(b.rooms[r], x, z)) return { b: i, room: r, up: false };
    return null;
  }
  return null;
}

/**
 * Where to walk next on our way to (tx, ty, tz): in and out by the doors, between rooms by the
 * doorway, round houses, and up or down the stairs. No memory needed: it works it out every time.
 */
export function route(m: Match, p: Player, tx: number, tz: number, ty?: number): { x: number; z: number } {
  if (p.mode !== 'walk' || p.on < 0) return { x: tx, z: tz };
  const t = m.titans[p.on];
  const bs = t.deck.buildings;
  if (!bs.length) return { x: tx, z: tz };
  const lift = titanLift(t, m.time);
  const me = toLocal(t, p.x, p.z);
  const my = p.y - lift;
  const to = toLocal(t, tx, tz);
  const toY = ty === undefined ? undefined : ty - lift;
  const W = (q: P2) => toWorld(t, q.x, q.z);
  const pm = placeOf(bs, me.x, me.z, my);
  const pt = placeOf(bs, to.x, to.z, toY);

  // Up on a house: same level as the target? Straight there. Otherwise up or down the stairs.
  if (pm?.up) {
    const b = bs[pm.b];
    if (pt?.up && pt.b === pm.b && toY !== undefined && Math.abs(toY - my) < 1.4) return W(to);
    const goingUp = pt?.up && pt.b === pm.b && toY !== undefined && toY > my;
    return W(follow(goingUp ? b.path : [...b.path].reverse(), me, my));
  }
  // The target is up on a house: go round to its stairs and climb.
  if (pt?.up) {
    const b = bs[pt.b];
    const f = follow(b.path, me, my);
    return W(f === b.path[0] ? around(bs, me, f) : f);
  }
  // Inside a room.
  if (pm) {
    const b = bs[pm.b];
    if (pt && pt.b === pm.b) {
      if (pt.room === pm.room || !b.gaps.length) return W(to);
      return W(through(b.gaps[0], me, pt.room === 1 ? 1 : -1, to));
    }
    // Out by our room's door (or into the other room first, if ours has none).
    const door = b.doors.find((d) => d.room === pm.room);
    if (!door && b.gaps.length) return W(through(b.gaps[0], me, pm.room === 0 ? 1 : -1, to));
    if (door) return W(through(door, me, 1, null));
    return W(to);
  }
  // Outside, going in: to the door of the room it's in (or any door, and then the doorway).
  if (pt) {
    const b = bs[pt.b];
    const door = b.doors.find((d) => d.room === pt.room) ?? b.doors[0];
    const s = (me.x - door.x) * door.nx + (me.z - door.z) * door.nz;
    const lat = Math.abs(-(me.x - door.x) * door.nz + (me.z - door.z) * door.nx);
    if (s < 2.6 && s > -0.6 && lat < 0.4) return W({ x: door.x - door.nx * 1.1, z: door.z - door.nz * 1.1 });
    const out = { x: door.x + door.nx * 1.7, z: door.z + door.nz * 1.7 };
    return W(around(bs, me, out));
  }
  // Outside to outside: just go round any house in the way.
  return W(around(bs, me, to));
}

/**
 * Through a doorway (a door: dir 1 = out; a gap between rooms: dir 1 = from the first room into the
 * second). Line up with it first, then walk through, then on to `then`.
 */
function through(d: { x: number; z: number; nx: number; nz: number }, me: P2, dir: number, then: P2 | null): P2 {
  const nx = d.nx * dir;
  const nz = d.nz * dir;
  const s = (me.x - d.x) * nx + (me.z - d.z) * nz;
  const lat = Math.abs(-(me.x - d.x) * nz + (me.z - d.z) * nx);
  if (s > 0.35) return then ?? { x: d.x + nx * 1.7, z: d.z + nz * 1.7 };
  if (lat > 0.3 && s < -0.25) return { x: d.x - nx * 0.9, z: d.z - nz * 0.9 };
  return { x: d.x + nx * 1.7, z: d.z + nz * 1.7 };
}

/** The nearest free jet ski within reach (parked at our Titan, or loose in the water). */
function nearSki(m: Match, p: Player, r: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bd = r;
  for (const k of m.skis) {
    if (k.rider >= 0) continue;
    if (k.dock >= 0 && k.dock !== p.on && p.mode !== 'swim') continue;
    const d = Math.hypot(k.x - p.x, k.z - p.z);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best;
}

/** The nearest Titan that isn't diving (the King if nothing else). */
export function nearestSafe(m: Match, p: Player): number {
  let best = -1;
  let bd = Infinity;
  for (const t of m.titans) {
    if (t.i === p.on || !m.safe(t.i)) continue;
    const d = Math.hypot(t.x - p.x, t.z - p.z) - t.deck.reach * 0.6;
    if (d < bd) {
      bd = d;
      best = t.i;
    }
  }
  if (best < 0) best = m.titans.find((t) => t.deck.kind.king)?.i ?? -1;
  return best;
}

/** A crate or a useful thing on the ground, on our Titan, not too far. */
function nearestLoot(m: Match, p: Player): { x: number; y: number; z: number } | null {
  let best: { x: number; y: number; z: number } | null = null;
  let bd = 55;
  for (const c of m.crates) {
    if (c.open || c.titan !== p.on) continue;
    const w = m.crateWorld(c);
    const d = Math.hypot(w.x - p.x, w.z - p.z);
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  for (const l of m.loot) {
    if (l.taken || l.titan !== p.on) continue;
    if ('w' in l.what && (p.slots.includes(l.what.w) || (p.slots[1] && p.slots[2] && WEAPONS[l.what.w].tier <= Math.min(WEAPONS[p.slots[1]].tier, WEAPONS[p.slots[2]].tier)))) continue;
    if ('item' in l.what && ((l.what.item === 'med' && p.meds >= 5) || (l.what.item === 'juice' && p.juices >= 5))) continue;
    const w = m.lootWorld(l);
    const d = Math.hypot(w.x - p.x, w.z - p.z) * 0.8;
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  return best;
}

export { toLocal };

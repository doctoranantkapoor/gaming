/**
 * Computer players for Titans. They pick a Titan to land on, open crates, fight whoever they can
 * see, heal up, and escape when their Titan is about to dive (by cannon, by gliding across, or by
 * swimming to the nearest one). Skill (0..1) sets how well they aim and how fast they react.
 */
import { EYE, WEAPONS, type Match, type Player, type WeaponId } from './sim';
import { NO_LAND, titanRadius, toLocal, toWorld, wrapAngle } from './world';

interface Brain {
  think: number;
  goal: 'loot' | 'fight' | 'escape' | 'roam' | 'heal' | 'hunt';
  target: number;
  tx: number;
  tz: number;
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
  hunted: { x: number; z: number; t: number } | null;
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
    if (best) b.hunted = { x: best.x, z: best.z, t: m.time };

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
      } else b.goal = 'roam';
    }
    if (b.goal === 'roam' && (Math.hypot(b.tx - p.x, b.tz - p.z) < 3 || Math.random() < 0.1)) {
      if (here) {
        // Somewhere on our Titan; near the middle late in the match.
        const k = m.kingSinking && here.deck.kind.king ? 0.15 : 0.6;
        const w = toWorld(here, (Math.random() * 2 - 1) * here.deck.hx * k, (Math.random() * 2 - 1) * here.deck.hz * k);
        b.tx = w.x;
        b.tz = w.z;
      }
    }
    if (b.goal === 'hunt' && b.hunted) {
      b.tx = b.hunted.x;
      b.tz = b.hunted.z;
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
      if (p.mode === 'swim') steerTo(to.x, to.z);
      else if (p.drive >= 0 && here0) {
        // At the wheel: drive our Titan right up to the safe one, then let go and run across.
        if (touching) c.helm = true;
        else {
          const l = Math.hypot(to.x - here0.x, to.z - here0.z) || 1;
          mx = (to.x - here0.x) / l;
          mz = (to.z - here0.z) / l;
        }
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
          steerTo(w.x, w.z);
          if (cd < 1.6) {
            c.yaw = Math.atan2(to.x - p.x, to.z - p.z);
            c.jump = true;
            return;
          }
        } else steerTo(to.x, to.z);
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
  } else steerTo(b.tx, b.tz);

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
function nearestLoot(m: Match, p: Player): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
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

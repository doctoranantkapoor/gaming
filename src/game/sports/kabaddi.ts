/**
 * Kabaddi: take turns raiding. On your raid, drag to run into their half, touch defenders, and get
 * back over the middle line before your breath runs out — without being caught. On their raid, drag
 * to move your team and tap TACKLE when the raider is close: catch them with 2 or more players!
 */
import { circle, clamp, dist, gauss, label, lerp, onPointer, pick, rand, rrect, setupCanvas, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const C = { l: 20, r: 340, top: 30, bot: 500 };
const MID = (C.top + C.bot) / 2;
const RAIDS = 4;
const BREATH = 10;
const R = 11; // player radius
const GRAB = R * 2 + 4;

type V = { x: number; y: number };
interface Def {
  home: V;
  x: number;
  y: number;
  touched: boolean;
  grab: number;
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, level, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const hard = level === 'hard';
  const score: [number, number] = [0, 0];
  const marks: [string[], string[]] = [[], []];
  let raider: 0 | 1 = 0;
  let phase: 'raid' | 'after' | 'done' = 'raid';
  let clock = 0;
  let breath = BREATH;
  let flash = '';
  let golden = false;
  const me = { x: 180, y: MID + 26, tx: 180, ty: MID + 26 };
  let defs: Def[] = [];
  let shift = { x: 0, y: 0 };
  let dragLast: V | null = null;
  let entered = false;
  let caught = false;
  // Computer raider's plan.
  let plan: { target: number; back: boolean; wait: number } = { target: 0, back: false, wait: 0 };
  let tackleCool = 0;
  let tackleFlash = 0;

  const setup = () => {
    entered = false;
    caught = false;
    breath = BREATH;
    shift = { x: 0, y: 0 };
    tackleFlash = 0;
    if (raider === 0) {
      me.x = me.tx = 180;
      me.y = me.ty = MID + 26;
      defs = [0, 1, 2, 3, 4].map((i) => {
        const a = Math.PI * (0.15 + i * 0.175);
        const home = { x: 180 - Math.cos(a) * 125, y: MID - 70 - Math.sin(a) * 70 };
        return { home, x: home.x, y: home.y, touched: false, grab: 0 };
      });
    } else {
      me.x = 180;
      me.y = MID - 26;
      defs = [0, 1, 2, 3, 4].map((i) => {
        const a = Math.PI * (0.15 + i * 0.175);
        const home = { x: 180 - Math.cos(a) * 125, y: MID + 70 + Math.sin(a) * 70 };
        return { home, x: home.x, y: home.y, touched: false, grab: 0 };
      });
      plan = { target: pick([0, 1, 3, 4]), back: false, wait: rand(0.6, 1.4) };
    }
    phase = 'raid';
    hud();
  };

  const hud = () => {
    const pad = (m: string[]) => [...m, ...Array(Math.max(0, RAIDS - m.length)).fill('⚪')];
    let status = '';
    if (phase === 'raid')
      status = raider === 0 ? 'Your raid — drag to run in, touch, and get back!' : `${sides[1].name} is raiding — tap TACKLE when they’re close!`;
    else status = flash;
    const sub = raider === 0 ? `Breath: ${Math.ceil(breath)}s · touched: ${defs.filter((d) => d.touched).length}` : 'Drag to move your team. Catch the raider with 2 or more players.';
    ctx.hud({ status, sub: `${golden ? 'Golden raid! · ' : ''}${sub}`, scores: [String(score[0]), String(score[1])], marks: [pad(marks[0]), pad(marks[1])], turn: phase === 'done' ? null : raider });
  };

  const endRaid = (pts: number, defPts: number, text: string) => {
    if (phase !== 'raid') return;
    phase = 'after';
    const other = raider === 0 ? 1 : 0;
    score[raider] += pts;
    score[other] += defPts;
    marks[raider].push(pts > 0 ? `+${pts}` : defPts > 0 ? '❌' : '0');
    flash = text;
    const good = (raider === 0 && pts > 0) || (raider === 1 && defPts > 0);
    good ? sfx.cheer(pts >= 2 || defPts > 0) : pts > 0 || defPts > 0 ? sfx.wrong() : sfx.pop();
    hud();
    t.after(1.6, next);
  };

  const next = () => {
    const n0 = marks[0].length;
    const n1 = marks[1].length;
    if (n0 === n1 && n0 >= RAIDS) {
      if (score[0] !== score[1] || golden) {
        phase = 'done';
        hud();
        const w = score[0] > score[1] ? 0 : score[1] > score[0] ? 1 : null;
        return ctx.end({ scores: [score[0], score[1]], winner: w, line: `${score[0]} – ${score[1]} points` });
      }
      golden = true;
    }
    raider = n0 > n1 ? 1 : 0;
    setup();
  };

  const tackle = () => {
    if (raider !== 1 || phase !== 'raid' || tackleCool > 0 || !entered) return;
    tackleCool = 0.8;
    tackleFlash = 0.4;
    const close = defs.filter((d) => dist(d.x, d.y, me.x, me.y) < GRAB + 14);
    sfx.punch();
    if (close.length >= 2) endRaid(0, 1, `Super tackle! You caught ${sides[1].name}!`);
    else if (close.length === 1) {
      close[0].touched = true;
      flash = 'Not enough players — they slipped away!';
    }
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      if (phase !== 'raid' || ctx.auto) return;
      if (raider === 0) {
        me.tx = p.x;
        me.ty = p.y;
      } else {
        if (p.y > H - 60 && p.x > W - 140) return tackle();
        dragLast = p;
      }
    },
    move: (p) => {
      if (phase !== 'raid' || ctx.auto) return;
      if (raider === 0) {
        me.tx = p.x;
        me.ty = p.y;
      } else if (dragLast) {
        shift.x = clamp(shift.x + (p.x - dragLast.x), -110, 110);
        shift.y = clamp(shift.y + (p.y - dragLast.y), -55, 90);
        dragLast = p;
      }
    },
    up: () => {
      dragLast = null;
    },
  });

  const stopLoop = startLoop((dt) => {
    clock += dt;
    tackleCool = Math.max(0, tackleCool - dt);
    tackleFlash = Math.max(0, tackleFlash - dt);
    if (phase === 'raid') (raider === 0 ? myRaid : theirRaid)(dt);
    draw();
  });

  function myRaid(dt: number) {
    if (ctx.auto) {
      const free = defs.filter((d) => !d.touched);
      const tgt = defs.filter((d) => d.touched).length >= 1 || breath < 5 ? { x: me.x, y: MID + 40 } : free.sort((a, b) => dist(a.x, a.y, me.x, me.y) - dist(b.x, b.y, me.x, me.y))[0] ?? { x: me.x, y: MID + 40 };
      me.tx = tgt.x;
      me.ty = tgt.y;
    }
    const holders = defs.filter((d) => d.grab > 0).length;
    const speed = 175 * Math.pow(0.45, holders);
    const dx = me.tx - me.x;
    const dy = me.ty - me.y;
    const d = Math.hypot(dx, dy);
    if (d > 2) {
      me.x += (dx / d) * Math.min(d, speed * dt);
      me.y += (dy / d) * Math.min(d, speed * dt);
    }
    me.x = clamp(me.x, C.l + R, C.r - R);
    me.y = clamp(me.y, C.top + R, C.bot - R);
    if (me.y < MID) entered = true;
    if (entered) breath -= dt;
    // Defenders: hold the line, close in when the raider comes near.
    const dSpeed = hard ? 132 : 100;
    for (const df of defs) {
      let tx = df.home.x + (me.x - 180) * 0.35;
      let ty = df.home.y;
      const near = dist(df.x, df.y, me.x, me.y);
      if (entered && near < (hard ? 120 : 90)) {
        // Hard defenders cut off the way back to the middle.
        tx = me.x + (hard ? (df.home.x - me.x) * 0.1 : 0);
        ty = me.y + (hard ? 10 : 0);
      }
      if (!entered) ty = Math.min(ty, MID - 40);
      const ddx = tx - df.x;
      const ddy = Math.min(ty, MID - R) - df.y;
      const dd = Math.hypot(ddx, ddy);
      if (dd > 1) {
        df.x += (ddx / dd) * Math.min(dd, dSpeed * dt);
        df.y += (ddy / dd) * Math.min(dd, dSpeed * dt);
      }
      const contact = dist(df.x, df.y, me.x, me.y) < GRAB;
      if (contact && me.y < MID) {
        if (!df.touched) sfx.tag();
        df.touched = true;
        df.grab += dt;
      } else df.grab = Math.max(0, df.grab - dt * 2);
    }
    const holding = defs.filter((d) => d.grab > 0.12);
    if (holding.length >= 2 && holding.reduce((s, d) => s + d.grab, 0) > 0.5) {
      caught = true;
      return endRaid(0, 1, raider === 0 ? 'Tackled! They held you.' : '');
    }
    if (defs.some((d) => d.grab > 0.9)) {
      caught = true;
      return endRaid(0, 1, 'Tackled! They held on too long.');
    }
    if (entered && me.y > MID + R) {
      const n = defs.filter((d) => d.touched).length;
      return endRaid(n, 0, n ? `Great raid! +${n} point${n > 1 ? 's' : ''}` : 'Back safely — no touches.');
    }
    if (breath <= 0) return endRaid(0, 1, 'Out of breath! Raider out.');
    hud();
  }

  function theirRaid(dt: number) {
    // Your team follows your drag.
    for (const df of defs) {
      const tx = clamp(df.home.x + shift.x, C.l + R, C.r - R);
      const ty = clamp(df.home.y + shift.y, MID + R + 4, C.bot - R);
      df.x = lerp(df.x, tx, Math.min(1, dt * 8));
      df.y = lerp(df.y, ty, Math.min(1, dt * 8));
    }
    if (ctx.auto) {
      const close = defs.filter((d) => dist(d.x, d.y, me.x, me.y) < GRAB + 10).length;
      if (close >= 2) tackle();
      shift.x = lerp(shift.x, clamp(me.x - 180, -110, 110), dt * 2);
    }
    // Computer raider: go in, touch someone, run back.
    const tgtDef = defs[plan.target];
    const speed = hard ? 165 : 135;
    if (plan.wait > 0) plan.wait -= dt;
    let tx = me.x;
    let ty = me.y;
    if (plan.wait <= 0) {
      if (!plan.back) {
        tx = tgtDef.x + (tgtDef.x < 180 ? -6 : 6);
        ty = tgtDef.y - 4;
        if (dist(me.x, me.y, tgtDef.x, tgtDef.y) < GRAB) {
          tgtDef.touched = true;
          sfx.tag();
          // Sometimes greedy: go for a second touch.
          const greedy = Math.random() < (hard ? 0.35 : 0.2) && defs.filter((d) => d.touched).length < 2;
          if (greedy) plan.target = defs.reduce((bi, d, i) => (!d.touched && dist(d.x, d.y, me.x, me.y) < dist(defs[bi].x, defs[bi].y, me.x, me.y) ? i : bi), defs.findIndex((d) => !d.touched));
          else plan.back = true;
          if (plan.target < 0) plan.back = true;
        }
      } else {
        tx = me.x + gauss(2);
        ty = MID - 40;
      }
      // Dodge: keep away from the nearest defender other than the target.
      for (const df of defs) {
        if (df === tgtDef && !plan.back) continue;
        const dd = dist(df.x, df.y, me.x, me.y);
        if (dd < 50) {
          tx += ((me.x - df.x) / dd) * 30;
          ty += ((me.y - df.y) / dd) * 10;
        }
      }
    } else {
      tx = 180 + Math.sin(clock * 2) * 40;
      ty = MID - 20;
    }
    const dx = tx - me.x;
    const dy = ty - me.y;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      me.x += (dx / d) * Math.min(d, speed * dt);
      me.y += (dy / d) * Math.min(d, speed * dt);
    }
    me.x = clamp(me.x, C.l + R, C.r - R);
    me.y = clamp(me.y, C.top + R, C.bot - R);
    if (me.y > MID) entered = true;
    if (entered) breath -= dt;
    if (entered && me.y < MID - R) {
      const n = defs.filter((d2) => d2.touched).length;
      return endRaid(n, 0, n ? `${sides[1].name} got away with ${n} point${n > 1 ? 's' : ''}` : `${sides[1].name} went back with nothing`);
    }
    if (breath <= 0) return endRaid(0, 1, `${sides[1].name} ran out of breath — your point!`);
    hud();
  }

  function player(x: number, y: number, shirt: string, glow = false, num = '') {
    if (glow) circle(g, x, y, R + 6, '#ffd43b55');
    circle(g, x + 2, y + 3, R, '#0005');
    circle(g, x, y, R, shirt);
    circle(g, x, y - 2, 5, '#c98b5e');
    if (num) label(g, num, x, y + 6, 8, '#fff');
  }

  function draw() {
    g.fillStyle = '#1e1b4b';
    g.fillRect(0, 0, W, H);
    rrect(g, C.l - 8, C.top - 8, C.r - C.l + 16, C.bot - C.top + 16, 10);
    g.fillStyle = '#c2410c';
    g.fill();
    g.fillStyle = '#ea8a4b';
    g.fillRect(C.l, C.top, C.r - C.l, C.bot - C.top);
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.strokeRect(C.l, C.top, C.r - C.l, C.bot - C.top);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(C.l, MID);
    g.lineTo(C.r, MID);
    g.stroke();
    g.lineWidth = 1.5;
    g.setLineDash([6, 6]);
    for (const y of [MID - 80, MID + 80]) {
      g.beginPath();
      g.moveTo(C.l, y);
      g.lineTo(C.r, y);
      g.stroke();
    }
    g.setLineDash([]);
    label(g, 'THEM', 40, C.top + 14, 11, '#ffffffaa', 'left');
    label(g, 'YOU', 40, C.bot - 12, 11, '#ffffffaa', 'left');
    const myCol = '#2563eb';
    const theirCol = '#dc2626';
    const defCol = raider === 0 ? theirCol : myCol;
    for (const df of defs) player(df.x, df.y, df.touched ? '#6b7280' : defCol, df.grab > 0);
    player(me.x, me.y, raider === 0 ? myCol : theirCol, true, '★');
    // Breath bar.
    if (phase === 'raid' && entered) {
      const k = clamp(breath / BREATH, 0, 1);
      rrect(g, me.x - 18, me.y - 26, 36, 5, 3);
      g.fillStyle = '#0006';
      g.fill();
      rrect(g, me.x - 18, me.y - 26, 36 * k, 5, 3);
      g.fillStyle = k > 0.4 ? '#22c55e' : '#ef4444';
      g.fill();
      if (raider === 0 && Math.floor(clock * 3) % 2 === 0) label(g, 'kabaddi…', me.x, me.y - 36, 10, '#fff', 'center', 700);
    }
    if (raider === 1 && phase === 'raid') {
      rrect(g, W - 132, H - 54, 116, 40, 20);
      g.fillStyle = tackleFlash > 0 ? '#facc15' : tackleCool > 0 ? '#6b7280' : '#dc2626';
      g.fill();
      label(g, 'TACKLE!', W - 74, H - 34, 16, '#fff');
    }
    if (phase === 'after') label(g, caught || flash.includes('tackle') ? 'TACKLE!' : flash.includes('+') || flash.includes('got away') ? 'POINTS!' : 'RAID OVER', W / 2, MID, 26, '#ffd43b');
  }

  setup();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const kabaddi: SportDef = {
  ...sportMeta('kabaddi')!,
  how: [
    '🤼 Take turns raiding — 4 raids each. The raider runs into the other half and tries to touch defenders.',
    '🏃 Your raid: drag to run. Touch defenders, then get back over the middle line before your breath runs out. Each touch is a point!',
    '✋ But if two defenders grab you, you’re tackled and they get a point.',
    '🛡️ Their raid: drag to move your whole team. When the raider is close, tap TACKLE — you need 2 or more players touching the raider.',
    '⭐ Level after 4 raids? One golden raid each decides it.',
  ],
  aspect: 1.45,
  run,
};

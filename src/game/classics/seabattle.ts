/**
 * Sea Battle: both fleets hide on an 8 × 8 sea. Take turns firing at a square — a hit lets you
 * fire again. Sink all five ships to win. Ships never touch each other, not even at corners.
 */
import type { SportDef } from '../sports/core';
import { circle, emoji, label, rrect } from '../sports/core';
import { runBoard, type Level } from './board';

export const S = 8;
export const FLEET = [4, 3, 3, 2, 2];
export type Shot = 0 | 1 | 2; // unknown, miss, hit
export type SeaState = {
  ships: [number[][], number[][]];
  /** Shots fired at each player's sea. */
  shots: [Shot[], Shot[]];
  sunk: [number[], number[]];
  turn: 0 | 1;
  hit: boolean;
  justSunk: number;
};

const rcOf = (i: number) => [Math.floor(i / S), i % S] as const;

export function placeFleet(): number[][] {
  for (;;) {
    const taken = new Set<number>();
    const ships: number[][] = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const across = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (across ? S : S - len + 1));
        const c = Math.floor(Math.random() * (across ? S - len + 1 : S));
        const cells = Array.from({ length: len }, (_x, k) => (across ? r * S + c + k : (r + k) * S + c));
        if (cells.some((x) => taken.has(x))) continue;
        ships.push(cells);
        for (const x of cells) {
          const [rr, cc] = rcOf(x);
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (rr + dr >= 0 && rr + dr < S && cc + dc >= 0 && cc + dc < S) taken.add((rr + dr) * S + cc + dc);
        }
        placed = true;
      }
      if (!placed) ok = false;
    }
    if (ok) return ships;
  }
}

export const seaInit = (): SeaState => ({
  ships: [placeFleet(), placeFleet()],
  shots: [Array(S * S).fill(0), Array(S * S).fill(0)],
  sunk: [[], []],
  turn: 0,
  hit: false,
  justSunk: 0,
});

export function seaApply(s: SeaState, cell: number): SeaState {
  const target = (1 - s.turn) as 0 | 1;
  const shots: SeaState['shots'] = [s.shots[0].slice(), s.shots[1].slice()];
  const ship = s.ships[target].findIndex((sh) => sh.includes(cell));
  shots[target][cell] = ship >= 0 ? 2 : 1;
  const sunk: SeaState['sunk'] = [[...s.sunk[0]], [...s.sunk[1]]];
  let justSunk = 0;
  if (ship >= 0 && !sunk[target].includes(ship) && s.ships[target][ship].every((x) => shots[target][x] === 2)) {
    sunk[target].push(ship);
    justSunk = s.ships[target][ship].length;
    // Squares around a sunk ship can't hold another ship: mark them as misses.
    for (const x of s.ships[target][ship]) {
      const [r, c] = rcOf(x);
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < S && cc >= 0 && cc < S && shots[target][rr * S + cc] === 0) shots[target][rr * S + cc] = 1;
        }
    }
  }
  return { ...s, shots, sunk, turn: ship >= 0 ? s.turn : target, hit: ship >= 0, justSunk };
}

export const fleetGone = (s: SeaState, who: 0 | 1) => s.sunk[who].length === FLEET.length;

/** Where to fire at `who`'s sea, using only what the shooter can see. */
export function seaBot(s: SeaState, level: Level): number {
  const who = (1 - s.turn) as 0 | 1;
  const shots = s.shots[who];
  const sunkCells = new Set(s.sunk[who].flatMap((k) => s.ships[who][k]));
  const open = shots.map((x, i) => (x === 0 ? i : -1)).filter((i) => i >= 0);
  const live = shots.map((x, i) => (x === 2 && !sunkCells.has(i) ? i : -1)).filter((i) => i >= 0);
  const left = FLEET.filter((_l, k) => !s.sunk[who].includes(k));
  if (level === 'easy' && Math.random() < 0.35) return open[Math.floor(Math.random() * open.length)];
  // Count the ways each remaining ship could lie across each square.
  const heat = new Array(S * S).fill(0);
  for (const len of left)
    for (let r = 0; r < S; r++)
      for (let c = 0; c < S; c++)
        for (const across of [true, false]) {
          if (across ? c + len > S : r + len > S) continue;
          const cells = Array.from({ length: len }, (_x, k) => (across ? r * S + c + k : (r + k) * S + c));
          if (cells.some((x) => shots[x] === 1 || sunkCells.has(x))) continue;
          const hits = cells.filter((x) => live.includes(x)).length;
          if (live.length && !hits) {
            for (const x of cells) heat[x] += 0.05;
            continue;
          }
          for (const x of cells) heat[x] += 1 + hits * 20;
        }
  let best = open[0];
  for (const i of open) if (heat[i] + Math.random() * 0.01 > heat[best]) best = i;
  return best;
}

const TOP = { x0: 28, y0: 30, cell: 38 };
const BOT = { x0: 112, y0: 372, cell: 17 };

function sea(g: CanvasRenderingContext2D, L: typeof TOP, shots: Shot[], ships: number[][] | null, sunk: number[], allShips: number[][], last: number | null, anim: number) {
  rrect(g, L.x0 - 3, L.y0 - 3, L.cell * S + 6, L.cell * S + 6, 8);
  g.fillStyle = '#0c4a6e';
  g.fill();
  g.strokeStyle = '#7dd3fc33';
  g.lineWidth = 1;
  for (let k = 0; k <= S; k++) {
    g.beginPath();
    g.moveTo(L.x0 + k * L.cell, L.y0);
    g.lineTo(L.x0 + k * L.cell, L.y0 + S * L.cell);
    g.moveTo(L.x0, L.y0 + k * L.cell);
    g.lineTo(L.x0 + S * L.cell, L.y0 + k * L.cell);
    g.stroke();
  }
  const show = [...(ships ?? []), ...sunk.map((k) => allShips[k])];
  for (const sh of show) {
    const xs = sh.map((x) => x % S);
    const ys = sh.map((x) => Math.floor(x / S));
    const sunkShip = sunk.some((k) => allShips[k] === sh);
    rrect(g, L.x0 + Math.min(...xs) * L.cell + 2, L.y0 + Math.min(...ys) * L.cell + 2, (Math.max(...xs) - Math.min(...xs) + 1) * L.cell - 4, (Math.max(...ys) - Math.min(...ys) + 1) * L.cell - 4, L.cell * 0.4);
    g.fillStyle = sunkShip ? '#7f1d1d' : '#94a3b8';
    g.fill();
  }
  for (let i = 0; i < S * S; i++) {
    const x = L.x0 + ((i % S) + 0.5) * L.cell;
    const y = L.y0 + (Math.floor(i / S) + 0.5) * L.cell;
    const k = i === last && anim < 1 ? 1.6 - 0.6 * anim : 1;
    if (shots[i] === 1) circle(g, x, y, L.cell * 0.12 * k, '#e0f2fe');
    if (shots[i] === 2) {
      if (L.cell > 30) emoji(g, '💥', x, y, L.cell * 0.62 * k);
      else circle(g, x, y, L.cell * 0.3, '#f97316');
    }
  }
}

export const seabattle: SportDef = {
  id: 'seabattle',
  name: 'Sea Battle',
  icon: '🚢',
  colors: ['#0284c7', '#0c1e3a'],
  tagline: 'Find and sink the hidden fleet',
  how: [
    'Both fleets are hidden: one ship of 4, two of 3 and two of 2 squares.',
    'Tap a square in the enemy sea (top) to fire. 💥 is a hit — fire again!',
    'Ships never touch, so the squares around a sunk ship are empty.',
    'Sink all five enemy ships before they sink yours.',
  ],
  friend: false,
  aspect: 1.42,
  run: (ctx) =>
    runBoard<SeaState, number, null>(ctx, {
      init: seaInit,
      turn: (s) => s.turn,
      apply: seaApply,
      result: (s) => {
        const scores: [number, number] = [s.sunk[1].length, s.sunk[0].length];
        if (fleetGone(s, 1)) return { winner: 0, scores, line: `Fleet sunk with ${s.shots[1].filter((x) => x === 2).length} hits` };
        if (fleetGone(s, 0)) return { winner: 1, scores, line: 'Your fleet was sunk' };
        return null;
      },
      bot: seaBot,
      botDelay: 0.7,
      ui: () => null,
      tap: (s, u, x, y) => {
        const c = Math.floor((x - TOP.x0) / TOP.cell);
        const r = Math.floor((y - TOP.y0) / TOP.cell);
        if (c < 0 || c >= S || r < 0 || r >= S) return { u };
        const i = r * S + c;
        return s.shots[1][i] === 0 ? { u, move: i } : { u };
      },
      say: (_b, a) => (a.justSunk ? `Sunk a ship of ${a.justSunk}! Fire again` : a.hit ? 'Hit! Fire again' : 'Splash — a miss'),
      sound: (_b, a) => (a.justSunk ? 'coin' : a.hit ? 'hit' : 'pop'),
      score: (s) => ({
        scores: [String(FLEET.length - s.sunk[0].length), String(FLEET.length - s.sunk[1].length)],
        marks: [['🚢 ships left'], ['🚢 ships left']],
      }),
      hint: 'Tap a square in the enemy sea',
      draw: (g, s, _u, v) => {
        const grad = g.createLinearGradient(0, 0, 0, v.H);
        grad.addColorStop(0, '#082f49');
        grad.addColorStop(1, '#020617');
        g.fillStyle = grad;
        g.fillRect(0, 0, v.W, v.H);
        label(g, 'Enemy sea', v.W / 2, 15, 13, '#7dd3fc');
        const lastAtThem = v.last != null && (s.turn === 0 ? s.hit : !s.hit) ? v.last : null;
        sea(g, TOP, s.shots[1], null, s.sunk[1], s.ships[1], lastAtThem, v.anim);
        if (v.mine) {
          g.strokeStyle = `rgba(253,224,71,${0.35 + 0.25 * Math.sin(v.clock * 4)})`;
          g.lineWidth = 3;
          rrect(g, TOP.x0 - 4, TOP.y0 - 4, TOP.cell * S + 8, TOP.cell * S + 8, 9);
          g.stroke();
        }
        label(g, 'Your fleet', v.W / 2, BOT.y0 - 12, 12, '#7dd3fc');
        const lastAtMe = v.last != null && lastAtThem == null ? v.last : null;
        sea(g, BOT, s.shots[0], s.ships[0], s.sunk[0], s.ships[0], lastAtMe, v.anim);
      },
    }),
};

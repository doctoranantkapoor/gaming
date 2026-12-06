/**
 * Ludo rules (the way it's played in India, like Ludo King):
 * - Roll a 6 to bring a token out of your yard.
 * - Tokens go once round the board clockwise, then up your coloured home path.
 * - Landing on another colour sends it back to its yard (except on safe ★ squares and start squares).
 * - Rolling a 6, capturing, or getting a token home gives you another turn. Three 6s in a row and your turn ends.
 * - You need the exact number to reach home. First to get all tokens home wins.
 *
 * Positions: -1 = in the yard, 0..50 = on the main track (counted from your own start square),
 * 51..55 = your home path, 56 = home.
 */
import type { Avatar } from './avatar';

export type LudoMode = 'classic' | 'quick';
export type LudoPhase = 'roll' | 'move' | 'over';

export const LUDO_COLORS = [
  { id: 'red', name: 'Red', hex: '#e53935', light: '#ffcdd2', dark: '#b71c1c' },
  { id: 'green', name: 'Green', hex: '#43a047', light: '#c8e6c9', dark: '#1b5e20' },
  { id: 'yellow', name: 'Yellow', hex: '#fbc02d', light: '#fff3c4', dark: '#c49000' },
  { id: 'blue', name: 'Blue', hex: '#1e88e5', light: '#bbdefb', dark: '#0d47a1' },
] as const;

export const HOME = 56;
export const TRACK = 52;
const HOME_PATH_START = 51;

export const LUDO_MODES: Record<LudoMode, { name: string; icon: string; blurb: string; tokens: number }> = {
  classic: { name: 'Classic', icon: '🎲', blurb: '4 tokens each. Roll a 6 to come out. All 4 home to win.', tokens: 4 },
  quick: { name: 'Quick', icon: '⚡', blurb: '2 tokens each, already out. Faster games — about 5 minutes.', tokens: 2 },
};

export interface LudoSeat {
  pid: string;
  userId: string | null;
  name: string;
  avatar: Avatar;
  /** 0 red, 1 green, 2 yellow, 3 blue */
  color: number;
  /** A computer player (or a player who left — the computer plays for them). */
  bot: boolean;
}

export interface LudoMove {
  seat: number;
  token: number;
  from: number;
  to: number;
  dice: number;
  captured: { seat: number; token: number; from: number }[];
}

export interface LudoGame {
  id: string;
  mode: LudoMode;
  seats: LudoSeat[];
  /** tokens[seat][i] = position (-1 yard … 56 home) */
  tokens: number[][];
  turn: number;
  phase: LudoPhase;
  /** The last number rolled (0 before the first roll). */
  dice: number;
  /** Counts every roll, so the screen knows when to animate the dice. */
  rollN: number;
  /** 6s rolled in a row this turn. */
  sixes: number;
  /** Tokens you may move with the current dice. */
  movable: number[];
  last: LudoMove | null;
  /** Short line describing what just happened. */
  note: string;
  captures: number[];
  /** Fair-dice record: rolled[seat][face - 1] = how many times that seat rolled that number. */
  rolled?: number[][];
  winner: number | null;
  /** Counts every change, so stale messages can be ignored. */
  seq: number;
}

/* ---------------- board geometry ---------------- */

/** The 52 squares of the main track as [x, y] on a 15×15 grid (0 = red's start square, clockwise). */
export const TRACK_CELLS: [number, number][] = (() => {
  const c: [number, number][] = [];
  for (let x = 1; x <= 5; x++) c.push([x, 6]);
  for (let y = 5; y >= 0; y--) c.push([6, y]);
  c.push([7, 0], [8, 0]);
  for (let y = 1; y <= 5; y++) c.push([8, y]);
  for (let x = 9; x <= 14; x++) c.push([x, 6]);
  c.push([14, 7], [14, 8]);
  for (let x = 13; x >= 9; x--) c.push([x, 8]);
  for (let y = 9; y <= 14; y++) c.push([8, y]);
  c.push([7, 14], [6, 14]);
  for (let y = 13; y >= 9; y--) c.push([6, y]);
  for (let x = 5; x >= 0; x--) c.push([x, 8]);
  c.push([0, 7], [0, 6]);
  return c;
})();

/** Each colour's home path (5 squares), from the track inwards. */
export const HOME_PATHS: [number, number][][] = [
  [1, 2, 3, 4, 5].map((x) => [x, 7] as [number, number]),
  [1, 2, 3, 4, 5].map((y) => [7, y] as [number, number]),
  [13, 12, 11, 10, 9].map((x) => [x, 7] as [number, number]),
  [13, 12, 11, 10, 9].map((y) => [7, y] as [number, number]),
];

/** Where each colour's finished tokens sit (inside the centre triangle). */
export const HOME_SPOT: [number, number][] = [
  [6.35, 7.5],
  [7.5, 6.35],
  [8.65, 7.5],
  [7.5, 8.65],
];

/** Top-left corner of each colour's yard (6×6 squares). */
export const YARD_ORIGIN: [number, number][] = [
  [0, 0],
  [9, 0],
  [9, 9],
  [0, 9],
];

/** Centre of yard slot i for a colour (in grid units, so +0.5 is a square's middle). */
export function yardSpot(color: number, i: number): [number, number] {
  const [ox, oy] = YARD_ORIGIN[color];
  const sx = i % 2 === 0 ? 2 : 4;
  const sy = i < 2 ? 2 : 4;
  return [ox + sx, oy + sy];
}

export const START_INDEX = [0, 13, 26, 39];
export const STAR_INDEX = [8, 21, 34, 47];
export const SAFE = new Set([...START_INDEX, ...STAR_INDEX]);

/** Main-track square (0..51) for a token, or -1 if it's in the yard, on the home path or home. */
export function absIndex(color: number, pos: number): number {
  if (pos < 0 || pos >= HOME_PATH_START) return -1;
  return (START_INDEX[color] + pos) % TRACK;
}

/** Centre of the square a token is on, in grid units. */
export function cellCenter(color: number, pos: number, token: number): [number, number] {
  if (pos < 0) return yardSpot(color, token);
  if (pos >= HOME) return HOME_SPOT[color];
  if (pos >= HOME_PATH_START) {
    const [x, y] = HOME_PATHS[color][pos - HOME_PATH_START];
    return [x + 0.5, y + 0.5];
  }
  const [x, y] = TRACK_CELLS[absIndex(color, pos)];
  return [x + 0.5, y + 0.5];
}

/** Seat colours by player count: 2 players sit opposite each other. */
export function colorsFor(n: number): number[] {
  return n <= 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
}

/* ---------------- rules ---------------- */

export function canMove(pos: number, dice: number): boolean {
  if (pos >= HOME) return false;
  if (pos < 0) return dice === 6;
  return pos + dice <= HOME;
}

export function movableTokens(g: LudoGame, dice = g.dice): number[] {
  return g.tokens[g.turn].map((p, i) => (canMove(p, dice) ? i : -1)).filter((i) => i >= 0);
}

export function newLudoGame(id: string, mode: LudoMode, seats: LudoSeat[]): LudoGame {
  const n = LUDO_MODES[mode].tokens;
  const start = mode === 'quick' ? 0 : -1;
  return {
    id,
    mode,
    seats,
    tokens: seats.map(() => Array.from({ length: n }, () => start)),
    turn: 0,
    phase: 'roll',
    dice: 0,
    rollN: 0,
    sixes: 0,
    movable: [],
    last: null,
    note: `${seats[0]?.name ?? 'Red'} goes first`,
    captures: seats.map(() => 0),
    rolled: seats.map(() => [0, 0, 0, 0, 0, 0]),
    winner: null,
    seq: 0,
  };
}

function clone(g: LudoGame): LudoGame {
  return { ...g, tokens: g.tokens.map((t) => [...t]), captures: [...g.captures], movable: [...g.movable], seq: g.seq + 1 };
}

function nextTurn(g: LudoGame) {
  g.turn = (g.turn + 1) % g.seats.length;
  g.phase = 'roll';
  g.sixes = 0;
  g.movable = [];
}

/** Roll the dice for whoever's turn it is. */
export function rollDice(g0: LudoGame, dice: number): LudoGame {
  if (g0.phase !== 'roll') return g0;
  const g = clone(g0);
  const who = g.seats[g.turn].name;
  g.dice = dice;
  g.rollN++;
  g.last = null;
  if (g.rolled?.[g.turn]) g.rolled = g.rolled.map((r, i) => (i === g.turn ? r.map((n, f) => (f === dice - 1 ? n + 1 : n)) : r));
  if (dice === 6) g.sixes++;
  if (g.sixes >= 3) {
    g.note = `${who} rolled three 6s — turn over!`;
    nextTurn(g);
    return g;
  }
  g.movable = movableTokens(g, dice);
  if (!g.movable.length) {
    g.note = dice === 6 ? `${who} rolled a 6 but can't move — roll again` : `${who} rolled ${dice} — no move`;
    if (dice !== 6) nextTurn(g);
    return g;
  }
  g.phase = 'move';
  g.note = `${who} rolled ${dice}`;
  return g;
}

/** Fair-dice summary for one seat: total rolls, how many 6s, and the average number. */
export function diceStats(g: LudoGame, seat: number): { rolls: number; sixes: number; avg: number } {
  const r = g.rolled?.[seat] ?? [0, 0, 0, 0, 0, 0];
  const rolls = r.reduce((a, b) => a + b, 0);
  const sum = r.reduce((a, n, f) => a + n * (f + 1), 0);
  return { rolls, sixes: r[5], avg: rolls ? sum / rolls : 0 };
}

/** Move one of the current player's tokens by the dice. */
export function moveToken(g0: LudoGame, token: number): LudoGame {
  if (g0.phase !== 'move' || !g0.movable.includes(token)) return g0;
  const g = clone(g0);
  const seat = g.turn;
  const color = g.seats[seat].color;
  const from = g.tokens[seat][token];
  const to = from < 0 ? 0 : from + g.dice;
  g.tokens[seat][token] = to;
  const captured: LudoMove['captured'] = [];
  const sq = absIndex(color, to);
  if (sq >= 0 && !SAFE.has(sq)) {
    g.seats.forEach((s, other) => {
      if (other === seat) return;
      g.tokens[other].forEach((p, ti) => {
        if (absIndex(s.color, p) === sq) {
          captured.push({ seat: other, token: ti, from: p });
          g.tokens[other][ti] = -1;
        }
      });
    });
  }
  g.captures[seat] += captured.length;
  g.last = { seat, token, from, to, dice: g.dice, captured };
  const who = g.seats[seat].name;
  const allHome = g.tokens[seat].every((p) => p >= HOME);
  if (allHome) {
    g.phase = 'over';
    g.winner = seat;
    g.movable = [];
    g.note = `${who} wins! 🏆`;
    return g;
  }
  const bonus = g.dice === 6 || captured.length > 0 || to === HOME;
  g.note = captured.length
    ? `${who} captured ${captured.map((c) => g.seats[c.seat].name).join(' & ')}! 💥`
    : to === HOME
      ? `${who} got a token home! 🏠`
      : from < 0
        ? `${who} brought a token out`
        : `${who} moved ${g.dice}`;
  if (bonus) {
    g.phase = 'roll';
    g.movable = [];
    if (g.dice !== 6) g.sixes = 0;
    g.note += ' — roll again!';
  } else nextTurn(g);
  return g;
}

/** Give up a seat to the computer (a player left). */
export function setBot(g0: LudoGame, seat: number, bot: boolean, pid?: string): LudoGame {
  const g = clone(g0);
  g.seats = g.seats.map((s, i) => (i === seat ? { ...s, bot, pid: pid ?? s.pid } : s));
  return g;
}

/** How far a player has got (for ranking players who didn't win). */
export function progressOf(g: LudoGame, seat: number): number {
  return g.tokens[seat].reduce((n, p) => n + (p < 0 ? 0 : p + 1), 0);
}

/** Seats from first to last: the winner, then by tokens home, then by distance travelled. */
export function standings(g: LudoGame): number[] {
  const home = (s: number) => g.tokens[s].filter((p) => p >= HOME).length;
  return g.seats
    .map((_, i) => i)
    .sort((a, b) => (b === g.winner ? 1 : 0) - (a === g.winner ? 1 : 0) || home(b) - home(a) || progressOf(g, b) - progressOf(g, a) || a - b);
}

/* ---------------- computer player ---------------- */

/** Is there an opponent token 1–6 squares behind this track square? */
function threatened(g: LudoGame, seat: number, sq: number): boolean {
  if (sq < 0 || SAFE.has(sq)) return false;
  return g.seats.some((s, other) => {
    if (other === seat) return false;
    return g.tokens[other].some((p) => {
      const a = absIndex(s.color, p);
      if (a < 0) return false;
      const behind = (sq - a + TRACK) % TRACK;
      // They can't pass their own home entry, so only count squares they can actually reach.
      return behind >= 1 && behind <= 6 && p + behind <= 50;
    });
  });
}

/** Pick which token to move. Prefers captures, getting home, coming out and staying safe. */
export function botPick(g: LudoGame, rand: () => number = Math.random): number {
  const seat = g.turn;
  const color = g.seats[seat].color;
  let best = g.movable[0] ?? 0;
  let bestScore = -Infinity;
  for (const t of g.movable) {
    const from = g.tokens[seat][t];
    const to = from < 0 ? 0 : from + g.dice;
    const sq = absIndex(color, to);
    let s = rand() * 4;
    if (sq >= 0 && !SAFE.has(sq) && g.seats.some((o, i) => i !== seat && g.tokens[i].some((p) => absIndex(o.color, p) === sq))) s += 100;
    if (to === HOME) s += 70;
    if (from < 0) s += 55;
    if (to >= HOME_PATH_START && from < HOME_PATH_START) s += 35;
    if (sq >= 0 && SAFE.has(sq)) s += 25;
    if (threatened(g, seat, sq)) s -= 45;
    const fromSq = absIndex(color, from);
    if (threatened(g, seat, fromSq)) s += 30;
    s += Math.max(0, from) / 8;
    if (s > bestScore) {
      bestScore = s;
      best = t;
    }
  }
  return best;
}

/** Tokens that sit on the same square (to draw them side by side). */
export function stackKey(color: number, pos: number, token: number): string {
  if (pos < 0) return `y${color}-${token}`;
  if (pos >= HOME) return `h${color}`;
  if (pos >= HOME_PATH_START) return `p${color}-${pos}`;
  return `t${absIndex(color, pos)}`;
}

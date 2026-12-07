/**
 * Snakes & Ladders (साँप-सीढ़ी), the way families play it in India:
 * - Everyone starts off the board. Roll and move that many squares (1 → 100).
 * - Land at the foot of a ladder: climb up. Land on a snake's head: slide down to its tail.
 * - A 6 gives you another roll (three 6s in a row and your turn ends).
 * - Classic: you need the exact number to land on 100. Quick: any roll that reaches 100 wins,
 *   and the board has more ladders and fewer snakes.
 * There are no choices to make, so the dice does everything: tokens[seat] = [square], 0 = not on the board yet.
 */
import type { BoardRules } from './boardgame';
import type { LudoMode, LudoSeat } from './ludo';

export const GOAL = 100;

export interface SnakesBoard {
  /** foot → top */
  ladders: Record<number, number>;
  /** head → tail */
  snakes: Record<number, number>;
}

export const SNAKES_BOARDS: Record<LudoMode, SnakesBoard> = {
  classic: {
    ladders: { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 },
    snakes: { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 },
  },
  quick: {
    ladders: { 3: 22, 8: 30, 15: 44, 28: 76, 36: 57, 51: 72, 63: 81, 71: 91, 80: 99 },
    snakes: { 47: 26, 62: 19, 87: 57, 95: 75 },
  },
};

export const SNAKES_MODES: Record<LudoMode, { name: string; icon: string; blurb: string }> = {
  classic: { name: 'Classic', icon: '🐍', blurb: '8 snakes, 7 ladders. Land exactly on 100 to win.' },
  quick: { name: 'Quick', icon: '🪜', blurb: 'More ladders, fewer snakes. Any roll that reaches 100 wins.' },
};

export interface SnakesMove {
  seat: number;
  from: number;
  /** Where the dice took you (before any snake or ladder). */
  to: number;
  /** Where you ended up. */
  end: number;
  dice: number;
  via: 'ladder' | 'snake' | null;
}

export interface SnakesGame {
  id: string;
  mode: LudoMode;
  seats: LudoSeat[];
  tokens: number[][];
  turn: number;
  phase: 'roll' | 'move' | 'over';
  dice: number;
  rollN: number;
  sixes: number;
  movable: number[];
  last: SnakesMove | null;
  note: string;
  /** Ladders climbed and snake bites, per seat. */
  climbs: number[];
  bites: number[];
  rolled?: number[][];
  winner: number | null;
  seq: number;
}

export function newSnakesGame(id: string, mode: LudoMode, seats: LudoSeat[]): SnakesGame {
  return {
    id,
    mode: mode === 'quick' ? 'quick' : 'classic',
    seats,
    tokens: seats.map(() => [0]),
    turn: 0,
    phase: 'roll',
    dice: 0,
    rollN: 0,
    sixes: 0,
    movable: [],
    last: null,
    note: `${seats[0]?.name ?? 'Red'} goes first`,
    climbs: seats.map(() => 0),
    bites: seats.map(() => 0),
    rolled: seats.map(() => [0, 0, 0, 0, 0, 0]),
    winner: null,
    seq: 0,
  };
}

function clone(g: SnakesGame): SnakesGame {
  return { ...g, tokens: g.tokens.map((t) => [...t]), climbs: [...g.climbs], bites: [...g.bites], seq: g.seq + 1 };
}

function nextTurn(g: SnakesGame) {
  g.turn = (g.turn + 1) % g.seats.length;
  g.phase = 'roll';
  g.sixes = 0;
}

/** Roll for whoever's turn it is: the token moves straight away. */
export function rollSnakes(g0: SnakesGame, dice: number): SnakesGame {
  if (g0.phase !== 'roll' || dice < 1 || dice > 6) return g0;
  const g = clone(g0);
  const seat = g.turn;
  const who = g.seats[seat].name;
  const board = SNAKES_BOARDS[g.mode];
  g.dice = dice;
  g.rollN++;
  if (g.rolled?.[seat]) g.rolled = g.rolled.map((r, i) => (i === seat ? r.map((n, f) => (f === dice - 1 ? n + 1 : n)) : r));
  if (dice === 6) g.sixes++;
  const from = g.tokens[seat][0];
  if (g.sixes >= 3) {
    g.last = null;
    g.note = `${who} rolled three 6s — turn over!`;
    nextTurn(g);
    return g;
  }
  let to = from + dice;
  if (to > GOAL) {
    if (g.mode === 'quick') to = GOAL;
    else {
      g.last = { seat, from, to: from, end: from, dice, via: null };
      g.note = `${who} needs exactly ${GOAL - from} to finish`;
      if (dice !== 6) nextTurn(g);
      return g;
    }
  }
  const up = board.ladders[to];
  const down = board.snakes[to];
  const end = up ?? down ?? to;
  const via = up ? 'ladder' : down ? 'snake' : null;
  g.tokens[seat] = [end];
  g.last = { seat, from, to, end, dice, via };
  if (via === 'ladder') g.climbs[seat]++;
  if (via === 'snake') g.bites[seat]++;
  if (end === GOAL) {
    g.phase = 'over';
    g.winner = seat;
    g.note = `${who} wins! 🏆`;
    return g;
  }
  g.note =
    via === 'ladder'
      ? `${who} climbed a ladder to ${end}! 🪜`
      : via === 'snake'
        ? `${who} got bitten by a snake — down to ${end} 🐍`
        : `${who} rolled ${dice}`;
  if (dice !== 6) nextTurn(g);
  else g.note += ' · roll again!';
  return g;
}

/** Finishing order: the winner, then whoever is furthest up the board. */
export function snakesStandings(g: SnakesGame): number[] {
  return g.seats.map((_, i) => i).sort((a, b) => (a === g.winner ? -1 : b === g.winner ? 1 : g.tokens[b][0] - g.tokens[a][0] || a - b));
}

/** Square n (1-100) as a column and row on a 10×10 board, row 0 at the top. Rows snake back and forth. */
export function squareCell(n: number): { col: number; row: number } {
  const i = n - 1;
  const fromBottom = Math.floor(i / 10);
  const k = i % 10;
  return { col: fromBottom % 2 === 0 ? k : 9 - k, row: 9 - fromBottom };
}

/** How long the move takes to show (steps, then the snake or ladder). */
export function moveMs(m: SnakesMove | null): number {
  if (!m) return 0;
  return Math.abs(m.to - m.from) * STEP_MS + (m.via ? SLIDE_MS + 150 : 0);
}
export const STEP_MS = 170;
export const SLIDE_MS = 800;

export const SNAKES_RULES: BoardRules<SnakesGame> = {
  newGame: newSnakesGame,
  roll: rollSnakes,
  move: (g) => g,
  setBot: (g0, seat, bot, pid) => {
    const g = clone(g0);
    g.seats = g.seats.map((s, i) => (i === seat ? { ...s, bot, pid: pid ?? s.pid } : s));
    return g;
  },
  botPick: () => 0,
  cheer: (g) => g.last?.via === 'ladder',
  rollDelay: (g) => 700 + moveMs(g.last),
};

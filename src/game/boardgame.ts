/**
 * What the dice-game table (src/net/ludoTable.ts) needs from a board game, so
 * Ludo and Snakes & Ladders share the same online tables, computer players,
 * pass & play and turn timer.
 */
import type { LudoMode, LudoPhase, LudoSeat } from './ludo';

export interface BoardGame {
  id: string;
  mode: LudoMode;
  seats: LudoSeat[];
  /** tokens[seat][i] = where that token is (each game has its own meaning). */
  tokens: number[][];
  turn: number;
  phase: LudoPhase;
  dice: number;
  rollN: number;
  sixes: number;
  /** Tokens you may move with the current dice ('move' phase). */
  movable: number[];
  note: string;
  /** Fair-dice record: rolled[seat][face - 1]. */
  rolled?: number[][];
  winner: number | null;
  seq: number;
}

export interface BoardRules<G extends BoardGame> {
  newGame(id: string, mode: LudoMode, seats: LudoSeat[]): G;
  roll(g: G, dice: number): G;
  move(g: G, token: number): G;
  setBot(g: G, seat: number, bot: boolean, pid?: string): G;
  botPick(g: G, rand: () => number): number;
  /** Something just happened that a computer player might react to. */
  cheer?(g: G): boolean;
  /** How long a computer player waits before rolling, so everyone can watch the last move. */
  rollDelay?(g: G): number;
}

/** Fair-dice summary for one seat: total rolls, how many 6s, and the average number. */
export function diceStats(g: BoardGame, seat: number): { rolls: number; sixes: number; avg: number } {
  const r = g.rolled?.[seat] ?? [0, 0, 0, 0, 0, 0];
  const rolls = r.reduce((a, b) => a + b, 0);
  const sum = r.reduce((a, n, f) => a + n * (f + 1), 0);
  return { rolls, sixes: r[5], avg: rolls ? sum / rolls : 0 };
}

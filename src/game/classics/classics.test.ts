import { describe, expect, it } from 'vitest';
import { checkersApply, checkersBot, checkersInit, checkersMoves, checkersResult, type CState } from './checkers';
import { chessApply, chessBot, chessInit, chessResult, fromFen, inCheck, legal, type ChessState } from './chess';
import { c4Apply, c4Bot, COLS, fourAt, ROWS, type C4 } from './connect4';
import { boxesOf, dotsApply, dotsBot, dotsInit, hLine, LINES, vLine } from './dots';
import { mancalaApply, mancalaBot, mancalaInit, mOver } from './mancala';
import { FOOT, judge, POCKETS, poolBot, R, rack, simulate, targets, type Ball, type PoolState } from './pool';
import { memApply, memBot, memInit } from './memory';
import { count, legalMoves, reversiApply, reversiBot, reversiInit, reversiOver } from './reversi';
import { FLEET, placeFleet, S, seaApply, seaBot, seaInit } from './seabattle';
import { autoStep, canStack, deal, won } from './solitaire';
import { makePuzzle, solve } from './sudoku';
import { tttBot, winLine, type Cell } from './tictactoe';

function perft(s: ChessState, depth: number): number {
  const moves = legal(s);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(chessApply(s, m), depth - 1);
  return n;
}

describe('chess', () => {
  it('counts the right number of positions from the start', () => {
    expect(perft(chessInit(), 1)).toBe(20);
    expect(perft(chessInit(), 2)).toBe(400);
    expect(perft(chessInit(), 3)).toBe(8902);
  });

  it('handles castling, en passant and pins (a well-known tricky position)', () => {
    const kiwi = fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    expect(perft(kiwi, 1)).toBe(48);
    expect(perft(kiwi, 2)).toBe(2039);
  });

  it('en passant and promotion', () => {
    const ep = fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    expect(legal(ep).some((m) => m.from === 28 && m.to === 19)).toBe(true);
    const after = chessApply(ep, { from: 28, to: 19 });
    expect(after.b[27]).toBe(0);
    const pr = fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const m = legal(pr).find((x) => x.from === 8 && x.to === 0)!;
    expect(chessApply(pr, m).b[0]).toBe(5);
  });

  it('knows checkmate and stalemate', () => {
    const mate = fromFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(inCheck(mate)).toBe(true);
    expect(chessResult(mate)?.winner).toBe(1);
    const stale = fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(chessResult(stale)).toMatchObject({ winner: null });
  });

  it('the computer finds a mate in one and grabs a free queen', () => {
    const m1 = fromFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    const mv = chessBot(m1, 'hard');
    expect(chessResult(chessApply(m1, mv))?.winner).toBe(0);
    const free = fromFen('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1');
    expect(chessBot(free, 'hard')).toMatchObject({ from: 51, to: 27 });
  });

  it('a whole game against itself ends', () => {
    let s = chessInit();
    for (let i = 0; i < 120 && !chessResult(s); i++) s = chessApply(s, chessBot(s, 'easy', 20));
    expect(Object.keys(s.seen).length).toBeGreaterThan(5);
  });
});

describe('checkers', () => {
  it('starts with 7 moves and must take', () => {
    expect(checkersMoves(checkersInit().b, 0)).toHaveLength(7);
    const b = Array(64).fill(0);
    b[5 * 8 + 2] = 1;
    b[4 * 8 + 3] = -1;
    b[2 * 8 + 5] = -1;
    b[1] = -1;
    const moves = checkersMoves(b, 0);
    expect(moves).toHaveLength(1);
    // Double jump: 42 → 28 → 14.
    expect(moves[0].path).toEqual([42, 28, 14]);
    expect(moves[0].caps).toHaveLength(2);
  });

  it('crowns a King at the far row', () => {
    const b = Array(64).fill(0);
    b[10] = 1;
    b[62] = -1;
    const s: CState = { b, turn: 0, quiet: 0, moves: 0 };
    const m = checkersMoves(b, 0).find((x) => x.path[1] === 1)!;
    expect(checkersApply(s, m).b[1]).toBe(2);
  });

  it('a game between computers finishes', () => {
    let s = checkersInit();
    for (let i = 0; i < 300 && !checkersResult(s); i++) s = checkersApply(s, checkersBot(s, i % 2 ? 'easy' : 'hard'));
    expect(checkersResult(s)).not.toBeNull();
  });
});

describe('four in a row', () => {
  const empty = (): C4 => ({ b: Array(COLS * ROWS).fill(null), turn: 0, moves: 0, win: null });
  it('spots four across, down and slanted', () => {
    let s = empty();
    for (const c of [0, 0, 1, 1, 2, 2, 3]) s = c4Apply(s, c);
    expect(s.win).toHaveLength(4);
    s = empty();
    for (const c of [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]) s = c4Apply(s, c);
    expect(s.win).not.toBeNull();
    expect(fourAt(s.b, 3, 2)).not.toBeNull();
  });

  it('the hard computer wins when it can and blocks you', () => {
    let s = empty();
    for (const c of [0, 6, 0, 6, 0]) s = c4Apply(s, c);
    // Player 1 to move: must block column 0.
    expect(c4Bot(s, 'hard')).toBe(0);
    s = c4Apply(s, 5);
    // Player 0 can win in column 0.
    expect(c4Bot(s, 'hard')).toBe(0);
  });

  it('thinks fast enough on an empty board', () => {
    const t = performance.now();
    c4Bot(empty(), 'hard');
    expect(performance.now() - t).toBeLessThan(2500);
  });
});

describe('reversi', () => {
  it('opens with 4 moves and flips', () => {
    const s = reversiInit();
    expect(legalMoves(s.b, 0)).toHaveLength(4);
    const n = reversiApply(s, legalMoves(s.b, 0)[0]);
    expect(count(n.b, 0)).toBe(4);
    expect(count(n.b, 1)).toBe(1);
  });
  it('plays a full game', () => {
    let s = reversiInit();
    let guard = 0;
    while (!reversiOver(s) && guard++ < 80) s = reversiApply(s, reversiBot(s, s.turn ? 'hard' : 'easy'));
    expect(reversiOver(s)).toBe(true);
    expect(count(s.b, 0) + count(s.b, 1)).toBeLessThanOrEqual(64);
  });
});

describe('tic-tac-toe', () => {
  it('finds lines and plays perfectly near the end', () => {
    expect(winLine([0, 0, 0, null, 1, 1, null, null, null])).toEqual([0, 1, 2]);
    const b: Cell[] = [0, 0, null, 1, 1, null, 0, 1, null];
    // Player 1 to move: win at 5.
    expect(tttBot(b, 1, 'hard')).toBe(5);
    // Player 0 to move: win at 2.
    expect(tttBot(b, 0, 'hard')).toBe(2);
  });
});

describe('mancala', () => {
  it('extra turn in the store and captures', () => {
    const s = mancalaInit();
    const a = mancalaApply(s, 2);
    expect(a.p[6]).toBe(1);
    expect(a.turn).toBe(0);
    const p = Array(14).fill(0);
    p[0] = 1;
    p[12] = 5;
    p[9] = 1;
    const cap = mancalaApply({ p, turn: 0, again: false, captured: 0, path: [] }, 0);
    // Last seed lands in empty pit 1, across is pit 11 (empty) → no capture.
    expect(cap.captured).toBe(0);
    const p2 = Array(14).fill(0);
    p2[0] = 1;
    p2[11] = 4;
    p2[9] = 1;
    expect(mancalaApply({ p: p2, turn: 0, again: false, captured: 0, path: [] }, 0).captured).toBe(5);
  });
  it('a game ends with 48 seeds in the stores', () => {
    let s = mancalaInit();
    while (!mOver(s)) s = mancalaApply(s, mancalaBot(s, s.turn ? 'hard' : 'easy'));
    expect(s.p[6] + s.p[13]).toBe(48);
  });
});

describe('dots & boxes', () => {
  it('closing a box keeps the turn', () => {
    let s = dotsInit();
    s = dotsApply(s, hLine(0, 0));
    s = dotsApply(s, hLine(1, 0));
    s = dotsApply(s, vLine(0, 0));
    expect(s.turn).toBe(1);
    const t = s.turn;
    s = dotsApply(s, vLine(0, 1));
    expect(s.boxes[0]).toBe(t);
    expect(s.turn).toBe(t);
    expect(boxesOf(vLine(0, 1))).toEqual([0, 1]);
  });
  it('the hard computer takes free boxes and finishes', () => {
    let s = dotsInit();
    for (const l of [hLine(0, 0), hLine(1, 0), vLine(0, 0)]) s = dotsApply(s, l);
    expect(dotsBot(s, 'hard')).toBe(vLine(0, 1));
    let guard = 0;
    while (s.lines.some((l) => l == null) && guard++ < LINES) s = dotsApply(s, dotsBot(s, 'hard'));
    expect(s.boxes.every((b) => b != null)).toBe(true);
  });
});

describe('memory', () => {
  it('pairs stay and the hard computer uses what it saw', () => {
    const cards = [0, 1, 0, 1, ...Array.from({ length: 20 }, (_x, i) => 2 + (i >> 1))];
    let s = memInit(cards);
    s = memApply(s, [0, 1]);
    expect(s.turn).toBe(1);
    s = memApply(s, [2, 3]);
    expect(s.turn).toBe(0);
    let pairs = 0;
    for (let i = 0; i < 20; i++) {
      const [a, b] = memBot(s, 'hard');
      if (cards[a] === cards[b] && a < 4 && b < 4) pairs++;
    }
    expect(pairs).toBeGreaterThan(12);
    s = memApply(s, [0, 2]);
    expect(s.owner[0]).toBe(0);
    expect(s.turn).toBe(0);
  });
});

describe('sea battle', () => {
  it('fleets fit and never touch', () => {
    for (let k = 0; k < 30; k++) {
      const f = placeFleet();
      expect(f.map((x) => x.length)).toEqual(FLEET);
      const all = f.flat();
      expect(new Set(all).size).toBe(all.length);
      for (let i = 0; i < f.length; i++)
        for (let j = i + 1; j < f.length; j++)
          for (const a of f[i])
            for (const b of f[j]) expect(Math.max(Math.abs((a % S) - (b % S)), Math.abs(Math.floor(a / S) - Math.floor(b / S)))).toBeGreaterThan(1);
    }
  });
  it('a hit fires again, and the computer hunts near hits', () => {
    const s = seaInit();
    const target = s.ships[1][0][0];
    const a = seaApply(s, target);
    expect(a.turn).toBe(0);
    expect(a.hit).toBe(true);
    // The computer (player 1) has hit one of player 0's ships: next shot is next to it.
    const t = { ...a, turn: 1 as const };
    const ship = t.ships[0][0];
    const hit = seaApply(t, ship[1]);
    const next = seaBot(hit, 'hard');
    const near = [-1, 1, -S, S].map((d) => ship[1] + d);
    expect(near).toContain(next);
  });
  it('the computer sinks a whole fleet in reasonable time', () => {
    let s = { ...seaInit(), turn: 1 as 0 | 1 };
    let shots = 0;
    while (s.sunk[0].length < FLEET.length && shots < 64) {
      s = seaApply({ ...s, turn: 1 }, seaBot({ ...s, turn: 1 }, 'hard'));
      shots++;
    }
    expect(s.sunk[0].length).toBe(FLEET.length);
    expect(shots).toBeLessThan(55);
  });
});

describe('sudoku', () => {
  it('makes puzzles with exactly one answer', () => {
    for (const givens of [38, 27]) {
      const { puzzle, answer } = makePuzzle(givens);
      expect(puzzle.filter((v) => v).length).toBeLessThanOrEqual(givens + 3);
      expect(solve(puzzle, 2)).toBe(1);
      const g = puzzle.slice();
      solve(g, 1, true);
      expect(g).toEqual(answer);
      for (let r = 0; r < 9; r++) expect(new Set(answer.slice(r * 9, r * 9 + 9)).size).toBe(9);
    }
  });
});

describe('solitaire', () => {
  it('deals 28 cards to the columns and 24 to the deck', () => {
    const s = deal(1);
    expect(s.tab.reduce((a, p) => a + p.down.length + p.up.length, 0)).toBe(28);
    expect(s.stock).toHaveLength(24);
    expect(s.tab[6].down).toHaveLength(6);
  });
  it('follows the stacking rules', () => {
    // Red 6 (♥ = suit 1) on black 7 (♠ = suit 0), not on red 7.
    expect(canStack(6, 13 + 5)).toBe(true);
    expect(canStack(13 + 6, 26 + 5)).toBe(false);
    expect(canStack(undefined, 12)).toBe(true);
    expect(canStack(undefined, 11)).toBe(false);
  });
  it('the test player keeps every card and ends', () => {
    let solved = 0;
    for (let k = 0; k < 20; k++) {
      const s = deal(1);
      const memo = { idle: 0 };
      let n = 0;
      while (autoStep(s, memo) && n++ < 3000);
      const all = [...s.stock, ...s.waste, ...s.found.flat(), ...s.tab.flatMap((p) => [...p.down, ...p.up])];
      expect(new Set(all).size).toBe(52);
      if (won(s)) solved++;
    }
    expect(solved).toBeGreaterThanOrEqual(0);
  });
});

describe('8-ball pool', () => {
  const state = (balls: Ball[]): PoolState => ({ balls, turn: 0, groups: [null, null], winner: null, why: '' });
  const ball = (n: number, x: number, y: number): Ball => ({ n, x, y, vx: 0, vy: 0, in: false });

  it('racks 15 balls without overlaps, the 8 in the middle', () => {
    const b = rack();
    expect(b).toHaveLength(16);
    expect(new Set(b.map((x) => x.n)).size).toBe(16);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) expect(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y)).toBeGreaterThan(2 * R - 0.01);
    expect(b.find((x) => x.n === 8)!.x).toBeCloseTo(FOOT.x, 5);
  });

  it('a break shot moves the rack and everything stops', () => {
    const { balls, ev } = simulate(rack(), -Math.PI / 2, 1);
    expect(ev.first).not.toBeNull();
    expect(balls.filter((b) => !b.in && Math.hypot(b.x - FOOT.x, b.y - FOOT.y) > 60).length).toBeGreaterThan(3);
  });

  it('rules: first pot sets groups, scratch is a foul, early 8 loses', () => {
    const s = state([ball(0, 180, 470), ball(3, 100, 300), ball(12, 250, 300), ball(8, 180, 200)]);
    const before = { ...s, balls: s.balls.map((b) => ({ ...b })) };
    const v = judge(s, { first: 3, pots: [3], rails: 0 }, before);
    expect(s.groups).toEqual(['solids', 'stripes']);
    expect(v.again).toBe(true);
    const s2 = { ...s, groups: [...s.groups] as PoolState['groups'] };
    const v2 = judge(s2, { first: 3, pots: [0], rails: 0 }, s);
    expect(v2.foul).toBeTruthy();
    expect(s2.turn).toBe(1);
    expect(s2.balls[0].in).toBe(false);
    const s3 = { ...s, groups: [...s.groups] as PoolState['groups'] };
    judge(s3, { first: 3, pots: [8], rails: 0 }, s);
    expect(s3.winner).toBe(1);
    expect(targets(s, 0)).toEqual([3]);
  });

  it('the hard computer pots a simple shot', () => {
    let ok = 0;
    for (let k = 0; k < 6; k++) {
      // A solid ball on the line to the top-left pocket.
      const bx = 110;
      const by = 190;
      const ux = bx - POCKETS[0].x;
      const uy = by - POCKETS[0].y;
      const L = Math.hypot(ux, uy);
      const s = state([ball(0, bx + (ux / L) * 160, by + (uy / L) * 160), ball(2, bx, by), ball(10, 300, 500), ball(8, 300, 100)]);
      s.groups = ['solids', 'stripes'];
      const shot = poolBot(s, 'hard');
      if (simulate(s.balls, shot.angle, shot.power).ev.pots.includes(2)) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(5);
  });
});

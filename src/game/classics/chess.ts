/**
 * Chess with every rule: castling, en passant, promotion (to a Queen), check, checkmate,
 * stalemate, 50-move rule, threefold repetition and not-enough-pieces draws.
 * The computer searches a few moves ahead (alpha-beta with capture search), with a time limit.
 *
 * Board: 64 squares, index = row * 8 + col, row 0 is the top (Black's back row).
 * Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; White (player 0) positive.
 */
import type { SportDef } from '../sports/core';
import { circle, label } from '../sports/core';
import { grid, runBoard, type Level } from './board';

export type Move = { from: number; to: number; promo?: number };
export interface ChessState {
  b: number[];
  turn: 0 | 1;
  /** Castling rights: 1 White short, 2 White long, 4 Black short, 8 Black long. */
  castle: number;
  /** En passant target square or −1. */
  ep: number;
  /** Half-moves since a capture or pawn move. */
  half: number;
  /** Position keys seen so far (for threefold repetition). */
  seen: Record<string, number>;
  /** Captured pieces (for the score bar). */
  taken: [number[], number[]];
}

const P = 1,
  N = 2,
  B = 3,
  R = 4,
  Q = 5,
  K = 6;
const VAL = [0, 100, 320, 330, 500, 900, 0];
const KN = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];
const KG = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];
const ROOK = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const BISHOP = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const side = (p: number): 0 | 1 | null => (p > 0 ? 0 : p < 0 ? 1 : null);
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

export function chessInit(): ChessState {
  const back = [R, N, B, Q, K, B, N, R];
  const b = Array(64).fill(0);
  for (let c = 0; c < 8; c++) {
    b[c] = -back[c];
    b[8 + c] = -P;
    b[48 + c] = P;
    b[56 + c] = back[c];
  }
  const s: ChessState = { b, turn: 0, castle: 15, ep: -1, half: 0, seen: {}, taken: [[], []] };
  s.seen[key(s)] = 1;
  return s;
}

/** A position from standard FEN notation (used by tests and puzzles). */
export function fromFen(fen: string): ChessState {
  const [rows, turn, castle, ep] = fen.split(' ');
  const map: Record<string, number> = { p: P, n: N, b: B, r: R, q: Q, k: K };
  const b: number[] = [];
  for (const ch of rows.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let k = 0; k < Number(ch); k++) b.push(0);
    else b.push(ch === ch.toUpperCase() ? map[ch.toLowerCase()] : -map[ch]);
  }
  let c = 0;
  if (castle.includes('K')) c |= 1;
  if (castle.includes('Q')) c |= 2;
  if (castle.includes('k')) c |= 4;
  if (castle.includes('q')) c |= 8;
  const epSq = ep === '-' ? -1 : (8 - Number(ep[1])) * 8 + ep.charCodeAt(0) - 97;
  const s: ChessState = { b, turn: turn === 'w' ? 0 : 1, castle: c, ep: epSq, half: 0, seen: {}, taken: [[], []] };
  s.seen[key(s)] = 1;
  return s;
}

const key = (s: Pick<ChessState, 'b' | 'turn' | 'castle' | 'ep'>) => `${s.b.join(',')}|${s.turn}|${s.castle}|${s.ep}`;

/** Is square sq attacked by `by`? */
export function attacked(b: number[], sq: number, by: 0 | 1): boolean {
  const r = sq >> 3;
  const c = sq & 7;
  const sg = by === 0 ? 1 : -1;
  // Pawns: a White pawn one row below attacks diagonally up.
  const pr = by === 0 ? r + 1 : r - 1;
  for (const dc of [-1, 1]) if (on(pr, c + dc) && b[pr * 8 + c + dc] === sg * P) return true;
  for (const [dr, dc] of KN) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === sg * N) return true;
  for (const [dr, dc] of KG) if (on(r + dr, c + dc) && b[(r + dr) * 8 + c + dc] === sg * K) return true;
  for (const [dirs, a, z] of [
    [ROOK, R, Q],
    [BISHOP, B, Q],
  ] as const)
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (on(rr, cc)) {
        const p = b[rr * 8 + cc];
        if (p) {
          if (p === sg * a || p === sg * z) return true;
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
  return false;
}

const kingSq = (b: number[], s: 0 | 1) => b.indexOf(s === 0 ? K : -K);
export const inCheck = (st: Pick<ChessState, 'b' | 'turn'>) => attacked(st.b, kingSq(st.b, st.turn), (1 - st.turn) as 0 | 1);

/** Moves that may leave your king in check (filtered later). */
function pseudo(st: Pick<ChessState, 'b' | 'turn' | 'castle' | 'ep'>, capturesOnly = false): Move[] {
  const { b, turn } = st;
  const out: Move[] = [];
  const sg = turn === 0 ? 1 : -1;
  const add = (from: number, to: number) => {
    const p = Math.abs(b[from]);
    const row = to >> 3;
    if (p === P && (row === 0 || row === 7)) out.push({ from, to, promo: Q });
    else out.push({ from, to });
  };
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (side(p) !== turn) continue;
    const r = i >> 3;
    const c = i & 7;
    const t = Math.abs(p);
    if (t === P) {
      const dr = turn === 0 ? -1 : 1;
      const start = turn === 0 ? 6 : 1;
      if (!capturesOnly && on(r + dr, c) && !b[(r + dr) * 8 + c]) {
        add(i, (r + dr) * 8 + c);
        if (r === start && !b[(r + 2 * dr) * 8 + c]) out.push({ from: i, to: (r + 2 * dr) * 8 + c });
      }
      for (const dc of [-1, 1]) {
        if (!on(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if ((b[to] && side(b[to]) !== turn) || to === st.ep) add(i, to);
      }
    } else if (t === N || t === K) {
      for (const [dr, dc] of t === N ? KN : KG) {
        if (!on(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (b[to] ? side(b[to]) !== turn : !capturesOnly) out.push({ from: i, to });
      }
      if (t === K && !capturesOnly) {
        const home = turn === 0 ? 60 : 4;
        const opp = (1 - turn) as 0 | 1;
        if (i === home && !attacked(b, home, opp)) {
          const short = turn === 0 ? 1 : 4;
          const long = turn === 0 ? 2 : 8;
          if (st.castle & short && !b[home + 1] && !b[home + 2] && b[home + 3] === sg * R && !attacked(b, home + 1, opp) && !attacked(b, home + 2, opp))
            out.push({ from: i, to: home + 2 });
          if (st.castle & long && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] === sg * R && !attacked(b, home - 1, opp) && !attacked(b, home - 2, opp))
            out.push({ from: i, to: home - 2 });
        }
      }
    } else {
      const dirs = t === R ? ROOK : t === B ? BISHOP : [...ROOK, ...BISHOP];
      for (const [dr, dc] of dirs) {
        let rr = r + dr;
        let cc = c + dc;
        while (on(rr, cc)) {
          const to = rr * 8 + cc;
          if (b[to]) {
            if (side(b[to]) !== turn) out.push({ from: i, to });
            break;
          }
          if (!capturesOnly) out.push({ from: i, to });
          rr += dr;
          cc += dc;
        }
      }
    }
  }
  return out;
}

type Undo = { cap: number; capSq: number; castle: number; ep: number; half: number; moved: number; rookFrom: number; rookTo: number };

/** Play a move on a mutable position; returns what's needed to take it back. */
function make(st: { b: number[]; turn: 0 | 1; castle: number; ep: number; half: number }, m: Move): Undo {
  const b = st.b;
  const moved = b[m.from];
  const t = Math.abs(moved);
  let capSq = m.to;
  if (t === P && m.to === st.ep) capSq = m.to + (st.turn === 0 ? 8 : -8);
  const u: Undo = { cap: b[capSq], capSq, castle: st.castle, ep: st.ep, half: st.half, moved, rookFrom: -1, rookTo: -1 };
  b[capSq] = 0;
  b[m.from] = 0;
  b[m.to] = m.promo ? Math.sign(moved) * m.promo : moved;
  if (t === K && Math.abs(m.to - m.from) === 2) {
    u.rookFrom = m.to > m.from ? m.from + 3 : m.from - 4;
    u.rookTo = m.to > m.from ? m.from + 1 : m.from - 1;
    b[u.rookTo] = b[u.rookFrom];
    b[u.rookFrom] = 0;
  }
  if (t === K) st.castle &= st.turn === 0 ? ~3 : ~12;
  for (const [sq, bit] of [
    [63, 1],
    [56, 2],
    [7, 4],
    [0, 8],
  ])
    if (m.from === sq || m.to === sq) st.castle &= ~bit;
  st.ep = t === P && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1;
  st.half = t === P || u.cap ? 0 : st.half + 1;
  st.turn = (1 - st.turn) as 0 | 1;
  return u;
}

function unmake(st: { b: number[]; turn: 0 | 1; castle: number; ep: number; half: number }, m: Move, u: Undo) {
  const b = st.b;
  st.turn = (1 - st.turn) as 0 | 1;
  b[m.from] = u.moved;
  b[m.to] = 0;
  b[u.capSq] = u.cap;
  if (u.rookFrom >= 0) {
    b[u.rookFrom] = b[u.rookTo];
    b[u.rookTo] = 0;
  }
  st.castle = u.castle;
  st.ep = u.ep;
  st.half = u.half;
}

const legalCache = new WeakMap<ChessState, Move[]>();

export function legal(st: ChessState): Move[] {
  const hit = legalCache.get(st);
  if (hit) return hit;
  const w = { b: st.b.slice(), turn: st.turn, castle: st.castle, ep: st.ep, half: st.half };
  const out = pseudo(w).filter((m) => {
    const u = make(w, m);
    const ok = !attacked(w.b, kingSq(w.b, st.turn), w.turn);
    unmake(w, m, u);
    return ok;
  });
  legalCache.set(st, out);
  return out;
}

export function chessApply(s: ChessState, m: Move): ChessState {
  const w = { b: s.b.slice(), turn: s.turn, castle: s.castle, ep: s.ep, half: s.half };
  const u = make(w, m);
  const taken: [number[], number[]] = [[...s.taken[0]], [...s.taken[1]]];
  if (u.cap) taken[s.turn].push(Math.abs(u.cap));
  const n: ChessState = { ...w, seen: { ...s.seen }, taken };
  const k = key(n);
  n.seen[k] = (n.seen[k] ?? 0) + 1;
  return n;
}

function notEnough(b: number[]): boolean {
  const rest = b.filter((p) => p && Math.abs(p) !== K).map(Math.abs);
  return rest.length === 0 || (rest.length === 1 && (rest[0] === B || rest[0] === N));
}

export function chessResult(s: ChessState): { winner: 0 | 1 | null; scores: [number, number]; line: string } | null {
  const pts = (who: 0 | 1) => s.taken[who].reduce((a, p) => a + VAL[p] / 100, 0);
  const scores: [number, number] = [Math.round(pts(0)), Math.round(pts(1))];
  if (!legal(s).length) {
    if (inCheck(s)) return { winner: (1 - s.turn) as 0 | 1, scores, line: 'Checkmate!' };
    return { winner: null, scores, line: 'Stalemate — no legal move' };
  }
  if (s.half >= 100) return { winner: null, scores, line: '50 moves with no capture' };
  if (Object.values(s.seen).some((n) => n >= 3)) return { winner: null, scores, line: 'Same position three times' };
  if (notEnough(s.b)) return { winner: null, scores, line: 'Not enough pieces to checkmate' };
  return null;
}

/* ---------------- the computer ---------------- */

// Piece-square tables (White's view, row 0 = far side).
const PST: Record<number, number[]> = {
  [P]: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5,
    10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [N]: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10,
    15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  [B]: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10,
    10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  [R]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [Q]: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0,
    0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  [K]: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40,
    -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
};
// The king should walk to the middle once the queens are gone.
const KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30,
  -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];

/** Score from the point of view of the side to move. */
function evaluate(b: number[], turn: 0 | 1): number {
  let v = 0;
  let queens = 0;
  let minor = 0;
  for (let i = 0; i < 64; i++) {
    const t = Math.abs(b[i]);
    if (t === Q) queens++;
    if (t === N || t === B || t === R) minor++;
  }
  const endgame = queens === 0 || (queens <= 2 && minor <= 2);
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    const t = Math.abs(p);
    const sq = p > 0 ? i : (7 - (i >> 3)) * 8 + (i & 7);
    const x = VAL[t] + (t === K && endgame ? KING_END[sq] : PST[t][sq]);
    v += p > 0 ? x : -x;
  }
  return turn === 0 ? v : -v;
}

type Pos = { b: number[]; turn: 0 | 1; castle: number; ep: number; half: number };

function order(b: number[], moves: Move[]): Move[] {
  const score = (m: Move) => (b[m.to] ? 10 * VAL[Math.abs(b[m.to])] - VAL[Math.abs(b[m.from])] : 0) + (m.promo ? 800 : 0);
  return moves.map((m) => ({ m, s: score(m) })).sort((a, z) => z.s - a.s).map((x) => x.m);
}

class Timeout extends Error {}

function makeSearch(deadline: number) {
  let nodes = 0;
  const tick = () => {
    if ((++nodes & 1023) === 0 && performance.now() > deadline) throw new Timeout();
  };

  const quiesce = (p: Pos, alpha: number, beta: number, depth: number): number => {
    tick();
    const stand = evaluate(p.b, p.turn);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depth > 6) return alpha;
    for (const m of order(p.b, pseudo(p, true))) {
      const me = p.turn;
      const u = make(p, m);
      if (attacked(p.b, kingSq(p.b, me), p.turn)) {
        unmake(p, m, u);
        continue;
      }
      const v = -quiesce(p, -beta, -alpha, depth + 1);
      unmake(p, m, u);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };

  const negamax = (p: Pos, depth: number, alpha: number, beta: number, ply: number): number => {
    tick();
    if (depth <= 0) return quiesce(p, alpha, beta, 0);
    let any = false;
    for (const m of order(p.b, pseudo(p))) {
      const me = p.turn;
      const u = make(p, m);
      if (attacked(p.b, kingSq(p.b, me), p.turn)) {
        unmake(p, m, u);
        continue;
      }
      any = true;
      const v = -negamax(p, depth - 1, -beta, -alpha, ply + 1);
      unmake(p, m, u);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    if (!any) return attacked(p.b, kingSq(p.b, p.turn), (1 - p.turn) as 0 | 1) ? -100000 + ply : 0;
    return alpha;
  };
  return { negamax };
}

export function chessBot(s: ChessState, level: Level, ms = level === 'hard' ? 900 : 150): Move {
  const moves = legal(s);
  if (moves.length === 1) return moves[0];
  const deadline = performance.now() + ms;
  const { negamax } = makeSearch(deadline);
  const p: Pos = { b: s.b.slice(), turn: s.turn, castle: s.castle, ep: s.ep, half: s.half };
  let ranked = order(s.b, moves).map((m) => ({ m, v: 0 }));
  const maxDepth = level === 'hard' ? 5 : 1;
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      let alpha = -Infinity;
      const next = ranked.map(({ m }) => {
        const u = make(p, m);
        // Only moves close to the best so far need an exact score.
        let v = -negamax(p, depth - 1, -Infinity, -(alpha - 10), 1);
        alpha = Math.max(alpha, v);
        unmake(p, m, u);
        // Don't walk into a repeated position when ahead.
        const n = chessApply(s, m);
        if (Object.values(n.seen).some((c) => c >= 2) && v > 0) v -= 50;
        return { m, v };
      });
      ranked = next.sort((a, z) => z.v - a.v);
      if (ranked[0].v > 90000) break;
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      break;
    }
  }
  if (level === 'easy') {
    // Easy: wobbly judgement, and sometimes just a random move (but it still takes a mate).
    if (ranked[0].v > 90000) return ranked[0].m;
    if (Math.random() < 0.2) return moves[Math.floor(Math.random() * moves.length)];
    const noisy = ranked.map((x) => ({ m: x.m, v: x.v + (Math.random() - 0.5) * 220 }));
    noisy.sort((a, z) => z.v - a.v);
    return noisy[0].m;
  }
  const best = ranked[0].v;
  const top = ranked.filter((x) => x.v >= best - 8);
  return top[Math.floor(Math.random() * top.length)].m;
}

/* ---------------- drawing ---------------- */

const GLYPH: Record<number, string> = { [K]: '♚', [Q]: '♛', [R]: '♜', [B]: '♝', [N]: '♞', [P]: '♟' };

function piece(g: CanvasRenderingContext2D, p: number, x: number, y: number, size: number) {
  g.save();
  g.font = `${size}px "Segoe UI Symbol","Noto Sans Symbols 2","Noto Sans Symbols","DejaVu Sans","Arial Unicode MS",serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.09;
  const ch = GLYPH[Math.abs(p)] + '︎';
  g.strokeStyle = p > 0 ? '#1f2937' : '#f8fafc';
  g.strokeText(ch, x, y + size * 0.04);
  g.fillStyle = p > 0 ? '#ffffff' : '#111827';
  g.fillText(ch, x, y + size * 0.04);
  g.restore();
}

export type ChessUI = { sel: number };

export const chess: SportDef = {
  id: 'chess',
  name: 'Chess',
  icon: '♟️',
  colors: ['#a16207', '#1c1917'],
  tagline: 'The king of board games',
  how: [
    'Tap one of your pieces to see where it can go, then tap a green dot.',
    'Put the other king in check so it has no way out — that’s checkmate, you win!',
    'Castling, en passant and promotion all work. A pawn that reaches the end becomes a Queen.',
    'No legal move but not in check? That’s stalemate — a draw.',
  ],
  friend: true,
  aspect: 1,
  run: (ctx) =>
    runBoard<ChessState, Move, ChessUI>(ctx, {
      init: chessInit,
      turn: (s) => s.turn,
      apply: chessApply,
      result: chessResult,
      bot: (s, level) => chessBot(s, level),
      botDelay: 0.35,
      ui: () => ({ sel: -1 }),
      tap: (s, u, x, y) => {
        const at = grid(360, 360, 8, 8, 8).at(x, y);
        if (!at) return { u: { sel: -1 } };
        const i = at.r * 8 + at.c;
        const moves = legal(s);
        if (u.sel >= 0) {
          const m = moves.find((mv) => mv.from === u.sel && mv.to === i);
          if (m) return { u: { sel: -1 }, move: m };
        }
        if (side(s.b[i]) === s.turn && moves.some((m) => m.from === i)) return { u: { sel: i } };
        return { u: { sel: -1 } };
      },
      say: (b, a, m) => {
        if (b.b[m.from] && Math.abs(b.b[m.from]) === K && Math.abs(m.to - m.from) === 2) return inCheck(a) ? 'Castled — check!' : 'Castled!';
        if (m.promo) return 'Pawn promoted to a Queen!';
        if (inCheck(a)) return 'Check!';
        return null;
      },
      sound: (b, a, m) => (inCheck(a) ? 'hit' : b.b[m.to] || (Math.abs(b.b[m.from]) === P && m.to === b.ep) ? 'capture' : 'tick'),
      score: (s) => {
        const show = (who: 0 | 1) =>
          s.taken[who]
            .slice()
            .sort((a, z) => z - a)
            .map((p) => GLYPH[p])
            .join('') || '—';
        return { scores: ['', ''], marks: [[show(0)], [show(1)]] };
      },
      hint: 'Tap a piece, then a green dot',
      draw: (g, s, u, v) => {
        const gr = grid(v.W, v.H, 8, 8, 8);
        g.fillStyle = '#1c1917';
        g.fillRect(0, 0, v.W, v.H);
        for (let i = 0; i < 64; i++) {
          const r = i >> 3;
          const c = i & 7;
          g.fillStyle = (r + c) % 2 ? '#b58863' : '#f0d9b5';
          g.fillRect(gr.x0 + c * gr.cell, gr.y0 + r * gr.cell, gr.cell + 0.5, gr.cell + 0.5);
        }
        g.font = '700 8px system-ui,sans-serif';
        g.textBaseline = 'top';
        g.textAlign = 'left';
        for (let r = 0; r < 8; r++) {
          g.fillStyle = r % 2 ? '#f0d9b5' : '#b58863';
          g.fillText(String(8 - r), gr.x0 + 2, gr.y0 + r * gr.cell + 2);
        }
        g.textBaseline = 'bottom';
        g.textAlign = 'right';
        for (let c = 0; c < 8; c++) {
          g.fillStyle = c % 2 ? '#b58863' : '#f0d9b5';
          g.fillText('abcdefgh'[c], gr.x0 + (c + 1) * gr.cell - 2, gr.y0 + 8 * gr.cell - 1);
        }
        if (v.last) {
          g.fillStyle = '#facc1566';
          for (const sq of [v.last.from, v.last.to]) g.fillRect(gr.x0 + (sq & 7) * gr.cell, gr.y0 + (sq >> 3) * gr.cell, gr.cell, gr.cell);
        }
        if (inCheck(s)) {
          const k = kingSq(s.b, s.turn);
          const grad = g.createRadialGradient(gr.cx(k & 7), gr.cy(k >> 3), 2, gr.cx(k & 7), gr.cy(k >> 3), gr.cell * 0.6);
          grad.addColorStop(0, '#ef4444');
          grad.addColorStop(1, '#ef444400');
          g.fillStyle = grad;
          g.fillRect(gr.x0 + (k & 7) * gr.cell, gr.y0 + (k >> 3) * gr.cell, gr.cell, gr.cell);
        }
        const moves = v.mine ? legal(s) : [];
        if (u.sel >= 0) {
          g.fillStyle = '#22c55e55';
          g.fillRect(gr.x0 + (u.sel & 7) * gr.cell, gr.y0 + (u.sel >> 3) * gr.cell, gr.cell, gr.cell);
        }
        for (let i = 0; i < 64; i++) {
          const p = s.b[i];
          if (!p) continue;
          let x = gr.cx(i & 7);
          let y = gr.cy(i >> 3);
          if (v.last && i === v.last.to && v.anim < 1) {
            const f = v.last.from;
            x = gr.cx(f & 7) + (x - gr.cx(f & 7)) * v.anim;
            y = gr.cy(f >> 3) + (y - gr.cy(f >> 3)) * v.anim;
          }
          piece(g, p, x, y, gr.cell * 0.82);
        }
        if (u.sel >= 0)
          for (const m of moves)
            if (m.from === u.sel) {
              const x = gr.cx(m.to & 7);
              const y = gr.cy(m.to >> 3);
              if (s.b[m.to]) {
                g.strokeStyle = '#16a34acc';
                g.lineWidth = 4;
                g.beginPath();
                g.arc(x, y, gr.cell * 0.44, 0, Math.PI * 2);
                g.stroke();
              } else circle(g, x, y, gr.cell * 0.15, '#16a34acc');
            }
        if (inCheck(s) && !legal(s).length) label(g, 'Checkmate!', v.W / 2, v.H / 2, 34, '#fde047');
      },
    }),
};

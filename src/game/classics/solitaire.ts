/**
 * Solitaire (Klondike patience). Build the four piles up from Ace to King, one suit each.
 * In the seven columns, stack cards downwards in alternating colours; only a King goes in an
 * empty column. Tap a card and it jumps to the best place it can go. Tap the deck to turn cards
 * (1 at a time on Easy, 3 on Hard).
 */
import type { SportDef } from '../sports/core';
import { label, onPointer, rrect, setupCanvas, startLoop, timers } from '../sports/core';

export const suitOf = (c: number) => Math.floor(c / 13);
export const rankOf = (c: number) => (c % 13) + 1;
export const isRed = (c: number) => suitOf(c) === 1 || suitOf(c) === 2;
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export interface Pile {
  down: number[];
  up: number[];
}
export interface Sol {
  stock: number[];
  waste: number[];
  /** Foundation piles, one per suit (♠ ♥ ♦ ♣). */
  found: number[][];
  tab: Pile[];
  draw: 1 | 3;
  moves: number;
}

export function deal(draw: 1 | 3, deck?: number[]): Sol {
  const d = deck ?? [...Array(52).keys()];
  if (!deck)
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
  const tab: Pile[] = [];
  let k = 0;
  for (let c = 0; c < 7; c++) {
    const down = d.slice(k, k + c);
    k += c;
    tab.push({ down, up: [d[k++]] });
  }
  return { stock: d.slice(k).reverse(), waste: [], found: [[], [], [], []], tab, draw, moves: 0 };
}

export const canFound = (s: Sol, c: number) => s.found[suitOf(c)].length === rankOf(c) - 1;
export const canStack = (onto: number | undefined, c: number) => (onto === undefined ? rankOf(c) === 13 : isRed(onto) !== isRed(c) && rankOf(onto) === rankOf(c) + 1);

/** Where a card can come from. */
export type Src = { from: 'waste' } | { from: 'found'; pile: number } | { from: 'tab'; col: number; idx: number };

const flip = (p: Pile) => {
  if (!p.up.length && p.down.length) p.up.push(p.down.pop()!);
};

/** Move the card at src (with the cards on top of it) to the best place. Returns true if it moved. */
export function autoMove(s: Sol, src: Src): boolean {
  let cards: number[];
  if (src.from === 'waste') cards = s.waste.length ? [s.waste[s.waste.length - 1]] : [];
  else if (src.from === 'found') cards = s.found[src.pile].length ? [s.found[src.pile][s.found[src.pile].length - 1]] : [];
  else cards = s.tab[src.col].up.slice(src.idx);
  if (!cards.length) return false;
  const c = cards[0];
  const take = () => {
    if (src.from === 'waste') s.waste.pop();
    else if (src.from === 'found') s.found[src.pile].pop();
    else {
      s.tab[src.col].up.splice(src.idx);
      flip(s.tab[src.col]);
    }
    s.moves++;
  };
  // 1. Onto a foundation (single cards only).
  if (cards.length === 1 && src.from !== 'found' && canFound(s, c)) {
    take();
    s.found[suitOf(c)].push(c);
    return true;
  }
  // 2. Onto another column: a column with cards first, then an empty one (Kings only).
  const here = src.from === 'tab' ? src.col : -1;
  const targets = s.tab
    .map((p, i) => ({ p, i }))
    .filter(({ p, i }) => i !== here && canStack(p.up[p.up.length - 1] ?? (p.down.length ? -1 : undefined), c) && !(p.down.length && !p.up.length));
  const filled = targets.find(({ p }) => p.up.length);
  // A King that is already alone at the bottom of a column has nowhere better to go.
  const pointless = src.from === 'tab' && src.idx === 0 && !s.tab[src.col].down.length;
  const empty = pointless ? undefined : targets.find(({ p }) => !p.up.length && !p.down.length);
  const to = filled ?? empty;
  if (!to) return false;
  take();
  to.p.up.push(...cards);
  return true;
}

export function drawCards(s: Sol): 'drew' | 'reset' | 'none' {
  if (s.stock.length) {
    for (let k = 0; k < s.draw && s.stock.length; k++) s.waste.push(s.stock.pop()!);
    s.moves++;
    return 'drew';
  }
  if (!s.waste.length) return 'none';
  s.stock = s.waste.reverse();
  s.waste = [];
  return 'reset';
}

export const foundCount = (s: Sol) => s.found.reduce((a, f) => a + f.length, 0);
export const won = (s: Sol) => foundCount(s) === 52;
/** Every card is face up and the deck is empty: the rest is automatic. */
export const canFinish = (s: Sol) => !s.stock.length && !s.waste.length && s.tab.every((p) => !p.down.length);

/** A simple player (used by the test mode and tests): returns false when it gives up. */
export function autoStep(s: Sol, memo: { idle: number }): boolean {
  // Cards to the foundations.
  const w = s.waste[s.waste.length - 1];
  if (w !== undefined && canFound(s, w) && autoMove(s, { from: 'waste' })) {
    memo.idle = 0;
    return true;
  }
  for (let i = 0; i < 7; i++) {
    const p = s.tab[i];
    if (p.up.length && canFound(s, p.up[p.up.length - 1]) && autoMove(s, { from: 'tab', col: i, idx: p.up.length - 1 })) {
      memo.idle = 0;
      return true;
    }
  }
  // Moves that turn over a face-down card.
  for (let i = 0; i < 7; i++) {
    const p = s.tab[i];
    if (p.up.length && p.down.length && autoMove(s, { from: 'tab', col: i, idx: 0 })) {
      memo.idle = 0;
      return true;
    }
  }
  if (s.waste.length && autoMove(s, { from: 'waste' })) {
    memo.idle = 0;
    return true;
  }
  const r = drawCards(s);
  if (r === 'reset') memo.idle++;
  return r !== 'none' && memo.idle < 3;
}

/* ---------------- screen ---------------- */

const CW = 46;
const CH = 64;
const colX = (c: number) => 4 + c * (352 / 7) + (352 / 7 - CW) / 2;
const TOP_Y = 8;
const TAB_Y = 84;

function card(g: CanvasRenderingContext2D, c: number, x: number, y: number, glow = false) {
  rrect(g, x, y, CW, CH, 6);
  g.fillStyle = '#fff';
  g.fill();
  g.strokeStyle = glow ? '#facc15' : '#94a3b8';
  g.lineWidth = glow ? 3 : 1;
  g.stroke();
  const col = isRed(c) ? '#dc2626' : '#111827';
  g.fillStyle = col;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = '800 14px system-ui,sans-serif';
  g.fillText(RANKS[rankOf(c)], x + 4, y + 3);
  g.font = '13px system-ui,sans-serif';
  g.fillText(SUITS[suitOf(c)], x + 4 + (rankOf(c) === 10 ? 19 : 11), y + 4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${rankOf(c) > 10 ? 800 : 400} ${rankOf(c) > 10 ? 22 : 26}px system-ui,sans-serif`;
  g.fillText(rankOf(c) > 10 ? RANKS[rankOf(c)] + SUITS[suitOf(c)] : SUITS[suitOf(c)], x + CW / 2, y + CH * 0.62);
}

function back(g: CanvasRenderingContext2D, x: number, y: number) {
  rrect(g, x, y, CW, CH, 6);
  const grad = g.createLinearGradient(x, y, x + CW, y + CH);
  grad.addColorStop(0, '#2563eb');
  grad.addColorStop(1, '#7c3aed');
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = '#ffffff88';
  g.lineWidth = 1.5;
  rrect(g, x + 4, y + 4, CW - 8, CH - 8, 4);
  g.stroke();
}

function slot(g: CanvasRenderingContext2D, x: number, y: number, txt = '') {
  rrect(g, x, y, CW, CH, 6);
  g.strokeStyle = '#ffffff44';
  g.lineWidth = 1.5;
  g.stroke();
  if (txt) label(g, txt, x + CW / 2, y + CH / 2, 20, '#ffffff55');
}

export const solitaire: SportDef = {
  id: 'solitaire',
  name: 'Solitaire',
  icon: '🂡',
  colors: ['#15803d', '#14532d'],
  tagline: 'The classic patience card game',
  how: [
    'Move every card to the four piles at the top, from Ace up to King, one suit each.',
    'In the seven columns, put a card on one rank higher of the other colour (red 6 on black 7).',
    'Tap a card and it jumps to the best place. Only a King can go in an empty column.',
    'Tap the deck to turn cards: 1 at a time on Easy, 3 on Hard.',
  ],
  friend: false,
  solo: true,
  aspect: 1.5,
  run(ctx) {
    const { canvas, W, H, sfx } = ctx;
    const g = setupCanvas(canvas, W, H);
    const t = timers();
    const s = deal(ctx.level === 'hard' ? 3 : 1);
    let done = false;
    let clock = 0;
    let flash: { x: number; y: number; at: number } | null = null;
    let finishing = false;
    const GIVE = { x: W - 108, y: H - 40, w: 100, h: 32 };

    const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    const hud = () =>
      ctx.hud({
        status: done ? (won(s) ? 'Solved!' : 'Game over') : `${foundCount(s)} of 52 cards home`,
        sub: done ? undefined : finishing ? 'Finishing…' : 'Tap a card to move it · tap the deck for more',
        scores: [fmt(clock), ''],
        turn: done ? null : 0,
      });

    const finish = (win: boolean) => {
      if (done) return;
      done = true;
      hud();
      if (win) sfx.cheer(true);
      else sfx.wrong();
      t.after(1.4, () =>
        ctx.end({ winner: win ? 0 : 1, scores: [foundCount(s), 52], line: win ? `All 52 cards home in ${fmt(clock)} · ${s.moves} moves` : `${foundCount(s)} of 52 cards home` }),
      );
    };

    const after = () => {
      if (won(s)) finish(true);
      else if (canFinish(s) && !finishing) {
        finishing = true;
        autoFinish();
      }
      hud();
    };
    const autoFinish = () => {
      if (done) return;
      for (let i = 0; i < 7; i++) {
        const p = s.tab[i];
        if (p.up.length && canFound(s, p.up[p.up.length - 1])) {
          autoMove(s, { from: 'tab', col: i, idx: p.up.length - 1 });
          sfx.tick();
          break;
        }
      }
      hud();
      if (won(s)) finish(true);
      else t.after(0.07, autoFinish);
    };

    /** Where each tableau card is drawn. */
    const fan = (p: Pile) => {
      const avail = H - 50 - TAB_Y - CH;
      const downGap = 7;
      const upGap = Math.min(20, p.up.length > 1 ? (avail - p.down.length * downGap) / (p.up.length - 1) : 20);
      return { downGap, upGap };
    };

    const stopInput = onPointer(canvas, W, {
      down: (pt) => {
        if (done || finishing || ctx.auto) return;
        // Give up.
        if (pt.x > GIVE.x && pt.x < GIVE.x + GIVE.w && pt.y > GIVE.y && pt.y < GIVE.y + GIVE.h) {
          finish(false);
          return;
        }
        // Deck.
        if (pt.y >= TOP_Y && pt.y <= TOP_Y + CH) {
          if (pt.x >= colX(0) && pt.x <= colX(0) + CW) {
            const r = drawCards(s);
            if (r !== 'none') sfx.pop();
            return after();
          }
          if (pt.x >= colX(1) && pt.x <= colX(2) + CW * 0.6 && s.waste.length) {
            if (autoMove(s, { from: 'waste' })) {
              sfx.tick();
              flash = null;
            } else flash = { x: colX(1) + (s.draw === 3 ? Math.min(2, s.waste.length - 1) * 14 : 0), y: TOP_Y, at: clock };
            return after();
          }
          for (let f = 0; f < 4; f++)
            if (pt.x >= colX(3 + f) && pt.x <= colX(3 + f) + CW) {
              if (autoMove(s, { from: 'found', pile: f })) sfx.tick();
              return after();
            }
          return;
        }
        // Columns.
        const col = Math.floor((pt.x - 4) / (352 / 7));
        if (col < 0 || col > 6 || pt.y < TAB_Y) return;
        const p = s.tab[col];
        const { downGap, upGap } = fan(p);
        const y0 = TAB_Y + p.down.length * downGap;
        if (!p.up.length) return;
        let idx = Math.floor((pt.y - y0) / upGap);
        if (pt.y < y0) return;
        idx = Math.min(idx, p.up.length - 1);
        if (pt.y > y0 + (p.up.length - 1) * upGap + CH) return;
        if (autoMove(s, { from: 'tab', col, idx })) sfx.tick();
        else flash = { x: colX(col), y: y0 + idx * upGap, at: clock };
        after();
      },
    });

    const memo = { idle: 0 };
    let autoT = 0;
    const stopLoop = startLoop((dt) => {
      if (!done) clock += dt;
      if (ctx.auto && !done && !finishing && (autoT += dt) > 0.06) {
        autoT = 0;
        if (!autoStep(s, memo)) finish(false);
        else after();
      }
      draw();
    });
    let lastSec = -1;

    function draw() {
      if (Math.floor(clock) !== lastSec) {
        lastSec = Math.floor(clock);
        hud();
      }
      const grad = g.createRadialGradient(W / 2, H * 0.4, 30, W / 2, H * 0.4, H);
      grad.addColorStop(0, '#16a34a');
      grad.addColorStop(1, '#14532d');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // Deck and turned cards.
      if (s.stock.length) {
        back(g, colX(0), TOP_Y);
        label(g, String(s.stock.length), colX(0) + CW / 2, TOP_Y + CH / 2, 15, '#fff');
      } else slot(g, colX(0), TOP_Y, s.waste.length ? '↻' : '');
      const show = s.waste.slice(-s.draw);
      show.forEach((c, k) => card(g, c, colX(1) + k * 14, TOP_Y));
      for (let f = 0; f < 4; f++) {
        const pile = s.found[f];
        if (pile.length) card(g, pile[pile.length - 1], colX(3 + f), TOP_Y);
        else slot(g, colX(3 + f), TOP_Y, SUITS[f]);
      }
      for (let c = 0; c < 7; c++) {
        const p = s.tab[c];
        const { downGap, upGap } = fan(p);
        if (!p.down.length && !p.up.length) slot(g, colX(c), TAB_Y, 'K');
        p.down.forEach((_x, k) => back(g, colX(c), TAB_Y + k * downGap));
        const y0 = TAB_Y + p.down.length * downGap;
        p.up.forEach((x, k) => card(g, x, colX(c), y0 + k * upGap));
      }
      if (flash && clock - flash.at < 0.5) {
        rrect(g, flash.x + Math.sin((clock - flash.at) * 50) * 2, flash.y, CW, CH, 6);
        g.strokeStyle = '#ef4444';
        g.lineWidth = 3;
        g.stroke();
      }
      if (!done && !ctx.auto) {
        rrect(g, GIVE.x, GIVE.y, GIVE.w, GIVE.h, 10);
        g.fillStyle = '#00000055';
        g.fill();
        label(g, '🏳️ Give up', GIVE.x + GIVE.w / 2, GIVE.y + GIVE.h / 2, 12);
      }
      label(g, `${s.moves} moves`, 12, H - 24, 12, '#bbf7d0', 'left');
    }

    hud();
    return () => {
      stopLoop();
      stopInput();
      t.clear();
    };
  },
};

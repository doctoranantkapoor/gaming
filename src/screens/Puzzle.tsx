import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { nav } from '../app';
import type { Profile } from '../backend/types';
import {
  BLOCK_COLORS,
  SIZE,
  cellsOf,
  dailyId,
  dailyNumber,
  dailySeed,
  fits,
  fitsAnywhere,
  newBlockGame,
  placePiece,
  sizeOf,
  wouldClear,
  type BlockGame,
  type Cells,
} from '../game/blocks';
import type { RoundReport } from '../game/progress';
import { sfx } from '../game/sfx';
import { GameBoard, ReportRewards } from '../ui/Progress';
import { markPlayed } from '../game/recent';

type Mode = 'daily' | 'endless';

/* ---------------- saving your game on this device ---------------- */

function load<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
const gameKey = (mode: Mode, uid: string) => `pf:blocks:${uid}:${mode}`;
const bestKey = (mode: Mode, uid: string, day: number) => `pf:blocks:${uid}:best:${mode === 'daily' ? day : 'endless'}`;

function freshGame(mode: Mode, day: number): BlockGame {
  return newBlockGame(mode === 'daily' ? day : (Date.now() ^ Math.floor(Math.random() * 1e9)) & 0x7fffffff);
}

function resume(mode: Mode, uid: string, day: number): BlockGame {
  const s = load<{ day: number; game: BlockGame }>(gameKey(mode, uid));
  if (s?.game && !s.game.over && (mode === 'endless' || s.day === day) && Array.isArray(s.game.grid) && s.game.grid.length === SIZE * SIZE) return s.game;
  return freshGame(mode, day);
}

/* ---------------- screen ---------------- */

export default function Puzzle({ me }: { me: Profile }) {
  const today = useMemo(() => new Date(), []);
  const day = dailySeed(today);
  const [mode, setMode] = useState<Mode>(() => (load<Mode>('pf:blocks:mode') === 'endless' ? 'endless' : 'daily'));
  const [game, setGame] = useState<BlockGame>(() => resume(mode, me.id, day));
  const [best, setBest] = useState<number>(() => load<number>(bestKey(mode, me.id, day)) ?? 0);
  const [showOver, setShowOver] = useState(false);
  const [boardTick, setBoardTick] = useState(0);
  const [flash, setFlash] = useState<{ id: number; cells: { i: number; color: number }[] } | null>(null);
  const [pop, setPop] = useState<{ id: number; text: string; big: boolean } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ slot: number; x: number; y: number; touch: boolean; moved: boolean; sx: number; sy: number } | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const flashId = useRef(0);
  useEffect(() => {
    if (game.moves > 0) markPlayed(me.id, 'puzzle');
  }, [game.moves > 0, me.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchMode = (m: Mode) => {
    if (m === mode) return;
    save('pf:blocks:mode', m);
    setMode(m);
    setGame(resume(m, me.id, day));
    setBest(load<number>(bestKey(m, me.id, day)) ?? 0);
    setShowOver(false);
    setSelected(null);
  };

  // Keep the game so a refresh carries on where you were.
  useEffect(() => save(gameKey(mode, me.id), { day, game }), [game, mode, me.id, day]);
  useEffect(() => {
    if (!game.over) return;
    if (game.score > best) {
      setBest(game.score);
      save(bestKey(mode, me.id, day), game.score);
    }
    const t = setTimeout(() => {
      setShowOver(true);
      sfx.wrong();
    }, 700);
    return () => clearTimeout(t);
  }, [game.over]); // eslint-disable-line react-hooks/exhaustive-deps

  const restart = () => {
    setGame(freshGame(mode, day));
    setShowOver(false);
    setSelected(null);
    setBoardTick((t) => t + 1);
  };

  /* ---------- placing ---------- */

  const place = (slot: number, x: number, y: number): boolean => {
    const piece = game.tray[slot];
    if (!piece) return false;
    const r = placePiece(game, slot, x, y);
    if (!r) return false;
    const n = r.rows.length + r.cols.length;
    if (n) {
      // Show the cleared blocks popping, in the colours they had.
      const before = [...game.grid];
      cellsOf(piece).forEach(([dx, dy]) => (before[(y + dy) * SIZE + x + dx] = piece.color));
      const cleared = new Set<number>();
      r.rows.forEach((row) => {
        for (let i = 0; i < SIZE; i++) cleared.add(row * SIZE + i);
      });
      r.cols.forEach((col) => {
        for (let i = 0; i < SIZE; i++) cleared.add(i * SIZE + col);
      });
      const id = ++flashId.current;
      setFlash({ id, cells: [...cleared].map((i) => ({ i, color: before[i] })) });
      setTimeout(() => setFlash((f) => (f?.id === id ? null : f)), 450);
      const combo = r.game.combo;
      setPop({ id, text: r.allClear ? `ALL CLEAR! +${r.gained}` : `+${r.gained}${combo > 1 ? `  Combo ×${combo}` : ''}`, big: r.allClear || n > 1 || combo > 2 });
      setTimeout(() => setPop((p) => (p?.id === id ? null : p)), 1000);
      if (r.allClear || n > 1) sfx.checkpoint();
      else sfx.coin();
      navigator.vibrate?.(n > 1 ? [30, 30, 60] : 35);
    } else sfx.land();
    setGame(r.game);
    setSelected(null);
    return true;
  };

  /* ---------- dragging ---------- */

  const boardCell = () => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { rect, cell: rect.width / SIZE };
  };

  /** Where a piece would land for a pointer position (top-left cell), or null if off the board. */
  const target = (slot: number, px: number, py: number, touch: boolean) => {
    const b = boardCell();
    const piece = game.tray[slot];
    if (!b || !piece) return null;
    const { w, h } = sizeOf(cellsOf(piece));
    const left = px - (w * b.cell) / 2;
    const top = touch ? py - h * b.cell - b.cell * 0.8 : py - (h * b.cell) / 2;
    return { x: Math.round((left - b.rect.left) / b.cell), y: Math.round((top - b.rect.top) / b.cell), left, top, cell: b.cell };
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, moved: d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8 } : d));
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setDrag(null);
      const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8;
      if (!moved) {
        // A tap: select the piece, then tap the board.
        setSelected((s) => (s === d.slot ? null : d.slot));
        sfx.pop();
      } else {
        const t = target(d.slot, e.clientX, e.clientY, d.touch);
        if (!t || !place(d.slot, t.x, t.y)) navigator.vibrate?.(15);
      }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
  }, [drag?.slot, game]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (slot: number, e: RPointerEvent) => {
    if (game.over || !game.tray[slot]) return;
    e.preventDefault();
    setDrag({ slot, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, touch: e.pointerType !== 'mouse', moved: false });
  };

  // Preview: where the dragged (or selected + hovered) piece would go.
  let preview: { cells: Set<number>; ok: boolean; lines: Set<number>; color: number } | null = null;
  const previewFor = (slot: number, x: number, y: number) => {
    const piece = game.tray[slot]!;
    const cells: Cells = cellsOf(piece);
    const ok = fits(game.grid, cells, x, y);
    const set = new Set<number>();
    cells.forEach(([dx, dy]) => {
      const cx = x + dx;
      const cy = y + dy;
      if (cx >= 0 && cy >= 0 && cx < SIZE && cy < SIZE) set.add(cy * SIZE + cx);
    });
    const lines = new Set<number>();
    if (ok) {
      const { rows, cols } = wouldClear(game.grid, cells, x, y);
      rows.forEach((r) => {
        for (let i = 0; i < SIZE; i++) lines.add(r * SIZE + i);
      });
      cols.forEach((c) => {
        for (let i = 0; i < SIZE; i++) lines.add(i * SIZE + c);
      });
    }
    return { cells: set, ok, lines, color: piece.color };
  };
  let ghost: { left: number; top: number; cell: number } | null = null;
  if (drag?.moved && game.tray[drag.slot]) {
    const t = target(drag.slot, drag.x, drag.y, drag.touch);
    if (t) {
      ghost = t;
      if (t.x > -3 && t.y > -3 && t.x < SIZE + 1 && t.y < SIZE + 1) preview = previewFor(drag.slot, t.x, t.y);
    }
  } else if (selected != null && hover && game.tray[selected]) {
    const { w, h } = sizeOf(cellsOf(game.tray[selected]!));
    preview = previewFor(selected, hover.x - Math.floor((w - 1) / 2), hover.y - Math.floor((h - 1) / 2));
  }

  const tapCell = (i: number) => {
    if (selected == null || !game.tray[selected]) return;
    const { w, h } = sizeOf(cellsOf(game.tray[selected]!));
    const x = (i % SIZE) - Math.floor((w - 1) / 2);
    const y = Math.floor(i / SIZE) - Math.floor((h - 1) / 2);
    if (!place(selected, x, y)) navigator.vibrate?.(15);
  };

  const flashMap = new Map(flash?.cells.map((c) => [c.i, c.color]) ?? []);
  const report: RoundReport | null = game.over
    ? {
        gameId: mode === 'daily' ? dailyId(today) : 'puzzle',
        mode: 'puzzle',
        rank: 1,
        players: 1,
        humans: 1,
        coins: 0,
        kos: 0,
        quiz: 0,
        finished: false,
        score: Math.min(game.score, 100000),
        label: `${game.score.toLocaleString()} pts`,
      }
    : null;

  return (
    <div className="page puzzle-page">
      <div className="puzzle-top">
        <button className="btn ghost small" onClick={() => nav('/')}>
          ← Back
        </button>
        <div className="seg-tabs">
          <button className={mode === 'daily' ? 'on' : ''} onClick={() => switchMode('daily')}>
            📅 Daily #{dailyNumber(today)}
          </button>
          <button className={mode === 'endless' ? 'on' : ''} onClick={() => switchMode('endless')}>
            ♾️ Endless
          </button>
        </div>
      </div>

      <div className="puzzle-scores">
        <div>
          <span className="muted small">Score</span>
          <b className="puzzle-score">{game.score.toLocaleString()}</b>
        </div>
        {game.combo > 1 && <span className="puzzle-combo">🔥 Combo ×{game.combo}</span>}
        <div className="right">
          <span className="muted small">{mode === 'daily' ? 'Best today' : 'Best'}</span>
          <b>{Math.max(best, game.score).toLocaleString()}</b>
        </div>
      </div>

      <div className="puzzle-board-wrap">
        <div ref={boardRef} className="puzzle-board" onPointerLeave={() => setHover(null)}>
          {game.grid.map((c, i) => {
            const fl = flashMap.get(i);
            const inPrev = preview?.cells.has(i);
            const color = c >= 0 ? BLOCK_COLORS[c] : inPrev && preview!.ok ? BLOCK_COLORS[preview!.color] : undefined;
            return (
              <div
                key={i}
                className={`pz-cell ${c >= 0 ? 'full' : ''} ${inPrev ? (preview!.ok ? 'prev' : 'bad') : ''} ${preview?.lines.has(i) ? 'line' : ''}`}
                style={color ? { ['--b' as string]: color } : undefined}
                onPointerEnter={() => setHover({ x: i % SIZE, y: Math.floor(i / SIZE) })}
                onClick={() => tapCell(i)}
              >
                {fl != null && <span className="pz-pop" style={{ ['--b' as string]: BLOCK_COLORS[fl] }} />}
              </div>
            );
          })}
          {pop && (
            <div key={pop.id} className={`puzzle-pop ${pop.big ? 'big' : ''}`}>
              {pop.text}
            </div>
          )}
        </div>
      </div>

      <div className="puzzle-tray">
        {game.tray.map((p, slot) => (
          <div
            key={slot}
            className={`tray-slot ${selected === slot ? 'sel' : ''} ${p && !fitsAnywhere(game.grid, cellsOf(p)) ? 'nofit' : ''} ${drag?.slot === slot && drag.moved ? 'dragging' : ''}`}
            onPointerDown={(e) => startDrag(slot, e)}
            role={p ? 'button' : undefined}
            aria-label={p ? `Piece ${slot + 1}` : undefined}
          >
            {p && <PieceView cells={cellsOf(p)} color={p.color} cell={22} />}
          </div>
        ))}
      </div>
      <p className="muted small center-text puzzle-hint">Drag a piece onto the board (or tap it, then tap the board). Fill a row or column to clear it!</p>

      {ghost && drag && game.tray[drag.slot] && (
        <div className="puzzle-ghost" style={{ left: ghost.left, top: ghost.top }}>
          <PieceView cells={cellsOf(game.tray[drag.slot]!)} color={game.tray[drag.slot]!.color} cell={ghost.cell} />
        </div>
      )}

      <GameBoard
        gameId={mode === 'daily' ? dailyId(today) : 'puzzle'}
        mode="puzzle"
        meId={me.id}
        title={mode === 'daily' ? `🏆 Today’s best — Daily #${dailyNumber(today)}` : '🏆 Best ever (Endless)'}
        refresh={boardTick}
      />

      {game.over && showOver && (
        <div className="results ludo-results">
          <div className="results-card">
            <span className="results-kicker">{mode === 'daily' ? `📅 Daily #${dailyNumber(today)}` : '♾️ Endless'} · no more moves</span>
            <h1>{game.score.toLocaleString()} pts</h1>
            {game.tray.some(Boolean) && (
              <div className="pz-left" aria-label="Pieces that did not fit">
                <span className="muted small">No space left for:</span>
                {game.tray.map((p, i) => p && <PieceView key={i} cells={cellsOf(p)} color={p.color} cell={12} />)}
              </div>
            )}
            {game.score >= best && game.score > 0 && <p className="level-up">⭐ New best!</p>}
            <p className="muted">
              {game.lines} lines cleared · {game.moves} pieces placed
            </p>
            <ReportRewards id={`puzzle-${mode}-${game.seed}-${game.moves}-${game.score}`} report={report} />
            <div className="btn-row center">
              <button className="btn primary big" onClick={restart}>
                🔁 Play again
              </button>
              <button
                className="btn"
                onClick={() => {
                  setShowOver(false);
                  setBoardTick((t) => t + 1);
                }}
              >
                See leaderboard
              </button>
            </div>
            <p className="muted small">
              {mode === 'daily' ? 'Same pieces for everyone today — try again to beat your best. New puzzle tomorrow! ' : ''}Fair pieces: they never get harder as your score goes up.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function PieceView({ cells, color, cell }: { cells: Cells; color: number; cell: number }) {
  const { w, h } = sizeOf(cells);
  return (
    <div className="pz-piece" style={{ width: w * cell, height: h * cell, gridTemplateColumns: `repeat(${w}, ${cell}px)`, gridTemplateRows: `repeat(${h}, ${cell}px)` }}>
      {cells.map(([x, y]) => (
        <span key={`${x}-${y}`} className="pz-block" style={{ gridColumn: x + 1, gridRow: y + 1, ['--b' as string]: BLOCK_COLORS[color] }} />
      ))}
    </div>
  );
}

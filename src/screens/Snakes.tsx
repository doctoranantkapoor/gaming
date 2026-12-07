/**
 * Snakes & Ladders: the board, the moving tokens and the results.
 * The table (online / vs computer / pass & play) is the same one Ludo uses.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { backend, nav } from '../app';
import { LUDO_COLORS } from '../game/ludo';
import type { RoundReport } from '../game/progress';
import { sfx } from '../game/sfx';
import { GOAL, SLIDE_MS, SNAKES_BOARDS, SNAKES_MODES, STEP_MS, snakesStandings, squareCell, type SnakesGame } from '../game/snakes';
import { EMOTES } from '../net/room';
import { TURN_MS, type LudoTable, type TableSnap } from '../net/ludoTable';
import { AvatarIcon } from '../ui/common';
import { Dice, FairDice, useDiceRoll } from '../ui/Dice';
import { ReportRewards } from '../ui/Progress';
import { PlayerMore } from '../ui/Safety';
import { t } from '../i18n';

type Pt = { x: number; y: number };

/** Middle of square n; 0 = the start strip under the board. */
function center(n: number, seat = 0): Pt {
  if (n <= 0) return { x: 2.4 + seat * 0.9, y: 10.5 };
  const { col, row } = squareCell(Math.min(n, GOAL));
  return { x: col + 0.5, y: row + 0.5 };
}

/** A wiggly line from a snake's head to its tail. */
function snakePoints(head: number, tail: number): Pt[] {
  const a = center(head);
  const b = center(tail);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  const halfWaves = Math.max(2, Math.round(len / 0.9));
  const amp = Math.min(0.32, 0.12 + len * 0.03);
  const out: Pt[] = [];
  const n = Math.max(24, Math.round(len * 14));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const w = Math.sin(f * halfWaves * Math.PI) * amp;
    out.push({ x: a.x + dx * f + px * w, y: a.y + dy * f + py * w });
  }
  return out;
}

const SNAKE_COLORS = ['#2e7d32', '#6a1b9a', '#e65100', '#00838f', '#c2185b', '#558b2f', '#4527a0', '#ef6c00'];
const CELL_COLORS = ['#ffe9a8', '#c8ecc4', '#bfe0fb', '#fbcfe0', '#e2d3f7'];

const pathOf = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ');

function alongPath(pts: Pt[], f: number): Pt {
  const k = Math.min(pts.length - 1, Math.max(0, f * (pts.length - 1)));
  const i = Math.floor(k);
  const j = Math.min(pts.length - 1, i + 1);
  const r = k - i;
  return { x: pts[i].x + (pts[j].x - pts[i].x) * r, y: pts[i].y + (pts[j].y - pts[i].y) * r };
}

const ease = (f: number) => (f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2);

interface Anim {
  seat: number;
  key: number;
  t0: number;
  /** Squares stepped through, one hop each. */
  steps: number[];
  slide: Pt[] | null;
}

function motionFor(game: SnakesGame): Anim | null {
  const m = game.last;
  if (!m || (m.to === m.from && !m.via)) return null;
  const steps: number[] = [];
  for (let s = m.from; s !== m.to; s += m.to > m.from ? 1 : -1) steps.push(s);
  steps.push(m.to);
  let slide: Pt[] | null = null;
  if (m.via === 'ladder') slide = [center(m.to), center(m.end)];
  if (m.via === 'snake') slide = snakePoints(m.to, m.end);
  return { seat: m.seat, key: game.seq, t0: performance.now(), steps, slide };
}

/** Play the last move: hop square by square, then climb the ladder or slide down the snake. */
function useMotion(game: SnakesGame) {
  const [anim, setAnim] = useState<Anim | null>(null);
  const [, setFrame] = useState(0);
  // Start the animation in the same render the move arrives in, so nothing (like the
  // results card) shows for a moment before the token starts moving.
  const [seq, setSeq] = useState(game.seq);
  if (seq !== game.seq) {
    setSeq(game.seq);
    setAnim(motionFor(game));
  }

  const hopMs = anim ? (anim.steps.length - 1) * STEP_MS : 0;
  const total = anim ? hopMs + (anim.slide ? SLIDE_MS : 0) : 0;
  const now = anim ? performance.now() - anim.t0 : 0;

  // Sounds as the token moves.
  const played = useRef({ key: -1, hops: 0, slid: false });
  useEffect(() => {
    if (!anim) return;
    let raf = 0;
    const loop = () => {
      const el = performance.now() - anim.t0;
      const p = played.current;
      if (p.key !== anim.key) Object.assign(p, { key: anim.key, hops: 0, slid: false });
      const hops = Math.min(anim.steps.length - 1, Math.floor(el / STEP_MS));
      while (p.hops < hops) {
        p.hops++;
        sfx.step();
      }
      if (anim.slide && !p.slid && el >= hopMs) {
        p.slid = true;
        if (game.last?.via === 'ladder') sfx.checkpoint();
        else {
          sfx.wrong();
          navigator.vibrate?.([40, 30, 80]);
        }
      }
      if (el >= total) {
        setAnim(null);
        return;
      }
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [anim]); // eslint-disable-line react-hooks/exhaustive-deps

  let pos: Pt | null = null;
  if (anim) {
    if (now < hopMs) {
      const k = now / STEP_MS;
      const i = Math.floor(k);
      const a = center(anim.steps[i], anim.seat);
      const b = center(anim.steps[i + 1], anim.seat);
      const f = k - i;
      pos = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f - Math.sin(f * Math.PI) * 0.35 };
    } else if (anim.slide) pos = alongPath(anim.slide, ease(Math.min(1, (now - hopMs) / SLIDE_MS)));
    else pos = center(anim.steps[anim.steps.length - 1], anim.seat);
  }
  return { moving: anim ? anim.seat : -1, pos };
}

function Board({ game, moving, pos }: { game: SnakesGame; moving: number; pos: Pt | null }) {
  const board = SNAKES_BOARDS[game.mode];
  const snakes = useMemo(() => Object.entries(board.snakes).map(([h, tl]) => ({ head: Number(h), tail: tl, pts: snakePoints(Number(h), tl) })), [board]);

  // Tokens that share a square sit side by side.
  const bySquare = new Map<number, number[]>();
  game.tokens.forEach(([p], seat) => {
    if (seat === moving || p <= 0) return;
    bySquare.set(p, [...(bySquare.get(p) ?? []), seat]);
  });
  const spot = (seat: number): Pt => {
    const p = game.tokens[seat][0];
    if (seat === moving && pos) return pos;
    const c = center(p, seat);
    if (p <= 0) return c;
    const here = bySquare.get(p) ?? [];
    if (here.length < 2) return c;
    const i = here.indexOf(seat);
    return { x: c.x + (i % 2 ? 0.2 : -0.2), y: c.y + (i < 2 ? -0.2 : 0.2) };
  };
  const small = (seat: number) => seat !== moving && game.tokens[seat][0] > 0 && (bySquare.get(game.tokens[seat][0])?.length ?? 0) > 1;

  return (
    <div className="ludo-board-wrap snakes-board-wrap">
      <svg className="ludo-board snakes-board" viewBox="-0.1 -0.1 10.2 11.1" role="img" aria-label="Snakes and Ladders board">
        <rect x={-0.1} y={-0.1} width={10.2} height={11.1} rx={0.3} fill="#3b2a1a" />
        {Array.from({ length: GOAL }, (_, i) => {
          const n = i + 1;
          const { col, row } = squareCell(n);
          return (
            <g key={n}>
              <rect x={col} y={row} width={1} height={1} fill={n === GOAL ? '#ffd54f' : CELL_COLORS[(col + row * 2) % CELL_COLORS.length]} stroke="#0002" strokeWidth={0.02} />
              <text x={col + 0.07} y={row + 0.27} fontSize={0.23} fontWeight={700} fill="#0007">
                {n}
              </text>
            </g>
          );
        })}
        <text x={0.55} y={0.82} fontSize={0.42} textAnchor="middle">
          👑
        </text>
        {/* ladders */}
        {Object.entries(board.ladders).map(([f, top]) => {
          const a = center(Number(f));
          const b = center(top);
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const px = (-(b.y - a.y) / len) * 0.17;
          const py = ((b.x - a.x) / len) * 0.17;
          const rungs = Math.max(2, Math.round(len / 0.36));
          return (
            <g key={f} className="snl-ladder">
              {[1, -1].map((s) => (
                <line key={s} x1={a.x + px * s} y1={a.y + py * s} x2={b.x + px * s} y2={b.y + py * s} stroke="#6d4320" strokeWidth={0.11} strokeLinecap="round" />
              ))}
              {Array.from({ length: rungs }, (_, i) => {
                const r = (i + 0.5) / rungs;
                const cx = a.x + (b.x - a.x) * r;
                const cy = a.y + (b.y - a.y) * r;
                return <line key={i} x1={cx + px} y1={cy + py} x2={cx - px} y2={cy - py} stroke="#c58a4a" strokeWidth={0.075} strokeLinecap="round" />;
              })}
            </g>
          );
        })}
        {/* snakes */}
        {snakes.map((s, i) => {
          const color = SNAKE_COLORS[i % SNAKE_COLORS.length];
          const d = pathOf(s.pts);
          const h = s.pts[0];
          const nx = s.pts[3];
          const ang = (Math.atan2(h.y - nx.y, h.x - nx.x) * 180) / Math.PI;
          return (
            <g key={s.head} className="snl-snake">
              <path d={d} fill="none" stroke="#0007" strokeWidth={0.36} strokeLinecap="round" strokeLinejoin="round" />
              <path d={d} fill="none" stroke={color} strokeWidth={0.27} strokeLinecap="round" strokeLinejoin="round" />
              <path d={d} fill="none" stroke="#fff6" strokeWidth={0.1} strokeDasharray="0.12 0.22" strokeLinecap="round" />
              <g transform={`translate(${h.x} ${h.y}) rotate(${ang})`}>
                <path d="M0.2 0 L0.42 -0.06 M0.2 0 L0.42 0.06" stroke="#e53935" strokeWidth={0.04} strokeLinecap="round" />
                <ellipse rx={0.27} ry={0.2} fill={color} stroke="#0007" strokeWidth={0.04} />
                <circle cx={0.08} cy={-0.09} r={0.06} fill="#fff" />
                <circle cx={0.08} cy={0.09} r={0.06} fill="#fff" />
                <circle cx={0.1} cy={-0.09} r={0.03} fill="#111" />
                <circle cx={0.1} cy={0.09} r={0.03} fill="#111" />
              </g>
            </g>
          );
        })}
        {/* start strip */}
        <rect x={0.05} y={10.1} width={9.9} height={0.8} rx={0.25} fill="#ffffff22" />
        <text x={0.35} y={10.6} fontSize={0.3} fontWeight={800} fill="#fff">
          START
        </text>
        {/* tokens */}
        {game.seats.map((s, seat) => {
          const p = spot(seat);
          const c = LUDO_COLORS[s.color];
          const r = small(seat) ? 0.2 : 0.28;
          const active = game.turn === seat && game.phase === 'roll' && moving < 0;
          return (
            <g key={seat} transform={`translate(${p.x} ${p.y})`} className="snl-token">
              {active && <circle className="ludo-ring" r={r + 0.1} fill="none" stroke={c.hex} strokeWidth={0.06} />}
              <ellipse cx={0} cy={r * 0.75} rx={r * 0.9} ry={r * 0.3} fill="#0005" />
              <circle r={r} fill={c.hex} stroke="#fff" strokeWidth={0.06} />
              <circle r={r * 0.45} fill={c.light} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function SnakesPlay({ table, snap, game, solo }: { table: LudoTable<SnakesGame>; snap: TableSnap<SnakesGame>; game: SnakesGame; solo: boolean }) {
  const ownSeat = game.seats.findIndex((s) => s.pid === table.pid);
  const passPlay = game.seats.some((s) => s.pid !== table.pid && table.isLocal(s.pid));
  const mySeat = passPlay ? table.controlSeat() : ownSeat;
  const { moving, pos } = useMotion(game);
  const busy = moving >= 0;
  const myTurn = mySeat >= 0 && game.turn === mySeat && game.phase === 'roll' && !game.seats[mySeat].bot;
  const rolling = useDiceRoll(game.rollN);
  const turnSeat = game.seats[game.turn];
  const humans = game.seats.filter((s) => s.userId).length;
  const myId = backend.currentUser()?.id;
  const timed = humans >= 2;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timed) return;
    const iv = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, [timed]);

  // A buzz when it's your turn.
  const lastSeq = useRef(game.seq);
  useEffect(() => {
    if (game.seq === lastSeq.current) return;
    lastSeq.current = game.seq;
    if (game.phase === 'roll' && game.turn === mySeat && !game.seats[mySeat]?.bot) navigator.vibrate?.(30);
  }, [game.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  const canRoll = myTurn && !busy && !rolling;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!canRoll || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        table.roll();
      }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [canRoll, table]);

  const emoteFor = (pid: string) => snap.emotes.filter((e) => e.pid === pid && now - e.at < 2600).pop()?.emote;
  const left = Math.max(0, snap.deadline - now);
  const over = game.phase === 'over' && !busy;

  return (
    <div className="ludo-play snakes-play">
      <div className="ludo-top">
        <button className="btn ghost small" onClick={() => (game.phase === 'over' || confirm(t('Leave this game?')) ? nav('/snakes') : undefined)}>
          ← Leave
        </button>
        <b>
          {SNAKES_MODES[game.mode].icon} Snakes & Ladders {SNAKES_MODES[game.mode].name}
        </b>
        <span className="muted small">{passPlay ? 'Pass & play' : solo ? 'vs Computer' : `Table ${snap.code}`}</span>
      </div>

      <div className="ludo-players">
        {game.seats.map((s, i) => {
          const c = LUDO_COLORS[s.color];
          const active = game.turn === i && game.phase !== 'over';
          const em = emoteFor(s.pid);
          const at = game.tokens[i][0];
          return (
            <div key={i} className={`ludo-pl ${active ? 'active' : ''}`} style={{ ['--c' as string]: c.hex }}>
              <AvatarIcon avatar={s.avatar} size={34} />
              <span className="ludo-pl-name">
                <b>
                  {s.name}
                  {i === ownSeat && !passPlay ? ' (you)' : ''}
                </b>
                <span className="muted small">
                  {s.bot && s.userId ? '🤖 auto ' : ''}📍 {at > 0 ? at : '—'} · 🪜 {game.climbs[i]} · 🐍 {game.bites[i]}
                </span>
              </span>
              {active && timed && !s.bot && <span className="ludo-timer" style={{ width: `${(left / TURN_MS) * 100}%` }} />}
              {em && <span className="ludo-emote">{em}</span>}
              {s.userId && s.userId !== myId && <PlayerMore className="seat-more" userId={s.userId} name={s.name} context={`Snakes & Ladders table ${table.code}`} />}
            </div>
          );
        })}
      </div>

      <Board game={game} moving={moving} pos={pos} />

      <div className="ludo-controls">
        <button
          className={`ludo-dice-btn ${canRoll ? 'go' : ''}`}
          style={{ ['--c' as string]: LUDO_COLORS[turnSeat.color].hex }}
          disabled={!canRoll}
          onClick={() => table.roll()}
          aria-label={myTurn ? 'Roll the dice' : `${turnSeat.name}'s turn`}
        >
          <Dice value={game.dice} rolling={rolling} />
        </button>
        <div className="ludo-status">
          <b>
            {game.phase === 'over'
              ? busy
                ? '…'
                : game.note
              : myTurn
                ? passPlay
                  ? `${turnSeat.name} — tap the dice!`
                  : 'Your turn — tap the dice!'
                : `${turnSeat.name}’s turn`}
          </b>
          <span className="muted small">{rolling ? 'Rolling…' : busy ? 'Moving…' : game.note}</span>
        </div>
      </div>

      <div className="ludo-emotes">
        {EMOTES.map((e) => (
          <button key={e} className="emote-btn" onClick={() => table.sendEmote(e) && sfx.pop()}>
            {e}
          </button>
        ))}
      </div>

      {over && <SnakesResults table={table} snap={snap} game={game} mySeat={ownSeat} solo={solo} passPlay={passPlay} />}
    </div>
  );
}

function SnakesResults({ table, snap, game, mySeat, solo, passPlay }: { table: LudoTable<SnakesGame>; snap: TableSnap<SnakesGame>; game: SnakesGame; mySeat: number; solo: boolean; passPlay: boolean }) {
  const order = snakesStandings(game);
  const myRank = mySeat >= 0 ? order.indexOf(mySeat) + 1 : 0;
  const report: RoundReport | null = useMemo(
    () =>
      mySeat < 0
        ? null
        : {
            gameId: 'snakes',
            mode: 'snakes',
            rank: myRank,
            players: game.seats.length,
            humans: game.seats.filter((s) => s.userId).length,
            coins: 0,
            kos: 0,
            quiz: 0,
            finished: false,
            score: null,
            label: null,
          },
    [game.id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (myRank === 1) sfx.win();
  }, [myRank]);
  const medals = ['🥇', '🥈', '🥉', '4️⃣'];
  return (
    <div className="results ludo-results">
      <div className="results-card">
        <span className="results-kicker">🐍 Snakes & Ladders {SNAKES_MODES[game.mode].name}</span>
        <h1>{myRank === 1 && !passPlay ? 'You win! 🏆' : game.winner != null ? `${game.seats[game.winner].name} wins! 🏆` : 'Game over'}</h1>
        <ul className="results-list">
          {order.map((seat, i) => {
            const s = game.seats[seat];
            return (
              <li key={seat} className={seat === mySeat ? 'me' : ''}>
                <span className="place">{medals[i]}</span>
                <AvatarIcon avatar={s.avatar} size={34} />
                <span className="name">
                  {s.name} <span className="ludo-dot" style={{ background: LUDO_COLORS[s.color].hex }} />
                </span>
                <span className="value">
                  📍 {game.tokens[seat][0]} · 🪜 {game.climbs[seat]} · 🐍 {game.bites[seat]}
                </span>
              </li>
            );
          })}
        </ul>
        <FairDice game={game} />
        <ReportRewards id={mySeat >= 0 ? `snakes-${game.id}` : null} report={report} />
        <div className="btn-row center">
          {snap.isHost ? (
            <>
              <button className="btn primary big" onClick={() => table.startGame()}>
                🔁 Play again
              </button>
              {!solo && (
                <button className="btn" onClick={() => table.backToLobby()}>
                  Back to table
                </button>
              )}
            </>
          ) : (
            <span className="muted">Waiting for the host to start another game…</span>
          )}
          <button className="btn" onClick={() => nav('/snakes')}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

/** A small decorative board for the menu and the home page. */
export function SnakesMini({ size = 150 }: { size?: number }) {
  const cells = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) cells.push(<rect key={`${r}${c}`} x={c * 2} y={r * 2} width={2} height={2} fill={CELL_COLORS[(c + r * 2) % CELL_COLORS.length]} />);
  return (
    <svg className="ludo-mini snakes-mini" width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
      <clipPath id="snl-mini-clip">
        <rect width={10} height={10} rx={1} />
      </clipPath>
      <g clipPath="url(#snl-mini-clip)">
        {cells}
        <g stroke="#6d4320" strokeWidth={0.35} strokeLinecap="round">
          <line x1={1.6} y1={9} x2={4.4} y2={1.4} />
          <line x1={2.9} y1={9.4} x2={5.7} y2={1.8} />
        </g>
        <g stroke="#c58a4a" strokeWidth={0.28} strokeLinecap="round">
          {[0.15, 0.32, 0.49, 0.66, 0.83].map((f) => (
            <line key={f} x1={1.6 + 2.8 * f} y1={9 - 7.6 * f} x2={2.9 + 2.8 * f} y2={9.4 - 7.6 * f} />
          ))}
        </g>
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#0007" strokeWidth={1} strokeLinecap="round" />
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#2e7d32" strokeWidth={0.75} strokeLinecap="round" />
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#a5d6a7" strokeWidth={0.25} strokeDasharray="0.3 0.5" strokeLinecap="round" />
        <ellipse cx={8.4} cy={1.5} rx={0.8} ry={0.6} fill="#2e7d32" stroke="#0007" strokeWidth={0.1} />
        <circle cx={8.2} cy={1.3} r={0.18} fill="#fff" />
        <circle cx={8.7} cy={1.3} r={0.18} fill="#fff" />
        <circle cx={8.2} cy={1.33} r={0.09} fill="#111" />
        <circle cx={8.7} cy={1.33} r={0.09} fill="#111" />
      </g>
    </svg>
  );
}

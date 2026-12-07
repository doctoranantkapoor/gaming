/**
 * Carrom: pull back from the striker to aim, let go to shoot. Against the computer or two people on one phone.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { nav } from '../app';
import type { Profile } from '../backend/types';
import type { Avatar } from '../game/avatar';
import { makeBotProfiles } from '../game/bots';
import {
  BASE_MAX,
  BASE_MIN,
  BASE_Y,
  CARROM_MODES,
  COIN_R,
  POCKETS,
  POCKET_R,
  POINTS,
  SIZE,
  STRIKER_R,
  advance,
  atRest,
  botShot,
  breakShot,
  canPlace,
  cloneGame,
  coinsLeft,
  forward,
  newCarrom,
  settle,
  shoot,
  striker,
  type BotLevel,
  type CarromGame,
  type CarromMode,
  type Shot,
} from '../game/carrom';
import type { RoundReport } from '../game/progress';
import { markPlayed } from '../game/recent';
import { sfx } from '../game/sfx';
import { AvatarIcon } from '../ui/common';
import { ReportRewards } from '../ui/Progress';
import { t } from '../i18n';
import { CarromMini } from './BoardMinis';

type Settings = { mode: CarromMode; level: BotLevel; name2: string };
const KEY = 'pf:carrom';
function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      mode: s.mode === 'freestyle' ? 'freestyle' : 'classic',
      level: s.level === 'hard' ? 'hard' : 'easy',
      name2: typeof s.name2 === 'string' && s.name2.trim() ? s.name2.slice(0, 14) : 'Player 2',
    };
  } catch {
    return { mode: 'classic', level: 'easy', name2: 'Player 2' };
  }
}
function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** Set by the menu right before opening a game. */
let pending: { pass: boolean } | null = null;

export default function Carrom({ me, arg }: { me: Profile; arg?: string }) {
  if (arg === 'play') return <CarromPlay me={me} pass={pending?.pass ?? false} />;
  return <CarromHome />;
}

/* ================================================================ menu */

function CarromHome() {
  const [s, setS] = useState(loadSettings);
  const set = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    saveSettings(next);
  };
  const start = (pass: boolean) => {
    pending = { pass };
    nav('/carrom/play');
  };
  const modes = (
    <div className="ludo-modes">
      {(Object.keys(CARROM_MODES) as CarromMode[]).map((m) => (
        <button key={m} className={`ludo-mode ${s.mode === m ? 'on' : ''}`} onClick={() => set({ mode: m })}>
          <b>
            {CARROM_MODES[m].icon} {CARROM_MODES[m].name}
          </b>
          <span className="muted small">{CARROM_MODES[m].blurb}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="page ludo-home carrom-home">
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <section className="ludo-hero">
        <CarromMini />
        <div>
          <span className="pass-kicker">🎯 BOARD GAME</span>
          <h1>Carrom</h1>
          <p className="muted">Flick the striker, knock your coins into the pockets, and grab the red Queen! Play the computer, or a friend on the same phone.</p>
        </div>
      </section>

      <div className="ludo-cards">
        <section className="panel ludo-card">
          <h2>🤖 Play vs Computer</h2>
          <p className="muted small">Start right now — no waiting.</p>
          <div className="ludo-opt">
            <span>Computer</span>
            <div className="seg-tabs">
              <button className={s.level === 'easy' ? 'on' : ''} onClick={() => set({ level: 'easy' })}>
                😊 Easy
              </button>
              <button className={s.level === 'hard' ? 'on' : ''} onClick={() => set({ level: 'hard' })}>
                😈 Hard
              </button>
            </div>
          </div>
          {modes}
          <button className="btn primary big" onClick={() => start(false)}>
            ▶ Play now
          </button>
        </section>

        <section className="panel ludo-card">
          <h2>📱 Pass &amp; Play</h2>
          <p className="muted small">Two players, one phone. Player 2 shoots from the top.</p>
          <div className="pp-names">
            <span className="pp-name">
              <i style={{ background: '#f7ecd6' }} />
              You
            </span>
            <label className="pp-name">
              <i style={{ background: '#2b2b2b' }} />
              <input value={s.name2} maxLength={14} aria-label="Name of player 2" onChange={(e) => set({ name2: e.target.value })} />
            </label>
          </div>
          {modes}
          <button className="btn primary big" onClick={() => start(true)}>
            ▶ Start
          </button>
        </section>
      </div>

      <section className="panel ludo-rules">
        <h2>How to play</h2>
        <ul>
          <li>👆 Slide the striker along your line, then pull back from it and let go to shoot.</li>
          <li>🎯 The dotted line shows where the striker goes and where the coin it hits will roll.</li>
          <li>⚪ Classic: you are White, the other player is Black. Pocket all your coins to win.</li>
          <li>👑 The red Queen must go in and be covered: pocket one of your coins on the next shot.</li>
          <li>🔁 Pocket a coin and you shoot again.</li>
          <li>⚠️ If the striker falls in a pocket, it’s a foul and one of your coins comes back.</li>
          <li>{`🔴 Freestyle: any coin counts — White ${POINTS.white}, Black ${POINTS.black}, Queen ${POINTS.queen}.`}</li>
        </ul>
      </section>
    </div>
  );
}

/* ================================================================ game */

interface Seat {
  name: string;
  avatar: Avatar;
  bot: boolean;
}

/** On-screen frame around the playing surface, in board units. */
const FRAME = 7;
const SPAN = SIZE + FRAME * 2;

type Aim = { dx: number; dy: number; power: number };

function CarromPlay({ me, pass }: { me: Profile; pass: boolean }) {
  const settings = useMemo(loadSettings, []);
  const seats: Seat[] = useMemo(() => {
    const bot = makeBotProfiles(1)[0];
    return [
      { name: me.name, avatar: me.avatar, bot: false },
      pass ? { name: settings.name2.trim() || 'Player 2', avatar: bot.avatar, bot: false } : { name: bot.name, avatar: bot.avatar, bot: true },
    ];
  }, [me, pass, settings]);
  const fresh = () => newCarrom(settings.mode, seats.map((s) => ({ name: s.name, bot: s.bot })));
  const [game, setGame] = useState<CarromGame>(fresh);
  const [round, setRound] = useState(1);
  const world = useRef<CarromGame>(cloneGame(game));
  const ui = useRef<{ x: number; aim: Aim | null; drag: 'aim' | 'place' | null }>({ x: 50, aim: null, drag: null });
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [, redraw] = useState(0);
  const lastSound = useRef(0);

  useEffect(() => markPlayed(me.id, 'carrom'), [me.id]);

  const human = game.phase === 'aim' && !game.players[game.turn].bot;

  // Whenever a new turn starts, put the striker where the rules placed it.
  useEffect(() => {
    world.current = cloneGame(game);
    ui.current.x = striker(game).x;
    ui.current.aim = null;
    redraw((n) => n + 1);
  }, [game]);

  const fire = (shot: Shot) => {
    const next = shoot(game, shot);
    if (next === game) return false;
    ui.current.aim = null;
    sfx.punch();
    world.current = cloneGame(next);
    setGame(next);
    return true;
  };

  // The computer's turn: slide the striker, show the aim for a moment, then shoot.
  useEffect(() => {
    if (game.phase !== 'aim' || !game.players[game.turn].bot) return;
    const shot = game.shots === 0 ? breakShot(game) : botShot(game, settings.level);
    const timers: number[] = [];
    const from = ui.current.x;
    const t0 = performance.now() + 500;
    timers.push(
      window.setTimeout(() => {
        const slide = () => {
          const f = Math.min(1, (performance.now() - t0) / 450);
          ui.current.x = from + (shot.x - from) * f;
          if (f < 1) timers.push(window.setTimeout(slide, 16));
          else {
            ui.current.aim = { dx: shot.dx, dy: shot.dy, power: shot.power };
            timers.push(window.setTimeout(() => fire(shot), 750));
          }
        };
        slide();
      }, 500),
    );
    return () => timers.forEach(clearTimeout);
  }, [game.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Physics and drawing, every frame.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(50, now - last);
      last = now;
      const w = world.current;
      if (w.phase === 'moving') {
        const ev = advance(w, dt);
        if (ev.pocketed.length) {
          sfx.coin();
          navigator.vibrate?.(20);
        }
        const hard = Math.max(0, ...ev.hits);
        if (hard > 12 && now - lastSound.current > 60) {
          lastSound.current = now;
          if (hard > 70) sfx.hit();
          else sfx.tick();
        }
        if (atRest(w)) {
          const before = game;
          const next = settle(w);
          if (next.fouls[before.turn] > before.fouls[before.turn]) {
            sfx.wrong();
            navigator.vibrate?.([60, 40, 120]);
          } else if (next.queen.state === 'covered' && before.queen.state !== 'covered') sfx.checkpoint();
          else if (next.turn === before.turn && next.phase !== 'over') sfx.correct();
          setGame(next);
        }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the canvas sharp at any size.
  useEffect(() => {
    const el = wrap.current;
    const c = canvas.current;
    if (!el || !c) return;
    const fit = () => {
      const px = Math.max(1, Math.floor(el.clientWidth));
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      c.width = Math.round(px * dpr);
      c.height = Math.round(px * dpr);
      c.style.width = `${px}px`;
      c.style.height = `${px}px`;
      draw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function draw() {
    const c = canvas.current;
    if (!c || c.width === 0) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const k = c.width / SPAN;
    ctx.setTransform(k, 0, 0, k, FRAME * k, FRAME * k);
    drawBoard(ctx);
    const w = world.current;
    const u = ui.current;
    const aiming = w.phase === 'aim';
    // Coins.
    for (const d of w.discs) {
      if (d.out || d.kind === 'striker') continue;
      drawCoin(ctx, d.x, d.y, d.kind);
    }
    // Striker (on the baseline while aiming).
    const s = striker(w);
    const sx = aiming ? u.x : s.x;
    const sy = aiming ? BASE_Y[w.turn] : s.y;
    const ok = !aiming || canPlace(w, sx);
    if (aiming && u.aim && w.phase !== 'over') drawAim(ctx, w, sx, sy, u.aim);
    if (!s.out || aiming) drawStriker(ctx, sx, sy, ok);
  }

  // Touch / mouse: drag along the line to move the striker; pull back from it to aim.
  const toBoard = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SPAN - FRAME, y: ((e.clientY - r.top) / r.height) * SPAN - FRAME };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!human) return;
    const p = toBoard(e);
    const sy = BASE_Y[game.turn];
    const u = ui.current;
    if ((p.x - u.x) ** 2 + (p.y - sy) ** 2 < (STRIKER_R * 2.8) ** 2) u.drag = 'aim';
    else if (Math.abs(p.y - sy) < 8) {
      u.drag = 'place';
      u.x = Math.min(BASE_MAX, Math.max(BASE_MIN, p.x));
    } else return;
    canvas.current!.setPointerCapture(e.pointerId);
    u.aim = null;
  };
  const onMove = (e: React.PointerEvent) => {
    const u = ui.current;
    if (!u.drag || !human) return;
    const p = toBoard(e);
    if (u.drag === 'place') {
      u.x = Math.min(BASE_MAX, Math.max(BASE_MIN, p.x));
      redraw((n) => n + 1);
    } else {
      const dx = u.x - p.x;
      const dy = BASE_Y[game.turn] - p.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      u.aim = len < 1.5 ? null : { dx, dy, power: Math.min(1, (len - 1.5) / 26) };
    }
  };
  const onUp = () => {
    const u = ui.current;
    const was = u.drag;
    u.drag = null;
    if (was !== 'aim' || !u.aim) return;
    const a = u.aim;
    if (a.power < 0.05 || !forward(game.turn, a.dx, a.dy) || !canPlace(game, u.x)) {
      u.aim = null;
      return;
    }
    fire({ x: u.x, dx: a.dx, dy: a.dy, power: a.power });
  };

  const turnSeat = seats[game.turn];
  const sliderOk = human && canPlace(game, ui.current.x);
  const left = (i: number) => (game.mode === 'classic' ? 9 - coinsLeft(game, game.players[i].color) : game.points[i]);

  return (
    <div className="ludo-play carrom-play">
      <div className="ludo-top">
        <button className="btn ghost small" onClick={() => (game.phase === 'over' || confirm(t('Leave this game?')) ? nav('/carrom') : undefined)}>
          ← Leave
        </button>
        <b>
          🎯 Carrom {CARROM_MODES[game.mode].name}
        </b>
        <span className="muted small">{pass ? 'Pass & play' : settings.level === 'hard' ? 'vs Computer (Hard)' : 'vs Computer'}</span>
      </div>

      <div className="ludo-players">
        {seats.map((s, i) => {
          const active = game.turn === i && game.phase !== 'over';
          const q = game.queen.state !== 'board' && game.queen.by === i;
          return (
            <div key={i} className={`ludo-pl ${active ? 'active' : ''}`} style={{ ['--c' as string]: i === 0 ? '#f5e6c8' : '#9e9e9e' }}>
              <AvatarIcon avatar={s.avatar} size={34} />
              <span className="ludo-pl-name">
                <b translate="no">
                  {s.name}
                  {i === 0 && !pass ? ' (you)' : ''}
                </b>
                <span className="muted small">
                  {game.mode === 'classic' ? (
                    <>
                      <i className={`cr-dot ${game.players[i].color}`} /> {left(i)}/9
                    </>
                  ) : (
                    <>⭐ {left(i)}</>
                  )}
                  {q ? (game.queen.state === 'covered' ? ' · 👑' : ' · 👑?') : ''}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="carrom-wrap" ref={wrap}>
        <canvas
          ref={canvas}
          className={`carrom-canvas ${human ? 'live' : ''}`}
          role="img"
          aria-label="Carrom board"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => {
            ui.current.drag = null;
            ui.current.aim = null;
          }}
        />
      </div>

      <div className="ludo-controls carrom-controls">
        <div className="ludo-status">
          <b>
            {game.phase === 'over'
              ? game.note
              : game.phase === 'moving'
                ? '…'
                : human && !sliderOk
                  ? 'Slide the striker off the coin first'
                  : human
                  ? pass
                    ? `${turnSeat.name} — pull back from the striker to shoot`
                    : 'Your turn — pull back from the striker to shoot'
                  : `${turnSeat.name}’s turn`}
          </b>
          <span className="muted small">{game.note}</span>
        </div>
        {human && (
          <label className="carrom-slider">
            <span className="muted small">Move the striker</span>
            <input
              type="range"
              min={BASE_MIN}
              max={BASE_MAX}
              step={0.25}
              value={ui.current.x}
              aria-label="Move the striker"
              onChange={(e) => {
                ui.current.x = Number(e.target.value);
                ui.current.aim = null;
                redraw((n) => n + 1);
              }}
              className={sliderOk ? '' : 'bad'}
            />
          </label>
        )}
      </div>

      {game.phase === 'over' && (
        <CarromResults
          key={round}
          game={game}
          seats={seats}
          pass={pass}
          round={round}
          onAgain={() => {
            setRound((r) => r + 1);
            setGame(fresh());
          }}
        />
      )}
    </div>
  );
}

function CarromResults({ game, seats, pass, round, onAgain }: { game: CarromGame; seats: Seat[]; pass: boolean; round: number; onAgain: () => void }) {
  const win = game.winner;
  const rank = win === 0 ? 1 : 2;
  const id = useMemo(() => `carrom-${Date.now().toString(36)}-${round}`, [round]);
  const report: RoundReport = useMemo(
    () => ({ gameId: 'carrom', mode: 'carrom', rank, players: 2, humans: 1, coins: game.sunk[0], kos: 0, quiz: 0, finished: false, score: null, label: null }),
    [id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (win === 0 || (pass && win != null)) sfx.win();
  }, [win, pass]);
  const order = win === 1 ? [1, 0] : [0, 1];
  return (
    <div className="results ludo-results">
      <div className="results-card">
        <span className="results-kicker">🎯 Carrom {CARROM_MODES[game.mode].name}</span>
        <h1>{win == null ? 'It’s a draw!' : win === 0 && !pass ? 'You win! 🏆' : `${seats[win].name} wins! 🏆`}</h1>
        <ul className="results-list">
          {order.map((i, n) => (
            <li key={i} className={i === 0 ? 'me' : ''}>
              <span className="place">{n === 0 && win != null ? '🥇' : '🥈'}</span>
              <AvatarIcon avatar={seats[i].avatar} size={34} />
              <span className="name" translate="no">
                {seats[i].name}
              </span>
              <span className="value">
                {game.mode === 'classic' ? `${game.players[i].color === 'white' ? '⚪' : '⚫'} ${9 - coinsLeft(game, game.players[i].color)}/9` : `⭐ ${game.points[i]}`}
                {game.queen.state === 'covered' && game.queen.by === i ? ' · 👑' : ''}
              </span>
            </li>
          ))}
        </ul>
        {game.mode === 'classic' && win != null && game.score > 0 && <p className="muted small">{`Board points: ${game.score} (coins left + 3 for the Queen)`}</p>}
        <ReportRewards id={id} report={report} />
        <div className="btn-row center">
          <button className="btn primary big" onClick={onAgain}>
            🔁 Play again
          </button>
          <button className="btn" onClick={() => nav('/carrom')}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================================================================ drawing */

function drawBoard(ctx: CanvasRenderingContext2D) {
  // Frame
  const fr = ctx.createLinearGradient(-FRAME, -FRAME, SIZE + FRAME, SIZE + FRAME);
  fr.addColorStop(0, '#7a4a22');
  fr.addColorStop(0.5, '#5a3416');
  fr.addColorStop(1, '#7a4a22');
  ctx.fillStyle = fr;
  roundRect(ctx, -FRAME, -FRAME, SPAN, SPAN, 3);
  ctx.fill();
  // Surface
  const sf = ctx.createRadialGradient(50, 50, 10, 50, 50, 75);
  sf.addColorStop(0, '#f8e3b5');
  sf.addColorStop(1, '#e9c88c');
  ctx.fillStyle = sf;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = '#3b230e';
  ctx.lineWidth = 0.5;
  ctx.strokeRect(0, 0, SIZE, SIZE);
  // Baselines on all four sides, with red circles at the ends.
  ctx.lineWidth = 0.3;
  for (let side = 0; side < 4; side++) {
    ctx.save();
    ctx.translate(50, 50);
    ctx.rotate((side * Math.PI) / 2);
    ctx.translate(-50, -50);
    ctx.strokeStyle = '#3b230e';
    for (const y of [BASE_Y[0] - 2.15, BASE_Y[0] + 2.15]) {
      ctx.beginPath();
      ctx.moveTo(BASE_MIN, y);
      ctx.lineTo(BASE_MAX, y);
      ctx.stroke();
    }
    for (const x of [BASE_MIN, BASE_MAX]) {
      ctx.beginPath();
      ctx.arc(x, BASE_Y[0], 2.15, 0, Math.PI * 2);
      ctx.fillStyle = '#c62828';
      ctx.fill();
      ctx.stroke();
    }
    // Corner arrow
    ctx.beginPath();
    ctx.moveTo(10.5, 10.5);
    ctx.lineTo(27, 27);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(27, 27, 1.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Centre circles
  ctx.strokeStyle = '#3b230e';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.arc(50, 50, 16.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(50, 50, 2.4, 0, Math.PI * 2);
  ctx.strokeStyle = '#c62828';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // Pockets
  for (const [x, y] of POCKETS) {
    ctx.beginPath();
    ctx.arc(x, y, POCKET_R, 0, Math.PI * 2);
    ctx.fillStyle = '#111';
    ctx.fill();
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = '#3b230e';
    ctx.stroke();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const COIN_LOOK = {
  white: { fill: '#f7ecd6', ring: '#c9b48a' },
  black: { fill: '#2b2b2b', ring: '#6b6b6b' },
  queen: { fill: '#d32f2f', ring: '#ff9a8f' },
} as const;

function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, kind: 'white' | 'black' | 'queen' | 'striker') {
  if (kind === 'striker') return;
  const look = COIN_LOOK[kind];
  ctx.beginPath();
  ctx.arc(x + 0.3, y + 0.45, COIN_R, 0, Math.PI * 2);
  ctx.fillStyle = '#0005';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, COIN_R, 0, Math.PI * 2);
  ctx.fillStyle = look.fill;
  ctx.fill();
  ctx.lineWidth = 0.22;
  ctx.strokeStyle = look.ring;
  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, COIN_R * 0.3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawStriker(ctx: CanvasRenderingContext2D, x: number, y: number, ok: boolean) {
  ctx.beginPath();
  ctx.arc(x + 0.35, y + 0.55, STRIKER_R, 0, Math.PI * 2);
  ctx.fillStyle = '#0006';
  ctx.fill();
  const g = ctx.createRadialGradient(x - 0.8, y - 0.8, 0.3, x, y, STRIKER_R);
  g.addColorStop(0, ok ? '#8c9bff' : '#ff8a80');
  g.addColorStop(1, ok ? '#3a2fb8' : '#b71c1c');
  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 0.3;
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, STRIKER_R * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `${STRIKER_R * 1.1}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', x, y + 0.1);
}

/** The aiming guide: pull-back band, where the striker goes, and where the first coin it hits will roll. */
function drawAim(ctx: CanvasRenderingContext2D, g: CarromGame, sx: number, sy: number, aim: Aim) {
  const len = Math.sqrt(aim.dx * aim.dx + aim.dy * aim.dy) || 1;
  const ux = aim.dx / len;
  const uy = aim.dy / len;
  const okDir = forward(g.turn, aim.dx, aim.dy);
  const col = okDir ? `hsl(${120 - aim.power * 120} 90% 50%)` : '#888';
  // Pull-back band behind the striker.
  ctx.lineCap = 'round';
  ctx.strokeStyle = col;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - ux * (4 + aim.power * 18), sy - uy * (4 + aim.power * 18));
  ctx.stroke();
  // Power ring.
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(sx, sy, STRIKER_R + 1, -Math.PI / 2, -Math.PI / 2 + aim.power * Math.PI * 2);
  ctx.stroke();
  if (!okDir) return;
  // Where the striker goes: first coin it touches, or the cushion.
  let tHit = Infinity;
  let hit: { x: number; y: number } | null = null;
  for (const d of g.discs) {
    if (d.out || d.kind === 'striker') continue;
    const cx = d.x - sx;
    const cy = d.y - sy;
    const along = cx * ux + cy * uy;
    if (along <= 0) continue;
    const perp2 = cx * cx + cy * cy - along * along;
    const rr = (STRIKER_R + d.r) ** 2;
    if (perp2 >= rr) continue;
    const tt = along - Math.sqrt(rr - perp2);
    if (tt > 0 && tt < tHit) {
      tHit = tt;
      hit = d;
    }
  }
  const wallT = Math.min(
    ux > 0 ? (SIZE - STRIKER_R - sx) / ux : ux < 0 ? (STRIKER_R - sx) / ux : Infinity,
    uy > 0 ? (SIZE - STRIKER_R - sy) / uy : uy < 0 ? (STRIKER_R - sy) / uy : Infinity,
  );
  const tEnd = Math.min(tHit, wallT, 140);
  const ex = sx + ux * tEnd;
  const ey = sy + uy * tEnd;
  ctx.setLineDash([1.2, 1.2]);
  ctx.strokeStyle = '#ffffffd0';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(sx + ux * STRIKER_R, sy + uy * STRIKER_R);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  if (hit && tHit <= tEnd) {
    // Ghost striker at the moment of contact, and the coin's path.
    ctx.setLineDash([]);
    ctx.strokeStyle = '#ffffffb0';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.arc(ex, ey, STRIKER_R, 0, Math.PI * 2);
    ctx.stroke();
    const nx = hit.x - ex;
    const ny = hit.y - ey;
    const nl = Math.sqrt(nx * nx + ny * ny) || 1;
    ctx.setLineDash([1.2, 1.2]);
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(hit.x, hit.y);
    ctx.lineTo(hit.x + (nx / nl) * 16, hit.y + (ny / nl) * 16);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}


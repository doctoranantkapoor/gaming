import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nav } from '../app';
import type { Profile } from '../backend/types';
import type { Avatar } from '../game/avatar';
import {
  BALLS,
  HIT_Z,
  PITCH,
  applyBall,
  ballAt,
  chaseTarget,
  cricketDailyId,
  cricketDay,
  newInnings,
  shotResult,
  timingOf,
  windows,
  won,
  type BallKind,
  type BallResult,
  type Delivery,
  type Innings,
  type ShotKind,
} from '../game/cricket';
import { dailyNumber } from '../game/blocks';
import type { RoundReport } from '../game/progress';
import { markPlayed } from '../game/recent';
import { sfx } from '../game/sfx';
import { GameBoard, ReportRewards } from '../ui/Progress';

type Mode = 'daily' | 'chase';

const KIND_NAME: Record<BallKind, string> = { pace: 'Fast ball', swing: 'Swing', yorker: 'Yorker', bouncer: 'Bouncer', slower: 'Slower ball', spin: 'Spin' };
const RUNUP_MS = 950;
const NEXT_BALL_MS = 1700;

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
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
const bestKey = (uid: string, day: number) => `pf:cricket:${uid}:best:${day}`;

function freshInnings(mode: Mode, day: number): Innings {
  if (mode === 'daily') return newInnings(day);
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) & 0x7fffffff;
  return newInnings(seed, chaseTarget(Math.random));
}

/* ================================================================ screen */

interface Sim {
  phase: 'idle' | 'runup' | 'flight' | 'hit';
  t0: number;
  release: number;
  ball: Delivery | null;
  shot: ShotKind | null;
  swingAt: number | null;
  result: BallResult | null;
  resolved: boolean;
  hitFrom: { x: number; y: number; z: number } | null;
  stumpsAt: number | null;
}

export default function Cricket({ me }: { me: Profile }) {
  const today = useMemo(() => new Date(), []);
  const day = cricketDay(today);
  const [mode, setMode] = useState<Mode>(() => (load<Mode>('pf:cricket:mode') === 'chase' ? 'chase' : 'daily'));
  const [inn, setInn] = useState<Innings>(() => freshInnings(mode, day));
  const innRef = useRef(inn);
  innRef.current = inn;
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState<{ id: number; big: string; small: string; tone: string } | null>(null);
  const [ballInfo, setBallInfo] = useState('');
  const [showOver, setShowOver] = useState(false);
  const [boardTick, setBoardTick] = useState(0);
  const [best, setBest] = useState<number>(() => load<number>(bestKey(me.id, day)) ?? 0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sim = useRef<Sim>({ phase: 'idle', t0: 0, release: 0, ball: null, shot: null, swingAt: null, result: null, resolved: false, hitFrom: null, stumpsAt: null });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const msgId = useRef(0);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /* ---------- bowling and batting ---------- */

  const bowl = useCallback(() => {
    const i = innRef.current;
    if (i.over) return;
    sim.current = { phase: 'runup', t0: performance.now(), release: 0, ball: i.balls[i.i], shot: null, swingAt: null, result: null, resolved: false, hitFrom: null, stumpsAt: null };
    setBallInfo('');
  }, []);

  const resolve = useCallback(
    (res: BallResult) => {
      const s = sim.current;
      if (s.resolved) return;
      s.resolved = true;
      s.result = res;
      const next = applyBall(innRef.current, res);
      innRef.current = next;
      setInn(next);
      const timingWord = res.timing === 'perfect' ? 'Perfect timing!' : res.timing === 'good' ? 'Good timing' : res.timing === 'early' ? 'A bit early' : res.timing === 'late' ? 'A bit late' : '';
      const tone = res.out ? 'out' : res.runs === 6 ? 'six' : res.runs === 4 ? 'four' : res.runs > 0 ? 'run' : 'dot';
      setMsg({ id: ++msgId.current, big: res.text, small: timingWord, tone });
      if (res.out === 'bowled') later(() => sfx.wicket(), 0);
      else if (res.out) later(() => sfx.wrong(), 500);
      else if (res.runs === 6) later(() => sfx.cheer(true), 350);
      else if (res.runs === 4) later(() => sfx.cheer(false), 450);
      if (res.runs >= 4) navigator.vibrate?.(res.runs === 6 ? [40, 30, 80] : 40);
      if (res.out) navigator.vibrate?.([80, 50, 160]);
      if (next.over) later(() => setShowOver(true), NEXT_BALL_MS);
      else later(bowl, NEXT_BALL_MS + (res.out ? 400 : 0));
    },
    [bowl],
  );

  const swing = useCallback(
    (shot: ShotKind) => {
      const s = sim.current;
      if (s.phase !== 'flight' || s.shot || !s.ball) return;
      const now = performance.now();
      s.shot = shot;
      s.swingAt = now;
      const dt = now - (s.release + s.ball.time * 1000);
      if (timingOf(s.ball, dt) === 'miss') return; // swung at thin air: the ball carries on
      sfx.bat();
      s.phase = 'hit';
      s.t0 = now;
      s.hitFrom = ballAt(s.ball, Math.min(s.ball.time + dt / 1000, s.ball.time + 0.1));
      resolve(shotResult(s.ball, shot, dt, Math.random()));
    },
    [resolve],
  );

  // Keys: Space/J = along the ground, K/↑ = loft.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'ArrowDown' || e.code === 'Enter') {
        e.preventDefault();
        swing('ground');
      } else if (e.code === 'KeyK' || e.code === 'ArrowUp' || e.code === 'KeyL') {
        e.preventDefault();
        swing('loft');
      }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [swing]);

  /* ---------- drawing loop ---------- */

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext('2d')!;
    let W = 0,
      H = 0,
      raf = 0;
    let bg: HTMLCanvasElement | null = null;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = wrap.clientWidth;
      if (!W) {
        bg = null; // hidden or leaving the page: nothing to draw
        return;
      }
      H = Math.round(Math.min(W * 1.05, Math.max(320, window.innerHeight - 390)));
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bg = drawStadium(W, H, dpr);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(wrap);
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now();
      const s = sim.current;
      // Game timing.
      if (s.phase === 'runup' && now - s.t0 >= RUNUP_MS && s.ball) {
        s.phase = 'flight';
        s.release = now;
        setBallInfo(`${KIND_NAME[s.ball.kind]} · ${s.ball.speed} km/h`);
        sfx.whoosh();
      }
      if (s.phase === 'flight' && s.ball && !s.resolved) {
        const t = (now - s.release) / 1000;
        const late = s.ball.time + windows(s.ball).edge / 1000 + 0.05;
        if (t > late) {
          const dt = s.swingAt != null ? s.swingAt - (s.release + s.ball.time * 1000) : null;
          const res = shotResult(s.ball, s.shot, dt, Math.random());
          if (res.out === 'bowled') s.stumpsAt = now;
          resolve(res);
        }
      }
      if (!bg) return;
      ctx.drawImage(bg, 0, 0, W, H);
      drawScene(ctx, W, H, s, now, me.avatar);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [resolve, me.avatar]);

  /* ---------- starting, restarting, saving ---------- */

  const start = () => {
    setPlaying(true);
    markPlayed(me.id, 'cricket');
    sfx.pop();
    later(bowl, 400);
  };
  const restart = (m: Mode = mode) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const fresh = freshInnings(m, day);
    innRef.current = fresh;
    setInn(fresh);
    setRound((r) => r + 1);
    setShowOver(false);
    setMsg(null);
    setBallInfo('');
    sim.current = { ...sim.current, phase: 'idle', ball: null, resolved: false };
    setPlaying(true);
    later(bowl, 600);
  };
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    save('pf:cricket:mode', m);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const fresh = freshInnings(m, day);
    innRef.current = fresh;
    setInn(fresh);
    setRound((r) => r + 1);
    setShowOver(false);
    setMsg(null);
    setPlaying(false);
    sim.current = { ...sim.current, phase: 'idle', ball: null, resolved: false };
  };

  useEffect(() => {
    if (!inn.over || mode !== 'daily') return;
    if (inn.runs > best) {
      setBest(inn.runs);
      save(bestKey(me.id, day), inn.runs);
    }
  }, [inn.over]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = won(inn);
  const fours = inn.log.filter((b) => b.runs === 4).length;
  const sixes = inn.log.filter((b) => b.runs === 6).length;
  const report: RoundReport | null = inn.over
    ? mode === 'daily'
      ? {
          gameId: cricketDailyId(today),
          mode: 'cricket',
          rank: 1,
          players: 1,
          humans: 1,
          coins: 0,
          kos: 0,
          quiz: 0,
          finished: false,
          score: inn.runs,
          label: `${inn.runs}/${inn.wickets} (${inn.i} balls)`,
        }
      : {
          gameId: 'cricket',
          mode: 'cricket',
          rank: result ? 1 : 2,
          players: 2,
          humans: 1,
          coins: 0,
          kos: 0,
          quiz: 0,
          finished: false,
          score: null,
          label: null,
        }
    : null;
  const ballsLeft = BALLS - inn.i;
  const need = inn.target != null ? Math.max(0, inn.target - inn.runs) : 0;

  return (
    <div className="page cricket-page">
      <div className="puzzle-top">
        <button className="btn ghost small" onClick={() => nav('/')}>
          ← Back
        </button>
        <b>🏏 Super Over</b>
        <div className="seg-tabs small-tabs">
          <button className={mode === 'daily' ? 'on' : ''} onClick={() => switchMode('daily')}>
            📅 Daily
          </button>
          <button className={mode === 'chase' ? 'on' : ''} onClick={() => switchMode('chase')}>
            🎯 Chase
          </button>
        </div>
      </div>

      <div className="cricket-score">
        <div>
          <span className="cs-big">
            {inn.runs}/{inn.wickets}
          </span>
          <span className="muted small">
            {Math.floor(inn.i / 6)}.{inn.i % 6} overs
          </span>
        </div>
        <div className="cs-mid">
          {inn.target != null ? (
            <>
              <b>
                Need {need} from {ballsLeft}
              </b>
              <span className="muted small">Target {inn.target}</span>
            </>
          ) : (
            <>
              <b>Daily #{dailyNumber(today)}</b>
              <span className="muted small">Best today: {best}</span>
            </>
          )}
        </div>
        <div className="cs-balls" aria-label="Balls">
          {inn.balls.map((_, i) => {
            const b = inn.log[i];
            const t = b ? (b.out ? 'W' : String(b.runs)) : '';
            return (
              <i key={i} className={`cs-ball ${b ? (b.out ? 'w' : b.runs === 6 ? 'six' : b.runs === 4 ? 'four' : b.runs ? 'run' : 'dot') : ''} ${i === inn.i && playing && !inn.over ? 'now' : ''}`}>
                {t === '0' ? '•' : t}
              </i>
            );
          })}
        </div>
      </div>

      <div className="cricket-field" ref={wrapRef}>
        <canvas ref={canvasRef} className="cricket-canvas" onPointerDown={() => swing('ground')} />
        {ballInfo && <span className="cricket-ballinfo">{ballInfo}</span>}
        {msg && (
          <div key={msg.id} className={`cricket-msg ${msg.tone}`}>
            <b>{msg.big}</b>
            {msg.small && <span>{msg.small}</span>}
          </div>
        )}
        {!playing && (
          <div className="cricket-start">
            <h2>{mode === 'daily' ? `📅 Daily Super Over #${dailyNumber(today)}` : '🎯 Chase the target'}</h2>
            <p className="muted">
              {mode === 'daily'
                ? 'Same 12 balls for everyone today. 3 wickets. Score as many runs as you can!'
                : `Score ${inn.target} runs in 12 balls to win. 3 wickets.`}
            </p>
            <button className="btn primary big" onClick={start}>
              ▶ Start batting
            </button>
          </div>
        )}
      </div>

      <div className="cricket-controls">
        <button className="cricket-btn hit" onPointerDown={(e) => (e.preventDefault(), swing('ground'))}>
          🏏 HIT
          <span>along the ground · safe</span>
        </button>
        <button className="cricket-btn loft" onPointerDown={(e) => (e.preventDefault(), swing('loft'))}>
          🚀 LOFT
          <span>in the air · 6 or caught!</span>
        </button>
      </div>
      <p className="muted small center-text">Tap right as the ball reaches your bat. Keys: Space = hit, ↑ = loft.</p>

      {mode === 'daily' && (
        <GameBoard gameId={cricketDailyId(today)} mode="cricket" meId={me.id} title={`🏆 Today’s top scores — Daily #${dailyNumber(today)}`} refresh={boardTick} />
      )}

      {inn.over && showOver && (
        <div className="results ludo-results">
          <div className="results-card">
            <span className="results-kicker">{mode === 'daily' ? `📅 Daily Super Over #${dailyNumber(today)}` : `🎯 Chase ${inn.target}`}</span>
            <h1>{mode === 'chase' ? (result ? 'You won! 🏆' : 'So close!') : `${inn.runs}/${inn.wickets}`}</h1>
            {mode === 'chase' ? (
              <p className="muted">
                {result
                  ? `${inn.runs}/${inn.wickets} — won with ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} to spare`
                  : `${inn.runs}/${inn.wickets} — short by ${need} run${need === 1 ? '' : 's'}`}
              </p>
            ) : (
              inn.runs >= best && inn.runs > 0 && <p className="level-up">⭐ Best today!</p>
            )}
            <p className="muted">
              {inn.i} balls · {fours} fours · {sixes} sixes · strike rate {inn.i ? Math.round((inn.runs / inn.i) * 100) : 0}
            </p>
            <div className="cs-balls center">
              {inn.log.map((b, i) => (
                <i key={i} className={`cs-ball ${b.out ? 'w' : b.runs === 6 ? 'six' : b.runs === 4 ? 'four' : b.runs ? 'run' : 'dot'}`}>
                  {b.out ? 'W' : b.runs || '•'}
                </i>
              ))}
            </div>
            <ReportRewards id={`cricket-${mode}-${inn.seed}-${round}`} report={report} />
            <div className="btn-row center">
              <button className="btn primary big" onClick={() => restart()}>
                🔁 {mode === 'chase' ? 'New chase' : 'Bat again'}
              </button>
              {mode === 'daily' && (
                <button
                  className="btn"
                  onClick={() => {
                    setShowOver(false);
                    setBoardTick((t) => t + 1);
                  }}
                >
                  See leaderboard
                </button>
              )}
            </div>
            {mode === 'daily' && <p className="muted small">Same balls for everyone today — bat again to beat your best. New over tomorrow!</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================ drawing */

const CAM = { x: 0.15, y: 2.2, z: PITCH + 5.1 };
const FIELDERS: [number, number][] = [
  [-14, 6],
  [12, 3],
  [-25, 13],
  [23, 11],
  [-7, -16],
  [9, -24],
  [-31, -3],
  [29, -7],
];

function camera(W: number, H: number) {
  const F = Math.min(W * 1.15, H * 1.2);
  const horizon = H * 0.3;
  return (x: number, y: number, z: number) => {
    const d = CAM.z - z;
    if (d < 0.4) return null;
    return { x: W / 2 + (F * (x - CAM.x)) / d, y: horizon + (F * (CAM.y - y)) / d, s: F / d };
  };
}

/** The stadium, grass and pitch never move: draw them once. */
function drawStadium(W: number, H: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W * dpr;
  c.height = H * dpr;
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const P = camera(W, H);
  const horizon = H * 0.3;
  // Sky
  const sky = g.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#2f7fe0');
  sky.addColorStop(1, '#a9d8ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, horizon);
  // Floodlights
  for (const fx of [0.12, 0.88]) {
    g.fillStyle = '#5b6474';
    g.fillRect(W * fx - 2, horizon * 0.15, 4, horizon * 0.6);
    g.fillStyle = '#fff6c9';
    g.fillRect(W * fx - 12, horizon * 0.1, 24, 10);
  }
  // Stands with the crowd
  const standTop = horizon - H * 0.13;
  const stand = g.createLinearGradient(0, standTop, 0, horizon);
  stand.addColorStop(0, '#2b2f45');
  stand.addColorStop(1, '#3d4462');
  g.fillStyle = stand;
  g.fillRect(0, standTop, W, horizon - standTop);
  const colors = ['#ff6b6b', '#ffd43b', '#4dabf7', '#ffffff', '#ff922b', '#69db7c', '#f783ac', '#1c7ed6'];
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = standTop + 4; y < horizon - 2; y += 4) for (let x = 2; x < W; x += 4) {
    g.fillStyle = colors[Math.floor(r() * colors.length)];
    g.globalAlpha = 0.55 + r() * 0.45;
    g.fillRect(x + r() * 2, y + r() * 1.5, 2.2, 2.2);
  }
  g.globalAlpha = 1;
  // Advertising boards
  g.fillStyle = '#12b886';
  g.fillRect(0, horizon - 5, W, 5);
  // Outfield with mowing stripes
  const zs: number[] = [];
  for (let z = -200; z < CAM.z - 0.6; z += 5) zs.push(z);
  zs.push(CAM.z - 0.6);
  for (let i = 0; i < zs.length - 1; i++) {
    const a = P(0, 0, zs[i]);
    const b = P(0, 0, zs[i + 1]);
    const ya = a ? a.y : horizon;
    const yb = b ? b.y : H;
    g.fillStyle = i % 2 ? '#3f9b3a' : '#47a842';
    g.fillRect(0, ya, W, Math.min(H, yb) - ya + 1);
  }
  const lastY = P(0, 0, zs[zs.length - 1])?.y ?? H;
  if (lastY < H) {
    g.fillStyle = zs.length % 2 ? '#47a842' : '#3f9b3a';
    g.fillRect(0, lastY, W, H - lastY);
  }
  // Boundary rope
  g.strokeStyle = '#ffffffcc';
  g.lineWidth = 2;
  g.beginPath();
  let started = false;
  for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.02) {
    const p = P(Math.sin(a) * 68, 0, 6 - Math.cos(a) * 68);
    if (!p || p.y > H + 50) {
      started = false;
      continue;
    }
    if (!started) g.moveTo(p.x, p.y);
    else g.lineTo(p.x, p.y);
    started = true;
  }
  g.stroke();
  // Pitch
  const quad = (x1: number, x2: number, z1: number, z2: number, fill: string) => {
    const a = P(x1, 0, z1), b = P(x2, 0, z1), c2 = P(x2, 0, z2), d = P(x1, 0, z2);
    if (!a || !b || !c2 || !d) return;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineTo(c2.x, c2.y);
    g.lineTo(d.x, d.y);
    g.closePath();
    g.fill();
  };
  quad(-1.6, 1.6, -2.2, PITCH + 2.4, '#d8c08a');
  quad(-1.2, 1.2, 1.5, PITCH - 1.5, '#cfb479');
  // Creases
  for (const z of [0, 1.22, PITCH - 1.22, PITCH]) quad(-1.4, 1.4, z - 0.04, z + 0.04, '#ffffff');
  for (const x of [-1.32, 1.32]) {
    quad(x - 0.03, x + 0.03, -1.2, 1.22, '#ffffff');
    quad(x - 0.03, x + 0.03, PITCH - 1.22, PITCH + 1.2, '#ffffff');
  }
  // Far stumps
  drawStumps(g, P, 0, null, 0);
  return c;
}

type Proj = ReturnType<typeof camera>;

function drawStumps(g: CanvasRenderingContext2D, P: Proj, z: number, hitAt: number | null, now: number) {
  const knocked = hitAt != null ? Math.min(1, (now - hitAt) / 250) : 0;
  for (const x of [-0.11, 0, 0.11]) {
    const base = P(x, 0, z);
    const top = P(x, 0.71, z);
    if (!base || !top) continue;
    const w = Math.max(1.5, 0.045 * base.s);
    g.save();
    g.translate(base.x, base.y);
    g.rotate(knocked * (x === 0 ? -0.5 : x < 0 ? -0.9 : 0.7));
    g.fillStyle = '#f5e6c8';
    g.fillRect(-w / 2, top.y - base.y, w, base.y - top.y);
    g.fillStyle = '#c98b2e';
    g.fillRect(-w / 2, top.y - base.y + (base.y - top.y) * 0.15, w, 2);
    g.restore();
  }
  // Bails (fly off when bowled)
  const t = P(0, 0.72, z);
  if (t) {
    const fly = knocked ? (now - hitAt!) / 1000 : 0;
    g.fillStyle = '#f5e6c8';
    g.fillRect(t.x - 0.12 * t.s + fly * 60, t.y - 2 - fly * 120 + fly * fly * 300, 0.24 * t.s, Math.max(1.5, 0.025 * t.s));
  }
}

/** A simple player figure standing at (x, z), seen from the front or back. */
function drawPerson(g: CanvasRenderingContext2D, P: Proj, x: number, z: number, shirt: string, skin: string, opts: { run?: number; arm?: number; pants?: string; cap?: string } = {}) {
  const feet = P(x, 0, z);
  if (!feet) return;
  const s = feet.s;
  const h = 1.75 * s;
  const bob = opts.run ? Math.abs(Math.sin(opts.run * 10)) * 0.05 * s : 0;
  const cx = feet.x, fy = feet.y - bob;
  const leg = opts.run ? Math.sin(opts.run * 10) * 0.18 * s : 0;
  g.fillStyle = opts.pants ?? '#f1f3f5';
  g.fillRect(cx - 0.17 * s + leg * 0.5, fy - 0.85 * s, 0.13 * s, 0.85 * s);
  g.fillRect(cx + 0.04 * s - leg * 0.5, fy - 0.85 * s, 0.13 * s, 0.85 * s);
  g.fillStyle = shirt;
  g.beginPath();
  g.roundRect(cx - 0.22 * s, fy - 1.45 * s, 0.44 * s, 0.65 * s, 0.08 * s);
  g.fill();
  // Arms
  g.strokeStyle = skin;
  g.lineWidth = Math.max(1.5, 0.09 * s);
  g.lineCap = 'round';
  const arm = opts.arm ?? Math.PI; // 0 = straight up, π = hanging down
  g.beginPath();
  g.moveTo(cx - 0.22 * s, fy - 1.38 * s);
  g.lineTo(cx - 0.3 * s, fy - 0.95 * s);
  g.moveTo(cx + 0.22 * s, fy - 1.38 * s);
  g.lineTo(cx + 0.22 * s + Math.sin(arm) * 0.5 * s, fy - 1.38 * s - Math.cos(arm) * 0.5 * s);
  g.stroke();
  g.fillStyle = skin;
  g.beginPath();
  g.arc(cx, fy - h + 0.13 * s, 0.13 * s, 0, Math.PI * 2);
  g.fill();
  if (opts.cap) {
    g.fillStyle = opts.cap;
    g.beginPath();
    g.arc(cx, fy - h + 0.1 * s, 0.135 * s, Math.PI, 0);
    g.fill();
  }
}

function drawBatter(g: CanvasRenderingContext2D, P: Proj, avatar: Avatar, swing: number, bowled: boolean) {
  const feet = P(-0.45, 0, PITCH - 0.75);
  if (!feet) return;
  const s = feet.s;
  const cx = feet.x, fy = feet.y;
  const shirt = avatar.body || '#7c5cff';
  const skin = avatar.skin || '#e8b08a';
  // Shadow
  g.fillStyle = '#0003';
  g.beginPath();
  g.ellipse(cx, fy, 0.45 * s, 0.1 * s, 0, 0, Math.PI * 2);
  g.fill();
  // Pads and legs
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(cx - 0.24 * s, fy - 0.62 * s, 0.17 * s, 0.62 * s, 0.05 * s);
  g.roundRect(cx + 0.07 * s, fy - 0.62 * s, 0.17 * s, 0.62 * s, 0.05 * s);
  g.fill();
  g.fillStyle = '#dee2e6';
  g.fillRect(cx - 0.22 * s, fy - 0.9 * s, 0.44 * s, 0.3 * s);
  // Body (from behind) with a name-and-number look
  g.fillStyle = shirt;
  g.beginPath();
  g.roundRect(cx - 0.27 * s, fy - 1.5 * s, 0.54 * s, 0.68 * s, 0.1 * s);
  g.fill();
  g.fillStyle = '#ffffffcc';
  g.font = `800 ${Math.round(0.22 * s)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.fillText('7', cx, fy - 1.12 * s);
  // Helmet
  g.fillStyle = avatar.hatColor && avatar.hatColor !== '#ffffff' ? avatar.hatColor : '#1d3a8a';
  g.beginPath();
  g.arc(cx, fy - 1.66 * s, 0.17 * s, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = skin;
  g.fillRect(cx - 0.08 * s, fy - 1.53 * s, 0.16 * s, 0.05 * s);
  // Bat: held up behind, then swung through.
  const hands = { x: cx + 0.18 * s, y: fy - 1.05 * s };
  const angle = bowled ? 2.6 : swing <= 0 ? 2.45 : 2.45 - Math.min(1, swing) * 4.2;
  g.save();
  g.translate(hands.x, hands.y);
  g.rotate(angle);
  g.fillStyle = '#e9c98b';
  g.beginPath();
  g.roundRect(-0.055 * s, 0.12 * s, 0.11 * s, 0.62 * s, 0.03 * s);
  g.fill();
  g.fillStyle = '#343a40';
  g.fillRect(-0.025 * s, -0.04 * s, 0.05 * s, 0.18 * s);
  g.restore();
  // Gloves
  g.fillStyle = '#f8f9fa';
  g.beginPath();
  g.arc(hands.x, hands.y, 0.07 * s, 0, Math.PI * 2);
  g.fill();
}

function drawBall(g: CanvasRenderingContext2D, P: Proj, p: { x: number; y: number; z: number }) {
  const sh = P(p.x, 0, p.z);
  const b = P(p.x, p.y, p.z);
  if (!sh || !b) return;
  const r = Math.max(2.6, 0.075 * b.s);
  g.fillStyle = '#0004';
  g.beginPath();
  g.ellipse(sh.x, sh.y, r, r * 0.35, 0, 0, Math.PI * 2);
  g.fill();
  const grad = g.createRadialGradient(b.x - r * 0.35, b.y - r * 0.35, r * 0.1, b.x, b.y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, '#e8e8e8');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(b.x, b.y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d6336c';
  g.lineWidth = Math.max(0.6, r * 0.18);
  g.beginPath();
  g.arc(b.x, b.y, r * 0.7, -0.6, 0.9);
  g.stroke();
}

function drawScene(g: CanvasRenderingContext2D, W: number, H: number, s: Sim, now: number, avatar: Avatar) {
  const P = camera(W, H);
  const caughtSpot = s.result?.out === 'caught' && s.hitFrom ? landing(s) : null;
  // Fielders (far ones first)
  for (const [x, z] of [...FIELDERS].sort((a, b) => a[1] - b[1])) drawPerson(g, P, x, z, '#1c7ed6', '#c68d63', { pants: '#e9ecef', cap: '#1864ab' });
  if (caughtSpot) {
    const k = Math.min(1, (now - s.t0) / 1100);
    drawPerson(g, P, caughtSpot.x - (1 - k) * 4, caughtSpot.z, '#1c7ed6', '#c68d63', { pants: '#e9ecef', cap: '#1864ab', run: k < 1 ? now / 1000 : 0, arm: k > 0.8 ? 0.15 : Math.PI });
  }
  // Bowler: runs in, then bowls.
  // The bowling arm: hangs down on the run-up, whirls up and over to let go, then follows through.
  let bz = -0.4, run = 0, arm = Math.PI;
  if (s.phase === 'runup') {
    const k = Math.min(1, (now - s.t0) / RUNUP_MS);
    bz = -10 + 9.6 * k;
    run = now / 1000;
    arm = k > 0.75 ? Math.PI + ((k - 0.75) / 0.25) * Math.PI : Math.PI + Math.sin(run * 10) * 0.4;
  } else if (s.phase === 'flight' || s.phase === 'hit') {
    const k = Math.min(1, (now - s.release) / 400);
    bz = -0.4 + k * 1.6;
    arm = Math.PI * 2 + k * Math.PI * 0.8;
  }
  drawPerson(g, P, -0.35, bz, s.ball?.kind === 'spin' || s.ball?.kind === 'slower' ? '#e8590c' : '#1971c2', '#a86b47', { run, arm, pants: '#f8f9fa' });

  // The ball
  if (s.ball && (s.phase === 'flight' || (s.phase === 'hit' && s.hitFrom))) {
    if (s.phase === 'flight') {
      const t = (now - s.release) / 1000;
      const p = ballAt(s.ball, t);
      if (s.stumpsAt && p.z > PITCH) p.z = PITCH - 0.05;
      if (p.z < CAM.z - 1.2) drawBall(g, P, p);
    } else {
      drawBall(g, P, hitBallAt(s, now));
    }
  }
  // Batter and your stumps
  const swing = s.swingAt != null ? (now - s.swingAt) / 220 : s.phase === 'flight' || s.phase === 'runup' ? 0 : -1;
  drawBatter(g, P, avatar, swing, s.result?.out === 'bowled');
  drawStumps(g, P, PITCH, s.stumpsAt, now);
}

/** Where a caught ball comes down. */
function landing(s: Sim) {
  const th = (s.result?.dir ?? 0) * 1.1;
  return { x: (s.hitFrom?.x ?? 0) + Math.sin(th) * 36, z: HIT_Z - Math.cos(th) * 36 };
}

/** The ball after you hit it. */
function hitBallAt(s: Sim, now: number) {
  const r = s.result!;
  const from = s.hitFrom!;
  const p = Math.min(1, (now - s.t0) / 1300);
  const u = 1 - (1 - p) * (1 - p);
  const th = r.dir * 1.1;
  const lofted = r.shot === 'loft';
  const D = r.out === 'caught' ? 36 : r.runs === 6 ? 95 : r.runs === 4 ? 78 : r.runs > 0 ? 10 + r.runs * 9 : 4;
  const top = r.out === 'caught' ? 14 : r.runs === 6 ? 24 : lofted ? 7 : 0;
  const x = from.x + Math.sin(th) * D * u;
  const z = from.z - Math.cos(th) * D * u;
  const y = top ? from.y * (1 - u) + top * 4 * u * (1 - u) + (r.out === 'caught' ? 1.2 * u : 0) : 0.04 + from.y * (1 - u) ** 3;
  return { x, y, z };
}

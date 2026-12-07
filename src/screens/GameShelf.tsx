/**
 * A shelf of canvas games (Sports, Classics): the hub with every game, a menu for each one
 * (computer Easy/Hard or a friend on the same device), and the play screen that runs a game on a
 * canvas and shows the score.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { nav } from '../app';
import type { Profile } from '../backend/types';
import { makeBotProfiles } from '../game/bots';
import type { PlayMode, RoundReport } from '../game/progress';
import { markPlayed } from '../game/recent';
import { sfx } from '../game/sfx';
import type { Hud, Level, Side, SportDef, SportResult } from '../game/sports/core';
import type { SportMeta } from '../game/sports/list';
import { AvatarIcon } from '../ui/common';
import { ReportRewards } from '../ui/Progress';

export interface Shelf {
  /** '/sports' — the hub; '/sports/<id>' is a game's menu. */
  hub: string;
  /** '/sport' — '/sport/<id>' plays a game. */
  play: string;
  title: string;
  icon: string;
  /** Recent-games and rewards id prefix, e.g. 'sport' → 'sport-darts'. */
  prefix: string;
  mode: PlayMode;
  list: SportMeta[];
  defs: Record<string, SportDef>;
  /** Saved menu choices. */
  key: string;
  /** "8 sports · play the computer or a friend" */
  count: string;
  back: string;
  more: string;
  extra?: ReactNode;
}

type Settings = { level: Level; friend: boolean; name2: string };
function loadSettings(KEY: string): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      level: s.level === 'hard' ? 'hard' : 'easy',
      friend: !!s.friend,
      name2: typeof s.name2 === 'string' && s.name2.trim() ? s.name2.slice(0, 14) : 'Player 2',
    };
  } catch {
    return { level: 'easy', friend: false, name2: 'Player 2' };
  }
}
function saveSettings(KEY: string, s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}
const autoplay = () => {
  try {
    return localStorage.getItem('pf:autoplay') === '1';
  } catch {
    return false;
  }
};

/** The hub with every game on the shelf (or one game's menu). */
export function ShelfHub({ shelf, id }: { shelf: Shelf; id?: string }) {
  if (id && shelf.defs[id]) return <SportMenu key={id} shelf={shelf} id={id} />;
  return (
    <div className="page sports-hub">
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <header className="sports-head">
        <span className="sports-head-icon">{shelf.icon}</span>
        <div>
          <h1>{shelf.title}</h1>
          <p className="muted">{shelf.count}</p>
        </div>
      </header>
      <div className="sports-grid">
        {shelf.extra}
        {shelf.list.map((s) => (
          <button key={s.id} className="sport-tile" style={{ ['--a' as string]: s.colors[0], ['--b' as string]: s.colors[1] }} onClick={() => nav(`${shelf.hub}/${s.id}`)}>
            <span className="sport-tile-icon">{s.icon}</span>
            <b>{s.name}</b>
            <span className="small">{s.tagline}</span>
          </button>
        ))}
      </div>
      <p className="muted small center">More games are coming soon!</p>
    </div>
  );
}

function SportMenu({ shelf, id }: { shelf: Shelf; id: string }) {
  const def = shelf.defs[id];
  const [s, setS] = useState(() => loadSettings(shelf.key));
  const set = (p: Partial<Settings>) =>
    setS((o) => {
      const n = { ...o, ...p };
      saveSettings(shelf.key, n);
      return n;
    });
  const start = (friend: boolean) => {
    set({ friend });
    nav(`${shelf.play}/${id}`);
  };
  return (
    <div className="page sport-menu" style={{ ['--a' as string]: def.colors[0], ['--b' as string]: def.colors[1] }}>
      <button className="btn ghost" onClick={() => nav(shelf.hub)}>
        {shelf.back}
      </button>
      <section className="sport-hero">
        <span className="sport-hero-icon">{def.icon}</span>
        <div>
          <h1>{def.name}</h1>
          <p>{def.tagline}</p>
        </div>
      </section>
      <div className="ludo-cards">
        <section className="panel ludo-card">
          <h2>{def.solo ? '🧩 Play' : '🤖 Play vs Computer'}</h2>
          <p className="muted small">Start right now — no waiting.</p>
          <div className="ludo-opt">
            <span>{def.solo ? 'Difficulty' : 'Computer'}</span>
            <div className="seg-tabs">
              <button className={s.level === 'easy' ? 'on' : ''} onClick={() => set({ level: 'easy' })}>
                😊 Easy
              </button>
              <button className={s.level === 'hard' ? 'on' : ''} onClick={() => set({ level: 'hard' })}>
                😈 Hard
              </button>
            </div>
          </div>
          <button className="btn primary big" onClick={() => start(false)}>
            ▶ Play now
          </button>
        </section>
        {def.friend && !def.solo && (
          <section className="panel ludo-card">
            <h2>📱 Pass &amp; Play</h2>
            <p className="muted small">Two players, one phone. Take turns.</p>
            <div className="pp-names">
              <span className="pp-name">
                <i style={{ background: '#4dabf7' }} />
                You
              </span>
              <label className="pp-name">
                <i style={{ background: '#ff6b6b' }} />
                <input value={s.name2} maxLength={14} aria-label="Name of player 2" onChange={(e) => set({ name2: e.target.value })} />
              </label>
            </div>
            <button className="btn primary big" onClick={() => start(true)}>
              ▶ Start
            </button>
          </section>
        )}
      </div>
      <section className="panel ludo-rules">
        <h2>How to play</h2>
        <ul>
          {def.how.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Playing one game. */
export function ShelfPlay({ shelf, id, me }: { shelf: Shelf; id: string; me: Profile }) {
  const def: SportDef | undefined = shelf.defs[id];
  const settings = useMemo(() => loadSettings(shelf.key), [shelf.key]);
  const friend = settings.friend && !!def?.friend;
  const [round, setRound] = useState(1);
  const sides: [Side, Side] = useMemo(() => {
    const bot = makeBotProfiles(1)[0];
    return [
      { name: me.name, avatar: me.avatar, bot: false },
      friend ? { name: settings.name2.trim() || 'Player 2', avatar: bot.avatar, bot: false } : { name: bot.name, avatar: bot.avatar, bot: true },
    ];
  }, [me, friend, settings, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hud, setHud] = useState<Hud>({ status: '', scores: ['0', '0'] });
  const [result, setResult] = useState<SportResult | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => markPlayed(me.id, `${shelf.prefix}-${id}`), [me.id, id, shelf.prefix]);
  useEffect(() => {
    if (!def || !canvas.current) return;
    setResult(null);
    const W = 360;
    return def.run({
      canvas: canvas.current,
      W,
      H: Math.round(W * def.aspect),
      level: settings.level,
      sides,
      friend,
      auto: autoplay(),
      hud: setHud,
      end: setResult,
      sfx,
    });
  }, [def, round]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!def)
    return (
      <div className="page center">
        <p>That game isn’t here.</p>
        <button className="btn" onClick={() => nav(shelf.hub)}>
          {shelf.back}
        </button>
      </div>
    );

  return (
    <div className="sport-play" style={{ ['--a' as string]: def.colors[0], ['--b' as string]: def.colors[1], ['--aspect' as string]: def.aspect }}>
      <div className="ludo-top">
        <button className="btn ghost small" onClick={() => nav(`${shelf.hub}/${id}`)}>
          ← Leave
        </button>
        <b className="sport-title">
          {def.icon} {def.name}
        </b>
        <span className="pill">{friend ? '👥 Friend' : `${def.solo ? '🧩' : '🤖'} ${settings.level === 'hard' ? 'Hard' : 'Easy'}`}</span>
      </div>
      <div className="ludo-players">
        {(def.solo ? sides.slice(0, 1) : sides).map((p, i) => (
          <div key={i} className={`ludo-pl ${hud.turn === i ? 'active' : ''}`} style={{ ['--c' as string]: i === 0 ? '#4dabf7' : '#ff6b6b' }}>
            <AvatarIcon avatar={p.avatar} size={34} />
            <span className="ludo-pl-name">
              <b translate="no">{p.name}</b>
              {hud.marks && <span className="sport-marks">{hud.marks[i].join('')}</span>}
            </span>
            <span className="sport-score">{hud.scores[i]}</span>
          </div>
        ))}
      </div>
      <div className="sport-status" aria-live="polite">
        <b>{hud.status}</b>
        {hud.sub && <span className="muted small">{hud.sub}</span>}
      </div>
      <div className="sport-wrap">
        <canvas ref={canvas} className="sport-canvas" />
      </div>
      {result && <SportResults key={round} shelf={shelf} def={def} sides={sides} friend={friend} result={result} round={round} onAgain={() => setRound((r) => r + 1)} />}
    </div>
  );
}

function SportResults({
  shelf,
  def,
  sides,
  friend,
  result,
  round,
  onAgain,
}: {
  shelf: Shelf;
  def: SportDef;
  sides: [Side, Side];
  friend: boolean;
  result: SportResult;
  round: number;
  onAgain: () => void;
}) {
  const win = result.winner;
  const id = useMemo(() => `${shelf.prefix}-${def.id}-${Date.now().toString(36)}-${round}`, [shelf.prefix, def.id, round]);
  const report: RoundReport = useMemo(
    () => ({ gameId: `${shelf.prefix}-${def.id}`, mode: shelf.mode, rank: win === 0 ? 1 : 2, players: 2, humans: 1, coins: 0, kos: 0, quiz: 0, finished: false, score: null, label: null }),
    [id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (win === 0 || (friend && win != null)) sfx.win();
  }, [win, friend]);
  const order = def.solo ? [0] : win === 1 ? [1, 0] : [0, 1];
  const title = def.solo ? (win === 0 ? 'You did it! 🏆' : 'So close!') : win == null ? 'It’s a draw!' : win === 0 && !friend ? 'You win! 🏆' : `${sides[win].name} wins! 🏆`;
  return (
    <div className="results ludo-results">
      <div className="results-card">
        <span className="results-kicker">
          {def.icon} {def.name}
        </span>
        <h1>{title}</h1>
        <p className="muted">{result.line}</p>
        <ul className="results-list">
          {order.map((i, n) => (
            <li key={i} className={i === 0 ? 'me' : ''}>
              <span className="place">{def.solo ? (win === 0 ? '🏆' : '🧩') : n === 0 && win != null ? '🥇' : '🥈'}</span>
              <AvatarIcon avatar={sides[i].avatar} size={34} />
              <span className="name" translate="no">
                {sides[i].name}
              </span>
              <span className="value">{result.scores[i]}</span>
            </li>
          ))}
        </ul>
        <ReportRewards id={id} report={report} />
        <div className="btn-row center">
          <button className="btn primary big" onClick={onAgain}>
            🔁 Play again
          </button>
          <button className="btn" onClick={() => nav(shelf.hub)}>
            {shelf.more}
          </button>
        </div>
      </div>
    </div>
  );
}

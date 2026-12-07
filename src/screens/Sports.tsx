/**
 * Sports: the hub with every sport, a menu for each one (computer Easy/Hard or a friend on the
 * same device), and the play screen that runs a sport on a canvas and shows the score.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { nav } from '../app';
import type { Profile } from '../backend/types';
import { makeBotProfiles } from '../game/bots';
import type { RoundReport } from '../game/progress';
import { markPlayed } from '../game/recent';
import { sfx } from '../game/sfx';
import type { Hud, Level, Side, SportDef, SportResult } from '../game/sports/core';
import { SPORTS } from '../game/sports';
import { SPORT_LIST, sportMeta } from '../game/sports/list';
import { AvatarIcon } from '../ui/common';
import { ReportRewards } from '../ui/Progress';

type Settings = { level: Level; friend: boolean; name2: string };
const KEY = 'pf:sports';
function loadSettings(): Settings {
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
function saveSettings(s: Settings) {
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

/** /sports — every sport. */
export default function Sports({ id, me }: { id?: string; me: Profile }) {
  if (id && sportMeta(id)) return <SportMenu key={id} id={id} />;
  return (
    <div className="page sports-hub">
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <header className="sports-head">
        <span className="sports-head-icon">🏟️</span>
        <div>
          <h1>Sports</h1>
          <p className="muted">{`${SPORT_LIST.length + 1} sports · play the computer or a friend`}</p>
        </div>
      </header>
      <div className="sports-grid">
        <button className="sport-tile" style={{ ['--a' as string]: '#0ea5e9', ['--b' as string]: '#1e3a8a' }} onClick={() => nav('/cricket')}>
          <span className="sport-tile-icon">🏏</span>
          <b>Cricket</b>
          <span className="small">Super Over · daily challenge</span>
        </button>
        {SPORT_LIST.map((s) => (
          <button key={s.id} className="sport-tile" style={{ ['--a' as string]: s.colors[0], ['--b' as string]: s.colors[1] }} onClick={() => nav(`/sports/${s.id}`)}>
            <span className="sport-tile-icon">{s.icon}</span>
            <b>{s.name}</b>
            <span className="small">{s.tagline}</span>
          </button>
        ))}
      </div>
      <p className="muted small center">{`More sports are coming soon, ${me.name}!`}</p>
    </div>
  );
}

function SportMenu({ id }: { id: string }) {
  const def = SPORTS[id];
  const [s, setS] = useState(loadSettings);
  const set = (p: Partial<Settings>) =>
    setS((o) => {
      const n = { ...o, ...p };
      saveSettings(n);
      return n;
    });
  const start = (friend: boolean) => {
    set({ friend });
    nav(`/sport/${id}`);
  };
  return (
    <div className="page sport-menu" style={{ ['--a' as string]: def.colors[0], ['--b' as string]: def.colors[1] }}>
      <button className="btn ghost" onClick={() => nav('/sports')}>
        ← Sports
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
          <button className="btn primary big" onClick={() => start(false)}>
            ▶ Play now
          </button>
        </section>
        {def.friend && (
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

/** /sport/<id> — playing. */
export function SportPlay({ id, me }: { id: string; me: Profile }) {
  const def: SportDef | undefined = SPORTS[id];
  const settings = useMemo(loadSettings, []);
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
  useEffect(() => markPlayed(me.id, `sport-${id}`), [me.id, id]);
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
        <p>That sport isn’t here.</p>
        <button className="btn" onClick={() => nav('/sports')}>
          ← Sports
        </button>
      </div>
    );

  return (
    <div className="sport-play" style={{ ['--a' as string]: def.colors[0], ['--b' as string]: def.colors[1], ['--aspect' as string]: def.aspect }}>
      <div className="ludo-top">
        <button className="btn ghost small" onClick={() => nav(`/sports/${id}`)}>
          ← Leave
        </button>
        <b className="sport-title">
          {def.icon} {def.name}
        </b>
        <span className="pill">{friend ? '👥 Friend' : settings.level === 'hard' ? '🤖 Hard' : '🤖 Easy'}</span>
      </div>
      <div className="ludo-players">
        {sides.map((p, i) => (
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
      {result && <SportResults key={round} def={def} sides={sides} friend={friend} result={result} round={round} onAgain={() => setRound((r) => r + 1)} />}
    </div>
  );
}

function SportResults({ def, sides, friend, result, round, onAgain }: { def: SportDef; sides: [Side, Side]; friend: boolean; result: SportResult; round: number; onAgain: () => void }) {
  const win = result.winner;
  const id = useMemo(() => `sport-${def.id}-${Date.now().toString(36)}-${round}`, [def.id, round]);
  const report: RoundReport = useMemo(
    () => ({ gameId: `sport-${def.id}`, mode: 'sports', rank: win === 0 ? 1 : 2, players: 2, humans: 1, coins: 0, kos: 0, quiz: 0, finished: false, score: null, label: null }),
    [id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (win === 0 || (friend && win != null)) sfx.win();
  }, [win, friend]);
  const order = win === 1 ? [1, 0] : [0, 1];
  return (
    <div className="results ludo-results">
      <div className="results-card">
        <span className="results-kicker">
          {def.icon} {def.name}
        </span>
        <h1>{win == null ? 'It’s a draw!' : win === 0 && !friend ? 'You win! 🏆' : `${sides[win].name} wins! 🏆`}</h1>
        <p className="muted">{result.line}</p>
        <ul className="results-list">
          {order.map((i, n) => (
            <li key={i} className={i === 0 ? 'me' : ''}>
              <span className="place">{n === 0 && win != null ? '🥇' : '🥈'}</span>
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
          <button className="btn" onClick={() => nav('/sports')}>
            More sports
          </button>
        </div>
      </div>
    </div>
  );
}

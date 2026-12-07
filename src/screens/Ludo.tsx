import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { backend, nav, toast } from '../app';
import { shortCode } from '../backend/local';
import type { Profile } from '../backend/types';
import {
  HOME,
  HOME_PATHS,
  LUDO_COLORS,
  LUDO_MODES,
  SAFE,
  START_INDEX,
  TRACK_CELLS,
  YARD_ORIGIN,
  cellCenter,
  colorsFor,
  LUDO_RULES,
  stackKey,
  standings,
  yardSpot,
  type LudoGame,
  type LudoMode,
} from '../game/ludo';
import type { RoundReport } from '../game/progress';
import { sfx } from '../game/sfx';
import { EMOTES } from '../net/room';
import { LudoTable, TURN_MS, type TableSnap } from '../net/ludoTable';
import { OfflineChannel } from '../net/offline';
import { AvatarIcon } from '../ui/common';
import { InviteModal, whatsappLink } from '../ui/Invite';
import { ReportRewards } from '../ui/Progress';
import { MiniBoard } from './LudoMini';
import { SnakesPlay } from './Snakes';
import { SnakesMini } from './BoardMinis';
import { Dice, FairDice, useDiceRoll } from '../ui/Dice';
import type { BoardGame, BoardRules } from '../game/boardgame';
import { SNAKES_MODES, SNAKES_RULES, type SnakesGame } from '../game/snakes';
import { PlayerMore } from '../ui/Safety';
import { t } from '../i18n';
import { markPlayed } from '../game/recent';
import { randomAvatar } from '../game/avatar';

/** Ludo and Snakes & Ladders share this screen: menus, online tables, pass & play and results. */
export type BoardKind = 'ludo' | 'snakes';
const KINDS = {
  ludo: {
    path: '/ludo',
    title: 'Ludo',
    tableTitle: '🎲 Ludo table',
    kicker: '🎲 BOARD GAME',
    blurb: 'Play with family and friends online, or against the computer. Roll, race your tokens home, and capture your rivals!',
    modes: LUDO_MODES as Record<LudoMode, { name: string; icon: string; blurb: string }>,
    codeLen: 5,
    codeHint: 'Type the 5-letter table code your friend gave you',
    share: 'Come play Ludo with me on PlayForge! 🎲 Tap to join my table:',
    rules: LUDO_RULES as unknown as BoardRules<BoardGame>,
  },
  snakes: {
    path: '/snakes',
    title: 'Snakes & Ladders',
    tableTitle: '🐍 Snakes & Ladders table',
    kicker: '🐍 BOARD GAME',
    blurb: 'Climb the ladders, dodge the snakes, and race to 100! Play with family on one phone, friends online, or the computer.',
    modes: SNAKES_MODES,
    codeLen: 6,
    codeHint: 'Type the 6-letter table code your friend gave you',
    share: 'Come play Snakes & Ladders with me on PlayForge! 🐍🪜 Tap to join my table:',
    rules: SNAKES_RULES as unknown as BoardRules<BoardGame>,
  },
} as const;
type KindInfo = (typeof KINDS)[BoardKind];

/** Set by the menu right before opening a table. */
let pending: { code: string; host: boolean; seats: number; mode: LudoMode; local?: string[] } | null = null;

const NAMES_KEY = 'pf:ludo:names';
function savedNames(): string[] {
  try {
    const n = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '[]');
    if (Array.isArray(n)) return [0, 1, 2].map((i) => (typeof n[i] === 'string' && n[i].trim() ? String(n[i]).slice(0, 14) : `Player ${i + 2}`));
  } catch {
    /* ignore */
  }
  return ['Player 2', 'Player 3', 'Player 4'];
}

function savedSettings(kind: BoardKind = 'ludo'): { seats: number; mode: LudoMode } {
  try {
    const s = JSON.parse(localStorage.getItem(`pf:${kind}`) ?? '{}');
    return { seats: [2, 3, 4].includes(s.seats) ? s.seats : 4, mode: s.mode === 'quick' ? 'quick' : 'classic' };
  } catch {
    return { seats: 4, mode: 'classic' };
  }
}
function saveSettings(kind: BoardKind, s: { seats: number; mode: LudoMode }) {
  try {
    localStorage.setItem(`pf:${kind}`, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

export function tableLink(kind: BoardKind, code: string) {
  return `${location.origin}${location.pathname}#${KINDS[kind].path}/${code}`;
}

export default function Ludo({ code, me, kind = 'ludo' }: { code?: string; me: Profile; kind?: BoardKind }) {
  if (!code) return <LudoHome kind={kind} />;
  return <LudoTableScreen code={code.toUpperCase()} me={me} kind={kind} />;
}

/* ================================================================ menu */

function LudoHome({ kind }: { kind: BoardKind }) {
  const k = KINDS[kind];
  const [s, setS] = useState(() => savedSettings(kind));
  const [join, setJoin] = useState('');
  const [pp, setPp] = useState(2);
  const [names, setNames] = useState(savedNames);
  const set = (patch: Partial<typeof s>) => {
    const next = { ...s, ...patch };
    setS(next);
    saveSettings(kind, next);
  };
  const vsComputer = () => {
    const code = `CPU${shortCode(4)}`;
    pending = { code, host: true, seats: s.seats, mode: s.mode };
    nav(`${k.path}/${code}`);
  };
  const passAndPlay = () => {
    const local = names.slice(0, pp - 1).map((n, i) => n.trim().slice(0, 14) || `Player ${i + 2}`);
    try {
      localStorage.setItem(NAMES_KEY, JSON.stringify(names));
    } catch {
      /* private mode */
    }
    const code = `CPU${shortCode(4)}`;
    pending = { code, host: true, seats: pp, mode: s.mode, local };
    nav(`${k.path}/${code}`);
  };
  const createTable = () => {
    const code = shortCode(k.codeLen);
    pending = { code, host: true, seats: 4, mode: s.mode };
    nav(`${k.path}/${code}`);
  };
  const joinTable = () => {
    const c = join.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length < 4) return toast(k.codeHint);
    nav(`${k.path}/${c}`);
  };
  return (
    <div className="page ludo-home">
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <section className="ludo-hero">
        {kind === 'snakes' ? <SnakesMini /> : <MiniBoard />}
        <div>
          <span className="pass-kicker">{k.kicker}</span>
          <h1>{k.title}</h1>
          <p className="muted">{k.blurb}</p>
        </div>
      </section>

      <div className="ludo-cards">
        <section className="panel ludo-card">
          <h2>🤖 Play vs Computer</h2>
          <p className="muted small">Start right now — no waiting.</p>
          <div className="ludo-opt">
            <span>Players</span>
            <div className="seg-tabs">
              {[2, 3, 4].map((n) => (
                <button key={n} className={s.seats === n ? 'on' : ''} onClick={() => set({ seats: n })}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <ModePicker modes={k.modes} mode={s.mode} onPick={(mode) => set({ mode })} />
          <button className="btn primary big" onClick={vsComputer}>
            ▶ Play now
          </button>
        </section>

        <section className="panel ludo-card">
          <h2>📱 Pass &amp; Play</h2>
          <p className="muted small">Family on one phone — take turns and pass it round.</p>
          <div className="ludo-opt">
            <span>Players</span>
            <div className="seg-tabs">
              {[2, 3, 4].map((n) => (
                <button key={n} className={pp === n ? 'on' : ''} onClick={() => setPp(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="pp-names">
            <span className="pp-name">
              <i style={{ background: LUDO_COLORS[colorsFor(pp)[0]].hex }} />
              You
            </span>
            {names.slice(0, pp - 1).map((n, i) => (
              <label key={i} className="pp-name">
                <i style={{ background: LUDO_COLORS[colorsFor(pp)[i + 1]].hex }} />
                <input
                  value={n}
                  maxLength={14}
                  aria-label={`Name of player ${i + 2}`}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                />
              </label>
            ))}
          </div>
          <ModePicker modes={k.modes} mode={s.mode} onPick={(mode) => set({ mode })} />
          <button className="btn primary big" onClick={passAndPlay}>
            ▶ Start
          </button>
        </section>

        <section className="panel ludo-card">
          <h2>👨‍👩‍👧 Play with Friends</h2>
          <p className="muted small">Make a table, send the link on WhatsApp, and play together from any phone. Empty seats can be computer players.</p>
          <button className="btn primary big" onClick={createTable}>
            ＋ Create a table
          </button>
          <div className="ludo-join">
            <input value={join} onChange={(e) => setJoin(e.target.value)} placeholder="Table code" maxLength={8} onKeyDown={(e) => e.key === 'Enter' && joinTable()} aria-label="Table code" />
            <button className="btn" onClick={joinTable}>
              Join
            </button>
          </div>
        </section>
      </div>

      <section className="panel ludo-rules">
        <h2>How to play</h2>
        {kind === 'snakes' ? (
          <ul>
            <li>🎲 Roll the dice and move that many squares, from 1 up to 100.</li>
            <li>🪜 Land at the bottom of a ladder and climb straight up!</li>
            <li>🐍 Land on a snake’s head and slide down to its tail.</li>
            <li>6️⃣ A 6 gives you another roll.</li>
            <li>🏁 First to reach 100 wins. In Classic you need the exact number.</li>
            <li>{`⏱️ Online, each turn has ${TURN_MS / 1000} seconds — after that the computer rolls for you.`}</li>
            <li>🎲 <b>Fair dice:</b> every number has the same 1-in-6 chance for everyone — the computer never gets better rolls.</li>
          </ul>
        ) : (
        <ul>
          <li>🎲 Roll a <b>6</b> to bring a token out. A 6 also gives you another roll.</li>
          <li>🏃 Move round the board, then up your coloured path to the middle.</li>
          <li>💥 Land on a rival to send them back home — and roll again!</li>
          <li>⭐ Stars and start squares are safe: nobody can capture you there.</li>
          <li>🏠 You need the exact number to get home. First to get all tokens home wins.</li>
          <li>⏱️ Online, each turn has {TURN_MS / 1000} seconds — after that the computer plays for you.</li>
          <li>🎲 <b>Fair dice:</b> every number has the same 1-in-6 chance for everyone — the computer never gets better rolls. See everyone’s dice at the end of each game.</li>
        </ul>
        )}
      </section>
    </div>
  );
}

function ModePicker({ modes, mode, onPick, disabled }: { modes: KindInfo['modes']; mode: LudoMode; onPick: (m: LudoMode) => void; disabled?: boolean }) {
  return (
    <div className="ludo-modes">
      {(Object.keys(modes) as LudoMode[]).map((m) => (
        <button key={m} className={`ludo-mode ${mode === m ? 'on' : ''}`} onClick={() => onPick(m)} disabled={disabled}>
          <b>
            {modes[m].icon} {modes[m].name}
          </b>
          <span className="muted small">{modes[m].blurb}</span>
        </button>
      ))}
    </div>
  );
}

/* ================================================================ table */

function LudoTableScreen({ code, me, kind }: { code: string; me: Profile; kind: BoardKind }) {
  const k = KINDS[kind];
  const solo = code.startsWith('CPU');
  const table = useMemo(() => {
    const p = pending?.code === code ? pending : null;
    const def = savedSettings(kind);
    return new LudoTable<BoardGame>({
      code,
      me,
      rules: k.rules,
      channel: solo ? new OfflineChannel() : backend.channel(`${kind}:${code}`),
      host: p?.host ?? solo,
      solo,
      seats: p?.seats ?? def.seats,
      mode: p?.mode ?? def.mode,
      local: p?.local?.map((name) => ({ name, avatar: randomAvatar('human') })),
    });
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void table.start();
    return () => {
      table.destroy();
      if (pending?.code === code) pending = null;
    };
  }, [table, code]);
  const snap = useSyncExternalStore(table.subscribe, table.getSnapshot);
  const [lost, setLost] = useState(false);
  const playing = !!snap.game;
  useEffect(() => {
    if (playing) markPlayed(me.id, kind);
  }, [playing, me.id, kind]);
  useEffect(() => {
    if (snap.ready) return setLost(false);
    const t = setTimeout(() => setLost(true), 6000);
    return () => clearTimeout(t);
  }, [snap.ready]);

  if (!snap.ready && !snap.isHost)
    return (
      <div className="page center ludo-wait">
        {lost ? (
          <div className="panel">
            <h2>Table {code} not found</h2>
            <p className="muted">Check the code, or ask your friend to send the link again. The table closes when everyone leaves.</p>
            <button className="btn primary" onClick={() => nav(k.path)}>
              {kind === 'snakes' ? 'Back to Snakes & Ladders' : 'Back to Ludo'}
            </button>
          </div>
        ) : (
          <>
            <div className="spinner" />
            <p className="muted">Joining table {code}…</p>
          </>
        )}
      </div>
    );
  if (!snap.game) return <TableLobby table={table} snap={snap} me={me} kind={kind} />;
  if (kind === 'snakes')
    return <SnakesPlay table={table as unknown as LudoTable<SnakesGame>} snap={snap as unknown as TableSnap<SnakesGame>} game={snap.game as unknown as SnakesGame} solo={solo} />;
  return <LudoPlay table={table as unknown as LudoTable} snap={snap as unknown as TableSnap} game={snap.game as unknown as LudoGame} solo={solo} />;
}

function TableLobby({ table, snap, me, kind }: { table: LudoTable<BoardGame>; snap: TableSnap<BoardGame>; me: Profile; kind: BoardKind }) {
  const k = KINDS[kind];
  const [inviting, setInviting] = useState(false);
  const humans = [...snap.players.filter((p) => p.pid === snap.hostPid), ...snap.players.filter((p) => p.pid !== snap.hostPid)].slice(0, 4);
  const total = Math.max(humans.length, snap.seats, 2);
  const colors = colorsFor(total);
  const host = snap.players.find((p) => p.pid === snap.hostPid);
  const link = tableLink(kind, snap.code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied — send it to your friends!');
    } catch {
      toast(link);
    }
  };
  return (
    <div className="page ludo-lobby">
      <div className="ludo-top">
        <button className="btn ghost" onClick={() => nav(k.path)}>
          ← Leave
        </button>
        <b>{k.tableTitle}</b>
      </div>
      <section className="panel ludo-code">
        <span className="muted small">Table code</span>
        <b className="code-big">{snap.code}</b>
        <div className="btn-row center">
          <a className="btn whatsapp" href={whatsappLink(k.share, link)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <button className="btn" onClick={() => setInviting(true)}>
            👥 Invite friends
          </button>
          <button className="btn" onClick={copy}>
            📋 Copy link
          </button>
        </div>
      </section>

      <section className="ludo-seats">
        {colors.map((c, i) => {
          const h = humans[i];
          const col = LUDO_COLORS[c];
          return (
            <div key={c} className={`ludo-seat ${h ? 'taken' : ''}`} style={{ ['--c' as string]: col.hex }}>
              {h ? <AvatarIcon avatar={h.avatar} size={52} /> : <span className="ludo-seat-bot">🤖</span>}
              <b>{h ? h.name : 'Computer'}</b>
              <span className="muted small">
                {col.name}
                {h?.pid === snap.hostPid ? ' · host' : ''}
                {h?.pid === table.pid ? ' · you' : ''}
              </span>
              {h && h.userId && h.userId !== me.id && <PlayerMore className="seat-more" userId={h.userId} name={h.name} context={`Ludo table ${snap.code}`} />}
            </div>
          );
        })}
      </section>
      {snap.players.length > 4 && <p className="muted small center-text">{snap.players.length - 4} more watching — only 4 can play.</p>}

      {snap.isHost ? (
        <section className="panel">
          <div className="ludo-opt">
            <span>Players</span>
            <div className="seg-tabs">
              {[2, 3, 4].map((n) => (
                <button key={n} className={total === n ? 'on' : ''} disabled={n < humans.length} onClick={() => table.setSeats(n)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <ModePicker modes={k.modes} mode={snap.mode} onPick={(m) => table.setMode(m)} />
          <button className="btn primary big" onClick={() => table.startGame()}>
            ▶ Start game
          </button>
          {humans.length < 2 && <p className="muted small center-text">Waiting for friends? You can start now — computer players fill empty seats.</p>}
        </section>
      ) : (
        <p className="panel center-text">
          Waiting for <b>{host?.name ?? 'the host'}</b> to start · {k.modes[snap.mode].icon} {k.modes[snap.mode].name}
        </p>
      )}
      {inviting && <InviteModal code={snap.code} gameTitle={k.title} me={me} link={link} path={`${k.path}/${snap.code}`} onClose={() => setInviting(false)} />}
    </div>
  );
}

/* ================================================================ playing */

function LudoPlay({ table, snap, game, solo }: { table: LudoTable; snap: TableSnap; game: LudoGame; solo: boolean }) {
  const ownSeat = game.seats.findIndex((s) => s.pid === table.pid);
  // Pass & play: whoever's turn it is on this phone gets the controls.
  const passPlay = game.seats.some((s) => s.pid !== table.pid && table.isLocal(s.pid));
  const mySeat = passPlay ? table.controlSeat() : ownSeat;
  const myTurn = mySeat >= 0 && game.turn === mySeat && game.phase !== 'over' && !game.seats[mySeat].bot;
  const shown = useAnimatedTokens(game);
  const rolling = useDiceRoll(game.rollN);
  const turnSeat = game.seats[game.turn];
  const humans = game.seats.filter((s) => s.userId).length;
  const myId = backend.currentUser()?.id;
  const timed = humans >= 2;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [timed]);

  // Sounds and buzz for things that happen.
  const lastSeq = useRef(game.seq);
  useEffect(() => {
    if (game.seq === lastSeq.current) return;
    lastSeq.current = game.seq;
    const m = game.last;
    if (m?.captured.length) {
      setTimeout(() => sfx.capture(), 300);
      if (m.captured.some((c) => c.seat === mySeat)) navigator.vibrate?.([60, 40, 120]);
    } else if (m?.to === HOME) setTimeout(() => sfx.correct(), 300);
    if (game.phase === 'roll' && game.turn === mySeat && !game.seats[mySeat]?.bot) navigator.vibrate?.(30);
  }, [game.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard: space/enter rolls, 1-4 moves a token.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!myTurn || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if ((e.code === 'Space' || e.code === 'Enter') && game.phase === 'roll') {
        e.preventDefault();
        table.roll();
      }
      const n = Number(e.key) - 1;
      if (game.phase === 'move' && game.movable.includes(n)) table.move(n);
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [myTurn, game.phase, game.movable, table]);

  const emoteFor = (pid: string) => snap.emotes.filter((e) => e.pid === pid && now - e.at < 2600).pop()?.emote;
  const left = Math.max(0, snap.deadline - now);

  return (
    <div className="ludo-play">
      <div className="ludo-top">
        <button className="btn ghost small" onClick={() => (game.phase === 'over' || confirm(t('Leave this game?')) ? nav('/ludo') : undefined)}>
          ← Leave
        </button>
        <b>
          {LUDO_MODES[game.mode].icon} Ludo {LUDO_MODES[game.mode].name}
        </b>
        <span className="muted small">{passPlay ? 'Pass & play' : solo ? 'vs Computer' : `Table ${snap.code}`}</span>
      </div>

      <div className="ludo-players">
        {game.seats.map((s, i) => {
          const c = LUDO_COLORS[s.color];
          const home = game.tokens[i].filter((p) => p >= HOME).length;
          const active = game.turn === i && game.phase !== 'over';
          const em = emoteFor(s.pid);
          return (
            <div key={i} className={`ludo-pl ${active ? 'active' : ''}`} style={{ ['--c' as string]: c.hex }}>
              <AvatarIcon avatar={s.avatar} size={34} />
              <span className="ludo-pl-name">
                <b>
                  {s.name}
                  {i === ownSeat && !passPlay ? ' (you)' : ''}
                </b>
                <span className="muted small">
                  {s.bot && s.userId ? '🤖 auto ' : ''}🏠 {home}/{game.tokens[i].length}
                  {game.captures[i] ? ` · 💥 ${game.captures[i]}` : ''}
                </span>
              </span>
              {active && timed && !s.bot && <span className="ludo-timer" style={{ width: `${(left / TURN_MS) * 100}%` }} />}
              {em && <span className="ludo-emote">{em}</span>}
              {s.userId && s.userId !== myId && <PlayerMore className="seat-more" userId={s.userId} name={s.name} context={`Ludo table ${table.code}`} />}
            </div>
          );
        })}
      </div>

      <Board game={game} shown={shown} mySeat={mySeat} canMove={myTurn && game.phase === 'move' && !rolling} onMove={(t) => table.move(t)} />

      <div className="ludo-controls">
        <button
          className={`ludo-dice-btn ${myTurn && game.phase === 'roll' ? 'go' : ''}`}
          style={{ ['--c' as string]: LUDO_COLORS[turnSeat.color].hex }}
          disabled={!myTurn || game.phase !== 'roll'}
          onClick={() => table.roll()}
          aria-label={myTurn ? 'Roll the dice' : `${turnSeat.name}'s turn`}
        >
          <Dice value={game.dice} rolling={rolling} />
        </button>
        <div className="ludo-status">
          <b>
            {game.phase === 'over'
              ? game.note
              : myTurn
                ? passPlay
                  ? game.phase === 'roll'
                    ? `${turnSeat.name} — tap the dice!`
                    : `${turnSeat.name} — tap a glowing token`
                  : game.phase === 'roll'
                    ? 'Your turn — tap the dice!'
                    : 'Tap a glowing token to move'
                : `${turnSeat.name}’s turn`}
          </b>
          <span className="muted small">{rolling ? 'Rolling…' : game.note}</span>
        </div>
      </div>

      <div className="ludo-emotes">
        {EMOTES.map((e) => (
          <button key={e} className="emote-btn" onClick={() => table.sendEmote(e) && sfx.pop()}>
            {e}
          </button>
        ))}
      </div>

      {game.phase === 'over' && <LudoResults table={table} snap={snap} game={game} mySeat={ownSeat} solo={solo} passPlay={passPlay} />}
    </div>
  );
}

/** Move tokens one square at a time so you can follow them, then send captured tokens home. */
function useAnimatedTokens(game: LudoGame): number[][] {
  const [shown, setShown] = useState(game.tokens);
  const latest = useRef(game.tokens);
  latest.current = game.tokens;
  const anim = useRef<ReturnType<typeof setTimeout>[] | null>(null);
  const lastKey = useRef('');
  const stop = () => {
    anim.current?.forEach(clearTimeout);
    anim.current = null;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    const m = game.last;
    // rollN identifies the roll that made this move, so re-sent states don't replay it.
    const key = m ? `${game.id}:${game.rollN}:${m.seat}:${m.token}` : '';
    if (m && key !== lastKey.current && m.to !== m.from) {
      lastKey.current = key;
      stop();
      const base = game.tokens.map((r) => [...r]);
      if (base[m.seat]) base[m.seat][m.token] = m.from;
      m.captured.forEach((c) => base[c.seat] && (base[c.seat][c.token] = c.from));
      setShown(base);
      const steps = m.from < 0 ? [0] : Array.from({ length: m.to - m.from }, (_, i) => m.from + i + 1);
      const timers = steps.map((pos, i) =>
        setTimeout(() => {
          setShown((s) => s.map((row, si) => (si === m.seat ? row.map((p, ti) => (ti === m.token ? pos : p)) : row)));
          sfx.step();
        }, 60 + i * 130),
      );
      timers.push(
        setTimeout(() => {
          anim.current = null;
          setShown(latest.current);
        }, 60 + steps.length * 130 + 80),
      );
      anim.current = timers;
      return;
    }
    if (!anim.current || shown.length !== game.tokens.length) {
      stop();
      setShown(game.tokens);
    }
  }, [game]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}

function Board({ game, shown, mySeat, canMove, onMove }: { game: LudoGame; shown: number[][]; mySeat: number; canMove: boolean; onMove: (t: number) => void }) {
  // Group tokens that share a square so they sit side by side.
  const stacks = new Map<string, { seat: number; token: number }[]>();
  shown.forEach((row, seat) =>
    row.forEach((pos, token) => {
      const k = stackKey(game.seats[seat].color, pos, token);
      stacks.set(k, [...(stacks.get(k) ?? []), { seat, token }]);
    }),
  );
  const seatColors = new Set(game.seats.map((s) => s.color));
  return (
    <div className="ludo-board-wrap">
      <svg className="ludo-board" viewBox="-0.15 -0.15 15.3 15.3" role="img" aria-label="Ludo board">
        <rect x={-0.15} y={-0.15} width={15.3} height={15.3} rx={0.4} fill="#fffdf5" />
        {/* yards */}
        {YARD_ORIGIN.map(([x, y], c) => (
          <g key={c} opacity={seatColors.has(c) ? 1 : 0.35}>
            <rect x={x} y={y} width={6} height={6} rx={0.3} fill={LUDO_COLORS[c].hex} />
            <rect x={x + 0.8} y={y + 0.8} width={4.4} height={4.4} rx={0.5} fill="#fff" />
            {[0, 1, 2, 3].map((i) => {
              const [sx, sy] = yardSpot(c, i);
              return <circle key={i} cx={sx} cy={sy} r={0.55} fill={LUDO_COLORS[c].light} stroke={LUDO_COLORS[c].hex} strokeWidth={0.08} />;
            })}
          </g>
        ))}
        {/* track */}
        {TRACK_CELLS.map(([x, y], i) => {
          const startOf = START_INDEX.indexOf(i);
          return (
            <g key={i}>
              <rect x={x} y={y} width={1} height={1} fill={startOf >= 0 ? LUDO_COLORS[startOf].hex : '#fff'} stroke="#c9c3b3" strokeWidth={0.04} />
              {SAFE.has(i) && (
                <text x={x + 0.5} y={y + 0.72} textAnchor="middle" fontSize={0.62} fill={startOf >= 0 ? '#fff' : '#9e9e9e'}>
                  ★
                </text>
              )}
            </g>
          );
        })}
        {/* home paths */}
        {HOME_PATHS.map((path, c) =>
          path.map(([x, y], i) => <rect key={`${c}-${i}`} x={x} y={y} width={1} height={1} fill={LUDO_COLORS[c].hex} stroke="#c9c3b3" strokeWidth={0.04} />),
        )}
        {/* centre */}
        <polygon points="6,6 6,9 7.5,7.5" fill={LUDO_COLORS[0].hex} />
        <polygon points="6,6 9,6 7.5,7.5" fill={LUDO_COLORS[1].hex} />
        <polygon points="9,6 9,9 7.5,7.5" fill={LUDO_COLORS[2].hex} />
        <polygon points="6,9 9,9 7.5,7.5" fill={LUDO_COLORS[3].hex} />
        {/* tokens */}
        {[...stacks.values()].flatMap((group) =>
          group.map(({ seat, token }, gi) => {
            const color = game.seats[seat].color;
            const pos = shown[seat][token];
            let [x, y] = cellCenter(color, pos, token);
            const n = group.length;
            let scale = 1;
            if (n > 1) {
              const off = pos >= HOME ? 0.22 : 0.2;
              const a = (gi / n) * Math.PI * 2 + Math.PI / 4;
              x += Math.cos(a) * off;
              y += Math.sin(a) * off;
              scale = n > 2 ? 0.62 : 0.75;
            }
            const movable = canMove && seat === mySeat && game.movable.includes(token) && pos === game.tokens[seat][token];
            const col = LUDO_COLORS[color];
            return (
              <g
                key={`${seat}-${token}`}
                className={`ludo-token ${movable ? 'movable' : ''} ${seat === game.turn ? 'turn' : ''}`}
                style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}
                onClick={movable ? () => onMove(token) : undefined}
                role={movable ? 'button' : undefined}
                aria-label={movable ? `Move ${col.name} token ${token + 1}` : undefined}
              >
                {movable && <circle className="ludo-ring" r={0.5} fill="none" stroke="#fff" strokeWidth={0.09} />}
                <ellipse cx={0} cy={0.28} rx={0.3} ry={0.1} fill="#0004" />
                <circle r={0.36} fill={col.hex} stroke="#fff" strokeWidth={0.09} />
                <circle r={0.16} fill={col.dark} />
                {movable && <circle r={0.75} fill="transparent" />}
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
}

function LudoResults({ table, snap, game, mySeat, solo, passPlay }: { table: LudoTable; snap: TableSnap; game: LudoGame; mySeat: number; solo: boolean; passPlay: boolean }) {
  const order = standings(game);
  const myRank = mySeat >= 0 ? order.indexOf(mySeat) + 1 : 0;
  const report: RoundReport | null = useMemo(
    () =>
      mySeat < 0
        ? null
        : {
            gameId: 'ludo',
            mode: 'ludo',
            rank: myRank,
            players: game.seats.length,
            humans: game.seats.filter((s) => s.userId).length,
            coins: 0,
            kos: game.captures[mySeat] ?? 0,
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
        <span className="results-kicker">🎲 Ludo {LUDO_MODES[game.mode].name}</span>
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
                  🏠 {game.tokens[seat].filter((p) => p >= HOME).length} · 💥 {game.captures[seat]}
                </span>
              </li>
            );
          })}
        </ul>
        <FairDice game={game} />
        <ReportRewards id={mySeat >= 0 ? `ludo-${game.id}` : null} report={report} />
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
          <button className="btn" onClick={() => nav('/ludo')}>
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}


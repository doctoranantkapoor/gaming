/**
 * The Titans game screen: the lobby, the match (3D view, HUD, phone and PC controls) and results.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent } from 'react';
import type { Profile } from '../backend/types';
import { backend, nav, toast } from '../app';
import { InviteModal } from '../ui/Invite';
import { randomAvatar } from '../game/avatar';
import type { RoundReport } from '../game/progress';
import { sfx, startMusic, stopMusic } from '../game/sfx';
import { ReportRewards } from '../ui/Progress';
import { AvatarIcon } from '../ui/common';
import { botThink } from '../titan/bots';
import { BOT_NAMES, GAME_NAME, GAME_TAGLINE } from '../titan/brand';
import { EYE, MAX_HP, MAX_SHIELD, Match, PICK, WEAPONS, type Entrant, type Ev, type Player, type WeaponId } from '../titan/sim';
import { warmTextures } from '../titan/assets';
import { gunPic } from '../titan/gunpics';
import { madeSquads, newSquad } from '../titan/squad';
import { MAX_SQUAD, MatchNet, TitanParty, rosterEntrants, type PartySnap, type Roster } from '../titan/net';
import { ShoulderCam, TitanView3D } from '../titan/view';
import { KINDS, SEA_R, wrapAngle } from '../titan/world';

const PLAYERS = 16;
const STEP = 1 / 60;

type Settings = { autoFire: boolean; aimAssist: boolean; sens: number };
function loadSettings(touch: boolean): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('titan:settings') || 'null');
    if (s && typeof s === 'object') return { autoFire: !!s.autoFire, aimAssist: s.aimAssist !== false, sens: Number(s.sens) || 1 };
  } catch {
    /* ignore */
  }
  return { autoFire: touch, aimAssist: true, sens: 1 };
}
function saveSettings(s: Settings) {
  try {
    localStorage.setItem('titan:settings', JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Computer players to fill a match up to 16. */
function makeBots(n: number): Entrant[] {
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  return Array.from({ length: n }, (_, i) => ({ name: names[i % names.length], avatar: randomAvatar('human'), bot: true, skill: 0.08 + Math.random() * 0.5 }));
}


export default function Titan({ me, code }: { me: Profile; code?: string }) {
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const [settings, setSettings] = useState(() => loadSettings(touch));
  const [game, setGame] = useState<number | null>(null);
  useEffect(() => saveSettings(settings), [settings]);
  if (code) return <Squad key={code} code={code.toUpperCase()} me={me} touch={touch} settings={settings} />;
  if (game !== null)
    return <MatchScreen key={game} seed={game} me={me} touch={touch} settings={settings} onAgain={() => setGame(Math.floor(Math.random() * 1e9))} onExit={() => setGame(null)} />;
  return <Lobby me={me} touch={touch} settings={settings} setSettings={setSettings} onPlay={() => setGame(Math.floor(Math.random() * 1e9))} />;
}

/* ---------------- lobby ---------------- */

function Lobby({ me, touch, settings, setSettings, onPlay }: { me: Profile; touch: boolean; settings: Settings; setSettings: (s: Settings) => void; onPlay: () => void }) {
  // Start downloading the photo textures now, so the match looks right the moment it starts.
  useEffect(() => warmTextures(), []);
  return (
    <div className="tt-lobby">
      <div className="tt-lobby-sea" aria-hidden="true">
        {KINDS.map((k, i) => (
          <span key={k.id} className={`tt-swim tt-swim-${i}`}>
            {k.icon}
          </span>
        ))}
      </div>
      <div className="tt-lobby-card">
        <h1 className="tt-title">{GAME_NAME}</h1>
        <p className="tt-tagline">{GAME_TAGLINE}</p>
        <div className="tt-me">
          <AvatarIcon avatar={me.avatar} size={56} />
          <b>{me.name}</b>
        </div>
        <button className="tt-play" onClick={onPlay}>
          ▶ PLAY
        </button>
        <p className="tt-sub">{PLAYERS} players · last one standing wins</p>
        <button className="tt-friends" onClick={newSquad}>
          👥 PLAY WITH FRIENDS
        </button>
        <JoinBox />
        <ul className="tt-how">
          <li>🪂 Drop from the sky onto a giant Titan</li>
          <li>📦 Open crates for guns, med kits and shields</li>
          <li>☸️ Grab the wheel on a Titan's head and steer it anywhere</li>
          <li>🏠 Walk into houses for loot · climb the outside stairs to the roof · the King's tower has three floors</li>
          <li>⚠️ Titans dive under the sea! Drive, glide or fire a 🚀 cannon to another one</li>
          <li>💫 Knocked out in the first 90 seconds? You parachute back in once</li>
          <li>👑 The final fight is on the sinking King Titan</li>
        </ul>
        <details className="tt-settings">
          <summary>⚙️ Settings</summary>
          <label>
            <input type="checkbox" checked={settings.autoFire} onChange={(e) => setSettings({ ...settings, autoFire: e.target.checked })} /> Auto-fire when aiming at someone
          </label>
          <label>
            <input type="checkbox" checked={settings.aimAssist} onChange={(e) => setSettings({ ...settings, aimAssist: e.target.checked })} /> Aim help
          </label>
          <label>
            Look speed
            <input type="range" min={0.4} max={2.2} step={0.1} value={settings.sens} onChange={(e) => setSettings({ ...settings, sens: Number(e.target.value) })} />
          </label>
          {!touch && <p className="muted small">Keys: WASD move · Mouse aim · Click shoot · Right-click aim · Space jump · Shift run · R reload · 1 2 3 blasters · Q med kit · E shield</p>}
        </details>
        <button className="btn tt-back" onClick={() => nav('/')}>
          ← Back
        </button>
      </div>
    </div>
  );
}

function JoinBox() {
  const [code, setCode] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (
    <form
      className="tt-join"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length >= 4) nav(`/titans/${clean}`);
      }}
    >
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Friend's squad code" maxLength={8} autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label="Squad code" />
      <button className="btn primary" disabled={clean.length < 4}>
        Join
      </button>
    </form>
  );
}

/* ---------------- squad (play with friends) ---------------- */

interface Online {
  party: TitanParty;
  roster: Roster;
  myId: number;
}

function Squad({ code, me, touch, settings }: { code: string; me: Profile; touch: boolean; settings: Settings }) {
  const [party, setParty] = useState<TitanParty | null>(null);
  useEffect(() => {
    const p = new TitanParty({ code, me, channel: (t) => backend.channel(t), create: madeSquads.has(code) });
    setParty(p);
    void p.start();
    return () => p.destroy();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!party) return null;
  return <SquadIn key={party.pid} party={party} me={me} touch={touch} settings={settings} />;
}

function SquadIn({ party, me, touch, settings }: { party: TitanParty; me: Profile; touch: boolean; settings: Settings }) {
  const snap = useSyncExternalStore(party.subscribe, party.getSnapshot);
  // The match we went back to the squad from.
  const [left, setLeft] = useState<string | null>(null);
  const roster = snap.roster;
  const myId = roster ? roster.humans.findIndex((h) => h.pid === party.pid) : -1;
  if (roster && myId >= 0 && roster.mid !== left)
    return (
      <MatchScreen
        key={roster.mid}
        seed={roster.seed}
        me={me}
        touch={touch}
        settings={settings}
        online={{ party, roster, myId }}
        onAgain={() => party.startMatch(makeBots(PLAYERS - Math.min(MAX_SQUAD, snap.members.length)))}
        onExit={() => setLeft(roster.mid)}
      />
    );
  return <SquadLobby party={party} snap={snap} me={me} />;
}

function SquadLobby({ party, snap, me }: { party: TitanParty; snap: PartySnap; me: Profile }) {
  const [invite, setInvite] = useState(false);
  const link = `${location.origin}${location.pathname}#/titans/${snap.code}`;
  const host = snap.members.find((m) => m.pid === snap.hostPid);
  const squad = snap.members.slice(0, MAX_SQUAD);
  const inSquad = squad.some((m) => m.pid === party.pid);
  const n = squad.length;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Battle with me in ${GAME_NAME}! Squad code ${snap.code}: ${link}`);
      toast('Link copied — send it to your friends!');
    } catch {
      toast(link);
    }
  };
  return (
    <div className="tt-lobby">
      <div className="tt-lobby-sea" aria-hidden="true">
        {KINDS.map((k, i) => (
          <span key={k.id} className={`tt-swim tt-swim-${i}`}>
            {k.icon}
          </span>
        ))}
      </div>
      <div className="tt-lobby-card">
        <h1 className="tt-title small">👥 SQUAD</h1>
        <p className="tt-tagline">Friends type this code (or tap your link):</p>
        <div className="tt-code" translate="no">
          {snap.code}
        </div>
        <div className="btn-row center">
          <button className="btn primary" onClick={() => setInvite(true)}>
            📨 Invite friends
          </button>
          <button className="btn" onClick={() => void copy()}>
            📋 Copy link
          </button>
        </div>
        <ul className="tt-squad">
          {Array.from({ length: MAX_SQUAD }, (_, i) => {
            const m = squad[i];
            if (!m)
              return (
                <li key={i} className="empty">
                  <span className="tt-squad-empty">?</span> Waiting for a friend…
                </li>
              );
            const you = m.pid === party.pid;
            const link = snap.isHost ? snap.direct[m.pid] : you ? snap.direct[snap.hostPid ?? ''] : undefined;
            return (
              <li key={m.pid} className={you ? 'you' : ''}>
                <AvatarIcon avatar={m.avatar} size={40} />
                <b>{m.name}</b>
                {you && <span className="muted small">(you)</span>}
                {m.pid === snap.hostPid && <span title="Host">👑</span>}
                {link !== undefined && m.pid !== snap.hostPid && <span className="tt-link" title={link ? 'Direct connection (fast)' : 'Through the server'}>{link ? '⚡' : '🌐'}</span>}
              </li>
            );
          })}
        </ul>
        {snap.members.length === 0 ? (
          <p className="tt-wait">Connecting…</p>
        ) : !inSquad ? (
          <p className="tt-wait">This squad is full ({MAX_SQUAD} players). Ask them to start a new one!</p>
        ) : snap.isHost ? (
          <>
            <div className="tt-modes" role="radiogroup" aria-label="Squad mode">
              <button className={snap.team ? 'on' : ''} onClick={() => party.setTeam(true)} role="radio" aria-checked={snap.team}>
                🤝 Team up
                <small>Friends vs everyone</small>
              </button>
              <button className={!snap.team ? 'on' : ''} onClick={() => party.setTeam(false)} role="radio" aria-checked={!snap.team}>
                ⚔️ Battle each other
                <small>Every player alone</small>
              </button>
            </div>
            <button className="tt-play" onClick={() => party.startMatch(makeBots(PLAYERS - n))}>
              ▶ START
            </button>
            <p className="tt-sub">
              {n} {n === 1 ? 'player' : 'friends'} + {PLAYERS - n} computer players
            </p>
          </>
        ) : (
          <p className="tt-wait">
            {snap.team ? '🤝 Team up' : '⚔️ Battle each other'} · Waiting for {host?.name ?? 'the host'} to start…
          </p>
        )}
        <button className="btn tt-back" onClick={() => nav('/titans')}>
          ← Leave squad
        </button>
      </div>
      {invite && <InviteModal code={snap.code} gameTitle={GAME_NAME} me={me} link={link} path={`/titans/${snap.code}`} onClose={() => setInvite(false)} />}
    </div>
  );
}

/* ---------------- match ---------------- */

interface Feed {
  id: number;
  text: string;
  /** For KOs by a gun: who, with what, whom (drawn with the gun's picture). */
  ko?: { by: string; w: WeaponId; p: string };
  mine: boolean;
  t: number;
}

interface Hud {
  phase: Match['phase'];
  pickLeft: number;
  alive: number;
  kos: number;
  hp: number;
  shield: number;
  slots: { id: WeaponId | null; mag: number; spare: number }[];
  cur: number;
  meds: number;
  juices: number;
  using: 'med' | 'juice' | null;
  useLeft: number;
  reload: number;
  mode: Player['mode'];
  dive: { name: string; icon: string; in: number; mine: boolean; now: boolean } | null;
  cannon: string | null;
  /** The Titan's wheel: close enough to take it, or holding it. */
  helm: 'take' | 'driving' | null;
  dropOn: number;
  kingSinking: boolean;
  squad: { id: number; name: string; hp: number; shield: number; alive: boolean }[];
}

interface Ctl {
  stick: { x: number; y: number };
  lookX: number;
  lookY: number;
  fire: boolean;
  jump: boolean;
  zoom: boolean;
  reload: boolean;
  slot: -1 | 0 | 1 | 2;
  use: 'med' | 'juice' | null;
  sprint: boolean;
  helm: boolean;
  keys: Set<string>;
}

function MatchScreen({
  seed,
  me,
  touch,
  settings,
  online,
  onAgain,
  onExit,
}: {
  seed: number;
  me: Profile;
  touch: boolean;
  settings: Settings;
  online?: Online;
  onAgain: () => void;
  onExit: () => void;
}) {
  const myId = online?.myId ?? 0;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const crossRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const dmgRef = useRef<HTMLDivElement>(null);
  const [match] = useState(() => {
    if (online) return new Match({ seed, entrants: rosterEntrants(online.roster), bot: botThink });
    const entrants: Entrant[] = [{ name: me.name, avatar: me.avatar, bot: false }, ...makeBots(PLAYERS - 1)];
    return new Match({ seed, entrants, bot: botThink });
  });
  const ctl = useRef<Ctl>({ stick: { x: 0, y: 0 }, lookX: 0, lookY: 0, fire: false, jump: false, zoom: false, reload: false, slot: -1, use: null, sprint: false, helm: false, keys: new Set() });
  const [hud, setHud] = useState<Hud | null>(null);
  const [feed, setFeed] = useState<Feed[]>([]);
  const [banner, setBanner] = useState<{ text: string; kind: string; id: number } | null>(null);
  const [toastText, setToastText] = useState<{ text: string; id: number } | null>(null);
  const [out, setOut] = useState<{ place: number; by: string | null; won: boolean } | null>(null);
  const [locked, setLocked] = useState(touch);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const view = new TitanView3D(canvas, match, myId, touch ? 'low' : 'high');
    const net = online ? new MatchNet(online.party, online.roster, match, myId) : null;
    const cam = new ShoulderCam();
    if (import.meta.env.DEV) Object.assign(window, { __titan: match, __titanView: view, __titanNet: net, __titanCam: cam });
    const meP = match.players[myId];
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let hudT = 0;
    let assistT = 0;
    let assistTarget: Player | null = null;
    let spectate = -1;
    let feedId = 0;
    let lastCannonHint = '';
    let perfN = 0;
    let perfT = -2;
    const resize = () => view.resize(canvas.clientWidth, canvas.clientHeight);
    resize();
    addEventListener('resize', resize);
    startMusic('intense');

    const say = (text: string, kind: string) => setBanner({ text, kind, id: Math.random() });
    const sayToast = (text: string) => setToastText({ text, id: Math.random() });
    const name = (i: number) => (i === myId ? 'You' : match.players[i]?.name ?? '?');
    const mate = (i: number) => match.mates(myId, i);
    const distTo = (x: number, y: number, z: number) => Math.hypot(meP.x - x, meP.y - y, meP.z - z);

    const handle = (evs: Ev[]) => {
      view.events(evs);
      for (const e of evs) {
        switch (e.t) {
          case 'shot':
            sfx.shoot(e.w, e.p === myId ? 1 : 0.9 - distTo(e.x0, e.y0, e.z0) / 90);
            break;
          case 'hit':
            if (e.by === myId && e.p !== myId) {
              sfx.hitMark(e.head);
              const h = hitRef.current;
              if (h) {
                h.className = `tt-hit ${e.head ? 'head' : ''}`;
                void h.offsetWidth;
                h.classList.add('on');
              }
              if (e.shield && match.players[e.p].shield <= 0) sfx.shieldBreak();
            }
            if (e.p === myId) {
              sfx.hurt();
              const by = match.players[e.by];
              const d = dmgRef.current;
              if (by && d) {
                const ang = wrapAngle(Math.atan2(by.x - meP.x, by.z - meP.z) - cam.yaw);
                d.style.setProperty('--a', `${-ang}rad`);
                d.className = 'tt-dmg';
                void d.offsetWidth;
                d.classList.add('on');
              }
            }
            break;
          case 'ko': {
            const how = e.how === 'left' ? '🚪' : e.how === 'sea' ? '🌊' : e.how === 'boom' ? '💥' : e.w ? WEAPONS[e.w].icon : '🔫';
            const text = e.how === 'left' ? `${name(e.p)} left 🚪` : e.by >= 0 && e.by !== e.p ? `${name(e.by)} ${how} ${name(e.p)}` : `${name(e.p)} ${how}`;
            const ko = e.w && e.how !== 'left' && e.how !== 'sea' && e.how !== 'boom' && e.by >= 0 && e.by !== e.p ? { by: name(e.by), w: e.w, p: name(e.p) } : undefined;
            setFeed((f) => [...f.slice(-4), { id: feedId++, text, ko, mine: e.by === myId || e.p === myId || mate(e.p), t: performance.now() }]);
            if (mate(e.p) && !e.back) say(`💔 ${name(e.p)} was knocked out!`, 'warn');
            if (e.by === myId && e.p !== myId) {
              sfx.ko();
              const n = meP.kos;
              say(n >= 3 ? `🔥 ${n} KOs!` : 'KNOCKED OUT!', 'ko');
            }
            if (e.p === myId && e.back) {
              sfx.wrong();
              say('🪂 Second chance! Parachuting back in…', 'warn');
            } else if (e.p === myId) {
              sfx.wrong();
              const buddy = match.players.find((q) => q.alive && mate(q.id));
              spectate = buddy ? buddy.id : e.by >= 0 && e.by !== myId ? e.by : -1;
              setOut({ place: meP.place, by: e.by >= 0 && e.by !== myId ? name(e.by) : null, won: false });
            }
            break;
          }
          case 'boom':
            sfx.explode(1 - distTo(e.x, e.y, e.z) / 120);
            break;
          case 'crate':
            {
              const c = match.crates.find((c) => c.id === e.id);
              if (c) {
                const w = match.crateWorld(c);
                if (distTo(w.x, w.y, w.z) < 25) sfx.pop();
              }
            }
            break;
          case 'pick':
            if (e.p === myId) {
              sfx.coin();
              sayToast(e.text);
            }
            break;
          case 'cannon':
            if (e.p === myId) {
              sfx.cannon();
              say(`🚀 Flying to ${KINDS[e.to].icon} ${KINDS[e.to].name}!`, 'info');
            }
            break;
          case 'warn': {
            sfx.warn();
            const k = KINDS[e.titan];
            const mine = meP.alive && meP.on === e.titan;
            say(mine ? `⚠️ YOUR ${k.name.toUpperCase()} DIVES IN 15s! Get to another Titan!` : `⚠️ ${k.icon} ${k.name} dives in 15s`, mine ? 'danger' : 'warn');
            break;
          }
          case 'dive':
            sfx.rumble();
            say(`🌊 ${KINDS[e.titan].icon} ${KINDS[e.titan].name} is diving!`, 'warn');
            break;
          case 'kingSink':
            sfx.rumble();
            say('👑 The King Titan is sinking! Final fight!', 'danger');
            break;
          case 'splash':
            if (e.p === myId) {
              sfx.splash();
              say('🌊 In the sea! Swim to a Titan and climb its edge', 'warn');
            }
            break;
          case 'reload':
            if (e.p === myId) sfx.reload();
            break;
          case 'heal':
            if (e.p === myId) sfx.heal();
            break;
          case 'land':
            if (e.p === myId) sfx.land();
            break;
          case 'win':
            if (e.p === myId || mate(e.p)) {
              sfx.win();
              setOut({ place: 1, by: null, won: true });
            } else if (online) setOver(true);
            break;
        }
      }
    };

    /** Turn the controls into this step's command for our player. */
    const command = (dt: number) => {
      const c = ctl.current;
      const k = c.keys;
      const p = meP;
      const look = settings.sens * (cam.zoom > 0.5 && WEAPONS[p.slots[p.cur]!].scope ? 0.35 : 1);
      if (isFinite(c.lookX) && isFinite(c.lookY)) {
        cam.yaw = wrapAngle(cam.yaw - c.lookX * look);
        cam.pitch -= c.lookY * look;
      }
      c.lookX = c.lookY = 0;
      const f = Math.max(-1, Math.min(1, (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + c.stick.y));
      const s = Math.max(-1, Math.min(1, (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + c.stick.x));
      const sy = Math.sin(cam.yaw);
      const cy = Math.cos(cam.yaw);
      const cmd = p.cmd;
      cmd.mx = sy * f - cy * s;
      cmd.mz = cy * f + sy * s;
      cmd.jump = c.jump || k.has('Space');
      c.jump = false;
      cmd.sprint = k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(c.stick.x, c.stick.y) > 0.8;
      cmd.helm = c.helm;
      c.helm = false;
      cmd.zoom = c.zoom;
      cmd.reload = c.reload;
      c.reload = false;
      cmd.slot = c.slot;
      c.slot = -1;
      cmd.use = c.use;
      c.use = null;

      // Where the crosshair points: aim the blaster from our eyes at that spot.
      const camPos = view.camera.position;
      const dir = cam.dir();
      const eye = { x: p.x, y: p.y + EYE, z: p.z };
      if (p.mode === 'walk' || p.mode === 'swim' || p.mode === 'air') {
        const hit = match.cast({ x: camPos.x, y: camPos.y, z: camPos.z }, dir, 300, myId);
        const P = hit && hit.t > 1.5 ? hit : { x: camPos.x + dir.x * 300, y: camPos.y + dir.y * 300, z: camPos.z + dir.z * 300 };
        const dx = P.x - eye.x;
        const dz = P.z - eye.z;
        const dy = P.y - eye.y;
        const hd = Math.hypot(dx, dz);
        if (hd > 1) {
          cmd.yaw = Math.atan2(dx, dz);
          cmd.pitch = Math.atan2(dy, hd);
        } else {
          cmd.yaw = cam.yaw;
          cmd.pitch = cam.pitch;
        }
      } else {
        cmd.yaw = cam.yaw;
        cmd.pitch = cam.pitch;
      }

      // Aim help: gently pull towards someone close to the crosshair; auto-fire when right on them.
      let onTarget = false;
      assistT -= dt;
      if (assistT <= 0) {
        assistT = 0.12;
        assistTarget = null;
        let best = settings.aimAssist ? 0.11 : 0.035;
        const range = WEAPONS[p.slots[p.cur]!].range;
        for (const q of match.players) {
          if (q.id === myId || !q.alive || q.mode === 'wait' || match.mates(myId, q.id)) continue;
          const tx = q.x - camPos.x;
          const ty = q.y + 1.1 - camPos.y;
          const tz = q.z - camPos.z;
          const d = Math.hypot(tx, ty, tz);
          if (d > range) continue;
          const ang = Math.acos(Math.max(-1, Math.min(1, (tx * dir.x + ty * dir.y + tz * dir.z) / d)));
          if (ang < best && match.canSee(eye, { x: q.x, y: q.y + 1.1, z: q.z })) {
            best = ang;
            assistTarget = q;
          }
        }
      }
      const q = assistTarget;
      if (q && q.alive && p.alive && (p.mode === 'walk' || p.mode === 'swim' || p.mode === 'air')) {
        const tx = q.x - camPos.x;
        const ty = q.y + 1.15 - camPos.y;
        const tz = q.z - camPos.z;
        const d = Math.hypot(tx, ty, tz);
        const wantYaw = Math.atan2(tx, tz);
        const wantPitch = Math.asin(Math.max(-1, Math.min(1, ty / Math.max(0.01, d))));
        const dyaw = wrapAngle(wantYaw - cam.yaw);
        const dp = wantPitch - cam.pitch;
        if (settings.aimAssist && (touch || cmd.fire || c.fire)) {
          const k2 = Math.min(1, dt * (touch ? 5 : 2.5));
          cam.yaw = wrapAngle(cam.yaw + dyaw * k2);
          cam.pitch += dp * k2;
        }
        onTarget = Math.abs(dyaw) * d < 0.55 && Math.abs(dp) * d < 0.9;
      }
      cmd.fire = c.fire || (settings.autoFire && onTarget);
      const cr = crossRef.current;
      if (cr) cr.classList.toggle('enemy', onTarget);
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // (Online, the match goes on for everyone else, so it can't pause.)
      if ((pausedRef.current && !online) || document.hidden) return;
      // Too slow? Draw more simply (checked every 2 seconds).
      perfN++;
      perfT += dt;
      if (perfT > 2) {
        const fps = perfN / perfT;
        if (fps < 32 && view.lowerQuality()) perfT = -1;
        else perfT = 0;
        perfN = 0;
      }
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 6) {
        if (meP.alive) command(STEP);
        match.step(STEP);
        handle(match.drain());
        acc -= STEP;
        n++;
      }
      if (n === 6) acc = 0;
      if (net) {
        net.update();
        handle(match.drain());
      }

      // Camera.
      if (match.phase === 'pick') {
        const t = match.titans[meP.dropOn];
        cam.overview(view.camera, match.time, t);
      } else {
        const watch = meP.alive ? meP : match.players[spectate]?.alive ? match.players[spectate] : (match.alive()[0] ?? meP);
        if (!meP.alive && watch !== meP) cam.yaw = wrapAngle(cam.yaw + wrapAngle(watch.yaw - cam.yaw) * Math.min(1, dt * 2));
        const w = WEAPONS[meP.slots[meP.cur]!];
        cam.place(view.camera, match, watch, dt, meP.alive && ctl.current.zoom ? (w.scope ?? 1.35) : 0);
        view.hideMe = watch === meP && (cam.close || cam.zoom > 0.6);
      }
      view.frame(dt);

      hudT -= dt;
      if (hudT <= 0) {
        hudT = 0.1;
        const p = meP;
        const nd = match.nextDive();
        let cannon: string | null = null;
        if (p.alive && p.mode === 'walk' && p.on >= 0) {
          const t = match.titans[p.on];
          for (let ci = 0; ci < t.deck.cannons.length; ci++) {
            const c = match.cannonWorld(p.on, ci);
            if (Math.hypot(c.x - p.x, c.z - p.z) < 2) {
              const to = match.cannonTarget(p);
              if (to >= 0) cannon = `${KINDS[to].icon} ${KINDS[to].name}`;
            }
          }
        }
        if (cannon && cannon !== lastCannonHint) sfx.tick();
        lastCannonHint = cannon ?? '';
        setHud({
          phase: match.phase,
          pickLeft: Math.max(0, Math.ceil(PICK - match.time)),
          alive: match.alive().length,
          kos: p.kos,
          hp: Math.max(0, p.hp),
          shield: p.shield,
          slots: p.slots.map((id, i) => ({ id, mag: p.mag[i], spare: p.spare[i] })),
          cur: p.cur,
          meds: p.meds,
          juices: p.juices,
          using: p.using,
          useLeft: p.useT,
          reload: p.reloadT > 0 ? 1 - p.reloadT / WEAPONS[p.slots[p.cur]!].reload : 0,
          mode: p.mode,
          dive: nd && nd.in < 40 ? { name: KINDS[nd.titan].name, icon: KINDS[nd.titan].icon, in: Math.max(0, Math.ceil(nd.in)), mine: p.on === nd.titan, now: nd.diving } : null,
          cannon,
          helm: p.drive >= 0 ? 'driving' : match.canDrive(p) >= 0 ? 'take' : null,
          dropOn: p.dropOn,
          kingSinking: match.kingSinking,
          squad:
            p.team >= 0
              ? match.players.filter((q) => q.id !== myId && q.team === p.team).map((q) => ({ id: q.id, name: q.name, hp: Math.max(0, q.hp), shield: q.shield, alive: q.alive }))
              : [],
        });
        drawMap(mapRef.current, match, cam.yaw, myId);
      }
    };
    raf = requestAnimationFrame(loop);

    // Keyboard and mouse (PC).
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const c = ctl.current;
      if (e.code === 'Escape') return;
      c.keys.add(e.code);
      if (e.code === 'KeyR') c.reload = true;
      if (e.code === 'Digit1') c.slot = 0;
      if (e.code === 'Digit2') c.slot = 1;
      if (e.code === 'Digit3') c.slot = 2;
      if (e.code === 'KeyQ') c.use = 'med';
      if (e.code === 'KeyF') c.helm = true;
      if (e.code === 'KeyE' || e.code === 'KeyC') c.use = 'juice';
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => ctl.current.keys.delete(e.code);
    const blur = () => {
      ctl.current.keys.clear();
      ctl.current.fire = false;
    };
    const mouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      ctl.current.lookX += e.movementX * 0.0022;
      ctl.current.lookY += e.movementY * 0.0022;
    };
    const mouseDown = (e: MouseEvent) => {
      if (touch) return;
      if (document.pointerLockElement !== canvas) {
        void canvas.requestPointerLock?.();
        return;
      }
      if (e.button === 0) ctl.current.fire = true;
      if (e.button === 2) ctl.current.zoom = !ctl.current.zoom;
    };
    const mouseUp = (e: MouseEvent) => {
      if (e.button === 0) ctl.current.fire = false;
    };
    const wheel = (e: WheelEvent) => {
      if (document.pointerLockElement !== canvas) return;
      const p = meP;
      const order = [0, 1, 2].filter((i) => p.slots[i]);
      const at = order.indexOf(p.cur);
      ctl.current.slot = order[(at + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length] as 0 | 1 | 2;
    };
    const lockChange = () => {
      const on = document.pointerLockElement === canvas;
      setLocked(on);
      if (!on) ctl.current.fire = false;
    };
    const noMenu = (e: Event) => e.preventDefault();
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    addEventListener('mousemove', mouseMove);
    canvas.addEventListener('mousedown', mouseDown);
    addEventListener('mouseup', mouseUp);
    addEventListener('wheel', wheel, { passive: true });
    document.addEventListener('pointerlockchange', lockChange);
    canvas.addEventListener('contextmenu', noMenu);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      removeEventListener('mousemove', mouseMove);
      canvas.removeEventListener('mousedown', mouseDown);
      removeEventListener('mouseup', mouseUp);
      removeEventListener('wheel', wheel);
      document.removeEventListener('pointerlockchange', lockChange);
      canvas.removeEventListener('contextmenu', noMenu);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      stopMusic();
      net?.dispose();
      view.dispose();
    };
  }, [match, touch, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear the banner and pick-up note after a while.
  useEffect(() => {
    if (!banner) return;
    const id = setTimeout(() => setBanner(null), banner.kind === 'ko' ? 1400 : 3600);
    return () => clearTimeout(id);
  }, [banner]);
  useEffect(() => {
    if (!toastText) return;
    const id = setTimeout(() => setToastText(null), 1600);
    return () => clearTimeout(id);
  }, [toastText]);
  useEffect(() => {
    const id = setInterval(() => setFeed((f) => f.filter((x) => performance.now() - x.t < 7000)), 1000);
    return () => clearInterval(id);
  }, []);

  const meP = match.players[myId];
  // Online the host has the final say on places (and a squad can still win after you're out), so
  // rewards wait for the end of the match there.
  const place = out?.won ? 1 : meP.place || out?.place || 0;
  const report: RoundReport | null =
    out && (!online || over || out.won)
    ? {
        gameId: 'titans',
        mode: 'battle',
        rank: place,
        players: PLAYERS,
        humans: online?.roster.humans.length ?? 1,
        // Quests: "coins" are loot crates, "quiz" answers are head shots, "finishes" are top-5 places.
        coins: Math.min(30, meP.crates),
        kos: meP.kos,
        quiz: Math.min(6, meP.heads),
        finished: place <= 5,
        score: (PLAYERS + 1 - place) * 10 + meP.kos * 25,
        label: `#${place} · ${meP.kos} KO${meP.kos === 1 ? '' : 's'}`,
      }
    : null;
  const alive = meP.alive && !out;
  const w = hud ? hud.slots[hud.cur] : null;
  const wp = w?.id ? WEAPONS[w.id] : null;

  return (
    <div className={`tt-match ${touch ? 'touch' : 'pc'}`}>
      <canvas ref={canvasRef} className="tt-canvas" />
      {hud && (
        <>
          <div className="tt-top">
            <canvas ref={mapRef} className="tt-map" width={150} height={150} />
            <div className="tt-pills">
              <span className="tt-pill">👤 {hud.alive}</span>
              <span className="tt-pill">⚔️ {hud.kos}</span>
              {hud.dive && (
                <span className={`tt-pill dive ${hud.dive.mine ? 'mine' : ''}`}>
                  {hud.dive.icon} {hud.dive.now ? `dives in ${hud.dive.in}s` : `dive in ${hud.dive.in}s`}
                </span>
              )}
              {hud.kingSinking && <span className="tt-pill dive mine">👑 sinking!</span>}
            </div>
            <button className="tt-pause" onClick={() => setPaused(true)} aria-label="Pause">
              ⏸
            </button>
          </div>
          <div className="tt-feed">
            {feed.map((f) => (
              <div key={f.id} className={`tt-feed-row ${f.mine ? 'mine' : ''}`}>
                {f.ko ? (
                  <>
                    {f.ko.by} <img className="tt-feed-gun" src={gunPic(f.ko.w, true)} alt="" /> {f.ko.p}
                  </>
                ) : (
                  f.text
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {hud && hud.squad.length > 0 && (
        <div className="tt-squadhud">
          {hud.squad.map((q) => (
            <div key={q.id} className={`tt-mate ${q.alive ? '' : 'out'}`}>
              <b>{q.name}</b>
              <i>
                <span className="hp" style={{ width: `${q.hp}%` }} />
                <span className="sh" style={{ width: `${q.shield}%` }} />
              </i>
            </div>
          ))}
        </div>
      )}
      {hud?.phase === 'pick' && <PickDrop match={match} left={hud.pickLeft} chosen={hud.dropOn} onPick={(i) => (match.players[myId].dropOn = i)} />}
      {hud && hud.phase !== 'pick' && alive && (
        <>
          <div ref={crossRef} className={`tt-cross ${ctl.current.zoom && wp?.scope ? 'scope' : ''} ${wp?.id === 'thunder' ? 'wide' : ''}`}>
            <i />
            <i />
            <i />
            <i />
          </div>
          {ctl.current.zoom && wp?.scope && <div className="tt-scope" />}
          <div ref={hitRef} className="tt-hit" />
          <div ref={dmgRef} className="tt-dmg" />
          {(hud.mode === 'drop' || hud.mode === 'glide') && <div className="tt-hint">🪂 {touch ? 'Move the stick' : 'WASD'} to steer to a Titan</div>}
          {hud.mode === 'fly' && <div className="tt-hint">🚀 Wheee!</div>}
          {hud.cannon && <div className="tt-hint cannon">🚀 {touch ? 'Tap JUMP' : 'Press SPACE'} to fire to {hud.cannon}</div>}
          {hud.mode === 'swim' && <div className="tt-hint sea">🌊 The sea hurts! Swim to a Titan</div>}
          {hud.helm === 'driving' && (
            <div className="tt-hint drive">
              <Wheel /> {touch ? 'Push the stick' : 'WASD'} to drive this Titan · {touch ? 'tap ⤒' : 'SPACE'} to jump off
            </div>
          )}
          {hud.helm && (
            <button
              className={`tt-steer ${hud.helm}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                ctl.current.helm = true;
              }}
            >
              <Wheel />
              <span>{hud.helm === 'driving' ? 'Let go' : 'Steer'}</span>
              {!touch && <kbd>F</kbd>}
            </button>
          )}
          {hud.using && <div className="tt-using">{hud.using === 'med' ? '🩹 Healing…' : '🛡️ Shield up…'} {hud.useLeft.toFixed(1)}s</div>}
          {hud.reload > 0 && (
            <div className="tt-reload">
              <i style={{ width: `${hud.reload * 100}%` }} />
              Reloading
            </div>
          )}
          <div className="tt-bottom">
            <div className="tt-bars">
              <div className="tt-bar shield">
                <i style={{ width: `${(hud.shield / MAX_SHIELD) * 100}%` }} />
                <b>🛡️ {Math.ceil(hud.shield)}</b>
              </div>
              <div className={`tt-bar hp ${hud.hp < 30 ? 'low' : ''}`}>
                <i style={{ width: `${(hud.hp / MAX_HP) * 100}%` }} />
                <b>❤️ {Math.ceil(hud.hp)}</b>
              </div>
            </div>
            <div className="tt-slots">
              {hud.slots.map((s, i) => (
                <button
                  key={i}
                  className={`tt-slot ${i === hud.cur ? 'on' : ''} ${s.id ? `tier${WEAPONS[s.id].tier}` : 'empty'}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (s.id) ctl.current.slot = i as 0 | 1 | 2;
                  }}
                >
                  {s.id ? (
                    <>
                      <img className="tt-slot-gun" src={gunPic(s.id, true)} alt="" draggable={false} />
                      <span className="tt-slot-name">{WEAPONS[s.id].name}</span>
                      <span className="tt-ammo">
                        {s.mag}
                        <small>/{isFinite(s.spare) ? s.spare : '∞'}</small>
                      </span>
                    </>
                  ) : (
                    <span className="tt-slot-name">{touch ? 'empty' : `${i + 1}`}</span>
                  )}
                  {!touch && s.id && <kbd>{i + 1}</kbd>}
                </button>
              ))}
            </div>
            <div className="tt-items">
              <button
                className="tt-item"
                disabled={!hud.meds || hud.hp >= MAX_HP}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  ctl.current.use = 'med';
                }}
              >
                🩹<b>{hud.meds}</b>
                {!touch && <kbd>Q</kbd>}
              </button>
              <button
                className="tt-item"
                disabled={!hud.juices || hud.shield >= MAX_SHIELD}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  ctl.current.use = 'juice';
                }}
              >
                🛡️<b>{hud.juices}</b>
                {!touch && <kbd>E</kbd>}
              </button>
            </div>
          </div>
          {touch && <TouchPad ctl={ctl.current} />}
        </>
      )}
      {banner && (
        <div key={banner.id} className={`tt-banner ${banner.kind}`}>
          {banner.text}
        </div>
      )}
      {toastText && (
        <div key={toastText.id} className="tt-toast">
          {toastText.text}
        </div>
      )}
      {!touch && !locked && alive && hud && hud.phase !== 'pick' && !paused && (
        <div className="tt-click" onClick={() => void canvasRef.current?.requestPointerLock?.()}>
          🖱️ Click to play
          <small>WASD move · Mouse aim · Click shoot · Right-click aim · Space jump · R reload · Esc menu</small>
        </div>
      )}
      {paused && !out && (
        <div className="tt-overlay">
          <div className="tt-card">
            <h2>{online ? 'Menu' : 'Paused'}</h2>
            {online && <p className="muted small">The match keeps going for your friends!</p>}
            <button className="tt-play small" onClick={() => setPaused(false)}>
              ▶ Resume
            </button>
            <button className="btn" onClick={onExit}>
              🏳️ Leave match
            </button>
          </div>
        </div>
      )}
      {out && (
        <div className={`tt-overlay ${out.won ? 'won' : ''}`}>
          <div className="tt-card">
            {out.won ? (
              <>
                <div className="tt-crown">👑</div>
                <h1 className="tt-win">{meP.team >= 0 && online ? 'SQUAD CHAMPIONS!' : 'TITAN CHAMPION!'}</h1>
                <p>{meP.team >= 0 && online ? 'Your squad is the last one standing!' : 'You are the last one standing!'}</p>
              </>
            ) : (
              <>
                <h1 className="tt-place">#{place}</h1>
                <p>{out.by ? `Knocked out by ${out.by}` : 'Knocked out by the sea 🌊'}</p>
              </>
            )}
            <div className="tt-stats">
              <span>
                ⚔️ <b>{meP.kos}</b> KOs
              </span>
              <span>
                💥 <b>{Math.round(meP.damage)}</b> damage
              </span>
              <span>
                ⏱️ <b>{Math.max(0, Math.round(match.time - PICK))}s</b>
              </span>
            </div>
            <ReportRewards id={online ? `titans-${online.roster.mid}` : `titans-${seed}`} report={report} />
            {online && !report && <p className="muted small">🎁 Rewards when the match ends</p>}
            <div className="btn-row center">
              {online ? (
                <>
                  {online.party.isHost() && (
                    <button className="tt-play small" onClick={onAgain}>
                      🔁 Play again
                    </button>
                  )}
                  <button className="btn" onClick={onExit}>
                    👥 Back to squad
                  </button>
                </>
              ) : (
                <>
                  <button className="tt-play small" onClick={onAgain}>
                    🔁 Play again
                  </button>
                  <button className="btn" onClick={onExit}>
                    Lobby
                  </button>
                </>
              )}
            </div>
            {online && !online.party.isHost() && <p className="muted small">When the host starts again, you’ll jump straight in.</p>}
            {!out.won && !over && <p className="muted small">Watching the rest of the match…</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- choosing where to drop ---------------- */

function PickDrop({ match, left, chosen, onPick }: { match: Match; left: number; chosen: number; onPick: (i: number) => void }) {
  const S = 300;
  const k = S / (SEA_R * 2);
  return (
    <div className="tt-pick">
      <h2>Choose your Titan!</h2>
      <p>
        Dropping in <b>{left}</b>…
      </p>
      <div className="tt-pick-map" style={{ width: S, height: S }}>
        {match.titans.map((t) => {
          const kd = t.deck.kind;
          return (
            <button
              key={t.i}
              className={`tt-pick-titan ${chosen === t.i ? 'on' : ''}`}
              style={{
                left: S / 2 - t.x * k,
                top: S / 2 - t.z * k,
                width: kd.W * k * 1.6,
                height: kd.L * k * 1.6,
                transform: `translate(-50%, -50%) rotate(${-t.yaw}rad)`,
              }}
              onClick={() => {
                sfx.pop();
                onPick(t.i);
              }}
            >
              <span style={{ transform: `rotate(${t.yaw}rad)` }}>{kd.icon}</span>
            </button>
          );
        })}
      </div>
      <p className="tt-pick-name">
        {KINDS[chosen].icon} {KINDS[chosen].name}
        {KINDS[chosen].king && ' — lots of loot, lots of players!'}
      </p>
    </div>
  );
}

/* ---------------- the little map ---------------- */

function drawMap(c: HTMLCanvasElement | null, m: Match, camYaw: number, myId: number) {
  if (!c) return;
  const g = c.getContext('2d')!;
  const S = c.width;
  const me = m.players[myId];
  const k = S / (SEA_R * 2);
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2);
  g.fillStyle = 'rgba(16,110,150,0.78)';
  g.fill();
  g.strokeStyle = 'rgba(200,120,255,0.9)';
  g.lineWidth = 3;
  g.stroke();
  g.clip();
  // Map is drawn with north (+z) up and +x to the left, like looking down from above with the camera facing +z.
  const X = (x: number) => S / 2 - x * k;
  const Y = (z: number) => S / 2 - z * k;
  const blink = Math.sin(m.time * 8) > 0;
  for (const t of m.titans) {
    if (t.phase === 'gone') continue;
    const kd = t.deck.kind;
    g.save();
    g.translate(X(t.x), Y(t.z));
    g.rotate(-t.yaw);
    g.beginPath();
    g.ellipse(0, 0, t.deck.hx * k, t.deck.hz * k, 0, 0, Math.PI * 2);
    const warn = t.phase !== 'roam';
    g.fillStyle = warn ? (blink ? '#ff4d4d' : '#ffa8a8') : `#${kd.colors.top.toString(16).padStart(6, '0')}`;
    g.globalAlpha = t.phase === 'dive' ? 0.5 : 1;
    g.fill();
    g.strokeStyle = me.on === t.i ? '#ffffff' : 'rgba(0,0,0,0.35)';
    g.lineWidth = me.on === t.i ? 2.5 : 1;
    g.stroke();
    g.restore();
    g.font = '13px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(kd.icon, X(t.x), Y(t.z));
  }
  // Squad mates: green dots.
  for (const q of m.players) {
    if (!q.alive || q.mode === 'wait' || !m.mates(myId, q.id)) continue;
    g.beginPath();
    g.arc(X(q.x), Y(q.z), 4, 0, Math.PI * 2);
    g.fillStyle = '#51cf66';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.fill();
    g.stroke();
  }
  // Me: an arrow pointing where the camera looks.
  if (me.mode !== 'wait') {
    g.save();
    g.translate(X(me.x), Y(me.z));
    g.rotate(-camYaw);
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 5);
    g.lineTo(0, 2);
    g.lineTo(-5, 5);
    g.closePath();
    g.fillStyle = '#ffd43b';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.fill();
    g.stroke();
    g.restore();
  }
  g.restore();
}

/* ---------------- phone controls ---------------- */

/** A ship's steering wheel. */
function Wheel() {
  return (
    <svg className="tt-wheel" viewBox="0 0 48 48" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <circle cx="24" cy="24" r="13" strokeWidth="4" />
        <circle cx="24" cy="24" r="4" strokeWidth="3" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="24" y1="24" x2={24 + Math.sin((a * Math.PI) / 180) * 21} y2={24 - Math.cos((a * Math.PI) / 180) * 21} strokeWidth="3.4" />
        ))}
      </g>
    </svg>
  );
}

function TouchPad({ ctl }: { ctl: Ctl }) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ bx: number; by: number; kx: number; ky: number } | null>(null);
  const looks = useRef(new Map<number, { x: number; y: number }>());
  const R = 56;
  const lookStart = (e: RPointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const lookMove = (e: RPointerEvent) => {
    const l = looks.current.get(e.pointerId);
    if (!l) return;
    ctl.lookX += (e.clientX - l.x) * 0.0062;
    ctl.lookY += (e.clientY - l.y) * 0.0062;
    l.x = e.clientX;
    l.y = e.clientY;
  };
  const lookEnd = (e: RPointerEvent) => looks.current.delete(e.pointerId);
  return (
    <>
      <div
        className="tt-stick-zone"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          setKnob({ bx: e.clientX, by: e.clientY, kx: 0, ky: 0 });
        }}
        onPointerMove={(e) => {
          const s = stick.current;
          if (!s || s.id !== e.pointerId) return;
          let dx = e.clientX - s.x;
          let dy = e.clientY - s.y;
          const d = Math.hypot(dx, dy);
          if (d > R) {
            dx = (dx / d) * R;
            dy = (dy / d) * R;
          }
          ctl.stick.x = dx / R;
          ctl.stick.y = -dy / R;
          setKnob({ bx: s.x, by: s.y, kx: dx, ky: dy });
        }}
        onPointerUp={() => {
          stick.current = null;
          ctl.stick.x = ctl.stick.y = 0;
          setKnob(null);
        }}
        onPointerCancel={() => {
          stick.current = null;
          ctl.stick.x = ctl.stick.y = 0;
          setKnob(null);
        }}
      >
        <div className="tt-stick" style={knob ? { left: knob.bx - R, top: knob.by - R } : undefined}>
          <i style={{ transform: `translate(${knob?.kx ?? 0}px, ${knob?.ky ?? 0}px)` }} />
        </div>
      </div>
      <div className="tt-look-zone" onPointerDown={lookStart} onPointerMove={lookMove} onPointerUp={lookEnd} onPointerCancel={lookEnd} />
      <button
        className="tt-btn fire"
        onPointerDown={(e) => {
          e.stopPropagation();
          ctl.fire = true;
          lookStart(e);
        }}
        onPointerMove={lookMove}
        onPointerUp={(e) => {
          ctl.fire = false;
          lookEnd(e);
        }}
        onPointerCancel={(e) => {
          ctl.fire = false;
          lookEnd(e);
        }}
      >
        <svg className="tt-bullet" viewBox="0 0 24 48" aria-hidden="true">
          <path d="M12 2c4 5 6 10 6 16v4H6v-4c0-6 2-11 6-16z" fill="currentColor" />
          <rect x="5" y="24" width="14" height="18" rx="1.5" fill="currentColor" opacity="0.85" />
          <rect x="4" y="42" width="16" height="4" rx="1" fill="currentColor" />
        </svg>
      </button>
      <button
        className="tt-btn fire2"
        onPointerDown={(e) => {
          e.stopPropagation();
          ctl.fire = true;
        }}
        onPointerUp={() => (ctl.fire = false)}
        onPointerCancel={() => (ctl.fire = false)}
      >
        <svg className="tt-bullet" viewBox="0 0 24 48" aria-hidden="true">
          <path d="M12 2c4 5 6 10 6 16v4H6v-4c0-6 2-11 6-16z" fill="currentColor" />
          <rect x="5" y="24" width="14" height="18" rx="1.5" fill="currentColor" opacity="0.85" />
          <rect x="4" y="42" width="16" height="4" rx="1" fill="currentColor" />
        </svg>
      </button>
      <button
        className="tt-btn jump"
        onPointerDown={(e) => {
          e.stopPropagation();
          ctl.jump = true;
        }}
      >
        ⤒
      </button>
      <button
        className={`tt-btn zoom ${ctl.zoom ? 'on' : ''}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          ctl.zoom = !ctl.zoom;
        }}
      >
        🎯
      </button>
      <button
        className="tt-btn reload"
        onPointerDown={(e) => {
          e.stopPropagation();
          ctl.reload = true;
        }}
      >
        🔄
      </button>
    </>
  );
}

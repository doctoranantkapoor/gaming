import type { Avatar } from '../game/avatar';
import { buildLevel, knockback, lavaHeight, onHill, padUnder, punchHits, touching, type Level, type StepEvent } from '../game/engine';
import { Bot, isBot, makeBotProfiles, type BotView, type Target } from '../game/bots';
import { cleanChat } from '../game/chatFilter';
import { blocked } from './blocked';
import { NavGraph } from '../game/nav';
import { boardScore, type RoundReport } from '../game/progress';
import { MAX_STORY_BEATS, PAD_LETTERS, STORY_BEAT_MS, cellCoords, type GameDef, type GameMode } from '../game/types';
import type { PresenceEntry, Profile, RealtimeChannel } from '../backend/types';
import { uid } from '../backend/local';

/**
 * One game server ("room"). Everyone runs their own player's physics locally
 * and broadcasts their position. The host (one of the players) is the referee
 * for anything that must be fair: coins, tags, punches, quiz answers and
 * results. If the host leaves, the next player takes over automatically.
 */

export const COUNTDOWN_MS = 3000;
export const REVEAL_MS = 3500;
export const TAG_COOLDOWN_MS = 1500;
export const PUNCH_DAMAGE = 14;
export const MAX_HP = 100;
export const HOST_GRACE_MS = 1500;
/** Quick reactions players can pop over their head (keys 1-8). */
export const EMOTES = ['👋', '😂', '😎', '😡', '😭', '👍', '❤️', 'GG'] as const;
const EMOTE_GAP_MS = 1200;

export interface RoomPlayer {
  pid: string;
  userId: string;
  name: string;
  avatar: Avatar;
  joinedAt: number;
  host: boolean;
  plus?: boolean;
}

export type RoomStatus = 'lobby' | 'playing' | 'results';

export interface ChatMsg {
  id: string;
  pid: string;
  /** Account of the sender (to hide players you blocked). */
  uid?: string;
  name: string;
  text: string;
  at: number;
  system?: boolean;
}

export interface RosterEntry {
  userId: string;
  name: string;
  avatar: Avatar;
  plus?: boolean;
}

export interface Round {
  id: string;
  game: GameDef;
  participants: string[];
  roster: Record<string, RosterEntry>;
  spawnOf: Record<string, number>;
  /** Story intro + 3-2-1 countdown. */
  countdownMs: number;
  /** How much of countdownMs is the story intro. */
  storyMs: number;
  durationMs: number;
  /** Local clock (Date.now) when the countdown began on this device. */
  startLocal: number;
  coinsTaken: Record<number, string>;
  coins: Record<string, number>;
  /** KOs in Battle, right answers in Quiz. */
  scores: Record<string, number>;
  finished: { pid: string; ms: number }[];
  itPid: string | null;
  itTime: Record<string, number>;
  itSinceLocal: number;
  lastTagLocal: number;
  hp: Record<string, number>;
  /** Lives left (only when the game has a lives rule). */
  lives: Record<string, number>;
  /** Players who lost all their lives, in the order they went out. */
  out: string[];
  /** King of the Hill: milliseconds each player has spent on the hill. */
  hillMs: Record<string, number>;
  qIndex: number;
  qPhase: 'wait' | 'ask' | 'reveal';
  qPhaseLocal: number;
  lastReveal: { index: number; correct: string; right: string[] } | null;
}

export interface ResultRow {
  pid: string;
  userId: string;
  name: string;
  avatar: Avatar;
  value: string;
  rank: number;
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'coin'; idx: number; pid: string }
  | { type: 'finish'; pid: string; ms: number }
  | { type: 'tag'; from: string; to: string }
  | { type: 'hit'; from: string; to: string; dx: number; dz: number; hp: number }
  | { type: 'ko'; pid: string; by: string | null }
  | { type: 'life'; pid: string; lives: number; out: boolean }
  | { type: 'question'; index: number }
  | { type: 'reveal'; index: number; correct: string; right: string[] }
  | { type: 'emote'; pid: string; emote: string }
  | { type: 'end' };

export interface RemotePlayer {
  pid: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  attack: boolean;
  stun: boolean;
  glow: boolean;
  at: number;
  // smoothed position for drawing
  dx: number;
  dy: number;
  dz: number;
  dyaw: number;
}

export interface RoomInfo {
  code: string;
  title: string;
  mode: GameMode;
  gameId: string;
  players: number;
  isPublic: boolean;
  status: RoomStatus;
}

export interface RoomSnapshot {
  code: string;
  me: RoomPlayer;
  players: RoomPlayer[];
  hostPid: string | null;
  isHost: boolean;
  status: RoomStatus;
  game: GameDef | null;
  isPublic: boolean;
  chat: ChatMsg[];
  round: Round | null;
  results: ResultRow[] | null;
  hasState: boolean;
  /** How many computer players the host adds when the room is small. */
  bots: number;
  v: number;
}

type SerializedRound = Omit<Round, 'startLocal' | 'itSinceLocal' | 'lastTagLocal' | 'qPhaseLocal'> & {
  startAgo: number;
  itSinceAgo: number;
  lastTagAgo: number;
  qPhaseAgo: number;
};

function serialize(r: Round, now: number): SerializedRound {
  const { startLocal, itSinceLocal, lastTagLocal, qPhaseLocal, ...rest } = r;
  return { ...rest, startAgo: now - startLocal, itSinceAgo: now - itSinceLocal, lastTagAgo: now - lastTagLocal, qPhaseAgo: now - qPhaseLocal };
}

function deserialize(s: SerializedRound, now: number): Round {
  const { startAgo, itSinceAgo, lastTagAgo, qPhaseAgo, ...rest } = s;
  return { ...rest, startLocal: now - startAgo, itSinceLocal: now - itSinceAgo, lastTagLocal: now - lastTagAgo, qPhaseLocal: now - qPhaseAgo };
}

export function roundDuration(game: GameDef): number {
  if (game.mode === 'quiz') return game.questions.length * (game.questionTime * 1000 + REVEAL_MS) + 1000;
  return game.timeLimit * 1000;
}

/** Final standings for a round. Pure, so it is easy to test. */
export function computeResults(r: Round, now: number): ResultRow[] {
  const mode = r.game.mode;
  type Row = { pid: string; key: number; value: string };
  const rows: Row[] = r.participants.map((pid) => {
    switch (mode) {
      case 'race': {
        const i = r.finished.findIndex((f) => f.pid === pid);
        return i >= 0
          ? { pid, key: i, value: `${(r.finished[i].ms / 1000).toFixed(1)}s` }
          : { pid, key: 1e9, value: 'Did not finish' };
      }
      case 'coins': {
        const n = r.coins[pid] ?? 0;
        return { pid, key: -n, value: `${n} coin${n === 1 ? '' : 's'}` };
      }
      case 'tag': {
        const ms = (r.itTime[pid] ?? 0) + (r.itPid === pid ? Math.max(0, now - r.itSinceLocal) : 0);
        return { pid, key: ms, value: `${(ms / 1000).toFixed(1)}s as IT` };
      }
      case 'battle': {
        const n = r.scores[pid] ?? 0;
        return { pid, key: -n, value: `${n} KO${n === 1 ? '' : 's'}` };
      }
      case 'quiz': {
        const n = r.scores[pid] ?? 0;
        return { pid, key: -n, value: `${n}/${r.game.questions.length} right` };
      }
      case 'hill': {
        const ms = r.hillMs?.[pid] ?? 0;
        return { pid, key: -ms, value: `${(ms / 1000).toFixed(1)}s on the hill` };
      }
      case 'survival':
      default: {
        const i = (r.out ?? []).indexOf(pid);
        if (i < 0) {
          const left = r.lives?.[pid] ?? 0;
          return { pid, key: -(1000 + left), value: left > 1 ? `Survived with ${left} lives` : 'Survived!' };
        }
        return { pid, key: -i, value: `Out (${r.participants.length - i}${['th', 'st', 'nd', 'rd'][r.participants.length - i] ?? 'th'})` };
      }
    }
  });
  rows.sort((a, b) => a.key - b.key);
  let rank = 0;
  return rows.map((row, i) => {
    if (i === 0 || row.key !== rows[i - 1].key) rank = i + 1;
    const who = r.roster[row.pid];
    return { pid: row.pid, userId: who?.userId ?? '', name: who?.name ?? '?', avatar: who!.avatar, value: row.value, rank };
  });
}

/** What one player did this round, for XP, quests and the game's leaderboard. */
export function roundReport(r: Round, results: ResultRow[], pid: string): RoundReport | null {
  const mine = results.find((x) => x.pid === pid);
  if (!mine || !r.participants.includes(pid)) return null;
  const mode = r.game.mode;
  const scores = r.scores[pid] ?? 0;
  const fin = r.finished.find((f) => f.pid === pid);
  const coins = r.coins[pid] ?? 0;
  const kos = mode === 'quiz' ? 0 : scores;
  const quiz = mode === 'quiz' ? scores : 0;
  const best = boardScore(mode, { coins, kos, quiz, finishMs: fin ? fin.ms : null, hillMs: r.hillMs?.[pid] ?? 0, questions: r.game.questions.length });
  return {
    gameId: r.game.id,
    mode,
    rank: mine.rank,
    players: r.participants.length,
    humans: r.participants.filter((p) => !isBot(p)).length,
    coins,
    kos,
    quiz,
    finished: !!fin,
    score: best?.score ?? null,
    label: best?.label ?? null,
  };
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export interface RoomOptions {
  code: string;
  me: Profile;
  channel: RealtimeChannel;
  /** Set when creating a room: you become its host with this game. */
  game?: GameDef | null;
  isPublic?: boolean;
  onHostStart?: (game: GameDef) => void;
  onRoomInfo?: (info: RoomInfo | null) => void;
  /** Override the 3-2-1 countdown (tests, quick practice). */
  countdownMs?: number;
  /** Fill the round with computer players up to this many opponents (the host runs them). */
  bots?: number;
}

const BOT_STEP = 1 / 60;
const BOT_POS_HZ = 10;

export class RoomClient {
  readonly pid = uid(8);
  readonly code: string;
  readonly joinedAt = Date.now();
  private ch: RealtimeChannel;
  private claimHost: boolean;
  private status: RoomStatus = 'lobby';
  private game: GameDef | null;
  private isPublic: boolean;
  private chat: ChatMsg[] = [];
  round: Round | null = null;
  level: Level | null = null;
  private coinSet = new Set<number>();
  private results: ResultRow[] | null = null;
  private hasState: boolean;
  private answers: Record<string, string> = {};
  private lastPunch: Record<string, number> = {};
  private lastHitBy: Record<string, { pid: string; at: number }> = {};
  private lastHill: Record<string, number> = {};
  readonly remotes = new Map<string, RemotePlayer>();
  private listeners = new Set<() => void>();
  private gameListeners = new Set<(e: GameEvent) => void>();
  private offs: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastStateSent = 0;
  private lastHello = 0;
  private knownPids = new Map<string, string>();
  private snap: RoomSnapshot;
  private v = 0;
  private destroyed = false;
  private lastInfoJson = '';
  private bots = new Map<string, Bot>();
  private nav: NavGraph | null = null;
  private botAcc = 0;
  private botPosSent = 0;
  private lastEmote: Record<string, number> = {};

  constructor(private opts: RoomOptions) {
    this.code = opts.code;
    this.ch = opts.channel;
    this.game = opts.game ?? null;
    this.claimHost = !!opts.game;
    this.hasState = !!opts.game;
    this.isPublic = opts.isPublic ?? true;
    this.snap = this.buildSnapshot();
  }

  /* ---------------- lifecycle ---------------- */

  async start() {
    const on = (ev: string, fn: (p: any) => void) => this.offs.push(this.ch.on(ev, (p) => !this.destroyed && fn(p)));
    on('hello', () => this.isHost() && this.broadcastState());
    on('state', (p) => this.onState(p));
    // Clean what arrives too, so nobody can skip the filter.
    on('chat', (m: ChatMsg) => m && typeof m.text === 'string' && !this.isBlockedPid(m.pid, m.uid) && this.pushChat({ ...m, text: cleanChat(m.text) }));
    on('pos', (p) => this.onPos(p));
    on('bots', (list) => Array.isArray(list) && list.forEach((p) => isBot(String(p?.pid)) && this.onPos(p)));
    on('req', (p) => this.isHost() && this.handleReq(p.pid, p.kind, p.data));
    on('start', (p) => this.applyStart(deserialize(p.round, Date.now())));
    on('coin', (p) => this.applyCoin(p.idx, p.pid));
    on('finish', (p) => this.applyFinish(p.pid, p.ms));
    on('tag', (p) => this.applyTag(p.from, p.to));
    on('hit', (p) => this.applyHit(p.from, p.to, p.dx, p.dz, p.hp));
    on('ko', (p) => this.applyKo(p.pid, p.by, p.scores));
    on('emote', (p) => !this.isBlockedPid(p?.pid) && this.applyEmote(p?.pid, p?.e));
    on('life', (p) => this.applyLife(p.pid, p.lives));
    on('hill', (p) => this.applyHill(p.pid, p.ms));
    on('q', (p) => this.applyQuestion(p));
    on('end', (p) => this.applyEnd(p.results));
    this.offs.push(this.ch.onPresence(() => this.onPresence()));
    await this.ch.subscribe();
    this.ch.track(this.presenceState());
    this.ch.send('hello', { pid: this.pid });
    this.lastHello = Date.now();
    this.timer = setInterval(() => this.tick(), 100);
    this.update();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.bots.clear();
    if (this.timer) clearInterval(this.timer);
    this.offs.forEach((off) => off());
    this.ch.leave();
    this.opts.onRoomInfo?.(null);
    this.listeners.clear();
    this.gameListeners.clear();
  }

  /* ---------------- React-friendly state ---------------- */

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  getSnapshot = () => this.snap;

  /** Pop a quick reaction over your character (everyone in the round sees it). */
  sendEmote(emote: string): boolean {
    if (!this.round || !this.applyEmote(this.pid, emote)) return false;
    this.bcast('emote', { pid: this.pid, e: emote });
    return true;
  }

  private applyEmote(pid: unknown, emote: unknown): boolean {
    if (typeof pid !== 'string' || typeof emote !== 'string' || !(EMOTES as readonly string[]).includes(emote)) return false;
    const r = this.round;
    if (!r || !r.participants.includes(pid)) return false;
    const now = Date.now();
    if (now - (this.lastEmote[pid] ?? 0) < EMOTE_GAP_MS) return false;
    this.lastEmote[pid] = now;
    this.emitGame({ type: 'emote', pid, emote });
    return true;
  }

  /** Computer players sometimes react, like real players do. */
  private botEmote(pid: string, chance: number, pick: readonly string[]) {
    if (Math.random() > chance) return;
    const e = pick[Math.floor(Math.random() * pick.length)];
    setTimeout(() => {
      if (this.destroyed || !this.round?.participants.includes(pid)) return;
      if (this.applyEmote(pid, e)) this.bcast('emote', { pid, e });
    }, 300 + Math.random() * 700);
  }

  onGameEvent(cb: (e: GameEvent) => void) {
    this.gameListeners.add(cb);
    return () => this.gameListeners.delete(cb);
  }

  private emitGame(e: GameEvent) {
    this.gameListeners.forEach((cb) => cb(e));
  }

  private update() {
    if (this.destroyed) return;
    this.v++;
    this.snap = this.buildSnapshot();
    this.listeners.forEach((cb) => cb());
    this.reportInfo();
  }

  private buildSnapshot(): RoomSnapshot {
    const players = this.players();
    const hostPid = this.hostPid(players);
    const me = players.find((p) => p.pid === this.pid) ?? (this.presenceState() as unknown as RoomPlayer);
    return {
      code: this.code,
      me,
      players,
      hostPid,
      isHost: hostPid === this.pid,
      status: this.status,
      game: this.game,
      isPublic: this.isPublic,
      chat: this.chat,
      round: this.round,
      results: this.results,
      hasState: this.hasState,
      bots: this.opts.bots ?? 0,
      v: this.v,
    };
  }

  private reportInfo() {
    if (!this.opts.onRoomInfo) return;
    const info: RoomInfo | null =
      this.isHost() && this.game
        ? {
            code: this.code,
            title: this.game.title,
            mode: this.game.mode,
            gameId: this.game.id,
            players: this.snap.players.length,
            isPublic: this.isPublic,
            status: this.status,
          }
        : null;
    const json = JSON.stringify(info);
    if (json !== this.lastInfoJson) {
      this.lastInfoJson = json;
      this.opts.onRoomInfo(info);
    }
  }

  /* ---------------- presence & host ---------------- */

  private presenceState() {
    const me = this.opts.me;
    return { pid: this.pid, userId: me.id, name: me.name, avatar: me.avatar, joinedAt: this.joinedAt, host: this.claimHost, plus: !!me.plusUntil && me.plusUntil > Date.now() };
  }

  /** The account behind a player in this room (bots have none). */
  userIdOf(pid: string): string | null {
    return this.round?.roster[pid]?.userId ?? this.players().find((p) => p.pid === pid)?.userId ?? null;
  }

  /** Someone you blocked: their chat and emotes are hidden from you. */
  private isBlockedPid(pid: unknown, userId?: unknown): boolean {
    if (typeof userId === 'string' && blocked.has(userId)) return true;
    return typeof pid === 'string' && blocked.has(this.userIdOf(pid));
  }

  players(): RoomPlayer[] {
    const seen = new Map<string, RoomPlayer>();
    for (const e of this.ch.presence() as unknown as PresenceEntry<RoomPlayer>[]) if (e.state?.pid) seen.set(e.state.pid, e.state);
    return [...seen.values()].sort((a, b) => a.joinedAt - b.joinedAt || a.pid.localeCompare(b.pid));
  }

  private hostPid(players = this.players()): string | null {
    const claimers = players.filter((p) => p.host);
    return claimers.length ? claimers[0].pid : null;
  }

  isHost(): boolean {
    return this.hostPid() === this.pid;
  }

  private onPresence() {
    const players = this.players();
    const present = new Set(players.map((p) => p.pid));
    for (const p of players)
      if (!this.knownPids.has(p.pid)) {
        this.knownPids.set(p.pid, p.name);
        if (p.pid !== this.pid && this.knownPids.size > 1) this.systemChat(`${p.name} joined`);
      }
    for (const [pid, name] of [...this.knownPids])
      if (!present.has(pid)) {
        this.knownPids.delete(pid);
        this.remotes.delete(pid);
        this.systemChat(`${name} left`);
      }
    const wasHost = this.snap.isHost;
    this.update();
    if (!wasHost && this.snap.isHost) this.broadcastState();
  }

  private setClaim(claim: boolean) {
    if (this.claimHost === claim) return;
    this.claimHost = claim;
    this.ch.track(this.presenceState());
  }

  /* ---------------- networking ---------------- */

  private bcast(event: string, payload: unknown) {
    this.ch.send(event, payload);
  }

  private broadcastState() {
    if (!this.isHost()) return;
    const now = Date.now();
    this.lastStateSent = now;
    this.bcast('state', {
      from: this.pid,
      status: this.status,
      game: this.game,
      isPublic: this.isPublic,
      round: this.round ? serialize(this.round, now) : null,
      results: this.results,
    });
  }

  private onState(p: { from: string; status: RoomStatus; game: GameDef | null; isPublic: boolean; round: SerializedRound | null; results: ResultRow[] | null }) {
    const host = this.hostPid();
    if (host && p.from !== host) return;
    if (p.from === this.pid) return;
    if (this.claimHost) this.setClaim(false); // someone else is already host
    const now = Date.now();
    this.status = p.status;
    this.game = p.game;
    this.isPublic = p.isPublic;
    this.results = p.results;
    if (p.round) {
      const incoming = deserialize(p.round, now);
      if (this.round && this.round.id === incoming.id) {
        // Same round: take the referee's scores but keep our own clock.
        Object.assign(this.round, {
          coinsTaken: incoming.coinsTaken,
          coins: incoming.coins,
          scores: incoming.scores,
          finished: incoming.finished,
          itPid: incoming.itPid,
          itTime: incoming.itTime,
          hp: incoming.hp,
          lives: incoming.lives,
          out: incoming.out,
          hillMs: incoming.hillMs,
          qIndex: incoming.qIndex,
          qPhase: incoming.qPhase,
          lastReveal: incoming.lastReveal,
        });
      } else {
        this.round = incoming;
        this.level = buildLevel(incoming.game);
        this.coinSet = new Set(this.level.coins);
      }
    } else {
      this.round = null;
    }
    this.hasState = true;
    this.update();
  }

  private onPos(p: { pid: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; a: number; s: number; g?: number }) {
    if (p.pid === this.pid) return;
    let r = this.remotes.get(p.pid);
    if (!r) {
      r = { ...p, attack: false, stun: false, glow: false, at: 0, dx: p.x, dy: p.y, dz: p.z, dyaw: p.yaw };
      this.remotes.set(p.pid, r);
    }
    Object.assign(r, { x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, attack: !!p.a, stun: !!p.s, glow: !!p.g, at: performance.now() });
  }

  /** Smooth remote players toward their latest known positions. Call once per frame. */
  updateRemotes(dt: number) {
    const now = performance.now();
    const k = 1 - Math.exp(-dt * 14);
    for (const r of this.remotes.values()) {
      const age = Math.min(0.2, (now - r.at) / 1000);
      const tx = r.x + r.vx * age;
      const ty = r.y + r.vy * age * 0.5;
      const tz = r.z + r.vz * age;
      if (Math.hypot(tx - r.dx, ty - r.dy, tz - r.dz) > 4) {
        r.dx = tx;
        r.dy = ty;
        r.dz = tz;
      } else {
        r.dx += (tx - r.dx) * k;
        r.dy += (ty - r.dy) * k;
        r.dz += (tz - r.dz) * k;
      }
      let d = r.yaw - r.dyaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      r.dyaw += d * k;
    }
  }

  sendPos(b: { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; attackTime: number; stun: number }, glow = false) {
    const f = (n: number) => Math.round(n * 1000) / 1000;
    this.bcast('pos', {
      pid: this.pid,
      x: f(b.x),
      y: f(b.y),
      z: f(b.z),
      vx: f(b.vx),
      vy: f(b.vy),
      vz: f(b.vz),
      yaw: f(b.yaw),
      a: b.attackTime > 0 ? 1 : 0,
      s: b.stun > 0 ? 1 : 0,
      ...(glow ? { g: 1 } : {}),
    });
  }

  /* ---------------- chat ---------------- */

  sendChat(text: string) {
    const t = cleanChat(text.trim()).slice(0, 200);
    if (!t) return;
    const msg: ChatMsg = { id: uid(8), pid: this.pid, uid: this.opts.me.id, name: this.opts.me.name, text: t, at: Date.now() };
    this.pushChat(msg);
    this.bcast('chat', msg);
  }

  private systemChat(text: string) {
    this.pushChat({ id: uid(8), pid: '', name: '', text, at: Date.now(), system: true }, false);
  }

  private pushChat(m: ChatMsg, notify = true) {
    if (this.chat.some((c) => c.id === m.id)) return;
    this.chat = [...this.chat, m].slice(-80);
    if (notify) this.update();
  }

  /* ---------------- host controls ---------------- */

  /** Become host of an empty room (or one whose host vanished). */
  takeHost(game: GameDef) {
    this.setClaim(true);
    this.game = game;
    this.status = 'lobby';
    this.hasState = true;
    this.update();
    this.broadcastState();
  }

  setGame(game: GameDef) {
    if (!this.isHost()) return;
    this.game = game;
    this.status = 'lobby';
    this.round = null;
    this.results = null;
    this.clearBots();
    this.update();
    this.broadcastState();
  }

  /** Host setting: fill small rounds with up to this many computer players (0 = off). */
  setBots(n: number) {
    this.opts.bots = Math.max(0, Math.min(7, n));
    this.update();
  }

  setPublic(isPublic: boolean) {
    if (!this.isHost()) return;
    this.isPublic = isPublic;
    this.update();
    this.broadcastState();
  }

  startRound() {
    if (!this.isHost() || !this.game) return;
    const game = this.game;
    const players = this.players();
    const level = buildLevel(game);
    const spawnOrder = shuffle(level.spawns.map((_s, i) => i));
    const now = Date.now();
    const storyMs = this.opts.countdownMs !== undefined ? 0 : Math.min(game.story?.length ?? 0, MAX_STORY_BEATS) * STORY_BEAT_MS;
    const countdown = (this.opts.countdownMs ?? COUNTDOWN_MS) + storyMs;
    const botProfiles = makeBotProfiles(Math.max(0, Math.min(7, (this.opts.bots ?? 0) - (players.length - 1))));
    const participants = [...players.map((p) => p.pid), ...botProfiles.map((b) => b.pid)];
    const round: Round = {
      id: uid(8),
      game,
      participants,
      roster: Object.fromEntries([
        ...players.map((p) => [p.pid, { userId: p.userId, name: p.name, avatar: p.avatar, plus: !!p.plus }] as const),
        ...botProfiles.map((b) => [b.pid, { userId: b.pid, name: b.name, avatar: b.avatar }] as const),
      ]),
      spawnOf: Object.fromEntries(participants.map((pid, i) => [pid, spawnOrder.length ? spawnOrder[i % spawnOrder.length] : 0])),
      countdownMs: countdown,
      storyMs,
      durationMs: roundDuration(game),
      startLocal: now,
      coinsTaken: {},
      coins: {},
      scores: {},
      finished: [],
      itPid: game.mode === 'tag' ? participants[Math.floor(Math.random() * participants.length)] : null,
      itTime: {},
      itSinceLocal: now + countdown,
      lastTagLocal: now,
      hp: Object.fromEntries(participants.map((pid) => [pid, MAX_HP])),
      lives: game.rules?.lives ? Object.fromEntries(participants.map((pid) => [pid, game.rules.lives])) : {},
      out: [],
      hillMs: {},
      qIndex: -1,
      qPhase: 'wait',
      qPhaseLocal: now,
      lastReveal: null,
    };
    this.answers = {};
    this.lastHitBy = {};
    this.bcast('start', { round: serialize(round, now) });
    this.applyStart(round);
    if (botProfiles.length && this.level) {
      const level = this.level;
      this.nav = new NavGraph(game, level);
      for (const b of botProfiles) this.bots.set(b.pid, new Bot(b.pid, 0.55 + Math.random() * 0.4, level, round.spawnOf[b.pid] ?? 0));
      this.writeBotRemotes();
    }
    this.opts.onHostStart?.(game);
  }

  backToLobby() {
    if (!this.isHost()) return;
    this.clearBots();
    this.status = 'lobby';
    this.round = null;
    this.results = null;
    this.update();
    this.broadcastState();
  }

  /* ---------------- player → referee requests ---------------- */

  request(kind: 'coin' | 'finish' | 'tag' | 'hit' | 'selfko' | 'died' | 'answer' | 'hilltick', data: Record<string, unknown>) {
    if (this.isHost()) this.handleReq(this.pid, kind, data);
    else this.bcast('req', { pid: this.pid, kind, data });
  }

  private handleReq(pid: string, kind: string, data: any) {
    const r = this.round;
    if (!r || this.status !== 'playing' || !r.participants.includes(pid) || r.out.includes(pid)) return;
    const now = Date.now();
    if (now < r.startLocal + r.countdownMs) return;
    const mode = r.game.mode;
    const pvp = mode === 'battle' || !!r.game.rules?.pvp;
    switch (kind) {
      case 'coin': {
        const idx = Number(data.idx);
        if (!this.coinSet.has(idx) || r.coinsTaken[idx] !== undefined) return;
        this.bcast('coin', { idx, pid });
        this.applyCoin(idx, pid);
        break;
      }
      case 'finish': {
        if (mode !== 'race' || r.finished.some((f) => f.pid === pid)) return;
        const ms = Math.max(0, Math.min(Number(data.ms) || 0, r.durationMs));
        this.bcast('finish', { pid, ms });
        this.applyFinish(pid, ms);
        break;
      }
      case 'tag': {
        const to = String(data.to);
        if (mode !== 'tag' || r.itPid !== pid || to === pid || !r.participants.includes(to)) return;
        if (now - r.lastTagLocal < TAG_COOLDOWN_MS) return;
        this.bcast('tag', { from: pid, to });
        this.applyTag(pid, to);
        break;
      }
      case 'hit': {
        const to = String(data.to);
        if (!pvp || to === pid || !r.participants.includes(to) || r.out.includes(to)) return;
        if (now - (this.lastPunch[pid] ?? 0) < 250) return;
        this.lastPunch[pid] = now;
        const hp = Math.max(0, (r.hp[to] ?? MAX_HP) - PUNCH_DAMAGE);
        this.lastHitBy[to] = { pid, at: now };
        const dx = Number(data.dx) || 0;
        const dz = Number(data.dz) || 0;
        this.bcast('hit', { from: pid, to, dx, dz, hp });
        this.applyHit(pid, to, dx, dz, hp);
        if (hp <= 0) this.knockOut(to, pid);
        break;
      }
      case 'selfko':
      case 'died': {
        const last = this.lastHitBy[pid];
        const by = last && now - last.at < 5000 ? last.pid : null;
        if (mode === 'battle' || (pvp && by)) this.knockOut(pid, by);
        else this.loseLife(pid);
        break;
      }
      case 'hilltick': {
        if (mode !== 'hill' || now - (this.lastHill[pid] ?? 0) < 400) return;
        this.lastHill[pid] = now;
        const ms = (r.hillMs[pid] ?? 0) + 500;
        this.bcast('hill', { pid, ms });
        this.applyHill(pid, ms);
        break;
      }
      case 'answer': {
        if (mode !== 'quiz' || r.qPhase !== 'ask') return;
        const letter = typeof data.letter === 'string' && (PAD_LETTERS as readonly string[]).includes(data.letter) ? data.letter : null;
        if (letter) this.answers[pid] = letter;
        else delete this.answers[pid];
        break;
      }
    }
  }

  private knockOut(pid: string, by: string | null) {
    const r = this.round!;
    const scores = { ...r.scores };
    if (by) scores[by] = (scores[by] ?? 0) + 1;
    delete this.lastHitBy[pid];
    this.bcast('ko', { pid, by, scores });
    this.applyKo(pid, by, scores);
    this.loseLife(pid);
    if (by && isBot(by)) this.botEmote(by, 0.35, ['😂', '😎', 'GG']);
    if (isBot(pid)) this.botEmote(pid, 0.25, ['😡', '😭']);
  }

  /** Only matters when the game has lives: count down, and put the player out at zero. */
  private loseLife(pid: string) {
    const r = this.round!;
    if (!r.game.rules?.lives || r.out.includes(pid)) return;
    const lives = Math.max(0, (r.lives[pid] ?? r.game.rules.lives) - 1);
    this.bcast('life', { pid, lives });
    this.applyLife(pid, lives);
  }

  /* ---------------- computer players (host only) ---------------- */

  private clearBots() {
    this.bots.clear();
    this.nav = null;
    this.botAcc = 0;
    for (const pid of [...this.remotes.keys()]) if (isBot(pid)) this.remotes.delete(pid);
  }

  /**
   * Move the computer players. The host calls this every frame with its own player's
   * position (or null while it has none) and the current wind.
   */
  stepBots(dt: number, me: { x: number; y: number; z: number } | null, wind: { x: number; z: number }) {
    const r = this.round, level = this.level, nav = this.nav;
    if (!this.bots.size || !r || !level || !nav || !this.snap.isHost) return;
    const now = performance.now();
    const elapsed = Date.now() - r.startLocal - r.countdownMs;
    if (this.status === 'playing' && elapsed >= 0) {
      const g = r.game;
      const tuning = { speed: g.speed, jump: g.jump, gravity: g.gravity, windX: wind.x, windZ: wind.z };
      const lavaY = g.rules?.lava ? lavaHeight(level, elapsed / r.durationMs) : null;
      const coinsLeft = g.mode === 'coins' ? level.coins.filter((i) => r.coinsTaken[i] === undefined) : [];
      this.botAcc = Math.min(this.botAcc + dt, 0.1);
      while (this.botAcc >= BOT_STEP) {
        this.botAcc -= BOT_STEP;
        for (const bot of this.bots.values()) {
          if (bot.out || now < bot.deadUntil || r.out.includes(bot.pid)) continue;
          const others = this.targetsFor(bot.pid, me);
          const view: BotView = { game: g, level, nav, now, itPid: r.itPid, coinsLeft, qPhase: r.qPhase, qIndex: r.qIndex, lavaY, others };
          this.botEvents(bot, bot.step(view, tuning, BOT_STEP), others, elapsed, lavaY);
          if (this.round !== r || this.status !== 'playing') return;
        }
      }
      for (const bot of this.bots.values()) {
        if (bot.out || now < bot.deadUntil) continue;
        const b = bot.body;
        if (lavaY !== null && b.y < lavaY - 0.2) {
          this.handleReq(bot.pid, 'died', {});
          bot.respawn(level, r.spawnOf[bot.pid] ?? 0, lavaY);
        }
        if (g.mode === 'hill' && onHill(level, b) && now - bot.lastHill > 500) {
          bot.lastHill = now;
          this.handleReq(bot.pid, 'hilltick', {});
        }
        if (g.mode === 'quiz' && r.qPhase === 'ask' && now - bot.lastAnswer > 400) {
          bot.lastAnswer = now;
          this.handleReq(bot.pid, 'answer', { letter: padUnder(level, b) });
        }
        if (g.mode === 'tag' && r.itPid === bot.pid && now > bot.frozenUntil) {
          const hit = this.targetsFor(bot.pid, me).find((t) => touching(b, t));
          if (hit) this.handleReq(bot.pid, 'tag', { to: hit.pid });
        }
        if (this.round !== r || this.status !== 'playing') return;
      }
    }
    this.writeBotRemotes();
    // Everyone else sees the bots too: one small message carries all of them.
    if (this.snap.players.length > 1 && now - this.botPosSent > 1000 / BOT_POS_HZ) {
      this.botPosSent = now;
      const f = (n: number) => Math.round(n * 1000) / 1000;
      const list = [...this.bots.values()]
        .filter((bot) => !bot.out)
        .map(({ pid, body: b }) => ({ pid, x: f(b.x), y: f(b.y), z: f(b.z), vx: f(b.vx), vy: f(b.vy), vz: f(b.vz), yaw: f(b.yaw), a: b.attackTime > 0 ? 1 : 0, s: b.stun > 0 ? 1 : 0 }));
      if (list.length) this.bcast('bots', list);
    }
  }

  /** Everyone a computer player can see: you, other real players and the other bots. */
  private targetsFor(pid: string, me: { x: number; y: number; z: number } | null): Target[] {
    const r = this.round!;
    const list: Target[] = [];
    const alive = (p: string) => r.participants.includes(p) && !r.out.includes(p) && !(r.game.mode === 'race' && r.finished.some((f) => f.pid === p));
    if (me && alive(this.pid)) list.push({ pid: this.pid, x: me.x, y: me.y, z: me.z });
    for (const [p, rem] of this.remotes) if (p !== pid && !isBot(p) && alive(p)) list.push({ pid: p, x: rem.dx, y: rem.dy, z: rem.dz });
    const now = performance.now();
    for (const [p, bot] of this.bots) if (p !== pid && !bot.out && now >= bot.deadUntil && alive(p)) list.push({ pid: p, x: bot.body.x, y: bot.body.y, z: bot.body.z });
    return list;
  }

  private botEvents(bot: Bot, events: StepEvent[], others: Target[], elapsed: number, lavaY: number | null) {
    const r = this.round!;
    const level = this.level!;
    const g = r.game;
    const pvp = g.mode === 'battle' || !!g.rules?.pvp;
    for (const ev of events) {
      switch (ev.type) {
        case 'coin':
          if (r.coinsTaken[ev.idx] === undefined) this.handleReq(bot.pid, 'coin', { idx: ev.idx });
          break;
        case 'checkpoint': {
          const [x, y, z] = cellCoords(g, ev.idx);
          bot.respawnCell = { x, y, z };
          break;
        }
        case 'kill':
        case 'fell':
          if (g.mode === 'battle' || g.rules?.lives || g.rules?.pvp) this.handleReq(bot.pid, 'died', {});
          bot.respawn(level, r.spawnOf[bot.pid] ?? 0, lavaY);
          break;
        case 'flag':
          if (g.mode === 'race' && !bot.finished) {
            bot.finished = true;
            this.handleReq(bot.pid, 'finish', { ms: elapsed });
            this.botEmote(bot.pid, 0.5, ['😎', '👋', 'GG']);
          }
          break;
        case 'attack':
          if (pvp)
            for (const t of others)
              if (punchHits(bot.body, t)) this.handleReq(bot.pid, 'hit', { to: t.pid, dx: t.x - bot.body.x, dz: t.z - bot.body.z });
          break;
      }
    }
  }

  /** Show the computer players where everyone draws remote players. */
  private writeBotRemotes() {
    const now = performance.now();
    for (const bot of this.bots.values()) {
      if (bot.out) continue;
      const b = bot.body;
      let rem = this.remotes.get(bot.pid);
      if (!rem) {
        rem = { pid: bot.pid, x: b.x, y: b.y, z: b.z, vx: 0, vy: 0, vz: 0, yaw: b.yaw, attack: false, stun: false, glow: false, at: now, dx: b.x, dy: b.y, dz: b.z, dyaw: b.yaw };
        this.remotes.set(bot.pid, rem);
      }
      Object.assign(rem, { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, yaw: b.yaw, attack: b.attackTime > 0, stun: b.stun > 0, at: now, dx: b.x, dy: b.y, dz: b.z });
    }
  }

  /* ---------------- referee clock ---------------- */

  private tick() {
    if (this.destroyed) return;
    const now = Date.now();
    const players = this.players();
    const host = this.hostPid(players);

    if (!host) {
      // Nobody is host: the longest-present player takes over after a short grace period.
      if (players[0]?.pid === this.pid && now - this.joinedAt > HOST_GRACE_MS) {
        this.setClaim(true);
        this.hasState = true;
        this.update();
        this.broadcastState();
      }
      return;
    }
    if (host !== this.pid) {
      if (this.claimHost) this.setClaim(false);
      if (!this.hasState && now - this.lastHello > 2000) {
        this.lastHello = now;
        this.bcast('hello', { pid: this.pid });
      }
      return;
    }

    // We are the host.
    if (now - this.lastStateSent > 4000) this.broadcastState();
    const r = this.round;
    if (this.status !== 'playing' || !r) return;
    const t = now - r.startLocal - r.countdownMs;
    const mode = r.game.mode;
    if (mode === 'quiz') {
      this.quizTick(r, now, t);
      return;
    }
    if (t >= r.durationMs) return this.endRound();
    const present = new Set([...players.map((p) => p.pid), ...this.bots.keys()]);
    const active = r.participants.filter((p) => present.has(p));
    const humans = active.filter((p) => !isBot(p));
    // A race ends once every real player is home (computer players don't hold it up).
    if (mode === 'race' && humans.length && humans.every((p) => r.finished.some((f) => f.pid === p))) return this.endRound();
    if (mode === 'coins' && this.level && this.level.coins.length && this.level.coins.every((i) => r.coinsTaken[i] !== undefined))
      return this.endRound();
    const target = r.game.rules?.coinTarget ?? 0;
    if (mode === 'coins' && target > 0 && Object.values(r.coins).some((n) => n >= target)) return this.endRound();
    const alive = active.filter((p) => !r.out.includes(p));
    if (r.game.rules?.lives && (alive.length === 0 || (mode === 'survival' && r.participants.length > 1 && alive.length <= 1))) return this.endRound();
    // Only computer players left standing: no need to watch them finish.
    if (r.game.rules?.lives && this.bots.size && humans.every((p) => r.out.includes(p))) return this.endRound();
    if (humans.length === 0) this.endRound();
  }

  private quizTick(r: Round, now: number, t: number) {
    const qs = r.game.questions;
    if (r.qPhase === 'wait') {
      if (t >= 0) this.askQuestion(0);
    } else if (r.qPhase === 'ask') {
      if (now - r.qPhaseLocal >= r.game.questionTime * 1000) this.revealAnswer();
    } else if (now - r.qPhaseLocal >= REVEAL_MS) {
      if (r.qIndex + 1 < qs.length) this.askQuestion(r.qIndex + 1);
      else this.endRound();
    }
  }

  private askQuestion(index: number) {
    const r = this.round!;
    this.answers = {};
    const msg = { index, phase: 'ask', scores: r.scores };
    this.bcast('q', msg);
    this.applyQuestion(msg);
  }

  private revealAnswer() {
    const r = this.round!;
    const q = r.game.questions[r.qIndex];
    const correct = PAD_LETTERS[q.correct];
    const right = r.participants.filter((p) => this.answers[p] === correct);
    const scores = { ...r.scores };
    for (const p of right) scores[p] = (scores[p] ?? 0) + 1;
    const msg = { index: r.qIndex, phase: 'reveal', correct, right, scores };
    this.bcast('q', msg);
    this.applyQuestion(msg);
  }

  private endRound() {
    const r = this.round;
    if (!r) return;
    const results = computeResults(r, Date.now());
    this.bcast('end', { results });
    this.applyEnd(results);
  }

  /* ---------------- applying referee decisions (everyone) ---------------- */

  private applyStart(round: Round) {
    this.clearBots();
    this.round = round;
    this.level = buildLevel(round.game);
    this.coinSet = new Set(this.level.coins);
    this.game = round.game;
    this.status = 'playing';
    this.results = null;
    this.hasState = true;
    this.update();
    this.emitGame({ type: 'start' });
  }

  private applyCoin(idx: number, pid: string) {
    const r = this.round;
    if (!r || r.coinsTaken[idx] !== undefined) return;
    r.coinsTaken = { ...r.coinsTaken, [idx]: pid };
    r.coins = { ...r.coins, [pid]: (r.coins[pid] ?? 0) + 1 };
    this.update();
    this.emitGame({ type: 'coin', idx, pid });
  }

  private applyFinish(pid: string, ms: number) {
    const r = this.round;
    if (!r || r.finished.some((f) => f.pid === pid)) return;
    r.finished = [...r.finished, { pid, ms }];
    this.update();
    this.emitGame({ type: 'finish', pid, ms });
  }

  private applyTag(from: string, to: string) {
    const r = this.round;
    if (!r || r.itPid !== from) return;
    const now = Date.now();
    r.itTime = { ...r.itTime, [from]: (r.itTime[from] ?? 0) + Math.max(0, now - r.itSinceLocal) };
    r.itPid = to;
    r.itSinceLocal = now;
    r.lastTagLocal = now;
    const bot = this.bots.get(to);
    if (bot) bot.frozenUntil = performance.now() + 1200;
    this.update();
    this.emitGame({ type: 'tag', from, to });
  }

  private applyHit(from: string, to: string, dx: number, dz: number, hp: number) {
    const r = this.round;
    if (!r) return;
    r.hp = { ...r.hp, [to]: hp };
    const bot = this.bots.get(to);
    if (bot) knockback(bot.body, dx, dz, hp <= 0 ? 1.6 : 1);
    this.update();
    this.emitGame({ type: 'hit', from, to, dx, dz, hp });
  }

  private applyKo(pid: string, by: string | null, scores: Record<string, number>) {
    const r = this.round;
    if (!r) return;
    r.scores = scores;
    r.hp = { ...r.hp, [pid]: MAX_HP };
    const bot = this.bots.get(pid);
    if (bot) bot.deadUntil = performance.now() + 1400;
    this.update();
    this.emitGame({ type: 'ko', pid, by });
  }

  private applyLife(pid: string, lives: number) {
    const r = this.round;
    if (!r || r.out.includes(pid)) return;
    r.lives = { ...r.lives, [pid]: lives };
    if (lives <= 0) r.out = [...r.out, pid];
    const bot = this.bots.get(pid);
    if (bot && lives <= 0) {
      bot.out = true;
      this.remotes.delete(pid);
    }
    this.update();
    this.emitGame({ type: 'life', pid, lives, out: lives <= 0 });
  }

  private applyHill(pid: string, ms: number) {
    const r = this.round;
    if (!r) return;
    r.hillMs = { ...r.hillMs, [pid]: Math.max(r.hillMs[pid] ?? 0, ms) };
    this.update();
  }

  private applyQuestion(p: { index: number; phase: string; correct?: string; right?: string[]; scores: Record<string, number> }) {
    const r = this.round;
    if (!r) return;
    r.qIndex = p.index;
    r.qPhase = p.phase as Round['qPhase'];
    r.qPhaseLocal = Date.now();
    r.scores = p.scores;
    if (p.phase === 'reveal') r.lastReveal = { index: p.index, correct: p.correct!, right: p.right ?? [] };
    this.update();
    if (p.phase === 'ask') this.emitGame({ type: 'question', index: p.index });
    else this.emitGame({ type: 'reveal', index: p.index, correct: p.correct!, right: p.right ?? [] });
  }

  private applyEnd(results: ResultRow[]) {
    this.status = 'results';
    this.results = results;
    this.update();
    this.emitGame({ type: 'end' });
  }
}

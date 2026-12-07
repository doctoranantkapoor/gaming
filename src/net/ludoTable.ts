import type { Avatar } from '../game/avatar';
import { makeBotProfiles } from '../game/bots';
import { LUDO_MODES, LUDO_RULES, colorsFor, type LudoGame, type LudoMode, type LudoSeat } from '../game/ludo';
import type { BoardGame, BoardRules } from '../game/boardgame';
import type { PresenceEntry, Profile, RealtimeChannel } from '../backend/types';
import { uid } from '../backend/local';
import { EMOTES } from './room';
import { blocked } from './blocked';

/**
 * A Ludo table. The host (the oldest player who has the game) rolls the dice and
 * runs the computer players; everyone else sends "roll" / "move" requests and
 * shows the state the host broadcasts. If the host leaves, the next player takes over.
 */

export const TURN_MS = 20000;
const BOT_ROLL_MS = 900;
const BOT_MOVE_MS = 700;
const AUTO_MOVE_MS = 450;
const EMOTE_GAP_MS = 1200;
/** The host re-sends the table every few seconds, so a late joiner always catches up. */
const BEAT_MS = 2000;
const HEARD_MS = 5000;

export interface TablePlayer {
  pid: string;
  userId: string;
  name: string;
  avatar: Avatar;
  joinedAt: number;
  /** Has the table's state (can take over as host). */
  ready: boolean;
  /** Runs the table right now. */
  host: boolean;
}

export interface TableEmote {
  pid: string;
  emote: string;
  at: number;
}

export interface TableSnap<G extends BoardGame = LudoGame> {
  code: string;
  players: TablePlayer[];
  hostPid: string | null;
  isHost: boolean;
  mode: LudoMode;
  /** Seats to fill with computer players when starting (2–4 seats in total). */
  seats: number;
  game: G | null;
  /** Local time when the current turn runs out. */
  deadline: number;
  emotes: TableEmote[];
  ready: boolean;
  v: number;
}

export interface TableOptions<G extends BoardGame = LudoGame> {
  code: string;
  me: Profile;
  channel: RealtimeChannel;
  /** You created the table. */
  host?: boolean;
  mode?: LudoMode;
  seats?: number;
  /** Computer-only table: start right away with this many seats. */
  solo?: boolean;
  /** Pass & play: more people taking turns on this same device (besides you). */
  local?: { name: string; avatar: Avatar }[];
  rand?: () => number;
  /** Which game is played at this table (Ludo unless given). */
  rules?: BoardRules<G>;
}

/** Dice use the browser's strong random numbers, so every number has the same 1-in-6 chance for everyone. */
export function fairRandom(): number {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) return Math.random();
  return c.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
}

export class LudoTable<G extends BoardGame = LudoGame> {
  readonly pid = uid(8);
  readonly joinedAt = Date.now();
  readonly code: string;
  private ch: RealtimeChannel;
  private ready: boolean;
  private claim: boolean;
  private mode: LudoMode;
  private seats: number;
  private game: G | null = null;
  private rules: BoardRules<G>;
  private deadline = 0;
  /** Local time of the last change to the game (the host times bots from it). */
  private changedAt = Date.now();
  private emotes: TableEmote[] = [];
  private lastEmote: Record<string, number> = {};
  private listeners = new Set<() => void>();
  private offs: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private snap: TableSnap<G>;
  private v = 0;
  private destroyed = false;
  private rand: () => number;
  private heard: { pid: string; at: number } | null = null;
  private lastBeat = 0;

  constructor(private opts: TableOptions<G>) {
    this.rules = opts.rules ?? (LUDO_RULES as unknown as BoardRules<G>);
    this.code = opts.code;
    this.ch = opts.channel;
    this.ready = !!opts.host || !!opts.solo;
    this.claim = this.ready;
    this.mode = opts.mode ?? 'classic';
    this.seats = Math.min(4, Math.max(2, opts.seats ?? 4));
    this.rand = opts.rand ?? fairRandom;
    this.snap = this.build();
  }

  async start() {
    const on = (ev: string, fn: (p: any) => void) => this.offs.push(this.ch.on(ev, (p) => !this.destroyed && fn(p)));
    on('hello', () => this.isHost() && this.broadcast());
    on('state', (p) => this.onState(p));
    on('act', (p) => this.isHost() && this.handle(String(p?.pid), p?.kind, p?.token));
    on('emote', (p) => !this.isBlockedPid(p?.pid) && this.applyEmote(p?.pid, p?.e));
    this.offs.push(this.ch.onPresence(() => this.onPresence()));
    await this.ch.subscribe();
    this.ch.track({ ...this.presence() });
    this.ch.send('hello', { pid: this.pid });
    this.timer = setInterval(() => this.tick(), 150);
    if (this.opts.solo) this.startGame();
    this.update();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.timer) clearInterval(this.timer);
    this.offs.forEach((o) => o());
    this.ch.leave();
    this.listeners.clear();
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getSnapshot = () => this.snap;

  /* ---------------- presence & host ---------------- */

  private presence(): TablePlayer {
    const me = this.opts.me;
    return { pid: this.pid, userId: me.id, name: me.name, avatar: me.avatar, joinedAt: this.joinedAt, ready: this.ready, host: this.claim };
  }

  players(): TablePlayer[] {
    const seen = new Map<string, TablePlayer>();
    for (const e of this.ch.presence() as unknown as PresenceEntry<TablePlayer>[]) if (e.state?.pid) seen.set(e.state.pid, e.state);
    return [...seen.values()].sort((a, b) => a.joinedAt - b.joinedAt || a.pid.localeCompare(b.pid));
  }

  private hostPid(players = this.players()): string | null {
    const claimer = players.find((p) => p.host);
    if (claimer) return claimer.pid;
    // Presence can lag behind messages: trust whoever sent us the game recently.
    const h = this.heard;
    if (h && Date.now() - h.at < HEARD_MS) return h.pid;
    return null;
  }

  isHost() {
    return this.claim && this.hostPid() === this.pid;
  }

  private setClaim(claim: boolean) {
    if (this.claim === claim) return;
    this.claim = claim;
    this.ch.track({ ...this.presence() });
  }

  /** The host left: the longest-waiting player who has the table takes over. */
  private maybeTakeOver() {
    if (this.claim || !this.ready) return;
    const players = this.players();
    if (players.some((p) => p.host)) return;
    if (this.heard && Date.now() - this.heard.at < HEARD_MS) return;
    if (players.find((p) => p.ready)?.pid !== this.pid) return;
    this.setClaim(true);
    this.changedAt = Date.now();
    this.deadline = Math.max(this.deadline, Date.now() + 5000);
    this.update();
    this.broadcast();
  }

  private onPresence() {
    const was = this.snap.isHost;
    if (this.isHost() && this.game && this.game.phase !== 'over') {
      // Anyone who left is played by the computer; anyone who came back gets their seat again.
      const present = this.players();
      let g = this.game;
      g.seats.forEach((s, i) => {
        if (!s.userId) return;
        const back = present.find((p) => p.userId === s.userId);
        if (!back && !s.bot) g = this.rules.setBot(g, i, true);
        else if (back && (s.bot || s.pid !== back.pid)) g = this.rules.setBot(g, i, false, back.pid);
      });
      if (g !== this.game) this.setGame(g);
    }
    this.update();
    if (!was && this.snap.isHost) {
      this.changedAt = Date.now();
      this.broadcast();
    }
  }

  /* ---------------- state ---------------- */

  private update() {
    if (this.destroyed) return;
    this.v++;
    this.snap = this.build();
    this.listeners.forEach((cb) => cb());
  }

  private build(): TableSnap<G> {
    const players = this.players();
    const hostPid = this.hostPid(players);
    return {
      code: this.code,
      players,
      hostPid,
      isHost: hostPid === this.pid,
      mode: this.mode,
      seats: this.seats,
      game: this.game,
      deadline: this.deadline,
      emotes: this.emotes,
      ready: this.ready,
      v: this.v,
    };
  }

  private broadcast() {
    if (!this.isHost()) return;
    this.lastBeat = Date.now();
    this.ch.send('state', {
      from: this.pid,
      mode: this.mode,
      seats: this.seats,
      game: this.game,
      left: Math.max(0, this.deadline - Date.now()),
    });
  }

  private onState(p: { from: string; mode: LudoMode; seats: number; game: G | null; left: number }) {
    if (p.from === this.pid) return;
    if (this.claim) {
      // Two hosts at once (after a hand-over): the one listed first keeps the table.
      const players = this.players();
      const si = players.findIndex((x) => x.pid === p.from && x.host);
      const mi = players.findIndex((x) => x.pid === this.pid);
      if (si < 0 || si > mi) return;
      this.setClaim(false);
    }
    this.heard = { pid: p.from, at: Date.now() };
    if (p.game && this.game && p.game.id === this.game.id && p.game.seq < this.game.seq) return;
    this.mode = p.mode in LUDO_MODES ? p.mode : 'classic';
    this.seats = Math.min(4, Math.max(2, Number(p.seats) || 4));
    if (p.game?.seq !== this.game?.seq || p.game?.id !== this.game?.id) this.changedAt = Date.now();
    this.game = p.game;
    this.deadline = Date.now() + Math.max(0, Number(p.left) || 0);
    if (!this.ready) {
      this.ready = true;
      this.ch.track({ ...this.presence() });
    }
    this.update();
  }

  private setGame(g: G) {
    const turnChanged = !this.game || this.game.turn !== g.turn || this.game.phase !== g.phase || this.game.id !== g.id;
    this.game = g;
    this.changedAt = Date.now();
    if (turnChanged || g.phase === 'roll') this.deadline = Date.now() + TURN_MS;
    this.update();
    this.broadcast();
  }

  /* ---------------- host settings ---------------- */

  setMode(mode: LudoMode) {
    if (!this.isHost() || (this.game && this.game.phase !== 'over')) return;
    this.mode = mode;
    this.update();
    this.broadcast();
  }

  setSeats(n: number) {
    if (!this.isHost() || (this.game && this.game.phase !== 'over')) return;
    this.seats = Math.min(4, Math.max(2, n));
    this.update();
    this.broadcast();
  }

  /** Seat everyone here (up to 4) and fill the rest with computer players. */
  startGame() {
    if (!this.isHost()) return;
    // The host sits first (Red), then everyone else in the order they arrived.
    const all = this.players();
    const extra = (this.opts.local ?? []).map((p, i) => ({ pid: `${this.pid}~${i + 2}`, userId: null, name: p.name, avatar: p.avatar }));
    const humans = [...all.filter((p) => p.pid === this.pid), ...extra, ...all.filter((p) => p.pid !== this.pid)].slice(0, 4);
    const n = Math.max(humans.length, this.seats, 2);
    const colors = colorsFor(n);
    const bots = makeBotProfiles(n - humans.length);
    const seats: LudoSeat[] = colors.map((color, i) => {
      const h = humans[i];
      if (h) return { pid: h.pid, userId: h.userId ?? null, name: h.name, avatar: h.avatar, color, bot: false };
      const b = bots[i - humans.length];
      return { pid: b.pid, userId: null, name: b.name, avatar: b.avatar, color, bot: true };
    });
    this.setGame(this.rules.newGame(uid(10), this.mode, seats));
  }

  /** After a game: back to the table so the host can start another. */
  backToLobby() {
    if (!this.isHost()) return;
    this.game = null;
    this.update();
    this.broadcast();
  }

  /* ---------------- playing ---------------- */

  /** My seat number in the current game, or -1. */
  mySeat(): number {
    return this.game?.seats.findIndex((s) => s.pid === this.pid && !s.bot) ?? -1;
  }

  /** A player on this device: you, or someone you pass the phone to. */
  isLocal(pid: string): boolean {
    return pid === this.pid || pid.startsWith(`${this.pid}~`);
  }

  /** The seat this device controls right now (in pass & play, whoever's turn it is). */
  controlSeat(): number {
    const g = this.game;
    if (!g) return -1;
    const t = g.seats[g.turn];
    if (t && !t.bot && t.pid !== this.pid && this.isLocal(t.pid)) return g.turn;
    return this.mySeat();
  }

  roll() {
    this.act('roll');
  }

  move(token: number) {
    this.act('move', token);
  }

  private act(kind: 'roll' | 'move', token?: number) {
    const turn = this.game?.seats[this.game.turn];
    const pid = turn && this.isLocal(turn.pid) ? turn.pid : this.pid;
    if (this.isHost()) this.handle(pid, kind, token);
    else this.ch.send('act', { pid: this.pid, kind, token });
  }

  private handle(pid: string, kind: unknown, token: unknown) {
    const g = this.game;
    if (!g || g.phase === 'over') return;
    const seat = g.seats[g.turn];
    if (seat.pid !== pid || seat.bot) return;
    if (kind === 'roll' && g.phase === 'roll') this.doRoll();
    else if (kind === 'move' && g.phase === 'move' && typeof token === 'number') this.setGame(this.rules.move(g, token));
  }

  private doRoll() {
    if (!this.game) return;
    this.setGame(this.rules.roll(this.game, 1 + Math.floor(this.rand() * 6)));
  }

  private tick() {
    if (!this.isHost()) {
      this.maybeTakeOver();
      if (this.heard && Date.now() - this.heard.at > HEARD_MS && Date.now() - this.heard.at < HEARD_MS + 200) this.update();
      return;
    }
    if (Date.now() - this.lastBeat > BEAT_MS) {
      this.lastBeat = Date.now();
      this.broadcast();
    }
    if (!this.game || this.game.phase === 'over') return;
    const g = this.game;
    const seat = g.seats[g.turn];
    const now = Date.now();
    const since = now - this.changedAt;
    if (seat.bot) {
      if (g.phase === 'roll' && since >= (this.rules.rollDelay?.(g) ?? BOT_ROLL_MS)) {
        this.doRoll();
        if (this.rand() < 0.35 && this.game && this.rules.cheer?.(this.game)) this.botEmote(seat.pid, ['😎', '😂', '👍']);
      } else if (g.phase === 'move' && since >= BOT_MOVE_MS) {
        this.setGame(this.rules.move(g, this.rules.botPick(g, this.rand)));
        if (this.rand() < 0.5 && this.game && this.rules.cheer?.(this.game)) this.botEmote(seat.pid, ['😎', '😂', 'GG']);
      }
      return;
    }
    if (g.phase === 'move') {
      // Only one real choice: move it for them.
      const spots = new Set(g.movable.map((t) => g.tokens[g.turn][t]));
      if (spots.size === 1 && since >= AUTO_MOVE_MS) {
        this.setGame(this.rules.move(g, g.movable[0]));
        return;
      }
    }
    // Turn timer only when friends are waiting on you (not against the computer).
    if (now >= this.deadline && g.seats.filter((x) => x.userId).length >= 2) {
      // Out of time: the computer plays this turn for them.
      if (g.phase === 'roll') this.doRoll();
      else this.setGame(this.rules.move(g, this.rules.botPick(g, this.rand)));
    }
  }

  /* ---------------- emotes ---------------- */

  sendEmote(emote: string): boolean {
    if (!this.applyEmote(this.pid, emote)) return false;
    this.ch.send('emote', { pid: this.pid, e: emote });
    return true;
  }

  private botEmote(pid: string, pick: string[]) {
    const e = pick[Math.floor(this.rand() * pick.length)];
    if (this.applyEmote(pid, e)) this.ch.send('emote', { pid, e });
  }

  /** Someone you blocked: their emotes are hidden from you. */
  private isBlockedPid(pid: unknown): boolean {
    if (typeof pid !== 'string') return false;
    const userId = this.game?.seats.find((s) => s.pid === pid)?.userId ?? this.players().find((p) => p.pid === pid)?.userId;
    return blocked.has(userId);
  }

  private applyEmote(pid: unknown, emote: unknown): boolean {
    if (typeof pid !== 'string' || typeof emote !== 'string' || !(EMOTES as readonly string[]).includes(emote)) return false;
    const now = Date.now();
    if (now - (this.lastEmote[pid] ?? 0) < EMOTE_GAP_MS) return false;
    this.lastEmote[pid] = now;
    this.emotes = [...this.emotes.filter((e) => now - e.at < 3000), { pid, emote, at: now }];
    this.update();
    return true;
  }
}

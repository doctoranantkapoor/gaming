/**
 * Playing Titans with friends.
 *
 * A squad (up to 4 friends) meets in a party with a short code. When the host starts, every phone
 * builds the same match from the same seed. Each phone runs its own player (moving, shooting, loot,
 * health); the host also runs the computer players, the Titans and who wins. Phones send each other
 * what changed many times a second, and show everyone else smoothly a moment in the past.
 *
 * Messages go host ↔ each friend (a star). Where the network allows, phones talk directly
 * (WebRTC: fast, and free); otherwise through the Supabase realtime server (slower, and it has a
 * monthly message budget, so it sends fewer updates).
 */
import type { Avatar } from '../game/avatar';
import type { PresenceEntry, Profile, RealtimeChannel } from '../backend/types';
import { uid } from '../backend/local';
import { WEAPONS, type Entrant, type Match, type Mode, type Net, type Player, type WeaponId } from './sim';
import { titanLift, toLocal, toWorld, wrapAngle } from './world';

export const MAX_SQUAD = 4;
/** Updates a second over a direct link, and through the server. */
export const FAST_RATE = 15;
export const RELAY_RATE = 6;

/* ---------------- packing a player into a few numbers ---------------- */

export const MODES: Mode[] = ['wait', 'drop', 'walk', 'air', 'glide', 'fly', 'swim', 'ride'];
const WIDS = Object.keys(WEAPONS) as WeaponId[];
const F_ALIVE = 1;
const F_USING = 2;
const F_RELOAD = 4;

/**
 * [id, on, x, y, z, yaw, pitch, mode, hp, shield, flags, weapon, kos, place, vx, vz, drive, steerX, steerZ, ski, skiYaw]
 * — on a Titan, x/y/z/yaw are on its back. drive is the Titan whose wheel they hold (-1 = none);
 * ski the jet ski they ride (-1 = none) and which way it points.
 */
export type PS = number[];

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function pack(m: Match, p: Player): PS {
  let x = p.x;
  let y = p.y;
  let z = p.z;
  let yaw = p.yaw;
  const on = p.alive && p.mode === 'walk' && p.on >= 0 && m.titans[p.on].phase !== 'gone' ? p.on : -1;
  if (on >= 0) {
    const t = m.titans[on];
    const l = toLocal(t, p.x, p.z);
    x = l.x;
    z = l.z;
    y = p.y - titanLift(t, m.time);
    yaw = wrapAngle(p.yaw - t.yaw);
  }
  const flags = (p.alive ? F_ALIVE : 0) | (p.using ? F_USING : 0) | (p.reloadT > 0 ? F_RELOAD : 0);
  return [p.id, on, r2(x), r2(y), r2(z), r3(yaw), r3(p.pitch), MODES.indexOf(p.mode), Math.ceil(p.hp), Math.ceil(p.shield), flags, WIDS.indexOf(p.slots[p.cur] ?? 'zapper'), p.kos, p.place, r2(p.vx), r2(p.vz), p.alive ? p.drive : -1, r2(p.steerX), r2(p.steerZ), p.alive && p.mode === 'ride' ? p.ski : -1, r3(m.skis[p.ski]?.yaw ?? 0)];
}

function valid(s: unknown): s is PS {
  return Array.isArray(s) && s.length >= 16 && s.every((v) => typeof v === 'number' && isFinite(v));
}

/** Show someone run by another phone, between two of their updates (k: 0 → a, 1 → b). */
function place(m: Match, p: Player, a: PS, b: PS, k: number) {
  const same = a[1] === b[1];
  const s = same ? b : k < 0.5 ? a : b;
  const lerp = (i: number) => (same ? a[i] + (b[i] - a[i]) * k : s[i]);
  const on = s[1];
  let x = lerp(2);
  let y = lerp(3);
  let z = lerp(4);
  let yaw = same ? a[5] + wrapAngle(b[5] - a[5]) * k : s[5];
  const t = on >= 0 ? m.titans[on] : undefined;
  if (t) {
    const w = toWorld(t, x, z);
    x = w.x;
    z = w.z;
    y += titanLift(t, m.time);
    yaw = wrapAngle(yaw + t.yaw);
  }
  p.x = x;
  p.y = y;
  p.z = z;
  p.yaw = yaw;
  p.pitch = lerp(6);
  p.on = t ? on : -1;
  p.mode = MODES[b[7]] ?? 'air';
  if (p.mode === 'walk' && !t) p.mode = 'air';
  p.hp = b[8];
  p.shield = b[9];
  p.using = b[10] & F_USING ? 'med' : null;
  p.reloadT = b[10] & F_RELOAD ? 1 : 0;
  p.slots[0] = WIDS[b[11]] ?? 'zapper';
  p.cur = 0;
  p.kos = Math.max(p.kos, b[12]);
  p.vx = b[14];
  p.vz = b[15];
  // At a Titan's wheel: the host steers that Titan the way they push.
  const drive = b.length > 18 ? b[16] : -1;
  p.drive = drive >= 0 && drive < m.titans.length && t && on === drive ? drive : -1;
  p.steerX = p.drive >= 0 ? Math.max(-1, Math.min(1, b[17])) : 0;
  p.steerZ = p.drive >= 0 ? Math.max(-1, Math.min(1, b[18])) : 0;
  // On a jet ski: it goes where they go.
  const ski = b.length > 20 && p.mode === 'ride' && b[19] >= 0 && b[19] < m.skis.length ? b[19] : -1;
  if (p.ski >= 0 && p.ski !== ski && m.skis[p.ski]?.rider === p.id) m.skis[p.ski].rider = -1;
  p.ski = ski;
  if (ski >= 0) {
    const sk = m.skis[ski];
    const other = sk.rider >= 0 && sk.rider !== p.id ? m.players[sk.rider] : null;
    // Two people grabbed the same ski at once: the lower number keeps it.
    if (other && other.alive && other.ski === ski && other.id < p.id) p.ski = -1;
    else {
      if (other && m.owned[other.id] && other.ski === ski) m.kickOffSki(other);
      sk.rider = p.id;
      sk.dock = -1;
      sk.x = p.x;
      sk.z = p.z;
      sk.yaw = same && a.length > 20 ? a[20] + wrapAngle(b[20] - a[20]) * k : b[20];
      sk.v = Math.hypot(p.vx, p.vz);
    }
  } else if (p.mode === 'ride') p.mode = 'swim';
}


/** Recent updates for everyone run by other phones. */
export class Puppets {
  private buf = new Map<number, { T: number; s: PS }[]>();
  private deadAt = new Map<number, number>();

  push(id: number, T: number, s: PS) {
    let arr = this.buf.get(id);
    if (!arr) this.buf.set(id, (arr = []));
    const last = arr[arr.length - 1];
    if (last && T <= last.T + 1e-4) {
      if (Math.abs(T - last.T) < 1e-4) last.s = s;
      return;
    }
    arr.push({ T, s });
    if (arr.length > 30) arr.splice(0, arr.length - 30);
  }

  latest(id: number): { T: number; s: PS } | undefined {
    const arr = this.buf.get(id);
    return arr?.[arr.length - 1];
  }

  /** Move everyone not run here to where they were `delay(id)` seconds ago. */
  apply(m: Match, delay: (id: number) => number) {
    for (const [id, arr] of this.buf) {
      const p = m.players[id];
      if (!p || m.owned[id] || !arr.length) continue;
      const T = m.time - delay(id);
      let a = arr[0];
      let b = arr[0];
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].T <= T) {
          a = arr[i];
          b = arr[i + 1] ?? arr[i];
        } else break;
      }
      const k = b.T > a.T ? Math.max(0, Math.min(1, (T - a.T) / (b.T - a.T))) : 1;
      if (p.alive) place(m, p, a.s, b.s, k);
      // Missed the message that they were knocked out? Their own updates say so.
      const latest = arr[arr.length - 1].s;
      if (p.alive && !(latest[10] & F_ALIVE)) {
        const since = this.deadAt.get(id) ?? m.time;
        this.deadAt.set(id, since);
        if (m.time - since > 2.5) m.apply({ k: 'ko', p: id, by: -1, how: 'shot', w: null });
      } else this.deadAt.delete(id);
    }
  }
}

/* ---------------- links between two phones ---------------- */

type Msg = { k: string; [key: string]: unknown };

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };

function rtcAllowed(): boolean {
  try {
    if (localStorage.getItem('titan:relay') === '1') return false;
  } catch {
    /* ignore */
  }
  return typeof RTCPeerConnection !== 'undefined';
}

/**
 * Host ↔ one friend. Starts through the server (always works), then tries a direct connection;
 * whichever is open carries the messages.
 */
export class Link {
  private pc: RTCPeerConnection | null = null;
  private fastCh: RTCDataChannel | null = null;
  private sureCh: RTCDataChannel | null = null;
  private iceQueue: RTCIceCandidateInit[] = [];
  private tries = 0;
  private triedAt = 0;
  private offs: (() => void)[] = [];
  private closed = false;
  /** Time of the last message from the other side. */
  heardAt = 0;

  constructor(
    private ch: RealtimeChannel,
    private me: string,
    readonly peer: string,
    private host: boolean,
    private onMsg: (m: Msg) => void,
    private onChange: () => void,
  ) {
    this.offs.push(
      ch.on('m', (p) => {
        if (p?.to === this.me && p?.f === this.peer && p.d && typeof p.d === 'object') this.receive(p.d);
      }),
    );
    this.offs.push(
      ch.on('s', (p) => {
        if (p?.to === this.me && p?.f === this.peer && p.d) void this.signal(p.d);
      }),
    );
    void ch.subscribe();
  }

  get direct(): boolean {
    return this.fastCh?.readyState === 'open' && this.sureCh?.readyState === 'open';
  }

  private relay(m: Msg) {
    this.ch.send('m', { f: this.me, to: this.peer, d: m });
  }

  /** A state update: may be dropped (a newer one follows). */
  sendFast(m: Msg) {
    if (this.direct) {
      if (this.fastCh!.bufferedAmount < 64_000) this.fastCh!.send(JSON.stringify(m));
    } else this.relay(m);
  }

  /** Must arrive. */
  sendSure(m: Msg) {
    if (this.direct) this.sureCh!.send(JSON.stringify(m));
    else this.relay(m);
  }

  private receive(m: Msg) {
    if (this.closed || typeof m?.k !== 'string') return;
    this.heardAt = Date.now();
    this.onMsg(m);
  }

  /** Host: try a direct connection (again). */
  tryDirect() {
    if (!this.host || this.closed || this.direct || !rtcAllowed()) return;
    if (this.tries >= 3 || Date.now() - this.triedAt < 12_000) return;
    this.tries++;
    this.triedAt = Date.now();
    this.reset();
    const pc = this.newPc();
    this.wire(pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
    this.wire(pc.createDataChannel('sure'));
    void (async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.ch.send('s', { f: this.me, to: this.peer, d: { sdp: pc.localDescription?.toJSON() } });
      } catch {
        this.reset();
      }
    })();
  }

  private newPc(): RTCPeerConnection {
    const pc = new RTCPeerConnection(ICE);
    this.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate) this.ch.send('s', { f: this.me, to: this.peer, d: { ice: e.candidate.toJSON() } });
    };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.reset();
        this.onChange();
      }
    };
    pc.ondatachannel = (e) => this.wire(e.channel);
    return pc;
  }

  private wire(dc: RTCDataChannel) {
    if (dc.label === 'fast') this.fastCh = dc;
    else this.sureCh = dc;
    dc.onopen = () => this.onChange();
    dc.onclose = () => this.onChange();
    dc.onmessage = (e) => {
      try {
        this.receive(JSON.parse(String(e.data)));
      } catch {
        /* bad message */
      }
    };
  }

  private async signal(d: { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }) {
    if (this.closed) return;
    try {
      if (d.sdp?.type === 'offer' && !this.host) {
        if (!rtcAllowed()) return;
        this.reset();
        const pc = this.newPc();
        await pc.setRemoteDescription(d.sdp);
        await this.flushIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.ch.send('s', { f: this.me, to: this.peer, d: { sdp: pc.localDescription?.toJSON() } });
      } else if (d.sdp?.type === 'answer' && this.host && this.pc && !this.pc.currentRemoteDescription) {
        await this.pc.setRemoteDescription(d.sdp);
        await this.flushIce();
      } else if (d.ice) {
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(d.ice);
        else this.iceQueue.push(d.ice);
      }
    } catch {
      /* a broken offer: we stay on the server link */
    }
  }

  private async flushIce() {
    const q = this.iceQueue;
    this.iceQueue = [];
    for (const c of q) await this.pc?.addIceCandidate(c).catch(() => {});
  }

  private reset() {
    const pc = this.pc;
    this.pc = null;
    this.fastCh = this.sureCh = null;
    this.iceQueue = [];
    try {
      pc?.close();
    } catch {
      /* already closed */
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.reset();
    this.offs.forEach((o) => o());
    this.ch.leave();
  }
}

/* ---------------- the party (squad lobby) ---------------- */

export interface Member {
  pid: string;
  userId: string;
  name: string;
  avatar: Avatar;
  joinedAt: number;
  host: boolean;
}

export interface Human {
  pid: string;
  userId: string;
  name: string;
  avatar: Avatar;
}

/** Who's in a match: the squad first (host first), then computer players. */
export interface Roster {
  mid: string;
  seed: number;
  humans: Human[];
  bots: Entrant[];
  /** Friends are one team (true) or fight each other. */
  team: boolean;
}

export interface PartySnap {
  code: string;
  members: Member[];
  hostPid: string | null;
  isHost: boolean;
  roster: Roster | null;
  team: boolean;
  /** For each friend: talking directly (fast) or through the server. */
  direct: Record<string, boolean>;
  v: number;
}

/** What a match needs from the party to talk to the other phones. */
export interface Wire {
  readonly pid: string;
  isHost(): boolean;
  hostPid(): string | null;
  /** Friends this phone talks to (the host: everyone; a friend: the host). */
  peers(): string[];
  here(pid: string): boolean;
  direct(pid: string): boolean;
  sendFast(to: string, m: Msg): void;
  sendSure(to: string, m: Msg): void;
  onMatch(cb: (from: string, m: Msg) => void): () => void;
}

const HOST_GONE_MS = 5000;

export class TitanParty implements Wire {
  readonly pid = uid(8);
  readonly joinedAt = Date.now();
  private main: RealtimeChannel;
  private links = new Map<string, Link>();
  private claim: boolean;
  private roster: Roster | null = null;
  private team = true;
  private listeners = new Set<() => void>();
  private matchCbs = new Set<(from: string, m: Msg) => void>();
  private offs: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private snap: PartySnap;
  private v = 0;
  private destroyed = false;
  private noHostSince = 0;
  private lastHost: string | null = null;

  constructor(
    private opts: {
      code: string;
      me: Profile;
      channel: (topic: string) => RealtimeChannel;
      /** You made this squad (you're the host). */
      create?: boolean;
    },
  ) {
    this.main = opts.channel(`titan:${opts.code}`);
    this.claim = !!opts.create;
    this.snap = this.build();
  }

  async start() {
    this.offs.push(this.main.on('start', (r) => this.onStart(r)));
    this.offs.push(
      this.main.on('team', (p) => {
        if (this.isHost() || typeof p?.team !== 'boolean') return;
        this.team = p.team;
        this.update();
      }),
    );
    this.offs.push(this.main.onPresence(() => this.refresh()));
    await this.main.subscribe();
    if (this.destroyed) return;
    this.main.track({ ...this.presence() });
    this.timer = setInterval(() => this.refresh(), 1000);
    this.refresh();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.timer) clearInterval(this.timer);
    this.offs.forEach((o) => o());
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.main.leave();
    this.listeners.clear();
    this.matchCbs.clear();
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getSnapshot = () => this.snap;

  private presence(): Member {
    const me = this.opts.me;
    return { pid: this.pid, userId: me.id, name: me.name, avatar: me.avatar, joinedAt: this.joinedAt, host: this.claim };
  }

  members(): Member[] {
    const seen = new Map<string, Member>();
    for (const e of this.main.presence() as unknown as PresenceEntry<Member>[]) if (e.state?.pid) seen.set(e.state.pid, e.state);
    return [...seen.values()].sort((a, b) => a.joinedAt - b.joinedAt || a.pid.localeCompare(b.pid));
  }

  hostPid(): string | null {
    // The earliest player claiming to host wins (two can claim at once after a hand-over).
    return this.members().find((m) => m.host)?.pid ?? null;
  }

  isHost() {
    return this.hostPid() === this.pid;
  }

  here(pid: string) {
    return this.members().some((m) => m.pid === pid);
  }

  direct(pid: string) {
    return !!this.links.get(pid)?.direct;
  }

  peers(): string[] {
    return [...this.links.keys()];
  }

  sendFast(to: string, m: Msg) {
    this.links.get(to)?.sendFast(m);
  }
  sendSure(to: string, m: Msg) {
    this.links.get(to)?.sendSure(m);
  }
  onMatch(cb: (from: string, m: Msg) => void) {
    this.matchCbs.add(cb);
    return () => {
      this.matchCbs.delete(cb);
    };
  }

  /** Keep the host and the links right (called every second and when people come and go). */
  private refresh() {
    if (this.destroyed) return;
    const members = this.members();
    const host = this.hostPid();
    // Nobody hosting (the host left): the longest-waiting player takes over.
    if (!host) {
      this.noHostSince ||= Date.now();
      if (Date.now() - this.noHostSince > (this.lastHost ? HOST_GONE_MS : 2500) && members[0]?.pid === this.pid && !this.claim) this.setClaim(true);
    } else this.noHostSince = 0;
    // Someone earlier also claims to host: let them.
    if (this.claim && host && host !== this.pid) this.setClaim(false);
    if (host) this.lastHost = host;

    // Links: the host talks to everyone, a friend talks to the host.
    const want = new Set<string>();
    if (host === this.pid) for (const m of members) if (m.pid !== this.pid) want.add(m.pid);
    if (host && host !== this.pid) want.add(host);
    for (const [pid, l] of this.links)
      if (!want.has(pid)) {
        l.close();
        this.links.delete(pid);
      }
    for (const pid of want) {
      if (this.links.has(pid)) continue;
      const amHost = host === this.pid;
      // Each friend has their own line to the host (so others don't pay for messages not meant for them).
      const topic = `titan:${this.opts.code}:${amHost ? pid : this.pid}`;
      this.links.set(
        pid,
        new Link(this.opts.channel(topic), this.pid, pid, amHost, (m) => this.onLinkMsg(pid, m), () => this.update()),
      );
    }
    for (const [pid, l] of this.links) {
      if (host === this.pid) l.tryDirect();
      // Friends say hello until the host answers (it may not be listening yet).
      else if (Date.now() - l.heardAt > 3000) l.sendSure({ k: 'hello' });
      void pid;
    }
    this.update();
  }

  private setClaim(claim: boolean) {
    if (this.claim === claim) return;
    this.claim = claim;
    this.main.track({ ...this.presence() });
  }

  private onLinkMsg(from: string, m: Msg) {
    switch (m.k) {
      case 'hello':
        if (!this.isHost()) return;
        this.sendSure(from, { k: 'welcome', team: this.team });
        if (this.roster && this.roster.humans.some((h) => h.pid === from)) this.sendSure(from, { k: 'start', r: this.roster });
        return;
      case 'welcome':
        if (typeof m.team === 'boolean' && m.team !== this.team) {
          this.team = m.team;
          this.update();
        }
        return;
      case 'start':
        this.onStart(m.r);
        return;
      default:
        this.matchCbs.forEach((cb) => cb(from, m));
    }
  }

  private onStart(r: unknown) {
    const x = r as Roster;
    if (!x || typeof x.mid !== 'string' || !Array.isArray(x.humans) || !Array.isArray(x.bots) || typeof x.seed !== 'number') return;
    if (this.roster?.mid === x.mid) return;
    this.roster = x;
    this.team = !!x.team;
    this.update();
  }

  setTeam(team: boolean) {
    if (!this.isHost()) return;
    this.team = team;
    this.main.send('team', { team });
    this.update();
  }

  /** Host: start a match with everyone here (up to 4), filled up with computer players. */
  startMatch(bots: Entrant[]) {
    if (!this.isHost()) return;
    const members = this.members();
    const me = members.find((m) => m.pid === this.pid);
    const humans = [me, ...members.filter((m) => m.pid !== this.pid)].filter((m): m is Member => !!m).slice(0, MAX_SQUAD);
    const r: Roster = {
      mid: uid(8),
      seed: Math.floor(Math.random() * 1e9),
      humans: humans.map((h) => ({ pid: h.pid, userId: h.userId, name: h.name, avatar: h.avatar })),
      bots,
      team: this.team,
    };
    this.roster = r;
    this.main.send('start', r);
    for (const h of humans) if (h.pid !== this.pid) this.sendSure(h.pid, { k: 'start', r });
    this.update();
  }

  private update() {
    if (this.destroyed) return;
    this.v++;
    this.snap = this.build();
    this.listeners.forEach((cb) => cb());
  }

  private build(): PartySnap {
    const hostPid = this.hostPid();
    const direct: Record<string, boolean> = {};
    for (const [pid, l] of this.links) direct[pid] = l.direct;
    return { code: this.opts.code, members: this.members(), hostPid, isHost: hostPid === this.pid, roster: this.roster, team: this.team, direct, v: this.v };
  }
}

/* ---------------- one online match ---------------- */

/** Build the players of an online match (the same on every phone). */
export function rosterEntrants(r: Roster): Entrant[] {
  return [...r.humans.map((h) => ({ name: h.name, avatar: h.avatar, bot: false, team: r.team ? 0 : -1 })), ...r.bots.map((b) => ({ ...b, bot: true, team: -1 }))];
}

/**
 * Keeps this phone's copy of an online match in step with the others. Call `update` once a frame,
 * after stepping the match.
 */
export class MatchNet {
  readonly puppets = new Puppets();
  private sentAt = new Map<string, number>();
  /** Host: messages waiting for each friend. Friend: messages for the host. */
  private outbox = new Map<string, Net[]>();
  private off: () => void;
  private synced = false;
  private prevYaw: { yaw: number; at: number; w: number }[] = [];
  private hostWas: string | null;
  private goneSince = new Map<string, number>();
  private ids: Map<string, number>;
  /** Seconds behind the host the others are shown. */
  hostRate = RELAY_RATE;

  constructor(
    private wire: Wire,
    private roster: Roster,
    private m: Match,
    readonly me: number,
    private clock: () => number = () => performance.now(),
  ) {
    this.ids = new Map(roster.humans.map((h, i) => [h.pid, i]));
    this.hostWas = wire.hostPid();
    m.goOnline(me, me, wire.isHost());
    this.off = wire.onMatch((from, msg) => this.receive(from, msg));
  }

  dispose() {
    this.off();
  }

  private rate(pid: string) {
    return this.wire.direct(pid) ? FAST_RATE : RELAY_RATE;
  }

  private queue(to: string): Net[] {
    let q = this.outbox.get(to);
    if (!q) this.outbox.set(to, (q = []));
    return q;
  }

  update() {
    const m = this.m;
    const host = this.wire.isHost();

    // The host left during the match: the next player takes over the computer players and the Titans.
    const hp = this.wire.hostPid();
    if (hp && hp !== this.hostWas) {
      const old = this.hostWas;
      this.hostWas = hp;
      if (host && !m.auth) {
        m.takeOver();
        const oldId = old ? this.ids.get(old) : undefined;
        if (oldId !== undefined && !this.wire.here(old!)) m.forfeit(oldId);
      }
    }

    // What happened here goes to the others.
    const evs = m.net;
    m.net = [];
    // (The host only talks match to friends who are in it; someone who joined the squad late waits.)
    const peers = this.wire.peers().filter((pid) => !host || this.ids.has(pid));
    if (evs.length) for (const pid of peers) this.queue(pid).push(...evs);

    const now = this.clock();
    for (const pid of peers) {
      const gap = 1000 / this.rate(pid);
      if (now - (this.sentAt.get(pid) ?? 0) < gap) continue;
      this.sentAt.set(pid, now);
      const tick = host ? this.hostTick() : { k: 'c', m: this.roster.mid, p: pack(m, m.players[this.me]) };
      const q = this.outbox.get(pid) ?? [];
      this.outbox.set(pid, []);
      if (this.wire.direct(pid)) {
        this.wire.sendFast(pid, tick);
        if (q.length) this.wire.sendSure(pid, { k: 'e', m: this.roster.mid, e: q });
      } else this.wire.sendFast(pid, q.length ? { ...tick, e: q } : tick);
    }

    // Host: anyone whose phone left the match is out.
    if (host) {
      for (const [pid, id] of this.ids) {
        if (id === this.me || !m.players[id]?.alive) continue;
        if (this.wire.here(pid)) this.goneSince.delete(pid);
        else {
          const since = this.goneSince.get(pid) ?? now;
          this.goneSince.set(pid, since);
          if (now - since > 8000) m.forfeit(id);
        }
      }
    }

    // Everyone run by other phones: shown a moment in the past, smoothly.
    const pidOf = new Map([...this.ids].map(([pid, id]) => [id, pid]));
    this.puppets.apply(m, (id) => {
      if (host) {
        const pid = pidOf.get(id);
        return pid ? 1.3 / this.rate(pid) + 0.04 : 0;
      }
      return 1.5 / this.hostRate + 0.05;
    });
  }

  private tickCache: { at: number; msg: Msg } | null = null;

  private hostTick(): Msg {
    const m = this.m;
    // The same update for every friend this frame.
    if (this.tickCache?.at === m.time) return this.tickCache.msg;
    const P: PS[] = [];
    const A: number[] = [];
    for (const p of m.players) {
      if (!m.owned[p.id]) {
        // A friend: pass on their latest update as it came (and how old it is).
        const l = this.puppets.latest(p.id);
        if (!l) continue;
        const s = l.s.slice();
        s[13] = p.place;
        if (!p.alive) s[10] &= ~F_ALIVE;
        P.push(s);
        A.push(r2(Math.max(0, m.time - l.T)));
      } else {
        P.push(pack(m, p));
        A.push(0);
      }
    }
    const T = m.titans.map((t, i) => {
      const prev = this.prevYaw[i];
      let w = 0;
      if (prev && m.time > prev.at) w = prev.w + (wrapAngle(t.yaw - prev.yaw) / (m.time - prev.at) - prev.w) * 0.5;
      this.prevYaw[i] = { yaw: t.yaw, at: m.time, w };
      return [r2(t.x), r2(t.z), r3(t.yaw), r2(t.vx), r2(t.vz), Math.round(w * 1e4) / 1e4, r2(t.sink)];
    });
    const msg = { k: 'h', m: this.roster.mid, t: r3(m.time), P, A, T, win: m.phase === 'over' ? m.winner : -1 };
    this.tickCache = { at: m.time, msg };
    return msg;
  }

  private receive(from: string, msg: Msg) {
    if (msg.m !== this.roster.mid) return;
    const m = this.m;
    const host = this.wire.isHost();
    const evs = Array.isArray(msg.e) ? (msg.e as Net[]) : [];
    if (host) {
      const id = this.ids.get(from);
      if (id === undefined) return;
      if (msg.k === 'c' && valid(msg.p) && msg.p[0] === id) this.puppets.push(id, m.time, msg.p);
      for (const e of evs) {
        if (!e || typeof e.k !== 'string') continue;
        m.apply(e);
        // Pass it on to everyone else.
        for (const pid of this.wire.peers()) if (pid !== from && this.ids.has(pid)) this.queue(pid).push(e);
      }
      return;
    }
    if (from !== this.wire.hostPid()) return;
    if (msg.k === 'h') this.hostRate = this.rate(from);
    if (msg.k === 'h' && typeof msg.t === 'number') {
      const t = msg.t;
      // Keep our clock with the host's.
      if (!this.synced || Math.abs(t - m.time) > 1.5) {
        m.time = t;
        this.synced = true;
      } else m.time += (t - m.time) * 0.08;
      const P = Array.isArray(msg.P) ? (msg.P as PS[]) : [];
      const A = Array.isArray(msg.A) ? (msg.A as number[]) : [];
      P.forEach((s, i) => {
        if (!valid(s)) return;
        const p = m.players[s[0]];
        if (!p) return;
        if (!p.alive || s[13]) p.place = s[13] || p.place;
        if (s[0] === this.me || m.owned[s[0]]) return;
        this.puppets.push(s[0], t - (Number(A[i]) || 0), s);
      });
      if (Array.isArray(msg.T))
        (msg.T as number[][]).forEach((a, i) => {
          if (!Array.isArray(a) || a.length < 7 || !m.titans[i]) return;
          const [x, z, yaw, vx, vz, w, sink] = a;
          const first = !m.titanNet[i];
          m.titanNet[i] = { x, z, yaw, vx, vz, w, sink, at: t };
          if (first) Object.assign(m.titans[i], { x, z, yaw, vx, vz, sink });
        });
      if (typeof msg.win === 'number' && msg.win >= 0) m.apply({ k: 'win', p: msg.win });
    }
    for (const e of evs) if (e && typeof e.k === 'string') m.apply(e);
  }
}

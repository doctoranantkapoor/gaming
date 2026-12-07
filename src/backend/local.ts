import type { GameDef } from '../game/types';
import { DAILY_GEMS, GEM_PACKS, MAX_ROUNDS_REWARDED, PLUS_PLANS, ROUND_GEMS, SHOP_ITEMS, STARTING_GEMS, localDailyDeal, rollWheel, type Wallet } from '../game/shop';
import { applyRound, claimLocalQuest, emptyLocalProgress, levelOf, rollDay, toProgress, type BoardRow, type LocalProgress, type RoundReport } from '../game/progress';
import { GROUP_SIZE, leagueWeek, offlineRows, rollLocalLeague, weekEnd, type LeagueBoard, type LocalLeague } from '../game/league';
import { PASS_PRICE, PASS_TIERS, PASS_TIER_PRICE, PASS_TIER_XP, claimLocal, freshLocalPass, toSeasonPass, type LocalPass } from '../game/pass';
import type { Backend, FriendRelation, FriendRequest, FriendRequestResult, NewProfile, PlayerMatch, PresenceEntry, Profile, RealtimeChannel, ReportReason, ReportResult } from './types';

/**
 * Backend that keeps everything on this device.
 *  - Data (profiles, games, friends) lives in localStorage.
 *  - Realtime (rooms, presence, invites) uses BroadcastChannel, so every tab
 *    and window of the app on this device can play together.
 * The online backend implements the same interface with a server instead.
 */

export function uid(len = 12): string {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function shortCode(len: number): string {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

/* ----------------------------- realtime ----------------------------- */

type Msg =
  | { topic: string; t: 'b'; event: string; payload: unknown }
  | { topic: string; t: 'p'; key: string; state: Record<string, unknown> }
  | { topic: string; t: 'pl'; key: string }
  | { topic: string; t: 'pq' };

const PRESENCE_TIMEOUT = 12000;
const HEARTBEAT = 2000;

class LocalHub {
  private bc: BroadcastChannel | null = null;
  private chans = new Set<LocalChannel>();

  constructor(name: string) {
    try {
      this.bc = new BroadcastChannel(name);
      this.bc.onmessage = (e) => this.deliver(e.data as Msg, null);
    } catch {
      this.bc = null;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        for (const ch of [...this.chans]) ch.leave();
      });
    }
  }

  add(ch: LocalChannel) {
    this.chans.add(ch);
  }

  remove(ch: LocalChannel) {
    this.chans.delete(ch);
  }

  post(msg: Msg, from: LocalChannel | null) {
    try {
      this.bc?.postMessage(msg);
    } catch {
      /* channel closed */
    }
    this.deliver(msg, from);
  }

  private deliver(msg: Msg, except: LocalChannel | null) {
    for (const ch of this.chans) if (ch !== except && ch.topic === msg.topic) ch.receive(msg);
  }
}

class LocalChannel implements RealtimeChannel {
  private handlers = new Map<string, Set<(p: any) => void>>();
  private presenceCbs = new Set<() => void>();
  private peers = new Map<string, { state: Record<string, unknown>; seen: number; json: string }>();
  private readonly key = uid(10);
  private mine: Record<string, unknown> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private joined = false;

  constructor(
    readonly topic: string,
    private hub: LocalHub,
  ) {}

  async subscribe() {
    if (this.joined) return;
    this.joined = true;
    this.hub.add(this);
    this.hub.post({ topic: this.topic, t: 'pq' }, this);
    this.timer = setInterval(() => {
      if (this.mine) this.hub.post({ topic: this.topic, t: 'p', key: this.key, state: this.mine }, this);
      const now = Date.now();
      let changed = false;
      for (const [k, v] of this.peers)
        if (now - v.seen > PRESENCE_TIMEOUT) {
          this.peers.delete(k);
          changed = true;
        }
      if (changed) this.emitPresence();
    }, HEARTBEAT);
  }

  receive(msg: Msg) {
    switch (msg.t) {
      case 'b':
        this.handlers.get(msg.event)?.forEach((cb) => cb(msg.payload));
        break;
      case 'p': {
        const json = JSON.stringify(msg.state);
        const prev = this.peers.get(msg.key);
        this.peers.set(msg.key, { state: msg.state, seen: Date.now(), json });
        if (!prev || prev.json !== json) this.emitPresence();
        break;
      }
      case 'pl':
        if (this.peers.delete(msg.key)) this.emitPresence();
        break;
      case 'pq':
        if (this.mine) this.hub.post({ topic: this.topic, t: 'p', key: this.key, state: this.mine }, this);
        break;
    }
  }

  send(event: string, payload: unknown) {
    if (this.joined) this.hub.post({ topic: this.topic, t: 'b', event, payload }, this);
  }

  on(event: string, cb: (payload: any) => void) {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(cb);
    return () => set!.delete(cb);
  }

  track(state: Record<string, unknown>) {
    this.mine = state;
    if (this.joined) this.hub.post({ topic: this.topic, t: 'p', key: this.key, state }, this);
    this.emitPresence();
  }

  untrack() {
    if (!this.mine) return;
    this.mine = null;
    this.hub.post({ topic: this.topic, t: 'pl', key: this.key }, this);
    this.emitPresence();
  }

  presence(): PresenceEntry[] {
    const list: PresenceEntry[] = [...this.peers].map(([key, v]) => ({ key, state: v.state }));
    if (this.mine) list.push({ key: this.key, state: this.mine });
    return list;
  }

  onPresence(cb: () => void) {
    this.presenceCbs.add(cb);
    return () => this.presenceCbs.delete(cb);
  }

  private emitPresence() {
    this.presenceCbs.forEach((cb) => cb());
  }

  leave() {
    if (!this.joined) return;
    this.untrack();
    this.joined = false;
    this.hub.remove(this);
    if (this.timer) clearInterval(this.timer);
    this.handlers.clear();
    this.presenceCbs.clear();
    this.peers.clear();
  }
}

/* ------------------------------- data ------------------------------- */

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export class MemoryKV implements KV {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

function safeStorage(get: () => Storage): KV {
  try {
    const s = get();
    const probe = '__pf_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return new MemoryKV();
  }
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

const K = {
  accounts: 'pf:accounts',
  profiles: 'pf:profiles',
  games: 'pf:games',
  requests: 'pf:friendRequests',
  stats: 'pf:stats',
  likes: 'pf:likes',
  wallets: 'pf:wallets',
  last: 'pf:last',
  me: 'pf:me',
  progress: 'pf:progress',
  scores: 'pf:scores',
  pass: 'pf:pass',
  blocks: 'pf:blocks',
  reports: 'pf:reports',
  league: 'pf:league',
};

interface LW {
  gems: number;
  lastDaily: number;
  lastSpin?: number;
  day: string;
  rounds: number;
  owned: string[];
  passes?: string[];
}

export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private hub: LocalHub;
  private listeners = new Set<() => void>();

  constructor(
    private store: KV = safeStorage(() => localStorage),
    private session: KV = safeStorage(() => sessionStorage),
    hubName = 'playforge-rt-v1',
  ) {
    this.hub = new LocalHub(hubName);
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (!e.key || e.key.startsWith('pf:')) this.emit();
      });
    }
  }

  private read<T>(key: string, fallback: T): T {
    try {
      const raw = this.store.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown) {
    try {
      this.store.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or blocked: keep going in memory */
    }
    this.emit();
  }

  private emit() {
    this.listeners.forEach((cb) => cb());
  }

  onDataChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /* identity */

  private profiles(): Record<string, Profile> {
    return this.read(K.profiles, {} as Record<string, Profile>);
  }

  private me(): Profile {
    const p = this.currentUser();
    if (!p) throw new Error('Not signed in');
    return p;
  }

  currentUser(): Profile | null {
    const all = this.profiles();
    const id = this.session.getItem(K.me) ?? this.store.getItem(K.last);
    const p = (id && all[id]) || null;
    if (!p) return null;
    const acc = this.accountsStore()[p.id];
    return acc ? { ...p, username: acc.username, gender: acc.gender, under13: this.under13(acc.birthDate) } : p;
  }

  savedProfiles(): Profile[] {
    return Object.values(this.profiles()).sort((a, b) => a.createdAt - b.createdAt);
  }

  private setCurrent(id: string) {
    this.session.setItem(K.me, id);
    this.store.setItem(K.last, id);
    this.emit();
  }

  private accountsStore(): Record<string, { username: string; email?: string; salt: string; hash: string; recovery: string; birthDate: string; gender: 'boy' | 'girl' }> {
    return this.read(K.accounts, {} as Record<string, { username: string; email?: string; salt: string; hash: string; recovery: string; birthDate: string; gender: 'boy' | 'girl' }>);
  }

  private under13(birth: string) {
    const d = new Date(birth);
    const cut = new Date();
    cut.setFullYear(cut.getFullYear() - 13);
    return d > cut;
  }

  async usernameAvailable(username: string) {
    const u = username.trim().toLowerCase();
    return /^[a-z0-9_]{3,20}$/.test(u) && !Object.values(this.accountsStore()).some((a) => a.username.toLowerCase() === u);
  }

  async createAccount(a: import('./types').NewAccount) {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(a.username)) throw new Error('bad_username');
    if (!(await this.usernameAvailable(a.username))) throw new Error('username_taken');
    if (a.password.length < 8) throw new Error('weak_password');
    const profile = await this.createProfile({ name: a.username, avatar: { ...a.avatar, figure: a.gender, back: 'none', tool: 'none' }, interests: a.interests });
    const salt = uid(16);
    const recovery = `${shortCode(4)}-${shortCode(4)}-${shortCode(4)}`;
    const all = this.accountsStore();
    all[profile.id] = { username: a.username, email: a.email, salt, hash: await hashPassword(a.password, salt), recovery: await hashPassword(recovery, salt), birthDate: a.birthDate, gender: a.gender };
    this.write(K.accounts, all);
    return { profile: { ...profile, username: a.username, gender: a.gender, under13: this.under13(a.birthDate) }, recoveryCode: recovery };
  }

  async login(login: string, password: string) {
    const l = login.trim().toLowerCase();
    for (const [id, acc] of Object.entries(this.accountsStore())) {
      if (acc.username.toLowerCase() !== l && acc.email?.toLowerCase() !== l) continue;
      if ((await hashPassword(password, acc.salt)) !== acc.hash) break;
      return this.switchProfile(id);
    }
    throw new Error('wrong_login');
  }

  async resetPassword(username: string, recoveryCode: string, newPassword: string) {
    const all = this.accountsStore();
    const entry = Object.entries(all).find(([, a]) => a.username.toLowerCase() === username.trim().toLowerCase());
    if (!entry || (await hashPassword(recoveryCode.trim().toUpperCase(), entry[1].salt)) !== entry[1].recovery) throw new Error('wrong_recovery');
    if (newPassword.length < 8) throw new Error('weak_password');
    entry[1].hash = await hashPassword(newPassword, entry[1].salt);
    this.write(K.accounts, all);
    return this.switchProfile(entry[0]);
  }

  async accountInfo() {
    const me = this.currentUser();
    const acc = me ? this.accountsStore()[me.id] : undefined;
    if (!acc) return { hasAccount: false };
    return { hasAccount: true, email: acc.email ?? null, gender: acc.gender, birthYear: new Date(acc.birthDate).getFullYear(), under13: this.under13(acc.birthDate) };
  }

  async createProfile(p: NewProfile): Promise<Profile> {
    const all = this.profiles();
    const taken = new Set(Object.values(all).map((x) => x.friendCode));
    let friendCode = shortCode(6);
    while (taken.has(friendCode)) friendCode = shortCode(6);
    const profile: Profile = { id: uid(), name: p.name.trim().slice(0, 20), avatar: p.avatar, interests: p.interests, friendCode, createdAt: Date.now() };
    all[profile.id] = profile;
    this.write(K.profiles, all);
    this.setCurrent(profile.id);
    return profile;
  }

  async switchProfile(id: string): Promise<Profile> {
    const p = this.profiles()[id];
    if (!p) throw new Error('No such player');
    this.setCurrent(id);
    return p;
  }

  async updateProfile(patch: Partial<NewProfile>): Promise<Profile> {
    const all = this.profiles();
    const me = this.me();
    const next: Profile = { ...all[me.id], ...patch, name: (patch.name ?? me.name).trim().slice(0, 20) || me.name };
    all[me.id] = next;
    this.write(K.profiles, all);
    return next;
  }

  async signOut() {
    this.session.removeItem(K.me);
    this.store.removeItem(K.last);
    this.emit();
  }

  async getProfile(id: string) {
    return this.profiles()[id] ?? null;
  }

  /* games */

  private games(): Record<string, GameDef> {
    return this.read(K.games, {} as Record<string, GameDef>);
  }

  async listPublishedGames() {
    return Object.values(this.games())
      .filter((g) => g.published)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async listMyGames() {
    const me = this.me();
    return Object.values(this.games())
      .filter((g) => g.ownerId === me.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getGame(id: string) {
    return this.games()[id] ?? null;
  }

  async saveGame(def: GameDef) {
    const me = this.me();
    const all = this.games();
    const existing = all[def.id];
    if (existing && existing.ownerId !== me.id) throw new Error('You can only edit your own games.');
    const now = Date.now();
    const saved: GameDef = { ...def, ownerId: me.id, ownerName: me.name, createdAt: existing?.createdAt ?? now, updatedAt: now, builtin: false };
    all[saved.id] = saved;
    this.write(K.games, all);
    return saved;
  }

  async deleteGame(id: string) {
    const me = this.me();
    const all = this.games();
    if (all[id]?.ownerId !== me.id) return;
    delete all[id];
    this.write(K.games, all);
  }

  private stats(): Record<string, { plays: number; likes: number }> {
    return this.read(K.stats, {} as Record<string, { plays: number; likes: number }>);
  }

  async gameStats() {
    return this.stats();
  }

  async recordPlay(id: string) {
    const s = this.stats();
    s[id] = { plays: (s[id]?.plays ?? 0) + 1, likes: s[id]?.likes ?? 0 };
    this.write(K.stats, s);
  }

  async likedGames() {
    const me = this.currentUser();
    if (!me) return new Set<string>();
    return new Set(this.read(K.likes, {} as Record<string, string[]>)[me.id] ?? []);
  }

  async setLiked(id: string, liked: boolean) {
    const me = this.me();
    const all = this.read(K.likes, {} as Record<string, string[]>);
    const mine = new Set(all[me.id] ?? []);
    if (mine.has(id) === liked) return;
    if (liked) mine.add(id);
    else mine.delete(id);
    all[me.id] = [...mine];
    const s = this.stats();
    s[id] = { plays: s[id]?.plays ?? 0, likes: Math.max(0, (s[id]?.likes ?? 0) + (liked ? 1 : -1)) };
    this.store.setItem(K.likes, JSON.stringify(all));
    this.write(K.stats, s);
  }

  /* friends */

  private requests(): FriendRequest[] {
    return this.read(K.requests, [] as FriendRequest[]);
  }

  async findByFriendCode(code: string) {
    const c = code.trim().toUpperCase();
    return Object.values(this.profiles()).find((p) => p.friendCode === c) ?? null;
  }

  async findPlayers(query: string): Promise<PlayerMatch[]> {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const me = this.me();
    const reqs = this.requests();
    const blocks = this.blocks();
    const relation = (id: string): FriendRelation => {
      if (blocks[me.id]?.includes(id)) return 'blocked';
      const between = reqs.filter((r) => (r.fromId === me.id && r.toId === id) || (r.fromId === id && r.toId === me.id));
      if (between.some((r) => r.status === 'accepted')) return 'friend';
      if (between.some((r) => r.status === 'pending' && r.fromId === me.id)) return 'sent';
      if (between.some((r) => r.status === 'pending' && r.fromId === id)) return 'incoming';
      return null;
    };
    return Object.values(this.profiles())
      .filter((p) => p.id !== me.id && !blocks[p.id]?.includes(me.id) && ((p.username ?? p.name).toLowerCase().startsWith(q) || p.name.toLowerCase().startsWith(q) || p.friendCode === q.toUpperCase()))
      .slice(0, 8)
      .map((p) => ({ profile: p, relation: relation(p.id) }));
  }

  async sendFriendRequest(toId: string): Promise<FriendRequestResult> {
    const me = this.me();
    if (toId === me.id) return 'self';
    if (!this.profiles()[toId]) return 'not-found';
    const blocks = this.blocks();
    if (blocks[me.id]?.includes(toId)) return 'blocked';
    if (blocks[toId]?.includes(me.id)) return 'sent'; // they blocked you: it quietly goes nowhere
    const reqs = this.requests();
    const between = reqs.filter((r) => (r.fromId === me.id && r.toId === toId) || (r.fromId === toId && r.toId === me.id));
    if (between.some((r) => r.status === 'accepted')) return 'already-friends';
    const theirs = between.find((r) => r.fromId === toId && r.status === 'pending');
    if (theirs) {
      theirs.status = 'accepted';
      this.write(K.requests, reqs);
      this.notify(toId, 'friend', { kind: 'accepted', fromId: me.id, name: me.name });
      return 'accepted';
    }
    if (between.some((r) => r.fromId === me.id && r.status === 'pending')) return 'already-sent';
    reqs.push({ id: uid(), fromId: me.id, toId, status: 'pending', createdAt: Date.now() });
    this.write(K.requests, reqs);
    this.notify(toId, 'friend', { kind: 'request', fromId: me.id, name: me.name });
    return 'sent';
  }

  async listFriendRequests() {
    const me = this.me();
    const pending = this.requests().filter((r) => r.status === 'pending');
    return { incoming: pending.filter((r) => r.toId === me.id), outgoing: pending.filter((r) => r.fromId === me.id) };
  }

  async respondFriendRequest(id: string, accept: boolean) {
    const me = this.me();
    const reqs = this.requests();
    const r = reqs.find((x) => x.id === id && x.toId === me.id);
    if (!r) return;
    r.status = accept ? 'accepted' : 'declined';
    this.write(K.requests, reqs);
    if (accept) this.notify(r.fromId, 'friend', { kind: 'accepted', fromId: me.id, name: me.name });
  }

  async listFriends() {
    const me = this.me();
    const all = this.profiles();
    const ids = new Set<string>();
    for (const r of this.requests()) {
      if (r.status !== 'accepted') continue;
      if (r.fromId === me.id) ids.add(r.toId);
      else if (r.toId === me.id) ids.add(r.fromId);
    }
    return [...ids].map((id) => all[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }

  async removeFriend(userId: string) {
    const me = this.me();
    const reqs = this.requests().filter(
      (r) => !((r.fromId === me.id && r.toId === userId) || (r.fromId === userId && r.toId === me.id)),
    );
    this.write(K.requests, reqs);
  }

  /* safety */

  private blocks(): Record<string, string[]> {
    return this.read(K.blocks, {} as Record<string, string[]>);
  }

  async blockPlayer(userId: string) {
    const me = this.me();
    if (userId === me.id || !this.profiles()[userId]) return;
    const all = this.blocks();
    all[me.id] = [userId, ...(all[me.id] ?? []).filter((x) => x !== userId)];
    this.write(K.blocks, all);
    await this.removeFriend(userId);
  }

  async unblockPlayer(userId: string) {
    const me = this.me();
    const all = this.blocks();
    all[me.id] = (all[me.id] ?? []).filter((x) => x !== userId);
    this.write(K.blocks, all);
  }

  async listBlocked() {
    const me = this.me();
    const profiles = this.profiles();
    return (this.blocks()[me.id] ?? []).map((id) => profiles[id]).filter(Boolean);
  }

  async reportPlayer(userId: string, reason: ReportReason, details = '', context = ''): Promise<ReportResult> {
    const me = this.me();
    if (userId === me.id || !this.profiles()[userId]) throw new Error('player not found');
    await this.blockPlayer(userId);
    const day = Date.now() - 864e5;
    const reports = this.read(K.reports, [] as { from: string; to: string; reason: ReportReason; details: string; context: string; at: number }[]);
    const today = reports.filter((r) => r.from === me.id && r.at > day);
    if (today.some((r) => r.to === userId)) return 'already';
    if (today.length >= 20) return 'limit';
    reports.push({ from: me.id, to: userId, reason, details: details.trim().slice(0, 500), context: context.slice(0, 120), at: Date.now() });
    this.write(K.reports, reports.slice(-200));
    return 'reported';
  }

  /* gems (offline mode: kept on this device; real-money purchases need the online server) */

  private wallets(): Record<string, LW> {
    return this.read(K.wallets, {} as Record<string, LW>);
  }

  private myWallet() {
    const me = this.me();
    const all = this.wallets();
    all[me.id] ??= { gems: STARTING_GEMS, lastDaily: 0, lastSpin: 0, day: '', rounds: 0, owned: [], passes: [] };
    return { all, w: all[me.id] };
  }

  private toWallet(w: LW): Wallet {
    const today = new Date().toDateString();
    return { gems: w.gems, canClaimDaily: Date.now() - w.lastDaily > 20 * 3600e3, canSpin: Date.now() - (w.lastSpin ?? 0) > 20 * 3600e3, roundsRewardedToday: w.day === today ? w.rounds : 0, owned: w.owned };
  }

  async wallet() {
    return this.toWallet(this.myWallet().w);
  }

  async claimDaily() {
    const { all, w } = this.myWallet();
    if (Date.now() - w.lastDaily > 20 * 3600e3) {
      w.gems += DAILY_GEMS;
      w.lastDaily = Date.now();
      this.write(K.wallets, all);
    }
    return this.toWallet(w);
  }

  async rewardRound() {
    const { all, w } = this.myWallet();
    const today = new Date().toDateString();
    if (w.day !== today) {
      w.day = today;
      w.rounds = 0;
    }
    if (w.rounds < MAX_ROUNDS_REWARDED) {
      w.rounds++;
      w.gems += ROUND_GEMS;
      this.write(K.wallets, all);
    }
    return this.toWallet(w);
  }

  async buyItem(itemId: string) {
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) throw new Error('no_such_item');
    const deal = localDailyDeal();
    const price = deal.itemId === itemId ? deal.dealPrice : item.price;
    const { all, w } = this.myWallet();
    if (!w.owned.includes(itemId)) {
      if (w.gems < price) throw new Error('not_enough_gems');
      w.gems -= price;
      w.owned.push(itemId);
      this.write(K.wallets, all);
    }
    return this.toWallet(w);
  }

  async spinWheel() {
    const { all, w } = this.myWallet();
    if (Date.now() - (w.lastSpin ?? 0) <= 20 * 3600e3) throw new Error('already_spun');
    const prize = rollWheel();
    w.gems += prize;
    w.lastSpin = Date.now();
    this.write(K.wallets, all);
    return { prize, wallet: this.toWallet(w) };
  }

  async dailyDeal() {
    return localDailyDeal();
  }

  async buyPass(gameId: string, passId: string) {
    const game = this.games()[gameId];
    const pass = game?.passes?.find((p) => p.id === passId);
    if (!pass) throw new Error('no_such_pass');
    const { all, w } = this.myWallet();
    const key = `${gameId}:${passId}`;
    w.passes ??= [];
    if (!w.passes.includes(key)) {
      if (w.gems < pass.price) throw new Error('not_enough_gems');
      w.gems -= pass.price;
      w.passes.push(key);
      this.write(K.wallets, all);
    }
    return this.myPassesSync(gameId);
  }

  private myPassesSync(gameId: string) {
    const { w } = this.myWallet();
    return (w.passes ?? []).filter((k) => k.startsWith(`${gameId}:`)).map((k) => k.slice(gameId.length + 1));
  }

  async myPasses(gameId: string) {
    return this.myPassesSync(gameId);
  }

  async shopItems() {
    return SHOP_ITEMS;
  }

  /** Plus needs real payments, so it's online only; offline there are no members. */
  async plusPlans() {
    return PLUS_PLANS;
  }

  async claimPlusGems() {
    return this.wallet();
  }

  async gemPacks() {
    return GEM_PACKS;
  }

  /* levels, quests, leaderboards (offline: kept on this device) */

  private allProgress(): Record<string, LocalProgress> {
    return this.read(K.progress, {} as Record<string, LocalProgress>);
  }

  private myProgressRec() {
    const me = this.me();
    const all = this.allProgress();
    all[me.id] = { ...emptyLocalProgress(), ...all[me.id] };
    return { all, p: all[me.id], me };
  }

  async myProgress() {
    const { p, me } = this.myProgressRec();
    rollDay(p, new Date());
    return toProgress(p, me.id, new Date());
  }

  async recordRound(r: RoundReport) {
    const { all, p, me } = this.myProgressRec();
    const reward = applyRound(p, r, me.id, new Date());
    this.addPassXp(reward.gained);
    if (reward.gems > 0) {
      const { all: wAll, w } = this.myWallet();
      w.gems += reward.gems;
      this.write(K.wallets, wAll);
    }
    if (reward.gained > 0 && r.score != null && r.label != null && r.gameId) {
      const scores = this.read(K.scores, {} as Record<string, Record<string, { score: number; label: string; at: number }>>);
      const g = (scores[r.gameId] ??= {});
      if (!g[me.id] || r.score > g[me.id].score) g[me.id] = { score: r.score, label: r.label, at: Date.now() };
      this.write(K.scores, scores);
    }
    this.write(K.progress, all);
    return reward;
  }

  async claimQuest(questId: string) {
    const { all, p, me } = this.myProgressRec();
    const xpBefore = p.xp;
    const res = claimLocalQuest(p, questId, me.id, new Date());
    this.write(K.progress, all);
    this.addPassXp(p.xp - xpBefore);
    const { all: wAll, w } = this.myWallet();
    w.gems += res.gems;
    this.write(K.wallets, wAll);
    return { progress: toProgress(p, me.id, new Date()), wallet: this.toWallet(w), levelUps: res.levelUps, badgesNew: res.badgesNew };
  }

  async gameLeaderboard(gameId: string): Promise<BoardRow[]> {
    const scores = this.read(K.scores, {} as Record<string, Record<string, { score: number; label: string; at: number }>>)[gameId] ?? {};
    const profiles = this.profiles();
    const prog = this.allProgress();
    return Object.entries(scores)
      .filter(([id]) => profiles[id])
      .sort((a, b) => b[1].score - a[1].score || a[1].at - b[1].at)
      .slice(0, 10)
      .map(([id, s]) => ({ userId: id, name: profiles[id].name, avatar: profiles[id].avatar, level: levelOf(prog[id]?.xp ?? 0), score: s.score, label: s.label }));
  }

  async topPlayers(ids?: string[]): Promise<BoardRow[]> {
    const profiles = this.profiles();
    return Object.entries(this.allProgress())
      .filter(([id, p]) => profiles[id] && p.xp > 0 && (!ids || ids.includes(id)))
      .sort((a, b) => b[1].xp - a[1].xp)
      .slice(0, 20)
      .map(([id, p]) => ({ userId: id, name: profiles[id].name, avatar: profiles[id].avatar, level: levelOf(p.xp), xp: p.xp, wins: p.wins }));
  }

  /* Forge Pass (offline: kept on this device, no Plus) */

  private passRec() {
    const me = this.me();
    const all = this.read(K.pass, {} as Record<string, LocalPass>);
    all[me.id] = freshLocalPass(all[me.id], new Date());
    return { all, p: all[me.id] };
  }

  private addPassXp(xp: number) {
    if (xp <= 0) return;
    const { all, p } = this.passRec();
    p.xp += xp;
    this.write(K.pass, all);
    // XP also counts for this week's league.
    const lg = this.leagueRec();
    lg.l.xp += xp;
    this.write(K.league, lg.all);
  }

  /** This player's offline league, moved on to this week (prizes from last week go to the wallet). */
  private leagueRec() {
    const me = this.me();
    const all = this.read(K.league, {} as Record<string, LocalLeague>);
    const { league, gems } = rollLocalLeague(all[me.id]);
    all[me.id] = league;
    if (gems > 0) {
      const { all: wAll, w } = this.myWallet();
      w.gems += gems;
      this.write(K.wallets, wAll);
    }
    this.write(K.league, all);
    return { all, l: league };
  }

  async myLeague(): Promise<LeagueBoard> {
    const { l } = this.leagueRec();
    const me = this.me();
    const week = leagueWeek();
    const rows = l.xp > 0 ? offlineRows(week, l.tier, l.xp) : [];
    for (const r of rows) if (r.me) Object.assign(r, { userId: me.id, name: me.name, avatar: me.avatar });
    return { week, endsAt: new Date(weekEnd(week)).toISOString(), tier: l.tier, joined: l.xp > 0, rows: rows.slice(0, GROUP_SIZE), promote: 5, demote: 5, last: l.last };
  }

  async myPass() {
    return toSeasonPass(this.passRec().p, new Date());
  }

  async buyPremiumPass() {
    const { all, p } = this.passRec();
    if (p.premium) throw new Error('already_premium');
    const { all: wAll, w } = this.myWallet();
    if (w.gems < PASS_PRICE) throw new Error('not_enough_gems');
    w.gems -= PASS_PRICE;
    p.premium = true;
    this.write(K.wallets, wAll);
    this.write(K.pass, all);
    return { pass: toSeasonPass(p, new Date()), wallet: this.toWallet(w) };
  }

  async buyPassTier() {
    const { all, p } = this.passRec();
    if (p.xp >= PASS_TIERS * PASS_TIER_XP) throw new Error('max_tier');
    const { all: wAll, w } = this.myWallet();
    if (w.gems < PASS_TIER_PRICE) throw new Error('not_enough_gems');
    w.gems -= PASS_TIER_PRICE;
    p.xp = Math.min(PASS_TIERS * PASS_TIER_XP, (Math.floor(p.xp / PASS_TIER_XP) + 1) * PASS_TIER_XP);
    this.write(K.wallets, wAll);
    this.write(K.pass, all);
    return { pass: toSeasonPass(p, new Date()), wallet: this.toWallet(w) };
  }

  async claimPass(tier: number | null, premium: boolean) {
    const { all, p } = this.passRec();
    const { all: wAll, w } = this.myWallet();
    const res = claimLocal(p, new Date(), tier, premium, (id) => w.owned.includes(id));
    w.gems += res.gems;
    w.owned.push(...res.items);
    this.write(K.wallets, wAll);
    this.write(K.pass, all);
    return { ...res, pass: toSeasonPass(p, new Date()), wallet: this.toWallet(w) };
  }

  /* realtime */

  channel(topic: string): RealtimeChannel {
    return new LocalChannel(topic, this.hub);
  }

  notify(userId: string, event: string, payload: unknown) {
    this.hub.post({ topic: `user:${userId}`, t: 'b', event, payload }, null);
  }
}

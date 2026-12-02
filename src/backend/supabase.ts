import { createClient, type RealtimeChannel as SbChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { GameDef } from '../game/types';
import type { DailyDeal, GemPack, ShopItem, Wallet } from '../game/shop';
import type { Backend, FriendRequest, FriendRequestResult, NewProfile, PresenceEntry, Profile, RealtimeChannel } from './types';

/**
 * Online backend: players on any device share games, friends, Gems and
 * realtime game servers through Supabase.
 *
 * Accounts need no email or password: each player gets an id plus a random
 * secret kept on their device. Every server function checks the secret, so
 * nobody can act as someone else. A "login code" (id.secret) lets a player
 * sign in to the same account on another device.
 */

interface Account {
  secret: string;
  profile: Profile;
}

const K = { accounts: 'pf:online:accounts', last: 'pf:online:last', me: 'pf:online:me' };

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
}

function toProfile(row: any): Profile {
  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    interests: row.interests ?? [],
    friendCode: row.friend_code,
    createdAt: Date.parse(row.created_at) || Date.now(),
  };
}

class SupabaseChannel implements RealtimeChannel {
  private ch: SbChannel;
  private handlers = new Map<string, Set<(p: any) => void>>();
  private presenceCbs = new Set<() => void>();
  private subscribed = false;
  private pendingTrack: Record<string, unknown> | null = null;
  private mine: Record<string, unknown> | null = null;
  private bound = new Set<string>();

  constructor(
    readonly topic: string,
    private sb: SupabaseClient,
  ) {
    this.ch = sb.channel(topic, { config: { broadcast: { self: false, ack: false }, presence: { key: Math.random().toString(36).slice(2) } } });
    this.ch.on('presence', { event: 'sync' }, () => this.presenceCbs.forEach((cb) => cb()));
  }

  private bind(event: string) {
    if (this.bound.has(event)) return;
    this.bound.add(event);
    this.ch.on('broadcast', { event }, (msg) => this.handlers.get(event)?.forEach((cb) => cb(msg.payload)));
  }

  subscribe(): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          resolve();
        }
      };
      setTimeout(finish, 8000); // don't hang the UI if the network is slow
      this.ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.subscribed = true;
          if (this.pendingTrack) void this.ch.track(this.pendingTrack);
          this.pendingTrack = null;
          finish();
        }
      });
    });
  }

  send(event: string, payload: unknown) {
    if (this.subscribed) void this.ch.send({ type: 'broadcast', event, payload });
  }

  on(event: string, cb: (payload: any) => void) {
    this.bind(event);
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(cb);
    return () => set!.delete(cb);
  }

  track(state: Record<string, unknown>) {
    this.mine = state;
    if (this.subscribed) void this.ch.track(state);
    else this.pendingTrack = state;
    this.presenceCbs.forEach((cb) => cb());
  }

  untrack() {
    this.mine = null;
    if (this.subscribed) void this.ch.untrack();
  }

  presence(): PresenceEntry[] {
    const out: PresenceEntry[] = [];
    const state = this.ch.presenceState() as Record<string, Record<string, unknown>[]>;
    for (const [key, metas] of Object.entries(state)) for (const m of metas) out.push({ key, state: m });
    // Our own state may not be echoed back yet right after tracking.
    if (this.mine && !out.some((e) => JSON.stringify({ ...e.state, presence_ref: undefined }) === JSON.stringify({ ...this.mine, presence_ref: undefined }))) {
      const pid = (this.mine as { pid?: string; userId?: string }).pid ?? (this.mine as { userId?: string }).userId;
      if (!out.some((e) => (e.state as { pid?: string; userId?: string }).pid === pid || (e.state as { userId?: string }).userId === pid))
        out.push({ key: 'me', state: this.mine });
    }
    return out;
  }

  onPresence(cb: () => void) {
    this.presenceCbs.add(cb);
    return () => this.presenceCbs.delete(cb);
  }

  leave() {
    this.handlers.clear();
    this.presenceCbs.clear();
    void this.sb.removeChannel(this.ch);
  }
}

export class SupabaseBackend implements Backend {
  readonly kind = 'online' as const;
  private sb: SupabaseClient;
  private listeners = new Set<() => void>();

  constructor(url: string, key: string) {
    this.sb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 40 } },
    });
    // Refresh the cached profile in the background so name/avatar stay current.
    const acc = this.account();
    if (acc) void this.rpc('get_me', {}).then((row) => row && this.storeProfile(toProfile(row))).catch(() => {});
  }

  /* ---------- plumbing ---------- */

  private accounts(): Record<string, Account> {
    return readJSON(K.accounts, {} as Record<string, Account>);
  }

  private account(): Account | null {
    const all = this.accounts();
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(K.me) ?? localStorage.getItem(K.last);
    } catch {
      /* storage blocked */
    }
    return (id && all[id]) || null;
  }

  private storeProfile(p: Profile, secret?: string) {
    const all = this.accounts();
    const prev = all[p.id];
    all[p.id] = { secret: secret ?? prev?.secret ?? '', profile: p };
    writeJSON(K.accounts, all);
    this.emit();
  }

  private setCurrent(id: string) {
    try {
      sessionStorage.setItem(K.me, id);
      localStorage.setItem(K.last, id);
    } catch {
      /* storage blocked */
    }
    this.emit();
  }

  private async rpc<T = any>(fn: string, args: Record<string, unknown>, signedIn = true): Promise<T> {
    const acc = this.account();
    if (signedIn && !acc) throw new Error('Not signed in');
    const params = signedIn ? { p_id: acc!.profile.id, p_secret: acc!.secret, ...args } : args;
    const { data, error } = await this.sb.rpc(fn, params);
    if (error) throw new Error(error.message);
    return data as T;
  }

  private emit() {
    this.listeners.forEach((cb) => cb());
  }

  onDataChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  touch() {
    this.emit();
  }

  /* ---------- identity ---------- */

  currentUser() {
    return this.account()?.profile ?? null;
  }

  savedProfiles() {
    return Object.values(this.accounts()).map((a) => a.profile);
  }

  async createProfile(p: NewProfile) {
    const res = await this.rpc<{ profile: any; secret: string }>('create_profile', { p_name: p.name, p_avatar: p.avatar, p_interests: p.interests }, false);
    const profile = toProfile(res.profile);
    this.storeProfile(profile, res.secret);
    this.setCurrent(profile.id);
    return profile;
  }

  async switchProfile(id: string) {
    const acc = this.accounts()[id];
    if (!acc) throw new Error('No such player on this device');
    this.setCurrent(id);
    return acc.profile;
  }

  async updateProfile(patch: Partial<NewProfile>) {
    const me = this.currentUser()!;
    const row = await this.rpc('update_profile', {
      p_name: patch.name ?? me.name,
      p_avatar: patch.avatar ?? me.avatar,
      p_interests: patch.interests ?? me.interests,
    });
    const p = toProfile(row);
    this.storeProfile(p);
    return p;
  }

  async signOut() {
    try {
      sessionStorage.removeItem(K.me);
      localStorage.removeItem(K.last);
    } catch {
      /* storage blocked */
    }
    this.emit();
  }

  loginCode() {
    const acc = this.account();
    return acc ? `${acc.profile.id}.${acc.secret}` : null;
  }

  async signInWithCode(code: string) {
    const [id, secret] = code.trim().split('.');
    if (!id || !secret) throw new Error('That login code doesn’t look right.');
    const { data, error } = await this.sb.rpc('get_me', { p_id: id, p_secret: secret });
    if (error || !data) throw new Error('That login code doesn’t work.');
    const p = toProfile(data);
    this.storeProfile(p, secret);
    this.setCurrent(p.id);
    return p;
  }

  async getProfile(id: string) {
    const { data } = await this.sb.from('profiles').select('*').eq('id', id).maybeSingle();
    return data ? toProfile(data) : null;
  }

  /* ---------- games ---------- */

  async listPublishedGames() {
    const { data, error } = await this.sb.from('games').select('def').eq('published', true).order('updated_at', { ascending: false }).limit(120);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => r.def as GameDef);
  }

  async listMyGames() {
    return ((await this.rpc<GameDef[]>('my_games', {})) ?? []) as GameDef[];
  }

  async getGame(id: string) {
    const { data } = await this.sb.from('games').select('def').eq('id', id).maybeSingle();
    if (data) return data.def as GameDef;
    if (!this.account()) return null;
    return (await this.listMyGames()).find((g) => g.id === id) ?? null;
  }

  async saveGame(def: GameDef) {
    const saved = await this.rpc<GameDef>('save_game', { p_game: def });
    this.emit();
    return saved;
  }

  async deleteGame(id: string) {
    await this.rpc('delete_game', { p_game_id: id });
    this.emit();
  }

  async recordPlay(id: string) {
    await this.rpc('record_play', { p_game_id: id }, false).catch(() => {});
  }

  async gameStats() {
    const { data } = await this.sb.from('game_stats').select('*').limit(1000);
    const out: Record<string, { plays: number; likes: number }> = {};
    for (const r of data ?? []) out[r.game_id] = { plays: r.plays, likes: r.likes };
    return out;
  }

  async likedGames() {
    if (!this.account()) return new Set<string>();
    return new Set((await this.rpc<string[]>('my_likes', {})) ?? []);
  }

  async setLiked(id: string, liked: boolean) {
    await this.rpc('set_liked', { p_game_id: id, p_liked: liked });
    this.emit();
  }

  /* ---------- friends ---------- */

  async findByFriendCode(code: string) {
    const { data } = await this.sb.from('profiles').select('*').eq('friend_code', code.trim().toUpperCase()).maybeSingle();
    return data ? toProfile(data) : null;
  }

  async sendFriendRequest(toId: string) {
    const r = await this.rpc<FriendRequestResult>('send_friend_request', { p_to: toId });
    const me = this.currentUser()!;
    if (r === 'sent' || r === 'accepted') this.notify(toId, 'friend', { kind: r === 'sent' ? 'request' : 'accepted', fromId: me.id, name: me.name });
    this.emit();
    return r;
  }

  async listFriendRequests() {
    return await this.rpc<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }>('friend_requests_for', {});
  }

  async respondFriendRequest(id: string, accept: boolean) {
    const reqs = await this.listFriendRequests();
    await this.rpc('respond_friend_request', { p_req: id, p_accept: accept });
    const r = reqs.incoming.find((x) => x.id === id);
    const me = this.currentUser()!;
    if (r && accept) this.notify(r.fromId, 'friend', { kind: 'accepted', fromId: me.id, name: me.name });
    this.emit();
  }

  async listFriends() {
    return ((await this.rpc<any[]>('my_friends', {})) ?? []).map(toProfile);
  }

  async removeFriend(userId: string) {
    await this.rpc('remove_friend', { p_other: userId });
    this.emit();
  }

  /* ---------- gems ---------- */

  async wallet() {
    return await this.rpc<Wallet>('my_wallet', {});
  }

  async claimDaily() {
    const w = await this.rpc<Wallet>('claim_daily', {});
    this.emit();
    return w;
  }

  async rewardRound() {
    return await this.rpc<Wallet>('reward_round', {});
  }

  async buyItem(itemId: string) {
    const w = await this.rpc<Wallet>('buy_item', { p_item: itemId });
    this.emit();
    return w;
  }

  async spinWheel() {
    const r = await this.rpc<{ prize: number; wallet: Wallet }>('spin_wheel', {});
    this.emit();
    return r;
  }

  async dailyDeal() {
    const { data, error } = await this.sb.rpc('daily_deal');
    if (error) throw new Error(error.message);
    return data as DailyDeal;
  }

  async buyPass(gameId: string, passId: string) {
    const r = await this.rpc<string[]>('buy_pass', { p_game: gameId, p_pass: passId });
    this.emit();
    return r ?? [];
  }

  async myPasses(gameId: string) {
    if (!this.account()) return [];
    return (await this.rpc<string[]>('my_passes', { p_game: gameId })) ?? [];
  }

  async shopItems() {
    const { data } = await this.sb.from('shop_items').select('*').order('price');
    return (data ?? []) as ShopItem[];
  }

  async gemPacks() {
    const { data } = await this.sb.from('gem_packs').select('*').order('once_per_player', { ascending: false }).order('amount_cents');
    return (data ?? []) as GemPack[];
  }

  async checkout(packId: string, guardianEmail: string) {
    const acc = this.account();
    if (!acc) throw new Error('Not signed in');
    const { data, error } = await this.sb.functions.invoke('create-checkout', {
      body: { userId: acc.profile.id, secret: acc.secret, packId, guardianEmail, returnUrl: location.href.split('#')[0] },
    });
    if (error) {
      let code = 'payments_unavailable';
      try {
        const body = await (error as { context?: Response }).context?.json();
        code = body?.error ?? code;
      } catch {
        /* no body */
      }
      throw new Error(code);
    }
    return (data as { url: string }).url;
  }

  /* ---------- realtime ---------- */

  channel(topic: string): RealtimeChannel {
    return new SupabaseChannel(topic, this.sb);
  }

  notify(userId: string, event: string, payload: unknown) {
    const ch = this.sb.channel(`user:${userId}`, { config: { broadcast: { self: false } } });
    void ch
      .httpSend(event, payload)
      .catch(() => {})
      .finally(() => void this.sb.removeChannel(ch));
  }
}

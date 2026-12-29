import { createClient, type RealtimeChannel as SbChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { GameDef } from '../game/types';
import type { DailyDeal, GemPack, ShopItem, Wallet } from '../game/shop';
import type { BoardRow, Progress, RoundReport, RoundReward } from '../game/progress';
import type { PassClaim, SeasonPass } from '../game/pass';
import type { LeagueBoard } from '../game/league';
import type { Backend, FriendRelation, FriendRequest, FriendRequestResult, NewProfile, PresenceEntry, Profile, RealtimeChannel, ReportReason, ReportResult } from './types';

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

function toProfile(row: any, extra: Partial<Profile> = {}): Profile {
  return {
    ...extra,
    id: row.id,
    username: row.username ?? extra.username,
    name: row.username ?? row.name,
    avatar: row.avatar,
    interests: row.interests ?? [],
    friendCode: row.friend_code,
    plusUntil: row.plus_until ? Date.parse(row.plus_until) : null,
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
          // Also after every automatic re-join (bad network, phone woke up): the server forgot who
          // was here, so tell it again — otherwise friends stop seeing each other.
          this.subscribed = true;
          const state = this.pendingTrack ?? this.mine;
          this.pendingTrack = null;
          if (state) void this.ch.track(state);
          this.presenceCbs.forEach((cb) => cb());
          finish();
        } else {
          // CHANNEL_ERROR / TIMED_OUT / CLOSED: realtime keeps retrying by itself. Don't send meanwhile
          // (sending while not joined goes over slow HTTP instead).
          this.subscribed = false;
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
    // A phone that slept or changed network may hold a dead connection for half a minute before
    // noticing. Check it right away when the app comes back, so rooms and presence recover fast.
    const wake = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const rt = this.sb.realtime;
      if (!rt.isConnected()) rt.connect();
      else void rt.sendHeartbeat().catch(() => {});
    };
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('online', wake);
    }
    // Refresh the cached profile in the background so name/avatar stay current.
    const acc = this.account();
    if (acc)
      void this.rpc('get_me', {})
        .then((row) => row && this.storeProfile(toProfile(row, { gender: acc.profile.gender, under13: acc.profile.under13 })))
        .catch((e) => {
          // Logged out elsewhere (e.g. password reset): forget this device's session.
          if (String(e?.message).includes('not_signed_in')) void this.signOut();
        });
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

  async createAccount(a: import('./types').NewAccount) {
    const res = await this.rpc<{ profile: any; secret: string; recoveryCode: string; under13: boolean }>(
      'create_account',
      {
        p_username: a.username.trim(),
        p_password: a.password,
        p_email: a.email?.trim() || null,
        p_birth_date: a.birthDate,
        p_gender: a.gender,
        p_avatar: a.avatar,
        p_interests: a.interests,
      },
      false,
    );
    const profile = toProfile(res.profile, { gender: a.gender, under13: res.under13 });
    this.storeProfile(profile, res.secret);
    this.setCurrent(profile.id);
    return { profile, recoveryCode: res.recoveryCode };
  }

  private async finishLogin(res: { profile: any; secret: string; under13: boolean }) {
    const base = toProfile(res.profile, { under13: res.under13 });
    this.storeProfile(base, res.secret);
    this.setCurrent(base.id);
    const info = await this.accountInfo().catch(() => null);
    const p = { ...base, gender: info?.gender, under13: info?.under13 ?? res.under13 };
    this.storeProfile(p, res.secret);
    return p;
  }

  async login(login: string, password: string) {
    return this.finishLogin(await this.rpc('login', { p_login: login.trim(), p_password: password }, false));
  }

  async resetPassword(username: string, recoveryCode: string, newPassword: string) {
    return this.finishLogin(await this.rpc('reset_password', { p_username: username.trim(), p_recovery: recoveryCode, p_new_password: newPassword }, false));
  }

  async usernameAvailable(username: string) {
    return !!(await this.rpc<boolean>('username_available', { p_username: username.trim() }, false));
  }

  async accountInfo() {
    return await this.rpc<import('./types').AccountInfo>('my_account', {});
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
    const p = toProfile(row, { gender: me.gender, under13: me.under13 });
    this.storeProfile(p);
    return p;
  }

  async signOut() {
    const acc = this.account();
    if (acc) {
      await this.rpc('logout', {}).catch(() => {});
      const all = this.accounts();
      delete all[acc.profile.id];
      writeJSON(K.accounts, all);
    }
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

  async findPlayers(query: string) {
    const rows = (await this.rpc<any[]>('find_players', { p_query: query })) ?? [];
    return rows.map((r) => ({ profile: toProfile(r), relation: (r.relation ?? null) as FriendRelation }));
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
    return ((await this.rpc<any[]>('my_friends', {})) ?? []).map((r) => toProfile(r));
  }

  async removeFriend(userId: string) {
    await this.rpc('remove_friend', { p_other: userId });
    this.emit();
  }

  /* ---------- safety ---------- */

  async blockPlayer(userId: string) {
    await this.rpc('block_player', { p_other: userId });
    this.emit();
  }

  async unblockPlayer(userId: string) {
    await this.rpc('unblock_player', { p_other: userId });
    this.emit();
  }

  async listBlocked() {
    return ((await this.rpc<any[]>('my_blocks', {})) ?? []).map((r) => toProfile(r));
  }

  async reportPlayer(userId: string, reason: ReportReason, details = '', context = '') {
    const r = await this.rpc<ReportResult>('report_player', { p_other: userId, p_reason: reason, p_details: details, p_context: context });
    this.emit();
    return r;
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

  async plusPlans() {
    const { data } = await this.sb.from('plus_plans').select('*').order('days');
    return (data ?? []) as import('../game/shop').PlusPlan[];
  }

  async claimPlusGems() {
    const w = await this.rpc<Wallet>('claim_plus_gems', {});
    this.emit();
    return w;
  }

  /* ---------- levels, quests, leaderboards ---------- */

  async myProgress() {
    return await this.rpc<Progress>('my_progress', {});
  }

  async recordRound(r: RoundReport) {
    const res = await this.rpc<RoundReward>('record_round', {
      p_game: r.gameId,
      p_mode: r.mode,
      p_rank: r.rank,
      p_players: r.players,
      p_humans: r.humans,
      p_coins: r.coins,
      p_kos: r.kos,
      p_quiz: r.quiz,
      p_finished: r.finished,
      p_score: r.score,
      p_label: r.label,
    });
    this.emit();
    return res;
  }

  async claimQuest(questId: string) {
    const res = await this.rpc<{ progress: Progress; wallet: Wallet; levelUps: number; badgesNew: string[] }>('claim_quest', { p_quest: questId });
    this.emit();
    return res;
  }

  async gameLeaderboard(gameId: string) {
    const { data, error } = await this.sb.rpc('game_leaderboard', { p_game: gameId });
    if (error) throw new Error(error.message);
    return (data ?? []) as BoardRow[];
  }

  async topPlayers(ids?: string[]) {
    const { data, error } = await this.sb.rpc('top_players', { p_ids: ids ?? null });
    if (error) throw new Error(error.message);
    return (data ?? []) as BoardRow[];
  }

  /* ---------- Forge Pass ---------- */

  async myLeague() {
    return await this.rpc<LeagueBoard>('league_board', {});
  }

  async myPass() {
    return await this.rpc<SeasonPass>('my_pass', {});
  }

  async buyPremiumPass() {
    const r = await this.rpc<{ pass: SeasonPass; wallet: Wallet }>('buy_premium_pass', {});
    this.emit();
    return r;
  }

  async buyPassTier() {
    const r = await this.rpc<{ pass: SeasonPass; wallet: Wallet }>('buy_pass_tier', {});
    this.emit();
    return r;
  }

  async claimPass(tier: number | null, premium: boolean) {
    const r = await this.rpc<PassClaim & { wallet: Wallet }>('claim_pass', { p_tier: tier, p_premium: premium });
    this.emit();
    return r;
  }

  async checkout(target: { packId?: string; itemId?: string; planId?: string }, payer: { phone: string; email?: string }) {
    const acc = this.account();
    if (!acc) throw new Error('Not signed in');
    const { data, error } = await this.sb.functions.invoke('create-checkout', {
      body: { userId: acc.profile.id, secret: acc.secret, ...target, phone: payer.phone, email: payer.email, returnUrl: location.href.split('?')[0].split('#')[0] },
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
    const { paymentSessionId, mode } = data as { paymentSessionId: string; mode: 'production' | 'sandbox' };
    const Cashfree = await loadCashfree();
    await Cashfree({ mode }).checkout({ paymentSessionId, redirectTarget: '_self' });
  }

  async claimReferral(code: string) {
    const r = await this.rpc<{ ok: boolean; referrer?: string; referrerId?: string; reason?: string }>('claim_referral', { p_code: code });
    const me = this.currentUser();
    if (r?.ok && r.referrerId && me) this.notify(r.referrerId, 'friend', { kind: 'joined', fromId: me.id, name: me.name });
    this.emit();
    return r;
  }

  async myReferrals() {
    return (await this.rpc<number>('my_referrals', {})) ?? 0;
  }

  async confirmPayment(orderId: string) {
    const { data, error } = await this.sb.functions.invoke('confirm-payment', { body: { orderId } });
    if (error) return 'unknown';
    const me = this.account();
    if (me) {
      const row = await this.rpc('get_me', {}).catch(() => null);
      if (row) this.storeProfile(toProfile(row, { gender: me.profile.gender, under13: me.profile.under13 }));
    }
    this.emit();
    return String((data as { status?: string })?.status ?? 'unknown');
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

/** Cashfree's checkout script, loaded only when someone pays. */
let cashfreeScript: Promise<any> | null = null;
function loadCashfree(): Promise<(o: { mode: string }) => { checkout: (o: object) => Promise<unknown> }> {
  cashfreeScript ??= new Promise((resolve, reject) => {
    const w = window as unknown as { Cashfree?: unknown };
    if (w.Cashfree) return resolve(w.Cashfree);
    const el = document.createElement('script');
    el.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    el.onload = () => resolve((window as unknown as { Cashfree: unknown }).Cashfree);
    el.onerror = () => {
      cashfreeScript = null;
      reject(new Error('gateway_error'));
    };
    document.head.appendChild(el);
  });
  return cashfreeScript;
}

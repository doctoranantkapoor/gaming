import type { Avatar, Gender } from '../game/avatar';
import type { CategoryId, GameDef } from '../game/types';
import type { DailyDeal, GemPack, PlusPlan, ShopItem, Wallet } from '../game/shop';
import type { BoardRow, Progress, RoundReport, RoundReward } from '../game/progress';
import type { PassClaim, SeasonPass } from '../game/pass';
import type { LeagueBoard } from '../game/league';

export interface Profile {
  id: string;
  name: string;
  avatar: Avatar;
  /** Short code other players type to add you as a friend. */
  friendCode: string;
  /** Kinds of game this player said they like (asked at sign-up). */
  interests: CategoryId[];
  createdAt: number;
  /** PlayForge Plus membership end (ms). Public so others see the gold tag. */
  plusUntil?: number | null;
  /** Your own account details (only known for the signed-in player). */
  username?: string;
  gender?: Gender;
  under13?: boolean;
}

export interface NewAccount {
  username: string;
  password: string;
  email?: string;
  /** YYYY-MM-DD */
  birthDate: string;
  gender: Gender;
  avatar: Avatar;
  interests: CategoryId[];
}

export interface AccountInfo {
  hasAccount: boolean;
  email?: string | null;
  gender?: Gender;
  birthYear?: number;
  under13?: boolean;
}

export interface FriendRequest {
  id: string;
  fromId: string;
  toId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

export interface PresenceEntry<S = Record<string, unknown>> {
  key: string;
  state: S;
}

/**
 * A realtime topic: broadcast messages plus "presence" (who is here right now).
 * Shaped after Supabase Realtime channels so an online backend can plug in directly.
 */
export interface RealtimeChannel {
  readonly topic: string;
  subscribe(): Promise<void>;
  send(event: string, payload: unknown): void;
  on(event: string, cb: (payload: any) => void): () => void;
  track(state: Record<string, unknown>): void;
  untrack(): void;
  /** Everyone currently here, including yourself if you track. */
  presence(): PresenceEntry[];
  onPresence(cb: () => void): () => void;
  leave(): void;
}

export type FriendRequestResult = 'sent' | 'accepted' | 'already-friends' | 'already-sent' | 'self' | 'not-found' | 'blocked';

/** How you're connected to another player. */
export type FriendRelation = 'friend' | 'sent' | 'incoming' | 'blocked' | null;

/** Why a player is being reported. */
export type ReportReason = 'bad-words' | 'bullying' | 'cheating' | 'unsafe' | 'bad-name' | 'other';
/** 'already': you reported this player today. 'limit': too many reports today. */
export type ReportResult = 'reported' | 'already' | 'limit';
export interface PlayerMatch {
  profile: Profile;
  relation: FriendRelation;
}

export interface NewProfile {
  name: string;
  avatar: Avatar;
  interests: CategoryId[];
}

export interface Backend {
  kind: 'local' | 'online';

  currentUser(): Profile | null;
  createAccount(a: NewAccount): Promise<{ profile: Profile; recoveryCode: string }>;
  login(login: string, password: string): Promise<Profile>;
  resetPassword(username: string, recoveryCode: string, newPassword: string): Promise<Profile>;
  usernameAvailable(username: string): Promise<boolean>;
  accountInfo(): Promise<AccountInfo>;
  /** Other players saved on this device (local backend only). */
  savedProfiles(): Profile[];
  createProfile(p: NewProfile): Promise<Profile>;
  switchProfile(id: string): Promise<Profile>;
  updateProfile(patch: Partial<NewProfile>): Promise<Profile>;
  signOut(): Promise<void>;

  listPublishedGames(): Promise<GameDef[]>;
  listMyGames(): Promise<GameDef[]>;
  getGame(id: string): Promise<GameDef | null>;
  saveGame(def: GameDef): Promise<GameDef>;
  deleteGame(id: string): Promise<void>;
  recordPlay(id: string): Promise<void>;
  /** Plays and likes for any game, including built-in ones. */
  gameStats(): Promise<Record<string, { plays: number; likes: number }>>;
  likedGames(): Promise<Set<string>>;
  setLiked(id: string, liked: boolean): Promise<void>;

  getProfile(id: string): Promise<Profile | null>;
  findByFriendCode(code: string): Promise<Profile | null>;
  /** Find players by username, name or friend code (at least 2 letters). */
  findPlayers(query: string): Promise<PlayerMatch[]>;
  sendFriendRequest(toId: string): Promise<FriendRequestResult>;
  listFriendRequests(): Promise<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }>;
  respondFriendRequest(id: string, accept: boolean): Promise<void>;
  listFriends(): Promise<Profile[]>;
  removeFriend(userId: string): Promise<void>;

  /* Safety: blocking hides their chat and emotes, ends the friendship and stops friend requests. */
  blockPlayer(userId: string): Promise<void>;
  unblockPlayer(userId: string): Promise<void>;
  listBlocked(): Promise<Profile[]>;
  /** Report a player for review. Reporting also blocks them. */
  reportPlayer(userId: string, reason: ReportReason, details?: string, context?: string): Promise<ReportResult>;

  /* Gems */
  wallet(): Promise<Wallet>;
  claimDaily(): Promise<Wallet>;
  rewardRound(): Promise<Wallet>;
  buyItem(itemId: string): Promise<Wallet>;
  spinWheel(): Promise<{ prize: number; wallet: Wallet }>;
  dailyDeal(): Promise<DailyDeal>;
  /** Game passes (perks sold inside player-made games). */
  buyPass(gameId: string, passId: string): Promise<string[]>;
  myPasses(gameId: string): Promise<string[]>;
  shopItems(): Promise<ShopItem[]>;
  gemPacks(): Promise<GemPack[]>;
  /** Pay real money (Cashfree) for a gem pack/bundle or one item; opens the payment page. Online only. */
  checkout?(target: { packId?: string; itemId?: string; planId?: string }, payer: { phone: string; email?: string }): Promise<void>;
  /** PlayForge Plus */
  plusPlans(): Promise<PlusPlan[]>;
  claimPlusGems(): Promise<Wallet>;
  /** After returning from the payment page: credits the purchase if it was paid. */
  confirmPayment?(orderId: string): Promise<string>;

  /* Levels, quests, badges, leaderboards */
  myProgress(): Promise<Progress>;
  /** Report your own result when a round ends: XP, quest progress, badges, personal best. */
  recordRound(r: RoundReport): Promise<RoundReward>;
  claimQuest(questId: string): Promise<{ progress: Progress; wallet: Wallet; levelUps: number; badgesNew: string[] }>;
  /** Best scores for one game (top 10). */
  gameLeaderboard(gameId: string): Promise<BoardRow[]>;
  /** Highest-level players overall, or only among the given players. */
  topPlayers(ids?: string[]): Promise<BoardRow[]>;

  /* Forge Pass (monthly season pass) */
  myPass(): Promise<SeasonPass>;
  /** This week's league group and how last week went. */
  myLeague(): Promise<LeagueBoard>;
  buyPremiumPass(): Promise<{ pass: SeasonPass; wallet: Wallet }>;
  buyPassTier(): Promise<{ pass: SeasonPass; wallet: Wallet }>;
  /** Claim one reward, or everything available when tier is null. */
  claimPass(tier: number | null, premium: boolean): Promise<PassClaim & { wallet: Wallet }>;

  /** A code to sign in to this same account on another device (online only). */
  loginCode?(): string | null;
  signInWithCode?(code: string): Promise<Profile>;
  /** Invite & earn: claim a friend's invite code right after signing up (both get Gems). */
  claimReferral?(code: string): Promise<{ ok: boolean; referrer?: string; referrerId?: string; reason?: string }>;
  myReferrals?(): Promise<number>;
  /** Ask listeners to refresh (e.g. after a friend request arrives). */
  touch?(): void;

  channel(topic: string): RealtimeChannel;
  /** Fire-and-forget message to one player's personal inbox (invites, friend requests). */
  notify(userId: string, event: string, payload: unknown): void;
  /** Called when stored data (friends, games, profile) may have changed. */
  onDataChange(cb: () => void): () => void;
}

import type { Avatar } from '../game/avatar';
import type { CategoryId, GameDef } from '../game/types';
import type { DailyDeal, GemPack, ShopItem, Wallet } from '../game/shop';

export interface Profile {
  id: string;
  name: string;
  avatar: Avatar;
  /** Short code other players type to add you as a friend. */
  friendCode: string;
  /** Kinds of game this player said they like (asked at sign-up). */
  interests: CategoryId[];
  createdAt: number;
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

export type FriendRequestResult = 'sent' | 'accepted' | 'already-friends' | 'already-sent' | 'self' | 'not-found';

export interface NewProfile {
  name: string;
  avatar: Avatar;
  interests: CategoryId[];
}

export interface Backend {
  kind: 'local' | 'online';

  currentUser(): Profile | null;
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
  sendFriendRequest(toId: string): Promise<FriendRequestResult>;
  listFriendRequests(): Promise<{ incoming: FriendRequest[]; outgoing: FriendRequest[] }>;
  respondFriendRequest(id: string, accept: boolean): Promise<void>;
  listFriends(): Promise<Profile[]>;
  removeFriend(userId: string): Promise<void>;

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
  /** Start a real-money checkout; resolves to the payment page URL. Online only. */
  checkout?(packId: string, guardianEmail: string): Promise<string>;

  /** A code to sign in to this same account on another device (online only). */
  loginCode?(): string | null;
  signInWithCode?(code: string): Promise<Profile>;
  /** Ask listeners to refresh (e.g. after a friend request arrives). */
  touch?(): void;

  channel(topic: string): RealtimeChannel;
  /** Fire-and-forget message to one player's personal inbox (invites, friend requests). */
  notify(userId: string, event: string, payload: unknown): void;
  /** Called when stored data (friends, games, profile) may have changed. */
  onDataChange(cb: () => void): () => void;
}

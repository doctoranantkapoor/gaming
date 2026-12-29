import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { GAME_NAME } from './titan/brand';
import type { Wallet } from './game/shop';
import { LocalBackend, shortCode } from './backend/local';
import { SupabaseBackend } from './backend/supabase';
import type { Backend } from './backend/types';
import type { Profile } from './backend/types';
import { BUILTIN_GAMES, findBuiltin } from './game/builtins';
import { normalizeGame, type GameDef } from './game/types';
import { OnlineService } from './net/online';
import { blocked } from './net/blocked';

/**
 * App-wide singletons. With Supabase settings (VITE_SUPABASE_URL / VITE_SUPABASE_KEY)
 * the app is online: players on any device play together. Without them it runs
 * fully on this device (tabs and windows can still play together).
 */
const SB_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const backend: Backend = SB_URL && SB_KEY ? new SupabaseBackend(SB_URL, SB_KEY) : new LocalBackend();
export const online = new OnlineService(backend);

/* ---------------- routing (hash based, works on any static host) ---------------- */

export function nav(path: string) {
  if (location.hash !== `#${path}`) location.hash = path;
}

function readRoute() {
  const h = location.hash.replace(/^#/, '') || '/';
  return h.split('/').filter(Boolean);
}

export function useRoute(): string[] {
  const [r, setR] = useState(readRoute);
  useEffect(() => {
    const on = () => {
      setR(readRoute());
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return r;
}

/* ---------------- toasts ---------------- */

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}
let toasts: Toast[] = [];
const toastSubs = new Set<() => void>();
let tid = 0;
export function toast(text: string, action?: Toast['action'], ms = 4500) {
  const t = { id: ++tid, text, action };
  toasts = [...toasts, t];
  toastSubs.forEach((s) => s());
  setTimeout(() => dismissToast(t.id), action ? ms * 2 : ms);
}
export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  toastSubs.forEach((s) => s());
}
export function useToasts() {
  return useSyncExternalStore(
    (cb) => {
      toastSubs.add(cb);
      return () => toastSubs.delete(cb);
    },
    () => toasts,
  );
}

/* ---------------- data hooks ---------------- */

/** Re-render when stored data changes (any tab). */
export function useDataVersion() {
  const [v, setV] = useState(0);
  useEffect(() => {
    const off = backend.onDataChange(() => setV((x) => x + 1));
    return () => {
      off();
    };
  }, []);
  return v;
}

export function useMe(): Profile | null {
  const v = useDataVersion();
  const [me, setMe] = useState(() => backend.currentUser());
  useEffect(() => setMe(backend.currentUser()), [v]);
  return me;
}

/* ---------------- blocked players ---------------- */

/** Load the players you blocked (call after logging in). */
export async function loadBlocked() {
  try {
    blocked.set((await backend.listBlocked()).map((p) => p.id));
  } catch {
    /* offline: keep what we have */
  }
}

/** Players you blocked, live. */
export function useBlocked(): ReadonlySet<string> {
  return useSyncExternalStore(blocked.subscribe, blocked.snapshot);
}

export async function blockPlayer(userId: string) {
  await backend.blockPlayer(userId);
  blocked.add(userId);
}

export async function unblockPlayer(userId: string) {
  await backend.unblockPlayer(userId);
  blocked.remove(userId);
}

export function useOnline() {
  return useSyncExternalStore(online.subscribe, online.getSnapshot);
}

export interface GameWithStats extends GameDef {
  plays: number;
  likes: number;
}

export function useAllGames(): { games: GameWithStats[]; liked: Set<string>; loading: boolean } {
  const v = useDataVersion();
  const [state, setState] = useState<{ games: GameWithStats[]; liked: Set<string>; loading: boolean }>({ games: [], liked: new Set(), loading: true });
  useEffect(() => {
    let live = true;
    (async () => {
      const [community, stats, liked] = await Promise.all([backend.listPublishedGames(), backend.gameStats(), backend.likedGames()]);
      const withStats = (g0: GameDef) => { const g = normalizeGame(g0); return { ...g, plays: stats[g.id]?.plays ?? g.plays ?? 0, likes: stats[g.id]?.likes ?? g.likes ?? 0 }; };
      if (live) setState({ games: [...BUILTIN_GAMES.map(withStats), ...community.map(withStats)], liked, loading: false });
    })();
    return () => {
      live = false;
    };
  }, [v]);
  return state;
}

export async function loadGame(id: string): Promise<GameDef | null> {
  if (id.startsWith('mfy-')) {
    const me = backend.currentUser();
    const cat = id.split('-')[1] as import('./game/types').CategoryId;
    const { madeForYou } = await import('./game/generator');
    const made = me ? madeForYou([cat], me.id).find((g) => g.id === id) : undefined;
    return made ? normalizeGame(made) : null;
  }
  const g = findBuiltin(id) ?? (await backend.getGame(id));
  return g ? normalizeGame(g) : null;
}

/* ---------------- hosting a server ---------------- */

/** Game handed to the Room screen when you create a server (kept in memory only). */
export let pendingHost: { code: string; game: GameDef; isPublic: boolean } | null = null;
export function consumePendingHost(code: string) {
  if (pendingHost?.code !== code) return null;
  const p = pendingHost;
  pendingHost = null;
  return p;
}
export function hostServer(game: GameDef, isPublic = true) {
  const code = shortCode(4);
  pendingHost = { code, game, isPublic };
  nav(`/room/${code}`);
}

/** Personal invite link: friends who sign up with it give you both 50 Gems. */
export function referralLink(friendCode: string) {
  return `${location.origin}${location.pathname}?ref=${friendCode}`;
}

/** Remember an invite code from the link the player arrived with (kept until they sign up). */
export function pendingReferral(): string | null {
  try {
    const fromUrl = new URLSearchParams(location.search).get('ref');
    if (fromUrl) localStorage.setItem('pf:ref', fromUrl.toUpperCase().slice(0, 8));
    return localStorage.getItem('pf:ref');
  } catch {
    return null;
  }
}

export async function shareInvite(friendCode: string) {
  const url = referralLink(friendCode);
  const text = `Battle with me in ${GAME_NAME} — fight on the backs of giant sea creatures! Sign up with my link and we both get 50 free Gems 💎`;
  try {
    if (navigator.share) {
      await navigator.share({ title: GAME_NAME, text, url });
      return;
    }
  } catch {
    /* cancelled */
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Invite link copied — paste it to your friends!');
  } catch {
    toast(url);
  }
}

export function inviteLink(code: string) {
  return `${location.origin}${location.pathname}#/room/${code}`;
}

/** Your Gems balance, owned items and daily status. */
export function useWallet() {
  const v = useDataVersion();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!backend.currentUser()) return;
    let live = true;
    backend
      .wallet()
      .then((w) => live && setWallet(w))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [v, tick]);
  return { wallet, refresh };
}

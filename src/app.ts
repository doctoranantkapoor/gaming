import { useEffect, useState, useSyncExternalStore } from 'react';
import { LocalBackend, shortCode } from './backend/local';
import type { Profile } from './backend/types';
import { BUILTIN_GAMES, findBuiltin } from './game/builtins';
import type { GameDef } from './game/types';
import { OnlineService } from './net/online';

/** App-wide singletons. Swap LocalBackend for an online backend to play across devices. */
export const backend = new LocalBackend();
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
      const withStats = (g: GameDef) => ({ ...g, plays: stats[g.id]?.plays ?? g.plays ?? 0, likes: stats[g.id]?.likes ?? g.likes ?? 0 });
      if (live) setState({ games: [...BUILTIN_GAMES.map(withStats), ...community.map(withStats)], liked, loading: false });
    })();
    return () => {
      live = false;
    };
  }, [v]);
  return state;
}

export async function loadGame(id: string): Promise<GameDef | null> {
  return findBuiltin(id) ?? (await backend.getGame(id));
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

export function inviteLink(code: string) {
  return `${location.origin}${location.pathname}#/room/${code}`;
}

/** Games you played lately on this device, newest first (for "Continue playing" on Home). */
export interface RecentEntry {
  /** A game id, or 'ludo' / 'puzzle'. */
  id: string;
  at: number;
}

const MAX = 12;
const key = (uid: string) => `pf:recent:${uid}`;

export function recentGames(uid: string): RecentEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(key(uid)) ?? '[]');
    return Array.isArray(list) ? list.filter((e) => e && typeof e.id === 'string' && typeof e.at === 'number').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function markPlayed(uid: string, id: string) {
  if (!uid || !id || id.startsWith('mfy-')) return;
  try {
    const list = [{ id, at: Date.now() }, ...recentGames(uid).filter((e) => e.id !== id)].slice(0, MAX);
    localStorage.setItem(key(uid), JSON.stringify(list));
  } catch {
    /* private mode */
  }
}

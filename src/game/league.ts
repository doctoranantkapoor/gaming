/**
 * Weekly leagues: Bronze → Silver → Gold → Platinum → Diamond.
 * Weeks run Monday to Sunday, India time. Groups of 20: the top 5 move up, the bottom 5 move down,
 * and 1st/2nd/3rd win Gems. Empty places are computer rivals (always shown with 🤖).
 * The online rules live on the server (supabase/migrations/20261210_weekly_leagues.sql); this file has
 * the shared names and the same rules for playing offline.
 */
import { randomAvatar, type Avatar } from './avatar';
import { BOT_NAMES } from './bots';

export const TIERS = [
  { name: 'Bronze', icon: '🥉', color: '#cd7f32' },
  { name: 'Silver', icon: '🥈', color: '#b8c4d0' },
  { name: 'Gold', icon: '🥇', color: '#ffc83d' },
  { name: 'Platinum', icon: '💠', color: '#5ee0d4' },
  { name: 'Diamond', icon: '💎', color: '#7ab8ff' },
] as const;
export const GROUP_SIZE = 20;
export const PROMOTE = 5;
export const DEMOTE = 5;
export const PRIZES = [30, 20, 10];
/** How much XP a computer rival gets in a whole week, on average, in each league. */
const BOT_BASE = [300, 600, 1000, 1500, 2200];

export interface LeagueRow {
  userId: string | null;
  name: string | null;
  avatar: Avatar | null;
  xp: number;
  bot: boolean;
  seed: number | null;
  me: boolean;
  rank: number;
}

export interface LeagueResult {
  week: string;
  tier: number;
  newTier: number;
  rank: number;
  xp: number;
  gems: number;
}

export interface LeagueBoard {
  week: string;
  endsAt: string;
  tier: number;
  joined: boolean;
  rows: LeagueRow[];
  promote: number;
  demote: number;
  last: LeagueResult | null;
}

const IST = 5.5 * 3600 * 1000;
const DAY = 86400 * 1000;

/** Monday of the week (India time) as YYYY-MM-DD. */
export function leagueWeek(now = Date.now()): string {
  const d = new Date(now + IST);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

/** When a week starts (Monday 00:00 India time). */
export function weekStart(week: string): number {
  return Date.parse(`${week}T00:00:00Z`) - IST;
}

export const weekEnd = (week: string) => weekStart(week) + 7 * DAY;

/** Where you go after finishing at this rank. */
export function afterWeek(tier: number, rank: number): { newTier: number; gems: number } {
  const newTier = tier + (rank <= PROMOTE && tier < TIERS.length - 1 ? 1 : rank > GROUP_SIZE - DEMOTE && tier > 0 ? -1 : 0);
  return { newTier, gems: PRIZES[rank - 1] ?? 0 };
}

/** A computer rival's XP at a moment in the week (grows smoothly to its total for the week). */
export function botXp(seed: number, tier: number, frac: number): number {
  const final = BOT_BASE[tier] * (0.25 + ((seed % 1000) / 1000) * 1.55);
  const curve = 0.7 + (Math.floor(seed / 1000) % 60) / 100;
  return Math.floor(final * Math.pow(Math.min(1, Math.max(0, frac)), curve));
}

/** Small string hash → 0..2^32-1 (for offline rivals). */
export function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** The same rival always looks the same: a name and an avatar from its seed. */
export function botLook(seed: number): { name: string; avatar: Avatar } {
  const r = seeded(seed);
  return { name: `${BOT_NAMES[Math.floor(r() * BOT_NAMES.length)]} 🤖`, avatar: randomAvatar('human', undefined, r) };
}

/** Looks for every rival in a group, with no two sharing a name (same result for everyone who looks). */
export function botLooks(seeds: number[]): Map<number, { name: string; avatar: Avatar }> {
  const out = new Map<number, { name: string; avatar: Avatar }>();
  const used = new Set<string>();
  for (const seed of [...seeds].sort((a, b) => a - b)) {
    const look = botLook(seed);
    let i = BOT_NAMES.findIndex((n) => look.name.startsWith(`${n} `));
    for (let k = 0; k < BOT_NAMES.length && used.has(BOT_NAMES[i]); k++) i = (i + 1) % BOT_NAMES.length;
    used.add(BOT_NAMES[i]);
    out.set(seed, { ...look, name: `${BOT_NAMES[i]} 🤖` });
  }
  return out;
}

/** Rows for an offline group: you plus computer rivals. */
export function offlineRows(week: string, tier: number, myXp: number, now = Date.now()): LeagueRow[] {
  const frac = (now - weekStart(week)) / (7 * DAY);
  const rows: LeagueRow[] = [{ userId: 'me', name: null, avatar: null, xp: myXp, bot: false, seed: null, me: true, rank: 0 }];
  for (let i = 1; i < GROUP_SIZE; i++) {
    const seed = hash32(`${week}:${tier}:${i}`);
    rows.push({ userId: null, name: null, avatar: null, xp: botXp(seed, tier, frac), bot: true, seed, me: false, rank: 0 });
  }
  rows.sort((a, b) => b.xp - a.xp || Number(a.bot) - Number(b.bot) || (a.seed ?? 0) - (b.seed ?? 0));
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}

/** "3d 4h", "5h 20m" or "12m" until the week ends. */
export function timeLeft(endsAt: string | number, now = Date.now()): string {
  const ms = Math.max(0, (typeof endsAt === 'number' ? endsAt : Date.parse(endsAt)) - now);
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/* ---------------- offline (this device) ---------------- */

export interface LocalLeague {
  week: string;
  tier: number;
  xp: number;
  last: LeagueResult | null;
}

/** Bring an offline league record up to this week (finishing last week if needed). Returns gems won. */
export function rollLocalLeague(l: LocalLeague | undefined, now = Date.now()): { league: LocalLeague; gems: number } {
  const week = leagueWeek(now);
  const cur: LocalLeague = l ?? { week, tier: 0, xp: 0, last: null };
  if (cur.week === week) return { league: cur, gems: 0 };
  if (cur.xp <= 0) return { league: { ...cur, week, xp: 0 }, gems: 0 };
  const rows = offlineRows(cur.week, cur.tier, cur.xp, weekEnd(cur.week));
  const rank = rows.find((r) => r.me)!.rank;
  const { newTier, gems } = afterWeek(cur.tier, rank);
  return { league: { week, tier: newTier, xp: 0, last: { week: cur.week, tier: cur.tier, newTier, rank, xp: cur.xp, gems } }, gems };
}

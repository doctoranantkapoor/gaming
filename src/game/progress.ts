/**
 * Player progression: levels & XP, daily quests, play streaks, badges and
 * per-game leaderboards. The online server (Supabase `record_round`) and the
 * offline backend share the same numbers, defined here.
 */
import type { Avatar } from './avatar';
import type { GameMode } from './types';

export type QuestStat = 'rounds' | 'wins' | 'podium' | 'coins' | 'kos' | 'finishes' | 'quiz' | 'modes' | 'online';

export interface QuestDef {
  id: string;
  stat: QuestStat;
  goal: number;
  gems: number;
  xp: number;
}

export interface Quest extends QuestDef {
  have: number;
  claimed: boolean;
}

export interface Progress {
  xp: number;
  level: number;
  games: number;
  wins: number;
  streak: number;
  bestStreak: number;
  badges: string[];
  totals: Partial<Record<'coins' | 'kos' | 'quiz' | 'finishes' | 'podiums' | 'online', number>>;
  modesPlayed: string[];
  xpRoundsToday: number;
  quests: Quest[];
}

/** What one player did in one round (sent to the server when the round ends). */
/** Every kind of game that gives XP: the 3D modes plus the board and puzzle games. */
export type PlayMode = GameMode | 'ludo' | 'puzzle' | 'cricket' | 'snakes' | 'carrom' | 'sports' | 'classic';

export interface RoundReport {
  gameId: string;
  mode: PlayMode;
  rank: number;
  players: number;
  humans: number;
  coins: number;
  kos: number;
  quiz: number;
  finished: boolean;
  /** Personal-best score for the game's leaderboard (higher is better), or null. */
  score: number | null;
  label: string | null;
}

export interface RoundReward {
  gained: number;
  levelUps: number;
  badgesNew: string[];
  /** Gems from level-ups and badges. */
  gems: number;
  progress: Progress;
}

export interface BoardRow {
  userId: string;
  name: string;
  avatar: Avatar;
  level: number;
  plus?: boolean;
  /** Game boards */
  score?: number;
  label?: string;
  /** Player boards */
  xp?: number;
  wins?: number;
}

export const QUESTS: QuestDef[] = [
  { id: 'play3', stat: 'rounds', goal: 3, gems: 3, xp: 60 },
  { id: 'win1', stat: 'wins', goal: 1, gems: 5, xp: 100 },
  { id: 'podium2', stat: 'podium', goal: 2, gems: 4, xp: 80 },
  { id: 'coins20', stat: 'coins', goal: 20, gems: 4, xp: 80 },
  { id: 'ko5', stat: 'kos', goal: 5, gems: 4, xp: 80 },
  { id: 'finish2', stat: 'finishes', goal: 2, gems: 4, xp: 80 },
  { id: 'quiz5', stat: 'quiz', goal: 5, gems: 4, xp: 80 },
  { id: 'online1', stat: 'online', goal: 1, gems: 5, xp: 100 },
];

export const QUEST_TEXT: Record<string, { icon: string; text: string }> = {
  play3: { icon: '🎮', text: 'Play 3 matches' },
  win1: { icon: '👑', text: 'Win a match (be the last one standing)' },
  podium2: { icon: '🥉', text: 'Finish in the top 3 twice' },
  coins20: { icon: '📦', text: 'Open 20 loot crates' },
  ko5: { icon: '🥊', text: 'Knock out 5 players' },
  finish2: { icon: '🖐️', text: 'Reach the final 5 twice' },
  quiz5: { icon: '🎯', text: 'Land 5 head shots' },
  modes3: { icon: '🌈', text: 'Play 3 different kinds of game' },
  online1: { icon: '🤝', text: 'Play a match with a real friend' },
};

export const BADGES: { id: string; icon: string; name: string; how: string; legacy?: boolean }[] = [
  { id: 'first_game', icon: '🎮', name: 'First Steps', how: 'Play your first match' },
  { id: 'first_win', icon: '🏆', name: 'Winner', how: 'Win a match' },
  { id: 'wins10', icon: '🥇', name: 'Champion', how: 'Win 10 matches' },
  { id: 'wins50', icon: '👑', name: 'Legend', how: 'Win 50 matches' },
  { id: 'games50', icon: '🕹️', name: 'Regular', how: 'Play 50 matches' },
  { id: 'games200', icon: '💯', name: 'No-Lifer', how: 'Play 200 matches' },
  { id: 'coins100', icon: '📦', name: 'Loot Hunter', how: 'Open 100 loot crates' },
  { id: 'kos50', icon: '🥊', name: 'Brawler', how: 'Knock out 50 players' },
  { id: 'finishes10', icon: '🖐️', name: 'Survivor', how: 'Reach the final 5 ten times' },
  { id: 'quiz50', icon: '🎯', name: 'Sharpshooter', how: 'Land 50 head shots' },
  { id: 'streak3', icon: '🔥', name: 'On Fire', how: 'Play 3 days in a row' },
  { id: 'streak7', icon: '☄️', name: 'Unstoppable', how: 'Play 7 days in a row' },
  { id: 'level5', icon: '⭐', name: 'Rising Star', how: 'Reach level 5' },
  { id: 'level10', icon: '🌟', name: 'Star Player', how: 'Reach level 10' },
  { id: 'level25', icon: '💫', name: 'Superstar', how: 'Reach level 25' },
  { id: 'social10', icon: '🤝', name: 'Squad Up', how: 'Play 10 matches with real people' },
  { id: 'allmodes', icon: '🌈', name: 'All-Rounder', how: 'Played 7 kinds of game in the old arcade', legacy: true },
];

export const BADGE_GEMS = 5;
export const LEVEL_GEMS = 5;
export const MAX_XP_ROUNDS = 30;
export const ALL_MODES: GameMode[] = ['race', 'coins', 'tag', 'battle', 'quiz', 'hill', 'survival'];

/** Total XP needed to reach a level: 0, 100, 300, 600, 1000 ... */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function levelOf(xp: number): number {
  return Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * Math.max(0, xp))) / 2));
}

/** How far through the current level (0..1), and XP numbers for a progress bar. */
export function levelProgress(xp: number) {
  const level = levelOf(xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, into: xp - from, need: to - from, frac: (xp - from) / (to - from) };
}

/** XP for one round (before the daily streak bonus). Same formula as the server. */
export function roundXp(r: Pick<RoundReport, 'rank' | 'players' | 'humans' | 'coins' | 'kos' | 'quiz' | 'finished'>): number {
  const win = r.players > 1 && r.rank === 1;
  let xp =
    25 +
    (r.players > 1 ? Math.round((35 * (r.players - r.rank)) / (r.players - 1)) : 0) +
    (win ? 20 : 0) +
    Math.min(r.coins, 30) +
    Math.min(r.kos, 10) * 3 +
    Math.min(r.quiz, 20) * 5 +
    (r.finished ? 10 : 0) +
    (r.humans >= 2 ? 10 : 0);
  xp = Math.min(xp, 150);
  return xp;
}

/** Today's quests on this device: "Play 3 rounds" plus two picked by date. */
export function pickQuests(seed: string): QuestDef[] {
  const rest = QUESTS.filter((q) => q.id !== 'play3')
    .map((q) => ({ q, k: hash(`${seed}:${q.id}`) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, 2)
    .map((x) => x.q);
  return [QUESTS[0], ...rest];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function badgesEarned(p: { xp: number; games: number; wins: number; bestStreak: number; totals: Progress['totals']; modesPlayed: string[] }): string[] {
  const t = p.totals;
  const lvl = levelOf(p.xp);
  const got: string[] = [];
  const check = (id: string, ok: boolean) => ok && got.push(id);
  check('first_game', p.games >= 1);
  check('first_win', p.wins >= 1);
  check('wins10', p.wins >= 10);
  check('wins50', p.wins >= 50);
  check('games50', p.games >= 50);
  check('games200', p.games >= 200);
  check('coins100', (t.coins ?? 0) >= 100);
  check('kos50', (t.kos ?? 0) >= 50);
  check('finishes10', (t.finishes ?? 0) >= 10);
  check('quiz50', (t.quiz ?? 0) >= 50);
  check('streak3', p.bestStreak >= 3);
  check('streak7', p.bestStreak >= 7);
  check('level5', lvl >= 5);
  check('level10', lvl >= 10);
  check('level25', lvl >= 25);
  check('social10', (t.online ?? 0) >= 10);
  check('allmodes', p.modesPlayed.length >= 7);
  return got;
}

/** Leaderboard score for a round (higher is better), or null if this mode has no board. */
export function boardScore(mode: GameMode, s: { coins: number; kos: number; quiz: number; finishMs: number | null; hillMs: number; questions: number }): { score: number; label: string } | null {
  switch (mode) {
    case 'race':
      return s.finishMs == null ? null : { score: -Math.round(s.finishMs / 100) / 10, label: `${(s.finishMs / 1000).toFixed(1)}s` };
    case 'coins':
      return s.coins > 0 ? { score: s.coins, label: `${s.coins} coin${s.coins === 1 ? '' : 's'}` } : null;
    case 'battle':
      return s.kos > 0 ? { score: s.kos, label: `${s.kos} KO${s.kos === 1 ? '' : 's'}` } : null;
    case 'quiz':
      return s.quiz > 0 ? { score: s.quiz, label: `${s.quiz}/${s.questions} right` } : null;
    case 'hill':
      return s.hillMs > 0 ? { score: Math.round(s.hillMs / 100) / 10, label: `${(s.hillMs / 1000).toFixed(1)}s on the hill` } : null;
    default:
      return null;
  }
}

/** Does this game mode keep a leaderboard? */
export function hasBoard(mode: PlayMode): boolean {
  return mode === 'race' || mode === 'coins' || mode === 'battle' || mode === 'quiz' || mode === 'hill' || mode === 'puzzle' || mode === 'cricket';
}

/* ---------- offline (this device) progress, same rules as the server ---------- */

export interface LocalProgress {
  xp: number;
  games: number;
  wins: number;
  totals: Progress['totals'];
  modesPlayed: string[];
  badges: string[];
  questDay: string;
  questStats: Partial<Record<QuestStat, number>> & { modeList?: string[] };
  questClaimed: string[];
  xpDay: string;
  xpRounds: number;
  streak: number;
  bestStreak: number;
  streakDay: string;
  lastRoundAt: number;
}

export function emptyLocalProgress(): LocalProgress {
  return { xp: 0, games: 0, wins: 0, totals: {}, modesPlayed: [], badges: [], questDay: '', questStats: {}, questClaimed: [], xpDay: '', xpRounds: 0, streak: 0, bestStreak: 0, streakDay: '', lastRoundAt: 0 };
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function prevDay(d: Date): string {
  const y = new Date(d);
  y.setDate(y.getDate() - 1);
  return dayKey(y);
}

export function rollDay(p: LocalProgress, now: Date) {
  const today = dayKey(now);
  if (p.questDay !== today) {
    p.questDay = today;
    p.questStats = {};
    p.questClaimed = [];
  }
  if (p.xpDay !== today) {
    p.xpDay = today;
    p.xpRounds = 0;
  }
}

export function toProgress(p: LocalProgress, userId: string, now: Date): Progress {
  const today = dayKey(now);
  const sameDay = p.questDay === today;
  return {
    xp: p.xp,
    level: levelOf(p.xp),
    games: p.games,
    wins: p.wins,
    streak: p.streakDay === today || p.streakDay === prevDay(now) ? p.streak : 0,
    bestStreak: p.bestStreak,
    badges: [...p.badges],
    totals: { ...p.totals },
    modesPlayed: [...p.modesPlayed],
    xpRoundsToday: p.xpDay === today ? p.xpRounds : 0,
    quests: pickQuests(`${userId}:${today}`).map((q) => ({
      ...q,
      have: sameDay ? (p.questStats[q.stat] ?? 0) : 0,
      claimed: sameDay && p.questClaimed.includes(q.id),
    })),
  };
}

/** Apply a finished round. Returns the reward (Gems to add are in `gems`). */
export function applyRound(p: LocalProgress, r: RoundReport, userId: string, now: Date): RoundReward {
  rollDay(p, now);
  const t = now.getTime();
  if (p.lastRoundAt && t - p.lastRoundAt < 8000) {
    return { gained: 0, levelUps: 0, badgesNew: [], gems: 0, progress: toProgress(p, userId, now) };
  }
  const players = Math.min(Math.max(1, r.players | 0), 32);
  const rank = Math.min(Math.max(1, r.rank | 0), players);
  const humans = Math.min(Math.max(1, r.humans | 0), players);
  const coins = Math.min(Math.max(0, r.coins | 0), 200);
  const kos = Math.min(Math.max(0, r.kos | 0), 50);
  const quiz = Math.min(Math.max(0, r.quiz | 0), 50);
  const win = players > 1 && rank === 1;
  const podium = players >= 3 && rank <= 3;
  const online = humans >= 2;
  const today = dayKey(now);
  const firstToday = p.streakDay !== today;
  if (firstToday) p.streak = p.streakDay === prevDay(now) ? p.streak + 1 : 1;
  p.streakDay = today;
  p.bestStreak = Math.max(p.bestStreak, p.streak);

  let gained = 0;
  if (p.xpRounds < MAX_XP_ROUNDS) {
    gained = roundXp({ rank, players, humans, coins, kos, quiz, finished: r.finished });
    if (firstToday) gained += 10 * Math.min(p.streak, 7);
  }
  const qs = p.questStats;
  const modeList = qs.modeList ?? [];
  if (!modeList.includes(r.mode)) modeList.push(r.mode);
  qs.modeList = modeList;
  qs.rounds = (qs.rounds ?? 0) + 1;
  qs.wins = (qs.wins ?? 0) + (win ? 1 : 0);
  qs.podium = (qs.podium ?? 0) + (podium ? 1 : 0);
  qs.coins = (qs.coins ?? 0) + coins;
  qs.kos = (qs.kos ?? 0) + kos;
  qs.finishes = (qs.finishes ?? 0) + (r.finished ? 1 : 0);
  qs.quiz = (qs.quiz ?? 0) + quiz;
  qs.online = (qs.online ?? 0) + (online ? 1 : 0);
  qs.modes = modeList.length;

  p.games++;
  if (win) p.wins++;
  const tt = p.totals;
  tt.coins = (tt.coins ?? 0) + coins;
  tt.kos = (tt.kos ?? 0) + kos;
  tt.quiz = (tt.quiz ?? 0) + quiz;
  tt.finishes = (tt.finishes ?? 0) + (r.finished ? 1 : 0);
  tt.podiums = (tt.podiums ?? 0) + (podium ? 1 : 0);
  tt.online = (tt.online ?? 0) + (online ? 1 : 0);
  if (!p.modesPlayed.includes(r.mode)) p.modesPlayed.push(r.mode);
  if (gained > 0) p.xpRounds++;
  p.lastRoundAt = t;

  const before = levelOf(p.xp);
  p.xp += gained;
  const levelUps = levelOf(p.xp) - before;
  const badgesNew = awardLocalBadges(p);
  return { gained, levelUps, badgesNew, gems: levelUps * LEVEL_GEMS + badgesNew.length * BADGE_GEMS, progress: toProgress(p, userId, now) };
}

export function awardLocalBadges(p: LocalProgress): string[] {
  const fresh = badgesEarned(p).filter((b) => !p.badges.includes(b));
  p.badges.push(...fresh);
  return fresh;
}

/** Claim a finished quest. Returns Gems to add, or throws. */
export function claimLocalQuest(p: LocalProgress, questId: string, userId: string, now: Date): { gems: number; levelUps: number; badgesNew: string[] } {
  rollDay(p, now);
  const q = pickQuests(`${userId}:${dayKey(now)}`).find((x) => x.id === questId);
  if (!q) throw new Error('no_such_quest');
  if (p.questClaimed.includes(questId)) throw new Error('already_claimed');
  if ((p.questStats[q.stat] ?? 0) < q.goal) throw new Error('not_done');
  p.questClaimed.push(questId);
  const before = levelOf(p.xp);
  p.xp += q.xp;
  const levelUps = levelOf(p.xp) - before;
  const badgesNew = awardLocalBadges(p);
  return { gems: q.gems + levelUps * LEVEL_GEMS + badgesNew.length * BADGE_GEMS, levelUps, badgesNew };
}

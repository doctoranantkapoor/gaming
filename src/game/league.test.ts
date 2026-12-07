import { describe, expect, it } from 'vitest';
import { LocalBackend, MemoryKV } from '../backend/local';
import { DEFAULT_AVATAR } from './avatar';
import { afterWeek, botLook, botLooks, botXp, leagueWeek, offlineRows, rollLocalLeague, timeLeft, weekEnd, weekStart } from './league';

describe('weekly leagues', () => {
  it('weeks start on Monday, India time', () => {
    // Sunday 23:00 IST is still last week; Monday 00:30 IST is the new week.
    expect(leagueWeek(Date.parse('2026-12-13T17:30:00Z'))).toBe('2026-12-07');
    expect(leagueWeek(Date.parse('2026-12-13T19:00:00Z'))).toBe('2026-12-14');
    expect(new Date(weekStart('2026-12-14')).toISOString()).toBe('2026-12-13T18:30:00.000Z');
    expect(weekEnd('2026-12-07')).toBe(weekStart('2026-12-14'));
  });

  it('top 5 move up, bottom 5 move down, top 3 win gems', () => {
    expect(afterWeek(0, 1)).toEqual({ newTier: 1, gems: 30 });
    expect(afterWeek(0, 5)).toEqual({ newTier: 1, gems: 0 });
    expect(afterWeek(2, 6)).toEqual({ newTier: 2, gems: 0 });
    expect(afterWeek(2, 16)).toEqual({ newTier: 1, gems: 0 });
    expect(afterWeek(0, 20)).toEqual({ newTier: 0, gems: 0 }); // can't go below Bronze
    expect(afterWeek(4, 2)).toEqual({ newTier: 4, gems: 20 }); // Diamond is the top
  });

  it('computer rivals only gain XP as the week goes on, and harder leagues have stronger rivals', () => {
    const seed = 123456789;
    let prev = -1;
    for (let f = 0; f <= 1; f += 0.1) {
      const x = botXp(seed, 1, f);
      expect(x).toBeGreaterThanOrEqual(prev);
      prev = x;
    }
    expect(botXp(seed, 0, 0)).toBe(0);
    expect(botXp(seed, 4, 1)).toBeGreaterThan(botXp(seed, 0, 1));
    expect(botLook(42)).toEqual(botLook(42));
    expect(botLook(42).name).toMatch(/🤖$/);
  });

  it('no two rivals in a group share a name', () => {
    const seeds = offlineRows('2026-12-07', 1, 0).flatMap((r) => (r.seed != null ? [r.seed] : []));
    const names = [...botLooks(seeds).values()].map((l) => l.name);
    expect(names).toHaveLength(19);
    expect(new Set(names).size).toBe(19);
    expect(names.every((x) => x.endsWith(' 🤖'))).toBe(true);
    // Same names in any order.
    expect([...botLooks([...seeds].reverse()).entries()]).toEqual([...botLooks(seeds).entries()]);
  });

  it('an offline group has 20 places with you in it, best first', () => {
    const rows = offlineRows('2026-12-07', 0, 500, Date.parse('2026-12-10T12:00:00Z'));
    expect(rows).toHaveLength(20);
    expect(rows.filter((r) => r.me)).toHaveLength(1);
    expect(rows.filter((r) => r.bot)).toHaveLength(19);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].xp).toBeGreaterThanOrEqual(rows[i].xp);
    expect(rows.map((r) => r.rank)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('a new week finishes the old one: a big week moves you up and pays a prize', () => {
    const now = Date.parse('2026-12-15T06:00:00Z');
    const { league, gems } = rollLocalLeague({ week: '2026-12-07', tier: 0, xp: 99999, last: null }, now);
    expect(league).toMatchObject({ week: '2026-12-14', tier: 1, xp: 0 });
    expect(league.last).toMatchObject({ week: '2026-12-07', tier: 0, newTier: 1, rank: 1, gems: 30 });
    expect(gems).toBe(30);
    // A week with no play changes nothing.
    const quiet = rollLocalLeague({ week: '2026-12-07', tier: 2, xp: 0, last: null }, now);
    expect(quiet.league).toMatchObject({ week: '2026-12-14', tier: 2 });
    expect(quiet.gems).toBe(0);
  });

  it('time left reads nicely', () => {
    const now = Date.parse('2026-12-10T00:00:00Z');
    expect(timeLeft(now + (3 * 24 + 4) * 3600e3 + 60e3, now)).toBe('3d 4h');
    expect(timeLeft(now + 5 * 3600e3 + 20 * 60e3, now)).toBe('5h 20m');
    expect(timeLeft(now - 1000, now)).toBe('0m');
  });

  it('offline: playing a round puts you in this week’s league', async () => {
    const be = new LocalBackend(new MemoryKV(), new MemoryKV(), `lg-${Math.random()}`);
    await be.createProfile({ name: 'Asha', avatar: DEFAULT_AVATAR, interests: [] });
    const before = await be.myLeague();
    expect(before.joined).toBe(false);
    expect(before.tier).toBe(0);
    await be.recordRound({ gameId: 'ludo', mode: 'ludo', rank: 1, players: 2, humans: 1, coins: 0, kos: 0, quiz: 0, finished: false, score: null, label: null });
    const after = await be.myLeague();
    expect(after.joined).toBe(true);
    expect(after.rows).toHaveLength(20);
    const me = after.rows.find((r) => r.me)!;
    expect(me.name).toBe('Asha');
    expect(me.xp).toBeGreaterThan(0);
  });
});

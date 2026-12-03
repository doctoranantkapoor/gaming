import { describe, expect, it } from 'vitest';
import { applyRound, boardScore, claimLocalQuest, emptyLocalProgress, levelOf, levelProgress, pickQuests, roundXp, toProgress, xpForLevel, type RoundReport } from './progress';

const base: RoundReport = { gameId: 'g1', mode: 'coins', rank: 1, players: 4, humans: 1, coins: 12, kos: 0, quiz: 0, finished: false, score: 12, label: '12 coins' };

describe('levels', () => {
  it('matches the server formula', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(99)).toBe(1);
    expect(levelOf(100)).toBe(2);
    expect(levelOf(300)).toBe(3);
    expect(levelOf(4500)).toBe(10);
    for (let l = 1; l < 60; l++) {
      expect(levelOf(xpForLevel(l))).toBe(l);
      expect(levelOf(xpForLevel(l + 1) - 1)).toBe(l);
    }
  });
  it('reports progress inside a level', () => {
    expect(levelProgress(150)).toEqual({ level: 2, into: 50, need: 200, frac: 0.25 });
  });
});

describe('round XP', () => {
  it('rewards winning, coins and playing with people, capped at 150', () => {
    expect(roundXp(base)).toBe(25 + 35 + 20 + 12);
    expect(roundXp({ ...base, rank: 4, coins: 0 })).toBe(25);
    expect(roundXp({ ...base, humans: 2 })).toBe(25 + 35 + 20 + 12 + 10);
    expect(roundXp({ ...base, coins: 500, kos: 50, quiz: 50 })).toBe(150);
  });
});

describe('daily quests', () => {
  it('always includes play3 plus two others, same all day', () => {
    const a = pickQuests('u1:2026-12-03');
    expect(a).toHaveLength(3);
    expect(a[0].id).toBe('play3');
    expect(new Set(a.map((q) => q.id)).size).toBe(3);
    expect(pickQuests('u1:2026-12-03')).toEqual(a);
  });
});

describe('offline progress', () => {
  it('levels up, earns badges, tracks quests and streaks', () => {
    const p = emptyLocalProgress();
    const d1 = new Date(2026, 11, 3, 10);
    const r1 = applyRound(p, base, 'u1', d1);
    expect(r1.gained).toBe(92 + 10); // + day-1 streak bonus
    expect(r1.levelUps).toBe(1);
    expect(r1.badgesNew).toEqual(['first_game', 'first_win']);
    expect(r1.gems).toBe(5 + 10);
    // too soon: ignored
    expect(applyRound(p, base, 'u1', new Date(d1.getTime() + 2000)).gained).toBe(0);
    const r2 = applyRound(p, { ...base, mode: 'race', rank: 2, coins: 0, finished: true }, 'u1', new Date(d1.getTime() + 60000));
    expect(r2.gained).toBe(25 + 23 + 10);
    applyRound(p, { ...base, mode: 'battle', kos: 3 }, 'u1', new Date(d1.getTime() + 120000));
    const prog = toProgress(p, 'u1', d1);
    const play3 = prog.quests.find((q) => q.id === 'play3')!;
    expect(play3.have).toBe(3);
    expect(prog.streak).toBe(1);
    const res = claimLocalQuest(p, 'play3', 'u1', d1);
    expect(res.gems).toBeGreaterThanOrEqual(3);
    expect(() => claimLocalQuest(p, 'play3', 'u1', d1)).toThrow('already_claimed');
    // next day continues the streak and gives a bigger first-round bonus
    const d2 = new Date(2026, 11, 4, 9);
    const r4 = applyRound(p, { ...base, rank: 4, coins: 0 }, 'u1', d2);
    expect(r4.gained).toBe(25 + 20);
    expect(toProgress(p, 'u1', d2).streak).toBe(2);
    // a missed day resets it
    applyRound(p, { ...base, rank: 4, coins: 0 }, 'u1', new Date(2026, 11, 6, 9));
    expect(p.streak).toBe(1);
    expect(p.bestStreak).toBe(2);
  });

  it('stops giving XP after 30 rounds a day', () => {
    const p = emptyLocalProgress();
    const t0 = new Date(2026, 11, 3, 8).getTime();
    let last = 0;
    for (let i = 0; i < 32; i++) last = applyRound(p, base, 'u1', new Date(t0 + i * 10000)).gained;
    expect(p.xpRounds).toBe(30);
    expect(last).toBe(0);
    expect(p.games).toBe(32);
  });
});

describe('leaderboard scores', () => {
  it('higher is better for every mode', () => {
    const s = { coins: 0, kos: 0, quiz: 0, finishMs: null as number | null, hillMs: 0, questions: 5 };
    expect(boardScore('race', { ...s, finishMs: 12345 })).toEqual({ score: -12.3, label: '12.3s' });
    expect(boardScore('race', s)).toBeNull();
    expect(boardScore('coins', { ...s, coins: 7 })!.score).toBe(7);
    expect(boardScore('quiz', { ...s, quiz: 4 })!.label).toBe('4/5 right');
    expect(boardScore('tag', s)).toBeNull();
  });
});

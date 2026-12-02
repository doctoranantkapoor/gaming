import { describe, expect, it } from 'vitest';
import { Bot, type BotView, type Target } from './bots';
import { BUILTIN_GAMES } from './builtins';
import { buildLevel, onHill, padUnder, punchHits, type Level } from './engine';
import { generateGame } from './generator';
import { NavGraph } from './nav';
import { PAD_LETTERS, type GameDef } from './types';

const STEP = 1 / 60;

/** Run a few bots alone in a level (no real players) and report what they managed. */
function simulate(game: GameDef, seconds: number, n = 3) {
  const level: Level = buildLevel(game);
  const t0 = performance.now();
  const nav = new NavGraph(game, level);
  const navMs = performance.now() - t0;
  const bots = Array.from({ length: n }, (_, i) => new Bot(`bot-${i + 1}`, 0.6 + i * 0.15, level, i));
  const taken = new Set<number>();
  const coins: Record<string, number> = {};
  const finished: string[] = [];
  let punches = 0, landed = 0, deaths = 0, hillTicks = 0;
  const answers: Record<string, string | null> = {};
  const tuning = { speed: game.speed, jump: game.jump, gravity: game.gravity };
  let now = 0;
  for (let step = 0; step < seconds * 60; step++) {
    now += STEP * 1000;
    for (const bot of bots) {
      if (bot.finished) continue;
      const others: Target[] = bots.filter((o) => o !== bot && !o.finished).map((o) => ({ pid: o.pid, x: o.body.x, y: o.body.y, z: o.body.z }));
      const view: BotView = {
        game,
        level,
        nav,
        now,
        itPid: game.mode === 'tag' ? 'bot-1' : null,
        coinsLeft: level.coins.filter((i) => !taken.has(i)),
        qPhase: game.mode === 'quiz' ? 'ask' : 'wait',
        qIndex: game.mode === 'quiz' ? 0 : -1,
        lavaY: null,
        others,
      };
      for (const ev of bot.step(view, tuning, STEP)) {
        if (ev.type === 'coin' && !taken.has(ev.idx)) {
          taken.add(ev.idx);
          coins[bot.pid] = (coins[bot.pid] ?? 0) + 1;
        }
        if (ev.type === 'flag' && !finished.includes(bot.pid)) {
          finished.push(bot.pid);
          bot.finished = true;
        }
        if (ev.type === 'kill' || ev.type === 'fell') {
          deaths++;
          bot.respawn(level, 0);
        }
        if (ev.type === 'checkpoint') {
          const { w, d } = level;
          bot.respawnCell = { x: ev.idx % w, y: Math.floor(ev.idx / (w * d)), z: Math.floor(ev.idx / w) % d };
        }
        if (ev.type === 'attack') {
          punches++;
          if (others.some((o) => punchHits(bot.body, o))) landed++;
        }
      }
      if (onHill(level, bot.body)) hillTicks++;
      answers[bot.pid] = padUnder(level, bot.body);
    }
  }
  return { navMs, nodes: nav.size, coins: Object.values(coins).reduce((a, b) => a + b, 0), totalCoins: level.coins.length, finished, punches, landed, deaths, hillTicks, answers, bots };
}

const me = { id: 'u1', name: 'Ava' };
const builtin = (mode: string) => BUILTIN_GAMES.find((g) => g.mode === mode)!;
const named = (title: string) => BUILTIN_GAMES.find((g) => g.title === title)!;

describe('computer players', () => {
  it.each(['Night Forest Escape', 'Sky Obby'])('race to the finish flag: %s', (title) => {
    const r = simulate(named(title), 60);
    expect(r.navMs).toBeLessThan(1500);
    expect(r.finished.length).toBeGreaterThanOrEqual(2);
    expect(r.deaths).toBeLessThan(6);
  });

  it('collect coins', () => {
    const r = simulate(builtin('coins'), 60);
    expect(r.coins).toBeGreaterThanOrEqual(Math.min(8, r.totalCoins));
  });

  it('fight in the brawl ring', () => {
    const r = simulate(builtin('battle'), 30);
    expect(r.landed).toBeGreaterThan(5);
  });

  it('chase and flee in tag without falling off all the time', () => {
    const r = simulate(builtin('tag'), 30);
    expect(r.deaths).toBeLessThan(6);
  });

  it('climb onto the hill', () => {
    const r = simulate(generateGame('king of the hill with punching', me, 1), 30);
    expect(r.hillTicks).toBeGreaterThan(60);
  });

  it('pick quiz answers by standing on a pad', () => {
    const g = generateGame('math quiz for class 5', me, 1);
    const r = simulate(g, 12);
    const picked = Object.values(r.answers).filter((a) => a && (PAD_LETTERS as readonly string[]).includes(a));
    expect(picked.length).toBeGreaterThanOrEqual(2);
  });

  it.each(['parkour race over lava', 'collect 10 gems in a spooky maze', 'ninja fighting game in a thunderstorm'])('play a generated game: %s', (prompt) => {
    const g = generateGame(prompt, me, 2);
    const r = simulate(g, g.mode === 'race' ? 90 : 40);
    if (g.mode === 'race') expect(r.finished.length).toBeGreaterThanOrEqual(1);
    if (g.mode === 'coins') expect(r.coins).toBeGreaterThanOrEqual(3);
    if (g.mode === 'battle') expect(r.landed).toBeGreaterThan(3);
  });
});

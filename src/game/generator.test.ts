import { describe, expect, it } from 'vitest';
import { validateGame } from './engine';
import { EXAMPLE_PROMPTS, generateGame, planFromText } from './generator';
import { reachabilityWarnings } from './solver';

const me = { id: 'u1', name: 'Ava' };

describe('describe-your-game generator', () => {
  it('understands what kind of game is asked for', () => {
    expect(planFromText('a scary maze where you collect 10 gems before the lava rises')).toMatchObject({ mode: 'coins', layout: 'maze', mood: 'suspense', count: 10, thing: 'gem' });
    expect(planFromText('ninja fighting game in a thunderstorm')).toMatchObject({ mode: 'battle', weather: 'storm', floating: true });
    expect(planFromText('math quiz for class 5')).toMatchObject({ mode: 'quiz', subject: 'math', layout: 'quizfield' });
    expect(planFromText('space survival with 3 lives').rules).toMatchObject({ lives: 3 });
    expect(planFromText('king of the hill with punching')).toMatchObject({ mode: 'hill', rules: { pvp: true } });
  });

  it.each(EXAMPLE_PROMPTS.map((p) => [p]))('"%s" makes a valid, beatable game', (prompt) => {
    for (const seed of [1, 2, 3]) {
      const g = generateGame(prompt, me, seed);
      expect(validateGame(g)).toEqual([]);
      expect(reachabilityWarnings(g)).toEqual([]);
      expect(g.story.length).toBeGreaterThan(0);
    }
  });
});

describe('made for you', () => {
  it('builds beatable games in exactly the kinds of game the player picked', async () => {
    const { madeForYou } = await import('./generator');
    const { inCategory } = await import('./types');
    const games = madeForYou(['fight', 'learn', 'party'], 'user-1');
    expect(games).toHaveLength(12);
    for (const g of games) {
      const cat = g.id.split('-')[1] as 'fight' | 'learn' | 'party';
      expect(inCategory(g, cat)).toBe(true);
      expect(validateGame(g)).toEqual([]);
      expect(reachabilityWarnings(g)).toEqual([]);
    }
    expect(madeForYou(['fight'], 'user-1')[0].blocks).toBe(games[0].blocks); // stable per player
  });
});

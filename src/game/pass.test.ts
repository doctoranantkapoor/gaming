import { describe, expect, it } from 'vitest';
import { PASS_REWARDS, claimLocal, claimable, freshLocalPass, tierOf, toSeasonPass, trackGems } from './pass';
import { SHOP_ITEMS, localDailyDeal } from './shop';

describe('Forge Pass', () => {
  it('has 30 tiers with rewards that exist in the shop', () => {
    expect(PASS_REWARDS).toHaveLength(30);
    for (const t of PASS_REWARDS)
      for (const r of [t.free, t.premium]) if (r && 'item' in r) expect(SHOP_ITEMS.some((i) => i.id === r.item)).toBe(true);
    expect(trackGems('free')).toBe(65);
    expect(trackGems('premium')).toBe(240);
  });

  it('turns XP into tiers', () => {
    expect(tierOf(0)).toBe(0);
    expect(tierOf(399)).toBe(0);
    expect(tierOf(400)).toBe(1);
    expect(tierOf(999999)).toBe(30);
  });

  it('starts fresh each month', () => {
    const p = freshLocalPass(undefined, new Date(2026, 11, 3));
    p.xp = 5000;
    expect(freshLocalPass(p, new Date(2026, 11, 20)).xp).toBe(5000);
    expect(freshLocalPass(p, new Date(2027, 0, 1)).xp).toBe(0);
    expect(toSeasonPass(p, new Date(2026, 11, 3)).name).toBe('Frost Fest');
  });

  it('claims free rewards, needs premium for the rest, and never twice', () => {
    const now = new Date(2026, 11, 3);
    const p = freshLocalPass(undefined, now);
    p.xp = 2000; // tier 5
    expect(() => claimLocal(p, now, 5, true, () => false)).toThrow('premium_needed');
    expect(() => claimLocal(p, now, 6, false, () => false)).toThrow('tier_locked');
    const all = claimLocal(p, now, null, false, () => false);
    expect(all).toEqual({ gems: 5, items: [], count: 1 });
    p.premium = true;
    expect(claimable(toSeasonPass(p, now))).toHaveLength(5);
    const wand = claimLocal(p, now, 5, true, () => false);
    expect(wand.items).toEqual(['tool:wand']);
    expect(() => claimLocal(p, now, 5, true, () => false)).toThrow('already_claimed');
    // owned already: Gems instead
    p.xp = 6000; // tier 15
    const rest = claimLocal(p, now, null, false, (id) => id === 'back:cape');
    expect(rest.items).toEqual(['hat:flame', 'hat:headphones']);
    expect(rest.gems).toBe(3 * 5 + 12 * 10 + 25);
  });

  it('pass-only hats are never the daily deal', () => {
    for (let d = 0; d < 400; d++) expect(localDailyDeal(new Date(2026, 0, 1 + d)).itemId).not.toMatch(/flame|viking|star/);
  });
});

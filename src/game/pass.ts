/**
 * Forge Pass: a monthly season pass. XP earned this month fills 30 tiers.
 * Free rewards for everyone; Premium rewards with the paid pass (included with Plus).
 * Must match the server (app_private.pass_rewards / pass_json).
 */

export type PassReward = { gems: number } | { item: string };

export interface PassTier {
  tier: number;
  free: PassReward | null;
  premium: PassReward;
}

export interface SeasonPass {
  season: string;
  name: string;
  endsAt: number;
  xp: number;
  tier: number;
  tierXp: number;
  maxTier: number;
  /** Bought with Gems this season. */
  bought: boolean;
  /** Plus member (Premium included). */
  plus: boolean;
  premium: boolean;
  price: number;
  tierPrice: number;
  claimedFree: number[];
  claimedPremium: number[];
}

export interface PassClaim {
  gems: number;
  items: string[];
  count: number;
  pass: SeasonPass;
}

export const PASS_TIERS = 30;
export const PASS_TIER_XP = 400;
export const PASS_PRICE = 400;
export const PASS_TIER_PRICE = 50;
/** Gems instead, if you already own an item the pass gives. */
export const PASS_DUPLICATE_GEMS = 25;

const SEASON_NAMES = ['New Year Blast', 'Love Bug', 'Color Splash', 'Spring Sprint', 'Sunburst', 'Monsoon Rush', 'Jungle Jam', 'Sky High', 'Robo Revolt', 'Spooky Season', 'Festival of Lights', 'Frost Fest'];
const PREMIUM_ITEMS: Record<number, string> = { 5: 'tool:wand', 10: 'hat:flame', 15: 'back:cape', 20: 'hat:viking', 25: 'tool:sword', 30: 'hat:star' };

export const PASS_REWARDS: PassTier[] = Array.from({ length: PASS_TIERS }, (_, i) => {
  const t = i + 1;
  const free: PassReward | null = t === 15 ? { item: 'hat:headphones' } : t === 30 ? { gems: 25 } : t % 3 === 0 ? { gems: 5 } : null;
  const premium: PassReward = PREMIUM_ITEMS[t] ? { item: PREMIUM_ITEMS[t] } : { gems: 10 };
  return { tier: t, free, premium };
});

/** The items only the pass gives (they can't be bought). */
export const PASS_ONLY_ITEMS = ['hat:flame', 'hat:viking', 'hat:star'];

export function seasonId(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function seasonName(d: Date): string {
  return SEASON_NAMES[d.getMonth()];
}

export function seasonEnd(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
}

export function tierOf(xp: number): number {
  return Math.min(PASS_TIERS, Math.floor(Math.max(0, xp) / PASS_TIER_XP));
}

/** Rewards you could claim right now. */
export function claimable(p: SeasonPass): { tier: number; premium: boolean; reward: PassReward }[] {
  const out: { tier: number; premium: boolean; reward: PassReward }[] = [];
  for (const t of PASS_REWARDS) {
    if (t.tier > p.tier) break;
    if (t.free && !p.claimedFree.includes(t.tier)) out.push({ tier: t.tier, premium: false, reward: t.free });
    if (p.premium && !p.claimedPremium.includes(t.tier)) out.push({ tier: t.tier, premium: true, reward: t.premium });
  }
  return out;
}

/** Total Gems on each track, for the "worth it" line. */
export function trackGems(track: 'free' | 'premium'): number {
  return PASS_REWARDS.reduce((n, t) => {
    const r = t[track];
    return n + (r && 'gems' in r ? r.gems : 0);
  }, 0);
}

/* ---------- offline (this device) ---------- */

export interface LocalPass {
  season: string;
  xp: number;
  premium: boolean;
  claimedFree: number[];
  claimedPremium: number[];
}

export function freshLocalPass(p: LocalPass | undefined, now: Date): LocalPass {
  const s = seasonId(now);
  return p && p.season === s ? p : { season: s, xp: 0, premium: false, claimedFree: [], claimedPremium: [] };
}

export function toSeasonPass(p: LocalPass, now: Date, plus = false): SeasonPass {
  return {
    season: p.season,
    name: seasonName(now),
    endsAt: seasonEnd(now),
    xp: p.xp,
    tier: tierOf(p.xp),
    tierXp: PASS_TIER_XP,
    maxTier: PASS_TIERS,
    bought: p.premium,
    plus,
    premium: p.premium || plus,
    price: PASS_PRICE,
    tierPrice: PASS_TIER_PRICE,
    claimedFree: [...p.claimedFree],
    claimedPremium: [...p.claimedPremium],
  };
}

/**
 * Claim one reward (tier + track) or everything available (tier null).
 * `owns` says whether an item is already owned. Returns Gems and items to grant.
 */
export function claimLocal(p: LocalPass, now: Date, tier: number | null, premium: boolean, owns: (id: string) => boolean): { gems: number; items: string[]; count: number } {
  const sp = toSeasonPass(p, now);
  if (tier != null && (tier < 1 || tier > sp.tier)) throw new Error('tier_locked');
  if (tier != null && premium && !sp.premium) throw new Error('premium_needed');
  let gems = 0;
  let count = 0;
  const items: string[] = [];
  for (const c of claimable(sp)) {
    if (tier != null && (c.tier !== tier || c.premium !== premium)) continue;
    if ('gems' in c.reward) gems += c.reward.gems;
    else if (owns(c.reward.item) || items.includes(c.reward.item)) gems += PASS_DUPLICATE_GEMS;
    else items.push(c.reward.item);
    (c.premium ? p.claimedPremium : p.claimedFree).push(c.tier);
    count++;
  }
  if (tier != null && count === 0) throw new Error('already_claimed');
  return { gems, items, count };
}

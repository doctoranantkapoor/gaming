/** Gems shop catalogue. Prices must match the server's shop_items / gem_packs tables. */
export interface ShopItem {
  id: string;
  name: string;
  kind: 'hat';
  price: number;
}

export interface GemPack {
  id: string;
  gems: number;
  amount_cents: number;
  currency: string;
  name?: string;
  items?: string[];
  once_per_player?: boolean;
}

export interface Wallet {
  gems: number;
  canClaimDaily: boolean;
  canSpin: boolean;
  roundsRewardedToday: number;
  owned: string[];
  boughtPacks?: string[];
}

export interface DailyDeal {
  itemId: string;
  name: string;
  price: number;
  dealPrice: number;
  endsAt: number;
}

/** A perk a creator sells inside their own game, paid with Gems. */
export type PassPerk = 'speed' | 'jump' | 'glow';
export interface GamePass {
  id: string;
  name: string;
  perk: PassPerk;
  price: number;
}
export const PERK_INFO: Record<PassPerk, { name: string; icon: string; blurb: string }> = {
  speed: { name: 'Speed boost', icon: '⚡', blurb: 'Run 20% faster in this game' },
  jump: { name: 'Super jump', icon: '🦘', blurb: 'Jump 25% higher in this game' },
  glow: { name: 'Golden glow', icon: '✨', blurb: 'Your character glows gold in this game' },
};

/** Daily spin wheel prizes and their real odds (must match the server). */
export const WHEEL: { gems: number; odds: number; color: string }[] = [
  { gems: 1, odds: 40, color: '#5b4bdb' },
  { gems: 2, odds: 25, color: '#2a9df4' },
  { gems: 3, odds: 15, color: '#22c3a6' },
  { gems: 5, odds: 10, color: '#7bd148' },
  { gems: 10, odds: 6, color: '#ffb627' },
  { gems: 25, odds: 3, color: '#ff7a3d' },
  { gems: 100, odds: 0.9, color: '#ff3d7f' },
  { gems: 500, odds: 0.1, color: '#ffd24a' },
];

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'hat:none', name: 'No hat', kind: 'hat', price: 0 },
  { id: 'hat:cap', name: 'Cap', kind: 'hat', price: 0 },
  { id: 'hat:cat', name: 'Cat ears', kind: 'hat', price: 0 },
  { id: 'hat:bow', name: 'Bow', kind: 'hat', price: 0 },
  { id: 'hat:headphones', name: 'Headphones', kind: 'hat', price: 120 },
  { id: 'hat:tophat', name: 'Top hat', kind: 'hat', price: 150 },
  { id: 'hat:horns', name: 'Horns', kind: 'hat', price: 200 },
  { id: 'hat:wizard', name: 'Wizard hat', kind: 'hat', price: 300 },
  { id: 'hat:crown', name: 'Golden crown', kind: 'hat', price: 450 },
  { id: 'hat:halo', name: 'Halo', kind: 'hat', price: 600 },
];

export const GEM_PACKS: GemPack[] = [
  { id: 'pack-100', gems: 100, amount_cents: 99, currency: 'usd', name: '100 Gems' },
  { id: 'pack-550', gems: 550, amount_cents: 499, currency: 'usd', name: '550 Gems' },
  { id: 'pack-1200', gems: 1200, amount_cents: 999, currency: 'usd', name: '1200 Gems' },
  { id: 'pack-2600', gems: 2600, amount_cents: 1999, currency: 'usd', name: '2600 Gems' },
  { id: 'bundle-starter', gems: 300, amount_cents: 299, currency: 'usd', name: 'Starter Pack', items: ['hat:tophat'], once_per_player: true },
  { id: 'bundle-legend', gems: 2000, amount_cents: 1499, currency: 'usd', name: 'Legend Pack', items: ['hat:crown', 'hat:halo'] },
];

export const DAILY_GEMS = 5;
export const ROUND_GEMS = 1;
export const MAX_ROUNDS_REWARDED = 5;
export const STARTING_GEMS = 10;

export function rollWheel(r = Math.random()): number {
  let acc = 0;
  for (const w of WHEEL) {
    acc += w.odds / 100;
    if (r < acc) return w.gems;
  }
  return WHEEL[0].gems;
}

/** Same rule as the server: one paid hat at 30% off, changing every day. */
export function localDailyDeal(now = new Date()): DailyDeal {
  const paid = SHOP_ITEMS.filter((i) => i.price > 0).sort((a, b) => a.id.localeCompare(b.id));
  const start = new Date(now.getFullYear(), 0, 0);
  const doy = Math.floor((now.getTime() - start.getTime()) / 86400000);
  const item = paid[doy % paid.length];
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  return { itemId: item.id, name: item.name, price: item.price, dealPrice: Math.floor(item.price * 0.7), endsAt: end.getTime() };
}

export function hatPrice(hat: string): number {
  return SHOP_ITEMS.find((i) => i.id === `hat:${hat}`)?.price ?? 0;
}

export function ownsHat(w: Wallet | null, hat: string): boolean {
  return hatPrice(hat) === 0 || !!w?.owned.includes(`hat:${hat}`);
}

export function formatPrice(p: GemPack): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency.toUpperCase() }).format(p.amount_cents / 100);
}

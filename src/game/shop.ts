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
}

export interface Wallet {
  gems: number;
  canClaimDaily: boolean;
  roundsRewardedToday: number;
  owned: string[];
}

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
  { id: 'pack-100', gems: 100, amount_cents: 99, currency: 'usd' },
  { id: 'pack-550', gems: 550, amount_cents: 499, currency: 'usd' },
  { id: 'pack-1200', gems: 1200, amount_cents: 999, currency: 'usd' },
  { id: 'pack-2600', gems: 2600, amount_cents: 1999, currency: 'usd' },
];

export const DAILY_GEMS = 25;
export const ROUND_GEMS = 5;
export const MAX_ROUNDS_REWARDED = 10;
export const STARTING_GEMS = 50;

export function hatPrice(hat: string): number {
  return SHOP_ITEMS.find((i) => i.id === `hat:${hat}`)?.price ?? 0;
}

export function ownsHat(w: Wallet | null, hat: string): boolean {
  return hatPrice(hat) === 0 || !!w?.owned.includes(`hat:${hat}`);
}

export function formatPrice(p: GemPack): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency.toUpperCase() }).format(p.amount_cents / 100);
}

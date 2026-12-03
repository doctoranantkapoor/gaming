/** Gems shop catalogue. Prices must match the server's shop_items / gem_packs tables. */
export type ItemKind = 'hat' | 'figure' | 'back' | 'tool';
export interface ShopItem {
  id: string;
  name: string;
  kind: ItemKind;
  price: number;
  /** Free for PlayForge Plus members only. */
  plus_only?: boolean;
  /** Only from the Forge Pass (can't be bought). */
  pass_only?: boolean;
}

/* ---------------- PlayForge Plus ---------------- */

export interface PlusPlan {
  id: string;
  name: string;
  days: number;
  price_inr: number;
  monthly_gems: number;
}

export const PLUS_PLANS: PlusPlan[] = [
  { id: 'plus-1m', name: 'Plus · 1 month', days: 30, price_inr: 149, monthly_gems: 450 },
  { id: 'plus-3m', name: 'Plus · 3 months', days: 90, price_inr: 399, monthly_gems: 450 },
  { id: 'plus-12m', name: 'Plus · 12 months', days: 365, price_inr: 1299, monthly_gems: 450 },
];

export const PLUS_PERKS: { icon: string; title: string; text: string }[] = [
  { icon: '💎', title: '450 Gems every month', text: 'Claim them each month you’re a member.' },
  { icon: '🏷️', title: '10% off everything', text: 'Every item in the Gem Shop and every game pass.' },
  { icon: '🎡', title: '2 free spins a day', text: 'Double your chances at the 500 Gem jackpot.' },
  { icon: '🎁', title: 'Double daily reward', text: '10 free Gems a day instead of 5.' },
  { icon: '✨', title: 'Exclusive Plus Aura', text: 'A golden aura only members can wear.' },
  { icon: '⭐', title: 'Gold PLUS name tag', text: 'Everyone sees you’re Plus in every game.' },
  { icon: '🎟️', title: 'Forge Pass Premium included', text: 'Every month’s premium rewards, free while you’re a member.' },
];

export function isPlus(w: Wallet | null | undefined, now = Date.now()): boolean {
  return !!w?.plusUntil && w.plusUntil > now;
}

/** Gem price after the member discount (matches the server: 10% off, rounded down). */
export function memberPrice(price: number, plus: boolean): number {
  return plus ? Math.floor(price * 0.9) : price;
}

export interface GemPack {
  id: string;
  gems: number;
  amount_cents: number;
  currency: string;
  name?: string;
  items?: string[];
  once_per_player?: boolean;
  /** Price in Indian rupees (Cashfree). */
  price_inr?: number;
}

export interface Wallet {
  gems: number;
  canClaimDaily: boolean;
  canSpin: boolean;
  spinsLeft?: number;
  /** PlayForge Plus membership end (ms), if ever a member. */
  plusUntil?: number | null;
  canClaimPlus?: boolean;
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
  { gems: 1, odds: 38, color: '#5b4bdb' },
  { gems: 2, odds: 24, color: '#2a9df4' },
  { gems: 3, odds: 15, color: '#22c3a6' },
  { gems: 5, odds: 10, color: '#7bd148' },
  { gems: 10, odds: 6.5, color: '#ffb627' },
  { gems: 25, odds: 3.5, color: '#ff7a3d' },
  { gems: 50, odds: 1.8, color: '#e64980' },
  { gems: 100, odds: 0.8, color: '#b14dff' },
  { gems: 200, odds: 0.3, color: '#ff3d3d' },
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
  { id: 'hat:flame', name: 'Flame crown', kind: 'hat', price: 999, pass_only: true },
  { id: 'hat:viking', name: 'Viking helmet', kind: 'hat', price: 999, pass_only: true },
  { id: 'hat:star', name: 'Star halo', kind: 'hat', price: 999, pass_only: true },
  { id: 'figure:elf', name: 'Forest Elf', kind: 'figure', price: 700 },
  { id: 'figure:robot', name: 'Robot', kind: 'figure', price: 800 },
  { id: 'figure:ninja', name: 'Ninja', kind: 'figure', price: 900 },
  { id: 'figure:knight', name: 'Knight', kind: 'figure', price: 1000 },
  { id: 'figure:astronaut', name: 'Astronaut', kind: 'figure', price: 1200 },
  { id: 'figure:hero', name: 'Superhero', kind: 'figure', price: 1500 },
  { id: 'back:none', name: 'Nothing', kind: 'back', price: 0 },
  { id: 'back:aura', name: 'Plus Aura', kind: 'back', price: 0, plus_only: true },
  { id: 'back:cape', name: 'Hero cape', kind: 'back', price: 250 },
  { id: 'back:angel', name: 'Angel wings', kind: 'back', price: 900 },
  { id: 'back:jetpack', name: 'Jetpack', kind: 'back', price: 1100 },
  { id: 'back:dragon', name: 'Dragon wings', kind: 'back', price: 1400 },
  { id: 'tool:none', name: 'Nothing', kind: 'tool', price: 0 },
  { id: 'tool:wand', name: 'Magic wand', kind: 'tool', price: 350 },
  { id: 'tool:sword', name: 'Glow sword', kind: 'tool', price: 400 },
  { id: 'tool:guitar', name: 'Rock guitar', kind: 'tool', price: 500 },
  { id: 'tool:hammer', name: 'Thunder hammer', kind: 'tool', price: 600 },
];

export const GEM_PACKS: GemPack[] = [
  { id: 'bundle-starter', gems: 300, amount_cents: 299, currency: 'usd', name: 'Starter Pack', items: ['hat:tophat', 'back:cape'], once_per_player: true, price_inr: 249 },
  { id: 'pack-100', gems: 100, amount_cents: 99, currency: 'usd', name: '100 Gems', price_inr: 79 },
  { id: 'pack-550', gems: 550, amount_cents: 499, currency: 'usd', name: '550 Gems', price_inr: 399 },
  { id: 'pack-1200', gems: 1200, amount_cents: 999, currency: 'usd', name: '1200 Gems', price_inr: 799 },
  { id: 'bundle-legend', gems: 2000, amount_cents: 1499, currency: 'usd', name: 'Legend Pack', items: ['hat:crown', 'hat:halo', 'back:dragon', 'figure:knight'], price_inr: 1199 },
  { id: 'pack-2600', gems: 2600, amount_cents: 1999, currency: 'usd', name: '2600 Gems', price_inr: 1599 },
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
  const paid = SHOP_ITEMS.filter((i) => i.price > 0 && !i.pass_only).sort((a, b) => a.id.localeCompare(b.id));
  const start = new Date(now.getFullYear(), 0, 0);
  const doy = Math.floor((now.getTime() - start.getTime()) / 86400000);
  const item = paid[doy % paid.length];
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  return { itemId: item.id, name: item.name, price: item.price, dealPrice: Math.floor(item.price * 0.7), endsAt: end.getTime() };
}

export function itemPrice(id: string): number {
  return SHOP_ITEMS.find((i) => i.id === id)?.price ?? 0;
}

export function ownsItem(w: Wallet | null, id: string): boolean {
  if (SHOP_ITEMS.find((i) => i.id === id)?.plus_only) return isPlus(w);
  return itemPrice(id) === 0 || !!w?.owned.includes(id);
}

export function hatPrice(hat: string): number {
  return itemPrice(`hat:${hat}`);
}

export function ownsHat(w: Wallet | null, hat: string): boolean {
  return ownsItem(w, `hat:${hat}`);
}

/** Your own starting figure (matching your gender) is free; any other figure must be bought. */
export function ownsFigure(w: Wallet | null, figure: string, gender: string | undefined): boolean {
  if (figure === 'boy' || figure === 'girl') return !gender || figure === gender;
  return !!w?.owned.includes(`figure:${figure}`);
}

export function formatINR(rupees: number): string {
  return `₹${rupees.toLocaleString('en-IN')}`;
}

/** Rupee price of a single item bought with money (matches the server). */
export function itemPriceInr(gems: number): number {
  return Math.ceil((gems * 0.75) / 10) * 10 - 1;
}

export function formatPrice(p: GemPack): string {
  return p.price_inr ? formatINR(p.price_inr) : new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency.toUpperCase() }).format(p.amount_cents / 100);
}

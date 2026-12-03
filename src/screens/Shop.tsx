import { useEffect, useMemo, useRef, useState } from 'react';
import { PassStrip } from './Pass';
import { backend, nav, toast, useWallet } from '../app';
import type { Profile } from '../backend/types';
import { feel } from '../game/fx';
import { sfx } from '../game/sfx';
import { BACKS, FIGURES, TOOLS, type Avatar } from '../game/avatar';
import { lazy, Suspense } from 'react';
import {
  DAILY_GEMS, MAX_ROUNDS_REWARDED, ROUND_GEMS, SHOP_ITEMS, WHEEL, formatINR, formatPrice, isPlus, itemPriceInr, memberPrice,
  type DailyDeal, type GemPack, type ItemKind, type PlusPlan, type Wallet,
} from '../game/shop';

const AvatarPreview3D = lazy(() => import('../ui/AvatarPreview3D'));


function itemOn(avatar: Avatar, id: string): Avatar {
  const [kind, v] = id.split(':');
  if (kind === 'figure') return { ...avatar, style: 'human', figure: v as Avatar['figure'] };
  if (kind === 'back') return { ...avatar, back: v as Avatar['back'] };
  if (kind === 'tool') return { ...avatar, tool: v as Avatar['tool'] };
  return { ...avatar, hat: v as Avatar['hat'] };
}

const KIND_TABS: { kind: ItemKind; label: string }[] = [
  { kind: 'figure', label: '🧍 Figures' },
  { kind: 'back', label: '🪽 Wings & back' },
  { kind: 'tool', label: '🗡️ Tools' },
  { kind: 'hat', label: '👑 Hats' },
];

function itemIcon(id: string) {
  const [kind, v] = id.split(':');
  const list = kind === 'figure' ? FIGURES : kind === 'back' ? BACKS : kind === 'tool' ? TOOLS : null;
  return list?.find((x) => x.id === v)?.icon ?? null;
}

function Catalog({ me, owned, gems, deal, onBuyGems, onBuyMoney, wallet }: {
  wallet: Wallet | null;
  me: Profile;
  owned: Set<string>;
  gems: number;
  deal: DailyDeal | null;
  onBuyGems: (id: string, label: string) => void;
  onBuyMoney: (id: string) => void;
}) {
  const [kind, setKind] = useState<ItemKind>('figure');
  const items = SHOP_ITEMS.filter((i) => i.kind === kind && i.price > 0 && !i.pass_only);
  const plus = isPlus(wallet);
  const [sel, setSel] = useState<string>(items[0]?.id ?? '');
  useEffect(() => {
    setSel(SHOP_ITEMS.find((i) => i.kind === kind && i.price > 0 && !i.pass_only)?.id ?? '');
  }, [kind]);
  const item = SHOP_ITEMS.find((i) => i.id === sel);
  const price = item ? memberPrice(deal?.itemId === item.id ? deal.dealPrice : item.price, plus) : 0;
  const preview = item ? itemOn(me.avatar, item.id) : me.avatar;
  return (
    <section className="row catalog">
      <div className="row-head">
        <h2>Avatar shop</h2>
        <div className="seg-tabs" role="tablist">
          {KIND_TABS.map((t) => (
            <button key={t.kind} role="tab" aria-selected={kind === t.kind} className={kind === t.kind ? 'on' : ''} onClick={() => setKind(t.kind)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="catalog-body">
        <div className="tryon panel">
          <Suspense fallback={<AvatarIcon avatar={preview} size={200} />}>
            <AvatarPreview3D avatar={preview} name={me.name} size={230} />
          </Suspense>
          {item && (
            <div className="tryon-info">
              <b>{item.name}</b>
              {owned.has(item.id) ? (
                <span className="owned-tag">Owned ✓ — wear it from your profile</span>
              ) : (
                <div className="buy-row">
                  <button className="btn primary" disabled={gems < price} onClick={() => onBuyGems(item.id, item.name)} title={gems < price ? 'Not enough Gems' : ''}>
                    Buy for <Gem n={price} />
                  </button>
                  <span className="muted small">or</span>
                  <button className="btn" onClick={() => onBuyMoney(item.id)}>
                    {formatINR(itemPriceInr(item.price))}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="item-grid">
          {items.map((it) => {
            const isDeal = deal?.itemId === it.id;
            const icon = itemIcon(it.id);
            return (
              <button key={it.id} className={`item-card ${owned.has(it.id) ? 'owned' : ''} ${sel === it.id ? 'sel' : ''}`} onClick={() => setSel(it.id)}>
                <div className="item-art">
                  <AvatarIcon avatar={itemOn(me.avatar, it.id)} size={84} />
                  {icon && <span className="item-emoji">{icon}</span>}
                  {isDeal && <span className="deal-tag">-30%</span>}
                </div>
                <b>{it.name}</b>
                {owned.has(it.id) ? <span className="owned-tag">Owned ✓</span> : <Gem n={memberPrice(isDeal ? deal!.dealPrice : it.price, plus)} />}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
import { AvatarIcon, Modal } from '../ui/common';
import { InviteCard } from './Friends';

export { Gem } from '../ui/Gem';
import { Gem } from '../ui/Gem';

function useCountdown(to: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((to - now) / 1000));
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`;
}

export default function Shop({ me }: { me: Profile }) {
  const { wallet, refresh } = useWallet();
  const [deal, setDeal] = useState<DailyDeal | null>(null);
  const [packs, setPacks] = useState<GemPack[]>([]);
  const [buying, setBuying] = useState<GemPack | null>(null);
  const [buyingItem, setBuyingItem] = useState<string | null>(null);
  const [showOdds, setShowOdds] = useState(false);

  useEffect(() => {
    void backend.dailyDeal().then(setDeal).catch(() => {});
    void backend.gemPacks().then(setPacks).catch(() => {});
    const q = new URLSearchParams(location.search);
    const orderId = q.get('order_id');
    if (orderId && backend.confirmPayment) {
      history.replaceState(null, '', location.pathname + location.hash);
      void backend.confirmPayment(orderId).then((status) => {
        if (status === 'paid') {
          sfx.win();
          feel.win();
          toast('🎉 Payment successful — enjoy your purchase!');
        } else if (status === 'active' || status === 'pending') toast('Payment is still processing — it will appear soon.');
        else toast('Payment wasn’t completed — nothing was charged.');
        refresh();
      });
    }
  }, [refresh]);

  const buyItem = async (id: string, label: string) => {
    try {
      await backend.buyItem(id);
      sfx.correct();
      feel.coin();
      toast(`Unlocked ${label}! Equip it on your profile.`);
      refresh();
    } catch (e) {
      toast((e as Error).message.includes('not_enough') ? 'Not enough Gems yet 💎' : 'Could not buy that right now.');
    }
  };

  const claim = async () => {
    await backend.claimDaily();
    sfx.coin();
    feel.coin();
    toast(`+${isPlus(wallet) ? DAILY_GEMS * 2 : DAILY_GEMS} 💎 daily reward!`);
    refresh();
  };

  const owned = new Set(wallet?.owned ?? []);

  return (
    <div className="page shop">
      <div className="shop-head">
        <div>
          <h1>Gem Shop</h1>
          <p className="muted">Spin the wheel every day, unlock rare hats, and grab today’s deal.</p>
        </div>
        <div className="balance">
          <span className="muted small">Your Gems</span>
          <Gem n={wallet?.gems ?? '…'} big />
        </div>
      </div>
      <PassStrip />

      <div className="shop-grid">
        <section className="panel wheel-panel">
          <div className="row-head">
            <h2>🎡 Daily Spin</h2>
            <button className="btn small ghost" onClick={() => setShowOdds(true)}>
              See odds
            </button>
          </div>
          <SpinWheel canSpin={!!wallet?.canSpin} onDone={refresh} />
          {wallet?.canSpin && (wallet.spinsLeft ?? 1) > 1 && <p className="muted small center-text">⭐ Plus: {wallet.spinsLeft} spins left today</p>}
          {!isPlus(wallet) && <p className="muted small center-text">⭐ Plus members get 2 spins every day</p>}
        </section>

        <div className="shop-side">
          {deal && <DealCard deal={deal} owned={owned.has(deal.itemId)} onBuy={() => buyItem(deal.itemId, deal.name)} gems={wallet?.gems ?? 0} />}
          <section className="panel daily">
            <h2>🎁 Daily reward</h2>
            <p className="muted small">
              Come back every day for {isPlus(wallet) ? DAILY_GEMS * 2 : DAILY_GEMS} free Gems{isPlus(wallet) ? ' (Plus double reward ⭐)' : ''}. Each round you play earns {ROUND_GEMS} Gem (up to {MAX_ROUNDS_REWARDED} a day) —{' '}
              {wallet?.roundsRewardedToday ?? 0}/{MAX_ROUNDS_REWARDED} today.
            </p>
            <button className="btn primary" disabled={!wallet?.canClaimDaily} onClick={claim}>
              {wallet?.canClaimDaily ? `Claim ${isPlus(wallet) ? DAILY_GEMS * 2 : DAILY_GEMS} 💎` : 'Claimed today ✓'}
            </button>
          </section>
        </div>
      </div>

      <PlusBanner wallet={wallet} />
      <Catalog me={me} wallet={wallet} owned={owned} gems={wallet?.gems ?? 0} deal={deal} onBuyGems={buyItem} onBuyMoney={(id) => setBuyingItem(id)} />

      <InviteCard code={me.friendCode} />
      <section className="row">
        <h2>Get more Gems</h2>
        <p className="muted small">Pay with UPI, cards or netbanking — Gems arrive instantly.</p>
        <div className="pack-grid">
          {packs.map((p, i) => {
            const bought = wallet?.boughtPacks?.includes(p.id) && p.once_per_player;
            const bundle = (p.items?.length ?? 0) > 0;
            return (
              <button key={p.id} className={`pack-card ${bundle ? 'bundle' : ''}`} disabled={bought} onClick={() => setBuying(p)}>
                {bundle && <span className="pack-ribbon">{p.once_per_player ? 'One-time offer' : 'Best value'}</span>}
                <span className="pack-gems">{'💎'.repeat(Math.min(5, i % 4 + 1))}</span>
                <b>{p.name ?? `${p.gems} Gems`}</b>
                <Gem n={p.gems} />
                {bundle && <span className="muted small">+ {p.items!.map((x) => SHOP_ITEMS.find((s) => s.id === x)?.name ?? x).join(' + ')}</span>}
                <span className="pack-price">{bought ? 'Bought ✓' : formatPrice(p)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {buying && <PayModal pack={buying} onClose={() => setBuying(null)} />}
      {buyingItem && <PayModal itemId={buyingItem} onClose={() => setBuyingItem(null)} />}
      {showOdds && (
        <Modal title="Daily Spin odds" onClose={() => setShowOdds(false)}>
          <p className="muted small">One free spin every day. Spins can’t be bought. The server picks the prize with these exact chances:</p>
          <ul className="odds">
            {WHEEL.map((w) => (
              <li key={w.gems}>
                <span className="odds-dot" style={{ background: w.color }} />
                <Gem n={w.gems} />
                <b>{w.odds}%</b>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}

function DealCard({ deal, owned, onBuy, gems }: { deal: DailyDeal; owned: boolean; onBuy: () => void; gems: number }) {
  const left = useCountdown(deal.endsAt);
  const me = backend.currentUser();
  return (
    <section className="panel deal">
      <div className="row-head">
        <h2>🔥 Today’s deal</h2>
        <span className="muted small">ends in {left}</span>
      </div>
      <div className="deal-body">
        {me && <AvatarIcon avatar={itemOn(me.avatar, deal.itemId)} size={84} />}
        <div>
          <b>{deal.name}</b>
          <div>
            <s className="muted">
              <Gem n={deal.price} />
            </s>{' '}
            <Gem n={deal.dealPrice} big />
          </div>
          {owned ? (
            <span className="owned-tag">Owned ✓</span>
          ) : (
            <button className="btn primary small" disabled={gems < deal.dealPrice} onClick={onBuy}>
              Buy for {deal.dealPrice} 💎
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function SpinWheel({ canSpin, onDone }: { canSpin: boolean; onDone: () => void }) {
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [prize, setPrize] = useState<number | null>(null);
  const wheelRef = useRef<SVGGElement>(null);
  // Slices follow the odds, but rare big prizes get a bigger minimum so you can see them. Exact odds are under "See odds".
  const slices = useMemo(() => {
    const min = 16;
    const raw = WHEEL.map((w) => Math.max(min, (w.odds / 100) * 360));
    const k = 360 / raw.reduce((a, b) => a + b, 0);
    let start = 0;
    return WHEEL.map((w, i) => {
      const size = raw[i] * k;
      const s = { ...w, start, size };
      start += size;
      return s;
    });
  }, []);

  const spin = async () => {
    if (spinning || !canSpin) return;
    setSpinning(true);
    setPrize(null);
    try {
      const res = await backend.spinWheel();
      const slice = slices.find((s) => s.gems === res.prize) ?? slices[0];
      const inSlice = slice.start + slice.size * (0.25 + Math.random() * 0.5);
      const target = 360 * 7 + (360 - inSlice);
      setAngle((a) => a - (a % 360) + target);
      let ticks = 0;
      const tick = setInterval(() => {
        sfx.tick();
        if (++ticks > 26) clearInterval(tick);
      }, 170);
      setTimeout(() => {
        setSpinning(false);
        setPrize(res.prize);
        if (res.prize >= 25) {
          sfx.win();
          feel.win();
        } else {
          sfx.coin();
          feel.coin();
        }
        onDone();
      }, 5200);
    } catch (e) {
      setSpinning(false);
      toast((e as Error).message.includes('already') ? 'You already spun today — come back tomorrow!' : 'The wheel is stuck — try again soon.');
    }
  };

  const R = 140;
  const arc = (a0: number, a1: number) => {
    const p = (a: number) => [R + R * Math.sin((a * Math.PI) / 180), R - R * Math.cos((a * Math.PI) / 180)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M${R},${R} L${x0},${y0} A${R},${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1} Z`;
  };

  return (
    <div className="wheel-wrap">
      <div className="wheel-stage">
        <svg viewBox={`-10 -10 ${R * 2 + 20} ${R * 2 + 20}`} className="wheel-svg" role="img" aria-label="Daily spin wheel">
          <defs>
            <radialGradient id="hub" cx="50%" cy="40%">
              <stop offset="0" stopColor="#fff" />
              <stop offset="1" stopColor="#b9a8ff" />
            </radialGradient>
          </defs>
          <circle cx={R} cy={R} r={R + 8} fill="#1b1640" stroke="#ffd24a" strokeWidth="4" />
          <g ref={wheelRef} style={{ transform: `rotate(${angle}deg)`, transformOrigin: `${R}px ${R}px`, transition: spinning ? 'transform 5s cubic-bezier(.12,.6,.12,1)' : 'none' }}>
            {slices.map((s) => {
              const mid = s.start + s.size / 2;
              return (
                <g key={s.gems}>
                  <path d={arc(s.start, s.start + s.size)} fill={s.color} stroke="#0b0a1a" strokeWidth="2" />
                  {s.size > 12 && (
                    <text
                      x={R}
                      y={R - R * 0.72}
                      transform={`rotate(${mid} ${R} ${R})`}
                      textAnchor="middle"
                      className="wheel-label"
                    >
                      {s.gems}
                    </text>
                  )}
                </g>
              );
            })}
            {Array.from({ length: 24 }, (_, i) => (
              <circle key={i} cx={R + (R + 2) * Math.sin((i / 24) * Math.PI * 2)} cy={R - (R + 2) * Math.cos((i / 24) * Math.PI * 2)} r="3" fill="#fff6c8" />
            ))}
          </g>
          <circle cx={R} cy={R} r="30" fill="url(#hub)" stroke="#0b0a1a" strokeWidth="3" />
          <text x={R} y={R + 9} textAnchor="middle" fontSize="26">
            💎
          </text>
          <path d={`M${R - 14},-8 L${R + 14},-8 L${R},22 Z`} fill="#ff3d7f" stroke="#fff" strokeWidth="3" />
        </svg>
        {prize !== null && (
          <div className={`wheel-prize ${prize >= 25 ? 'jackpot' : ''}`}>
            <span>You won</span>
            <Gem n={prize} big />
          </div>
        )}
      </div>
      <button className="btn primary big spin-btn" disabled={!canSpin || spinning} onClick={spin}>
        {spinning ? 'Spinning…' : canSpin ? 'SPIN!' : 'Come back tomorrow'}
      </button>
    </div>
  );
}

export function PayModal({ pack, itemId, plan, onClose }: { pack?: GemPack; itemId?: string; plan?: PlusPlan; onClose: () => void }) {
  const item = itemId ? SHOP_ITEMS.find((i) => i.id === itemId) : undefined;
  const label = plan ? `PlayForge ${plan.name}` : pack ? pack.name ?? `${pack.gems} Gems` : item?.name ?? '';
  const rupees = plan ? plan.price_inr : pack ? pack.price_inr ?? 0 : itemPriceInr(item?.price ?? 0);
  const [phone, setPhone] = useState(() => {
    try {
      return localStorage.getItem('pf:payPhone') ?? '';
    } catch {
      return '';
    }
  });
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const digits = phone.replace(/\D/g, '').slice(-10);
  const ok = /^[6-9]\d{9}$/.test(digits) && (!email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));

  const pay = async () => {
    if (!backend.checkout) return setError('Buying needs the online version of PlayForge.');
    setBusy(true);
    setError('');
    try {
      localStorage.setItem('pf:payPhone', digits);
    } catch {
      /* ignore */
    }
    try {
      await backend.checkout(plan ? { planId: plan.id } : pack ? { packId: pack.id } : { itemId }, { phone: digits, email: email.trim() || undefined });
    } catch (e) {
      const code = (e as Error).message;
      setError(
        code === 'payments_not_configured'
          ? 'Payments aren’t switched on yet — check back soon!'
          : code === 'not_available'
            ? pack
              ? 'This pack has already been bought on this account.'
              : 'You already own this item.'
            : code === 'bad_phone'
              ? 'Enter a 10-digit mobile number.'
              : 'Couldn’t open the payment page. Please try again.',
      );
      setBusy(false);
    }
  };

  return (
    <Modal title="Checkout" onClose={onClose}>
      <form
        className="checkout"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && !busy) void pay();
        }}
      >
        <div className="checkout-pack">
          {plan ? <span className="fig-emoji big">⭐</span> : pack ? <Gem n={pack.gems} big /> : <span className="fig-emoji big">{itemIcon(itemId!) ?? '🛍️'}</span>}
          <span className="checkout-what">
            <b>{label}</b>
            {pack?.items?.length ? <span className="muted small">+ {pack.items.map((x) => SHOP_ITEMS.find((s) => s.id === x)?.name ?? x).join(' + ')}</span> : null}
          </span>
          <b className="checkout-price">{formatINR(rupees)}</b>
        </div>
        <label className="field">
          <span>Mobile number</span>
          <div className="phone">
            <span>+91</span>
            <input inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 12))} placeholder="98765 43210" />
          </div>
        </label>
        <label className="field">
          <span>Email for the receipt (optional)</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn primary big pay-btn" disabled={!ok || busy}>
          {busy ? 'Opening secure payment…' : `Pay ${formatINR(rupees)}`}
        </button>
        <p className="muted small pay-note">🔒 Secure payment by Cashfree · UPI, cards, netbanking & wallets. Gems can only be used in PlayForge.</p>
        <p className="muted small pay-note">
          By paying you agree to our <a href="/terms">Terms</a> and <a href="/refunds">Refunds policy</a>.
        </p>
      </form>
    </Modal>
  );
}

function PlusBanner({ wallet }: { wallet: Wallet | null }) {
  const member = isPlus(wallet);
  return (
    <button className={`plus-banner ${member ? 'member' : ''}`} onClick={() => nav('/plus')}>
      <span className="plus-star">⭐</span>
      <span className="plus-banner-text">
        <b>{member ? 'You’re PlayForge Plus' : 'Get PlayForge Plus'}</b>
        <span>{member ? '10% off is already applied to these prices.' : '450 Gems every month · 10% off · 2 daily spins · golden Aura — from ₹149'}</span>
      </span>
      <span className="btn small">{member ? 'Manage' : 'See Plus'}</span>
    </button>
  );
}

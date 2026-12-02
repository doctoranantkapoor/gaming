import { useEffect, useMemo, useRef, useState } from 'react';
import { backend, toast, useWallet } from '../app';
import type { Profile } from '../backend/types';
import { feel } from '../game/fx';
import { sfx } from '../game/sfx';
import { HATS, type HatId } from '../game/avatar';
import { DAILY_GEMS, MAX_ROUNDS_REWARDED, ROUND_GEMS, SHOP_ITEMS, WHEEL, formatPrice, type DailyDeal, type GemPack } from '../game/shop';
import { AvatarIcon, Modal } from '../ui/common';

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
  const [showOdds, setShowOdds] = useState(false);

  useEffect(() => {
    void backend.dailyDeal().then(setDeal).catch(() => {});
    void backend.gemPacks().then(setPacks).catch(() => {});
    const q = new URLSearchParams(location.search);
    if (q.get('paid')) {
      toast('💎 Payment received — your Gems are on the way!');
      setTimeout(refresh, 2500);
      history.replaceState(null, '', location.pathname + location.hash);
    } else if (q.get('cancelled')) {
      toast('Payment cancelled — nothing was charged.');
      history.replaceState(null, '', location.pathname + location.hash);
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
    toast(`+${DAILY_GEMS} 💎 daily reward!`);
    refresh();
  };

  const owned = new Set(wallet?.owned ?? []);
  const items = SHOP_ITEMS.filter((i) => i.price > 0);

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

      <div className="shop-grid">
        <section className="panel wheel-panel">
          <div className="row-head">
            <h2>🎡 Daily Spin</h2>
            <button className="btn small ghost" onClick={() => setShowOdds(true)}>
              See odds
            </button>
          </div>
          <SpinWheel canSpin={!!wallet?.canSpin} onDone={refresh} />
        </section>

        <div className="shop-side">
          {deal && <DealCard deal={deal} owned={owned.has(deal.itemId)} onBuy={() => buyItem(deal.itemId, deal.name)} gems={wallet?.gems ?? 0} />}
          <section className="panel daily">
            <h2>🎁 Daily reward</h2>
            <p className="muted small">
              Come back every day for {DAILY_GEMS} free Gems. Each round you play earns {ROUND_GEMS} Gem (up to {MAX_ROUNDS_REWARDED} a day) —{' '}
              {wallet?.roundsRewardedToday ?? 0}/{MAX_ROUNDS_REWARDED} today.
            </p>
            <button className="btn primary" disabled={!wallet?.canClaimDaily} onClick={claim}>
              {wallet?.canClaimDaily ? `Claim ${DAILY_GEMS} 💎` : 'Claimed today ✓'}
            </button>
          </section>
        </div>
      </div>

      <section className="row">
        <h2>Avatar items</h2>
        <div className="item-grid">
          {items.map((it) => {
            const hat = it.id.replace('hat:', '') as HatId;
            const isDeal = deal?.itemId === it.id;
            const price = isDeal ? deal!.dealPrice : it.price;
            return (
              <div key={it.id} className={`item-card ${owned.has(it.id) ? 'owned' : ''}`}>
                <div className="item-art">
                  <AvatarIcon avatar={{ ...me.avatar, hat }} size={96} />
                  {isDeal && <span className="deal-tag">-30%</span>}
                </div>
                <b>{HATS.find((h) => h.id === hat)?.name ?? it.name}</b>
                {owned.has(it.id) ? (
                  <span className="owned-tag">Owned ✓</span>
                ) : (
                  <button className="btn small primary" disabled={(wallet?.gems ?? 0) < price} onClick={() => buyItem(it.id, it.name)}>
                    <Gem n={price} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="row">
        <h2>Get more Gems</h2>
        <p className="muted small">Gem packs cost real money. A parent or guardian must approve every purchase.</p>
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

      {buying && <GrownUpCheckout pack={buying} onClose={() => setBuying(null)} />}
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
  const hat = deal.itemId.replace('hat:', '') as HatId;
  const me = backend.currentUser();
  return (
    <section className="panel deal">
      <div className="row-head">
        <h2>🔥 Today’s deal</h2>
        <span className="muted small">ends in {left}</span>
      </div>
      <div className="deal-body">
        {me && <AvatarIcon avatar={{ ...me.avatar, hat }} size={84} />}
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
  // Slices are drawn by their real odds (tiny prizes get a small minimum so they stay visible).
  const slices = useMemo(() => {
    const min = 3;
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

function GrownUpCheckout({ pack, onClose }: { pack: GemPack; onClose: () => void }) {
  const [a] = useState(() => 11 + Math.floor(Math.random() * 8));
  const [b] = useState(() => 6 + Math.floor(Math.random() * 7));
  const [answer, setAnswer] = useState('');
  const [email, setEmail] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ok = Number(answer) === a * b && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && adult;

  const go = async () => {
    if (!backend.checkout) {
      setError('Buying Gems needs the online version of PlayForge.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const url = await backend.checkout(pack.id, email.trim());
      location.href = url;
    } catch (e) {
      const code = (e as Error).message;
      setError(
        code === 'payments_not_configured'
          ? 'Gem purchases aren’t switched on yet — check back soon!'
          : code === 'not_available'
            ? 'This pack has already been bought on this account.'
            : 'Couldn’t start the payment. Please try again.',
      );
      setBusy(false);
    }
  };

  return (
    <Modal title="Ask a grown-up 👨‍👩‍👧" onClose={onClose}>
      <div className="checkout">
        <div className="checkout-pack">
          <Gem n={pack.gems} big />
          <span>
            {pack.name} · <b>{formatPrice(pack)}</b>
          </span>
        </div>
        <p className="muted small">This costs real money. A parent or guardian needs to finish this purchase on the secure payment page.</p>
        <label className="field">
          <span>
            Grown-up check: what is {a} × {b}?
          </span>
          <input inputMode="numeric" value={answer} onChange={(e) => setAnswer(e.target.value.replace(/\D/g, ''))} aria-label="Answer" />
        </label>
        <label className="field">
          <span>Parent or guardian email (for the receipt)</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="toggle">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I am a parent or guardian, aged 18 or over
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn primary big" disabled={!ok || busy} onClick={go}>
          {busy ? 'Opening secure payment…' : `Continue to payment · ${formatPrice(pack)}`}
        </button>
        <p className="muted small">Payments are handled by Stripe. PlayForge never sees card details. Gems are for this game only and can’t be exchanged for money.</p>
      </div>
    </Modal>
  );
}

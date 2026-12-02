import { lazy, Suspense, useEffect, useState } from 'react';
import { backend, toast, useWallet } from '../app';
import type { Profile } from '../backend/types';
import { feel } from '../game/fx';
import { sfx } from '../game/sfx';
import { PLUS_PERKS, PLUS_PLANS, formatINR, isPlus, type PlusPlan } from '../game/shop';
import { AvatarIcon } from '../ui/common';
import { Gem } from '../ui/Gem';
import { PayModal } from './Shop';

const AvatarPreview3D = lazy(() => import('../ui/AvatarPreview3D'));

function daysLeft(until: number) {
  return Math.max(0, Math.ceil((until - Date.now()) / 86400000));
}

export default function Plus({ me }: { me: Profile }) {
  const { wallet, refresh } = useWallet();
  const [plans, setPlans] = useState<PlusPlan[]>(PLUS_PLANS);
  const [buying, setBuying] = useState<PlusPlan | null>(null);
  const member = isPlus(wallet);

  useEffect(() => {
    void backend.plusPlans().then((p) => p.length && setPlans(p)).catch(() => {});
    const q = new URLSearchParams(location.search);
    const orderId = q.get('order_id');
    if (orderId && backend.confirmPayment) {
      history.replaceState(null, '', location.pathname + location.hash);
      void backend.confirmPayment(orderId).then((status) => {
        if (status === 'paid') {
          sfx.win();
          feel.win();
          toast('⭐ Welcome to PlayForge Plus! Your 450 Gems are in.');
        } else if (status === 'active' || status === 'pending') toast('Payment is still processing — Plus will switch on soon.');
        else toast('Payment wasn’t completed — nothing was charged.');
        refresh();
      });
    }
  }, [refresh]);

  const monthly = plans[0]?.price_inr ?? 149;
  const claim = async () => {
    await backend.claimPlusGems();
    sfx.win();
    feel.coin();
    toast('+450 💎 monthly Plus Gems!');
    refresh();
  };

  return (
    <div className="page plus-page">
      <section className="plus-hero">
        <div className="plus-hero-copy">
          <span className="plus-kicker">⭐ PlayForge Plus</span>
          <h1>{member ? 'You’re a Plus member!' : 'More Gems. Better deals. Golden style.'}</h1>
          {member && wallet?.plusUntil ? (
            <p>
              Your Plus lasts until <b>{new Date(wallet.plusUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</b> ({daysLeft(wallet.plusUntil)} days
              left).
            </p>
          ) : (
            <p>Everything below for {formatINR(monthly)} a month — less on longer plans.</p>
          )}
          {member && wallet?.canClaimPlus && (
            <button className="btn primary big claim-plus" onClick={claim}>
              Claim your 450 monthly <Gem n="" />
            </button>
          )}
          {member && !wallet?.canClaimPlus && <p className="muted small">Monthly Gems claimed ✓ — next batch in 30 days.</p>}
        </div>
        <div className="plus-hero-art">
          <Suspense fallback={<AvatarIcon avatar={{ ...me.avatar, back: 'aura' }} size={200} />}>
            <AvatarPreview3D avatar={{ ...me.avatar, back: 'aura' }} name={`⭐ ${me.name}`} size={230} />
          </Suspense>
        </div>
      </section>

      <section className="perk-grid">
        {PLUS_PERKS.map((p) => (
          <div key={p.title} className="perk">
            <span className="perk-icon">{p.icon}</span>
            <b>{p.title}</b>
            <span className="muted small">{p.text}</span>
          </div>
        ))}
      </section>

      <section className="row">
        <h2>{member ? 'Add more time' : 'Choose your plan'}</h2>
        <div className="plan-grid">
          {plans.map((plan) => {
            const months = Math.round(plan.days / 30);
            const perMonth = plan.price_inr / Math.max(1, plan.days / 30.4);
            const save = Math.round((1 - perMonth / monthly) * 100);
            const best = plan.id === 'plus-12m';
            return (
              <button key={plan.id} className={`plan-card ${best ? 'best' : ''}`} onClick={() => setBuying(plan)}>
                {best && <span className="pack-ribbon">Best value</span>}
                <span className="plan-length">{months === 12 ? '12 months' : months === 1 ? '1 month' : `${months} months`}</span>
                <span className="plan-price">{formatINR(plan.price_inr)}</span>
                <span className="muted small">{months > 1 ? `${formatINR(Math.round(perMonth))}/month${save > 0 ? ` · save ${save}%` : ''}` : 'Try it out'}</span>
                <span className="plan-gems">
                  <Gem n={plan.monthly_gems * Math.max(1, months)} /> over the plan
                </span>
                <span className="btn primary">{member ? 'Add time' : 'Get Plus'}</span>
              </button>
            );
          })}
        </div>
        <p className="muted small">
          Plus is a prepaid pass: it doesn’t renew automatically, so you’re never charged by surprise. We’ll remind you before it ends. Monthly Gems are claimed
          here each month while you’re a member.
        </p>
      </section>

      {buying && <PayModal plan={buying} onClose={() => setBuying(null)} />}
    </div>
  );
}

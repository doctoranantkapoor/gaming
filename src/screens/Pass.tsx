import { useEffect, useRef, useState } from 'react';
import { backend, nav, toast } from '../app';
import type { Profile } from '../backend/types';
import { BACKS, TOOLS, type Avatar } from '../game/avatar';
import { PASS_REWARDS, claimable, trackGems, type PassReward, type SeasonPass } from '../game/pass';
import { SHOP_ITEMS } from '../game/shop';
import { sfx } from '../game/sfx';
import { AvatarIcon } from '../ui/common';

export function itemName(id: string) {
  return SHOP_ITEMS.find((i) => i.id === id)?.name ?? id;
}

/** A small picture of a reward: Gems, a hat on your head, or the item's icon. */
export function RewardIcon({ reward, avatar, size = 46 }: { reward: PassReward; avatar: Avatar; size?: number }) {
  if ('gems' in reward)
    return (
      <span className="rw-gems" style={{ fontSize: size * 0.34 }}>
        💎<b>{reward.gems}</b>
      </span>
    );
  const [kind, v] = reward.item.split(':');
  if (kind === 'hat') return <AvatarIcon avatar={{ ...avatar, hat: v as Avatar['hat'] }} size={size} />;
  const icon = kind === 'back' ? BACKS.find((b) => b.id === v)?.icon : kind === 'tool' ? TOOLS.find((t) => t.id === v)?.icon : '🎁';
  return (
    <span className="rw-icon" style={{ fontSize: size * 0.6 }}>
      {icon ?? '🎁'}
    </span>
  );
}

function errText(e: unknown) {
  const m = (e as Error).message;
  if (m.includes('not_enough_gems')) return 'Not enough Gems yet 💎';
  if (m.includes('already_premium')) return 'You already have Premium!';
  if (m.includes('max_tier')) return 'You’ve reached the last tier!';
  if (m.includes('premium_needed')) return 'Unlock Premium to claim this one';
  if (m.includes('tier_locked')) return 'Reach this tier first — keep playing!';
  if (m.includes('already_claimed')) return 'Already claimed';
  return 'Something went wrong — try again.';
}

function daysLeft(endsAt: number) {
  const d = Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));
  return d === 1 ? '1 day' : `${d} days`;
}

export default function Pass({ me }: { me: Profile }) {
  const [pass, setPass] = useState<SeasonPass | null>(null);
  const [busy, setBusy] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void backend
      .myPass()
      .then((p) => live && setPass(p))
      .catch(() => toast('Couldn’t load the pass — try again.'));
    return () => {
      live = false;
    };
  }, []);
  // Scroll the track to where you are.
  useEffect(() => {
    if (!pass || !trackRef.current) return;
    const col = trackRef.current.querySelector<HTMLElement>(`[data-tier="${Math.max(1, pass.tier)}"]`);
    if (col) trackRef.current.scrollLeft = col.offsetLeft - trackRef.current.clientWidth / 2 + col.clientWidth / 2;
  }, [pass?.tier]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pass)
    return (
      <div className="page center">
        <div className="spinner" />
      </div>
    );

  const ready = claimable(pass);
  const into = pass.tier >= pass.maxTier ? pass.tierXp : pass.xp % pass.tierXp;
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const claim = (tier: number | null, premium: boolean) =>
    run(async () => {
      const r = await backend.claimPass(tier, premium);
      setPass(r.pass);
      sfx.correct();
      const parts = [r.gems ? `+${r.gems} 💎` : '', ...r.items.map((i) => `${itemName(i)} unlocked!`)].filter(Boolean);
      toast(parts.length ? parts.join(' · ') : 'Claimed!');
    });

  return (
    <div className="page pass-page">
      <button className="btn ghost" onClick={() => history.back()}>
        ← Back
      </button>
      <section className="pass-hero">
        <div className="pass-title">
          <span className="pass-kicker">🎟️ FORGE PASS</span>
          <h1>{pass.name}</h1>
          <p className="muted">Ends in {daysLeft(pass.endsAt)}. Every game you play earns XP — climb 30 tiers for rewards.</p>
        </div>
        <div className="pass-tier-box">
          <div className="pass-tier-num">
            <span className="muted small">Tier</span>
            <b>{pass.tier}</b>
            <span className="muted">/ {pass.maxTier}</span>
          </div>
          <div className="xp-bar">
            <div className="xp-fill" style={{ width: `${Math.round((into / pass.tierXp) * 100)}%` }} />
            <span className="xp-text">{pass.tier >= pass.maxTier ? 'All tiers done! 🎉' : `${into} / ${pass.tierXp} XP to tier ${pass.tier + 1}`}</span>
          </div>
          {pass.tier < pass.maxTier && (
            <button className="btn small" disabled={busy} onClick={() => run(async () => setPass((await backend.buyPassTier()).pass))}>
              ⏩ Skip a tier · {pass.tierPrice} 💎
            </button>
          )}
        </div>
      </section>

      {!pass.premium ? (
        <section className="pass-premium-cta">
          <div className="pass-cta-items">
            {['hat:flame', 'hat:viking', 'hat:star'].map((id) => (
              <AvatarIcon key={id} avatar={{ ...me.avatar, hat: id.split(':')[1] as Avatar['hat'] }} size={58} />
            ))}
          </div>
          <div className="pass-cta-text">
            <h2>Unlock Premium</h2>
            <p className="muted">
              3 hats you can’t get anywhere else, plus Magic wand, Hero cape, Glow sword and {trackGems('premium')} 💎 back as you climb. Rewards
              for tiers you’ve already reached unlock right away.
            </p>
          </div>
          <div className="pass-cta-buttons">
            <button className="btn primary big" disabled={busy} onClick={() => run(async () => {
              const r = await backend.buyPremiumPass();
              setPass(r.pass);
              sfx.levelUp();
              toast('Premium unlocked! 🎟️ Claim your rewards');
            })}>
              Unlock for {pass.price} 💎
            </button>
            {backend.kind === 'online' && (
              <button className="btn small" onClick={() => nav('/plus')}>
                ⭐ Or get Plus — Premium included
              </button>
            )}
          </div>
        </section>
      ) : (
        <p className="pass-premium-on">{pass.plus && !pass.bought ? '⭐ Premium is included with your Plus membership' : '🎟️ Premium unlocked — enjoy every reward!'}</p>
      )}

      <div className="pass-actions">
        <span className="muted small">
          Free track: {trackGems('free')} 💎 + Headphones · Premium track: {trackGems('premium')} 💎 + 6 items
        </span>
        {ready.length > 0 && (
          <button className="btn primary" disabled={busy} onClick={() => claim(null, false)}>
            🎁 Claim all ({ready.length})
          </button>
        )}
      </div>

      <div className="pass-track" ref={trackRef}>
        <div className="pass-labels">
          <span />
          <span className="pass-label">Free</span>
          <span className="pass-label premium">Premium</span>
        </div>
        {PASS_REWARDS.map((t) => {
          const reached = t.tier <= pass.tier;
          const freeDone = pass.claimedFree.includes(t.tier);
          const premDone = pass.claimedPremium.includes(t.tier);
          return (
            <div key={t.tier} data-tier={t.tier} className={`pass-col ${reached ? 'reached' : ''} ${t.tier === pass.tier + 1 ? 'next' : ''}`}>
              <div className="pass-num">{t.tier}</div>
              <button
                className={`pass-cell ${!t.free ? 'empty' : freeDone ? 'done' : reached ? 'ready' : 'locked'}`}
                disabled={!t.free || freeDone || !reached || busy}
                onClick={() => claim(t.tier, false)}
                title={t.free ? ('gems' in t.free ? `${t.free.gems} Gems` : itemName(t.free.item)) : undefined}
              >
                {t.free ? <RewardIcon reward={t.free} avatar={me.avatar} /> : <span className="muted">·</span>}
                {freeDone && <span className="pass-check">✓</span>}
              </button>
              <button
                className={`pass-cell premium ${premDone ? 'done' : !pass.premium ? 'locked prem-locked' : reached ? 'ready' : 'locked'}`}
                disabled={premDone || !reached || !pass.premium || busy}
                onClick={() => claim(t.tier, true)}
                title={'gems' in t.premium ? `${t.premium.gems} Gems` : itemName(t.premium.item)}
              >
                <RewardIcon reward={t.premium} avatar={me.avatar} />
                {premDone && <span className="pass-check">✓</span>}
                {!pass.premium && <span className="pass-lock">🔒</span>}
              </button>
            </div>
          );
        })}
      </div>
      <p className="muted small center-text">A new pass with a new name starts every month. Unclaimed rewards don’t carry over — claim them before it ends!</p>
    </div>
  );
}

/** Home: a strip showing your pass tier, with a link to the pass. */
export function PassStrip() {
  const [pass, setPass] = useState<SeasonPass | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void backend.myPass().then((p) => live && setPass(p)).catch(() => {});
    load();
    const off = backend.onDataChange(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  if (!pass) return null;
  const ready = claimable(pass).length;
  const into = pass.tier >= pass.maxTier ? pass.tierXp : pass.xp % pass.tierXp;
  return (
    <button className="pass-strip" onClick={() => nav('/pass')}>
      <span className="pass-strip-icon">🎟️</span>
      <span className="pass-strip-body">
        <b>
          Forge Pass · {pass.name} {pass.premium && <span className="plus-tag">PREMIUM</span>}
        </b>
        <span className="quest-track">
          <span className="quest-fill" style={{ width: `${(into / pass.tierXp) * 100}%` }} />
        </span>
        <span className="muted small">
          Tier {pass.tier}/{pass.maxTier} · ends in {daysLeft(pass.endsAt)}
        </span>
      </span>
      {ready > 0 ? <span className="pill">{ready} to claim</span> : <span className="btn small">Open</span>}
    </button>
  );
}

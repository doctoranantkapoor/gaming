import { useState } from 'react';
import { backend, nav, toast, useWallet } from '../app';
import { hatPrice, ownsHat } from '../game/shop';
import type { Profile } from '../backend/types';
import { lazy, Suspense } from 'react';
import { BODY_COLORS, BUILDS, FACES, HAIRS, HAIR_COLORS, HATS, HAT_COLORS, PANTS_COLORS, SKIN_TONES, humanParts, randomAvatar, type Avatar } from '../game/avatar';
import { CATEGORIES, STORY_CATEGORY, type CategoryId } from '../game/types';
import { AvatarIcon } from '../ui/common';

const AvatarPreview3D = lazy(() => import('../ui/AvatarPreview3D'));
import { Logo } from '../ui/Logo';

function Swatches({ colors, value, onPick, label }: { colors: string[]; value: string; onPick: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button type="button" key={c} role="radio" aria-checked={value === c} className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onPick(c)} aria-label={`${label} ${c}`} />
      ))}
    </div>
  );
}

export function AvatarBuilder({ value, onChange, name = '' }: { value: Avatar; onChange: (a: Avatar) => void; name?: string }) {
  const set = (p: Partial<Avatar>) => onChange({ ...value, ...p });
  const { wallet } = useWallet();
  const signedIn = !!backend.currentUser();
  const human = value.style === 'human';
  const h = humanParts(value);
  return (
    <div className="avatar-builder">
      <div className="avatar-stage">
        <Suspense fallback={<AvatarIcon avatar={value} size={180} />}>
          <AvatarPreview3D avatar={value} name={name} />
        </Suspense>
        <div className="btn-row center">
          <button className="btn small" type="button" onClick={() => onChange(randomAvatar(human ? 'human' : 'blob'))}>
            🎲 Surprise me
          </button>
        </div>
      </div>
      <div className="avatar-options">
        <div className="seg-tabs" role="tablist" aria-label="Avatar style">
          <button type="button" role="tab" aria-selected={human} className={human ? 'on' : ''} onClick={() => set({ style: 'human', ...humanParts(value) })}>
            🧍 Person
          </button>
          <button type="button" role="tab" aria-selected={!human} className={!human ? 'on' : ''} onClick={() => set({ style: 'blob' })}>
            🟦 Mascot
          </button>
        </div>
        {human && (
          <>
            <div className="opt-label">Skin</div>
            <Swatches colors={SKIN_TONES} value={h.skin} onPick={(c) => set({ skin: c })} label="Skin" />
            <div className="opt-label">Hair</div>
            <div className="opt-row">
              {HAIRS.map((x) => (
                <button type="button" key={x.id} className={`opt text ${h.hair === x.id ? 'on' : ''}`} onClick={() => set({ hair: x.id })}>
                  <AvatarIcon avatar={{ ...value, hair: x.id, hat: 'none' }} size={36} />
                  <span>{x.name}</span>
                </button>
              ))}
            </div>
            <Swatches colors={HAIR_COLORS} value={h.hairColor} onPick={(c) => set({ hairColor: c })} label="Hair colour" />
            <div className="opt-label">Shirt</div>
            <Swatches colors={BODY_COLORS} value={value.body} onPick={(c) => set({ body: c })} label="Shirt colour" />
            <div className="seg">
              {(['short', 'long'] as const).map((sl) => (
                <button type="button" key={sl} className={`btn small ${h.sleeves === sl ? 'primary' : ''}`} onClick={() => set({ sleeves: sl })}>
                  {sl === 'short' ? 'Short sleeves' : 'Long sleeves'}
                </button>
              ))}
            </div>
            <div className="opt-label">Trousers</div>
            <Swatches colors={PANTS_COLORS} value={h.pants} onPick={(c) => set({ pants: c })} label="Trousers colour" />
            <div className="opt-label">Shoes</div>
            <Swatches colors={['#f1f3f5', '#1d1d1d', '#ef476f', '#3a86ff', '#ffd166', '#06d6a0', '#8338ec']} value={h.shoes} onPick={(c) => set({ shoes: c })} label="Shoes colour" />
            <div className="opt-label">Body</div>
            <div className="seg">
              {BUILDS.map((b) => (
                <button type="button" key={b.id} className={`btn small ${h.build === b.id ? 'primary' : ''}`} onClick={() => set({ build: b.id })}>
                  {b.name}
                </button>
              ))}
            </div>
          </>
        )}
        {!human && (
          <>
            <div className="opt-label">Colour</div>
            <Swatches colors={BODY_COLORS} value={value.body} onPick={(c) => set({ body: c })} label="Colour" />
          </>
        )}
        <div className="opt-label">Face</div>
        <div className="opt-row">
          {FACES.map((f) => (
            <button type="button" key={f.id} className={`opt ${value.face === f.id ? 'on' : ''}`} onClick={() => set({ face: f.id })} title={f.name} aria-label={`Face: ${f.name}`}>
              <AvatarIcon avatar={{ ...value, face: f.id, hat: 'none' }} size={40} />
            </button>
          ))}
        </div>
        <div className="opt-label">Hat</div>
        <div className="opt-row">
          {HATS.map((x) => {
            const locked = !ownsHat(signedIn ? wallet : null, x.id);
            return (
              <button
                type="button"
                key={x.id}
                className={`opt ${value.hat === x.id ? 'on' : ''} ${locked ? 'locked' : ''}`}
                onClick={() => {
                  if (!locked) return set({ hat: x.id });
                  toast(`${x.name} costs ${hatPrice(x.id)} 💎`, signedIn ? { label: 'Open Shop', run: () => nav('/shop') } : undefined);
                }}
                title={locked ? `${x.name} — ${hatPrice(x.id)} Gems in the Shop` : x.name}
                aria-label={`Hat: ${x.name}${locked ? ' (locked)' : ''}`}
              >
                <AvatarIcon avatar={{ ...value, hat: x.id }} size={40} />
                {locked && <span className="lock">🔒{hatPrice(x.id)}</span>}
              </button>
            );
          })}
        </div>
        <Swatches colors={HAT_COLORS} value={value.hatColor} onPick={(c) => set({ hatColor: c })} label="Hat colour" />
      </div>
    </div>
  );
}

export function InterestPicker({ value, onChange }: { value: CategoryId[]; onChange: (v: CategoryId[]) => void }) {
  const toggle = (id: CategoryId) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="interest-grid">
      {[...CATEGORIES, STORY_CATEGORY].map((c) => (
        <button type="button" key={c.id} className={`interest ${value.includes(c.id) ? 'on' : ''}`} onClick={() => toggle(c.id)}>
          <span className="cat-icon">{c.icon}</span>
          <b>{c.name}</b>
          <span className="muted small">{c.blurb}</span>
        </button>
      ))}
    </div>
  );
}

export default function Onboarding({ onDone }: { onDone: (p: Profile) => void }) {
  const saved = backend.savedProfiles();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<Avatar>(() => randomAvatar('human'));
  const [interests, setInterests] = useState<CategoryId[]>([]);

  const finish = async () => onDone(await backend.createProfile({ name: name.trim() || 'Player', avatar, interests }));

  return (
    <div className="onboarding">
      <div className="brand big">
        <Logo size={46} />
      </div>
      {step === 0 && (
        <div className="ob-card">
          <h1>Play, build and hang out in 3D worlds</h1>
          <p className="muted">Jump into games made by players, team up with friends, or build your own.</p>
          <label className="field">
            <span>What should we call you?</span>
            <input autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder="Your player name" onKeyDown={(e) => e.key === 'Enter' && name.trim() && setStep(1)} />
          </label>
          <p className="muted small">Use a nickname — not your real full name.</p>
          <button className="btn primary big" disabled={!name.trim()} onClick={() => setStep(1)}>
            Next →
          </button>
          {saved.length > 0 && (
            <div className="saved-players">
              <div className="muted small">Or continue as</div>
              {saved.map((p) => (
                <button key={p.id} className="saved" onClick={async () => onDone(await backend.switchProfile(p.id))}>
                  <AvatarIcon avatar={p.avatar} size={34} /> {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {step === 1 && (
        <div className="ob-card wide">
          <h1>Make your avatar</h1>
          <AvatarBuilder value={avatar} onChange={setAvatar} name={name} />
          <div className="btn-row">
            <button className="btn" onClick={() => setStep(0)}>
              ← Back
            </button>
            <button className="btn primary big" onClick={() => setStep(2)}>
              Next →
            </button>
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="ob-card wide">
          <h1>What kinds of games do you want to play?</h1>
          <p className="muted">Pick as many as you like — we’ll show these first.</p>
          <InterestPicker value={interests} onChange={setInterests} />
          <div className="btn-row">
            <button className="btn" onClick={() => setStep(1)}>
              ← Back
            </button>
            <button className="btn primary big" onClick={finish}>
              {interests.length ? "Let's play! 🎮" : 'Skip for now'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

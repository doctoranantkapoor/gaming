import { useState } from 'react';
import { backend } from '../app';
import type { Profile } from '../backend/types';
import { BODY_COLORS, FACES, HATS, HAT_COLORS, randomAvatar, type Avatar } from '../game/avatar';
import { CATEGORIES, STORY_CATEGORY, type CategoryId } from '../game/types';
import { AvatarIcon } from '../ui/common';

export function AvatarBuilder({ value, onChange }: { value: Avatar; onChange: (a: Avatar) => void }) {
  const set = (p: Partial<Avatar>) => onChange({ ...value, ...p });
  return (
    <div className="avatar-builder">
      <div className="avatar-stage">
        <AvatarIcon avatar={value} size={150} />
        <button className="btn small" type="button" onClick={() => onChange(randomAvatar())}>
          🎲 Random
        </button>
      </div>
      <div className="avatar-options">
        <div className="opt-label">Colour</div>
        <div className="swatches">
          {BODY_COLORS.map((c) => (
            <button type="button" key={c} className={`swatch ${value.body === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ body: c })} aria-label={`Colour ${c}`} />
          ))}
        </div>
        <div className="opt-label">Face</div>
        <div className="opt-row">
          {FACES.map((f) => (
            <button type="button" key={f.id} className={`opt ${value.face === f.id ? 'on' : ''}`} onClick={() => set({ face: f.id })} title={f.name}>
              <AvatarIcon avatar={{ ...value, face: f.id, hat: 'none' }} size={40} />
            </button>
          ))}
        </div>
        <div className="opt-label">Hat</div>
        <div className="opt-row">
          {HATS.map((h) => (
            <button type="button" key={h.id} className={`opt ${value.hat === h.id ? 'on' : ''}`} onClick={() => set({ hat: h.id })} title={h.name}>
              <AvatarIcon avatar={{ ...value, hat: h.id }} size={40} />
            </button>
          ))}
        </div>
        <div className="opt-label">Hat colour</div>
        <div className="swatches">
          {HAT_COLORS.map((c) => (
            <button type="button" key={c} className={`swatch ${value.hatColor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ hatColor: c })} aria-label={`Hat colour ${c}`} />
          ))}
        </div>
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
  const [avatar, setAvatar] = useState<Avatar>(randomAvatar);
  const [interests, setInterests] = useState<CategoryId[]>([]);

  const finish = async () => onDone(await backend.createProfile({ name: name.trim() || 'Player', avatar, interests }));

  return (
    <div className="onboarding">
      <div className="brand big">
        <span className="logo">◆</span> PlayForge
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
          <AvatarBuilder value={avatar} onChange={setAvatar} />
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

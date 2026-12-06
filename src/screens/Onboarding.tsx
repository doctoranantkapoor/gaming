import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { backend, nav, pendingReferral, toast, useWallet } from '../app';
import type { Profile } from '../backend/types';
import {
  BACKS, BODY_COLORS, BUILDS, FACES, FIGURES, HAIRS, HAIR_COLORS, HATS, HAT_COLORS, PANTS_COLORS, SKIN_TONES, TOOLS,
  humanParts, randomAvatar, type Avatar, type Gender,
} from '../game/avatar';
import { formatINR, itemPrice, ownsFigure, ownsItem } from '../game/shop';
import { PASS_ONLY_ITEMS } from '../game/pass';
import { BUILTIN_GAMES } from '../game/builtins';
import { CATEGORIES, STORY_CATEGORY, inCategory, type CategoryId } from '../game/types';
import { AvatarIcon } from '../ui/common';
import { Logo } from '../ui/Logo';
import { SiteLinks } from '../ui/SiteLinks';
import { LangSwitch } from '../ui/LangSwitch';
import { t } from '../i18n';

const AvatarPreview3D = lazy(() => import('../ui/AvatarPreview3D'));

/* ------------------------------------------------------------------ */
/* shared pieces                                                       */
/* ------------------------------------------------------------------ */

function Swatches({ colors, value, onPick, label }: { colors: string[]; value: string; onPick: (c: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => (
        <button type="button" key={c} role="radio" aria-checked={value === c} className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onPick(c)} aria-label={`${label} ${c}`} />
      ))}
    </div>
  );
}

function LockedBadge({ price }: { price: number }) {
  return <span className="lock">🔒{price}</span>;
}

/** Avatar editor. Your starting figure matches your gender; other figures and gear are unlocked in the Shop. */
export function AvatarBuilder({ value, onChange, name = '', gender }: { value: Avatar; onChange: (a: Avatar) => void; name?: string; gender?: Gender }) {
  const set = (p: Partial<Avatar>) => onChange({ ...value, ...p });
  const { wallet } = useWallet();
  const signedIn = !!backend.currentUser();
  const w = signedIn ? wallet : null;
  const human = value.style !== 'blob';
  const h = humanParts(value);
  const locked = (id: string) => !ownsItem(w, id);
  const lockedToast = (label: string, price: number) =>
    toast(`${label} costs ${price} 💎 — get it in the Shop`, signedIn ? { label: 'Open Shop', run: () => nav('/shop') } : undefined);

  return (
    <div className="avatar-builder">
      <div className="avatar-stage">
        <Suspense fallback={<AvatarIcon avatar={value} size={180} />}>
          <AvatarPreview3D avatar={value} name={name} />
        </Suspense>
        <div className="btn-row center">
          <button className="btn small" type="button" onClick={() => onChange({ ...randomAvatar(human ? 'human' : 'blob', gender), figure: value.figure, back: value.back, tool: value.tool })}>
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
            <div className="opt-label">Figure</div>
            <div className="opt-row">
              {FIGURES.filter((f) => !gender || (f.id !== 'boy' && f.id !== 'girl') || f.id === gender).map((f) => {
                const isLocked = !ownsFigure(w, f.id, gender);
                const price = itemPrice(`figure:${f.id}`);
                return (
                  <button
                    type="button"
                    key={f.id}
                    className={`opt text ${(value.figure ?? gender) === f.id ? 'on' : ''} ${isLocked ? 'locked' : ''}`}
                    onClick={() => (isLocked ? lockedToast(f.name, price) : set({ figure: f.id }))}
                    aria-label={`Figure: ${f.name}${isLocked ? ' (locked)' : ''}`}
                  >
                    <span className="fig-emoji">{f.icon}</span>
                    <span>{f.name}</span>
                    {isLocked && <LockedBadge price={price} />}
                  </button>
                );
              })}
            </div>
            <div className="opt-label">Skin</div>
            <Swatches colors={SKIN_TONES} value={h.skin} onPick={(c) => set({ skin: c })} label="Skin" />
            <div className="opt-label">Hair</div>
            <div className="opt-row">
              {HAIRS.map((x) => (
                <button type="button" key={x.id} className={`opt text ${h.hair === x.id ? 'on' : ''}`} onClick={() => set({ hair: x.id })}>
                  <AvatarIcon avatar={{ ...value, hair: x.id, hat: 'none', figure: gender ?? value.figure }} size={36} />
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
            const isLocked = locked(`hat:${x.id}`);
            const price = itemPrice(`hat:${x.id}`);
            const fromPass = PASS_ONLY_ITEMS.includes(`hat:${x.id}`);
            return (
              <button
                type="button"
                key={x.id}
                className={`opt ${value.hat === x.id ? 'on' : ''} ${isLocked ? 'locked' : ''}`}
                onClick={() =>
                  isLocked
                    ? fromPass
                      ? toast(`${x.name} is a Forge Pass reward 🎟️`, signedIn ? { label: 'Open Pass', run: () => nav('/pass') } : undefined)
                      : lockedToast(x.name, price)
                    : set({ hat: x.id })
                }
                title={isLocked ? (fromPass ? `${x.name} — Forge Pass reward` : `${x.name} — ${price} Gems`) : x.name}
                aria-label={`Hat: ${x.name}${isLocked ? ' (locked)' : ''}`}
              >
                <AvatarIcon avatar={{ ...value, hat: x.id }} size={40} />
                {isLocked && (fromPass ? <span className="lock">🎟️</span> : <LockedBadge price={price} />)}
              </button>
            );
          })}
        </div>
        <Swatches colors={HAT_COLORS} value={value.hatColor} onPick={(c) => set({ hatColor: c })} label="Hat colour" />
        <div className="opt-label">Wings &amp; capes</div>
        <div className="opt-row">
          {BACKS.map((x) => {
            const isLocked = locked(`back:${x.id}`);
            const price = itemPrice(`back:${x.id}`);
            const plusOnly = x.id === 'aura';
            return (
              <button
                type="button"
                key={x.id}
                className={`opt text ${(value.back ?? 'none') === x.id ? 'on' : ''} ${isLocked ? 'locked' : ''}`}
                onClick={() =>
                  isLocked
                    ? plusOnly
                      ? toast('✨ The Plus Aura is for PlayForge Plus members', signedIn ? { label: 'Get Plus', run: () => nav('/plus') } : undefined)
                      : lockedToast(x.name, price)
                    : set({ back: x.id })
                }
              >
                <span className="fig-emoji">{x.icon}</span>
                <span>{x.name}</span>
                {isLocked && (plusOnly ? <span className="lock plus">⭐ Plus</span> : <LockedBadge price={price} />)}
              </button>
            );
          })}
        </div>
        <div className="opt-label">Tool</div>
        <div className="opt-row">
          {TOOLS.map((x) => {
            const isLocked = locked(`tool:${x.id}`);
            const price = itemPrice(`tool:${x.id}`);
            return (
              <button type="button" key={x.id} className={`opt text ${(value.tool ?? 'none') === x.id ? 'on' : ''} ${isLocked ? 'locked' : ''}`} onClick={() => (isLocked ? lockedToast(x.name, price) : set({ tool: x.id }))}>
                <span className="fig-emoji">{x.icon}</span>
                <span>{x.name}</span>
                {isLocked && <LockedBadge price={price} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const CAT_STYLE: Record<CategoryId, { bg: string; examples: string }> = {
  learn: { bg: 'linear-gradient(140deg,#1e6bff,#16c6e0)', examples: 'Maths, science & spelling quizzes' },
  fight: { bg: 'linear-gradient(140deg,#ff2d55,#ff8a00)', examples: 'Arenas, ninjas, knock-outs' },
  race: { bg: 'linear-gradient(140deg,#12b886,#1c7ed6)', examples: 'Obbies, parkour, sky races' },
  arcade: { bg: 'linear-gradient(140deg,#ffb300,#ff6b00)', examples: 'Coins, gems, treasure hunts' },
  party: { bg: 'linear-gradient(140deg,#e64980,#7048e8)', examples: 'Tag, king of the hill, chaos' },
  story: { bg: 'linear-gradient(140deg,#3b1d8f,#0b0a1a)', examples: 'Adventures & spooky mysteries' },
};

/** "What do you want to play?" — big, bold category cards. */
export function InterestPicker({ value, onChange }: { value: CategoryId[]; onChange: (v: CategoryId[]) => void }) {
  const toggle = (id: CategoryId) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const counts = useMemo(() => Object.fromEntries([...CATEGORIES, STORY_CATEGORY].map((c) => [c.id, BUILTIN_GAMES.filter((g) => inCategory(g, c.id)).length])), []);
  return (
    <div className="interest-cards">
      {[...CATEGORIES, STORY_CATEGORY].map((c, i) => {
        const on = value.includes(c.id);
        return (
          <button
            type="button"
            key={c.id}
            className={`icard ${on ? 'on' : ''}`}
            style={{ background: CAT_STYLE[c.id].bg, animationDelay: `${i * 60}ms` }}
            onClick={() => toggle(c.id)}
            aria-pressed={on}
          >
            <span className="icard-icon">{c.icon}</span>
            <span className="icard-text">
              <b>{c.name}</b>
              <span>{CAT_STYLE[c.id].examples}</span>
            </span>
            <span className="icard-count">{counts[c.id] ? `${counts[c.id]}+ games` : 'New'}</span>
            <span className="icard-check" aria-hidden>
              {on ? '✓' : '+'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* sign up / log in                                                    */
/* ------------------------------------------------------------------ */

const ERRORS: Record<string, string> = {
  username_taken: 'That username is taken — try another.',
  bad_username: 'Usernames are 3–20 letters, numbers or _ .',
  weak_password: 'Passwords need at least 8 characters.',
  bad_email: 'That email doesn’t look right.',
  email_taken: 'That email is already used by another account.',
  bad_birthday: 'Please pick your real birthday.',
  gender_required: 'Please choose Boy or Girl.',
  wrong_login: 'Wrong username/email or password.',
  too_many_tries: 'Too many tries — wait 10 minutes and try again.',
  wrong_recovery: 'That recovery code doesn’t match this username.',
};
const errText = (e: unknown) => {
  const m = (e as Error)?.message ?? '';
  const key = Object.keys(ERRORS).find((k) => m.includes(k));
  return key ? ERRORS[key] : 'Something went wrong — check your connection and try again.';
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function PasswordInput({ value, onChange, autoComplete, label }: { value: string; onChange: (v: string) => void; autoComplete: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} aria-label={label} maxLength={72} />
      <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? '🙈' : '👁️'}
      </button>
    </div>
  );
}

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

type Screen = 'welcome' | 'signup' | 'avatar' | 'games' | 'saved' | 'login' | 'reset';

export default function Onboarding({ onDone }: { onDone: (p: Profile) => void }) {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [showcase] = useState(() => randomAvatar('human'));
  // sign-up form
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [year, setYear] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [avatar, setAvatar] = useState<Avatar>(() => randomAvatar('human'));
  const [interests, setInterests] = useState<CategoryId[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ profile: Profile; recoveryCode: string } | null>(null);
  // log-in / reset form
  const [login, setLogin] = useState('');
  const [recovery, setRecovery] = useState('');

  const birthDate = year && month && day ? `${year}-${String(Number(month) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
  const age = useMemo(() => {
    if (!birthDate) return null;
    const b = new Date(birthDate);
    const now = new Date();
    let a = now.getFullYear() - b.getFullYear();
    if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
    return a;
  }, [birthDate]);
  const under13 = age !== null && age < 13;

  useEffect(() => {
    setAvailable(null);
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return;
    const t = setTimeout(() => void backend.usernameAvailable(username).then(setAvailable).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [username]);

  useEffect(() => {
    if (gender) setAvatar((a) => ({ ...randomAvatar('human', gender), body: a.body, skin: a.skin, figure: gender }));
  }, [gender]);

  const accountOk = !!birthDate && age !== null && age >= 0 && available === true && password.length >= 8 && !!gender && (!email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await backend.createAccount({ username, password, email: email || undefined, birthDate, gender: gender!, avatar: { ...avatar, figure: gender! }, interests });
      const ref = pendingReferral();
      if (ref && backend.claimReferral) {
        const r = await backend.claimReferral(ref).catch(() => null);
        if (r?.ok) toast(`🎁 +50 Gems! You and ${r.referrer ?? 'your friend'} are now friends.`);
        try {
          localStorage.removeItem('pf:ref');
        } catch {
          /* ignore */
        }
      }
      setCreated(res);
      setScreen('saved');
    } catch (e) {
      setError(errText(e));
      if ((e as Error).message.includes('username') || (e as Error).message.includes('email') || (e as Error).message.includes('password')) setScreen('signup');
    } finally {
      setBusy(false);
    }
  };

  const doLogin = async () => {
    setBusy(true);
    setError('');
    try {
      onDone(await backend.login(login, password));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    setBusy(true);
    setError('');
    try {
      const p = await backend.resetPassword(login, recovery, password);
      toast('Password changed — welcome back!');
      onDone(p);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const steps: Screen[] = ['signup', 'avatar', 'games'];
  const stepIdx = steps.indexOf(screen);
  const years = useMemo(() => {
    const y = new Date().getFullYear();
    return Array.from({ length: 100 }, (_, i) => y - 4 - i);
  }, []);

  return (
    <div className="onboarding">
      <div className="ob-bg" aria-hidden>
        {Array.from({ length: 14 }, (_, i) => (
          <span key={i} className="ob-float" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 6}s`, animationDuration: `${9 + (i % 5) * 2}s` }}>
            {['💎', '⭐', '🎮', '🪙', '🏁', '🥊', '📚'][i % 7]}
          </span>
        ))}
      </div>
      <div className="brand big">
        <Logo size={46} />
      </div>

      {stepIdx >= 0 && (
        <ol className="stepper" aria-label="Sign-up steps">
          {['Account', 'Avatar', 'Games'].map((s, i) => (
            <li key={s} className={i < stepIdx ? 'done' : i === stepIdx ? 'now' : ''}>
              <span>{i < stepIdx ? '✓' : i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      )}

      {screen === 'welcome' && (
        <div className="ob-card welcome">
          <div className="welcome-art">
            <Suspense fallback={<AvatarIcon avatar={showcase} size={190} />}>
              <AvatarPreview3D avatar={showcase} name={t('You?')} size={200} />
            </Suspense>
          </div>
          <div className="welcome-copy">
            <LangSwitch />
            {pendingReferral() && <div className="ref-banner">🎁 A friend invited you — sign up to get 50 free Gems!</div>}
            <h1>Play, build and hang out in 3D worlds</h1>
            <p className="muted">Jump into games made by players, team up with friends, or build your own — fighting, racing, quizzes, stories and more.</p>
            <div className="btn-col">
              <button className="btn primary big" onClick={() => setScreen('signup')}>
                Create account
              </button>
              <button className="btn big" onClick={() => setScreen('login')}>
                Log in
              </button>
            </div>
            <p className="muted small welcome-free">Free to play · No ads, ever · Optional Gems, items and Plus from {formatINR(79)}</p>
          </div>
        </div>
      )}

      {screen === 'signup' && (
        <form
          className="ob-card form-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (accountOk) setScreen('avatar');
          }}
        >
          <h1>Create your account</h1>
          <div className="field">
            <span>Birthday</span>
            <div className="bday">
              <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Birth month">
                <option value="">Month</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i}>
                    {m}
                  </option>
                ))}
              </select>
              <select value={day} onChange={(e) => setDay(e.target.value)} aria-label="Birth day">
                <option value="">Day</option>
                {Array.from({ length: 31 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
              <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Birth year">
                <option value="">Year</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="field">
            <span>Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))} autoComplete="username" maxLength={20} placeholder="e.g. SkyNinja42" />
            <small className={available === false ? 'bad' : available ? 'good' : ''}>
              {username.length === 0
                ? 'Don’t use your real name.'
                : !/^[A-Za-z0-9_]{3,20}$/.test(username)
                  ? '3–20 letters, numbers or _'
                  : available === null
                    ? 'Checking…'
                    : available
                      ? '✓ Available'
                      : '✗ Already taken'}
            </small>
          </label>
          <div className="field">
            <span>Password</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="Password" />
            <div className={`meter s${strength(password)}`} aria-hidden>
              <i />
              <i />
              <i />
              <i />
            </div>
            <small>{password.length < 8 ? 'At least 8 characters' : ['Weak', 'Okay', 'Good', 'Strong', 'Super strong'][strength(password)]}</small>
          </div>
          <label className="field">
            <span>{under13 ? 'Parent’s email (optional)' : 'Email (optional)'}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder={under13 ? 'For your grown-up' : 'you@example.com'} />
          </label>
          <div className="field">
            <span>Gender</span>
            <div className="gender">
              {(['boy', 'girl'] as const).map((g) => (
                <button type="button" key={g} className={`gender-card ${gender === g ? 'on' : ''}`} onClick={() => setGender(g)} aria-pressed={gender === g}>
                  <AvatarIcon avatar={{ ...randomAvatar('human', g), hair: g === 'girl' ? 'long' : 'short', hat: 'none', face: 'happy', skin: avatar.skin }} size={56} />
                  <b>{g === 'boy' ? 'Boy' : 'Girl'}</b>
                </button>
              ))}
            </div>
            <small>This sets your starting character.</small>
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="btn primary big" disabled={!accountOk}>
            Next →
          </button>
          <p className="muted small center-text">
            Already have an account?{' '}
            <button type="button" className="link" onClick={() => setScreen('login')}>
              Log in
            </button>
          </p>
        </form>
      )}

      {screen === 'avatar' && (
        <div className="ob-card wide">
          <h1>Make your character</h1>
          <p className="muted">Your {gender} figure is yours for keeps. Robots, knights, wings and swords are in the Shop.</p>
          <AvatarBuilder value={avatar} onChange={setAvatar} name={username} gender={gender ?? undefined} />
          <div className="btn-row">
            <button className="btn" onClick={() => setScreen('signup')}>
              ← Back
            </button>
            <button className="btn primary big" onClick={() => setScreen('games')}>
              Next →
            </button>
          </div>
        </div>
      )}

      {screen === 'games' && (
        <div className="ob-card wide">
          <h1>What do you want to play?</h1>
          <p className="muted">Pick one or more. We’ll fill your home page with these — and build new ones just for you.</p>
          <InterestPicker value={interests} onChange={setInterests} />
          {error && <p className="form-error">{error}</p>}
          <div className="btn-row">
            <button className="btn" onClick={() => setScreen('avatar')}>
              ← Back
            </button>
            <button className="btn primary big" disabled={interests.length === 0 || busy} onClick={create}>
              {busy ? 'Creating your account…' : interests.length ? `Let's play! 🎮` : 'Pick at least one'}
            </button>
          </div>
        </div>
      )}

      {screen === 'saved' && created && (
        <div className="ob-card">
          <h1>You’re in, {created.profile.name}! 🎉</h1>
          <p>Save this <b>recovery code</b>. It’s the only way to reset your password if you forget it.</p>
          <div className="recovery">
            <code>{created.recoveryCode}</code>
            <button
              className="btn small"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(created.recoveryCode);
                  toast('Copied!');
                } catch {
                  toast('Write it down somewhere safe.');
                }
              }}
            >
              Copy
            </button>
          </div>
          <p className="muted small">Write it down or ask a grown-up to keep it safe. Don’t share it with anyone.</p>
          <button className="btn primary big" onClick={() => onDone(created.profile)}>
            I saved it — let’s play!
          </button>
        </div>
      )}

      {screen === 'login' && (
        <form
          className="ob-card form-card"
          onSubmit={(e) => {
            e.preventDefault();
            void doLogin();
          }}
        >
          <h1>Log in</h1>
          <label className="field">
            <span>Username or email</span>
            <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" />
          </label>
          <div className="field">
            <span>Password</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" label="Password" />
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="btn primary big" disabled={!login || !password || busy}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
          <div className="row-between">
            <button type="button" className="link" onClick={() => (setError(''), setScreen('reset'))}>
              Forgot password?
            </button>
            <button type="button" className="link" onClick={() => (setError(''), setScreen('signup'))}>
              Create account
            </button>
          </div>
        </form>
      )}

      {screen === 'reset' && (
        <form
          className="ob-card form-card"
          onSubmit={(e) => {
            e.preventDefault();
            void doReset();
          }}
        >
          <h1>Reset your password</h1>
          <p className="muted small">Use the recovery code you saved when you made your account.</p>
          <label className="field">
            <span>Username</span>
            <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" />
          </label>
          <label className="field">
            <span>Recovery code</span>
            <input value={recovery} onChange={(e) => setRecovery(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" />
          </label>
          <div className="field">
            <span>New password</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" label="New password" />
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="btn primary big" disabled={!login || recovery.length < 12 || password.length < 8 || busy}>
            {busy ? 'Saving…' : 'Set new password'}
          </button>
          <button type="button" className="link" onClick={() => (setError(''), setScreen('login'))}>
            ← Back to log in
          </button>
        </form>
      )}

      {(screen === 'login' || screen === 'signup') && (
        <button className="link home-link" onClick={() => setScreen('welcome')}>
          ← Back
        </button>
      )}
      {(screen === 'welcome' || screen === 'login') && <SiteLinks className="ob-links" />}
    </div>
  );
}

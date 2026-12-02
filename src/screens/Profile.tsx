import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend, nav, online, toast } from '../app';
import type { Profile as P } from '../backend/types';
import { disableTilt, enableTilt, getSettings, onSettings, setSettings } from '../game/fx';
import { isMuted, setMuted } from '../game/sfx';
import { AvatarBuilder, InterestPicker } from './Onboarding';

export default function Profile({ me }: { me: P }) {
  const [avatar, setAvatar] = useState(me.avatar);
  const [name, setName] = useState(me.name);
  const [interests, setInterests] = useState(me.interests);
  const settings = useSyncExternalStore(onSettings, getSettings);
  const [muted, setMutedState] = useState(isMuted());
  useEffect(() => {
    setAvatar(me.avatar);
    setName(me.name);
    setInterests(me.interests);
  }, [me]);
  const dirty = name !== me.name || JSON.stringify(avatar) !== JSON.stringify(me.avatar) || JSON.stringify(interests) !== JSON.stringify(me.interests);

  return (
    <div className="page profile">
      <h1>Your profile</h1>
      <div className="panel">
        <label className="field">
          <span>Player name</span>
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted small">
          Your friend code: <b className="code">{me.friendCode}</b> — share it so friends can add you.
        </p>
        <AvatarBuilder value={avatar} onChange={setAvatar} name={name} />
        <h2>Games I like</h2>
        <InterestPicker value={interests} onChange={setInterests} />
        <button
          className="btn primary big"
          disabled={!dirty || !name.trim()}
          onClick={async () => {
            const p = await backend.updateProfile({ name, avatar, interests });
            online.setMe(p);
            toast('Saved!');
          }}
        >
          Save
        </button>
      </div>

      <div className="panel">
        <h2>4D effects & settings</h2>
        <label className="toggle">
          <input type="checkbox" checked={settings.haptics} onChange={(e) => setSettings({ haptics: e.target.checked })} />
          Vibration & controller rumble (feel jumps, hits, thunder and heartbeats)
        </label>
        <label className="toggle">
          <input type="checkbox" checked={settings.shake} onChange={(e) => setSettings({ shake: e.target.checked })} />
          Screen shake
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.tilt}
            onChange={async (e) => {
              if (e.target.checked) {
                const ok = await enableTilt();
                if (!ok) return toast('Tilt is not available on this device.');
                setSettings({ tilt: true });
              } else {
                disableTilt();
                setSettings({ tilt: false });
              }
            }}
          />
          Tilt your phone to look around
        </label>
        <label className="toggle">
          <input type="checkbox" checked={settings.music} onChange={(e) => setSettings({ music: e.target.checked })} />
          Music
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={!muted}
            onChange={(e) => {
              setMuted(!e.target.checked);
              setMutedState(!e.target.checked);
            }}
          />
          Sound effects
        </label>
        <div className="seg">
          <span>Graphics</span>
          {(['high', 'low'] as const).map((q) => (
            <button key={q} className={`btn small ${settings.quality === q ? 'primary' : ''}`} onClick={() => setSettings({ quality: q })}>
              {q === 'high' ? 'Console (shadows + glow)' : 'Fast (for older phones)'}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>Players on this device</h2>
        <p className="muted small">Switch to another player, e.g. to test multiplayer in two tabs.</p>
        <div className="btn-row">
          {backend
            .savedProfiles()
            .filter((p) => p.id !== me.id)
            .map((p) => (
              <button key={p.id} className="btn" onClick={() => backend.switchProfile(p.id).then(() => nav('/'))}>
                Play as {p.name}
              </button>
            ))}
          <button
            className="btn"
            onClick={async () => {
              await backend.signOut();
              nav('/');
            }}
          >
            + New player
          </button>
        </div>
      </div>
    </div>
  );
}

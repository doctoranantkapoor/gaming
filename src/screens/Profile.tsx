import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AccountInfo } from '../backend/types';
import { backend, nav, online, toast, unblockPlayer, useBlocked } from '../app';
import type { Profile as P } from '../backend/types';
import { disableTilt, enableTilt, getSettings, onSettings, setSettings } from '../game/fx';
import { isMuted, setMuted } from '../game/sfx';
import { AvatarBuilder, InterestPicker } from './Onboarding';
import { SiteLinks } from '../ui/SiteLinks';
import { BadgeGrid, LevelChip, XpBar, useProgress } from '../ui/Progress';
import { BADGES } from '../game/progress';
import { AvatarIcon } from '../ui/common';
import { SafetyTip } from '../ui/Safety';
import { LangSwitch } from '../ui/LangSwitch';

export default function Profile({ me }: { me: P }) {
  const [avatar, setAvatar] = useState(me.avatar);
  const [name, setName] = useState(me.name);
  const [interests, setInterests] = useState(me.interests);
  const settings = useSyncExternalStore(onSettings, getSettings);
  const [muted, setMutedState] = useState(isMuted());
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [prog] = useProgress();
  useEffect(() => {
    void backend.accountInfo().then(setInfo).catch(() => {});
  }, [me.id]);
  useEffect(() => {
    setAvatar(me.avatar);
    setName(me.name);
    setInterests(me.interests);
  }, [me]);
  const dirty = name !== me.name || JSON.stringify(avatar) !== JSON.stringify(me.avatar) || JSON.stringify(interests) !== JSON.stringify(me.interests);

  return (
    <div className="page profile">
      <div className="profile-head">
        <h1>{me.username ?? me.name}</h1>
        <button
          className="btn"
          onClick={async () => {
            await backend.signOut();
            nav('/');
          }}
        >
          Log out
        </button>
      </div>
      <div className="panel account-info">
        <div>
          <span className="muted small">Friend code</span>
          <b className="code">{me.friendCode}</b>
        </div>
        {info?.hasAccount && (
          <>
            <div>
              <span className="muted small">Email</span>
              <b>{info.email ? info.email.replace(/^(.).*(@.*)$/, '$1•••$2') : 'Not added'}</b>
            </div>
            <div>
              <span className="muted small">Character</span>
              <b>{info.gender === 'girl' ? 'Girl' : 'Boy'} figure</b>
            </div>
            <div>
              <span className="muted small">Safety</span>
              <b>{info.under13 ? 'Under-13 protections on' : 'Standard'}</b>
            </div>
          </>
        )}
      </div>
      {prog && (
        <div className="panel my-stats">
          <div className="daily-level">
            <LevelChip level={prog.level} className="big" />
            <div className="daily-xp">
              <XpBar xp={prog.xp} />
              <span className="muted small">{prog.xp.toLocaleString()} XP total</span>
            </div>
          </div>
          <div className="stat-row">
            <div>
              <b>{prog.games}</b>
              <span className="muted small">Rounds</span>
            </div>
            <div>
              <b>{prog.wins}</b>
              <span className="muted small">Wins</span>
            </div>
            <div>
              <b>{prog.totals.coins ?? 0}</b>
              <span className="muted small">Coins</span>
            </div>
            <div>
              <b>{prog.totals.kos ?? 0}</b>
              <span className="muted small">KOs</span>
            </div>
            <div>
              <b>🔥 {prog.bestStreak}</b>
              <span className="muted small">Best streak</span>
            </div>
          </div>
          <h2>
            Badges <span className="muted small">{prog.badges.length}/{BADGES.filter((b) => !b.legacy || prog.badges.includes(b.id)).length}</span>
          </h2>
          <BadgeGrid earned={prog.badges} />
        </div>
      )}
      <div className="panel">
        {!me.username && (
          <label className="field">
            <span>Player name</span>
            <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <AvatarBuilder value={avatar} onChange={setAvatar} name={me.username ?? name} gender={info?.gender ?? me.gender} />
        <h2>Games I like</h2>
        <InterestPicker value={interests} onChange={setInterests} />
        <button
          className="btn primary big"
          disabled={!dirty || !name.trim()}
          onClick={async () => {
            try {
              const p = await backend.updateProfile({ name, avatar, interests });
              online.setMe(p);
              toast('Saved!');
            } catch (e) {
              toast((e as Error).message.includes('item_not_owned') ? 'Unlock that item in the Shop first 💎' : 'Couldn’t save — try again.');
            }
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
        <h2>🌐 Language</h2>
        <p className="muted small">Pick the language for menus and buttons.</p>
        <LangSwitch />
      </div>

      <BlockedPanel />

      <div className="panel">
        <h2>Accounts on this device</h2>
        <p className="muted small">Switch to another account that has logged in here.</p>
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
            + Add another account
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>Help & policies</h2>
        <p className="muted small">Questions or a problem with a payment? We’re here to help.</p>
        <SiteLinks />
      </div>
    </div>
  );
}

/** Players you blocked, with a way to unblock them. */
function BlockedPanel() {
  const ids = useBlocked();
  const [list, setList] = useState<P[] | null>(null);
  useEffect(() => {
    let live = true;
    void backend
      .listBlocked()
      .then((l) => live && setList(l))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [ids]);
  const shown = (list ?? []).filter((p) => ids.has(p.id));
  return (
    <div className="panel">
      <h2>🛡️ Safety & blocked players</h2>
      {list === null ? (
        <p className="muted small">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="muted small">You haven’t blocked anyone. To block or report someone, tap ⋯ next to their name, or tap their name in chat.</p>
      ) : (
        <ul className="player-list">
          {shown.map((p) => (
            <li key={p.id}>
              <AvatarIcon avatar={p.avatar} size={36} />
              <span className="name">{p.name}</span>
              <button
                className="btn small"
                onClick={() =>
                  void unblockPlayer(p.id)
                    .then(() => toast(`${p.name} is unblocked`))
                    .catch(() => toast('Something went wrong. Please try again.'))
                }
              >
                Unblock
              </button>
            </li>
          ))}
        </ul>
      )}
      <SafetyTip />
    </div>
  );
}

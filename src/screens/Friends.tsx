import { useEffect, useState } from 'react';
import { backend, nav, shareInvite, toast, useDataVersion, useOnline } from '../app';
import type { FriendRequest, Profile } from '../backend/types';
import { MODE_INFO } from '../game/types';
import { AvatarIcon } from '../ui/common';

export default function Friends({ me }: { me: Profile }) {
  const v = useDataVersion();
  const onlineList = useOnline();
  const [friends, setFriends] = useState<Profile[]>([]);
  const [reqs, setReqs] = useState<{ incoming: (FriendRequest & { who: Profile | null })[]; outgoing: (FriendRequest & { who: Profile | null })[] }>({ incoming: [], outgoing: [] });
  const [code, setCode] = useState('');
  useEffect(() => {
    (async () => {
      setFriends(await backend.listFriends());
      const r = await backend.listFriendRequests();
      const withWho = async (x: FriendRequest, id: string) => ({ ...x, who: await backend.getProfile(id) });
      setReqs({
        incoming: await Promise.all(r.incoming.map((x) => withWho(x, x.fromId))),
        outgoing: await Promise.all(r.outgoing.map((x) => withWho(x, x.toId))),
      });
    })();
  }, [v]);

  const add = async () => {
    const p = await backend.findByFriendCode(code);
    if (!p) return toast('No player with that friend code.');
    const r = await backend.sendFriendRequest(p.id);
    toast(
      { sent: `Request sent to ${p.name}`, accepted: `You and ${p.name} are friends!`, 'already-friends': 'Already friends', 'already-sent': 'Request already sent', self: "That's your own code 🙂", 'not-found': 'Player not found' }[r],
    );
    setCode('');
  };
  const status = (id: string) => onlineList.find((o) => o.userId === id);

  return (
    <div className="page friends">
      <h1>Friends</h1>
      <InviteCard code={me.friendCode} />
      <div className="panel">
        <p>
          Your friend code: <b className="code big">{me.friendCode}</b>
        </p>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Friend's code" maxLength={6} aria-label="Friend code" />
          <button className="btn primary" disabled={code.trim().length < 6}>
            Add friend
          </button>
        </form>
        <p className="muted small">You can also add people you meet in a server with the “+ Friend” button.</p>
      </div>
      {reqs.incoming.length > 0 && (
        <div className="panel">
          <h2>Friend requests</h2>
          <ul className="player-list">
            {reqs.incoming.map((r) => (
              <li key={r.id}>
                {r.who && <AvatarIcon avatar={r.who.avatar} size={36} />}
                <span className="name">{r.who?.name ?? 'Someone'}</span>
                <button className="btn small primary" onClick={() => backend.respondFriendRequest(r.id, true)}>
                  Accept
                </button>
                <button className="btn small" onClick={() => backend.respondFriendRequest(r.id, false)}>
                  Decline
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="panel">
        <h2>Your friends ({friends.length})</h2>
        {friends.length === 0 && <p className="muted">No friends yet. Share your code or add people from a server!</p>}
        <ul className="player-list">
          {friends.map((f) => {
            const s = status(f.id);
            return (
              <li key={f.id}>
                <AvatarIcon avatar={f.avatar} size={40} />
                <span className="name">
                  {f.name} <span className={`dot ${s ? 'on' : ''}`} />
                  <span className="muted small">{s?.room ? `Playing ${MODE_INFO[s.room.mode].icon} ${s.room.title}` : s ? 'Online' : 'Offline'}</span>
                </span>
                {s?.room && (
                  <button className="btn small primary" onClick={() => nav(`/room/${s.room!.code}`)}>
                    Join
                  </button>
                )}
                <button className="btn small ghost" onClick={() => backend.removeFriend(f.id)} title="Remove friend">
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {reqs.outgoing.length > 0 && (
        <p className="muted small">Waiting on: {reqs.outgoing.map((r) => r.who?.name ?? '?').join(', ')}</p>
      )}
    </div>
  );
}

export function InviteCard({ code }: { code: string }) {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    void backend.myReferrals?.().then(setCount).catch(() => {});
  }, []);
  return (
    <section className="invite-card">
      <div>
        <h2>🎁 Invite friends, get 50 Gems each</h2>
        <p>When a friend signs up with your link, you both get 50 Gems.{count ? ` You’ve invited ${count} so far!` : ''}</p>
      </div>
      <button className="btn primary big" onClick={() => shareInvite(code)}>
        Share my invite link
      </button>
    </section>
  );
}

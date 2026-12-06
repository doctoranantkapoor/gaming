import { useEffect, useState } from 'react';
import { backend, nav, shareInvite, toast, useBlocked, useDataVersion, useOnline } from '../app';
import type { FriendRequest, PlayerMatch, Profile } from '../backend/types';
import { MODE_INFO } from '../game/types';
import { AvatarIcon } from '../ui/common';
import { PlayerMore, SafetyTip } from '../ui/Safety';

export default function Friends({ me }: { me: Profile }) {
  const v = useDataVersion();
  const onlineList = useOnline();
  const blockedIds = useBlocked();
  const [friends, setFriends] = useState<Profile[]>([]);
  const [reqs, setReqs] = useState<{ incoming: (FriendRequest & { who: Profile | null })[]; outgoing: (FriendRequest & { who: Profile | null })[] }>({ incoming: [], outgoing: [] });
  useEffect(() => {
    (async () => {
      setFriends(await backend.listFriends());
      const r = await backend.listFriendRequests();
      const withWho = async (x: FriendRequest, id: string) => ({ ...x, who: await backend.getProfile(id) });
      setReqs({
        incoming: await Promise.all(r.incoming.map((x) => withWho(x, x.fromId))),
        outgoing: await Promise.all(r.outgoing.map((x) => withWho(x, x.toId))),
      });
    })().catch((e) => toast(problem(e)));
  }, [v]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlayerMatch[] | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const t = setTimeout(() => {
      backend
        .findPlayers(q)
        .then((r) => live && setResults(r))
        .catch((e) => {
          if (!live) return;
          setResults([]);
          toast(problem(e));
        })
        .finally(() => live && setSearching(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, v]);

  const add = async (p: Profile) => {
    try {
      const r = await backend.sendFriendRequest(p.id);
      toast(
        {
          sent: `✅ Friend request sent to ${p.name}. You’ll be friends when they accept.`,
          accepted: `🎉 You and ${p.name} are now friends!`,
          'already-friends': `You and ${p.name} are already friends`,
          'already-sent': `You already sent ${p.name} a request`,
          self: "That's you 🙂",
          'not-found': 'Player not found',
          blocked: `You blocked ${p.name}. Unblock them first (tap ⋯).`,
        }[r],
      );
    } catch (e) {
      toast(problem(e));
    }
  };
  const respond = async (id: string, name: string, accept: boolean) => {
    try {
      await backend.respondFriendRequest(id, accept);
      toast(accept ? `🎉 You and ${name} are now friends!` : 'Request declined');
    } catch (e) {
      toast(problem(e));
    }
  };
  const status = (id: string) => onlineList.find((o) => o.userId === id);

  return (
    <div className="page friends">
      <h1>Friends</h1>
      <InviteCard code={me.friendCode} />
      <div className="panel">
        <h2>Add a friend</h2>
        <input
          className="friend-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type their username or friend code"
          aria-label="Search players by username or friend code"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {searching && <p className="muted small">Searching…</p>}
        {results && results.length > 0 && (
          <ul className="player-list">
            {results.map(({ profile: p, relation }) => (
              <li key={p.id}>
                <AvatarIcon avatar={p.avatar} size={36} />
                <span className="name">
                  {p.name}
                  <span className="muted small">Code {p.friendCode}</span>
                </span>
                {relation === 'blocked' || blockedIds.has(p.id) ? (
                  <span className="tag blocked">Blocked</span>
                ) : relation === 'friend' ? (
                  <span className="tag friend">Friends ✓</span>
                ) : relation === 'sent' ? (
                  <span className="muted small">Request sent</span>
                ) : (
                  <button className="btn small primary" onClick={() => void add(p)}>
                    {relation === 'incoming' ? 'Accept' : '+ Add friend'}
                  </button>
                )}
                <PlayerMore userId={p.id} name={p.name} context="Friend search" />
              </li>
            ))}
          </ul>
        )}
        {results && results.length === 0 && !searching && (
          <p className="muted small">No player called “{query.trim()}”. Check the spelling, or send them your invite link above.</p>
        )}
        <p className="muted small">
          Your username: <b>{me.name}</b> · Your friend code: <b className="code">{me.friendCode}</b>. You can also add people you meet in a server with
          the “+ Friend” button.
        </p>
      </div>
      {reqs.incoming.some((r) => !blockedIds.has(r.fromId)) && (
        <div className="panel">
          <h2>Friend requests</h2>
          <ul className="player-list">
            {reqs.incoming.filter((r) => !blockedIds.has(r.fromId)).map((r) => (
              <li key={r.id}>
                {r.who && <AvatarIcon avatar={r.who.avatar} size={36} />}
                <span className="name">{r.who?.name ?? 'Someone'}</span>
                <button className="btn small primary" onClick={() => void respond(r.id, r.who?.name ?? 'them', true)}>
                  Accept
                </button>
                <button className="btn small" onClick={() => void respond(r.id, r.who?.name ?? 'them', false)}>
                  Decline
                </button>
                {r.who && <PlayerMore userId={r.fromId} name={r.who.name} context="Friend request" />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="panel">
        <h2>Your friends ({friends.length})</h2>
        {friends.length === 0 && <p className="muted">No friends yet. Search for someone above, or send your invite link. When they sign up with it you become friends automatically.</p>}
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
                <PlayerMore
                  userId={f.id}
                  name={f.name}
                  context="Friends list"
                  actions={[{ label: '💔 Remove friend', run: () => void backend.removeFriend(f.id).then(() => toast(`${f.name} removed from friends`)) }]}
                />
              </li>
            );
          })}
        </ul>
      </div>
      {reqs.outgoing.length > 0 && (
        <p className="muted small">Waiting on: {reqs.outgoing.map((r) => r.who?.name ?? '?').join(', ')}</p>
      )}
      <SafetyTip>Only add people you know. If someone is mean, tap ⋯ next to their name to block or report them.</SafetyTip>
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

/** A short, friendly explanation of what went wrong. */
function problem(e: unknown): string {
  const m = String((e as Error)?.message ?? e).toLowerCase();
  if (m.includes('signed in') || m.includes('session') || m.includes('not_signed') || m.includes('invalid')) return 'Please log out and log in again, then try once more.';
  if (m.includes('fetch') || m.includes('network') || m.includes('failed')) return 'No internet connection. Check it and try again.';
  return 'Something went wrong. Please try again.';
}

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { backend, consumePendingHost, inviteLink, nav, online, toast, useAllGames, useOnline } from '../app';
import type { Profile } from '../backend/types';
import { MODE_INFO, MOOD_INFO } from '../game/types';
import { sfx } from '../game/sfx';
import { RoomClient } from '../net/room';
import { AvatarIcon, Modal, Thumb } from '../ui/common';
import Play3D from './Play3D';

export default function Room({ code, me }: { code: string; me: Profile }) {
  const client = useMemo(() => {
    const pending = consumePendingHost(code);
    return new RoomClient({
      code,
      me,
      channel: backend.channel(`room:${code}`),
      game: pending?.game ?? null,
      isPublic: pending?.isPublic ?? true,
      bots: 3,
      onHostStart: (g) => void backend.recordPlay(g.id),
      onRoomInfo: (info) => online.setRoom(info),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, me.id]);
  useEffect(() => {
    void client.start();
    return () => client.destroy();
  }, [client]);
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const leave = () => nav('/');

  if (snap.status === 'playing' && snap.round) return <Play3D client={client} snap={snap} onExit={leave} />;
  if (snap.status === 'results' && snap.results) return <Results client={client} />;
  return <Lobby client={client} me={me} />;
}

const rewarded = new Set<string>();

function Results({ client }: { client: RoomClient }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const results = snap.results!;
  const mine = results.find((r) => r.pid === client.pid);
  useEffect(() => {
    if (mine?.rank === 1) sfx.win();
  }, [mine?.rank]);
  // Small Gem reward for finishing a round (the server caps it per day).
  const roundId = snap.round?.id;
  useEffect(() => {
    if (!mine || !roundId || rewarded.has(roundId)) return;
    rewarded.add(roundId);
    const before = backend.wallet().catch(() => null);
    void before.then(async (w0) => {
      const w1 = await backend.rewardRound().catch(() => null);
      if (w0 && w1 && w1.gems > w0.gems) toast(`+${w1.gems - w0.gems} 💎 for playing!`);
    });
  }, [mine, roundId]);
  const podium = ['🥇', '🥈', '🥉'];
  return (
    <div className="results">
      <div className="results-card">
        <div className="results-kicker">{snap.game ? `${MODE_INFO[snap.game.mode].icon} ${snap.game.title}` : 'Round over'}</div>
        <h1>{mine ? (mine.rank === 1 ? 'VICTORY!' : `You placed #${mine.rank}`) : 'Round over'}</h1>
        <ol className="results-list">
          {results.map((r) => (
            <li key={r.pid} className={r.pid === client.pid ? 'me' : ''}>
              <span className="place">{podium[r.rank - 1] ?? `#${r.rank}`}</span>
              <AvatarIcon avatar={r.avatar} size={34} />
              <span className="name">
                {r.name}
                {r.pid.startsWith('bot-') && <span className="bot-tag">CPU</span>}
              </span>
              <span className="value">{r.value}</span>
            </li>
          ))}
        </ol>
        {snap.isHost ? (
          <div className="btn-row">
            <button className="btn primary big" onClick={() => client.startRound()}>
              ▶ Play again
            </button>
            <button className="btn" onClick={() => client.backToLobby()}>
              Back to lobby
            </button>
          </div>
        ) : (
          <p className="muted">Waiting for the host to start the next round…</p>
        )}
        <button className="btn ghost" onClick={() => nav('/')}>
          Leave server
        </button>
      </div>
    </div>
  );
}

function Lobby({ client, me }: { client: RoomClient; me: Profile }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [picker, setPicker] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [msg, setMsg] = useState('');
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const chatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void backend.listFriends().then((f) => setFriendIds(new Set(f.map((x) => x.id))));
  }, [snap.players.length]);
  useEffect(() => {
    chatRef.current?.scrollTo(0, chatRef.current.scrollHeight);
  }, [snap.chat.length]);

  const game = snap.game;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink(snap.code));
      toast('Invite link copied!');
    } catch {
      toast(`Server code: ${snap.code}`);
    }
  };
  const addFriend = async (userId: string, name: string) => {
    const r = await backend.sendFriendRequest(userId);
    toast(
      r === 'sent' ? `Friend request sent to ${name}` : r === 'accepted' ? `You and ${name} are now friends!` : r === 'already-friends' ? `Already friends with ${name}` : 'Request already sent',
    );
  };

  return (
    <div className="page lobby">
      <div className="lobby-head">
        <button className="btn ghost" onClick={() => nav('/')}>
          ← Leave
        </button>
        <div className="code-box" onClick={copy} title="Copy invite link">
          <span className="muted">Server code</span>
          <b>{snap.code}</b>
          <span className="copy">📋 Copy invite link</span>
        </div>
      </div>

      <div className="lobby-grid">
        <div className="panel game-panel">
          {game ? (
            <>
              <Thumb game={game} className="lobby-thumb" />
              <div className="lobby-game-info">
                <div className="chips">
                  <span className="chip">
                    {MODE_INFO[game.mode].icon} {MODE_INFO[game.mode].name}
                  </span>
                  <span className="chip">
                    {MOOD_INFO[game.mood].icon} {MOOD_INFO[game.mood].name}
                  </span>
                  {game.story.length > 0 && <span className="chip">📖 Story</span>}
                </div>
                <h1>{game.title}</h1>
                <p className="muted">{game.description}</p>
                <p className="muted small">by {game.ownerName}</p>
              </div>
            </>
          ) : snap.isHost ? (
            <div className="empty-game">
              <h2>Pick a game for this server</h2>
              <button className="btn primary" onClick={() => setPicker(true)}>
                Choose game
              </button>
            </div>
          ) : (
            <div className="empty-game">
              <div className="spinner" />
              <p className="muted">{snap.players.length <= 1 ? 'Looking for this server…' : 'Connecting…'}</p>
            </div>
          )}
          <div className="host-controls">
            {snap.isHost ? (
              <>
                <button className="btn primary big" disabled={!game} onClick={() => client.startRound()}>
                  ▶ Start game
                </button>
                <button className="btn" onClick={() => setPicker(true)}>
                  Change game
                </button>
                <label className="toggle">
                  <input type="checkbox" checked={snap.isPublic} onChange={(e) => client.setPublic(e.target.checked)} />
                  Public server
                </label>
                <label className="toggle" title="Computer players join when there are fewer than 4 of you">
                  <input type="checkbox" checked={snap.bots > 0} onChange={(e) => client.setBots(e.target.checked ? 3 : 0)} />
                  🤖 Computer players
                </label>
              </>
            ) : (
              game && <p className="muted">Waiting for the host to start…</p>
            )}
            <button className="btn" onClick={() => setInviting(true)}>
              👋 Invite friends
            </button>
          </div>
        </div>

        <div className="panel players-panel">
          <h2>Players ({snap.players.length})</h2>
          <ul className="player-list">
            {snap.players.map((p) => (
              <li key={p.pid}>
                <AvatarIcon avatar={p.avatar} size={38} />
                <span className="name">
                  {p.name}
                  {p.plus && <span className="tag plus">⭐ PLUS</span>}
                  {p.pid === client.pid && <span className="tag">you</span>}
                  {p.pid === snap.hostPid && <span className="tag host">host</span>}
                </span>
                {p.userId !== me.id && !friendIds.has(p.userId) && (
                  <button className="btn small" onClick={() => addFriend(p.userId, p.name)}>
                    + Friend
                  </button>
                )}
                {friendIds.has(p.userId) && <span className="tag friend">friend</span>}
              </li>
            ))}
          </ul>
          {backend.kind === 'local' && snap.players.length < 2 && (
            <p className="hint">
              Tip: open the invite link in another tab or window to play together on this device. Online play across devices needs the online server
              switched on.
            </p>
          )}
        </div>

        <div className="panel chat-panel">
          <h2>Chat</h2>
          <div className="chat-log" ref={chatRef}>
            {snap.chat.length === 0 && <p className="muted small">Say hi! 👋</p>}
            {snap.chat.map((m) =>
              m.system ? (
                <div key={m.id} className="chat-sys">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className={`chat-msg ${m.pid === client.pid ? 'mine' : ''}`}>
                  <b>{m.name}</b> {m.text}
                </div>
              ),
            )}
          </div>
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              client.sendChat(msg);
              setMsg('');
            }}
          >
            <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Message" maxLength={200} aria-label="Chat message" />
            <button className="btn primary" disabled={!msg.trim()}>
              Send
            </button>
          </form>
        </div>
      </div>

      {picker && (
        <GamePicker
          onPick={(g) => {
            if (snap.isHost) client.setGame(g);
            else client.takeHost(g);
            setPicker(false);
          }}
          onClose={() => setPicker(false)}
        />
      )}
      {inviting && <InviteModal code={snap.code} gameTitle={game?.title ?? ''} me={me} onClose={() => setInviting(false)} />}
    </div>
  );
}

function GamePicker({ onPick, onClose }: { onPick: (g: import('../game/types').GameDef) => void; onClose: () => void }) {
  const { games } = useAllGames();
  const [mine, setMine] = useState<import('../game/types').GameDef[]>([]);
  useEffect(() => {
    void backend.listMyGames().then(setMine);
  }, []);
  const all = [...games, ...mine.filter((m) => !games.some((g) => g.id === m.id))];
  return (
    <Modal title="Choose a game" onClose={onClose} wide>
      <div className="pick-grid">
        {all.map((g) => (
          <button key={g.id} className="pick-card" onClick={() => onPick(g)}>
            <Thumb game={g} />
            <span>
              {MODE_INFO[g.mode].icon} {g.title}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function InviteModal({ code, gameTitle, me, onClose }: { code: string; gameTitle: string; me: Profile; onClose: () => void }) {
  const [friends, setFriends] = useState<Profile[]>([]);
  const onlineList = useOnline();
  const [sent, setSent] = useState<Set<string>>(new Set());
  useEffect(() => {
    void backend.listFriends().then(setFriends);
  }, []);
  const isOn = (id: string) => onlineList.some((o) => o.userId === id);
  return (
    <Modal title="Invite friends" onClose={onClose}>
      {friends.length === 0 && <p className="muted">No friends yet. Add people you play with using the “+ Friend” button, or share your friend code.</p>}
      <ul className="player-list">
        {friends.map((f) => (
          <li key={f.id}>
            <AvatarIcon avatar={f.avatar} size={34} />
            <span className="name">
              {f.name} <span className={`dot ${isOn(f.id) ? 'on' : ''}`} />
            </span>
            <button
              className="btn small primary"
              disabled={sent.has(f.id)}
              onClick={() => {
                backend.notify(f.id, 'invite', { code, from: me.name, gameTitle });
                setSent(new Set([...sent, f.id]));
              }}
            >
              {sent.has(f.id) ? 'Sent ✓' : 'Invite'}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Or share this link: <code>{inviteLink(code)}</code>
      </p>
    </Modal>
  );
}

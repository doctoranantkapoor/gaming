import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { QUICK_CHAT } from '../game/chatFilter';
import { backend, consumePendingHost, inviteLink, nav, online, toast, useAllGames, useBlocked } from '../app';
import type { Profile } from '../backend/types';
import { MODE_INFO, MOOD_INFO } from '../game/types';
import { sfx } from '../game/sfx';
import { RoomClient } from '../net/room';
import { AvatarIcon, Modal, Thumb } from '../ui/common';
import Play3D from './Play3D';
import { RoundRewards } from '../ui/Progress';
import { InviteModal } from '../ui/Invite';
import { markPlayed } from '../game/recent';
import { PlayerMenu, PlayerMore } from '../ui/Safety';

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
  const gameId = snap.game?.id;
  useEffect(() => {
    if (gameId && snap.status === 'playing') markPlayed(me.id, gameId);
  }, [gameId, snap.status, me.id]);

  if (snap.status === 'playing' && snap.round) return <Play3D client={client} snap={snap} onExit={leave} />;
  if (snap.status === 'results' && snap.results) return <Results client={client} />;
  return <Lobby client={client} me={me} />;
}

function Results({ client }: { client: RoomClient }) {
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const results = snap.results!;
  const mine = results.find((r) => r.pid === client.pid);
  useEffect(() => {
    if (mine?.rank === 1) sfx.win();
  }, [mine?.rank]);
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
        {mine && <RoundRewards round={snap.round} results={results} pid={client.pid} />}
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
  const [menuFor, setMenuFor] = useState<{ userId: string; name: string } | null>(null);
  const blockedIds = useBlocked();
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
      r === 'sent'
        ? `Friend request sent to ${name}`
        : r === 'accepted'
          ? `You and ${name} are now friends!`
          : r === 'already-friends'
            ? `Already friends with ${name}`
            : r === 'blocked'
              ? `You blocked ${name}. Unblock them first (tap ⋯).`
              : 'Request already sent',
    );
  };
  const isBot = (pid: string) => pid.startsWith('bot-');
  const userOf = (pid: string, uid?: string) => uid ?? snap.players.find((p) => p.pid === pid)?.userId;
  const chat = snap.chat.filter((m) => m.system || !blockedIds.has(userOf(m.pid, m.uid) ?? ''));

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
                {blockedIds.has(p.userId) ? (
                  <span className="tag blocked">blocked</span>
                ) : (
                  p.userId !== me.id &&
                  !friendIds.has(p.userId) && (
                    <button className="btn small" onClick={() => addFriend(p.userId, p.name)}>
                      + Friend
                    </button>
                  )
                )}
                {friendIds.has(p.userId) && <span className="tag friend">friend</span>}
                {p.userId !== me.id && !isBot(p.pid) && <PlayerMore userId={p.userId} name={p.name} context={`Server ${snap.code}${game ? ` · ${game.title}` : ''}`} />}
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
            {chat.length === 0 && (
              <p className="muted small">Say hi! 👋 Chat is filtered — phone numbers, links and bad words are hidden. Never share where you live. Tap a name to block or report.</p>
            )}
            {chat.map((m) =>
              m.system ? (
                <div key={m.id} className="chat-sys">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className={`chat-msg ${m.pid === client.pid ? 'mine' : ''}`} translate="no">
                  {(() => {
                    const uid = userOf(m.pid, m.uid);
                    return uid && uid !== me.id && !isBot(m.pid) ? (
                      <button type="button" className="chat-name" onClick={() => setMenuFor({ userId: uid, name: m.name })} title="Block or report">
                        {m.name}
                      </button>
                    ) : (
                      <b>{m.name}</b>
                    );
                  })()}{' '}
                  {m.text}
                </div>
              ),
            )}
          </div>
          <div className="quick-chat" aria-label="Quick messages">
            {QUICK_CHAT.map((q) => (
              <button key={q} type="button" className="chip" onClick={() => client.sendChat(q)}>
                {q}
              </button>
            ))}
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
      {menuFor && (
        <PlayerMenu
          userId={menuFor.userId}
          name={menuFor.name}
          context={`Chat in server ${snap.code}: ${chat.filter((m) => userOf(m.pid, m.uid) === menuFor.userId).slice(-3).map((m) => m.text).join(' / ')}`.slice(0, 120)}
          onClose={() => setMenuFor(null)}
        />
      )}
      {inviting && <InviteModal code={snap.code} gameTitle={game?.title ?? ''} me={me} link={inviteLink(snap.code)} onClose={() => setInviting(false)} />}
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

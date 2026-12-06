import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { backend, hostServer, loadGame, nav, toast, useAllGames, useOnline } from '../app';
import type { Profile } from '../backend/types';
import { MODE_INFO, MOOD_INFO, WEATHER_INFO, type GameDef } from '../game/types';
import { PERK_INFO } from '../game/shop';
import { Gem } from '../ui/Gem';
import { OfflineChannel } from '../net/offline';
import { publicRooms } from '../net/online';
import { RoomClient } from '../net/room';
import { AvatarIcon, Thumb } from '../ui/common';
import Play3D from './Play3D';
import { GameBoard, RoundRewards } from '../ui/Progress';
import { markPlayed } from '../game/recent';

export default function GamePage({ id, me }: { id: string; me: Profile }) {
  const [game, setGame] = useState<GameDef | null | undefined>(undefined);
  const { games, liked } = useAllGames();
  const stats = games.find((g) => g.id === id);
  const servers = publicRooms(useOnline()).filter((s) => s.gameId === id);
  useEffect(() => {
    void loadGame(id).then(setGame);
  }, [id]);
  if (game === undefined) return <div className="page center"><div className="spinner" /></div>;
  if (!game) return <div className="page center"><p>Game not found.</p></div>;
  const isLiked = liked.has(id);
  return (
    <div className="page game-page">
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <div className="game-hero">
        <Thumb game={game} className="game-hero-thumb" />
        <div className="game-hero-info">
          <div className="chips">
            <span className="chip">{MODE_INFO[game.mode].icon} {MODE_INFO[game.mode].name}</span>
            <span className="chip">{MOOD_INFO[game.mood].icon} {MOOD_INFO[game.mood].name}</span>
            {game.weather !== 'clear' && <span className="chip">{WEATHER_INFO[game.weather].icon} {WEATHER_INFO[game.weather].name}</span>}
            {game.dayNight && <span className="chip">🌗 Day & night</span>}
            {game.story.length > 0 && <span className="chip">📖 Story</span>}
          </div>
          <h1>{game.title}</h1>
          <p>{game.description}</p>
          <p className="muted small">
            by {game.ownerName} · ▶ {stats?.plays ?? 0} plays · 👍 {stats?.likes ?? 0}
          </p>
          <div className="btn-row">
            <button className="btn primary big" onClick={() => hostServer(game, true)}>
              ▶ Play with others
            </button>
            <button className="btn big" onClick={() => nav(`/practice/${game.id}`)}>
              Practice solo
            </button>
            <button
              className={`btn ${isLiked ? 'liked' : ''}`}
              onClick={async () => {
                await backend.setLiked(game.id, !isLiked);
                if (!isLiked) toast('Liked! 💖');
              }}
            >
              {isLiked ? '💖 Liked' : '👍 Like'}
            </button>
            <button className="btn" onClick={() => hostServer(game, false)} title="Only people with the code can join">
              🔒 Private server
            </button>
            {game.ownerId === me.id && (
              <button className="btn" onClick={() => nav(`/studio/${game.id}`)}>
                ✏️ Edit
              </button>
            )}
          </div>
        </div>
      </div>
      {(game.passes?.length ?? 0) > 0 && <Passes game={game} />}
      <GameBoard gameId={game.id} mode={game.mode} meId={me.id} />
      <section className="panel">
        <h2>Servers</h2>
        {servers.length === 0 ? (
          <p className="muted">No one is playing right now. Start a server and invite your friends!</p>
        ) : (
          <ul className="server-list">
            {servers.map((s) => (
              <li key={s.code}>
                <span>
                  <b>{s.hostName}’s server</b> · {s.players} playing · {s.status === 'playing' ? 'in game' : 'in lobby'}
                </span>
                <button className="btn small primary" onClick={() => nav(`/room/${s.code}`)}>
                  Join
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>How to play</h2>
        <p>{MODE_INFO[game.mode].blurb}</p>
        <p className="muted small">
          Keyboard: WASD/arrows move, Space jumps{game.mode === 'battle' ? ', F punches' : ''}, drag the mouse to look. Phone: left thumb moves, right
          side looks around. 🎮 PS5/Xbox controllers work too (with rumble!).
        </p>
      </section>
    </div>
  );
}

function Passes({ game }: { game: GameDef }) {
  const [owned, setOwned] = useState<string[]>([]);
  useEffect(() => {
    void backend.myPasses(game.id).then(setOwned).catch(() => {});
  }, [game.id]);
  return (
    <section className="panel">
      <h2>💎 Game passes</h2>
      <div className="pass-grid">
        {game.passes!.map((p) => (
          <div key={p.id} className="pass-card">
            <span className="pass-icon">{PERK_INFO[p.perk].icon}</span>
            <b>{p.name}</b>
            <span className="muted small">{PERK_INFO[p.perk].blurb}</span>
            {owned.includes(p.id) ? (
              <span className="owned-tag">Owned ✓</span>
            ) : (
              <button
                className="btn small primary"
                onClick={async () => {
                  try {
                    setOwned(await backend.buyPass(game.id, p.id));
                    toast(`${p.name} unlocked!`);
                  } catch (e) {
                    const m = (e as Error).message;
                    toast(m.includes('not_enough') ? 'Not enough Gems yet 💎' : m.includes('no_such_game') ? 'Passes work once this game is published.' : 'Couldn’t buy that pass.');
                  }
                }}
              >
                <Gem n={p.price} />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Solo play with no network: same game code, you're the only player. */
export function Practice({ id, me }: { id: string; me: Profile }) {
  const [game, setGame] = useState<GameDef | null | undefined>(undefined);
  useEffect(() => {
    void loadGame(id).then(setGame);
  }, [id]);
  useEffect(() => {
    if (game) markPlayed(me.id, game.id);
  }, [game, me.id]);
  if (game === undefined) return <div className="page center"><div className="spinner" /></div>;
  if (!game) return <div className="page center"><p>Game not found.</p></div>;
  return <SoloRun game={game} me={me} onExit={() => nav(`/game/${id}`)} />;
}

export function SoloRun({ game, me, onExit, exitLabel, bots = 3, rewards = true }: { game: GameDef; me: Profile; onExit: () => void; exitLabel?: string; bots?: number; rewards?: boolean }) {
  // Keyed on ids so a profile refresh (e.g. after Gems/XP are saved) doesn't restart the round.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const client = useMemo(() => new RoomClient({ code: 'SOLO', me, channel: new OfflineChannel(), game, bots }), [game.id, me.id, bots]);
  useEffect(() => {
    void client.start().then(() => client.startRound());
    return () => client.destroy();
  }, [client]);
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  if (snap.status === 'results' && snap.results) {
    const results = snap.results;
    const mine = results.find((r) => r.pid === client.pid);
    const podium = ['🥇', '🥈', '🥉'];
    const title = !mine ? 'Done!' : results.length === 1 ? mine.value : mine.rank === 1 ? '🏆 You won!' : `You came #${mine.rank}`;
    return (
      <div className="results">
        <div className="results-card">
          <div className="results-kicker">Practice · {game.title}</div>
          <h1>{title}</h1>
          {results.length > 1 && (
            <ol className="results-list">
              {results.map((r) => (
                <li key={r.pid} className={r.pid === client.pid ? 'me' : ''}>
                  <span className="place">{podium[r.rank - 1] ?? `#${r.rank}`}</span>
                  <AvatarIcon avatar={r.avatar} size={34} />
                  <span className="name">
                    {r.name}
                    {r.pid !== client.pid && r.pid.startsWith('bot-') && <span className="bot-tag">CPU</span>}
                  </span>
                  <span className="value">{r.value}</span>
                </li>
              ))}
            </ol>
          )}
          {rewards && mine && <RoundRewards round={snap.round} results={results} pid={client.pid} />}
          <div className="btn-row">
            <button className="btn primary big" onClick={() => client.startRound()}>
              ↻ Play again
            </button>
            <button className="btn" onClick={onExit}>
              {exitLabel ?? 'Back'}
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (!snap.round) return <div className="page center"><div className="spinner" /></div>;
  return <Play3D client={client} snap={snap} onExit={onExit} exitLabel={exitLabel ?? 'Quit'} />;
}

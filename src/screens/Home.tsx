import { useMemo, useState } from 'react';
import { hostServer, nav, useAllGames, useOnline, type GameWithStats } from '../app';
import type { Profile } from '../backend/types';
import { CATEGORIES, MODE_INFO, STORY_CATEGORY, inCategory, type CategoryId } from '../game/types';
import { publicRooms } from '../net/online';
import { AvatarIcon, GameCard, Row } from '../ui/common';

const ALL_CATS = [...CATEGORIES, STORY_CATEGORY];

export default function Home({ me }: { me: Profile }) {
  const { games, liked } = useAllGames();
  const onlineList = useOnline();
  const [cat, setCat] = useState<CategoryId | null>(null);
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const servers = publicRooms(onlineList).filter((s) => s.status !== 'results');
  const liveByGame = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of servers) m.set(s.gameId, (m.get(s.gameId) ?? 0) + s.players);
    return m;
  }, [servers]);
  const friendsPlaying = onlineList.filter((o) => o.userId !== me.id && o.room);

  const search = q.trim().toLowerCase();
  const filtered = games.filter((g) => (!cat || inCategory(g, cat)) && (!search || g.title.toLowerCase().includes(search) || g.description.toLowerCase().includes(search)));
  const recommended = games.filter((g) => me.interests.some((i) => inCategory(g, i)));
  const popular = [...games].sort((a, b) => b.plays + b.likes * 3 - (a.plays + a.likes * 3));
  const community = games.filter((g) => !g.builtin);
  const stories = games.filter((g) => g.story.length > 0);
  const card = (g: GameWithStats) => <GameCard key={g.id} game={g} liked={liked.has(g.id)} live={liveByGame.get(g.id)} />;

  return (
    <div className="page home">
      <section className="hero">
        <div>
          <h1>Hey {me.name}! What do you want to play?</h1>
          <p className="muted">Pick a kind of game — or join a friend with a server code.</p>
        </div>
        <form
          className="join-code"
          onSubmit={(e) => {
            e.preventDefault();
            const c = code.trim().toUpperCase();
            if (c.length >= 4) nav(`/room/${c}`);
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Server code" maxLength={6} aria-label="Server code" />
          <button className="btn primary">Join</button>
        </form>
      </section>

      <div className="cat-picker" role="tablist" aria-label="Kinds of game">
        <button className={`cat ${cat === null ? 'on' : ''}`} onClick={() => setCat(null)}>
          <span className="cat-icon">✨</span>
          <span className="cat-name">Everything</span>
        </button>
        {ALL_CATS.map((c) => (
          <button key={c.id} className={`cat ${cat === c.id ? 'on' : ''}`} onClick={() => setCat(cat === c.id ? null : c.id)} title={c.blurb}>
            <span className="cat-icon">{c.icon}</span>
            <span className="cat-name">{c.name}</span>
          </button>
        ))}
      </div>

      {(cat || search) ? (
        <section className="row">
          <div className="row-head">
            <h2>{cat ? ALL_CATS.find((c) => c.id === cat)!.name : 'Search results'}</h2>
            <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games" aria-label="Search games" />
          </div>
          <div className="grid">{filtered.length ? filtered.map(card) : <p className="muted">No games here yet — make one in the Studio!</p>}</div>
        </section>
      ) : (
        <>
          <div className="search-wrap">
            <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Search games" aria-label="Search games" />
          </div>
          {friendsPlaying.length > 0 && (
            <Row title="Friends playing now">
              {friendsPlaying.map((f) => (
                <button key={f.userId} className="friend-live" onClick={() => nav(`/room/${f.room!.code}`)}>
                  <AvatarIcon avatar={f.avatar} size={44} />
                  <span>
                    <b>{f.name}</b>
                    <span className="muted small">
                      {MODE_INFO[f.room!.mode].icon} {f.room!.title}
                    </span>
                  </span>
                  <span className="btn small primary">Join</span>
                </button>
              ))}
            </Row>
          )}
          {servers.length > 0 && (
            <Row title="🔴 Live servers">
              {servers.map((s) => (
                <button key={s.code} className="server-card" onClick={() => nav(`/room/${s.code}`)}>
                  <b>
                    {MODE_INFO[s.mode].icon} {s.title}
                  </b>
                  <span className="muted small">
                    {s.hostName}’s server · {s.players} player{s.players === 1 ? '' : 's'} · {s.status === 'playing' ? 'in game' : 'in lobby'}
                  </span>
                  <span className="btn small primary">Join</span>
                </button>
              ))}
            </Row>
          )}
          {recommended.length > 0 && <Row title="Picked for you">{recommended.map(card)}</Row>}
          <Row title="📖 Story games">{stories.map(card)}</Row>
          <Row title="🔥 Popular">{popular.map(card)}</Row>
          {community.length > 0 && <Row title="New from the community">{community.map(card)}</Row>}
          <section className="make-cta">
            <div>
              <h2>Make your own game</h2>
              <p className="muted">Build a 3D world block by block, pick the game type, write a story, add weather — then publish it for everyone.</p>
            </div>
            <button className="btn primary big" onClick={() => nav('/studio/new')}>
              🛠️ Open Studio
            </button>
          </section>
        </>
      )}
    </div>
  );
}

export function quickHost(g: GameWithStats) {
  hostServer(g, true);
}

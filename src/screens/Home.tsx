import { useEffect, useMemo, useState } from 'react';
import { nav, useAllGames, useOnline, type GameWithStats } from '../app';
import type { Profile } from '../backend/types';
import type { GameDef } from '../game/types';
import { CATEGORIES, MODE_INFO, STORY_CATEGORY, inCategory, type CategoryId } from '../game/types';
import { publicRooms } from '../net/online';
import { AvatarIcon, GameCard, Row } from '../ui/common';
import { DailyPanel, TopPlayers } from '../ui/Progress';
import { PassStrip } from './Pass';
import { MiniBoard } from './LudoMini';

const ALL_CATS = [...CATEGORIES, STORY_CATEGORY];
const catInfo = (id: CategoryId) => ALL_CATS.find((c) => c.id === id)!;

export default function Home({ me }: { me: Profile }) {
  const { games, liked } = useAllGames();
  const onlineList = useOnline();
  const mine = me.interests.length ? me.interests : (['race', 'fight'] as CategoryId[]);
  const [cat, setCat] = useState<CategoryId | 'all'>(mine[0]);
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const [made, setMade] = useState<GameDef[]>([]);

  // Build "made for you" games after the first paint so the page appears instantly.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      void import('../game/generator').then(({ madeForYou }) => {
        if (live) setMade(madeForYou(mine, me.id));
      });
    }, 30);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [me.id, mine.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const servers = publicRooms(onlineList).filter((s) => s.status !== 'results');
  const liveByGame = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of servers) m.set(s.gameId, (m.get(s.gameId) ?? 0) + s.players);
    return m;
  }, [servers]);
  const friendsPlaying = onlineList.filter((o) => o.userId !== me.id && o.room);
  const madeWithStats: GameWithStats[] = made.map((g) => ({ ...g, plays: 0, likes: 0 }));
  const everything = [...madeWithStats, ...games];
  const search = q.trim().toLowerCase();
  const inCat = (g: GameDef, c: CategoryId | 'all') => (c === 'all' ? mine.some((m) => inCategory(g, m)) : inCategory(g, c));
  const shown = everything
    .filter((g) => (search ? g.title.toLowerCase().includes(search) || g.description.toLowerCase().includes(search) : inCat(g, cat)))
    .sort((a, b) => (liveByGame.get(b.id) ?? 0) - (liveByGame.get(a.id) ?? 0));
  const others = ALL_CATS.filter((c) => !mine.includes(c.id));
  const popular = [...games].filter((g) => mine.some((m) => inCategory(g, m))).sort((a, b) => b.plays + b.likes * 3 - (a.plays + a.likes * 3));
  const community = games.filter((g) => !g.builtin);
  const card = (g: GameWithStats) => <GameCard key={g.id} game={g} liked={liked.has(g.id)} live={liveByGame.get(g.id)} />;

  return (
    <div className="page home">
      <section className="hero">
        <div>
          <h1>Hey {me.name}! Ready to play?</h1>
          <p className="muted">Your {mine.map((m) => catInfo(m).name.toLowerCase()).join(', ')} games are below — or join a friend with a server code.</p>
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

      <section className="quick-games" aria-label="Quick games">
        <button className="quick-tile ludo" onClick={() => nav('/ludo')}>
          <MiniBoard size={74} />
          <span>
            <b>Ludo</b>
            <span className="small">Family & friends · vs computer</span>
          </span>
          <span className="pill">NEW</span>
        </button>
        <button className="quick-tile puzzle" onClick={() => nav('/puzzle')}>
          <span className="pz-mini" aria-hidden="true">
            {['#ff5d73', '#ffd23f', '', '#4cc9f0', '#4cc9f0', '#3ddc97', '#7b6cff', '', '#3ddc97'].map((c, i) => (
              <i key={i} style={c ? { background: c } : undefined} />
            ))}
          </span>
          <span>
            <b>Block Puzzle</b>
            <span className="small">Daily challenge · clear lines</span>
          </span>
          <span className="pill">NEW</span>
        </button>
      </section>

      <DailyPanel />
      <PassStrip />

      <section className="for-you">
        <div className="for-you-head">
          <div className="cat-picker" role="tablist" aria-label="Your kinds of game">
            {mine.map((id) => {
              const c = catInfo(id);
              return (
                <button key={id} role="tab" aria-selected={cat === id} className={`cat mine ${cat === id ? 'on' : ''}`} onClick={() => setCat(id)}>
                  <span className="cat-icon">{c.icon}</span>
                  <span className="cat-name">{c.name}</span>
                </button>
              );
            })}
            {mine.length > 1 && (
              <button role="tab" aria-selected={cat === 'all'} className={`cat mine ${cat === 'all' ? 'on' : ''}`} onClick={() => setCat('all')}>
                <span className="cat-icon">✨</span>
                <span className="cat-name">All mine</span>
              </button>
            )}
          </div>
          <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔎 Search all games" aria-label="Search games" />
        </div>
        <div className="grid">
          {shown.length ? shown.map(card) : made.length === 0 ? <div className="muted">Building your games…</div> : <p className="muted">No games match.</p>}
        </div>
      </section>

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
      {popular.length > 0 && <Row title="🔥 Popular in your games">{popular.map(card)}</Row>}
      <TopPlayers meId={me.id} />
      {community.length > 0 && <Row title="New from creators">{community.map(card)}</Row>}

      <section className="row">
        <div className="row-head">
          <h2>Try something different</h2>
        </div>
        <div className="cat-picker">
          {others.map((c) => (
            <button
              key={c.id}
              className="cat"
              onClick={() => {
                setQ('');
                setCat(c.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              title={c.blurb}
            >
              <span className="cat-icon">{c.icon}</span>
              <span className="cat-name">{c.name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="make-cta">
        <div>
          <h2>Make your own game</h2>
          <p className="muted">Say or type your idea and we’ll build it — then publish it for everyone or keep it private.</p>
        </div>
        <button className="btn primary big" onClick={() => nav('/studio/new')}>
          🛠️ Open Studio
        </button>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import {
  backend,
  hostServer,
  nav,
  shareInvite,
  toast,
  useAllGames,
  useDataVersion,
  useOnline,
  type GameWithStats,
} from "../app";
import type { Profile } from "../backend/types";
import type { GameDef } from "../game/types";
import {
  CATEGORIES,
  MODE_INFO,
  STORY_CATEGORY,
  inCategory,
  type CategoryId,
} from "../game/types";
import { recentGames } from "../game/recent";
import { GAME_NAME, GAME_TAGLINE } from "../titan/brand";
import { publicRooms } from "../net/online";
import { AvatarIcon, GameCard, Row } from "../ui/common";
import { DailyPanel, TopPlayers } from "../ui/Progress";
import { MiniBoard } from "./LudoMini";
import { CarromMini, SnakesMini } from "./BoardMinis";
import { LeagueStrip } from "./League";
import { PassStrip } from "./Pass";
import { SPORT_LIST, sportMeta, type SportMeta } from "../game/sports/list";
import { CLASSIC_LIST, classicMeta } from "../game/classics/list";

const ALL_CATS = [...CATEGORIES, STORY_CATEGORY];
const catInfo = (id: CategoryId) => ALL_CATS.find((c) => c.id === id)!;

/**
 * Home, in the order players need it (after comparing Roblox, Poki, CrazyGames and Ludo King):
 * 1. one big Play button, 2. friends, 3. continue where you left off,
 * 4. quick games, 5. today's quests and pass (compact), 6. your games, then everything else.
 */
export default function Home({ me }: { me: Profile }) {
  const { games, liked } = useAllGames();
  const onlineList = useOnline();
  const v = useDataVersion();
  const mine = me.interests.length
    ? me.interests
    : (["race", "fight"] as CategoryId[]);
  const [cat, setCat] = useState<CategoryId | "all">(mine[0]);
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [made, setMade] = useState<GameDef[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const recent = useMemo(() => recentGames(me.id), [me.id, v]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once Ludo or the puzzle is in "Continue playing", don't show it again as a "NEW" tile.
  const playedLudo = recent.some((r) => r.id === "ludo");
  const playedPuzzle = recent.some((r) => r.id === "puzzle");
  const playedCricket = recent.some((r) => r.id === "cricket");
  const playedSnakes = recent.some((r) => r.id === "snakes");
  const playedCarrom = recent.some((r) => r.id === "carrom");
  const newTiles = [!playedCricket, !playedCarrom, !playedSnakes, !playedLudo, !playedPuzzle].filter(Boolean).length;

  useEffect(() => {
    let live = true;
    void backend
      .listFriends()
      .then((f) => live && setFriends(f))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [v]);

  // Build "made for you" games after the first paint so the page appears instantly.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      void import("../game/generator").then(({ madeForYou }) => {
        if (live) setMade(madeForYou(mine, me.id));
      });
    }, 30);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [me.id, mine.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const servers = publicRooms(onlineList).filter((s) => s.status !== "results");
  const liveByGame = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of servers)
      m.set(s.gameId, (m.get(s.gameId) ?? 0) + s.players);
    return m;
  }, [servers]);
  const friendIds = new Set(friends.map((f) => f.id));
  const onlineFriends = onlineList.filter((o) => friendIds.has(o.userId));
  const offlineFriends = friends.filter(
    (f) => !onlineFriends.some((o) => o.userId === f.id),
  );
  const madeWithStats: GameWithStats[] = made.map((g) => ({
    ...g,
    plays: 0,
    likes: 0,
  }));
  const everything = [...madeWithStats, ...games];
  const search = q.trim().toLowerCase();
  const inCat = (g: GameDef, c: CategoryId | "all") =>
    c === "all" ? mine.some((m) => inCategory(g, m)) : inCategory(g, c);
  const shown = everything
    .filter((g) =>
      search
        ? g.title.toLowerCase().includes(search) ||
          g.description.toLowerCase().includes(search)
        : inCat(g, cat),
    )
    .sort((a, b) => (liveByGame.get(b.id) ?? 0) - (liveByGame.get(a.id) ?? 0));
  const others = ALL_CATS.filter((c) => !mine.includes(c.id));
  const popular = [...games]
    .filter((g) => mine.some((m) => inCategory(g, m)))
    .sort((a, b) => b.plays + b.likes * 3 - (a.plays + a.likes * 3));
  const community = games.filter((g) => !g.builtin);
  const card = (g: GameWithStats) => (
    <GameCard
      key={g.id}
      game={g}
      liked={liked.has(g.id)}
      live={liveByGame.get(g.id)}
    />
  );

  // The one-tap game: the last 3D game you played, else the most popular in your kinds of game.
  const lastGame = recent
    .map((r) => games.find((g) => g.id === r.id))
    .find(Boolean);
  const pick = lastGame ?? popular[0] ?? games[0];

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    if (c.length === 6) nav(`/snakes/${c}`);
    else if (c.length === 5) nav(`/ludo/${c}`);
    else if (c.length === 4) nav(`/room/${c}`);
    else toast("Codes are 4 letters for a game server, 5 for Ludo, 6 for Snakes & Ladders");
  };

  return (
    <div className="page home">
      <button className="home-titan" onClick={() => nav("/titans")}>
        <span className="ht-icons">🐢🐋</span>
        <span>
          <b>{GAME_NAME}</b>
          {GAME_TAGLINE}
        </span>
        <span className="ht-go">▶ PLAY</span>
      </button>
      <section className="home-top">
        <div className="home-hello">
          <AvatarIcon avatar={me.avatar} size={52} />
          <div>
            <h1>Hey {me.name}!</h1>
            <span className="muted">What do you want to play?</span>
          </div>
        </div>
        {pick && (
          <div className="home-play">
            <button
              className="play-now"
              onClick={() => nav(`/practice/${pick.id}`)}
            >
              <span className="play-now-icon">▶</span>
              <span className="play-now-text">
                <b>PLAY NOW</b>
                <span>
                  {MODE_INFO[pick.mode].icon} {pick.title}
                </span>
              </span>
            </button>
            <button
              className="btn play-friends"
              onClick={() => hostServer(pick, true)}
              title="Start a server others can join"
            >
              👥 With others
            </button>
          </div>
        )}
        <form className="join-code" onSubmit={join}>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Have a code?"
            maxLength={6}
            aria-label="Game or Ludo table code"
          />
          <button className="btn primary">Join</button>
        </form>
      </section>

      {friends.length === 0 ? (
        <button
          className="invite-slim"
          onClick={() => void shareInvite(me.friendCode)}
        >
          <span>👥</span>
          <span>
            <b>Games are better with friends.</b> Invite one — you both get 50
            💎
          </span>
          <span className="btn small primary">Invite</span>
        </button>
      ) : (
        <section className="friends-strip" aria-label="Friends">
          {onlineFriends.map((f) => (
            <button
              key={f.userId}
              className="friend-bubble on"
              onClick={() =>
                f.room ? nav(`/room/${f.room.code}`) : nav("/friends")
              }
              title={
                f.room
                  ? `${f.name} is playing ${f.room.title} — tap to join`
                  : `${f.name} is online`
              }
            >
              <span className="fb-avatar">
                <AvatarIcon avatar={f.avatar} size={46} />
                <span className="dot on" />
              </span>
              <span className="fb-name">{f.name}</span>
              {f.room && (
                <span className="fb-game">
                  {MODE_INFO[f.room.mode].icon} Join
                </span>
              )}
            </button>
          ))}
          {offlineFriends.slice(0, 8).map((f) => (
            <button
              key={f.id}
              className="friend-bubble"
              onClick={() => nav("/friends")}
              title={`${f.name} is offline`}
            >
              <span className="fb-avatar">
                <AvatarIcon avatar={f.avatar} size={46} />
              </span>
              <span className="fb-name">{f.name}</span>
            </button>
          ))}
          <button
            className="friend-bubble add"
            onClick={() => void shareInvite(me.friendCode)}
            title="Invite a friend — you both get 50 Gems"
          >
            <span className="fb-avatar fb-plus">＋</span>
            <span className="fb-name">Invite</span>
            <span className="fb-game">+50 💎</span>
          </button>
        </section>
      )}

      {recent.length > 0 && (
        <Row title="⏯ Continue playing">
          {recent.map((r) => {
            if (r.id === "ludo") return <LudoCard key="ludo" />;
            if (r.id === "snakes") return <SnakesCard key="snakes" />;
            if (r.id === "carrom") return <CarromCard key="carrom" />;
            if (r.id === "puzzle") return <PuzzleCard key="puzzle" />;
            if (r.id === "cricket") return <CricketCard key="cricket" />;
            if (r.id.startsWith("sport-")) {
              const sp = sportMeta(r.id.slice(6));
              return sp ? <SportCard key={r.id} s={sp} /> : null;
            }
            if (r.id.startsWith("classic-")) {
              const cl = classicMeta(r.id.slice(8));
              return cl ? <SportCard key={r.id} s={cl} hub="/classics" chip="🎲 Classics" /> : null;
            }
            const g = everything.find((x) => x.id === r.id);
            return g ? card(g) : null;
          })}
        </Row>
      )}

      {newTiles > 0 && (
        <section className={`quick-games n${newTiles}`} aria-label="Quick games">
          {!playedCricket && (
            <button className="quick-tile cricket" onClick={() => nav("/cricket")}>
              <CricketIcon />
              <span>
                <b>Cricket</b>
                <span className="small">Super Over · daily challenge</span>
              </span>
              <span className="pill">NEW</span>
            </button>
          )}
          {!playedCarrom && (
            <button className="quick-tile carrom" onClick={() => nav("/carrom")}>
              <CarromMini size={74} />
              <span>
                <b>Carrom</b>
                <span className="small">Flick, pocket, grab the Queen</span>
              </span>
              <span className="pill">NEW</span>
            </button>
          )}
          {!playedSnakes && (
            <button className="quick-tile snakes" onClick={() => nav("/snakes")}>
              <SnakesMini size={74} />
              <span>
                <b>Snakes & Ladders</b>
                <span className="small">Climb, slide, race to 100</span>
              </span>
              <span className="pill">NEW</span>
            </button>
          )}
          {!playedLudo && (
            <button className="quick-tile ludo" onClick={() => nav("/ludo")}>
              <MiniBoard size={74} />
              <span>
                <b>Ludo</b>
                <span className="small">Family & friends · vs computer</span>
              </span>
              <span className="pill">NEW</span>
            </button>
          )}
          {!playedPuzzle && (
            <button
              className="quick-tile puzzle"
              onClick={() => nav("/puzzle")}
            >
              <PuzzleIcon />
              <span>
                <b>Block Puzzle</b>
                <span className="small">Daily challenge · clear lines</span>
              </span>
              <span className="pill">NEW</span>
            </button>
          )}
        </section>
      )}

      <Row
        title="🏟️ Sports"
        action={
          <button className="btn small" onClick={() => nav("/sports")}>
            All sports →
          </button>
        }
      >
        <CricketCard />
        {SPORT_LIST.map((sp) => (
          <SportCard key={sp.id} s={sp} />
        ))}
      </Row>

      <Row
        title="🎲 Classics"
        action={
          <button className="btn small" onClick={() => nav("/classics")}>
            All classics →
          </button>
        }
      >
        {CLASSIC_LIST.map((cl) => (
          <SportCard key={cl.id} s={cl} hub="/classics" chip="🎲 Classics" />
        ))}
      </Row>

      <div className="home-today">
        <DailyPanel compact />
        <div className="home-strips">
          <LeagueStrip />
          <PassStrip />
        </div>
      </div>

      <section className="for-you">
        <div className="for-you-head">
          <div
            className="cat-picker"
            role="tablist"
            aria-label="Your kinds of game"
          >
            {mine.map((id) => {
              const c = catInfo(id);
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={cat === id}
                  className={`cat mine ${cat === id ? "on" : ""}`}
                  onClick={() => setCat(id)}
                >
                  <span className="cat-icon">{c.icon}</span>
                  <span className="cat-name">{c.name}</span>
                </button>
              );
            })}
            {mine.length > 1 && (
              <button
                role="tab"
                aria-selected={cat === "all"}
                className={`cat mine ${cat === "all" ? "on" : ""}`}
                onClick={() => setCat("all")}
              >
                <span className="cat-icon">✨</span>
                <span className="cat-name">All mine</span>
              </button>
            )}
          </div>
          <input
            className="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="🔎 Search all games"
            aria-label="Search games"
          />
        </div>
        <div className="grid">
          {shown.length ? (
            shown.map(card)
          ) : made.length === 0 ? (
            <div className="muted">Building your games…</div>
          ) : (
            <p className="muted">No games match.</p>
          )}
        </div>
      </section>

      {servers.length > 0 && (
        <Row title="🔴 Live servers">
          {servers.map((s) => (
            <button
              key={s.code}
              className="server-card"
              onClick={() => nav(`/room/${s.code}`)}
            >
              <b>
                {MODE_INFO[s.mode].icon} {s.title}
              </b>
              <span className="muted small">
                {s.hostName}’s server · {s.players} player
                {s.players === 1 ? "" : "s"} ·{" "}
                {s.status === "playing" ? "in game" : "in lobby"}
              </span>
              <span className="btn small primary">Join</span>
            </button>
          ))}
        </Row>
      )}
      {popular.length > 0 && (
        <Row title="🔥 Popular in your games">{popular.map(card)}</Row>
      )}
      <TopPlayers meId={me.id} />
      {community.length > 0 && (
        <Row title="New from creators">{community.map(card)}</Row>
      )}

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
                setQ("");
                setCat(c.id);
                document
                  .querySelector(".for-you")
                  ?.scrollIntoView({ behavior: "smooth" });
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
          <p className="muted">
            Say or type your idea and we’ll build it — then publish it for
            everyone or keep it private.
          </p>
        </div>
        <button className="btn primary big" onClick={() => nav("/studio/new")}>
          🛠️ Open Studio
        </button>
      </section>
    </div>
  );
}

function PuzzleIcon() {
  return (
    <span className="pz-mini" aria-hidden="true">
      {[
        "#ff5d73",
        "#ffd23f",
        "",
        "#4cc9f0",
        "#4cc9f0",
        "#3ddc97",
        "#7b6cff",
        "",
        "#3ddc97",
      ].map((c, i) => (
        <i key={i} style={c ? { background: c } : undefined} />
      ))}
    </span>
  );
}

function CricketIcon() {
  return (
    <span className="ck-mini" aria-hidden="true">
      🏏
    </span>
  );
}

function CricketCard() {
  return (
    <button
      className="game-card special-card cricket"
      onClick={() => nav("/cricket")}
    >
      <div className="thumb-wrap special-thumb">
        <CricketIcon />
        <span className="mode-chip">🏏 Sports</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">Cricket</div>
        <div className="game-meta">
          <span>Super Over</span>
        </div>
      </div>
    </button>
  );
}

function SportCard({ s, hub = "/sports", chip = "🏟️ Sports" }: { s: SportMeta; hub?: string; chip?: string }) {
  return (
    <button className="game-card special-card sport" onClick={() => nav(`${hub}/${s.id}`)}>
      <div className="thumb-wrap special-thumb" style={{ background: `linear-gradient(135deg, ${s.colors[0]}, ${s.colors[1]})` }}>
        <span className="sport-card-icon">{s.icon}</span>
        <span className="mode-chip">{chip}</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">{s.name}</div>
        <div className="game-meta">
          <span>{s.tagline}</span>
        </div>
      </div>
    </button>
  );
}

/** Cards for the board/puzzle games in "Continue playing", shaped like game cards. */
function LudoCard() {
  return (
    <button
      className="game-card special-card ludo"
      onClick={() => nav("/ludo")}
    >
      <div className="thumb-wrap special-thumb">
        <MiniBoard size={96} />
        <span className="mode-chip">🎲 Board game</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">Ludo</div>
        <div className="game-meta">
          <span>Family & friends</span>
        </div>
      </div>
    </button>
  );
}

function CarromCard() {
  return (
    <button
      className="game-card special-card carrom"
      onClick={() => nav("/carrom")}
    >
      <div className="thumb-wrap special-thumb">
        <CarromMini size={96} />
        <span className="mode-chip">🎯 Board game</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">Carrom</div>
        <div className="game-meta">
          <span>vs Computer · Pass & play</span>
        </div>
      </div>
    </button>
  );
}

function SnakesCard() {
  return (
    <button
      className="game-card special-card snakes"
      onClick={() => nav("/snakes")}
    >
      <div className="thumb-wrap special-thumb">
        <SnakesMini size={96} />
        <span className="mode-chip">🎲 Board game</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">Snakes & Ladders</div>
        <div className="game-meta">
          <span>Family & friends</span>
        </div>
      </div>
    </button>
  );
}

function PuzzleCard() {
  return (
    <button
      className="game-card special-card puzzle"
      onClick={() => nav("/puzzle")}
    >
      <div className="thumb-wrap special-thumb">
        <PuzzleIcon />
        <span className="mode-chip">🧩 Puzzle</span>
      </div>
      <div className="game-card-body">
        <div className="game-title">Block Puzzle</div>
        <div className="game-meta">
          <span>Daily challenge</span>
        </div>
      </div>
    </button>
  );
}

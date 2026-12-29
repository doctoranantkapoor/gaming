import { useEffect, useState } from "react";
import { newSquad } from '../titan/squad';
import { backend, nav, shareInvite, useDataVersion, useOnline } from "../app";
import type { Profile } from "../backend/types";
import { BOT_NAMES, GAME_NAME, GAME_TAGLINE } from "../titan/brand";
import { WEAPONS } from "../titan/sim";
import { KINDS } from "../titan/world";
import { AvatarIcon } from "../ui/common";
import { DailyPanel, GameBoard, TopPlayers } from "../ui/Progress";
import { LeagueStrip } from "./League";
import { gunPic } from "../titan/gunpics";
import { PassStrip } from "./Pass";

const TITAN_INFO: Record<string, string> = {
  turtle: "A calm forest on a gentle giant. Great for a first drop.",
  whale: "Long and snowy. Snipers love its high ridge.",
  crab: "Desert rocks everywhere. Its claws snap at the sea!",
  serpent: "Lava crystals and a fire-breathing head. Hot fights!",
  mammoth: "Jungle on a woolly back. Its trunk swings above the waves.",
  king: "The biggest Titan, with the golden tower. Last to sink.",
};

/** Home: one game. A big Play button, friends, today's quests, and a guide to the Titans. */
export default function Home({ me }: { me: Profile }) {
  const onlineList = useOnline();
  const v = useDataVersion();
  const [friends, setFriends] = useState<Profile[]>([]);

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

  const friendIds = new Set(friends.map((f) => f.id));
  const onlineFriends = onlineList.filter((o) => friendIds.has(o.userId));
  const offlineFriends = friends.filter((f) => !onlineFriends.some((o) => o.userId === f.id));

  return (
    <div className="page home">
      <section className="th-hero">
        <div className="th-sea" aria-hidden="true">
          {KINDS.map((k, i) => (
            <span key={k.id} className={`th-swim th-swim-${i}`}>
              {k.icon}
            </span>
          ))}
        </div>
        <div className="th-hello">
          <AvatarIcon avatar={me.avatar} size={48} />
          <span>
            Hey <b>{me.name}</b>! Ready to drop?
          </span>
        </div>
        <h1 className="th-title">{GAME_NAME}</h1>
        <p className="th-tag">{GAME_TAGLINE}</p>
        <button className="th-play" onClick={() => nav("/titans")}>
          ▶ PLAY
        </button>
        <button className="th-friends" onClick={newSquad}>
          👥 Play with friends
        </button>
        <p className="th-sub">16 players · 6 Titans · last one standing wins</p>
      </section>

      {friends.length === 0 ? (
        <button className="invite-slim" onClick={() => void shareInvite(me.friendCode)}>
          <span>👥</span>
          <span>
            <b>Battles are better with friends.</b> Invite one — you both get 50 💎
          </span>
          <span className="btn small primary">Invite</span>
        </button>
      ) : (
        <section className="friends-strip" aria-label="Friends">
          {onlineFriends.map((f) => (
            <button key={f.userId} className="friend-bubble on" onClick={() => nav("/friends")} title={`${f.name} is online`}>
              <span className="fb-avatar">
                <AvatarIcon avatar={f.avatar} size={46} />
                <span className="dot on" />
              </span>
              <span className="fb-name">{f.name}</span>
            </button>
          ))}
          {offlineFriends.slice(0, 8).map((f) => (
            <button key={f.id} className="friend-bubble" onClick={() => nav("/friends")} title={`${f.name} is offline`}>
              <span className="fb-avatar">
                <AvatarIcon avatar={f.avatar} size={46} />
              </span>
              <span className="fb-name">{f.name}</span>
            </button>
          ))}
          <button className="friend-bubble add" onClick={() => void shareInvite(me.friendCode)} title="Invite a friend — you both get 50 Gems">
            <span className="fb-avatar fb-plus">＋</span>
            <span className="fb-name">Invite</span>
            <span className="fb-game">+50 💎</span>
          </button>
        </section>
      )}

      <div className="home-today">
        <DailyPanel compact />
        <div className="home-strips">
          <LeagueStrip />
          <PassStrip />
        </div>
      </div>

      <section className="th-section">
        <h2>🐾 The six Titans</h2>
        <div className="th-titans">
          {KINDS.map((k) => (
            <div key={k.id} className={`th-titan th-${k.id}`}>
              <span className="th-titan-icon">{k.icon}</span>
              <b>{k.name}</b>
              <span>{TITAN_INFO[k.id]}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="th-section">
        <h2>Weapons</h2>
        <div className="th-weapons">
          {Object.values(WEAPONS).map((w) => (
            <div key={w.id} className={`th-weapon tier${w.tier}`}>
              <img className="th-weapon-gun" src={gunPic(w.id)} alt="" loading="lazy" />
              <b>{w.name}</b>
              <span className="th-stars">{"★".repeat(w.tier + 1)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="th-section th-tips">
        <h2>💡 Pro tips</h2>
        <ul>
          <li>🚀 Stand in a cannon's glowing ring and jump to fly to the Titan you are looking at.</li>
          <li>🪂 Jump off a Titan's edge to open your glider and float across.</li>
          <li>🎯 Aim for the head for extra damage — the hit marker turns gold.</li>
          <li>🛡️ Shield juice blocks damage before your health goes down.</li>
          <li>🌊 The sea hurts! Climb back up a Titan's low edge.</li>
          <li>🤖 Can you beat {BOT_NAMES[0]} and {BOT_NAMES[1]}?</li>
        </ul>
      </section>

      <div className="th-boards">
        <GameBoard gameId="titans" mode="battle" meId={me.id} title={`🏆 ${GAME_NAME} best scores`} />
        <TopPlayers meId={me.id} />
      </div>
    </div>
  );
}

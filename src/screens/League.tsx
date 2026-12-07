/**
 * Weekly league: your group of 20 this week, who moves up and down, prizes, and last week's result.
 */
import { useEffect, useState } from 'react';
import { backend, nav, useBlocked } from '../app';
import { PRIZES, TIERS, botLooks, timeLeft, type LeagueBoard, type LeagueResult, type LeagueRow } from '../game/league';
import { AvatarIcon } from '../ui/common';
import { DEFAULT_AVATAR, type Avatar } from '../game/avatar';

const SEEN_KEY = 'pf:league:seen';
function seenWeek(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    return '';
  }
}
function markSeen(week: string) {
  try {
    localStorage.setItem(SEEN_KEY, week);
  } catch {
    /* private mode */
  }
}

function useLeague() {
  const [board, setBoard] = useState<LeagueBoard | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      void backend
        .myLeague()
        .then((b) => {
          if (!live) return;
          setBoard(b);
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    load();
    const off = backend.onDataChange(load);
    const iv = setInterval(load, 60000);
    return () => {
      live = false;
      off();
      clearInterval(iv);
    };
  }, []);
  return { board, failed };
}

const tierOf = (n: number) => TIERS[Math.max(0, Math.min(TIERS.length - 1, n))];

/** Small card for the home screen. */
export function LeagueStrip() {
  const { board } = useLeague();
  if (!board) return null;
  const t = tierOf(board.tier);
  const me = board.rows.find((r) => r.me);
  const news = board.last && board.last.week !== seenWeek();
  return (
    <button className="league-strip" style={{ ['--tier' as string]: t.color }} onClick={() => nav('/league')}>
      <span className="league-strip-icon">{t.icon}</span>
      <span className="pass-strip-body">
        <b>{`${t.name} League`}</b>
        <span className="muted small">{board.joined && me ? `#${me.rank} · ${me.xp} XP · ends in ${timeLeft(board.endsAt)}` : 'Play any game to join this week'}</span>
      </span>
      {news ? <span className="pill">Results!</span> : <span className="btn small">Open</span>}
    </button>
  );
}

export default function League() {
  const { board, failed } = useLeague();
  const blocked = useBlocked();
  const [showLast, setShowLast] = useState(false);
  useEffect(() => {
    if (board?.last && board.last.week !== seenWeek()) setShowLast(true);
  }, [board?.last?.week]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!board)
    return (
      <div className="page center">
        {failed ? (
          <div className="panel">
            <h2>Couldn’t load the league</h2>
            <p className="muted">Check your internet and try again.</p>
            <button className="btn" onClick={() => nav('/')}>
              ← Back
            </button>
          </div>
        ) : (
          <div className="spinner" />
        )}
      </div>
    );

  const t = tierOf(board.tier);
  const next = board.tier < TIERS.length - 1 ? TIERS[board.tier + 1] : null;
  const prev = board.tier > 0 ? TIERS[board.tier - 1] : null;
  const n = board.rows.length;
  const looks = botLooks(board.rows.flatMap((r) => (r.bot && r.seed != null ? [r.seed] : [])));
  return (
    <div className="page league-page" style={{ ['--tier' as string]: t.color }}>
      <button className="btn ghost" onClick={() => nav('/')}>
        ← Back
      </button>
      <section className="league-hero">
        <span className="league-emblem">{t.icon}</span>
        <div>
          <span className="pass-kicker">🏆 WEEKLY LEAGUE</span>
          <h1>{`${t.name} League`}</h1>
          <p className="muted">{`Ends in ${timeLeft(board.endsAt)}`}</p>
        </div>
      </section>

      <div className="league-ladder" aria-label="Leagues">
        {TIERS.map((x, i) => (
          <span key={x.name} className={`league-step ${i === board.tier ? 'on' : i < board.tier ? 'done' : ''}`} style={{ ['--c' as string]: x.color }}>
            <span className="league-step-icon">{x.icon}</span>
            <span className="small">{x.name}</span>
          </span>
        ))}
      </div>

      <section className="panel league-rules">
        <span>{next ? `⬆️ Top ${board.promote} move up to ${next.name}` : '👑 You’re in the top league! Stay in the top 15 to keep it.'}</span>
        {prev && <span>{`⬇️ Bottom ${board.demote} move down to ${prev.name}`}</span>}
        <span>{`🎁 Prizes: 🥇 ${PRIZES[0]} 💎 · 🥈 ${PRIZES[1]} 💎 · 🥉 ${PRIZES[2]} 💎`}</span>
      </section>

      {!board.joined ? (
        <section className="panel league-join">
          <h2>Join this week’s league</h2>
          <p className="muted">Every XP you earn this week counts. Play any game — Ludo, cricket, puzzles, 3D worlds — to get a place in a group of 20.</p>
          <button className="btn primary big" onClick={() => nav('/')}>
            ▶ Play a game
          </button>
        </section>
      ) : (
        <ol className="league-list">
          {board.rows.map((r) => (
            <Row key={r.rank} r={r} look={r.seed != null ? looks.get(r.seed) : undefined} n={n} promote={next ? board.promote : 0} demote={prev ? board.demote : 0} blocked={!!r.userId && blocked.has(r.userId)} />
          ))}
        </ol>
      )}

      <section className="panel ludo-rules">
        <h2>How leagues work</h2>
        <ul>
          <li>📅 Each week runs Monday to Sunday (India time).</li>
          <li>⭐ All the XP you earn in any game counts — wins, quests and streaks too.</li>
          <li>👥 You play against a group of 20. Places nobody has taken yet are filled by computer players, always marked 🤖.</li>
          <li>⬆️ Finish in the top 5 to move up a league. ⬇️ The bottom 5 move down.</li>
          <li>🎁 1st, 2nd and 3rd place win Gems when the week ends.</li>
        </ul>
      </section>

      {showLast && board.last && (
        <LastWeek
          last={board.last}
          onClose={() => {
            markSeen(board.last!.week);
            setShowLast(false);
          }}
        />
      )}
    </div>
  );
}

function Row({ r, look, n, promote, demote, blocked }: { r: LeagueRow; look?: { name: string; avatar: Avatar }; n: number; promote: number; demote: number; blocked: boolean }) {
  const name = blocked ? 'Blocked player' : (look?.name ?? r.name ?? 'Player');
  const avatar = blocked ? DEFAULT_AVATAR : (look?.avatar ?? r.avatar ?? DEFAULT_AVATAR);
  const zone = r.rank <= promote ? 'up' : r.rank > n - demote && demote > 0 ? 'down' : '';
  const medal = ['🥇', '🥈', '🥉'][r.rank - 1];
  return (
    <>
      {r.rank === promote + 1 && promote > 0 && <li className="league-line up">⬆️ Move-up zone above</li>}
      {r.rank === n - demote + 1 && demote > 0 && <li className="league-line down">⬇️ Move-down zone below</li>}
      <li className={`league-row ${zone} ${r.me ? 'me' : ''}`}>
        <span className="league-rank">{medal ?? r.rank}</span>
        <AvatarIcon avatar={avatar} size={34} />
        <span className="league-name" translate="no">
          {name}
        </span>
        {r.me && <span className="tag">You</span>}
        <span className="league-xp">{`${r.xp} XP`}</span>
      </li>
    </>
  );
}

function LastWeek({ last, onClose }: { last: LeagueResult; onClose: () => void }) {
  const from = tierOf(last.tier);
  const to = tierOf(last.newTier);
  const up = last.newTier > last.tier;
  const down = last.newTier < last.tier;
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Last week’s league result">
      <div className="results-card league-last" style={{ ['--tier' as string]: to.color }}>
        <span className="results-kicker">🏆 Last week</span>
        <span className="league-emblem big">{to.icon}</span>
        <h1>{up ? `Moved up to ${to.name}!` : down ? `Moved down to ${to.name}` : `Staying in ${to.name}`}</h1>
        <p className="muted">{`You finished #${last.rank} in the ${from.name} League with ${last.xp} XP.`}</p>
        {last.gems > 0 && <p className="league-prize">{`+${last.gems} 💎`}</p>}
        <p className="muted small">{up ? 'Great playing! Can you climb again this week?' : down ? 'Play a few rounds this week to climb back up.' : 'Finish in the top 5 this week to move up.'}</p>
        <button className="btn primary big" onClick={onClose}>
          Let’s go!
        </button>
      </div>
    </div>
  );
}

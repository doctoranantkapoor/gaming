import { useEffect, useRef, useState } from 'react';
import { backend, nav, toast } from '../app';
import { BADGES, QUEST_TEXT, hasBoard, levelProgress, type BoardRow, type Progress, type Quest, type PlayMode, type RoundReport, type RoundReward } from '../game/progress';
import { sfx } from '../game/sfx';
import type { Round, ResultRow } from '../net/room';
import { roundReport } from '../net/room';
import { AvatarIcon } from './common';

export function LevelChip({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`level-chip ${className}`} title={`Level ${level}`}>
      Lv {level}
    </span>
  );
}

/** XP bar for the current level; animates from `fromXp` when given. */
export function XpBar({ xp, fromXp }: { xp: number; fromXp?: number }) {
  const lp = levelProgress(xp);
  const start = fromXp != null && levelProgress(fromXp).level === lp.level ? levelProgress(fromXp).frac : fromXp != null ? 0 : lp.frac;
  const [frac, setFrac] = useState(start);
  useEffect(() => {
    const t = setTimeout(() => setFrac(lp.frac), 60);
    return () => clearTimeout(t);
  }, [lp.frac]);
  return (
    <div className="xp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={lp.need} aria-valuenow={lp.into} aria-label={`Level ${lp.level}`}>
      <div className="xp-fill" style={{ width: `${Math.round(frac * 100)}%` }} />
      <span className="xp-text">
        {lp.into} / {lp.need} XP
      </span>
    </div>
  );
}

function questError(e: unknown) {
  const m = (e as Error).message;
  return m.includes('not_done') ? 'Not finished yet — keep playing!' : m.includes('already') ? 'Already claimed' : 'Couldn’t claim — try again.';
}

function QuestRow({ q, onClaim }: { q: Quest; onClaim?: (id: string) => void }) {
  const t = QUEST_TEXT[q.id] ?? { icon: '⭐', text: q.id };
  const done = q.have >= q.goal;
  return (
    <li className={`quest ${q.claimed ? 'claimed' : done ? 'done' : ''}`}>
      <span className="quest-icon">{t.icon}</span>
      <span className="quest-body">
        <b>{t.text}</b>
        <span className="quest-track">
          <span className="quest-fill" style={{ width: `${Math.min(100, (q.have / q.goal) * 100)}%` }} />
        </span>
        <span className="muted small">
          {Math.min(q.have, q.goal)}/{q.goal} · +{q.gems} 💎 +{q.xp} XP
        </span>
      </span>
      {q.claimed ? (
        <span className="quest-ok">✓</span>
      ) : done && onClaim ? (
        <button className="btn small primary" onClick={() => onClaim(q.id)}>
          Claim
        </button>
      ) : null}
    </li>
  );
}

async function claim(id: string, setP: (p: Progress) => void) {
  try {
    const r = await backend.claimQuest(id);
    setP(r.progress);
    const q = r.progress.quests.find((x) => x.id === id);
    sfx.correct();
    toast(`Quest done! +${q?.gems ?? 0} 💎 +${q?.xp ?? 0} XP`);
    if (r.levelUps > 0) {
      sfx.levelUp();
      toast(`⬆ Level ${r.progress.level}! +${r.levelUps * 5} 💎`);
    }
    for (const b of r.badgesNew) {
      const info = BADGES.find((x) => x.id === b);
      if (info) toast(`${info.icon} New badge: ${info.name}! +5 💎`);
    }
  } catch (e) {
    toast(questError(e));
  }
}

export function useProgress(): [Progress | null, (p: Progress) => void] {
  const [p, setP] = useState<Progress | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void backend.myProgress().then((x) => live && setP(x)).catch(() => {});
    load();
    const off = backend.onDataChange(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return [p, setP];
}

/** Home: level, streak and today's three quests. */
export function DailyPanel({ compact = false }: { compact?: boolean }) {
  const [p, setP] = useProgress();
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem('pf:questsOpen') === '1';
    } catch {
      return false;
    }
  });
  if (!p) return null;
  const ready = p.quests.filter((q) => !q.claimed && q.have >= q.goal).length;
  const done = p.quests.filter((q) => q.claimed || q.have >= q.goal).length;
  if (compact && !open && ready === 0) {
    const toggle = () => {
      setOpen(true);
      try {
        localStorage.setItem('pf:questsOpen', '1');
      } catch {
        /* private mode */
      }
    };
    return (
      <section className="panel daily-panel compact">
        <button className="daily-compact" onClick={toggle} aria-expanded="false">
          <LevelChip level={p.level} className="big" />
          <span className="daily-compact-body">
            <XpBar xp={p.xp} />
            <span className="muted small">
              🎯 Daily quests {done}/{p.quests.length}
              {p.quests.map((q) => (
                <span key={q.id} className={`qdot ${q.claimed || q.have >= q.goal ? 'on' : ''}`} />
              ))}
            </span>
          </span>
          <span className={`streak mini ${p.streak > 0 ? 'on' : ''}`} title="Days in a row you’ve played">
            🔥 <b>{p.streak}</b>
          </span>
          <span className="daily-more">▾</span>
        </button>
      </section>
    );
  }
  return (
    <section className={`panel daily-panel ${compact ? 'compact open' : ''}`}>
      {compact && (
        <button
          className="icon-btn daily-close"
          aria-label="Hide quests"
          onClick={() => {
            setOpen(false);
            try {
              localStorage.setItem('pf:questsOpen', '0');
            } catch {
              /* private mode */
            }
          }}
        >
          ▴
        </button>
      )}
      <div className="daily-top">
        <div className="daily-level">
          <LevelChip level={p.level} className="big" />
          <div className="daily-xp">
            <XpBar xp={p.xp} />
            <span className="muted small">
              {p.games} rounds · {p.wins} wins · {p.badges.length}/{BADGES.filter((b) => !b.legacy || p.badges.includes(b.id)).length} badges
            </span>
          </div>
        </div>
        <div className={`streak ${p.streak > 0 ? 'on' : ''}`} title="Play every day to keep your streak. Each day adds bonus XP (up to 7 days).">
          <span className="streak-fire">🔥</span>
          <b>{p.streak}</b>
          <span className="muted small">day{p.streak === 1 ? '' : 's'} streak</span>
        </div>
      </div>
      <h2>
        Daily quests {ready > 0 && <span className="pill">{ready} ready!</span>}
      </h2>
      <ul className="quests">
        {p.quests.map((q) => (
          <QuestRow key={q.id} q={q} onClaim={(id) => void claim(id, setP)} />
        ))}
      </ul>
      <p className="muted small">New quests every day. Level up for +5 💎 each level.</p>
    </section>
  );
}

const rewarded = new Set<string>();
type RewardShown = { reward: RoundReward; fromXp: number; roundGems: number };
const shown = new Map<string, { res: RewardShown; passUp: number }>();

/** Shown on the results screen: XP gained, level bar, new badges and quest ticks. */
export function RoundRewards({ round, results, pid }: { round: Round | null; results: ResultRow[]; pid: string }) {
  const report = round ? roundReport(round, results, pid) : null;
  return <ReportRewards id={round?.id ?? null} report={report} />;
}

/** XP, level-ups, badges, quests and pass progress for one finished game (shown once per game id). */
export function ReportRewards({ id, report }: { id: string | null; report: RoundReport | null }) {
  const [res, setRes] = useState<RewardShown | null>(() => (id ? (shown.get(id)?.res ?? null) : null));
  const [prog, setProg] = useState<Progress | null>(null);
  const [passUp, setPassUp] = useState(() => (id ? (shown.get(id)?.passUp ?? 0) : 0));
  const repRef = useRef(report);
  repRef.current = report;
  const ready = !!report;
  useEffect(() => {
    const rep = repRef.current;
    if (!id || !rep || rewarded.has(id)) return;
    rewarded.add(id);
    void (async () => {
      // Read "before" values together (one wait instead of three), then record the round.
      const [w0, before, pass0] = await Promise.all([backend.wallet().catch(() => null), backend.myProgress().catch(() => null), backend.myPass().catch(() => null)]);
      const w1 = await backend.rewardRound().catch(() => null);
      const roundGems = w0 && w1 ? Math.max(0, w1.gems - w0.gems) : 0;
      const reward = await backend.recordRound(rep).catch(() => null);
      if (!reward) {
        if (roundGems) toast(`+${roundGems} 💎 for playing!`);
        return;
      }
      const pass1 = reward.gained > 0 ? await backend.myPass().catch(() => null) : null;
      const up = pass0 && pass1 && pass1.tier > pass0.tier ? pass1.tier : 0;
      const r = { reward, fromXp: before?.xp ?? reward.progress.xp - reward.gained, roundGems };
      // Kept so the card still shows the rewards if it is closed and shown again.
      shown.set(id, { res: r, passUp: up });
      setPassUp(up);
      setRes(r);
      setProg(reward.progress);
      if (reward.levelUps > 0) setTimeout(() => sfx.levelUp(), 700);
    })();
  }, [id, ready]);
  if (!res) return <div className="round-rewards pending" aria-hidden="true" />;
  const { reward, fromXp, roundGems } = res;
  const p = prog ?? reward.progress;
  const doneNow = p.quests.filter((q) => !q.claimed && q.have >= q.goal);
  return (
    <div className="round-rewards">
      <div className="rr-head">
        <LevelChip level={p.level} />
        {reward.gained > 0 ? (
          <b className="xp-gain">+{reward.gained} XP</b>
        ) : p.xpRoundsToday >= 30 ? (
          <span className="muted small">Daily XP limit reached — more tomorrow!</span>
        ) : null}
        {roundGems + reward.gems > 0 && <b className="gem-gain">+{roundGems + reward.gems} 💎</b>}
      </div>
      <XpBar xp={p.xp} fromXp={fromXp} />
      {reward.levelUps > 0 && (
        <div className="level-up">
          ⬆ LEVEL UP! You’re now level {p.level} <span className="muted">(+{reward.levelUps * 5} 💎)</span>
        </div>
      )}
      {passUp > 0 && (
        <button className="pass-up" onClick={() => nav('/pass')}>
          🎟️ Titan Pass tier {passUp} reached! <b>Claim rewards →</b>
        </button>
      )}
      {reward.badgesNew.map((b) => {
        const info = BADGES.find((x) => x.id === b);
        return info ? (
          <div key={b} className="badge-new">
            <span className="badge-icon">{info.icon}</span> New badge: <b>{info.name}</b> <span className="muted">+5 💎</span>
          </div>
        ) : null;
      })}
      <ul className="quests mini">
        {p.quests.map((q) => (
          <QuestRow
            key={q.id}
            q={q}
            onClaim={(id) => void claim(id, setProg)}
          />
        ))}
      </ul>
      {doneNow.length > 0 && <p className="muted small">Quest finished — tap Claim!</p>}
    </div>
  );
}

/** Badge collection for the Profile page. */
export function BadgeGrid({ earned }: { earned: string[] }) {
  return (
    <div className="badge-grid">
      {BADGES.filter((b) => !b.legacy || earned.includes(b.id)).map((b) => {
        const has = earned.includes(b.id);
        return (
          <div key={b.id} className={`badge ${has ? 'has' : 'locked'}`} title={b.how}>
            <span className="badge-icon">{has ? b.icon : '🔒'}</span>
            <b>{b.name}</b>
            <span className="muted small">{b.how}</span>
          </div>
        );
      })}
    </div>
  );
}

export function BoardList({ rows, meId, value }: { rows: BoardRow[]; meId: string; value: (r: BoardRow) => string }) {
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <ol className="board">
      {rows.map((r, i) => (
        <li key={r.userId} className={r.userId === meId ? 'me' : ''}>
          <span className="place">{medal[i] ?? `#${i + 1}`}</span>
          <AvatarIcon avatar={r.avatar} size={32} />
          <span className="name">
            {r.name}
            {r.plus && <span className="plus-tag">PLUS</span>}
          </span>
          <LevelChip level={r.level} />
          <span className="value">{value(r)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Home: highest-level players, everyone or just friends. */
export function TopPlayers({ meId }: { meId: string }) {
  const [tab, setTab] = useState<'all' | 'friends'>('all');
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  useEffect(() => {
    let live = true;
    setRows(null);
    void (async () => {
      let ids: string[] | undefined;
      if (tab === 'friends') ids = [meId, ...(await backend.listFriends().catch(() => [])).map((f) => f.id)];
      const r = await backend.topPlayers(ids).catch(() => []);
      if (live) setRows(r);
    })();
    return () => {
      live = false;
    };
  }, [tab, meId]);
  return (
    <section className="panel top-players">
      <div className="board-head">
        <h2>🏆 Top players</h2>
        <div className="seg-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
            Everyone
          </button>
          <button role="tab" aria-selected={tab === 'friends'} className={tab === 'friends' ? 'on' : ''} onClick={() => setTab('friends')}>
            Friends
          </button>
        </div>
      </div>
      {rows === null ? (
        <div className="muted small">Loading…</div>
      ) : rows.length === 0 ? (
        <p className="muted small">{tab === 'friends' ? 'Add friends to race them up the levels!' : 'Play a round to get on the board!'}</p>
      ) : (
        <BoardList rows={rows} meId={meId} value={(r) => `${(r.xp ?? 0).toLocaleString()} XP`} />
      )}
      {tab === 'friends' && rows !== null && rows.length <= 1 && (
        <button className="btn small" onClick={() => nav('/friends')}>
          Find friends
        </button>
      )}
    </section>
  );
}

/** Game page: best scores in this game. */
export function GameBoard({ gameId, mode, meId, title = '🏆 Best scores', refresh = 0 }: { gameId: string; mode: PlayMode; meId: string; title?: string; refresh?: number }) {
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  useEffect(() => {
    let live = true;
    void backend
      .gameLeaderboard(gameId)
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [gameId, refresh]);
  if (!hasBoard(mode)) return null;
  return (
    <section className="panel game-board">
      <h2>{title}</h2>
      {rows === null ? (
        <div className="muted small">Loading…</div>
      ) : rows.length === 0 ? (
        <p className="muted small">No scores yet — be the first on the board!</p>
      ) : (
        <BoardList rows={rows} meId={meId} value={(r) => r.label ?? ''} />
      )}
    </section>
  );
}

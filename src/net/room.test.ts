import { afterEach, describe, expect, it } from 'vitest';
import { LocalBackend, MemoryKV } from '../backend/local';
import { DEFAULT_AVATAR } from '../game/avatar';
import { BUILTIN_GAMES } from '../game/builtins';
import { computeResults, EMOTES, RoomClient, type Round } from './room';
import { blocked } from './blocked';

const coinGame = BUILTIN_GAMES.find((g) => g.mode === 'coins')!;

/** Each "device" gets its own storage; they talk over a BroadcastChannel like real tabs. */
async function device(name: string, hub: string) {
  const be = new LocalBackend(new MemoryKV(), new MemoryKV(), hub);
  const me = await be.createProfile({ name, avatar: DEFAULT_AVATAR, interests: [] });
  return { be, me };
}

async function until(cond: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

const rooms: RoomClient[] = [];
afterEach(() => rooms.splice(0).forEach((r) => r.destroy()));

describe('RoomClient (two devices)', () => {
  it('joins, starts a round, referees coins fairly and hands over host', async () => {
    const hub = `test-${Math.random()}`;
    const a = await device('Ava', hub);
    const b = await device('Ben', hub);
    const host = new RoomClient({ code: 'ABCD', me: a.me, channel: a.be.channel('room:ABCD'), game: coinGame, countdownMs: 50 });
    rooms.push(host);
    await host.start();
    const guest = new RoomClient({ code: 'ABCD', me: b.me, channel: b.be.channel('room:ABCD'), countdownMs: 50 });
    rooms.push(guest);
    await guest.start();

    await until(() => guest.getSnapshot().hasState && guest.getSnapshot().players.length === 2);
    expect(guest.getSnapshot().game?.title).toBe(coinGame.title);
    expect(guest.getSnapshot().hostPid).toBe(host.pid);
    expect(host.getSnapshot().isHost).toBe(true);

    guest.sendChat('hi!');
    await until(() => host.getSnapshot().chat.some((c) => c.text === 'hi!'));

    host.startRound();
    await until(() => guest.getSnapshot().status === 'playing');
    expect(guest.round?.id).toBe(host.round?.id);
    expect(Object.keys(guest.round!.spawnOf)).toHaveLength(2);
    await new Promise((r) => setTimeout(r, 80)); // countdown

    const coin = host.level!.coins[0];
    guest.request('coin', { idx: coin });
    await until(() => host.round!.coinsTaken[coin] === guest.pid);
    host.request('coin', { idx: coin }); // too late: already taken
    await until(() => guest.round!.coinsTaken[coin] === guest.pid);
    expect(host.round!.coins[guest.pid]).toBe(1);
    expect(host.round!.coins[host.pid]).toBeUndefined();

    host.destroy();
    await until(() => guest.getSnapshot().isHost, 6000);
    expect(guest.getSnapshot().players).toHaveLength(1);
  }, 15000);

  it('runs a quiz: asks, collects answers and scores the right ones', async () => {
    const hub = `test-${Math.random()}`;
    const a = await device('Ava', hub);
    const b = await device('Ben', hub);
    const quiz = { ...BUILTIN_GAMES.find((g) => g.mode === 'quiz')!, questionTime: 0.3 };
    quiz.questions = quiz.questions.slice(0, 1);
    const host = new RoomClient({ code: 'QUIZ', me: a.me, channel: a.be.channel('room:QUIZ'), game: quiz, countdownMs: 50 });
    const guest = new RoomClient({ code: 'QUIZ', me: b.me, channel: b.be.channel('room:QUIZ'), countdownMs: 50 });
    rooms.push(host, guest);
    await host.start();
    await guest.start();
    await until(() => guest.getSnapshot().hasState && host.getSnapshot().players.length === 2);
    host.startRound();
    await until(() => guest.round?.qPhase === 'ask');
    const right = ['A', 'B', 'C', 'D'][quiz.questions[0].correct];
    guest.request('answer', { letter: right });
    host.request('answer', { letter: right === 'A' ? 'B' : 'A' });
    await until(() => guest.round?.qPhase === 'reveal', 3000);
    expect(guest.round!.lastReveal!.right).toEqual([guest.pid]);
    expect(guest.round!.scores[guest.pid]).toBe(1);
  }, 15000);
});

describe('computeResults', () => {
  const roster = Object.fromEntries(['a', 'b', 'c'].map((p) => [p, { userId: p, name: p.toUpperCase(), avatar: DEFAULT_AVATAR }]));
  const base = {
    id: 'r', participants: ['a', 'b', 'c'], roster, spawnOf: {}, countdownMs: 0, durationMs: 1000, startLocal: 0,
    coinsTaken: {}, coins: {}, scores: {}, finished: [], itPid: null, itTime: {}, itSinceLocal: 0, lastTagLocal: 0, hp: {},
    storyMs: 0, lives: {}, out: [], hillMs: {}, qIndex: 0, qPhase: 'wait', qPhaseLocal: 0, lastReveal: null,
  } as unknown as Round;

  it('race: finish order, then did-not-finish', () => {
    const r = { ...base, game: BUILTIN_GAMES[0], finished: [{ pid: 'c', ms: 5100 }, { pid: 'a', ms: 7000 }] };
    expect(computeResults(r, 0).map((x) => [x.name, x.rank, x.value])).toEqual([
      ['C', 1, '5.1s'],
      ['A', 2, '7.0s'],
      ['B', 3, 'Did not finish'],
    ]);
  });

  it('tag: least time as IT wins, counting whoever is IT now', () => {
    const tag = BUILTIN_GAMES.find((g) => g.mode === 'tag')!;
    const r = { ...base, game: tag, itTime: { a: 3000, b: 1000 }, itPid: 'c', itSinceLocal: 0 };
    expect(computeResults(r, 2000).map((x) => [x.name, x.rank])).toEqual([
      ['B', 1],
      ['C', 2],
      ['A', 3],
    ]);
  });

  it('coins: ties share a rank', () => {
    const r = { ...base, game: coinGame, coins: { a: 2, b: 2, c: 1 } };
    expect(computeResults(r, 0).map((x) => x.rank)).toEqual([1, 1, 3]);
  });
});

describe('RoomClient with computer players', () => {
  it('fills a solo round with bots who play by the same referee rules', async () => {
    const { OfflineChannel } = await import('./offline');
    const a = await device('Solo', `solo-${Math.random()}`);
    const solo = new RoomClient({ code: 'SOLO', me: a.me, channel: new OfflineChannel(), game: coinGame, countdownMs: 50, bots: 3 });
    rooms.push(solo);
    await solo.start();
    solo.startRound();
    const r = solo.getSnapshot().round!;
    expect(r.participants).toHaveLength(4);
    expect(r.participants.filter((p) => p.startsWith('bot-'))).toHaveLength(3);
    expect(Object.values(r.roster).map((e) => e.name).every(Boolean)).toBe(true);
    await new Promise((res) => setTimeout(res, 80)); // countdown
    // Run the bots for a while, like the game loop does each frame.
    const end = Date.now() + 2500;
    while (Date.now() < end) {
      solo.stepBots(1 / 30, null, { x: 0, z: 0 });
      await new Promise((res) => setTimeout(res, 5));
    }
    const round = solo.getSnapshot().round!;
    const botCoins = Object.entries(round.coins).filter(([pid]) => pid.startsWith('bot-')).reduce((n, [, c]) => n + c, 0);
    expect(botCoins).toBeGreaterThan(0);
    expect([...solo.remotes.keys()].filter((p) => p.startsWith('bot-'))).toHaveLength(3);
  });

  it('can be switched off, and never adds bots to a full room', async () => {
    const { OfflineChannel } = await import('./offline');
    const a = await device('Solo2', `solo-${Math.random()}`);
    const solo = new RoomClient({ code: 'SOLO', me: a.me, channel: new OfflineChannel(), game: coinGame, countdownMs: 50, bots: 3 });
    rooms.push(solo);
    await solo.start();
    solo.setBots(0);
    solo.startRound();
    expect(solo.getSnapshot().round!.participants).toHaveLength(1);
  });
});

describe('emotes', () => {
  it('shows a reaction on both devices, ignores spam and unknown emotes', async () => {
    const hub = `test-${Math.random()}`;
    const a = await device('Ava', hub);
    const b = await device('Ben', hub);
    const host = new RoomClient({ code: 'EMO1', me: a.me, channel: a.be.channel('room:EMO1'), game: coinGame, countdownMs: 50, bots: 0 });
    rooms.push(host);
    await host.start();
    const guest = new RoomClient({ code: 'EMO1', me: b.me, channel: b.be.channel('room:EMO1'), countdownMs: 50, bots: 0 });
    rooms.push(guest);
    await guest.start();
    await until(() => guest.getSnapshot().hasState && guest.getSnapshot().players.length === 2);
    host.startRound();
    await until(() => guest.getSnapshot().status === 'playing');
    const seen: string[] = [];
    host.onGameEvent((e) => e.type === 'emote' && seen.push(`${e.pid === guest.pid ? 'guest' : 'host'}:${e.emote}`));
    expect(guest.sendEmote(EMOTES[0])).toBe(true);
    expect(guest.sendEmote(EMOTES[1])).toBe(false); // too soon
    expect(guest.sendEmote('💩')).toBe(false);
    await until(() => seen.length === 1);
    expect(seen).toEqual([`guest:${EMOTES[0]}`]);
  });

  it('hides chat and emotes from a player you blocked', async () => {
    const hub = `test-${Math.random()}`;
    const a = await device('Ava', hub);
    const b = await device('Ben', hub);
    const host = new RoomClient({ code: 'BLK1', me: a.me, channel: a.be.channel('room:BLK1'), game: coinGame, countdownMs: 50, bots: 0 });
    rooms.push(host);
    await host.start();
    const guest = new RoomClient({ code: 'BLK1', me: b.me, channel: b.be.channel('room:BLK1'), countdownMs: 50, bots: 0 });
    rooms.push(guest);
    await guest.start();
    await until(() => guest.getSnapshot().hasState && guest.getSnapshot().players.length === 2);
    guest.sendChat('before');
    await until(() => host.getSnapshot().chat.some((c) => c.text === 'before'));
    expect(host.getSnapshot().chat.find((c) => c.text === 'before')?.uid).toBe(b.me.id);

    blocked.add(b.me.id); // Ava blocks Ben
    try {
      guest.sendChat('after');
      host.sendChat('ping');
      await until(() => guest.getSnapshot().chat.some((c) => c.text === 'ping'));
      await new Promise((r) => setTimeout(r, 100));
      expect(host.getSnapshot().chat.some((c) => c.text === 'after')).toBe(false);

      host.startRound();
      await until(() => guest.getSnapshot().status === 'playing');
      const seen: string[] = [];
      host.onGameEvent((e) => e.type === 'emote' && seen.push(e.pid));
      guest.onGameEvent((e) => e.type === 'emote' && seen.push(`g:${e.pid}`));
      expect(guest.sendEmote(EMOTES[0])).toBe(true);
      expect(host.sendEmote(EMOTES[1])).toBe(true);
      await until(() => seen.includes(`g:${host.pid}`));
      await new Promise((r) => setTimeout(r, 100));
      expect(seen).not.toContain(guest.pid); // Ava never sees Ben's emote
    } finally {
      blocked.remove(b.me.id);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_AVATAR } from '../game/avatar';
import { LocalBackend, MemoryKV } from './local';

async function twoPlayers() {
  const be = new LocalBackend(new MemoryKV(), new MemoryKV(), `safety-${Math.random()}`);
  const ben = await be.createProfile({ name: 'Ben', avatar: DEFAULT_AVATAR, interests: [] });
  const ava = await be.createProfile({ name: 'Ava', avatar: DEFAULT_AVATAR, interests: [] });
  return { be, ava, ben };
}

describe('block and report', () => {
  it('blocking ends the friendship and stops friend requests both ways', async () => {
    const { be, ava, ben } = await twoPlayers();
    // Ava and Ben become friends.
    expect(await be.sendFriendRequest(ben.id)).toBe('sent');
    await be.switchProfile(ben.id);
    expect(await be.sendFriendRequest(ava.id)).toBe('accepted');
    expect((await be.listFriends()).map((p) => p.id)).toEqual([ava.id]);

    // Ava blocks Ben.
    await be.switchProfile(ava.id);
    await be.blockPlayer(ben.id);
    expect(await be.listFriends()).toEqual([]);
    expect((await be.listBlocked()).map((p) => p.id)).toEqual([ben.id]);
    expect(await be.sendFriendRequest(ben.id)).toBe('blocked');
    expect((await be.findPlayers('Be'))[0].relation).toBe('blocked');

    // Ben can't reach Ava: his request quietly goes nowhere and she is hidden from his search.
    await be.switchProfile(ben.id);
    expect(await be.sendFriendRequest(ava.id)).toBe('sent');
    expect((await be.listFriendRequests()).outgoing).toEqual([]);
    expect(await be.findPlayers('Av')).toEqual([]);

    // Unblocking lets them be friends again.
    await be.switchProfile(ava.id);
    await be.unblockPlayer(ben.id);
    expect(await be.listBlocked()).toEqual([]);
    expect(await be.sendFriendRequest(ben.id)).toBe('sent');
  });

  it('reporting also blocks, and the same player is only reported once a day', async () => {
    const { be, ben } = await twoPlayers();
    expect(await be.reportPlayer(ben.id, 'bad-words', 'said mean things', 'Server ABCD')).toBe('reported');
    expect((await be.listBlocked()).map((p) => p.id)).toEqual([ben.id]);
    expect(await be.reportPlayer(ben.id, 'bullying')).toBe('already');
    await expect(be.reportPlayer('nobody', 'other')).rejects.toThrow();
  });
});

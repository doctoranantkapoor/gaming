import { afterEach, describe, expect, it } from 'vitest';
import { LocalBackend, MemoryKV } from '../backend/local';
import { DEFAULT_AVATAR } from '../game/avatar';
import { LudoTable } from './ludoTable';
import { OfflineChannel } from './offline';

async function device(name: string, hub: string) {
  const be = new LocalBackend(new MemoryKV(), new MemoryKV(), hub);
  const me = await be.createProfile({ name, avatar: DEFAULT_AVATAR, interests: [] });
  return { be, me };
}

async function until(cond: () => boolean, ms = 6000) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

const tables: LudoTable[] = [];
afterEach(() => tables.splice(0).forEach((t) => t.destroy()));

describe('LudoTable', () => {
  it('two friends sit down, the guest rolls through the host, and computer players fill the table', async () => {
    const hub = `ludo-${Math.random()}`;
    const a = await device('Asha', hub);
    const b = await device('Bilal', hub);
    const host = new LudoTable({ code: 'LUDO', me: a.me, channel: a.be.channel('ludo:LUDO'), host: true, seats: 3, rand: () => 0.99 });
    tables.push(host);
    await host.start();
    const guest = new LudoTable({ code: 'LUDO', me: b.me, channel: b.be.channel('ludo:LUDO') });
    tables.push(guest);
    await guest.start();

    await until(() => guest.getSnapshot().ready && host.getSnapshot().players.length === 2 && guest.getSnapshot().players.length === 2);
    expect(guest.getSnapshot().hostPid).toBe(host.pid);
    expect(guest.getSnapshot().seats).toBe(3);

    host.startGame();
    await until(() => !!guest.getSnapshot().game);
    const g = guest.getSnapshot().game!;
    expect(g.seats.map((s) => s.name)).toEqual(['Asha', 'Bilal', g.seats[2].name]);
    expect(g.seats[2].bot).toBe(true);
    expect(guest.mySeat()).toBe(1);

    // Not Bilal's turn yet: ignored.
    guest.roll();
    await new Promise((r) => setTimeout(r, 100));
    expect(host.getSnapshot().game!.rollN).toBe(0);

    host.roll(); // rand 0.99 → 6
    await until(() => guest.getSnapshot().game!.rollN === 1);
    expect(guest.getSnapshot().game!.dice).toBe(6);
    host.move(0);
    await until(() => guest.getSnapshot().game!.tokens[0][0] === 0);

    guest.sendEmote('👋');
    await until(() => host.getSnapshot().emotes.some((e) => e.pid === guest.pid));
  });

  it('if the host leaves mid-game, the friend takes over and the computer plays the host’s seat', async () => {
    const hub = `ludo-${Math.random()}`;
    const a = await device('Asha', hub);
    const b = await device('Bilal', hub);
    const host = new LudoTable({ code: 'HAND', me: a.me, channel: a.be.channel('ludo:HAND'), host: true, seats: 2 });
    tables.push(host);
    await host.start();
    const guest = new LudoTable({ code: 'HAND', me: b.me, channel: b.be.channel('ludo:HAND') });
    tables.push(guest);
    await guest.start();
    await until(() => guest.getSnapshot().ready && host.getSnapshot().players.length === 2);
    host.startGame();
    await until(() => !!guest.getSnapshot().game);
    host.destroy();
    await until(() => guest.getSnapshot().isHost, 9000);
    await until(() => guest.getSnapshot().game!.seats[0].bot, 2000);
    // The computer now rolls for Asha's seat.
    const before = guest.getSnapshot().game!.seq;
    await until(() => guest.getSnapshot().game!.seq > before, 4000);
  }, 15000);

  it('a solo table against the computer starts right away', async () => {
    const be = new LocalBackend(new MemoryKV(), new MemoryKV(), `solo-${Math.random()}`);
    const me = await be.createProfile({ name: 'Solo', avatar: DEFAULT_AVATAR, interests: [] });
    const t = new LudoTable({ code: 'CPU', me, channel: new OfflineChannel(), solo: true, seats: 2, mode: 'quick' });
    tables.push(t);
    await t.start();
    const s = t.getSnapshot();
    expect(s.isHost).toBe(true);
    expect(s.game?.seats).toHaveLength(2);
    expect(s.game?.seats[0].pid).toBe(t.pid);
    expect(s.game?.tokens[0]).toEqual([0, 0]);
  });

  it('pass & play: two people share one phone, each gets their own turn, and the dice are recorded', async () => {
    const a = await device('Asha', `ludo-${Math.random()}`);
    const t = new LudoTable({
      code: 'CPUPASS',
      me: a.me,
      channel: new OfflineChannel(),
      solo: true,
      seats: 2,
      mode: 'quick',
      local: [{ name: 'Dadi', avatar: DEFAULT_AVATAR }],
    });
    tables.push(t);
    await t.start();
    const g0 = t.getSnapshot().game!;
    expect(g0.seats.map((s) => [s.name, s.bot])).toEqual([
      ['Asha', false],
      ['Dadi', false],
    ]);
    expect(t.controlSeat()).toBe(0);
    // Play until it's Dadi's turn: this phone now controls her seat.
    for (let i = 0; i < 40 && t.getSnapshot().game!.turn === 0; i++) {
      const g = t.getSnapshot().game!;
      if (g.phase === 'roll') t.roll();
      else t.move(g.movable[0]);
      await new Promise((r) => setTimeout(r, 5));
    }
    const g1 = t.getSnapshot().game!;
    expect(g1.turn).toBe(1);
    expect(t.controlSeat()).toBe(1);
    expect(t.mySeat()).toBe(0);
    const before = g1.rollN;
    t.roll();
    await until(() => t.getSnapshot().game!.rollN === before + 1);
    // Every roll is counted for whoever rolled it.
    const g2 = t.getSnapshot().game!;
    const total = g2.rolled!.flat().reduce((x, y) => x + y, 0);
    expect(total).toBe(g2.rollN);
    expect(g2.rolled![1].reduce((x, y) => x + y, 0)).toBeGreaterThan(0);
  });
});

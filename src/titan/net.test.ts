import { describe, expect, it } from 'vitest';
import { randomAvatar } from '../game/avatar';
import { botThink } from './bots';
import { Match } from './sim';
import { MatchNet, rosterEntrants, type Roster, type Wire } from './net';

/** Pretend network: messages arrive after a delay (and a few fast ones get lost). */
class Bus {
  now = 0;
  private q: { at: number; from: string; to: string; m: any }[] = [];
  wires = new Map<string, FakeWire>();
  lose = 0;
  send(from: string, to: string, m: unknown, delay: number, mayLose: boolean) {
    if (mayLose && Math.random() < this.lose) return;
    this.q.push({ at: this.now + delay + Math.random() * 20, from, to, m: JSON.parse(JSON.stringify(m)) });
  }
  deliver() {
    const due = this.q.filter((x) => x.at <= this.now).sort((a, b) => a.at - b.at);
    this.q = this.q.filter((x) => x.at > this.now);
    for (const x of due) this.wires.get(x.to)?.cbs.forEach((cb) => cb(x.from, x.m));
  }
}

class FakeWire implements Wire {
  cbs = new Set<(from: string, m: any) => void>();
  gone = new Set<string>();
  constructor(
    private bus: Bus,
    readonly pid: string,
    public host: string,
    private all: string[],
    private fast = true,
  ) {
    bus.wires.set(pid, this);
  }
  isHost() {
    return this.host === this.pid;
  }
  hostPid() {
    return this.host;
  }
  peers() {
    return this.isHost() ? this.all.filter((p) => p !== this.pid && !this.gone.has(p)) : [this.host];
  }
  here(pid: string) {
    return !this.gone.has(pid);
  }
  direct() {
    return this.fast;
  }
  sendFast(to: string, m: any) {
    this.bus.send(this.pid, to, m, 60, true);
  }
  sendSure(to: string, m: any) {
    this.bus.send(this.pid, to, m, 60, false);
  }
  onMatch(cb: (from: string, m: any) => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
}

function setup(humans: number, team: boolean, fast = true) {
  const bus = new Bus();
  const pids = Array.from({ length: humans }, (_, i) => `p${i}`);
  const roster: Roster = {
    mid: 'm1',
    seed: 4242,
    team,
    humans: pids.map((pid, i) => ({ pid, userId: `u${i}`, name: `Kid${i}`, avatar: randomAvatar('human') })),
    bots: Array.from({ length: 16 - humans }, (_, i) => ({ name: `Bot${i}`, avatar: randomAvatar('human'), bot: true, skill: 0.3 + (i % 5) * 0.1 })),
  };
  const devices = pids.map((pid, i) => {
    const wire = new FakeWire(bus, pid, 'p0', pids, fast);
    const m = new Match({ seed: roster.seed, entrants: rosterEntrants(roster), bot: botThink });
    const net = new MatchNet(wire, roster, m, i, () => bus.now);
    return { wire, m, net, id: i };
  });
  return { bus, devices, roster };
}

function run(s: ReturnType<typeof setup>, seconds: number, each?: (t: number) => void) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    s.bus.now = t * 1000;
    for (const d of s.devices) {
      if (d.wire.gone.has(d.wire.pid)) continue;
      const me = d.m.players[d.id];
      // A pretend kid plays each human (the same brain the computer players use).
      if (me.alive && d.m.phase === 'play') botThink(d.m, me, dt);
      d.m.step(dt);
      d.m.drain();
      d.net.update();
    }
    s.bus.deliver();
    each?.(t);
    if (s.devices.every((d) => d.wire.gone.has(d.wire.pid) || d.m.phase === 'over')) break;
  }
}

describe('Titans online', () => {
  it('three phones play a whole match together and agree on the result', () => {
    const s = setup(3, false);
    s.bus.lose = 0.05;
    let worst = 0;
    let checks = 0;
    run(s, 420, (t) => {
      // Now and then: does a friend's phone show the computer players about where the host has them?
      if (Math.round(t * 60) % 120 !== 0) return;
      const [host, friend] = s.devices;
      if (host.m.phase !== 'play') return;
      for (const b of host.m.players) {
        if (!b.bot || !b.alive || b.mode !== 'walk') continue;
        const c = friend.m.players[b.id];
        if (!c.alive) continue;
        worst = Math.max(worst, Math.hypot(b.x - c.x, b.z - c.z));
        checks++;
      }
    });
    const [host, ...friends] = s.devices;
    expect(host.m.phase).toBe('over');
    for (const f of friends) {
      expect(f.m.phase).toBe('over');
      expect(f.m.winner).toBe(host.m.winner);
      // Everyone agrees who finished where.
      for (const p of host.m.players) expect(f.m.players[p.id].place, `${p.name}`).toBe(p.place);
    }
    const places = host.m.players.map((p) => p.place).sort((a, b) => a - b);
    expect(places).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(checks).toBeGreaterThan(20);
    // Shown a moment in the past: a few metres at most.
    expect(worst).toBeLessThan(8);
  }, 120_000);

  it('a squad wins together, and a friend whose phone dies is knocked out', () => {
    const s = setup(3, true, false);
    run(s, 30);
    // Friend 2's phone goes away.
    s.devices[2].wire.gone.add('p2');
    s.devices[0].wire.gone.add('p2');
    s.devices[1].wire.gone.add('p2');
    run(s, 400);
    const [host, f1] = s.devices;
    expect(host.m.players[2].alive).toBe(false);
    expect(host.m.phase).toBe('over');
    expect(f1.m.phase).toBe('over');
    expect(f1.m.winner).toBe(host.m.winner);
    const w = host.m.players[host.m.winner];
    if (w.team === 0) for (const p of host.m.players) if (p.team === 0) expect(p.place).toBe(1);
  }, 120_000);
});

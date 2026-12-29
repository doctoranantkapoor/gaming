import { describe, expect, it } from 'vitest';
import { randomAvatar } from '../game/avatar';
import { botThink } from './bots';
import { Match } from './sim';
import { MatchNet, Puppets, pack, rosterEntrants, type Roster, type Wire } from './net';

/**
 * Pretend network. Each phone has its own delay to the others (far-away friends have more); a
 * message takes the sender's delay plus the receiver's, plus some wobble. Direct fast messages can
 * get lost or arrive out of order; everything else arrives in order (like the server's connection).
 */
class Bus {
  now = 0;
  private q: { at: number; from: string; to: string; m: any }[] = [];
  wires = new Map<string, FakeWire>();
  lose = 0;
  jitter = 20;
  lag = new Map<string, number>();
  private last = new Map<string, number>();
  send(from: string, to: string, m: unknown, mayLose: boolean, ordered: boolean) {
    if (mayLose && Math.random() < this.lose) return;
    let at = this.now + (this.lag.get(from) ?? 30) + (this.lag.get(to) ?? 30) + Math.random() * this.jitter;
    if (ordered) {
      const k = `${from}>${to}`;
      at = Math.max(at, this.last.get(k) ?? 0);
      this.last.set(k, at);
    }
    this.q.push({ at, from, to, m: JSON.parse(JSON.stringify(m)) });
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
    this.bus.send(this.pid, to, m, this.fast, !this.fast);
  }
  sendSure(to: string, m: any) {
    this.bus.send(this.pid, to, m, false, true);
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
    run(s, 650, (t) => {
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
    run(s, 620);
    const [host, f1] = s.devices;
    expect(host.m.players[2].alive).toBe(false);
    expect(host.m.phase).toBe('over');
    expect(f1.m.phase).toBe('over');
    expect(f1.m.winner).toBe(host.m.winner);
    const w = host.m.players[host.m.winner];
    if (w.team === 0) for (const p of host.m.players) if (p.team === 0) expect(p.place).toBe(1);
  }, 120_000);

  // Friends far apart: India ↔ Russia is about 150–250 ms each way through the internet; through the
  // realtime server (in Tokyo) a message goes phone → server → phone.
  it.each([
    ['UP ↔ MP, through the server', { p0: 75, p1: 90 }, false, 0, 60],
    ['India ↔ Russia, through the server', { p0: 90, p1: 190 }, false, 0, 120],
    ['India ↔ Russia, direct, losing 8% of updates', { p0: 90, p1: 190 }, true, 0.08, 150],
    ['India, Russia and Japan, through the server, very shaky network', { p0: 150, p1: 300, p2: 250 }, false, 0, 300],
  ] as const)('far-away friends: %s', (_name, lag, fast, lose, jitter) => {
    const humans = Object.keys(lag).length;
    const s = setup(humans, false, fast);
    for (const [pid, ms] of Object.entries(lag)) s.bus.lag.set(pid, ms);
    s.bus.lose = lose;
    s.bus.jitter = jitter;
    const gaps: number[] = [];
    // Count the damage far friends deal to players the host runs, as sent and as the host gets it.
    const [h0, ...fs] = s.devices;
    let claimed = 0;
    let applied = 0;
    for (const f of fs) {
      const hurt = f.m.hurt.bind(f.m);
      f.m.hurt = (q, dmg, by, ...rest) => {
        if (by === f.id && q.alive && h0.m.owned[q.id] && !f.m.mates(by, q.id)) claimed += dmg;
        hurt(q, dmg, by, ...rest);
      };
    }
    const apply = h0.m.apply.bind(h0.m);
    h0.m.apply = (e) => {
      if (e.k === 'hit' && e.by !== 0 && h0.m.owned[e.p]) applied += e.dmg;
      apply(e);
    };
    run(s, 650, (t) => {
      if (Math.round(t * 60) % 60 !== 0) return;
      const [host, friend] = s.devices;
      if (host.m.phase !== 'play') return;
      // How far from where they really are (on the host) does the far friend see each computer player?
      for (const b of host.m.players) {
        const c = friend.m.players[b.id];
        if (b.bot && b.alive && c.alive && b.mode === 'walk') gaps.push(Math.hypot(b.x - c.x, b.z - c.z));
      }
    });
    const [host, ...friends] = s.devices;
    expect(host.m.phase).toBe('over');
    for (const f of friends) {
      expect(f.m.phase).toBe('over');
      expect(f.m.winner).toBe(host.m.winner);
      for (const p of host.m.players) expect(f.m.players[p.id].place).toBe(p.place);
    }
    // The far friends' shots count: every hit they land reaches the host (a few may still be on
    // the way when the match ends).
    const friendDamage = friends.reduce((sum, f) => sum + f.m.players[f.id].damage, 0);
    expect(applied).toBeGreaterThanOrEqual(claimed * 0.9 - 40);
    expect(applied).toBeLessThanOrEqual(claimed + 1);
    gaps.sort((a, b) => a - b);
    const median = gaps[gaps.length >> 1];
    expect(median).toBeLessThan(6);
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TITAN_NET_REPORT)
      console.log(`${_name}: shown ${median.toFixed(1)} m behind (worst ${gaps[gaps.length - 1].toFixed(1)} m), friends dealt ${Math.round(friendDamage)} damage (${Math.round(applied)}/${Math.round(claimed)} arrived), match ${host.m.time.toFixed(0)} s`);
  }, 120_000);
});

describe('Titans online: driving', () => {
  it("a friend's hands on the wheel reach the host, which steers that Titan", () => {
    const ents = [0, 1].map((i) => ({ name: `P${i}`, avatar: randomAvatar('human'), bot: false }));
    const friend = new Match({ seed: 77, entrants: ents });
    const host = new Match({ seed: 77, entrants: ents });
    host.owned[1] = false;
    while (friend.phase === 'pick') {
      friend.step(1 / 60);
      host.step(1 / 60);
    }
    const ti = friend.titans.findIndex((t) => !t.deck.kind.king);
    const p = friend.players[1];
    const h = friend.helmWorld(ti);
    Object.assign(p, { mode: 'walk', on: ti, x: h.x, z: h.z, y: friend.support(h.x, h.z).h });
    p.cmd = { ...p.cmd, helm: true };
    friend.step(1 / 60);
    p.cmd = { ...p.cmd, helm: false, mx: 1, mz: 0 };
    friend.step(1 / 60);
    expect(p.drive).toBe(ti);
    const pup = new Puppets();
    pup.push(1, host.time - 0.1, pack(friend, p));
    pup.push(1, host.time, pack(friend, p));
    pup.apply(host, () => 0);
    expect(host.players[1].drive).toBe(ti);
    expect(host.players[1].steerX).toBeCloseTo(1);
    host.step(1 / 60);
    expect(host.titans[ti].drive).not.toBeNull();
  });

  it("a friend on a jet ski: the others see them riding it, and the ski goes where they go", () => {
    const ents = [0, 1].map((i) => ({ name: `P${i}`, avatar: randomAvatar('human'), bot: false }));
    const friend = new Match({ seed: 78, entrants: ents });
    const host = new Match({ seed: 78, entrants: ents });
    host.owned[1] = false;
    while (friend.phase === 'pick') {
      friend.step(1 / 60);
      host.step(1 / 60);
    }
    const p = friend.players[1];
    const k = friend.skis[0];
    Object.assign(p, { mode: 'swim', on: -1, x: k.x + 1, z: k.z, y: -0.6 });
    p.cmd = { ...p.cmd, helm: true };
    friend.step(1 / 60);
    p.cmd = { ...p.cmd, helm: false, mx: Math.sin(k.yaw), mz: Math.cos(k.yaw) };
    const pup = new Puppets();
    for (let i = 0; i < 90; i++) {
      friend.step(1 / 60);
      host.step(1 / 60);
      if (i % 4 === 0) pup.push(1, host.time, pack(friend, p));
      pup.apply(host, () => 0.05);
    }
    expect(p.mode).toBe('ride');
    expect(host.players[1].mode).toBe('ride');
    expect(host.players[1].ski).toBe(0);
    expect(host.skis[0].rider).toBe(1);
    expect(Math.hypot(host.skis[0].x - p.x, host.skis[0].z - p.z)).toBeLessThan(3);
    // They hop off: the ski is free again on the host too.
    p.cmd = { ...p.cmd, helm: true };
    friend.step(1 / 60);
    p.cmd = { ...p.cmd, helm: false };
    for (let i = 0; i < 12; i++) {
      friend.step(1 / 60);
      host.step(1 / 60);
      if (i % 4 === 0) pup.push(1, host.time, pack(friend, p));
      pup.apply(host, () => 0);
    }
    expect(host.players[1].ski).toBe(-1);
    expect(host.skis[0].rider).toBe(-1);
  });
});

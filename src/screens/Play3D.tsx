import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { lavaHeight, onHill, padUnder, punchHits, safeSpot, spawnAt, spawnBody, stepBody, knockback, touching, type Body } from '../game/engine';
import { feel, getSettings, tilt } from '../game/fx';
import { InputState, toWorld } from '../game/input';
import { setHeartbeatHandler, sfx, startMusic, stopMusic, thunder } from '../game/sfx';
import { ANSWER_COLORS, MODE_INFO, MOOD_INFO, PAD_LETTERS, STORY_BEAT_MS, cellCoords } from '../game/types';
import { FollowCamera, WorldView } from '../three/world';
import { backend } from '../app';
import { EMOTES, MAX_HP, type RoomClient, type RoomSnapshot } from '../net/room';
import { AvatarIcon } from '../ui/common';

const STEP = 1 / 60;
const POS_HZ = 12;

interface Banner {
  id: number;
  text: string;
  tone: 'good' | 'bad' | 'info' | 'big';
}

function fmt(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function Play3D({ client, snap, onExit, exitLabel = 'Leave' }: { client: RoomClient; snap: RoomSnapshot; onExit: () => void; exitLabel?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef(new InputState());
  const [hud, setHud] = useState({ t: 0, countdown: 0, story: -1, storyT: 0, myPad: null as string | null, me: null as Body | null });
  const [banners, setBanners] = useState<Banner[]>([]);
  const [flash, setFlash] = useState(0);
  const [touchUI] = useState(() => matchMedia('(pointer: coarse)').matches);
  const banner = (text: string, tone: Banner['tone'] = 'info') => {
    const id = Math.random();
    setBanners((b) => [...b.slice(-2), { id, text, tone }]);
    setTimeout(() => setBanners((b) => b.filter((x) => x.id !== id)), tone === 'big' ? 1600 : 1300);
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const input = inputRef.current;
    input.attach();
    const world = new WorldView(canvas, getSettings().quality);
    const cam = new FollowCamera();
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let body: Body | null = null;
    let roundId = '';
    let respawnCell: { x: number; y: number; z: number } | null = null;
    let finishedSent = false;
    let deadUntil = 0;
    let frozenUntil = 0;
    let slowUntil = 0;
    let lastPos = 0;
    let lastHillTick = 0;
    let outSeen = false;
    let lastTagTry = 0;
    let lastPad: string | null = null;
    let lastPadSent = 0;
    let lastCountdownBeep = -1;
    const pendingCoins = new Map<number, number>();
    const focus = new THREE.Vector3();
    const remoteSpeed = new Map<string, { x: number; z: number }>();

    world.onLightning = () => {
      thunder();
      feel.thunder();
      setFlash((f) => f + 1);
      if (getSettings().shake) world.shake(0.25);
    };

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      world.resize(r.width, r.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // Camera: drag (or pointer lock) to look around, wheel to zoom.
    let dragging: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 0 && !touchUI && document.pointerLockElement !== canvas) {
        canvas.requestPointerLock?.()?.catch?.(() => {});
      }
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas) {
        cam.yaw -= e.movementX * 0.0035;
        cam.pitch += e.movementY * 0.003;
        return;
      }
      if (!dragging || dragging.id !== e.pointerId) return;
      cam.yaw -= (e.clientX - dragging.x) * 0.006;
      cam.pitch += (e.clientY - dragging.y) * 0.005;
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (dragging?.id === e.pointerId) dragging = null;
    };
    const onWheel = (e: WheelEvent) => {
      cam.dist += e.deltaY * 0.01;
      e.preventDefault();
    };
    canvas.addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let perks = new Set<string>();
    const tuning = () => {
      const g = client.round!.game;
      const w = world.currentWind();
      return { speed: g.speed * (perks.has('speed') ? 1.2 : 1), jump: g.jump * (perks.has('jump') ? 1.25 : 1), gravity: g.gravity, windX: w.x, windZ: w.z };
    };

    const myPid = client.pid;
    const respawn = () => {
      const level = client.level!;
      if (client.round?.out?.includes(myPid)) {
        body = null;
        return;
      }
      body = respawnCell ? spawnAt(level, respawnCell) : spawnBody(level, client.round!.spawnOf[myPid] ?? 0);
      // Never respawn under rising lava: pop up on the nearest dry ground instead.
      const r = client.round!;
      if (r.game.rules?.lava) {
        const ly = lavaHeight(level, Math.max(0, Date.now() - r.startLocal - r.countdownMs) / r.durationMs);
        if (body.y < ly + 0.3) {
          const spot = safeSpot(level, ly + 0.6, body);
          if (spot) body = spawnAt(level, spot);
        }
      }
      cam.yaw = body.yaw;
    };

    const startRound = () => {
      const r = client.round!;
      roundId = r.id;
      world.setGame(r.game);
      perks = new Set();
      if (r.game.passes?.length && !r.game.builtin)
        void backend
          .myPasses(r.game.id)
          .then((owned) => {
            perks = new Set(r.game.passes!.filter((p) => owned.includes(p.id)).map((p) => p.perk));
            if (perks.size) banner(`💎 Pass active: ${[...perks].join(', ')}`, 'good');
          })
          .catch(() => {});
      for (const id of [...world.characters.keys()]) world.removeCharacter(id);
      respawnCell = null;
      finishedSent = false;
      outSeen = false;
      deadUntil = frozenUntil = 0;
      pendingCoins.clear();
      body = null;
      if (r.participants.includes(myPid)) respawn();
      const mood = r.game.mood;
      if (getSettings().music) startMusic(mood === 'suspense' ? 'suspense' : r.game.mode === 'battle' || r.game.mode === 'race' || mood === 'epic' ? 'intense' : 'calm');
      setHeartbeatHandler(mood === 'suspense' ? () => feel.heartbeat() : null);
    };

    const offEvents = client.onGameEvent((e) => {
      const r = client.round;
      if (!r) return;
      const shake = (n: number) => getSettings().shake && world.shake(n);
      const posOf = (pid: string) => {
        if (pid === myPid && body) return new THREE.Vector3(body.x, body.y + 1, body.z);
        const rem = client.remotes.get(pid);
        return rem ? new THREE.Vector3(rem.dx, rem.dy + 1, rem.dz) : null;
      };
      switch (e.type) {
        case 'coin': {
          pendingCoins.delete(e.idx);
          const [x, y, z] = cellCoords(r.game, e.idx);
          world.particles.burst(x + 0.5, y + 0.5, z + 0.5, '#ffd43b', 26, 5, 0.7, 6);
          if (e.pid === myPid) {
            sfx.coin();
            feel.coin();
          }
          break;
        }
        case 'finish':
          if (e.pid === myPid) {
            const place = r.finished.findIndex((f) => f.pid === myPid) + 1;
            banner(place === 1 ? '🏆 1st place!' : `Finished #${place}!`, 'big');
            sfx.win();
            feel.win();
          } else banner(`${r.roster[e.pid]?.name ?? 'Someone'} finished!`);
          break;
        case 'tag':
          if (e.to === myPid) {
            frozenUntil = performance.now() + 1200;
            banner("You're IT! 🫵", 'bad');
            sfx.tag();
            feel.hit();
            shake(0.3);
          } else if (e.from === myPid) {
            banner('Tagged! Run!', 'good');
            sfx.tag();
          }
          {
            const p = posOf(e.to);
            if (p) world.particles.burst(p.x, p.y, p.z, '#ff2d55', 30, 6, 0.6, 4);
          }
          break;
        case 'hit': {
          const p = posOf(e.to);
          if (p) world.particles.burst(p.x, p.y + 0.2, p.z, '#ffffff', 18, 7, 0.35, 2);
          world.characters.get(e.to)?.hurt();
          if (e.to === myPid && body) {
            knockback(body, e.dx, e.dz, e.hp <= 0 ? 1.6 : 1);
            sfx.hit();
            feel.hit();
            shake(0.35);
          } else if (e.from === myPid) {
            sfx.hit();
            shake(0.12);
          }
          break;
        }
        case 'ko': {
          const p = posOf(e.pid);
          if (p) {
            world.particles.burst(p.x, p.y, p.z, '#ff6b2c', 70, 11, 1, 8);
            world.particles.burst(p.x, p.y, p.z, '#ffe066', 40, 7, 0.8, 4);
          }
          slowUntil = performance.now() + 700;
          if (e.pid === myPid) {
            banner('💥 K.O.!', 'bad');
            sfx.ko();
            feel.ko();
            shake(0.8);
            deadUntil = performance.now() + 1400;
          } else if (e.by === myPid) {
            banner('💥 K.O.! +1', 'big');
            sfx.ko();
            feel.punch();
            shake(0.4);
          }
          break;
        }
        case 'life':
          if (e.pid === myPid) {
            if (e.out) {
              banner('💀 You’re out! Watching the others…', 'bad');
              outSeen = true;
              body = null;
            } else banner(`❤ ${e.lives} ${e.lives === 1 ? 'life' : 'lives'} left`, 'bad');
          } else if (e.out) banner(`${r.roster[e.pid]?.name ?? 'Someone'} is out!`);
          break;
        case 'question':
          sfx.countdown();
          feel.tick();
          break;
        case 'reveal': {
          const right = e.right.includes(myPid);
          if (r.participants.includes(myPid)) {
            banner(right ? '✅ Correct!' : '❌ Not quite', right ? 'good' : 'bad');
            if (right) {
              sfx.correct();
              if (body) world.particles.burst(body.x, body.y + 1.5, body.z, '#7CFF6B', 60, 8, 1, 8);
            } else sfx.wrong();
            feel.tick();
          }
          break;
        }
        case 'emote':
          world.characters.get(e.pid)?.emote(e.emote);
          sfx.pop();
          break;
        case 'end':
          stopMusic();
          break;
        case 'start':
          startRound();
          break;
      }
    });

    // Number keys 1-8 pop a quick reaction.
    const onEmoteKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const m = /^Digit([1-8])$/.exec(ev.code);
      if (m && !ev.repeat) client.sendEmote(EMOTES[Number(m[1]) - 1]);
    };
    addEventListener('keydown', onEmoteKey);
    const offEmoteKey = () => removeEventListener('keydown', onEmoteKey);

    if (client.round) startRound();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const r = client.round;
      if (!r || !client.level) return;
      if (r.id !== roundId) startRound();
      let dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (now < slowUntil) dt *= 0.35; // slow-motion KO
      const level = client.level;
      const wallNow = Date.now();
      const elapsed = wallNow - r.startLocal - r.countdownMs;
      const counting = elapsed < 0;
      const playing = !counting && client.getSnapshot().status === 'playing';
      if (counting && -elapsed <= 3000) {
        const n = Math.ceil(-elapsed / 1000);
        if (n !== lastCountdownBeep) {
          lastCountdownBeep = n;
          sfx.countdown();
          feel.tick();
        }
      } else if (!counting && lastCountdownBeep !== 0) {
        lastCountdownBeep = 0;
        sfx.go();
        feel.pad();
        banner('GO!', 'big');
      }

      // Look around with the controller's right stick and phone tilt.
      const c = input.current();
      cam.yaw -= input.look.x * dt * 2.6;
      cam.pitch += input.look.y * dt * 1.8;
      const t = tilt();

      // Physics at a fixed rate.
      if (body && playing && now > deadUntil) {
        acc += dt;
        while (acc >= STEP) {
          acc -= STEP;
          const frozen = performance.now() < frozenUntil;
          const dir = toWorld(c, cam.yaw);
          const events = stepBody(body, frozen ? { mx: 0, mz: 0, jump: false, attack: false } : { ...dir, jump: c.jump, attack: c.attack }, level, tuning(), STEP);
          for (const ev of events) {
            switch (ev.type) {
              case 'coin':
                if (r.coinsTaken[ev.idx] === undefined && (pendingCoins.get(ev.idx) ?? 0) < performance.now()) {
                  pendingCoins.set(ev.idx, performance.now() + 800);
                  client.request('coin', { idx: ev.idx });
                }
                break;
              case 'checkpoint': {
                const [x, y, z] = cellCoords(r.game, ev.idx);
                if (!respawnCell || respawnCell.x !== x || respawnCell.y !== y || respawnCell.z !== z) {
                  respawnCell = { x, y, z };
                  world.activateCheckpoint(ev.idx);
                  sfx.checkpoint();
                  feel.coin();
                  banner('Checkpoint!', 'good');
                }
                break;
              }
              case 'kill':
              case 'fell':
                world.particles.burst(body.x, body.y + 0.8, body.z, '#ff3b5c', 40, 6, 0.7, 6);
                if (r.game.mode === 'battle' || r.game.rules?.lives || r.game.rules?.pvp) client.request('died', {});
                if (r.game.mode !== 'battle') {
                  sfx.hurt();
                  feel.kill();
                  if (getSettings().shake) world.shake(0.3);
                }
                respawn();
                break;
              case 'flag':
                if (r.game.mode === 'race' && !finishedSent) {
                  finishedSent = true;
                  client.request('finish', { ms: elapsed });
                  world.particles.burst(body.x, body.y + 2, body.z, '#ffe066', 80, 10, 1.4, 6);
                  world.particles.burst(body.x, body.y + 2, body.z, '#4dd0ff', 60, 9, 1.4, 6);
                }
                break;
              case 'pad':
                sfx.spring();
                feel.pad();
                world.particles.burst(body.x, body.y, body.z, '#39ff88', 30, 6, 0.6, 3);
                break;
              case 'jump':
                sfx.jump();
                feel.jump();
                break;
              case 'land':
                world.particles.burst(body.x, body.y + 0.05, body.z, '#d8d8d8', Math.min(30, Math.round(ev.speed)), 3, 0.4, 2, 0.15);
                sfx.land();
                feel.land(ev.speed);
                if (getSettings().shake && ev.speed > 14) world.shake(ev.speed / 80);
                break;
              case 'attack':
                if (r.game.mode === 'battle' || r.game.rules?.pvp) {
                  sfx.punch();
                  feel.punch();
                  for (const [pid, rem] of client.remotes) {
                    if (!r.participants.includes(pid)) continue;
                    if (punchHits(body, { x: rem.dx, y: rem.dy, z: rem.dz })) client.request('hit', { to: pid, dx: rem.dx - body.x, dz: rem.dz - body.z });
                  }
                }
                break;
            }
          }
          if (!body) break;
        }
        // Rising lava.
        if (body && r.game.rules?.lava) {
          const ly = lavaHeight(level, Math.max(0, elapsed) / r.durationMs);
          if (body.y < ly - 0.2) {
            world.particles.burst(body.x, body.y + 0.6, body.z, '#ff7b00', 50, 7, 0.8, 5);
            sfx.hurt();
            feel.kill();
            if (getSettings().shake) world.shake(0.35);
            client.request('died', {});
            respawn();
          }
        }
        if (body && r.game.mode === 'hill' && onHill(level, body) && now - lastHillTick > 500) {
          lastHillTick = now;
          client.request('hilltick', {});
          world.particles.burst(body.x, body.y + 0.1, body.z, '#ffd24a', 4, 2, 0.5, -1, 0.6);
        }
        if (body) {
          if (r.game.mode === 'tag' && r.itPid === myPid && performance.now() > frozenUntil && now - lastTagTry > 250) {
            for (const [pid, rem] of client.remotes) {
              if (pid !== myPid && touching(body, { x: rem.dx, y: rem.dy, z: rem.dz })) {
                lastTagTry = now;
                client.request('tag', { to: pid });
                break;
              }
            }
          }
          if (r.game.mode === 'quiz' && r.qPhase === 'ask') {
            const pad = padUnder(level, body);
            if (pad !== lastPad || now - lastPadSent > 1000) {
              lastPad = pad;
              lastPadSent = now;
              client.request('answer', { letter: pad });
            }
          } else lastPad = null;
          if (now - lastPos > 1000 / POS_HZ) {
            lastPos = now;
            client.sendPos(body, perks.has('glow'));
          }
        }
      } else if (body && counting) {
        acc = 0;
        if (now - lastPos > 300) {
          lastPos = now;
          client.sendPos(body);
        }
      }

      // Computer players (only the host runs them).
      client.stepBots(dt, body && now > deadUntil ? body : null, world.currentWind());

      // Characters.
      client.updateRemotes(dt);
      world.setCoinsTaken(r.coinsTaken);
      world.setLava(r.game.rules?.lava ? lavaHeight(level, Math.max(0, elapsed) / r.durationMs) : null);
      if (!body && !outSeen && r.participants.includes(myPid) && r.out?.includes(myPid)) outSeen = true;
      const time = world.clock;
      const seen = new Set<string>();
      const battle = r.game.mode === 'battle' || !!r.game.rules?.pvp;
      if (body) {
        seen.add(myPid);
        const me = r.roster[myPid] ?? { name: 'You', avatar: snap.me.avatar };
        world.ensureCharacter(myPid, me.avatar, me.name, true, !!(me as { plus?: boolean }).plus).update(
          {
            x: body.x,
            y: body.y,
            z: body.z,
            yaw: body.yaw,
            speed: Math.hypot(body.vx, body.vz),
            onGround: body.onGround,
            attacking: body.attackTime > 0,
            stunned: body.stun > 0,
            ghost: now < deadUntil || (r.game.mode === 'race' && finishedSent),
            isIt: r.itPid === myPid,
            hp: battle ? r.hp[myPid] ?? MAX_HP : undefined,
            frozen: performance.now() < frozenUntil,
            glow: perks.has('glow'),
          },
          dt,
          time,
        );
      }
      for (const [pid, rem] of client.remotes) {
        const who = r.roster[pid];
        if (!who) continue;
        seen.add(pid);
        const prev = remoteSpeed.get(pid) ?? { x: rem.dx, z: rem.dz };
        const sp = Math.hypot(rem.dx - prev.x, rem.dz - prev.z) / Math.max(dt, 1e-3);
        remoteSpeed.set(pid, { x: rem.dx, z: rem.dz });
        world.ensureCharacter(pid, who.avatar, who.name, false, !!who.plus).update(
          {
            x: rem.dx,
            y: rem.dy,
            z: rem.dz,
            yaw: rem.dyaw,
            speed: Math.min(8, sp),
            onGround: Math.abs(rem.vy) < 0.5,
            attacking: rem.attack,
            stunned: rem.stun,
            isIt: r.itPid === pid,
            hp: battle ? r.hp[pid] ?? MAX_HP : undefined,
            ghost: r.game.mode === 'race' && r.finished.some((f) => f.pid === pid),
            glow: rem.glow,
          },
          dt,
          time,
        );
      }
      for (const id of [...world.characters.keys()]) if (!seen.has(id)) world.removeCharacter(id);

      // Camera: cinematic orbit during the countdown and for spectators.
      if (counting || !body) {
        const g = r.game;
        const ang = time * 0.25;
        const radius = Math.max(g.w, g.d) * 0.75;
        const center = body && counting ? new THREE.Vector3(body.x, body.y, body.z) : new THREE.Vector3(g.w / 2, 2, g.d / 2);
        const k = counting ? Math.max(0, -elapsed / r.countdownMs) : 1;
        world.camera.position.set(center.x + Math.cos(ang) * radius * (0.3 + 0.7 * k), center.y + 4 + 10 * k, center.z + Math.sin(ang) * radius * (0.3 + 0.7 * k));
        world.camera.lookAt(center.x, center.y + 1, center.z);
        if (body) {
          cam.yaw = Math.atan2(body.x - world.camera.position.x, body.z - world.camera.position.z);
          cam.pitch = 0.38;
        }
        focus.copy(center);
      } else {
        focus.set(body.x, body.y, body.z);
        const baseYaw = cam.yaw;
        const basePitch = cam.pitch;
        cam.yaw = baseYaw - t.x * 0.9;
        cam.pitch = basePitch + t.y * 0.6;
        cam.update(world.camera, focus, level, dt);
        cam.yaw = baseYaw;
        cam.pitch = basePitch;
      }
      world.update(dt, focus);
      world.render();
    };
    raf = requestAnimationFrame(frame);

    const hudTimer = setInterval(() => {
      const r = client.round;
      if (!r) return;
      const elapsed = Date.now() - r.startLocal - r.countdownMs;
      const sinceStart = Date.now() - r.startLocal;
      setHud({
        t: elapsed,
        countdown: elapsed < 0 && -elapsed <= 3000 ? Math.ceil(-elapsed / 1000) : 0,
        story: sinceStart < r.storyMs ? Math.floor(sinceStart / STORY_BEAT_MS) : -1,
        storyT: sinceStart % STORY_BEAT_MS,
        myPad: lastPad,
        me: body,
      });
    }, 100);

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(hudTimer);
      offEvents();
      offEmoteKey();
      input.detach();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      canvas.removeEventListener('wheel', onWheel);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      stopMusic();
      setHeartbeatHandler(null);
      world.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  const r = snap.round;
  if (!r) return null;
  const g = r.game;
  const mode = MODE_INFO[g.mode];
  const isPlayer = r.participants.includes(client.pid);
  const remaining = g.mode === 'quiz' ? null : r.durationMs - Math.max(0, hud.t);

  // Scoreboard
  const rows = r.participants.map((pid) => {
    const who = r.roster[pid];
    let value = '';
    let key = 0;
    if (g.mode === 'race') {
      const i = r.finished.findIndex((f) => f.pid === pid);
      value = i >= 0 ? `#${i + 1} · ${(r.finished[i].ms / 1000).toFixed(1)}s` : 'running…';
      key = i >= 0 ? i : 99;
    } else if (g.mode === 'coins') {
      value = `🪙 ${r.coins[pid] ?? 0}`;
      key = -(r.coins[pid] ?? 0);
    } else if (g.mode === 'tag') {
      value = r.itPid === pid ? '🫵 IT' : '';
      key = r.itPid === pid ? -1 : 0;
    } else if (g.mode === 'hill') {
      const ms = r.hillMs?.[pid] ?? 0;
      value = `👑 ${(ms / 1000).toFixed(0)}s`;
      key = -ms;
    } else if (g.mode === 'survival') {
      value = r.out?.includes(pid) ? '💀 out' : '🙂 alive';
      key = r.out?.includes(pid) ? 1 : 0;
    } else {
      value = `${g.mode === 'battle' ? '💥' : '✅'} ${r.scores[pid] ?? 0}`;
      key = -(r.scores[pid] ?? 0);
    }
    if (g.rules?.lives && !r.out?.includes(pid)) value += ` ${'❤'.repeat(Math.min(5, r.lives?.[pid] ?? g.rules.lives))}`;
    if (g.mode === 'coins' && g.rules?.coinTarget) value += ` / ${g.rules.coinTarget}`;
    return { pid, who, value, key };
  });
  rows.sort((a, b) => a.key - b.key);

  const q = g.mode === 'quiz' && r.qIndex >= 0 ? g.questions[r.qIndex] : null;
  const qLeft = q && r.qPhase === 'ask' ? g.questionTime * 1000 - (Date.now() - r.qPhaseLocal) : 0;

  return (
    <div className="play" ref={wrapRef}>
      <canvas ref={canvasRef} className="play-canvas" />
      {flash > 0 && <div key={flash} className="lightning" />}
      <div className="hud-top">
        <div className="hud-pill">
          {mode.icon} {g.title}
        </div>
        {remaining !== null && hud.countdown === 0 && <div className={`hud-timer ${remaining < 10000 ? 'urgent' : ''}`}>{fmt(remaining)}</div>}
        <button className="hud-btn" onClick={onExit}>
          {exitLabel}
        </button>
      </div>
      <div className="scoreboard">
        {rows.slice(0, 8).map((row) => (
          <div key={row.pid} className={`score-row ${row.pid === client.pid ? 'me' : ''}`}>
            {row.who && <AvatarIcon avatar={row.who.avatar} size={26} />}
            <span className="score-name">{row.who?.name}</span>
            <span className="score-val">{row.value}</span>
          </div>
        ))}
      </div>
      {q && (
        <div className="quiz-card">
          <div className="quiz-q">
            <span className="quiz-num">
              Q{r.qIndex + 1}/{g.questions.length}
            </span>
            {q.q}
          </div>
          <div className="quiz-answers">
            {q.answers.map((a, i) => {
              const L = PAD_LETTERS[i];
              const reveal = r.qPhase === 'reveal' && r.lastReveal?.index === r.qIndex;
              const correct = reveal && r.lastReveal!.correct === L;
              return (
                <div
                  key={L}
                  className={`quiz-ans ${hud.myPad === L ? 'mine' : ''} ${reveal ? (correct ? 'correct' : 'dim') : ''}`}
                  style={{ background: ANSWER_COLORS[L] }}
                >
                  <b>{L}</b> {a}
                </div>
              );
            })}
          </div>
          {r.qPhase === 'ask' && <div className="quiz-bar" style={{ width: `${Math.max(0, (qLeft / (g.questionTime * 1000)) * 100)}%` }} />}
          {r.qPhase === 'ask' && <div className="quiz-hint">Stand on the pad with the right answer!</div>}
        </div>
      )}
      {hud.story >= 0 && g.story[hud.story] && (
        <div className={`story ${g.mood}`}>
          <div className="letterbox top" />
          <div className="letterbox bottom" />
          <div className="story-box" key={hud.story}>
            <div className="story-speaker">{g.story[hud.story].speaker}</div>
            <div className="story-text">{g.story[hud.story].text.slice(0, Math.ceil((hud.storyT / 1600) * g.story[hud.story].text.length))}</div>
            <div className="story-mood">
              {MOOD_INFO[g.mood].icon} {MOOD_INFO[g.mood].name} · {hud.story + 1}/{Math.min(g.story.length, 6)}
            </div>
          </div>
        </div>
      )}
      {hud.countdown > 0 && (
        <div className="countdown" key={hud.countdown}>
          {hud.countdown}
        </div>
      )}
      <div className="banners">
        {banners.map((b) => (
          <div key={b.id} className={`banner ${b.tone}`}>
            {b.text}
          </div>
        ))}
      </div>
      {!isPlayer && <div className="spectate">👀 Spectating — you’ll join the next round</div>}
      {hud.countdown > 0 && hud.story < 0 && <div className="mode-intro">{mode.blurb}</div>}
      {r.out?.includes(client.pid) && <div className="spectate">💀 You’re out — watching until the round ends</div>}
      {isPlayer && <EmotePicker client={client} touch={touchUI} />}
      {touchUI && isPlayer && !r.out?.includes(client.pid) && <TouchControls input={inputRef.current} battle={g.mode === 'battle' || !!g.rules?.pvp} />}
      {!touchUI && hud.countdown > 0 && (
        <div className="keys-hint">WASD / arrows move · Space jump · {g.mode === 'battle' || g.rules?.pvp ? 'F punch · ' : ''}mouse to look · 1-8 emotes · 🎮 controller supported</div>
      )}
    </div>
  );
}

function EmotePicker({ client, touch }: { client: RoomClient; touch: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`emote-wrap ${touch ? 'touch' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      {open && (
        <div className="emote-grid" role="menu">
          {EMOTES.map((e, i) => (
            <button
              key={e}
              role="menuitem"
              className="emote-opt"
              title={touch ? undefined : `Key ${i + 1}`}
              onClick={() => {
                client.sendEmote(e);
                setOpen(false);
              }}
            >
              {e}
              {!touch && <span className="emote-key">{i + 1}</span>}
            </button>
          ))}
        </div>
      )}
      <button className={`emote-btn ${open ? 'on' : ''}`} aria-label="Emotes" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        😀
      </button>
    </div>
  );
}

function TouchControls({ input, battle }: { input: InputState; battle: boolean }) {
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const base = useRef<{ x: number; y: number; id: number } | null>(null);
  const R = 50;
  return (
    <>
      <div
        className="stick-zone"
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          base.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          setKnob({ x: 0, y: 0 });
        }}
        onPointerMove={(e) => {
          const b = base.current;
          if (!b || b.id !== e.pointerId) return;
          let dx = e.clientX - b.x;
          let dy = e.clientY - b.y;
          const len = Math.hypot(dx, dy);
          if (len > R) {
            dx = (dx / len) * R;
            dy = (dy / len) * R;
          }
          input.touch.x = dx / R;
          input.touch.y = -dy / R;
          setKnob({ x: dx, y: dy });
        }}
        onPointerUp={() => {
          base.current = null;
          input.touch.x = input.touch.y = 0;
          setKnob(null);
        }}
        onPointerCancel={() => {
          base.current = null;
          input.touch.x = input.touch.y = 0;
          setKnob(null);
        }}
      >
        <div className="stick-base" style={base.current ? { left: base.current.x - 60, top: base.current.y - 60, position: 'fixed' } : undefined}>
          <div className="stick-knob" style={{ transform: `translate(${knob?.x ?? 0}px, ${knob?.y ?? 0}px)` }} />
        </div>
      </div>
      <div className="action-btns">
        {battle && (
          <button
            className="act punch"
            onPointerDown={() => (input.touch.attack = true)}
            onPointerUp={() => (input.touch.attack = false)}
            onPointerCancel={() => (input.touch.attack = false)}
          >
            👊
          </button>
        )}
        <button
          className="act jump"
          onPointerDown={() => (input.touch.jump = true)}
          onPointerUp={() => (input.touch.jump = false)}
          onPointerCancel={() => (input.touch.jump = false)}
        >
          ⤒
        </button>
      </div>
    </>
  );
}

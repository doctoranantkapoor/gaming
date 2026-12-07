/**
 * Table Tennis: drag your bat at the bottom of the table to hit the ball back. Hit it with the edge
 * of the bat to angle it, and swing sideways to add spin. First to 7 points (win by 2) wins.
 */
import { circle, clamp, gauss, label, lerp, onPointer, rand, rrect, setupCanvas, shadow, startLoop, timers, type SportCtx, type SportDef } from './core';
import { sportMeta } from './list';

const T = { l: 40, r: 320, top: 40, bot: 520 };
const NET = (T.top + T.bot) / 2;
const BAT_R = 24;
const BALL_R = 5.5;
const TARGET = 7;

/** Is the match over? First to 7, but you must be 2 points ahead. */
export function ttOver(a: number, b: number): boolean {
  return (a >= TARGET || b >= TARGET) && Math.abs(a - b) >= 2;
}

function run(ctx: SportCtx): () => void {
  const { canvas, W, H, level, sides, sfx } = ctx;
  const g = setupCanvas(canvas, W, H);
  const t = timers();
  const score: [number, number] = [0, 0];
  const me = { x: 180, y: 500, vx: 0, tx: 180, ty: 500 };
  const bot = { x: 180, y: 60, aimX: 180 };
  const ball = { x: 180, y: 300, vx: 0, vy: 0, h: 0, from: 0 as 0 | 1, travel: 0, startY: 0 };
  let phase: 'serve' | 'rally' | 'point' | 'done' = 'serve';
  let server: 0 | 1 = 0;
  let served = 0;
  let flash = '';
  let rally = 0;
  const hard = level === 'hard';
  const botSpeed = hard ? 400 : 250;
  const botErr = hard ? 10 : 24;

  const hud = () => {
    let status = '';
    if (phase === 'serve') status = server === 0 ? 'Your serve — get ready…' : `${sides[1].name} serves…`;
    else if (phase === 'rally') status = rally > 6 ? `What a rally! ${rally} hits` : 'Drag your bat to hit the ball back';
    else status = flash;
    ctx.hud({ status, sub: `First to ${TARGET} · win by 2`, scores: [String(score[0]), String(score[1])], turn: phase === 'done' ? null : server });
  };

  const send = (from: 0 | 1, x: number, vx: number, speed: number) => {
    ball.from = from;
    ball.x = x;
    ball.vy = from === 0 ? -speed : speed;
    // Keep it on the table at the far end.
    const travel = from === 0 ? ball.y - T.top - 8 : T.bot - 8 - ball.y;
    const time = Math.max(0.2, travel / speed);
    ball.vx = clamp(vx, (T.l + 12 - ball.x) / time, (T.r - 12 - ball.x) / time);
    ball.startY = ball.y;
    ball.travel = Math.abs(travel);
  };

  const serve = () => {
    phase = 'serve';
    rally = 0;
    ball.h = 0;
    ball.vx = 0;
    ball.vy = 0;
    if (server === 0) {
      ball.x = me.x;
      ball.y = me.y - 26;
    } else {
      ball.x = bot.x;
      ball.y = bot.y + 26;
    }
    hud();
    t.after(1.1, () => {
      if (phase !== 'serve') return;
      phase = 'rally';
      sfx.tick();
      if (server === 0) send(0, me.x, rand(-60, 60), 300);
      else send(1, bot.x, rand(-80, 80), 280);
      hud();
    });
  };

  const point = (to: 0 | 1, why: string) => {
    score[to]++;
    phase = 'point';
    flash = to === 0 ? `Your point! ${why}` : `${sides[1].name}’s point — ${why}`;
    to === 0 ? sfx.cheer() : sfx.wrong();
    hud();
    if (ttOver(score[0], score[1])) {
      t.after(1, () => {
        phase = 'done';
        hud();
        const w = score[0] > score[1] ? 0 : 1;
        ctx.end({ scores: [score[0], score[1]], winner: w, line: `${score[0]} – ${score[1]}` });
      });
      return;
    }
    served++;
    if (served % 2 === 0 || (score[0] >= TARGET - 1 && score[1] >= TARGET - 1)) server = server === 0 ? 1 : 0;
    t.after(1.2, serve);
  };

  const stopInput = onPointer(canvas, W, {
    down: (p) => {
      me.tx = clamp(p.x, 20, W - 20);
      me.ty = clamp(p.y - 30, NET + 50, H - 18);
    },
    move: (p) => {
      me.tx = clamp(p.x, 20, W - 20);
      me.ty = clamp(p.y - 30, NET + 50, H - 18);
    },
  });

  const stopLoop = startLoop((dt) => {
    // Your bat follows your finger quickly (or the computer plays for you in test mode).
    if (ctx.auto && phase === 'rally' && ball.vy > 0) {
      const time = (me.y - ball.y) / ball.vy;
      me.tx = clamp(ball.x + ball.vx * time + gauss(3), 20, W - 20);
    }
    const px = me.x;
    me.x = lerp(me.x, me.tx, Math.min(1, dt * 22));
    me.y = lerp(me.y, me.ty, Math.min(1, dt * 22));
    me.vx = (me.x - px) / Math.max(dt, 0.001);
    // Computer bat: move towards where the ball will arrive.
    if (phase === 'rally' && ball.vy < 0) {
      const time = (ball.y - bot.y) / -ball.vy;
      let tx = ball.x + ball.vx * time;
      if (tx < T.l) tx = 2 * T.l - tx;
      if (tx > T.r) tx = 2 * T.r - tx;
      if (Math.abs(bot.aimX - tx) > botErr * 1.5 || Math.random() < dt * 3) bot.aimX = tx + gauss(botErr);
    } else if (phase !== 'serve') bot.aimX = lerp(bot.aimX, 180, dt * 1.5);
    const d = bot.aimX - bot.x;
    bot.x += clamp(d, -botSpeed * dt, botSpeed * dt);
    if (phase === 'serve' && server === 1) ball.x = bot.x;
    if (phase === 'serve' && server === 0) {
      ball.x = me.x;
      ball.y = me.y - 26;
    }

    if (phase === 'rally') {
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        ball.x += ball.vx * h;
        ball.y += ball.vy * h;
        if (ball.x < T.l + 4 || ball.x > T.r - 4) {
          ball.vx = -ball.vx * 0.8;
          ball.x = clamp(ball.x, T.l + 4, T.r - 4);
        }
        // Your bat.
        if (ball.vy > 0 && Math.abs(ball.y - me.y) < BAT_R && Math.abs(ball.x - me.x) < BAT_R + BALL_R) {
          const off = (ball.x - me.x) / BAT_R;
          const speed = clamp(Math.abs(ball.vy) * 1.05 + 10, 300, hard ? 600 : 520);
          ball.y = me.y - BAT_R;
          send(0, ball.x, off * 220 + me.vx * 0.25, speed);
          rally++;
          sfx.tick();
          hud();
        }
        // Computer bat.
        if (ball.vy < 0 && Math.abs(ball.y - bot.y) < BAT_R && Math.abs(ball.x - bot.x) < BAT_R + BALL_R) {
          const aimAway = me.x < 180 ? 1 : -1;
          const speed = clamp(Math.abs(ball.vy) * 1.04 + 8, 280, hard ? 580 : 440);
          ball.y = bot.y + BAT_R;
          send(1, ball.x, (hard ? aimAway * rand(60, 200) : rand(-140, 140)) + gauss(30), speed);
          rally++;
          sfx.tick();
        }
        if (ball.y > H + 10) return point(1, 'you missed it');
        if (ball.y < -10) return point(0, 'they missed it');
      }
      // Height of the bounce (just for the look): one bounce on each side of the net.
      const u = clamp(Math.abs(ball.y - ball.startY) / ball.travel, 0, 1);
      ball.h = Math.abs(Math.sin(u * Math.PI * 2)) * 14;
    }
    draw();
  });

  function bat(x: number, y: number, col: string, flip: boolean) {
    shadow(g, x + 3, y + 5, BAT_R, BAT_R * 0.8, 0.3);
    g.fillStyle = '#a16207';
    rrect(g, x - 4, flip ? y - BAT_R - 16 : y + BAT_R - 4, 8, 20, 3);
    g.fill();
    circle(g, x, y, BAT_R, '#111');
    circle(g, x, y, BAT_R - 3, col);
  }

  function draw() {
    g.fillStyle = '#0b1324';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#16233f';
    for (let i = 0; i < 12; i++) g.fillRect(0, i * 48, W, 24);
    shadow(g, 182, (T.top + T.bot) / 2 + 8, 150, 250, 0.35);
    rrect(g, T.l, T.top, T.r - T.l, T.bot - T.top, 6);
    const tb = g.createLinearGradient(0, T.top, 0, T.bot);
    tb.addColorStop(0, '#1d4ed8');
    tb.addColorStop(1, '#1e40af');
    g.fillStyle = tb;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.strokeRect(T.l + 2, T.top + 2, T.r - T.l - 4, T.bot - T.top - 4);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(180, T.top);
    g.lineTo(180, T.bot);
    g.stroke();
    // Net.
    g.fillStyle = '#e5e7eb';
    g.fillRect(T.l - 10, NET - 3, T.r - T.l + 20, 6);
    g.fillStyle = '#111827';
    g.fillRect(T.l - 14, NET - 6, 6, 12);
    g.fillRect(T.r + 8, NET - 6, 6, 12);
    bat(bot.x, bot.y, '#dc2626', true);
    // Ball and its shadow.
    if (phase !== 'done') {
      shadow(g, ball.x + 2, ball.y + 3, BALL_R, BALL_R * 0.6, 0.35);
      circle(g, ball.x, ball.y - ball.h, BALL_R + ball.h * 0.08, '#fff7ed');
      circle(g, ball.x - 1.5, ball.y - ball.h - 1.5, 1.6, '#fff');
    }
    bat(me.x, me.y, '#111827', false);
    circle(g, me.x, me.y, BAT_R - 3, '#2563eb');
    if (phase === 'point') label(g, flash.startsWith('Your') ? 'POINT!' : 'MISSED', W / 2, NET, 30, flash.startsWith('Your') ? '#ffd43b' : '#fff');
    if (phase === 'serve' && score[0] + score[1] === 0) label(g, 'Drag here to move your bat', W / 2, H - 70, 14, '#fff');
  }

  serve();
  return () => {
    stopLoop();
    stopInput();
    t.clear();
  };
}

export const tabletennis: SportDef = {
  ...sportMeta('tabletennis')!,
  how: [
    '🏓 Your bat is at the bottom. Drag anywhere on your side to move it.',
    '↔️ Hit the ball with the edge of your bat to angle it, and swing sideways for extra spin.',
    '🎯 If the other player misses the ball, you win a point.',
    '🏆 First to 7 points wins — but you must be 2 points ahead.',
  ],
  aspect: 1.55,
  run,
};

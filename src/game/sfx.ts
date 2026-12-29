/** Tiny synthesized sound effects (no audio files needed). */

let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('pf:muted') === '1';
  } catch {
    return false;
  }
})();

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('pf:muted', m ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.06, slide = 0, delay = 0) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

/** A short burst of filtered noise (crowd, stumps, bat on ball). */
function burst(dur: number, vol = 0.08, freq = 1200, q = 0.7, delay = 0, attack = 0.01) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

export const sfx = {
  /** Bat meets ball. */
  bat: () => {
    burst(0.08, 0.25, 2500, 1.5);
    tone(520, 0.07, 'triangle', 0.08, -200);
  },
  /** The crowd goes wild (bigger for a six). */
  cheer: (big = false) => {
    burst(big ? 2.2 : 1.4, big ? 0.16 : 0.1, 1100, 0.5, 0.05, 0.25);
    burst(big ? 2 : 1.2, big ? 0.07 : 0.05, 2600, 0.8, 0.1, 0.3);
  },
  /** Stumps knocked over. */
  wicket: () => {
    burst(0.15, 0.2, 1800, 2);
    tone(300, 0.5, 'sawtooth', 0.05, -200, 0.12);
  },
  /** Ball whooshing past. */
  whoosh: () => burst(0.25, 0.05, 700, 0.6, 0, 0.08),
  coin: () => {
    tone(988, 0.07, 'square', 0.05);
    tone(1319, 0.12, 'square', 0.05, 0, 0.07);
  },
  jump: () => tone(330, 0.12, 'square', 0.035, 330),
  spring: () => tone(220, 0.3, 'triangle', 0.08, 900),
  hurt: () => tone(200, 0.25, 'sawtooth', 0.06, -150),
  punch: () => tone(140, 0.08, 'triangle', 0.09, -60),
  hit: () => tone(90, 0.14, 'square', 0.08, -40),
  tick: () => tone(660, 0.06, 'square', 0.04),
  go: () => tone(990, 0.25, 'square', 0.05),
  tag: () => {
    tone(520, 0.1, 'square', 0.06);
    tone(390, 0.18, 'square', 0.06, 0, 0.1);
  },
  correct: () => {
    tone(660, 0.1, 'square', 0.05);
    tone(880, 0.1, 'square', 0.05, 0, 0.1);
    tone(1320, 0.2, 'square', 0.05, 0, 0.2);
  },
  wrong: () => tone(220, 0.35, 'sawtooth', 0.05, -80),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.05, 0, i * 0.12)),
  pop: () => tone(600, 0.05, 'sine', 0.05, 200),
  land: () => tone(120, 0.08, 'triangle', 0.07, -40),
  checkpoint: () => [784, 988, 1175].forEach((f, i) => tone(f, 0.12, 'triangle', 0.05, 0, i * 0.08)),
  ko: () => {
    tone(300, 0.5, 'sawtooth', 0.08, -260);
    tone(80, 0.6, 'square', 0.06, -30, 0.05);
  },
  countdown: () => tone(440, 0.15, 'square', 0.05),
  dice: () => [0, 0.05, 0.1, 0.16, 0.23].forEach((d, i) => tone(180 + i * 40, 0.04, 'triangle', 0.07, -60, d)),
  step: () => tone(520, 0.04, 'sine', 0.04, 120),
  capture: () => {
    tone(700, 0.12, 'square', 0.06, -400);
    tone(160, 0.3, 'sawtooth', 0.05, -80, 0.1);
  },
  levelUp: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.14, 'triangle', 0.06, 0, i * 0.07)),
  /** Blasters: a punchy pop for each kind (vol lower for far-away shots). */
  shoot: (kind: string, vol = 1) => {
    const v = Math.max(0.05, Math.min(1, vol));
    switch (kind) {
      case 'zapper':
        tone(1200, 0.08, 'square', 0.045 * v, -800);
        burst(0.05, 0.12 * v, 3200, 1.2);
        break;
      case 'buzz':
        tone(900, 0.05, 'square', 0.035 * v, -500);
        burst(0.04, 0.1 * v, 2600, 1);
        break;
      case 'storm':
        tone(700, 0.07, 'sawtooth', 0.04 * v, -450);
        burst(0.07, 0.16 * v, 1800, 0.9);
        break;
      case 'thunder':
        burst(0.22, 0.28 * v, 700, 0.6);
        tone(120, 0.2, 'square', 0.07 * v, -60);
        break;
      case 'sky':
        burst(0.3, 0.3 * v, 1100, 0.5);
        tone(1800, 0.35, 'sine', 0.05 * v, -1500);
        break;
      case 'boom':
        burst(0.35, 0.16 * v, 500, 0.5, 0, 0.05);
        tone(200, 0.4, 'sawtooth', 0.04 * v, 300);
        break;
    }
  },
  /** A big explosion. */
  explode: (vol = 1) => {
    const v = Math.max(0.05, Math.min(1, vol));
    burst(0.9, 0.4 * v, 220, 0.4, 0, 0.02);
    burst(0.5, 0.2 * v, 900, 0.5);
    tone(70, 0.8, 'square', 0.08 * v, -30);
  },
  /** You hit someone (higher ding for a head shot). */
  hitMark: (head = false) => {
    tone(head ? 1760 : 1320, 0.06, 'square', 0.04);
    if (head) tone(2350, 0.1, 'sine', 0.05, 0, 0.04);
  },
  shieldBreak: () => {
    burst(0.25, 0.14, 4000, 2);
    tone(1500, 0.25, 'triangle', 0.05, -1100);
  },
  reload: () => {
    tone(400, 0.04, 'square', 0.04, 0);
    tone(260, 0.05, 'square', 0.04, 0, 0.18);
    tone(700, 0.05, 'square', 0.04, 0, 0.5);
  },
  splash: () => burst(0.6, 0.18, 900, 0.4, 0, 0.03),
  cannon: () => {
    burst(0.6, 0.35, 300, 0.5);
    tone(90, 0.5, 'square', 0.07, 200);
  },
  warn: () => [0, 0.35, 0.7].forEach((d) => tone(880, 0.22, 'square', 0.05, -300, d)),
  rumble: () => burst(2, 0.22, 90, 0.4, 0, 0.4),
  heal: () => [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'sine', 0.05, 0, i * 0.09)),
};

/* Background music: a small procedural beat so rounds feel intense. */
let musicTimer: ReturnType<typeof setInterval> | null = null;
let step = 0;
const BASS = [55, 55, 65.4, 49, 55, 55, 73.4, 65.4];
export type MusicStyle = 'calm' | 'intense' | 'suspense';
export function startMusic(style: MusicStyle | boolean = 'calm') {
  stopMusic();
  const a = audio();
  if (!a) return;
  if (style === 'suspense') return startSuspense(a);
  const intense = style === true || style === 'intense';
  const bpm = intense ? 132 : 112;
  const stepDur = 60 / bpm / 2;
  let next = a.currentTime + 0.05;
  step = 0;
  musicTimer = setInterval(() => {
    const c = audio();
    if (!c) return;
    while (next < c.currentTime + 0.25) {
      const s = step % 16;
      if (s % 4 === 0) kick(c, next);
      if (s % 2 === 1) hat(c, next, intense ? 0.02 : 0.012);
      if (s % 8 === 4) snare(c, next);
      if (s % 2 === 0) bass(c, next, BASS[(step >> 1) % BASS.length] * (intense ? 2 : 1), stepDur * 1.8);
      next += stepDur;
      step++;
    }
  }, 100);
}
export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (drone) {
    try {
      drone.stop();
    } catch {
      /* already stopped */
    }
    drone = null;
  }
}

/** Suspense: a low drone plus a slow heartbeat. onBeat lets the game vibrate in time. */
let drone: OscillatorNode | null = null;
export let onHeartbeat: (() => void) | null = null;
export function setHeartbeatHandler(fn: (() => void) | null) {
  onHeartbeat = fn;
}
function startSuspense(a: AudioContext) {
  const o = a.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = 43.65;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 160;
  const g = a.createGain();
  g.gain.value = 0.035;
  o.connect(f).connect(g).connect(a.destination);
  o.start();
  drone = o;
  let next = a.currentTime + 0.1;
  let beat = 0;
  musicTimer = setInterval(() => {
    const c = audio();
    if (!c) return;
    while (next < c.currentTime + 0.3) {
      kick(c, next);
      kick(c, next + 0.22);
      if (beat % 4 === 3) bass(c, next + 0.5, 92.5, 1.4);
      const delay = Math.max(0, (next - c.currentTime) * 1000);
      setTimeout(() => onHeartbeat?.(), delay);
      next += 1.05;
      beat++;
    }
  }, 100);
}
function env(c: AudioContext, t: number, vol: number, dur: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(c.destination);
  return g;
}
function kick(c: AudioContext, t: number) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
  o.connect(env(c, t, 0.12, 0.2));
  o.start(t);
  o.stop(t + 0.22);
}
function noise(c: AudioContext) {
  const b = c.createBuffer(1, c.sampleRate * 0.2, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = b;
  return s;
}
function hat(c: AudioContext, t: number, vol: number) {
  const s = noise(c);
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 7000;
  s.connect(f).connect(env(c, t, vol, 0.05));
  s.start(t);
  s.stop(t + 0.06);
}
function snare(c: AudioContext, t: number) {
  const s = noise(c);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  s.connect(f).connect(env(c, t, 0.06, 0.15));
  s.start(t);
  s.stop(t + 0.16);
}
function bass(c: AudioContext, t: number, freq: number, dur: number) {
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(freq, t);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(200, t + dur);
  o.connect(f).connect(env(c, t, 0.05, dur));
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function thunder() {
  const a = audio();
  if (!a) return;
  const s = noise(a);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 300;
  const t = a.currentTime + 0.3;
  s.loop = true;
  s.connect(f).connect(env(a, t, 0.25, 1.6));
  s.start(t);
  s.stop(t + 1.7);
}

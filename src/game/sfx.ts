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

export const sfx = {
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
};

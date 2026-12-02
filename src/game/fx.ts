/** "4D" feedback: phone vibration, controller rumble, tilt-to-look. Plus player settings. */

export interface Settings {
  haptics: boolean;
  shake: boolean;
  tilt: boolean;
  quality: 'high' | 'low';
  music: boolean;
}

const KEY = 'pf:settings';
const isPhone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
let settings: Settings = { haptics: true, shake: true, tilt: false, quality: isPhone ? 'low' : 'high', music: true };
try {
  settings = { ...settings, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
} catch {
  /* defaults */
}
const listeners = new Set<() => void>();

export function getSettings() {
  return settings;
}
export function setSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}
export function onSettings(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** strength 0..1, ms duration */
export function rumble(strength: number, ms: number) {
  if (!settings.haptics) return;
  try {
    navigator.vibrate?.(Math.round(ms * Math.min(1, 0.3 + strength)));
  } catch {
    /* not supported */
  }
  try {
    for (const pad of navigator.getGamepads?.() ?? []) {
      const act = (pad as Gamepad & { vibrationActuator?: { playEffect: (t: string, p: object) => Promise<unknown> } })?.vibrationActuator;
      act?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: Math.min(1, strength + 0.2) }).catch(() => {});
    }
  } catch {
    /* no gamepad */
  }
}

export const feel = {
  jump: () => rumble(0.1, 15),
  land: (speed: number) => rumble(Math.min(1, speed / 25), 40),
  coin: () => rumble(0.2, 25),
  pad: () => rumble(0.6, 90),
  hit: () => rumble(0.9, 140),
  punch: () => rumble(0.35, 40),
  ko: () => rumble(1, 350),
  kill: () => rumble(0.8, 200),
  thunder: () => rumble(0.7, 500),
  win: () => rumble(0.5, 250),
  tick: () => rumble(0.15, 20),
  heartbeat: () => {
    rumble(0.45, 60);
    setTimeout(() => rumble(0.3, 50), 220);
  },
};

/* Tilt to look around: device orientation nudges the camera. */
let tiltBase: { b: number; g: number } | null = null;
let tiltNow = { x: 0, y: 0 };
function onOrient(e: DeviceOrientationEvent) {
  if (e.beta == null || e.gamma == null) return;
  if (!tiltBase) tiltBase = { b: e.beta, g: e.gamma };
  tiltNow = { x: (e.gamma - tiltBase.g) / 45, y: (e.beta - tiltBase.b) / 45 };
}

export async function enableTilt(): Promise<boolean> {
  try {
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false;
    tiltBase = null;
    addEventListener('deviceorientation', onOrient);
    return true;
  } catch {
    return false;
  }
}

export function disableTilt() {
  removeEventListener('deviceorientation', onOrient);
  tiltNow = { x: 0, y: 0 };
}

export function tilt() {
  return settings.tilt ? tiltNow : { x: 0, y: 0 };
}

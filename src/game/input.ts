/** Keyboard + touch controls. fwd/side are relative to the camera; the game turns them into world directions. */
export interface Controls {
  fwd: number; // -1..1, forward positive
  side: number; // -1..1, right positive
  jump: boolean;
  attack: boolean;
}

const MAP: Record<string, string> = {
  ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r',
  Space: 'jump', KeyF: 'attack', KeyJ: 'attack', KeyE: 'attack',
};

export class InputState {
  private keys = new Set<string>();
  touch = { x: 0, y: 0, jump: false, attack: false };
  private down = (e: KeyboardEvent) => this.key(e, true);
  private up = (e: KeyboardEvent) => this.key(e, false);
  private blur = () => this.keys.clear();

  attach() {
    addEventListener('keydown', this.down);
    addEventListener('keyup', this.up);
    addEventListener('blur', this.blur);
  }
  detach() {
    removeEventListener('keydown', this.down);
    removeEventListener('keyup', this.up);
    removeEventListener('blur', this.blur);
  }
  private key(e: KeyboardEvent, on: boolean) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const k = MAP[e.code];
    if (!k) return;
    e.preventDefault();
    if (on) this.keys.add(k);
    else this.keys.delete(k);
  }
  /** Right stick of a game controller (PS5/Xbox), for turning the camera. */
  look = { x: 0, y: 0 };
  hasPad = false;

  current(): Controls {
    const k = this.keys;
    let kf = (k.has('f') ? 1 : 0) - (k.has('b') ? 1 : 0);
    let ks = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0);
    let jump = k.has('jump') || this.touch.jump;
    let attack = k.has('attack') || this.touch.attack;
    this.look = { x: 0, y: 0 };
    this.hasPad = false;
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    for (const pad of (typeof navigator !== 'undefined' && navigator.getGamepads?.()) || []) {
      if (!pad) continue;
      this.hasPad = true;
      ks += dz(pad.axes[0] ?? 0);
      kf -= dz(pad.axes[1] ?? 0);
      this.look.x += dz(pad.axes[2] ?? 0);
      this.look.y += dz(pad.axes[3] ?? 0);
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      if (b(12)) kf += 1;
      if (b(13)) kf -= 1;
      if (b(14)) ks -= 1;
      if (b(15)) ks += 1;
      jump ||= b(0) || b(3); // Cross / A, Triangle / Y
      attack ||= b(2) || b(1) || b(5) || b(7); // Square / X, Circle / B, R1, R2
    }
    return {
      fwd: Math.max(-1, Math.min(1, kf + this.touch.y)),
      side: Math.max(-1, Math.min(1, ks + this.touch.x)),
      jump,
      attack,
    };
  }
}

/** Camera yaw 0 looks along +z. */
export function toWorld(c: Controls, camYaw: number): { mx: number; mz: number } {
  const s = Math.sin(camYaw);
  const co = Math.cos(camYaw);
  return { mx: s * c.fwd - co * c.side, mz: co * c.fwd + s * c.side };
}

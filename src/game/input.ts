import { NO_INPUT, type Input } from './engine';

const KEYS: Record<string, keyof Input> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'jump',
  KeyK: 'jump',
  KeyF: 'attack',
  KeyJ: 'attack',
  KeyX: 'attack',
};

/**
 * Collects keyboard and on-screen (touch) input into one Input.
 * Touch controls write into `touch`; the game reads `current()`.
 */
export class InputState {
  private keys: Input = { ...NO_INPUT };
  touch: Input = { ...NO_INPUT };
  private onDown = (e: KeyboardEvent) => this.handle(e, true);
  private onUp = (e: KeyboardEvent) => this.handle(e, false);
  private onBlur = () => {
    this.keys = { ...NO_INPUT };
  };

  attach() {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach() {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private handle(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = KEYS[e.code];
    if (!k) return;
    e.preventDefault();
    this.keys[k] = down;
  }

  current(): Input {
    const k = this.keys;
    const t = this.touch;
    return {
      left: k.left || t.left,
      right: k.right || t.right,
      up: k.up || t.up,
      down: k.down || t.down,
      jump: k.jump || t.jump,
      attack: k.attack || t.attack,
    };
  }
}

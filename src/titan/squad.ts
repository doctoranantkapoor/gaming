import { nav } from '../app';
import { shortCode } from '../backend/local';

/** Squads made on this device (you're their host). */
export const madeSquads = new Set<string>();

/** Make a new squad and open it (you host it). */
export function newSquad() {
  const c = shortCode(5);
  madeSquads.add(c);
  nav(`/titans/${c}`);
}

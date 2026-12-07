/** Classics: chess, checkers and the other timeless games, on the shared game shelf. */
import type { Profile } from '../backend/types';
import { CLASSICS } from '../game/classics';
import { CLASSIC_LIST } from '../game/classics/list';
import { ShelfHub, ShelfPlay, type Shelf } from './GameShelf';

const SHELF: Shelf = {
  hub: '/classics',
  play: '/classic',
  title: 'Classics',
  icon: '🎲',
  prefix: 'classic',
  mode: 'classic',
  list: CLASSIC_LIST,
  defs: CLASSICS,
  key: 'pf:classics',
  count: `${CLASSIC_LIST.length} games · play the computer or a friend`,
  back: '← Classics',
  more: 'More classics',
};

/** /classics and /classics/<id> */
export default function Classics({ id }: { id?: string; me: Profile }) {
  return <ShelfHub shelf={SHELF} id={id} />;
}

/** /classic/<id> */
export function ClassicPlay({ id, me }: { id: string; me: Profile }) {
  return <ShelfPlay shelf={SHELF} id={id} me={me} />;
}

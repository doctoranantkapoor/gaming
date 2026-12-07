/** Sports: every sport game, on the shared game shelf. */
import { nav } from '../app';
import type { Profile } from '../backend/types';
import { SPORTS } from '../game/sports';
import { SPORT_LIST } from '../game/sports/list';
import { ShelfHub, ShelfPlay, type Shelf } from './GameShelf';

const SHELF: Shelf = {
  hub: '/sports',
  play: '/sport',
  title: 'Sports',
  icon: '🏟️',
  prefix: 'sport',
  mode: 'sports',
  list: SPORT_LIST,
  defs: SPORTS,
  key: 'pf:sports',
  count: `${SPORT_LIST.length + 1} sports · play the computer or a friend`,
  back: '← Sports',
  more: 'More sports',
  extra: (
    <button className="sport-tile" style={{ ['--a' as string]: '#0ea5e9', ['--b' as string]: '#1e3a8a' }} onClick={() => nav('/cricket')}>
      <span className="sport-tile-icon">🏏</span>
      <b>Cricket</b>
      <span className="small">Super Over · daily challenge</span>
    </button>
  ),
};

/** /sports and /sports/<id> */
export default function Sports({ id }: { id?: string; me: Profile }) {
  return <ShelfHub shelf={SHELF} id={id} />;
}

/** /sport/<id> */
export function SportPlay({ id, me }: { id: string; me: Profile }) {
  return <ShelfPlay shelf={SHELF} id={id} me={me} />;
}

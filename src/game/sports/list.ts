/** The sports in the Sports hub (just names and looks; the games themselves load when opened). */
export interface SportMeta {
  id: string;
  name: string;
  icon: string;
  colors: [string, string];
  tagline: string;
  /** Two people can take turns on one device. */
  friend: boolean;
}

export const SPORT_LIST: SportMeta[] = [
  { id: 'penalty', name: 'Penalty Shootout', icon: '⚽', colors: ['#16a34a', '#064e3b'], tagline: 'Shoot, then save — 5 kicks each', friend: false },
  { id: 'basketball', name: 'Basketball', icon: '🏀', colors: ['#f97316', '#7c2d12'], tagline: 'Pull back and sink the shot', friend: true },
  { id: 'archery', name: 'Archery', icon: '🏹', colors: ['#eab308', '#991b1b'], tagline: 'Steady aim, watch the wind', friend: true },
  { id: 'darts', name: 'Darts', icon: '🎯', colors: ['#dc2626', '#14532d'], tagline: 'Go for treble 20', friend: true },
  { id: 'bowling', name: 'Bowling', icon: '🎳', colors: ['#7c3aed', '#1e3a8a'], tagline: 'Roll it, curve it, strike!', friend: true },
  { id: 'tabletennis', name: 'Table Tennis', icon: '🏓', colors: ['#2563eb', '#0f172a'], tagline: 'Fast rallies, first to 7', friend: false },
  { id: 'golf', name: 'Mini Golf', icon: '⛳', colors: ['#22c55e', '#0e7490'], tagline: '6 fun holes, fewest shots wins', friend: true },
  { id: 'kabaddi', name: 'Kabaddi', icon: '🤼', colors: ['#ea580c', '#7f1d1d'], tagline: 'Raid, touch and race back', friend: false },
];

export const sportMeta = (id: string) => SPORT_LIST.find((s) => s.id === id);

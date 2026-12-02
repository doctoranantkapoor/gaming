import { WorldBuilder } from './builtins';
import { buildLevel, validateGame } from './engine';
import { explore, reachabilityWarnings } from './solver';
import {
  WORLD_D, WORLD_H, WORLD_W, defaultRules,
  inCategory,
  type CategoryId, type GameDef, type GameMode, type Mood, type Question, type Rules, type StoryBeat, type ThemeId, type Weather,
} from './types';

/**
 * "Describe your game": turns a sentence like
 *   "a scary maze where you collect 10 gems before the lava rises"
 * into a complete, playable game (world + rules + story + quiz questions).
 * Works offline with no AI; every world is checked to be beatable.
 */

type Layout = 'obby' | 'maze' | 'tower' | 'arena' | 'islands' | 'city' | 'forest' | 'quizfield';

export interface Plan {
  mode: GameMode;
  layout: Layout;
  theme: ThemeId;
  weather: Weather;
  mood: Mood;
  dayNight: boolean;
  rules: Rules;
  count: number;
  thing: string;
  subject: string;
  floating: boolean;
}

const has = (t: string, ...words: string[]) => words.some((w) => new RegExp(`\\b${w}`, 'i').test(t));

export function planFromText(text: string, fallback: GameMode = 'race'): Plan {
  const t = ` ${text.toLowerCase()} `;
  let mode: GameMode = fallback;
  if (has(t, 'quiz', 'question', 'school', 'test', 'exam', 'learn', 'math', 'maths', 'science', 'spelling', 'geography', 'capital', 'homework', 'revision', 'trivia')) mode = 'quiz';
  else if (has(t, 'king of the hill', 'hill', 'capture', 'hold the')) mode = 'hill';
  else if (has(t, 'last one', 'last man', 'survive', 'survival', 'floor is lava', 'disaster', 'elimination') && !has(t, 'collect', 'coin', 'gem')) mode = 'survival';
  else if (has(t, 'fight', 'battle', 'punch', 'boxing', 'brawl', 'war', 'pvp', 'combat', 'ninja', 'karate', 'wrestl', 'smash')) mode = 'battle';
  else if (has(t, 'tag', 'chase', 'catch', 'it ', 'zombie', 'hide and seek', 'seek')) mode = 'tag';
  else if (has(t, 'coin', 'gold', 'treasure', 'collect', 'gem', 'diamond', 'candy', 'candies', 'star', 'crystal', 'fruit', 'egg')) mode = 'coins';

  let layout: Layout = { race: 'obby', coins: 'islands', tag: 'city', battle: 'arena', quiz: 'quizfield', hill: 'arena', survival: 'islands' }[mode] as Layout;
  if (has(t, 'maze', 'labyrinth')) layout = 'maze';
  else if (has(t, 'tower', 'climb', 'skyscraper')) layout = 'tower';
  else if (has(t, 'forest', 'jungle', 'woods', 'tree')) layout = 'forest';
  else if (has(t, 'city', 'town', 'street', 'roof', 'building')) layout = 'city';
  else if (has(t, 'island', 'sky', 'cloud', 'float')) layout = mode === 'race' ? 'obby' : 'islands';
  else if (has(t, 'arena', 'ring', 'stadium', 'colosseum')) layout = 'arena';
  else if (has(t, 'obby', 'parkour', 'obstacle')) layout = 'obby';
  if (mode === 'quiz') layout = 'quizfield';

  let theme: ThemeId = 'day';
  if (has(t, 'space', 'night', 'dark', 'scary', 'spooky', 'horror', 'haunted', 'ghost', 'moon', 'star')) theme = 'night';
  if (has(t, 'volcano', 'lava', 'fire', 'hell', 'dragon')) theme = 'lava';
  if (has(t, 'snow', 'ice', 'winter', 'christmas', 'frozen', 'arctic', 'penguin')) theme = 'snow';
  if (has(t, 'candy', 'sweet', 'cute', 'pink', 'unicorn', 'cake', 'rainbow')) theme = 'candy';
  if (has(t, 'sunset', 'beach', 'desert', 'pirate', 'egypt')) theme = 'sunset';

  let weather: Weather = 'clear';
  if (has(t, 'rain')) weather = 'rain';
  if (has(t, 'snow', 'blizzard')) weather = 'snow';
  if (has(t, 'wind', 'tornado', 'hurricane')) weather = 'wind';
  if (has(t, 'storm', 'thunder', 'lightning')) weather = 'storm';

  let mood: Mood = 'adventure';
  if (has(t, 'scary', 'spooky', 'horror', 'creepy', 'haunted', 'ghost', 'mystery', 'suspense', 'dark', 'zombie', 'escape')) mood = 'suspense';
  else if (has(t, 'funny', 'silly', 'crazy', 'goofy', 'lol', 'banana')) mood = 'funny';
  else if (has(t, 'epic', 'legend', 'boss', 'hero', 'war', 'dragon', 'champion')) mood = 'epic';

  const rules = defaultRules(mode);
  if (has(t, 'punch', 'fight', 'pvp', 'push')) rules.pvp = true;
  if (has(t, 'lava ris', 'rising lava', 'floor is lava', 'before the lava', 'lava')) rules.lava = mode !== 'quiz' || has(t, 'rising lava', 'floor is lava');
  const lives = t.match(/(\d+)\s*(lives|life|hearts?)/);
  if (lives) rules.lives = Math.min(9, Number(lives[1]));
  else if (has(t, 'one life', 'one chance', 'no respawn')) rules.lives = 1;

  const num = t.match(/(\d+)\s*(coins?|gems?|diamonds?|stars?|candies|candy|treasures?|crystals?|keys?|eggs?|fruits?|items?)/);
  const thingMatch = t.match(/\b(coins?|gems?|diamonds?|stars?|candies|candy|treasures?|crystals?|keys?|eggs?|fruits?|gold)\b/);
  const thing = thingMatch ? thingMatch[1].replace(/s$/, '').replace('candie', 'candy') : 'coin';
  const count = num ? Math.max(3, Math.min(40, Number(num[1]))) : mode === 'coins' ? 16 : 0;
  if (num && mode === 'coins') rules.coinTarget = Math.min(count, Math.max(3, Math.round(count * 0.6)));

  const subjects = ['math', 'science', 'geography', 'english', 'space', 'animals'];
  const subject = subjects.find((s) => has(t, s)) ?? (has(t, 'maths', 'times table', 'multiplication', 'addition') ? 'math' : has(t, 'capital', 'country', 'countries') ? 'geography' : has(t, 'spelling', 'word', 'grammar') ? 'english' : has(t, 'planet', 'solar') ? 'space' : has(t, 'animal', 'zoo') ? 'animals' : 'general');
  const floating = layout === 'arena' && (mode === 'battle' || mode === 'hill' || mode === 'survival' || has(t, 'float', 'sky', 'edge', 'fall'));
  return { mode, layout, theme, weather, mood, dayNight: has(t, 'day and night', 'sunset', 'night falls'), rules, count, thing, subject, floating };
}

/* ------------------------------------------------------------------ */
/* worlds                                                              */
/* ------------------------------------------------------------------ */

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
type R = () => number;
const ri = (r: R, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const COLORS = ['1', '2', '3', '4', '5', '6'];

interface Built {
  b: WorldBuilder;
  end: [number, number, number] | null; // where a flag goes (the cell above the final platform)
}

function obby(r: R): Built {
  const b = new WorldBuilder();
  b.fill(1, 0, 1, 6, 0, 6, '#');
  for (const [x, z] of [[2, 2], [4, 2], [2, 4], [4, 4], [3, 3], [5, 5]]) b.set(x, 1, z, 'S');
  let x = 3, y = 0, z = 6, dir = 1;
  let n = 0;
  while (n < 40) {
    n++;
    const size = ri(r, 0, 2);
    const gap = ri(r, 2, 3);
    let nz = z + dir * (gap + 1);
    let nx = x;
    if (nz > 28 || nz < 3) {
      nx = x + gap + 2;
      nz = z;
      dir = -dir;
    }
    if (nx > 27) break;
    const up = y < 8 && r() < 0.45 ? 1 : 0;
    const ny = y + up;
    const c = COLORS[ri(r, 0, COLORS.length - 1)];
    b.fill(nx, ny, nz, nx + size, ny, nz + size, c);
    if (size >= 2 && r() < 0.3) b.set(nx + 1, ny + 1, nz + (r() < 0.5 ? 0 : 2), '^');
    if (n % 6 === 0) b.set(nx, ny + 1, nz, 'K');
    x = nx;
    y = ny;
    z = nz;
  }
  b.fill(x, y, z, x + 2, y, z + 2, '3');
  return { b, end: [x + 1, y + 1, z + 1] };
}

function maze(r: R): Built {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  const N = 10;
  const open = new Set<string>();
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cur % N, cz = Math.floor(cur / N);
    const nbrs = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [cx + dx, cz + dz]).filter(([nx, nz]) => nx >= 0 && nz >= 0 && nx < N && nz < N && !seen.has(nz * N + nx));
    if (!nbrs.length) {
      stack.pop();
      continue;
    }
    const [nx, nz] = nbrs[ri(r, 0, nbrs.length - 1)];
    open.add(`${Math.min(cur, nz * N + nx)}-${Math.max(cur, nz * N + nx)}`);
    seen.add(nz * N + nx);
    stack.push(nz * N + nx);
  }
  // Walls everywhere, then carve 2x2 rooms and the corridors between them.
  b.fill(0, 1, 0, 31, 2, 31, '8');
  for (let cz = 0; cz < N; cz++)
    for (let cx = 0; cx < N; cx++) {
      const x0 = 1 + cx * 3, z0 = 1 + cz * 3;
      b.fill(x0, 1, z0, x0 + 1, 2, z0 + 1, '.');
      if (open.has(`${cz * N + cx}-${cz * N + cx + 1}`)) b.fill(x0 + 2, 1, z0, x0 + 2, 2, z0 + 1, '.');
      if (open.has(`${cz * N + cx}-${(cz + 1) * N + cx}`)) b.fill(x0, 1, z0 + 2, x0 + 1, 2, z0 + 2, '.');
    }
  b.set(1, 1, 1, 'S').set(2, 1, 1, 'S').set(1, 1, 2, 'S').set(2, 1, 2, 'S');
  return { b, end: [1 + (N - 1) * 3, 1, 1 + (N - 1) * 3] };
}

function tower(r: R): Built {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(13, 1, 13, 18, 10, 18, '8');
  const ring: [number, number][] = [];
  for (let x = 12; x <= 19; x++) ring.push([x, 11]);
  for (let z = 12; z <= 19; z++) ring.push([20, z]);
  for (let x = 19; x >= 12; x--) ring.push([x, 20]);
  for (let z = 19; z >= 12; z--) ring.push([11, z]);
  let y = 1;
  for (let i = 0; y <= 10 && i < 200; i += 2) {
    const [x, z] = ring[i % ring.length];
    b.fill(x, y, z, x, y, z, COLORS[(y + ri(r, 0, 2)) % COLORS.length]);
    if (i % 4 === 0) y++;
  }
  b.fill(13, 11, 13, 18, 11, 18, '3');
  for (const [x, z] of [[6, 6], [8, 6], [6, 8], [8, 8]]) b.set(x, 1, z, 'S');
  return { b, end: [15, 12, 15] };
}

function arena(r: R, floating: boolean, hill: boolean): Built {
  const b = new WorldBuilder();
  const y = floating ? 3 : 0;
  if (!floating) b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(6, y, 6, 25, y, 25, floating ? '#' : '7');
  if (!floating) {
    b.fill(5, 1, 5, 26, 1, 5, '8').fill(5, 1, 26, 26, 1, 26, '8').fill(5, 1, 5, 5, 1, 26, '8').fill(26, 1, 5, 26, 1, 26, '8');
  }
  for (let i = 0; i < 6; i++) {
    const x = ri(r, 8, 22), z = ri(r, 8, 22);
    if (Math.abs(x - 15.5) < 4 && Math.abs(z - 15.5) < 4) continue;
    b.fill(x, y + 1, z, x + 1, y + ri(r, 1, 2), z + 1, COLORS[ri(r, 0, 5)]);
  }
  if (hill) {
    b.fill(13, y + 1, 13, 18, y + 1, 18, '5');
    b.fill(14, y + 2, 14, 17, y + 2, 17, 'H');
  } else b.fill(14, y + 1, 14, 17, y + 1, 17, '6');
  b.set(8, y, 15, 'J').set(23, y, 16, 'J');
  for (const [x, z] of [[8, 8], [23, 8], [8, 23], [23, 23], [15, 8], [15, 23], [8, 12], [23, 19]]) b.set(x, y + 1, z, 'S');
  return { b, end: [15, y + 2, 15] };
}

function islands(r: R): Built {
  const b = new WorldBuilder();
  const centres: [number, number, number][] = [];
  for (let gz = 0; gz < 3; gz++)
    for (let gx = 0; gx < 3; gx++) centres.push([4 + gx * 10 + ri(r, -1, 1), ri(r, 1, 3), 4 + gz * 10 + ri(r, -1, 1)]);
  for (const [cx, cy, cz] of centres) {
    const s = ri(r, 2, 3);
    b.fill(cx - s, cy - 1, cz - s, cx + s, cy, cz + s, r() < 0.5 ? '4' : '#');
  }
  // bridges between neighbouring islands
  for (let gz = 0; gz < 3; gz++)
    for (let gx = 0; gx < 3; gx++) {
      const [ax, ay, az] = centres[gz * 3 + gx];
      if (gx < 2) {
        const [bx, by] = centres[gz * 3 + gx + 1];
        for (let x = ax; x <= bx; x++) b.set(x, Math.min(ay, by), az, '7');
      }
      if (gz < 2) {
        const [, by, bz] = centres[(gz + 1) * 3 + gx];
        for (let z = az; z <= bz; z++) b.set(ax, Math.min(ay, by), z, '7');
      }
    }
  const [sx, sy, sz] = centres[4];
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) b.set(sx + dx, sy + 1, sz + dz, 'S');
  const [ex, ey, ez] = centres[8];
  return { b, end: [ex, ey + 1, ez] };
}

function city(r: R): Built {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  for (let gz = 0; gz < 3; gz++)
    for (let gx = 0; gx < 3; gx++) {
      if (gx === 1 && gz === 1) continue;
      const x0 = 2 + gx * 10, z0 = 2 + gz * 10;
      const hgt = ri(r, 2, 4);
      b.fill(x0, 1, z0, x0 + 5, hgt, z0 + 5, COLORS[ri(r, 0, 5)]);
      for (let k = 1; k < hgt; k++) b.fill(x0 + 6 + (hgt - 1 - k), 1, z0 + 2, x0 + 6 + (hgt - 1 - k), k, z0 + 3, '8');
    }
  b.fill(13, 1, 13, 18, 1, 18, '7');
  for (const [x, z] of [[11, 11], [20, 11], [11, 20], [20, 20], [15, 11], [15, 20]]) b.set(x, 1, z, 'S');
  return { b, end: [15, 2, 15] };
}

function forest(r: R): Built {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  for (let z = 1; z < 31; z += 3)
    for (let x = 1; x < 31; x += 3) {
      if ((Math.abs(x - 15) <= 1 && z < 24) || (z >= 22 && z <= 25)) continue;
      if (r() < 0.25) continue;
      b.fill(x, 1, z, x, 3, z, '8');
      b.fill(x - 1, 4, z - 1, x + 1, 5, z + 1, '4');
    }
  for (let i = 0; i < 5; i++) b.set(14 + ri(r, 0, 2), 1, 5 + i * 4, '^');
  for (const [x, z] of [[14, 1], [15, 1], [16, 1], [15, 2]]) b.set(x, 1, z, 'S');
  b.fill(25, 1, 22, 29, 1, 26, '7');
  return { b, end: [27, 2, 24] };
}

function quizfield(r: R): Built {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(1, 0, 1, 8, 0, 8, 'A').fill(23, 0, 1, 30, 0, 8, 'B').fill(1, 0, 23, 8, 0, 30, 'C').fill(23, 0, 23, 30, 0, 30, 'D');
  for (let i = 0; i < 6; i++) {
    const x = ri(r, 10, 21), z = ri(r, 10, 21);
    if (Math.abs(x - 15.5) < 3 && Math.abs(z - 15.5) < 3) continue;
    b.fill(x, 1, z, x, 2, z, COLORS[ri(r, 0, 5)]);
  }
  for (let x = 14; x <= 17; x++) b.set(x, 1, 14, 'S').set(x, 1, 17, 'S');
  return { b, end: null };
}

function buildWorld(plan: Plan, r: R): Built {
  switch (plan.layout) {
    case 'obby':
      return obby(r);
    case 'maze':
      return maze(r);
    case 'tower':
      return tower(r);
    case 'arena':
      return arena(r, plan.floating, plan.mode === 'hill');
    case 'islands':
      return islands(r);
    case 'city':
      return city(r);
    case 'forest':
      return forest(r);
    case 'quizfield':
      return quizfield(r);
  }
}

/* ------------------------------------------------------------------ */
/* words                                                               */
/* ------------------------------------------------------------------ */

const BANK: Record<string, Question[]> = {
  science: [
    { q: 'What do plants need to make food?', answers: ['Sunlight', 'Salt', 'Sand', 'Plastic'], correct: 0 },
    { q: 'Which is a liquid at room temperature?', answers: ['Ice', 'Water', 'Wood', 'Iron'], correct: 1 },
    { q: 'What do we breathe in to live?', answers: ['Carbon dioxide', 'Helium', 'Oxygen', 'Steam'], correct: 2 },
    { q: 'Which force pulls things down?', answers: ['Gravity', 'Magnetism', 'Friction', 'Sound'], correct: 0 },
    { q: 'What is the hardest natural material?', answers: ['Gold', 'Glass', 'Diamond', 'Bone'], correct: 2 },
    { q: 'Sound travels fastest through…', answers: ['Air', 'Space', 'Water', 'Steel'], correct: 3 },
  ],
  geography: [
    { q: 'Capital of France?', answers: ['Rome', 'Paris', 'Madrid', 'Berlin'], correct: 1 },
    { q: 'Largest ocean?', answers: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], correct: 2 },
    { q: 'Capital of Japan?', answers: ['Tokyo', 'Seoul', 'Beijing', 'Osaka'], correct: 0 },
    { q: 'The longest river is the…', answers: ['Thames', 'Nile', 'Danube', 'Seine'], correct: 1 },
    { q: 'Capital of India?', answers: ['Mumbai', 'Kolkata', 'New Delhi', 'Chennai'], correct: 2 },
    { q: 'Which continent is Egypt in?', answers: ['Asia', 'Europe', 'South America', 'Africa'], correct: 3 },
  ],
  english: [
    { q: 'Opposite of “hot”?', answers: ['Warm', 'Cold', 'Big', 'Fast'], correct: 1 },
    { q: 'Which word is a verb?', answers: ['Run', 'Blue', 'Table', 'Happy'], correct: 0 },
    { q: 'Correct spelling?', answers: ['Freind', 'Frend', 'Friend', 'Friand'], correct: 2 },
    { q: 'Plural of “mouse”?', answers: ['Mouses', 'Mice', 'Meese', 'Mousies'], correct: 1 },
    { q: 'Which is an adjective?', answers: ['Quickly', 'Jump', 'Beautiful', 'Under'], correct: 2 },
    { q: 'A word that means “big”?', answers: ['Tiny', 'Huge', 'Thin', 'Slow'], correct: 1 },
  ],
  space: [
    { q: 'Closest planet to the Sun?', answers: ['Venus', 'Mercury', 'Mars', 'Earth'], correct: 1 },
    { q: 'The Red Planet is…', answers: ['Mars', 'Jupiter', 'Venus', 'Saturn'], correct: 0 },
    { q: 'Our galaxy is the…', answers: ['Andromeda', 'Milky Way', 'Sombrero', 'Whirlpool'], correct: 1 },
    { q: 'Which planet has famous rings?', answers: ['Mars', 'Earth', 'Saturn', 'Mercury'], correct: 2 },
    { q: 'The Moon orbits…', answers: ['The Sun', 'Mars', 'Earth', 'Jupiter'], correct: 2 },
    { q: 'Biggest planet?', answers: ['Jupiter', 'Saturn', 'Neptune', 'Earth'], correct: 0 },
  ],
  animals: [
    { q: 'Which animal is a mammal?', answers: ['Shark', 'Dolphin', 'Trout', 'Octopus'], correct: 1 },
    { q: 'Fastest land animal?', answers: ['Lion', 'Horse', 'Cheetah', 'Deer'], correct: 2 },
    { q: 'How many legs does an insect have?', answers: ['4', '6', '8', '10'], correct: 1 },
    { q: 'Which bird cannot fly?', answers: ['Eagle', 'Penguin', 'Parrot', 'Owl'], correct: 1 },
    { q: 'A baby frog is called a…', answers: ['Tadpole', 'Cub', 'Kid', 'Calf'], correct: 0 },
    { q: 'Largest animal ever?', answers: ['Elephant', 'T. rex', 'Blue whale', 'Giraffe'], correct: 2 },
  ],
  general: [
    { q: 'How many days in a week?', answers: ['5', '6', '7', '8'], correct: 2 },
    { q: 'Which colour do you get from blue + yellow?', answers: ['Green', 'Purple', 'Orange', 'Pink'], correct: 0 },
    { q: 'How many minutes in an hour?', answers: ['30', '60', '100', '24'], correct: 1 },
    { q: 'Which is a fruit?', answers: ['Carrot', 'Potato', 'Apple', 'Onion'], correct: 2 },
    { q: 'How many sides does a triangle have?', answers: ['3', '4', '5', '6'], correct: 0 },
    { q: 'Which season is coldest?', answers: ['Summer', 'Spring', 'Autumn', 'Winter'], correct: 3 },
  ],
};

function mathQuestions(r: R): Question[] {
  const qs: Question[] = [];
  for (let i = 0; i < 8; i++) {
    const kind = i % 4;
    const a = ri(r, 2, 12), b = ri(r, 2, 12);
    const [q, ans] =
      kind === 0 ? [`${a} × ${b} = ?`, a * b] : kind === 1 ? [`${a * 7} + ${b * 3} = ?`, a * 7 + b * 3] : kind === 2 ? [`${a * b} ÷ ${a} = ?`, b] : [`${a * 9} − ${b * 2} = ?`, a * 9 - b * 2];
    const wrong = new Set<number>();
    while (wrong.size < 3) {
      const w = ans + ri(r, -10, 10);
      if (w !== ans && w >= 0) wrong.add(w);
    }
    const correct = ri(r, 0, 3);
    const answers = [...wrong].map(String);
    answers.splice(correct, 0, String(ans));
    qs.push({ q, answers, correct });
  }
  return qs;
}

const HERO: Record<Mood, string[]> = {
  suspense: ['???', 'Ranger Mae', 'The Watcher', 'Old Keeper'],
  adventure: ['Guide Juno', 'Explorer Kai', 'Captain Ria'],
  funny: ['Captain Wobble', 'Professor Pip', 'Mayor Bonk'],
  epic: ['Commander Vex', 'The Announcer', 'Queen Astra'],
};

function goalLine(p: Plan): string {
  const things = p.thing === 'coin' ? 'coins' : `${p.thing}s`;
  switch (p.mode) {
    case 'race':
      return 'Reach the flag before everyone else!';
    case 'coins':
      return p.rules.coinTarget ? `First to grab ${p.rules.coinTarget} ${things} wins!` : `Grab more ${things} than anyone before time runs out!`;
    case 'tag':
      return 'Don’t get caught — and if you’re IT, tag someone fast!';
    case 'battle':
      return 'Knock your rivals out of the arena!';
    case 'quiz':
      return `Answer the ${p.subject === 'general' ? '' : p.subject + ' '}questions by standing on the right pad!`;
    case 'hill':
      return 'Hold the golden hill for as long as you can!';
    case 'survival':
      return p.rules.lava ? 'The lava is rising. Be the last one standing!' : 'Be the last one standing!';
  }
}

function makeStory(p: Plan, r: R): StoryBeat[] {
  const names = HERO[p.mood];
  const a = names[ri(r, 0, names.length - 1)];
  const intro: Record<Mood, string> = {
    suspense: 'Shh… something is moving in the dark. Stay close.',
    adventure: 'Welcome, explorer! A new world is waiting for you.',
    funny: 'Oopsie! I sneezed and everything went bonkers!',
    epic: 'Today, legends are made. Only one will be remembered!',
  };
  const beats: StoryBeat[] = [
    { speaker: a, text: intro[p.mood] },
    { speaker: a, text: goalLine(p) },
  ];
  if (p.rules.lava && p.mode !== 'survival') beats.push({ speaker: a, text: 'And hurry… the lava is rising!' });
  if (p.mood === 'suspense') beats.push({ speaker: '???', text: 'Don’t… look… back.' });
  return beats;
}

function titleFrom(text: string, p: Plan): string {
  const clean = text.trim().replace(/^(a|an|the|make|create|build|i want)\s+/i, '').replace(/[.!?]+$/, '');
  if (clean.length > 0 && clean.length <= 28) return clean.replace(/\b\w/g, (c) => c.toUpperCase());
  const adj: Record<ThemeId, string> = { day: 'Sunny', sunset: 'Sunset', night: 'Midnight', candy: 'Candy', lava: 'Lava', snow: 'Frozen' };
  const noun: Record<Layout, string> = { obby: 'Sky', maze: 'Maze', tower: 'Tower', arena: 'Arena', islands: 'Islands', city: 'City', forest: 'Forest', quizfield: 'Quiz' };
  const end: Record<GameMode, string> = { race: 'Run', coins: 'Hunt', tag: 'Tag', battle: 'Brawl', quiz: 'Challenge', hill: 'King', survival: 'Survival' };
  return `${adj[p.theme]} ${noun[p.layout]} ${end[p.mode]}`;
}

/* ------------------------------------------------------------------ */

function placeItems(def: GameDef, plan: Plan, built: Built, r: R) {
  const level = buildLevel(def);
  const { stoodOn } = explore(def);
  const cells = def.blocks.split('');
  const standSpots = [...stoodOn]
    .map((i) => i + def.w * def.d) // the cell above a block you can stand on
    .filter((i) => i < cells.length && cells[i] === '.');
  const shuffle = <T,>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  if (plan.mode === 'race' && built.end) {
    const [x, y, z] = built.end;
    cells[(y * def.d + z) * def.w + x] = 'F';
  }
  const want = plan.mode === 'coins' ? plan.count : plan.count || (plan.mode === 'race' ? 6 : 0);
  if (want) {
    const spawnSet = new Set(level.spawns.map((s) => (s.y * def.d + s.z) * def.w + s.x));
    for (const i of shuffle(standSpots).filter((i) => !spawnSet.has(i)).slice(0, want)) cells[i] = 'o';
  }
  def.blocks = cells.join('');
}

/** Build a complete game from a description. Retries seeds until the world is beatable. */
export function generateGame(text: string, owner: { id: string; name: string }, seed = Date.now(), fallback?: GameMode): GameDef {
  const plan = planFromText(text, fallback);
  let best: GameDef | null = null;
  for (let attempt = 0; attempt < 14; attempt++) {
    const r = rng(seed + attempt * 7919);
    const built = buildWorld(plan, r);
    const now = Date.now();
    const def: GameDef = {
      id: `g-${now.toString(36)}${Math.floor(r() * 1e6).toString(36)}`,
      title: titleFrom(text, plan),
      description: text.trim().slice(0, 160),
      ownerId: owner.id,
      ownerName: owner.name,
      mode: plan.mode,
      w: WORLD_W,
      h: WORLD_H,
      d: WORLD_D,
      blocks: built.b.toString(),
      timeLimit: plan.mode === 'survival' ? 120 : plan.layout === 'obby' || plan.layout === 'maze' || plan.layout === 'tower' ? 150 : 90,
      speed: 1,
      jump: 1,
      gravity: 1,
      theme: plan.theme,
      weather: plan.weather,
      dayNight: plan.dayNight,
      mood: plan.mood,
      rules: plan.rules,
      story: [],
      questions: plan.mode === 'quiz' ? (plan.subject === 'math' ? mathQuestions(r) : BANK[plan.subject] ?? BANK.general) : [],
      questionTime: 10,
      published: false,
      plays: 0,
      likes: 0,
      createdAt: now,
      updatedAt: now,
    };
    placeItems(def, plan, built, r);
    def.story = makeStory(plan, r);
    best = def;
    if (validateGame(def).length === 0 && reachabilityWarnings(def).length === 0) return def;
  }
  return best!;
}

export const EXAMPLE_PROMPTS = [
  'A scary maze where you collect 10 gems before the lava rises',
  'Ninja fighting game on a floating arena in a thunderstorm',
  'Math quiz for class 5 with snow',
  'Funny candy tower obby',
  'King of the hill on a volcano with punching',
  'Zombie tag in a city at night',
  'Space survival with 3 lives',
];

/* ------------------------------------------------------------------ */
/* "Made for you": fresh games in the kinds of game each player picked */
/* ------------------------------------------------------------------ */

export const CATEGORY_PROMPTS: Record<CategoryId, string[]> = {
  fight: ['Ninja fight on a floating sky arena', 'Volcano brawl with rising lava', 'Robot boxing ring in a thunderstorm', 'Snow castle battle with 3 lives'],
  race: ['Candy tower obby', 'Sky islands parkour race in the wind', 'Spooky forest escape race at night', 'Sunset maze run'],
  learn: ['Math quiz with snow', 'Science quiz on a sunny day', 'Geography quiz on a sunset beach', 'Space quiz at night'],
  arcade: ['Collect 15 gems on sky islands', 'Treasure hunt in a pirate city at sunset', 'Coin rush in a maze before the lava rises', 'Collect 12 stars in a candy forest'],
  party: ['Zombie tag in a city at night', 'King of the hill on a volcano with punching', 'Funny tag on candy islands', 'King of the hill in the snow'],
  story: ['A scary maze escape at night', 'Epic dragon tower climb', 'Funny banana island coin hunt', 'Haunted forest mystery race'],
};

const MADE_TITLES: Record<CategoryId, string[]> = {
  fight: ['Ninja Sky Duel', 'Volcano Brawl', 'Robo Boxing', 'Snow Castle Clash'],
  race: ['Candy Tower Climb', 'Windy Sky Run', 'Midnight Forest Escape', 'Sunset Maze Dash'],
  learn: ['Frosty Math Quiz', 'Sunny Science Quiz', 'Beach Geography Quiz', 'Starry Space Quiz'],
  arcade: ['Sky Gem Hunt', 'Pirate Treasure Town', 'Lava Maze Coins', 'Candy Star Forest'],
  party: ['Zombie Tag City', 'Volcano King', 'Candy Island Tag', 'Frozen Hill King'],
  story: ['The Midnight Maze', 'Dragon Tower Legend', 'Banana Island Mystery', 'Haunted Forest Run'],
};

const MODE_FOR: Record<CategoryId, GameMode> = { fight: 'battle', race: 'race', learn: 'quiz', arcade: 'coins', party: 'tag', story: 'race' };

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h) || 1;
}

const madeCache = new Map<string, GameDef>();

/** A few games per chosen kind, generated for this player (same player → same games). */
export function madeForYou(interests: CategoryId[], userId: string, perCategory = 4): GameDef[] {
  const out: GameDef[] = [];
  for (const cat of interests) {
    CATEGORY_PROMPTS[cat].slice(0, perCategory).forEach((prompt, i) => {
      const id = `mfy-${cat}-${i}`;
      const key = `${userId}:${id}`;
      let g = madeCache.get(key);
      if (!g) {
        g = generateGame(prompt, { id: 'playforge', name: 'Made for you' }, hash(key), MODE_FOR[cat]);
        g = { ...g, id, title: MADE_TITLES[cat][i] ?? g.title, builtin: true, published: true, createdAt: 0, updatedAt: 0 };
        if (!inCategory(g, cat)) g = { ...g, mode: MODE_FOR[cat] };
        if (cat === 'story' && g.story.length === 0) g.story = [{ speaker: 'Narrator', text: 'Your adventure begins…' }];
        madeCache.set(key, g);
      }
      out.push(g);
    });
  }
  return out;
}

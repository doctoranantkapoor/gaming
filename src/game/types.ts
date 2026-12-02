/** How a round is won. */
export type GameMode = 'race' | 'coins' | 'tag' | 'battle' | 'quiz' | 'hill' | 'survival';

export type ThemeId = 'day' | 'sunset' | 'night' | 'candy' | 'lava' | 'snow';

/** "4D" weather: you see it, hear it and (for wind) feel it push you. */
export type Weather = 'clear' | 'rain' | 'snow' | 'wind' | 'storm';

export const WEATHER_INFO: Record<Weather, { name: string; icon: string; blurb: string }> = {
  clear: { name: 'Clear', icon: '☀️', blurb: 'No weather.' },
  rain: { name: 'Rain', icon: '🌧️', blurb: 'Rain falls; puddle splashes.' },
  snow: { name: 'Snow', icon: '❄️', blurb: 'Gentle snowfall.' },
  wind: { name: 'Wind', icon: '💨', blurb: 'Gusts push players around!' },
  storm: { name: 'Storm', icon: '⛈️', blurb: 'Rain, wind gusts and lightning flashes with rumble.' },
};

/**
 * A level is a 3D grid of blocks, one character per cell.
 * Index of cell (x, y, z) = (y * D + z) * W + x. y is up.
 */
export const B = {
  EMPTY: '.',
  BLOCK: '#', // theme-coloured block
  RED: '1',
  ORANGE: '2',
  YELLOW: '3',
  GREEN: '4',
  BLUE: '5',
  PURPLE: '6',
  WHITE: '7',
  BLACK: '8',
  KILL: '^', // touching it sends you back to the start
  PAD: 'J', // jump pad: land on it to bounce high
  COIN: 'o',
  FLAG: 'F',
  SPAWN: 'S',
  CHECKPOINT: 'K', // touch to save your respawn point (obbies)
  HILL: 'H', // King of the Hill zone: stand on it to score
  ANS_A: 'A',
  ANS_B: 'B',
  ANS_C: 'C',
  ANS_D: 'D',
} as const;

export const PAD_LETTERS = ['A', 'B', 'C', 'D'] as const;

export const COLOR_BLOCKS: Record<string, string> = {
  '1': '#ef476f',
  '2': '#ff9f1c',
  '3': '#ffd166',
  '4': '#06d6a0',
  '5': '#3a86ff',
  '6': '#8338ec',
  '7': '#f1f3f5',
  '8': '#343a40',
};

export const ANSWER_COLORS: Record<string, string> = { A: '#ef476f', B: '#3a86ff', C: '#ffb627', D: '#06d6a0' };

/** Cells you collide with. Coins, flags and start points are walk-through. */
export function isSolidChar(c: string | undefined): boolean { // includes H (hill zone)
  return c !== undefined && c !== '.' && c !== 'o' && c !== 'F' && c !== 'S' && c !== 'K';
}

/** The feeling of a game: changes music, lighting and the story intro. */
export type Mood = 'adventure' | 'suspense' | 'funny' | 'epic';

export const MOOD_INFO: Record<Mood, { name: string; icon: string; blurb: string }> = {
  adventure: { name: 'Adventure', icon: '🗺️', blurb: 'Bright and upbeat.' },
  suspense: { name: 'Suspense', icon: '🕯️', blurb: 'Dark fog, heartbeat music and heartbeat vibration.' },
  funny: { name: 'Funny', icon: '😂', blurb: 'Silly and bouncy.' },
  epic: { name: 'Epic', icon: '⚔️', blurb: 'Big drums, big moments.' },
};

/** One line of a story: shown as cinematic dialogue before the round starts. */
export interface StoryBeat {
  speaker: string;
  text: string;
}

export const STORY_BEAT_MS = 3800;
export const MAX_STORY_BEATS = 6;

/** Extra rules a creator can switch on for ANY game type, to make any kind of game. */
export interface Rules {
  /** Players can punch each other (always on in Battle). */
  pvp: boolean;
  /** Lives per player; 0 = unlimited. Lose them all and you're out. */
  lives: number;
  /** Lava rises from the bottom of the world during the round. */
  lava: boolean;
  /** Coin Rush: first to this many coins wins (0 = most coins when time runs out). */
  coinTarget: number;
}

export const DEFAULT_RULES: Rules = { pvp: false, lives: 0, lava: false, coinTarget: 0 };

export function defaultRules(mode: GameMode): Rules {
  if (mode === 'battle') return { ...DEFAULT_RULES, pvp: true };
  if (mode === 'survival') return { ...DEFAULT_RULES, pvp: true, lives: 1, lava: true };
  return { ...DEFAULT_RULES };
}

/** One multiple-choice question in a quiz game. */
export interface Question {
  q: string;
  /** 2 to 4 answers; answer i is chosen by standing on pad A/B/C/D. */
  answers: string[];
  correct: number;
}

export const WORLD_W = 32;
export const WORLD_H = 12;
export const WORLD_D = 32;
export const MAX_SPAWNS = 12;

/** A player-made (or built-in) game: a 3D level plus its rules. */
export interface GameDef {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  ownerName: string;
  mode: GameMode;
  w: number;
  h: number;
  d: number;
  /** w * h * d block characters. */
  blocks: string;
  /** Round length in seconds (quiz rounds last as long as their questions). */
  timeLimit: number;
  /** Movement speed multiplier (0.6 – 1.6). */
  speed: number;
  /** Jump height multiplier (0.6 – 1.8). */
  jump: number;
  /** Gravity multiplier (0.5 – 1.5). */
  gravity: number;
  theme: ThemeId;
  weather: Weather;
  /** Sun moves across the sky and it gets dark and light again. */
  dayNight: boolean;
  mood: Mood;
  rules: Rules;
  /** Perks players can buy with Gems inside this game. */
  passes?: import('./shop').GamePass[];
  /** Story intro, told before the countdown. Empty = no story. */
  story: StoryBeat[];
  /** Quiz mode only. */
  questions: Question[];
  /** Quiz mode only: seconds to answer each question. */
  questionTime: number;
  published: boolean;
  plays: number;
  likes: number;
  createdAt: number;
  updatedAt: number;
  builtin?: boolean;
}

export interface Theme {
  name: string;
  sky: string;
  skyLow: string;
  block: string;
  fog: string;
  sun: number; // sun light intensity
  ambient: number;
}

export const THEMES: Record<ThemeId, Theme> = {
  day: { name: 'Sunny day', sky: '#6ec6ff', skyLow: '#d6f0ff', block: '#8d99ae', fog: '#bfe6ff', sun: 2.4, ambient: 1.1 },
  sunset: { name: 'Sunset', sky: '#ff7b54', skyLow: '#ffd56b', block: '#a0786e', fog: '#ffb88c', sun: 2.0, ambient: 1.0 },
  night: { name: 'Night', sky: '#0b1026', skyLow: '#2b2f77', block: '#4a4e69', fog: '#1b1f4b', sun: 0.9, ambient: 0.9 },
  candy: { name: 'Candy', sky: '#ffc6e7', skyLow: '#fff0f8', block: '#f78fb3', fog: '#ffe0f0', sun: 2.2, ambient: 1.2 },
  lava: { name: 'Volcano', sky: '#3d0c02', skyLow: '#a4270b', block: '#5c3d2e', fog: '#6b1d0a', sun: 1.6, ambient: 0.9 },
  snow: { name: 'Snow', sky: '#a8c8e8', skyLow: '#f4f9ff', block: '#e9f1f7', fog: '#e6f0fa', sun: 2.2, ambient: 1.2 },
};

export const MODE_INFO: Record<GameMode, { name: string; blurb: string; icon: string }> = {
  race: { name: 'Obby Race', blurb: 'First to touch a flag wins.', icon: '🏁' },
  coins: { name: 'Coin Rush', blurb: 'Grab the most coins before time runs out.', icon: '🪙' },
  tag: { name: 'Tag', blurb: 'One player is IT. Spend the least time as IT.', icon: '🫵' },
  battle: { name: 'Battle', blurb: 'Punch other players. Most knockouts wins.', icon: '🥊' },
  quiz: { name: 'Quiz Run', blurb: 'Run to the pad with the right answer.', icon: '📚' },
  hill: { name: 'King of the Hill', blurb: 'Stand on the glowing hill to score. Most time on the hill wins.', icon: '👑' },
  survival: { name: 'Last One Standing', blurb: 'Don’t run out of lives. Last player left wins.', icon: '🌋' },
};

export type CategoryId = 'learn' | 'fight' | 'race' | 'arcade' | 'party' | 'story';

/** The kinds of game players pick from: "what do you want to play?" */
export const CATEGORIES: { id: CategoryId; name: string; icon: string; blurb: string; mode: GameMode }[] = [
  { id: 'learn', name: 'Learn & School', icon: '📚', blurb: 'Quiz games for class, homework and revision', mode: 'quiz' },
  { id: 'fight', name: 'Fighting', icon: '🥊', blurb: 'Brawl with friends, knock them off the map', mode: 'battle' },
  { id: 'race', name: 'Obby & Racing', icon: '🏁', blurb: 'Jump across obstacle courses to the flag', mode: 'race' },
  { id: 'arcade', name: 'Arcade', icon: '🪙', blurb: 'Grab coins, dodge danger, beat the clock', mode: 'coins' },
  { id: 'party', name: 'Party', icon: '🎉', blurb: 'Tag and silly games for a group', mode: 'tag' },
];

/** Story games cut across all modes; this is the extra "kind of game" players can pick. */
export const STORY_CATEGORY = { id: 'story' as const, name: 'Story & Suspense', icon: '📖', blurb: 'Games that start with a story — some are spooky' };

const EXTRA_MODE_CATEGORY: Partial<Record<GameMode, CategoryId>> = { hill: 'party', survival: 'arcade' };

export function categoryOf(mode: GameMode): CategoryId {
  return EXTRA_MODE_CATEGORY[mode] ?? CATEGORIES.find((c) => c.mode === mode)!.id;
}

/** Fill in fields that older saved games may not have. */
export function normalizeGame(g: GameDef): GameDef {
  return {
    ...g,
    weather: g.weather ?? 'clear',
    dayNight: g.dayNight ?? false,
    mood: g.mood ?? 'adventure',
    story: g.story ?? [],
    questions: g.questions ?? [],
    questionTime: g.questionTime ?? 10,
    rules: { ...defaultRules(g.mode), ...(g.rules ?? {}) },
    likes: g.likes ?? 0,
    plays: g.plays ?? 0,
  };
}

export function inCategory(g: { mode: GameMode; story?: StoryBeat[] }, cat: CategoryId): boolean {
  return cat === 'story' ? (g.story?.length ?? 0) > 0 : categoryOf(g.mode) === cat;
}

export function cellIndex(def: { w: number; d: number }, x: number, y: number, z: number): number {
  return (y * def.d + z) * def.w + x;
}

export function cellCoords(def: { w: number; d: number }, i: number): [number, number, number] {
  const x = i % def.w;
  const z = Math.floor(i / def.w) % def.d;
  const y = Math.floor(i / (def.w * def.d));
  return [x, y, z];
}

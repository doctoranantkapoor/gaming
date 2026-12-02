import { WORLD_D, WORLD_H, WORLD_W, defaultRules, type GameDef } from './types';

/** Small helper for building block worlds in code. */
export class WorldBuilder {
  readonly cells: string[];
  constructor(
    readonly w = WORLD_W,
    readonly h = WORLD_H,
    readonly d = WORLD_D,
  ) {
    this.cells = new Array(w * h * d).fill('.');
  }
  set(x: number, y: number, z: number, c: string) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return this;
    this.cells[(y * this.d + z) * this.w + x] = c;
    return this;
  }
  /** Fill an inclusive box of cells. */
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, c);
    return this;
  }
  toString() {
    return this.cells.join('');
  }
}

function make(id: string, title: string, description: string, rest: Partial<GameDef> & Pick<GameDef, 'mode' | 'timeLimit' | 'theme'>, world: WorldBuilder): GameDef {
  return {
    id,
    title,
    description,
    ownerId: 'playforge',
    ownerName: 'PlayForge',
    w: world.w,
    h: world.h,
    d: world.d,
    blocks: world.toString(),
    speed: 1,
    jump: 1,
    gravity: 1,
    weather: 'clear',
    dayNight: false,
    mood: 'adventure',
    story: [],
    questions: [],
    questionTime: 10,
    published: true,
    plays: 0,
    likes: 0,
    createdAt: 0,
    updatedAt: 0,
    builtin: true,
    ...rest,
    rules: { ...defaultRules(rest.mode), ...(rest.rules ?? {}) },
  };
}

function skyObby() {
  const b = new WorldBuilder();
  b.fill(1, 0, 1, 7, 0, 7, '#'); // start island
  for (const [x, z] of [[2, 2], [4, 2], [6, 2], [2, 4], [4, 4], [6, 4]]) b.set(x, 1, z, 'S');
  b.fill(3, 0, 10, 5, 0, 11, '5');
  b.fill(3, 1, 13, 5, 1, 14, '5');
  b.set(4, 1, 17, '1');
  b.fill(4, 2, 19, 5, 2, 20, '1');
  b.fill(3, 2, 23, 6, 2, 27, '#'); // zig-zag past kill blocks
  b.set(3, 3, 24, '^').set(4, 3, 24, '^').set(5, 3, 26, '^').set(6, 3, 26, '^');
  b.set(8, 2, 27, 'J'); // jump pad up to the high platform
  b.fill(10, 7, 24, 14, 7, 29, '6');
  b.set(11, 8, 27, 'K'); // checkpoint
  b.set(17, 7, 27, '2');
  b.set(19, 8, 27, '2');
  b.set(22, 8, 27, '2');
  b.fill(24, 8, 23, 29, 8, 30, '3');
  b.set(27, 9, 27, 'F');
  return b;
}

function coinIsland() {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(5, 1, 5, 11, 1, 11, '4').fill(6, 2, 6, 10, 2, 10, '4').fill(7, 3, 7, 9, 3, 9, '4');
  b.set(8, 4, 8, 'o');
  b.fill(20, 1, 20, 26, 1, 26, '2').fill(21, 2, 21, 25, 2, 25, '2').fill(22, 3, 22, 24, 3, 24, '2');
  b.set(23, 4, 23, 'o');
  b.fill(20, 0, 5, 26, 0, 10, '^'); // lava pool
  b.set(16, 0, 27, 'J');
  b.fill(14, 5, 24, 18, 5, 26, '5');
  b.set(15, 6, 25, 'o').set(17, 6, 25, 'o');
  b.fill(12, 1, 2, 12, 2, 8, '7');
  for (const [x, z] of [
    [2, 2], [29, 2], [2, 29], [29, 29], [15, 3], [3, 15], [29, 15], [15, 30], [8, 14], [14, 8],
    [23, 14], [13, 22], [23, 2], [29, 8], [8, 29], [26, 29], [2, 8], [19, 12],
  ])
    b.set(x, 1, z, 'o');
  for (const [x, z] of [[14, 14], [17, 14], [14, 17], [17, 17], [15, 15], [16, 16]]) b.set(x, 1, z, 'S');
  return b;
}

function tagTown() {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(3, 1, 3, 8, 3, 8, '1');
  b.fill(9, 1, 4, 9, 2, 5, '8').fill(10, 1, 4, 10, 1, 5, '8');
  b.fill(23, 1, 3, 28, 4, 8, '5');
  b.fill(22, 1, 4, 22, 3, 5, '8').fill(21, 1, 4, 21, 2, 5, '8').fill(20, 1, 4, 20, 1, 5, '8');
  b.fill(3, 1, 23, 8, 2, 28, '3');
  b.fill(9, 1, 24, 9, 1, 25, '8');
  b.fill(23, 1, 23, 28, 3, 28, '6');
  b.fill(22, 1, 24, 22, 2, 25, '8').fill(21, 1, 24, 21, 1, 25, '8');
  b.fill(13, 1, 13, 18, 1, 18, '7');
  for (const [x, z] of [[11, 5], [5, 12], [26, 12], [12, 26], [19, 26], [26, 19]]) b.fill(x, 1, z, x, 3, z, '8');
  b.set(15, 1, 2, 'J');
  for (const [x, z] of [[15, 10], [16, 10], [10, 15], [10, 16], [21, 15], [21, 16], [15, 21], [16, 21]]) b.set(x, 1, z, 'S');
  return b;
}

function brawlRing() {
  const b = new WorldBuilder();
  b.fill(6, 3, 6, 25, 3, 25, '#');
  b.fill(14, 4, 14, 17, 4, 17, '6');
  b.fill(9, 4, 9, 10, 5, 10, '2').fill(21, 4, 21, 22, 5, 22, '2');
  b.fill(9, 4, 21, 10, 4, 22, '3').fill(21, 4, 9, 22, 4, 10, '3');
  b.fill(2, 5, 13, 4, 5, 18, '5').set(6, 3, 15, 'J');
  b.fill(27, 5, 13, 29, 5, 18, '5').set(25, 3, 16, 'J');
  for (const [x, z] of [[8, 8], [23, 8], [8, 23], [23, 23], [15, 8], [15, 23], [8, 15], [23, 15]]) b.set(x, 4, z, 'S');
  return b;
}

function mathDash() {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(1, 0, 1, 8, 0, 8, 'A');
  b.fill(23, 0, 1, 30, 0, 8, 'B');
  b.fill(1, 0, 23, 8, 0, 30, 'C');
  b.fill(23, 0, 23, 30, 0, 30, 'D');
  for (const [x, z] of [[11, 11], [20, 11], [11, 20], [20, 20]]) b.fill(x, 1, z, x, 2, z, '7');
  for (let x = 14; x <= 17; x++) b.set(x, 1, 14, 'S').set(x, 1, 17, 'S');
  return b;
}

function scienceJump() {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.fill(1, 0, 22, 6, 0, 29, 'A');
  b.fill(9, 0, 22, 14, 0, 29, 'B');
  b.fill(17, 0, 22, 22, 0, 29, 'C');
  b.fill(25, 0, 22, 30, 0, 29, 'D');
  for (const x of [7, 8, 15, 16, 23, 24]) b.fill(x, 1, 21, x, 1, 29, '7');
  b.fill(1, 1, 13, 30, 1, 13, '5');
  for (const x of [4, 12, 19, 27]) b.set(x, 1, 13, '.');
  b.fill(10, 1, 2, 21, 2, 6, '5');
  for (let x = 11; x <= 20; x += 3) b.set(x, 3, 3, 'S').set(x, 3, 5, 'S');
  return b;
}

function nightForest() {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  // a forest of trees: dark trunks with leafy tops
  const trees: [number, number][] = [];
  for (let z = 1; z < 31; z += 3)
    for (let x = 1; x < 31; x += 3) {
      const onPath = (Math.abs(x - 15) <= 1 && z < 22) || (z >= 20 && z <= 23) || (Math.abs(x - 27) <= 1 && z >= 20);
      const jitterX = x + ((x * 7 + z * 3) % 2);
      if (!onPath && (x * 13 + z * 7) % 5 !== 0) trees.push([jitterX, z]);
    }
  for (const [x, z] of trees) {
    b.fill(x, 1, z, x, 3, z, '8');
    b.fill(x - 1, 4, z - 1, x + 1, 5, z + 1, '4');
  }
  // thorn bushes along the path
  for (const [x, z] of [[14, 8], [16, 12], [14, 16], [10, 21], [20, 22], [26, 24]]) b.set(x, 1, z, '^');
  // fallen logs to jump over
  b.fill(13, 1, 10, 17, 1, 10, '8');
  b.fill(13, 1, 18, 17, 1, 18, '8');
  b.set(15, 1, 14, 'K');
  b.set(23, 1, 21, 'K');
  // the old shrine with the lantern flag
  b.fill(25, 1, 26, 29, 1, 30, '7');
  b.fill(25, 2, 30, 29, 4, 30, '7');
  b.set(27, 2, 28, 'F');
  for (const [x, z] of [[14, 1], [15, 1], [16, 1], [14, 3], [16, 3]]) b.set(x, 1, z, 'S');
  return b;
}

export const BUILTIN_GAMES: GameDef[] = [
  make(
    'builtin-night-forest',
    'Night Forest Escape',
    'Suspense story: the lights went out in the forest. Find the lantern shrine before midnight.',
    {
      mode: 'race',
      timeLimit: 150,
      theme: 'night',
      weather: 'wind',
      mood: 'suspense',
      story: [
        { speaker: '???', text: '…can you hear that? Something is moving between the trees.' },
        { speaker: 'Ranger Mae', text: 'Stay calm. The forest lights went out and the path is full of thorns.' },
        { speaker: 'Ranger Mae', text: 'The old shrine has the last lantern. Reach it before midnight.' },
        { speaker: '???', text: 'Don’t… look… back.' },
      ],
    },
    nightForest(),
  ),
  make('builtin-sky-obby', 'Sky Obby', 'Classic obstacle course in the sky. Mind the red kill blocks and the wind!', {
      mode: 'race', timeLimit: 120, theme: 'day', weather: 'wind', mood: 'epic',
      story: [
        { speaker: 'Captain Nova', text: 'The sky islands are drifting apart — the wind is tearing the bridges away!' },
        { speaker: 'Captain Nova', text: 'Whoever reaches the beacon flag first will be crowned Sky Runner.' },
        { speaker: 'Captain Nova', text: 'Red blocks burn. Green pads launch. Now RUN!' },
      ],
    }, skyObby()),
  make('builtin-coin-island', 'Coin Island', 'Grab more coins than everyone else. Rain falls and the sun sets as you play.', {
      mode: 'coins', timeLimit: 90, theme: 'sunset', weather: 'rain', dayNight: true, mood: 'adventure',
      story: [
        { speaker: 'Old Finn', text: 'Every year, when the sun sets in the rain, the island coughs up its gold.' },
        { speaker: 'Old Finn', text: 'Grab more coins than the others before night falls… and mind the lava pool.' },
      ],
    }, coinIsland()),
  make('builtin-tag-town', 'Tag Town', 'Rooftop tag. Whoever is IT for the shortest time wins.', {
      mode: 'tag', timeLimit: 90, theme: 'day', dayNight: true, speed: 1.1, mood: 'funny',
      story: [{ speaker: 'Mayor Wobble', text: 'Someone in town has the Sneezies! Touch another player to pass them on. Achoo!' }],
    }, tagTown()),
  make('builtin-brawl-ring', 'Brawl Ring', 'Fighting game in a thunderstorm. Punch players off the floating ring!', {
      mode: 'battle', timeLimit: 120, theme: 'night', weather: 'storm', mood: 'epic',
      story: [
        { speaker: 'Announcer', text: 'LADIES AND GENTLEBLOCKS… welcome to the STORM RING!' },
        { speaker: 'Announcer', text: 'Lightning above, nothing below. Punch your rivals off the edge!' },
        { speaker: 'Announcer', text: 'FIGHTERS… GET… READY!' },
      ],
    }, brawlRing()),
  make(
    'builtin-math-dash',
    'Math Dash',
    'School quiz: a maths question pops up, run to the pad with the right answer.',
    {
      mode: 'quiz',
      timeLimit: 120,
      theme: 'candy',
      questionTime: 10,
      mood: 'funny',
      story: [
        { speaker: 'Professor Pip', text: 'Oh no! My robot sneezed and scrambled all my maths answers!' },
        { speaker: 'Professor Pip', text: 'Run to the pad with the RIGHT answer to help me fix them. Quick!' },
      ],
      questions: [
        { q: '7 × 8 = ?', answers: ['54', '56', '63', '48'], correct: 1 },
        { q: '144 ÷ 12 = ?', answers: ['11', '14', '12', '10'], correct: 2 },
        { q: '15 + 27 = ?', answers: ['42', '32', '41', '52'], correct: 0 },
        { q: 'Which number is prime?', answers: ['21', '27', '29', '33'], correct: 2 },
        { q: '3² + 4² = ?', answers: ['49', '25', '12', '7'], correct: 1 },
        { q: 'Half of 3/4 is…', answers: ['3/8', '3/2', '1/4', '6/8'], correct: 0 },
        { q: '100 − 37 = ?', answers: ['73', '67', '63', '53'], correct: 2 },
        { q: 'How many sides does a hexagon have?', answers: ['5', '8', '7', '6'], correct: 3 },
      ],
    },
    mathDash(),
  ),
  make(
    'builtin-science-jump',
    'Science Jump',
    'School quiz in the snow: jump off the stage and run to the right answer.',
    {
      mode: 'quiz',
      timeLimit: 120,
      theme: 'snow',
      weather: 'snow',
      questionTime: 10,
      mood: 'adventure',
      story: [{ speaker: 'Dr. Frost', text: 'The snow lab’s computer froze. Only true scientists can unlock it — answer by standing on the pads!' }],
      questions: [
        { q: 'Which planet is closest to the Sun?', answers: ['Venus', 'Mercury', 'Mars', 'Earth'], correct: 1 },
        { q: 'What gas do plants take in from the air?', answers: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], correct: 2 },
        { q: 'At sea level, water boils at…', answers: ['100 °C', '50 °C', '80 °C', '150 °C'], correct: 0 },
        { q: 'How many legs does a spider have?', answers: ['6', '8', '10', '4'], correct: 1 },
        { q: 'H₂O is the formula for…', answers: ['Salt', 'Water', 'Air', 'Sugar'], correct: 1 },
        { q: 'The largest planet is…', answers: ['Saturn', 'Earth', 'Jupiter', 'Neptune'], correct: 2 },
        { q: 'Which of these is a mammal?', answers: ['Shark', 'Dolphin', 'Octopus', 'Penguin'], correct: 1 },
        { q: 'What pulls things down to the ground?', answers: ['Magnetism', 'Friction', 'Gravity', 'Wind'], correct: 2 },
      ],
    },
    scienceJump(),
  ),
];

export function findBuiltin(id: string): GameDef | undefined {
  return BUILTIN_GAMES.find((g) => g.id === id);
}

/** A new game starts from a flat baseplate with start pads and a flag. */
export function blankWorld(): string {
  const b = new WorldBuilder();
  b.fill(0, 0, 0, 31, 0, 31, '#');
  b.set(14, 1, 4, 'S').set(17, 1, 4, 'S').set(14, 1, 6, 'S').set(17, 1, 6, 'S');
  b.fill(13, 1, 26, 18, 1, 29, '3');
  b.set(15, 2, 27, 'F');
  return b.toString();
}

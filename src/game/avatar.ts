/**
 * Player avatars: a rounded character with a body colour, a face and a hat.
 * The same drawing code is used in game and in the UI, so your avatar looks the
 * same everywhere.
 */

export type FaceId = 'happy' | 'cool' | 'wink' | 'grr' | 'wow' | 'sleepy';
export type HatId = 'none' | 'cap' | 'crown' | 'cat' | 'bow' | 'wizard' | 'halo' | 'horns' | 'headphones' | 'tophat' | 'flame' | 'viking' | 'star';

export type HairId = 'short' | 'long' | 'spiky' | 'ponytail' | 'afro' | 'bun' | 'bald';
/** Body figures. 'boy'/'girl' are the free starting figure (set by the account's gender); the rest are bought. */
export type FigureId = 'boy' | 'girl' | 'robot' | 'knight' | 'ninja' | 'astronaut' | 'hero' | 'elf';
export type BackId = 'none' | 'cape' | 'angel' | 'dragon' | 'jetpack' | 'aura';
export type ToolId = 'none' | 'sword' | 'wand' | 'hammer' | 'guitar';
export type Gender = 'boy' | 'girl';

export const FIGURES: { id: FigureId; name: string; icon: string }[] = [
  { id: 'boy', name: 'Boy', icon: '👦' },
  { id: 'girl', name: 'Girl', icon: '👧' },
  { id: 'robot', name: 'Robot', icon: '🤖' },
  { id: 'knight', name: 'Knight', icon: '🛡️' },
  { id: 'ninja', name: 'Ninja', icon: '🥷' },
  { id: 'astronaut', name: 'Astronaut', icon: '👩‍🚀' },
  { id: 'hero', name: 'Superhero', icon: '🦸' },
  { id: 'elf', name: 'Forest Elf', icon: '🧝' },
];
export const BACKS: { id: BackId; name: string; icon: string }[] = [
  { id: 'none', name: 'Nothing', icon: '—' },
  { id: 'cape', name: 'Hero cape', icon: '🧣' },
  { id: 'angel', name: 'Angel wings', icon: '🪽' },
  { id: 'dragon', name: 'Dragon wings', icon: '🐉' },
  { id: 'jetpack', name: 'Jetpack', icon: '🚀' },
  { id: 'aura', name: 'Plus Aura', icon: '✨' },
];
export const TOOLS: { id: ToolId; name: string; icon: string }[] = [
  { id: 'none', name: 'Nothing', icon: '—' },
  { id: 'sword', name: 'Glow sword', icon: '🗡️' },
  { id: 'wand', name: 'Magic wand', icon: '🪄' },
  { id: 'hammer', name: 'Thunder hammer', icon: '🔨' },
  { id: 'guitar', name: 'Rock guitar', icon: '🎸' },
];
/** Figures that wear a helmet: no hair or hat shows. */
export const HELMET_FIGURES: FigureId[] = ['robot', 'knight', 'astronaut'];
export type BuildId = 'normal' | 'tall' | 'chunky' | 'small';

export interface Avatar {
  /** 'blob' = round mascot; 'human' = person built from parts. */
  style?: 'blob' | 'human';
  /** Blob: body colour. Human: shirt colour. */
  body: string;
  face: FaceId;
  hat: HatId;
  hatColor: string;
  // human parts
  skin?: string;
  hair?: HairId;
  hairColor?: string;
  sleeves?: 'short' | 'long';
  pants?: string;
  shoes?: string;
  build?: BuildId;
  figure?: FigureId;
  back?: BackId;
  tool?: ToolId;
}

export const SKIN_TONES = ['#ffe0c7', '#f6c9a3', '#e8b08a', '#d39a6a', '#b97d52', '#9a6440', '#7a4a2e', '#5a3520'];
export const HAIR_COLORS = ['#1b1b1b', '#4a2f1d', '#8a5a2b', '#d9a441', '#f2d27a', '#c0392b', '#7d3cff', '#2ec4b6', '#f1f3f5'];
export const PANTS_COLORS = ['#2b3a67', '#1d1d1d', '#5c6b73', '#7a5230', '#3a7d44', '#a23b72', '#e8e8e8', '#c9a227'];
export const HAIRS: { id: HairId; name: string }[] = [
  { id: 'short', name: 'Short' },
  { id: 'long', name: 'Long' },
  { id: 'spiky', name: 'Spiky' },
  { id: 'ponytail', name: 'Ponytail' },
  { id: 'afro', name: 'Curly' },
  { id: 'bun', name: 'Bun' },
  { id: 'bald', name: 'None' },
];
export const BUILDS: { id: BuildId; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'tall', name: 'Tall' },
  { id: 'chunky', name: 'Strong' },
  { id: 'small', name: 'Small' },
];

/** Fill in human parts so any avatar can be shown as a person. */
export function humanParts(a: Avatar) {
  return {
    skin: a.skin ?? SKIN_TONES[2],
    hair: a.hair ?? 'short',
    hairColor: a.hairColor ?? HAIR_COLORS[1],
    sleeves: a.sleeves ?? 'short',
    pants: a.pants ?? PANTS_COLORS[0],
    shoes: a.shoes ?? '#f1f3f5',
    build: a.build ?? 'normal',
  };
}

export const BODY_COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#b197fc', '#f783ac', '#f1f3f5', '#495057', '#a0522d'];
export const HAT_COLORS = ['#ff4d6d', '#4d96ff', '#ffb627', '#2ec27e', '#9b5de5', '#222222', '#ffffff'];
export const FACES: { id: FaceId; name: string }[] = [
  { id: 'happy', name: 'Happy' },
  { id: 'cool', name: 'Cool' },
  { id: 'wink', name: 'Wink' },
  { id: 'grr', name: 'Grr' },
  { id: 'wow', name: 'Wow' },
  { id: 'sleepy', name: 'Sleepy' },
];
export const HATS: { id: HatId; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'cap', name: 'Cap' },
  { id: 'crown', name: 'Crown' },
  { id: 'cat', name: 'Cat ears' },
  { id: 'bow', name: 'Bow' },
  { id: 'wizard', name: 'Wizard' },
  { id: 'halo', name: 'Halo' },
  { id: 'horns', name: 'Horns' },
  { id: 'headphones', name: 'Headphones' },
  { id: 'tophat', name: 'Top hat' },
  { id: 'flame', name: 'Flame crown' },
  { id: 'viking', name: 'Viking helmet' },
  { id: 'star', name: 'Star halo' },
];

export function randomAvatar(style: 'blob' | 'human' = 'human', gender?: Gender, rand: () => number = Math.random): Avatar {
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const g = gender ?? (rand() < 0.5 ? 'boy' : 'girl');
  return {
    style,
    figure: g,
    back: 'none',
    tool: 'none',
    body: pick(BODY_COLORS.slice(0, 9)),
    face: pick(FACES.filter((f) => f.id !== 'sleepy')).id,
    hat: pick(['none', 'cap', 'cat', 'bow'] as HatId[]),
    hatColor: pick(HAT_COLORS),
    skin: pick(SKIN_TONES),
    hair: g === 'girl' ? pick(['long', 'ponytail', 'bun', 'afro'] as HairId[]) : pick(['short', 'spiky', 'afro'] as HairId[]),
    hairColor: pick(HAIR_COLORS),
    sleeves: rand() < 0.5 ? 'short' : 'long',
    pants: pick(PANTS_COLORS),
    shoes: pick(['#f1f3f5', '#1d1d1d', '#ef476f', '#3a86ff', '#ffd166']),
    build: 'normal',
  };
}

export const DEFAULT_AVATAR: Avatar = { body: '#4dabf7', face: 'happy', hat: 'cap', hatColor: '#ff4d6d' };

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export interface AvatarPose {
  lookX?: number; // -1..1
  lookY?: number;
  blink?: boolean;
  hurt?: boolean;
  outline?: string;
  outlineWidth?: number;
}

/** A human avatar as a head-and-shoulders portrait inside the square (x, y, s, s). */
function drawHumanBust(ctx: CanvasRenderingContext2D, a0: Avatar, x: number, y: number, s: number, pose: AvatarPose) {
  const fig = a0.figure ?? 'boy';
  const suit: Partial<Record<FigureId, string>> = { ninja: '#1d1d24', astronaut: '#f1f3f5', elf: '#3a7d44', knight: '#c9d2dc', robot: '#b8c4d0' };
  const a: Avatar = { ...a0, body: suit[fig] ?? a0.body, skin: fig === 'robot' ? '#9aa7b4' : fig === 'knight' ? '#c9d2dc' : a0.skin };
  const h = humanParts(a);
  const helmet = HELMET_FIGURES.includes(fig) || fig === 'ninja';
  ctx.save();
  // back items peek out behind the shoulders
  const back = a.back ?? (fig === 'hero' ? 'cape' : 'none');
  if (back === 'angel' || back === 'dragon') {
    ctx.fillStyle = back === 'angel' ? '#ffffff' : '#7c3aed';
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.5, y + s * 0.85);
      ctx.quadraticCurveTo(x + s * (0.5 + sd * 0.62), y + s * 0.45, x + s * (0.5 + sd * 0.5), y + s * 1.05);
      ctx.closePath();
      ctx.fill();
    }
  } else if (back === 'cape') {
    ctx.fillStyle = fig === 'hero' ? '#e63946' : a.hatColor;
    rr(ctx, x + s * 0.02, y + s * 0.74, s * 0.96, s * 0.6, s * 0.2);
    ctx.fill();
  } else if (back === 'aura') {
    const g = ctx.createRadialGradient(x + s * 0.5, y + s * 0.5, s * 0.2, x + s * 0.5, y + s * 0.5, s * 0.62);
    g.addColorStop(0, 'rgba(255,210,74,0)');
    g.addColorStop(0.7, 'rgba(255,196,0,0.55)');
    g.addColorStop(1, 'rgba(255,196,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.62, 0, Math.PI * 2);
    ctx.fill();
  } else if (back === 'jetpack') {
    ctx.fillStyle = '#b0b8c1';
    ctx.fillRect(x + s * 0.02, y + s * 0.74, s * 0.12, s * 0.4);
    ctx.fillRect(x + s * 0.86, y + s * 0.74, s * 0.12, s * 0.4);
  }
  // shoulders / shirt
  ctx.fillStyle = a.body;
  rr(ctx, x + s * 0.08, y + s * 0.78, s * 0.84, s * 0.5, s * 0.22);
  ctx.fill();
  // neck
  ctx.fillStyle = h.skin;
  ctx.fillRect(x + s * 0.42, y + s * 0.66, s * 0.16, s * 0.16);
  // hair behind the head
  ctx.fillStyle = h.hairColor;
  if (helmet) {
    /* no hair under helmets and hoods */
  } else if (h.hair === 'long') {
    rr(ctx, x + s * 0.14, y + s * 0.02, s * 0.72, s * 0.86, s * 0.2);
    ctx.fill();
  }
  if (h.hair === 'afro') {
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + s * 0.32, s * 0.44, s * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (h.hair === 'ponytail') {
    ctx.beginPath();
    ctx.ellipse(x + s * 0.86, y + s * 0.4, s * 0.1, s * 0.22, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // head
  ctx.fillStyle = pose.hurt ? '#ffffff' : h.skin;
  rr(ctx, x + s * 0.2, y + s * 0.1, s * 0.6, s * 0.6, s * 0.2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.stroke();
  // hair on top
  ctx.fillStyle = h.hairColor;
  if (helmet) {
    /* helmet below */
  } else if (h.hair === 'short' || h.hair === 'long' || h.hair === 'ponytail') {
    rr(ctx, x + s * 0.18, y + s * 0.06, s * 0.64, s * 0.2, s * 0.1);
    ctx.fill();
    ctx.fillRect(x + s * 0.18, y + s * 0.14, s * 0.08, s * 0.22);
    ctx.fillRect(x + s * 0.74, y + s * 0.14, s * 0.08, s * 0.22);
  } else if (h.hair === 'spiky') {
    for (let i = 0; i < 5; i++) {
      const cx = x + s * (0.24 + i * 0.13);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.08, y + s * 0.22);
      ctx.lineTo(cx, y - s * 0.02);
      ctx.lineTo(cx + s * 0.08, y + s * 0.22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillRect(x + s * 0.18, y + s * 0.1, s * 0.64, s * 0.12);
  } else if (h.hair === 'bun') {
    rr(ctx, x + s * 0.18, y + s * 0.06, s * 0.64, s * 0.16, s * 0.08);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + s * 0.5, y + s * 0.02, s * 0.13, 0, Math.PI * 2);
    ctx.fill();
  } else if (h.hair === 'afro') {
    rr(ctx, x + s * 0.16, y + s * 0.04, s * 0.68, s * 0.18, s * 0.09);
    ctx.fill();
  }
  ctx.restore();
  if (fig !== 'robot' && fig !== 'knight') drawFace(ctx, a, x + s * 0.2, y + s * 0.1, s * 0.6, pose);
  ctx.save();
  if (fig === 'robot') {
    ctx.fillStyle = '#22e3c4';
    rr(ctx, x + s * 0.27, y + s * 0.3, s * 0.46, s * 0.12, s * 0.05);
    ctx.fill();
    ctx.fillStyle = '#9aa7b4';
    ctx.fillRect(x + s * 0.49, y - s * 0.02, s * 0.02, s * 0.12);
    ctx.fillStyle = '#ff3d7f';
    ctx.beginPath();
    ctx.arc(x + s * 0.5, y - s * 0.03, s * 0.04, 0, Math.PI * 2);
    ctx.fill();
  } else if (fig === 'knight') {
    ctx.fillStyle = '#111';
    ctx.fillRect(x + s * 0.28, y + s * 0.34, s * 0.44, s * 0.05);
    ctx.fillStyle = '#e63946';
    rr(ctx, x + s * 0.44, y - s * 0.04, s * 0.12, s * 0.18, s * 0.05);
    ctx.fill();
  } else if (fig === 'ninja') {
    ctx.fillStyle = '#1d1d24';
    rr(ctx, x + s * 0.18, y + s * 0.06, s * 0.64, s * 0.22, s * 0.1);
    ctx.fill();
    ctx.fillRect(x + s * 0.2, y + s * 0.46, s * 0.6, s * 0.24);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(x + s * 0.18, y + s * 0.24, s * 0.64, s * 0.04);
  } else if (fig === 'astronaut') {
    ctx.strokeStyle = 'rgba(190,225,255,0.9)';
    ctx.lineWidth = Math.max(1.5, s * 0.04);
    ctx.fillStyle = 'rgba(190,225,255,0.18)';
    ctx.beginPath();
    ctx.arc(x + s * 0.5, y + s * 0.4, s * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (fig === 'hero') {
    ctx.fillStyle = '#1d1d24';
    ctx.fillRect(x + s * 0.22, y + s * 0.3, s * 0.56, s * 0.08);
  } else if (fig === 'elf') {
    ctx.fillStyle = h.skin;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + s * (0.5 + sd * 0.28), y + s * 0.3);
      ctx.lineTo(x + s * (0.5 + sd * 0.44), y + s * 0.18);
      ctx.lineTo(x + s * (0.5 + sd * 0.28), y + s * 0.44);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tool = a.tool ?? 'none';
  if (tool !== 'none') {
    ctx.translate(x + s * 0.84, y + s * 0.92);
    ctx.rotate(-0.6);
    ctx.fillStyle = tool === 'sword' ? '#7cf7ff' : tool === 'wand' ? '#3b2314' : tool === 'hammer' ? '#5c4033' : '#e63946';
    ctx.fillRect(-s * 0.025, -s * 0.36, s * 0.05, s * 0.36);
    if (tool === 'wand') {
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(0, -s * 0.38, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
    } else if (tool === 'hammer') {
      ctx.fillStyle = '#9aa7b4';
      ctx.fillRect(-s * 0.1, -s * 0.44, s * 0.2, s * 0.1);
    } else if (tool === 'sword') {
      ctx.fillStyle = '#ffd24a';
      ctx.fillRect(-s * 0.08, -s * 0.02, s * 0.16, s * 0.04);
    }
  }
  ctx.restore();
  // hats
  if (a.hat !== 'none' && !helmet) {
    const hatOnly: Avatar = { ...a, style: 'blob' };
    ctx.save();
    ctx.translate(x + s * 0.2, y + s * 0.1);
    drawHatOnly(ctx, hatOnly, 0, 0, s * 0.6);
    ctx.restore();
  }
}

/** Draw an avatar whose body fills the square (x, y, s, s). Hats stick out above. */
export function drawAvatar(ctx: CanvasRenderingContext2D, a: Avatar, x: number, y: number, s: number, pose: AvatarPose = {}) {
  if (a.style === 'human') return drawHumanBust(ctx, a, x - s * 0.1, y - s * 0.12, s * 1.2, pose);
  drawBlob(ctx, a, x, y, s, pose);
}

/** Only the hat of a blob avatar (also reused on human heads). */
function drawHatOnly(ctx: CanvasRenderingContext2D, a: Avatar, x: number, y: number, s: number) {
  // Cat ears take the hair colour on a person.
  drawBlob(ctx, { ...a, body: humanParts(a).hairColor }, x, y, s, { onlyHat: true });
}

function drawBlob(ctx: CanvasRenderingContext2D, a: Avatar, x: number, y: number, s: number, pose: AvatarPose & { onlyHat?: boolean } = {}) {
  ctx.save();

  // hats that sit behind the head
  if (a.hat === 'halo') {
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = Math.max(1.5, s * 0.08);
    ctx.beginPath();
    ctx.ellipse(x + s / 2, y - s * 0.12, s * 0.32, s * 0.09, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (a.hat === 'cat' || a.hat === 'horns') {
    ctx.fillStyle = a.hat === 'cat' ? a.body : '#f1f3f5';
    for (const side of [-1, 1]) {
      const cx = x + s / 2 + side * s * 0.28;
      ctx.beginPath();
      if (a.hat === 'cat') {
        ctx.moveTo(cx - s * 0.16, y + s * 0.12);
        ctx.lineTo(cx + side * s * 0.04, y - s * 0.2);
        ctx.lineTo(cx + s * 0.16, y + s * 0.12);
      } else {
        ctx.moveTo(cx - s * 0.08, y + s * 0.06);
        ctx.quadraticCurveTo(cx + side * s * 0.2, y - s * 0.05, cx + side * s * 0.16, y - s * 0.24);
        ctx.quadraticCurveTo(cx + side * s * 0.02, y - s * 0.04, cx + s * 0.08 * side * -1 + side * s * 0.1, y + s * 0.08);
      }
      ctx.closePath();
      ctx.fill();
      if (a.hat === 'cat') {
        ctx.fillStyle = a.hatColor;
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.08, y + s * 0.08);
        ctx.lineTo(cx + side * s * 0.03, y - s * 0.1);
        ctx.lineTo(cx + s * 0.08, y + s * 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = a.body;
      }
    }
  }

  if (!pose.onlyHat) {
    // body
    ctx.fillStyle = pose.hurt ? '#ffffff' : a.body;
    rr(ctx, x, y, s, s, s * 0.3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    rr(ctx, x + s * 0.1, y + s * 0.06, s * 0.5, s * 0.22, s * 0.11);
    ctx.fill();
    ctx.strokeStyle = pose.outline ?? 'rgba(0,0,0,0.35)';
    ctx.lineWidth = pose.outlineWidth ?? Math.max(1, s * 0.06);
    rr(ctx, x, y, s, s, s * 0.3);
    ctx.stroke();
    drawFace(ctx, a, x, y, s, pose);
  }

  // hats that sit on top
  const hc = a.hatColor;
  ctx.fillStyle = hc;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = Math.max(1, s * 0.04);
  switch (a.hat) {
    case 'cap':
      ctx.beginPath();
      ctx.ellipse(x + s * 0.5, y + s * 0.1, s * 0.4, s * 0.24, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x + s * 0.5, y + s * 0.06, s * 0.62, s * 0.08);
      break;
    case 'crown': {
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.moveTo(x + s * 0.18, y + s * 0.08);
      ctx.lineTo(x + s * 0.18, y - s * 0.22);
      ctx.lineTo(x + s * 0.34, y - s * 0.06);
      ctx.lineTo(x + s * 0.5, y - s * 0.28);
      ctx.lineTo(x + s * 0.66, y - s * 0.06);
      ctx.lineTo(x + s * 0.82, y - s * 0.22);
      ctx.lineTo(x + s * 0.82, y + s * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hc;
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y - s * 0.02, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bow':
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + s * 0.72, y + s * 0.04);
        ctx.lineTo(x + s * (0.72 + side * 0.18), y - s * 0.08);
        ctx.lineTo(x + s * (0.72 + side * 0.18), y + s * 0.16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x + s * 0.72, y + s * 0.04, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'wizard':
      ctx.beginPath();
      ctx.moveTo(x + s * 0.08, y + s * 0.12);
      ctx.lineTo(x + s * 0.55, y - s * 0.55);
      ctx.lineTo(x + s * 0.92, y + s * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y - s * 0.12, s * 0.05, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'headphones':
      ctx.strokeStyle = hc;
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.3, s * 0.48, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      rr(ctx, x - s * 0.08, y + s * 0.22, s * 0.16, s * 0.3, s * 0.06);
      ctx.fill();
      rr(ctx, x + s * 0.92, y + s * 0.22, s * 0.16, s * 0.3, s * 0.06);
      ctx.fill();
      break;
    case 'tophat':
      ctx.fillRect(x + s * 0.12, y + s * 0.02, s * 0.76, s * 0.08);
      ctx.fillRect(x + s * 0.24, y - s * 0.36, s * 0.52, s * 0.4);
      ctx.fillStyle = '#ff4d6d';
      ctx.fillRect(x + s * 0.24, y - s * 0.06, s * 0.52, s * 0.07);
      break;
    case 'flame': {
      const tongue = (cx: number, h: number, col: string) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x + s * (cx - 0.12), y + s * 0.08);
        ctx.quadraticCurveTo(x + s * (cx - 0.15), y - s * h * 0.45, x + s * cx, y - s * h);
        ctx.quadraticCurveTo(x + s * (cx + 0.15), y - s * h * 0.45, x + s * (cx + 0.12), y + s * 0.08);
        ctx.closePath();
        ctx.fill();
      };
      tongue(0.28, 0.24, '#ff7a1a');
      tongue(0.72, 0.24, '#ff7a1a');
      tongue(0.5, 0.4, '#ff3d1f');
      tongue(0.5, 0.2, '#ffd43b');
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(x + s * 0.16, y + s * 0.02, s * 0.68, s * 0.09);
      break;
    }
    case 'viking':
      ctx.fillStyle = '#f1f3f5';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + s * (0.5 + side * 0.28), y + s * 0.02);
        ctx.quadraticCurveTo(x + s * (0.5 + side * 0.56), y - s * 0.02, x + s * (0.5 + side * 0.5), y - s * 0.34);
        ctx.quadraticCurveTo(x + s * (0.5 + side * 0.44), y - s * 0.1, x + s * (0.5 + side * 0.2), y - s * 0.06);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#9aa4b2';
      ctx.beginPath();
      ctx.ellipse(x + s * 0.5, y + s * 0.12, s * 0.38, s * 0.3, 0, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hc;
      ctx.fillRect(x + s * 0.12, y + s * 0.04, s * 0.76, s * 0.08);
      break;
    case 'star': {
      ctx.save();
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = s * 0.15;
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      const cx = x + s * 0.5;
      const cy = y - s * 0.2;
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 ? 0.08 : 0.19) * s;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

/** Eyes and mouth only, drawn into the square (x, y, s, s). Used for 3D characters' face texture too. */
export function drawFace(ctx: CanvasRenderingContext2D, a: Avatar, x: number, y: number, s: number, pose: AvatarPose = {}) {
  const lookX = pose.lookX ?? 0;
  const lookY = pose.lookY ?? 0;
  const ex = (side: number) => x + s * (0.5 + side * 0.18 + lookX * 0.07);
  const ey = y + s * (0.42 + lookY * 0.06);
  const dark = '#16131f';
  const closed = pose.blink || a.face === 'sleepy';
  for (const side of [-1, 1]) {
    if (a.face === 'cool') continue;
    if (closed || (a.face === 'wink' && side === 1)) {
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(ex(side) - s * 0.07, ey);
      ctx.lineTo(ex(side) + s * 0.07, ey);
      ctx.stroke();
      continue;
    }
    const r = a.face === 'wow' ? 0.13 : 0.11;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(ex(side), ey, s * r, s * (r + 0.02), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(ex(side) + lookX * s * 0.04, ey + lookY * s * 0.03, s * (a.face === 'wow' ? 0.045 : 0.055), 0, Math.PI * 2);
    ctx.fill();
    if (a.face === 'grr') {
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(ex(side) - s * 0.1 * side * -1, ey - s * 0.17);
      ctx.lineTo(ex(side) + s * 0.1 * side * -1, ey - s * 0.11);
      ctx.stroke();
    }
  }
  if (a.face === 'cool') {
    ctx.fillStyle = dark;
    rr(ctx, x + s * 0.16, ey - s * 0.09, s * 0.3, s * 0.16, s * 0.05);
    ctx.fill();
    rr(ctx, x + s * 0.54, ey - s * 0.09, s * 0.3, s * 0.16, s * 0.05);
    ctx.fill();
    ctx.fillRect(x + s * 0.44, ey - s * 0.06, s * 0.12, s * 0.04);
  }
  // mouth
  ctx.strokeStyle = dark;
  ctx.fillStyle = dark;
  ctx.lineWidth = Math.max(1, s * 0.05);
  const my = y + s * 0.7;
  const mx = x + s * (0.5 + lookX * 0.05);
  ctx.beginPath();
  if (a.face === 'wow') {
    ctx.ellipse(mx, my, s * 0.07, s * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (a.face === 'grr') {
    ctx.moveTo(mx - s * 0.12, my + s * 0.03);
    ctx.lineTo(mx + s * 0.12, my + s * 0.03);
    ctx.stroke();
  } else if (a.face === 'sleepy') {
    ctx.arc(mx, my, s * 0.05, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.arc(mx, my - s * 0.06, s * 0.12, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  }

}

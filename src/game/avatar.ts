/**
 * Player avatars: a rounded character with a body colour, a face and a hat.
 * The same drawing code is used in game and in the UI, so your avatar looks the
 * same everywhere.
 */

export type FaceId = 'happy' | 'cool' | 'wink' | 'grr' | 'wow' | 'sleepy';
export type HatId = 'none' | 'cap' | 'crown' | 'cat' | 'bow' | 'wizard' | 'halo' | 'horns' | 'headphones' | 'tophat';

export interface Avatar {
  body: string;
  face: FaceId;
  hat: HatId;
  hatColor: string;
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
];

export function randomAvatar(): Avatar {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  return {
    body: pick(BODY_COLORS.slice(0, 9)),
    face: pick(FACES).id,
    hat: pick(HATS.slice(1)).id,
    hatColor: pick(HAT_COLORS),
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

/** Draw an avatar whose body fills the square (x, y, s, s). Hats stick out above. */
export function drawAvatar(ctx: CanvasRenderingContext2D, a: Avatar, x: number, y: number, s: number, pose: AvatarPose = {}) {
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

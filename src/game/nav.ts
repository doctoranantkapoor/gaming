import { blockAt, isSolid, type Level } from './engine';
import { pathClear, reachFor, standable } from './solver';
import { B, type GameDef } from './types';

/**
 * A map of every place a player can stand and the moves between them (walks, jumps,
 * drops and jump-pad launches), using the same rules as the level checker.
 * Computer players use it to find their way to flags, coins, hills and quiz pads.
 */
export class NavGraph {
  /** Cell index of each node. */
  readonly cells: number[] = [];
  /** Node id for a cell index. */
  private nodeOf = new Map<number, number>();
  /** Outgoing moves: [target node, cost]. */
  readonly out: [number, number][][] = [];
  private incoming: [number, number][][] = [];
  private fields = new Map<string, Float64Array>();

  constructor(
    def: GameDef,
    readonly level: Level,
  ) {
    const { w, h, d } = level;
    const idx = (x: number, y: number, z: number) => (y * d + z) * w + x;
    for (let y = 1; y < h; y++)
      for (let z = 0; z < d; z++)
        for (let x = 0; x < w; x++)
          if (standable(level, x, y, z)) {
            this.nodeOf.set(idx(x, y, z), this.cells.length);
            this.cells.push(idx(x, y, z));
          }
    const reach = reachFor(def);
    // Columns that have a kill block somewhere (most don't, which keeps the checks below quick).
    const killCols = new Uint8Array(w * d);
    for (let i = 0; i < level.blocks.length; i++) if (level.blocks[i] === B.KILL) killCols[i % (w * d)] = 1;
    const anyKill = killCols.includes(1);
    const R = 5;
    for (let n = 0; n < this.cells.length; n++) {
      const [x, y, z] = this.xyz(n);
      const onPad = blockAt(level, x, y - 1, z) === B.PAD;
      const moves: [number, number][] = [];
      const yMax = Math.min(h - 1, y + (onPad ? reach.padUp : 1));
      for (let dz = -R; dz <= R; dz++)
        for (let dx = -R; dx <= R; dx++) {
          const dist = Math.hypot(dx, dz);
          if (dist > R) continue;
          const tx = x + dx, tz = z + dz;
          if (tx < 0 || tz < 0 || tx >= w || tz >= d) continue;
          for (let ty = Math.max(1, y - 8); ty <= yMax; ty++) {
            if (dx === 0 && dz === 0 && ty === y) continue;
            const t = this.nodeOf.get(idx(tx, ty, tz));
            if (t === undefined) continue;
            const dy = ty - y;
            const walk = dist <= 1.5 && dy <= 1;
            let ok: boolean;
            if (onPad && dy >= 0) ok = dy <= reach.padUp && dist <= Math.max(reach.padDist, 1.5);
            else if (dy === 0) ok = dist <= reach.sameLevel || dist <= 1.5;
            else if (dy === 1) ok = dist <= reach.upOne;
            else if (dy < 0) ok = dist <= reach.downBase + Math.min(2, -dy * 0.35) || dist <= 1.5;
            else ok = false;
            if (!ok) continue;
            const top = Math.max(y, ty);
            let clear: boolean;
            if (onPad && dy > 1) {
              clear = true;
              for (let k = y + 2; k <= ty + 1 && clear; k++) if (isSolid(level, x, k, z)) clear = false;
              clear = clear && pathClear(level, x, z, tx, tz, [ty, ty + 1]);
            } else clear = pathClear(level, x, z, tx, tz, dist <= 1.5 ? [top, top + 1] : [top + 1]);
            if (!clear) continue;
            // Bodies are wide: cutting a corner or brushing past a kill block is deadly.
            if (dist <= 1.5 && dx !== 0 && dz !== 0) {
              const cornerFree = (cx: number, cz: number) => [y, y + 1, ty, ty + 1].every((k) => !isSolid(level, cx, k, cz) && blockAt(level, cx, k, cz) !== B.KILL);
              if (!cornerFree(x + dx, z) || !cornerFree(x, z + dz)) continue;
            }
            // Jumps: a body is wide, so take-off and landing must not clip a wall corner.
            if (dist > 1.5 && !(onPad && dy > 1)) {
              const tail = Math.max(0, 1 - 1.3 / dist);
              if (!wideClear(level, x, z, tx, tz, [top + 1], 0, 1) || !wideClear(level, x, z, tx, tz, [ty], tail, 1) || !wideClear(level, x, z, tx, tz, [y], 0, Math.min(1, 0.8 / dist))) continue;
            }
            // (Walking also touches the floor layer, where lava tiles can sit beside the path.)
            if (anyKill && killNear(level, killCols, x, z, tx, tz, Math.min(y, ty) - (walk ? 1 : 0), Math.max(y, ty) + 1)) continue;
            // Walking is cheap; long jumps are risky, so they cost more.
            const cost = onPad && dy > 1 ? 3 + dist : walk ? dist + Math.max(0, dy) * 0.6 : dist * 1.8 + 2 + Math.abs(dy) * 0.3;
            moves.push([t, cost]);
          }
        }
      this.out.push(moves);
    }
    this.incoming = this.cells.map(() => []);
    this.out.forEach((moves, n) => moves.forEach(([t, c]) => this.incoming[t].push([n, c])));
  }

  xyz(n: number): [number, number, number] {
    const i = this.cells[n];
    const { w, d } = this.level;
    return [i % w, Math.floor(i / (w * d)), Math.floor(i / w) % d];
  }

  /** The node a body is standing in (or just above). */
  nodeAt(x: number, y: number, z: number): number | null {
    const { w, d } = this.level;
    const fx = Math.floor(x), fz = Math.floor(z), fy = Math.floor(y + 0.05);
    for (const dy of [0, 1, -1, 2, -2]) {
      const yy = fy + dy;
      if (yy < 1) continue;
      const n = this.nodeOf.get((yy * d + fz) * w + fx);
      if (n !== undefined) return n;
    }
    return null;
  }

  /** Cost-to-goal for every node (cached by key). Infinity = can't get there. */
  field(key: string, isGoal: (x: number, y: number, z: number) => boolean): Float64Array {
    const hit = this.fields.get(key);
    if (hit) return hit;
    // Float64 on purpose: rounding costs to Float32 breaks the "stale entry" check below.
    const dist = new Float64Array(this.cells.length).fill(Infinity);
    const heap: [number, number][] = [];
    const push = (n: number, c: number) => {
      heap.push([c, n]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    for (let n = 0; n < this.cells.length; n++) {
      const [x, y, z] = this.xyz(n);
      if (isGoal(x, y, z)) {
        dist[n] = 0;
        push(n, 0);
      }
    }
    while (heap.length) {
      const [c, n] = pop();
      if (c > dist[n]) continue;
      for (const [from, cost] of this.incoming[n]) {
        const nc = c + cost;
        if (nc < dist[from]) {
          dist[from] = nc;
          push(from, nc);
        }
      }
    }
    // Chasing makes a new goal for every spot a target stands on: keep the cache small.
    if (this.fields.size > 64) this.fields.delete(this.fields.keys().next().value!);
    this.fields.set(key, dist);
    return dist;
  }

  /** Best next node from here toward the goal of a field, or null if already there / no way. */
  nextStep(n: number, field: Float64Array): number | null {
    if (field[n] === 0 || field[n] === Infinity) return null;
    let best: number | null = null;
    let bestCost = Infinity;
    for (const [t, cost] of this.out[n]) {
      const c = cost + field[t];
      if (c < bestCost) {
        bestCost = c;
        best = t;
      }
    }
    return best;
  }

  get size() {
    return this.cells.length;
  }
}

/** Is there a kill block within a body's width of the straight line between two cell centres? */
function killNear(level: Level, killCols: Uint8Array, x: number, z: number, tx: number, tz: number, y0: number, y1: number): boolean {
  const len = Math.hypot(tx - x, tz - z);
  if (len === 0) return false;
  const px = -(tz - z) / len, pz = (tx - x) / len;
  const steps = Math.ceil(len * 4);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x + 0.5 + (tx - x) * t, cz = z + 0.5 + (tz - z) * t;
    for (const o of [-0.34, 0, 0.34]) {
      const fx = Math.floor(cx + px * o), fz = Math.floor(cz + pz * o);
      if (fx < 0 || fz < 0 || fx >= level.w || fz >= level.d || !killCols[fz * level.w + fx]) continue;
      for (let k = y0; k <= y1; k++) if (blockAt(level, fx, k, fz) === B.KILL) return true;
    }
  }
  return false;
}

/** Is the straight path between two cell centres clear of solid blocks for a whole body's width? */
function wideClear(level: Level, x: number, z: number, tx: number, tz: number, heights: number[], from: number, to: number): boolean {
  const len = Math.hypot(tx - x, tz - z);
  if (len === 0) return true;
  const px = -(tz - z) / len, pz = (tx - x) / len;
  const steps = Math.ceil(len * 5);
  for (let i = Math.ceil(from * steps); i <= Math.floor(to * steps); i++) {
    const t = i / steps;
    const cx = x + 0.5 + (tx - x) * t, cz = z + 0.5 + (tz - z) * t;
    for (const o of [-0.31, 0, 0.31]) {
      const fx = Math.floor(cx + px * o), fz = Math.floor(cz + pz * o);
      if ((fx === x && fz === z) || (fx === tx && fz === tz)) continue;
      for (const h of heights) if (isSolid(level, fx, h, fz)) return false;
    }
  }
  return true;
}

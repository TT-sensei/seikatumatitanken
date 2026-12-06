import { TILE_SIZE, type TownMapData } from '../data/townMap';
import type { PropCollider } from '../types';
import { isBoxBlocked } from './collision';

/**
 * Tap-to-move pathfinding.
 *
 * Builds a per-map walkability grid by asking the very same collision test
 * the player movement uses (isBoxBlocked with the player's footprint), then
 * runs A* over that grid. Waypoints are tile centres along the route with
 * straight runs collapsed, so the player walks centre-lines of corridors
 * exactly the way the collision box expects.
 */

interface GridCacheEntry {
  colliders: PropCollider[];
  grid: Uint8Array;
}

const gridCache = new WeakMap<TownMapData, GridCacheEntry>();

function standable(
  map: TownMapData,
  colliders: PropCollider[],
  px: number,
  py: number,
): boolean {
  // moveWithCollision tests the footprint box at (x, y - 6) with half 14x10.
  return !isBoxBlocked(px, py - 6, 14, 10, map, colliders);
}

function buildGrid(map: TownMapData, colliders: PropCollider[]): Uint8Array {
  const cached = gridCache.get(map);
  if (cached && cached.colliders === colliders) return cached.grid;
  const grid = new Uint8Array(map.cols * map.rows);
  for (let ty = 0; ty < map.rows; ty++) {
    for (let tx = 0; tx < map.cols; tx++) {
      const cx = tx * TILE_SIZE + TILE_SIZE / 2;
      const cy = ty * TILE_SIZE + TILE_SIZE / 2;
      grid[ty * map.cols + tx] = standable(map, colliders, cx, cy) ? 1 : 0;
    }
  }
  gridCache.set(map, { colliders, grid });
  return grid;
}

function nearestStandableTile(
  grid: Uint8Array,
  cols: number,
  rows: number,
  tx: number,
  ty: number,
  maxRing: number,
): { tx: number; ty: number } | null {
  if (tx >= 0 && ty >= 0 && tx < cols && ty < rows && grid[ty * cols + tx]) {
    return { tx, ty };
  }
  for (let r = 1; r <= maxRing; r++) {
    let best: { tx: number; ty: number } | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        if (!grid[ny * cols + nx]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = { tx: nx, ty: ny };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Finds a walking route from (sx, sy) to (dx, dy) in world coordinates.
 * Returns world-space waypoints (excluding the start), or null when no
 * route exists. Tapping a solid spot (water, a building) snaps the goal to
 * the nearest standable tile; when the exact tap point itself is standable
 * it is used as the final waypoint.
 */
export function findTapPath(
  map: TownMapData,
  colliders: PropCollider[],
  sx: number,
  sy: number,
  dx: number,
  dy: number,
): { x: number; y: number }[] | null {
  const grid = buildGrid(map, colliders);
  const cols = map.cols;
  const rows = map.rows;

  const startTile = nearestStandableTile(
    grid,
    cols,
    rows,
    Math.floor(sx / TILE_SIZE),
    Math.floor(sy / TILE_SIZE),
    3,
  );
  const goalTile = nearestStandableTile(
    grid,
    cols,
    rows,
    Math.floor(dx / TILE_SIZE),
    Math.floor(dy / TILE_SIZE),
    6,
  );
  if (!startTile || !goalTile) return null;

  const goalPointStandable = standable(map, colliders, dx, dy);
  const goalCenter = {
    x: goalTile.tx * TILE_SIZE + TILE_SIZE / 2,
    y: goalTile.ty * TILE_SIZE + TILE_SIZE / 2,
  };

  if (startTile.tx === goalTile.tx && startTile.ty === goalTile.ty) {
    return [goalPointStandable ? { x: dx, y: dy } : goalCenter];
  }

  const total = cols * rows;
  const startIdx = startTile.ty * cols + startTile.tx;
  const goalIdx = goalTile.ty * cols + goalTile.tx;
  const gScore = new Float64Array(total).fill(Infinity);
  const fScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heuristic = (idx: number): number => {
    const x = idx % cols;
    const y = Math.floor(idx / cols);
    return Math.abs(x - goalTile.tx) + Math.abs(y - goalTile.ty);
  };

  const heap: number[] = [];
  const heapPush = (idx: number): void => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]] <= fScore[heap[i]]) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };
  const heapPop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && fScore[heap[l]] < fScore[heap[m]]) m = l;
        if (r < heap.length && fScore[heap[r]] < fScore[heap[m]]) m = r;
        if (m === i) break;
        const tmp = heap[m];
        heap[m] = heap[i];
        heap[i] = tmp;
        i = m;
      }
    }
    return top;
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(startIdx);
  heapPush(startIdx);

  const DIRS: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let found = false;
  while (heap.length > 0) {
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    for (const [ddx, ddy] of DIRS) {
      const nx = cx + ddx;
      const ny = cy + ddy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (!grid[nIdx] || closed[nIdx]) continue;
      const ng = gScore[cur] + 1;
      if (ng < gScore[nIdx]) {
        gScore[nIdx] = ng;
        fScore[nIdx] = ng + heuristic(nIdx);
        cameFrom[nIdx] = cur;
        heapPush(nIdx);
      }
    }
  }
  if (!found) return null;

  const tiles: { tx: number; ty: number }[] = [];
  let cur = goalIdx;
  for (;;) {
    tiles.push({ tx: cur % cols, ty: Math.floor(cur / cols) });
    if (cur === startIdx) break;
    cur = cameFrom[cur];
    if (cur < 0) return null;
  }
  tiles.reverse();

  // Waypoints: the start tile's centre first (re-centres the player in the
  // corridor), then every tile where the route changes direction, then the
  // goal. Centres keep the footprint box inside standable tiles.
  const pts: { x: number; y: number }[] = [];
  pts.push({
    x: tiles[0].tx * TILE_SIZE + TILE_SIZE / 2,
    y: tiles[0].ty * TILE_SIZE + TILE_SIZE / 2,
  });
  for (let i = 1; i < tiles.length; i++) {
    const prev = tiles[i - 1];
    const t = tiles[i];
    const next = tiles[i + 1];
    const isLast = i === tiles.length - 1;
    const dirChanges = next
      ? Math.sign(next.tx - t.tx) !== Math.sign(t.tx - prev.tx) ||
        Math.sign(next.ty - t.ty) !== Math.sign(t.ty - prev.ty)
      : false;
    if (isLast || dirChanges) {
      pts.push({
        x: t.tx * TILE_SIZE + TILE_SIZE / 2,
        y: t.ty * TILE_SIZE + TILE_SIZE / 2,
      });
    }
  }
  if (goalPointStandable) {
    pts[pts.length - 1] = { x: dx, y: dy };
  }
  return pts.length > 0 ? pts : null;
}

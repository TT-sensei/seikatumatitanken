import type { PropCollider, WorldProp } from '../types';
import { TILE_SIZE, type TownMapData } from '../data/townMap';

export function buildPropColliders(props: WorldProp[]): PropCollider[] {
  const colliders: PropCollider[] = [];
  for (const p of props) {
    if (!p.solid) continue;
    const inset = p.colliderInset ?? {};
    const left = inset.left ?? 4;
    const right = inset.right ?? 4;
    const top = inset.top ?? 8;
    const bottom = inset.bottom ?? 4;
    const x = p.tx * TILE_SIZE + left;
    const y = p.ty * TILE_SIZE + top;
    const w = Math.max(8, p.wTiles * TILE_SIZE - left - right);
    const h = Math.max(8, p.hTiles * TILE_SIZE - top - bottom);
    colliders.push({ x, y, w, h });
  }
  return colliders;
}

export function isBoxBlocked(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  map: TownMapData,
  colliders: PropCollider[],
): boolean {
  const minX = cx - halfW;
  const maxX = cx + halfW;
  const minY = cy - halfH;
  const maxY = cy + halfH;

  if (minX < TILE_SIZE * 0.6 || maxX > (map.cols - 0.6) * TILE_SIZE) return true;
  if (minY < TILE_SIZE * 0.8 || maxY > (map.rows - 0.8) * TILE_SIZE) return true;

  const tx0 = Math.max(0, Math.floor(minX / TILE_SIZE));
  const tx1 = Math.min(map.cols - 1, Math.floor(maxX / TILE_SIZE));
  const ty0 = Math.max(0, Math.floor(minY / TILE_SIZE));
  const ty1 = Math.min(map.rows - 1, Math.floor(maxY / TILE_SIZE));

  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (map.solidTiles[ty][tx]) return true;
    }
  }

  for (const c of colliders) {
    if (maxX > c.x && minX < c.x + c.w && maxY > c.y && minY < c.y + c.h) {
      return true;
    }
  }
  return false;
}

/**
 * Moves a character footprint (centered at feet: x, y - 6) with axis-separated
 * sliding so walking along buildings, fences, and water feels smooth.
 */
export function moveWithCollision(
  x: number,
  y: number,
  dx: number,
  dy: number,
  map: TownMapData,
  colliders: PropCollider[],
): { x: number; y: number } {
  const halfW = 14;
  const halfH = 10;
  const footOffset = -6;

  let nx = x;
  let ny = y;

  if (dx !== 0) {
    if (!isBoxBlocked(nx + dx, ny + footOffset, halfW, halfH, map, colliders)) {
      nx += dx;
    }
  }
  if (dy !== 0) {
    if (!isBoxBlocked(nx, ny + dy + footOffset, halfW, halfH, map, colliders)) {
      ny += dy;
    }
  }
  return { x: nx, y: ny };
}

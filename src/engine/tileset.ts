import type { TileKind } from '../data/townMap';
import { registerExtraAssets } from './extraSprites';
import { applyIllustratedBrushup } from './illustratedArt';
import { registerTownExtraProps } from './townExtraProps';
import { registerTownLifeV14Props } from './townLifeV14Props';
import { registerTownV15Props } from './townV15Props';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export interface PixelAssets {
  tiles: Record<TileKind, HTMLCanvasElement[]>;
  props: Record<string, HTMLCanvasElement>;
}

function buildTileVariants(kind: TileKind): HTMLCanvasElement[] {
  const variants: HTMLCanvasElement[] = [];
  const count = kind === 'water' ? 3 : kind === 'grass' ? 2 : 1;

  for (let v = 0; v < count; v++) {
    const [c, ctx] = makeCanvas(16, 16);
    if (kind === 'grass' || kind === 'grass_flower' || kind === 'clover') {
      px(ctx, 0, 0, 16, 16, '#7ec868');
      // Rich pixel grass blades
      const blades = v === 0 ? [[2, 3], [9, 6], [13, 12], [5, 13]] : [[4, 2], [11, 5], [7, 10], [1, 13]];
      for (const [bx, by] of blades) {
        px(ctx, bx, by, 1, 2, '#64b04f');
        px(ctx, bx + 1, by + 1, 1, 1, '#98de7c');
      }
      if (kind === 'grass_flower') {
        px(ctx, 3, 4, 3, 3, '#fff6a8');
        px(ctx, 4, 5, 1, 1, '#f08a24');
        px(ctx, 11, 10, 3, 3, '#ffd2e1');
        px(ctx, 12, 11, 1, 1, '#e85d8a');
      }
      if (kind === 'clover') {
        for (const [cx, cy] of [[4, 4], [10, 7], [6, 12], [12, 13]]) {
          px(ctx, cx, cy, 2, 2, '#57a446');
          px(ctx, cx + 1, cy - 1, 1, 1, '#f4f9ee');
        }
      }
    } else if (kind === 'dirt_path') {
      px(ctx, 0, 0, 16, 16, '#e2c18c');
      px(ctx, 2, 3, 2, 1, '#cfa86f');
      px(ctx, 10, 6, 3, 1, '#cfa86f');
      px(ctx, 5, 11, 2, 2, '#d5b078');
      px(ctx, 12, 12, 2, 1, '#edd2a4');
      px(ctx, 1, 9, 1, 1, '#edd2a4');
    } else if (kind === 'stone_plaza') {
      px(ctx, 0, 0, 16, 16, '#e6dfd3');
      // Cobblestone grid
      px(ctx, 0, 7, 16, 1, '#cfc5b4');
      px(ctx, 0, 15, 16, 1, '#cfc5b4');
      px(ctx, 7, 0, 1, 7, '#cfc5b4');
      px(ctx, 15, 8, 1, 7, '#cfc5b4');
      px(ctx, 1, 1, 5, 1, '#f4efe6');
      px(ctx, 9, 9, 5, 1, '#f4efe6');
      px(ctx, 3, 11, 2, 1, '#d8cfc0');
    } else if (kind === 'stone_trim') {
      px(ctx, 0, 0, 16, 16, '#d9cbb8');
      px(ctx, 0, 0, 16, 1, '#c0ae97');
      px(ctx, 0, 8, 16, 1, '#c0ae97');
      px(ctx, 4, 1, 1, 7, '#c0ae97');
      px(ctx, 12, 9, 1, 7, '#c0ae97');
      px(ctx, 1, 2, 2, 1, '#eee4d5');
    } else if (kind === 'residential_road') {
      px(ctx, 0, 0, 16, 16, '#d8ccb8');
      px(ctx, 2, 2, 4, 2, '#cbbeaa');
      px(ctx, 9, 5, 5, 2, '#cbbeaa');
      px(ctx, 3, 10, 4, 2, '#e4dac9');
      px(ctx, 11, 12, 3, 2, '#cbbeaa');
    } else if (kind === 'arcade_floor') {
      px(ctx, 0, 0, 16, 16, '#f0d8c0');
      px(ctx, 0, 0, 8, 8, '#e8c4a4');
      px(ctx, 8, 8, 8, 8, '#e8c4a4');
      px(ctx, 0, 7, 16, 1, '#cfa481');
      px(ctx, 7, 0, 1, 16, '#cfa481');
    } else if (kind === 'water') {
      px(ctx, 0, 0, 16, 16, '#4fa9d8');
      px(ctx, 0, 0, 16, 2, '#6ec3ec');
      const shift = v * 4;
      px(ctx, (2 + shift) % 13, 4, 4, 1, '#9ae0fa');
      px(ctx, (9 + shift) % 12, 10, 5, 1, '#9ae0fa');
      px(ctx, (5 + shift) % 13, 13, 3, 1, '#3b8fc2');
    } else if (kind === 'dock') {
      px(ctx, 0, 0, 16, 16, '#b37944');
      for (let y = 0; y < 16; y += 4) {
        px(ctx, 0, y, 16, 1, '#7d4f27');
        px(ctx, 0, y + 1, 16, 1, '#cb8e56');
      }
      px(ctx, 2, 2, 1, 1, '#543318');
      px(ctx, 13, 2, 1, 1, '#543318');
      px(ctx, 2, 14, 1, 1, '#543318');
      px(ctx, 13, 14, 1, 1, '#543318');
    } else if (kind === 'sand') {
      px(ctx, 0, 0, 16, 16, '#f0d79c');
      px(ctx, 3, 4, 1, 1, '#d8b775');
      px(ctx, 11, 9, 2, 1, '#d8b775');
      px(ctx, 6, 13, 1, 1, '#fae7b9');
    } else if (kind === 'forest_floor') {
      px(ctx, 0, 0, 16, 16, '#5c9f4e');
      const tufts = v === 0 ? [[3, 2], [11, 5], [6, 11], [13, 13]] : [[2, 5], [9, 3], [12, 10], [5, 14]];
      for (const [bx, by] of tufts) {
        px(ctx, bx, by, 2, 2, '#48843d');
        px(ctx, bx + 1, by, 1, 1, '#75ba62');
      }
      px(ctx, 8, 8, 1, 1, '#9f7d4d');
    } else if (kind === 'bridge') {
      px(ctx, 0, 0, 16, 16, '#bd8249');
      for (let y = 0; y < 16; y += 4) {
        px(ctx, 0, y, 16, 1, '#7e4f24');
        px(ctx, 0, y + 1, 16, 1, '#d69c60');
      }
      px(ctx, 0, 0, 1, 16, '#6e421d');
      px(ctx, 15, 0, 1, 16, '#6e421d');
      px(ctx, 2, 2, 1, 1, '#543114');
      px(ctx, 13, 10, 1, 1, '#543114');
    } else if (kind === 'wood_floor') {
      px(ctx, 0, 0, 16, 16, '#d9b587');
      px(ctx, 0, 7, 16, 1, '#bc9564');
      px(ctx, 0, 15, 16, 1, '#bc9564');
      px(ctx, 8, 0, 1, 7, '#bc9564');
      px(ctx, 4, 8, 1, 7, '#bc9564');
      px(ctx, 1, 2, 5, 1, '#e8caa1');
      px(ctx, 6, 10, 6, 1, '#e8caa1');
    } else if (kind === 'school_ground') {
      px(ctx, 0, 0, 16, 16, '#e7cb93');
      px(ctx, 2, 4, 2, 1, '#d3b276');
      px(ctx, 10, 7, 2, 1, '#d3b276');
      px(ctx, 5, 12, 2, 1, '#f2ddb0');
      px(ctx, 12, 13, 1, 1, '#d3b276');
    } else if (kind === 'asphalt') {
      px(ctx, 0, 0, 16, 16, '#8d96a1');
      px(ctx, 3, 3, 2, 1, '#7d8691');
      px(ctx, 11, 8, 2, 1, '#9ca5b0');
      px(ctx, 6, 13, 2, 1, '#7d8691');
    } else if (kind === 'crosswalk') {
      px(ctx, 0, 0, 16, 16, '#8d96a1');
      px(ctx, 1, 2, 14, 3, '#f7f8fa');
      px(ctx, 1, 9, 14, 3, '#f7f8fa');
    } else if (kind === 'platform') {
      px(ctx, 0, 0, 16, 16, '#d2d5da');
      px(ctx, 0, 0, 16, 1, '#b8bdc5');
      px(ctx, 0, 12, 16, 3, '#f2c94c'); // yellow tactile line
      px(ctx, 0, 15, 16, 1, '#8c929c');
    } else if (kind === 'rail_track') {
      px(ctx, 0, 0, 16, 16, '#8f887f');
      // Wooden sleepers
      for (let x = 1; x < 16; x += 4) {
        px(ctx, x, 2, 2, 12, '#694c35');
      }
      // Steel rails
      px(ctx, 0, 4, 16, 2, '#c8d0d8');
      px(ctx, 0, 10, 16, 2, '#c8d0d8');
      px(ctx, 0, 5, 16, 1, '#7a848e');
      px(ctx, 0, 11, 16, 1, '#7a848e');
    }
    variants.push(c);
  }
  return variants;
}

function drawHouse(roof: string, roofDark: string, wall: string): HTMLCanvasElement {
  // 4x3 tiles -> 64x48 pixel art
  const [c, ctx] = makeCanvas(64, 48);
  // Shadow
  px(ctx, 4, 44, 56, 4, 'rgba(30,30,40,0.22)');
  // Walls
  px(ctx, 6, 22, 52, 23, wall);
  px(ctx, 6, 42, 52, 3, '#b8a996');
  // Pitched roof
  for (let row = 0; row < 20; row++) {
    const inset = Math.max(0, 16 - row);
    px(ctx, 2 + Math.floor(inset / 2), 3 + row, 60 - inset, 1, row % 4 === 3 ? roofDark : roof);
  }
  px(ctx, 4, 21, 56, 2, roofDark);
  // Chimney
  px(ctx, 46, 2, 6, 10, '#8d5b4c');
  px(ctx, 45, 2, 8, 2, '#694034');
  // Door
  px(ctx, 27, 29, 10, 16, '#7a4b2a');
  px(ctx, 28, 30, 8, 14, '#9a633b');
  px(ctx, 34, 37, 2, 2, '#f4d06f');
  // Windows
  for (const wx of [12, 43]) {
    px(ctx, wx, 28, 9, 9, '#5e493a');
    px(ctx, wx + 1, 29, 7, 7, '#9ce0ff');
    px(ctx, wx + 4, 29, 1, 7, '#f8f6ef');
    px(ctx, wx + 1, 32, 7, 1, '#f8f6ef');
    px(ctx, wx - 1, 37, 11, 2, '#8b5e3c');
  }
  return c;
}

function drawShop(awningA: string, awningB: string, wall: string, signColor: string): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(64, 48);
  px(ctx, 2, 44, 60, 4, 'rgba(30,30,40,0.22)');
  // Upper facade
  px(ctx, 4, 4, 56, 41, wall);
  px(ctx, 4, 4, 56, 4, awningB);
  // Signboard
  px(ctx, 16, 10, 32, 8, '#5b3c25');
  px(ctx, 17, 11, 30, 6, signColor);
  // Striped awning
  for (let x = 2; x < 62; x += 6) {
    px(ctx, x, 20, 3, 7, awningA);
    px(ctx, x + 3, 20, 3, 7, awningB);
  }
  px(ctx, 2, 27, 60, 2, 'rgba(0,0,0,0.18)');
  // Display window + door
  px(ctx, 10, 30, 22, 12, '#5e493a');
  px(ctx, 11, 31, 20, 10, '#fff4cf');
  px(ctx, 14, 34, 4, 4, awningA);
  px(ctx, 21, 34, 6, 4, '#f0a64b');
  px(ctx, 40, 29, 12, 16, '#6e4527');
  px(ctx, 41, 30, 10, 14, '#8d5a34');
  px(ctx, 43, 32, 6, 5, '#bdeaff');
  return c;
}

function drawTree(foliage: string, foliageHi: string, foliageLo: string, big = false): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);
  px(ctx, 7, 27, 18, 4, 'rgba(20,40,20,0.24)');
  px(ctx, 13, 18, 6, 11, '#7c4f2b');
  px(ctx, 14, 19, 2, 9, '#9c683e');
  // Canopy with subtle scalloped pixel outline
  const r = big ? 13 : 11;
  const cx = 16;
  const cy = big ? 12 : 13;
  for (let y = 1; y < 24; y++) {
    for (let x = 2; x < 30; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.15);
      if (d <= r) {
        if (d > r - 1.1) px(ctx, x, y, 1, 1, '#265c2d');
        else if (y < cy - 3 && x < cx + 3 && (x + y) % 3 !== 0) px(ctx, x, y, 1, 1, foliageHi);
        else if (y > cy + 4) px(ctx, x, y, 1, 1, foliageLo);
        else px(ctx, x, y, 1, 1, foliage);
      }
    }
  }
  return c;
}

export function createPixelAssets(): PixelAssets {
  const tileKinds: TileKind[] = [
    'grass',
    'grass_flower',
    'clover',
    'forest_floor',
    'dirt_path',
    'stone_plaza',
    'stone_trim',
    'wood_floor',
    'school_ground',
    'residential_road',
    'arcade_floor',
    'asphalt',
    'crosswalk',
    'platform',
    'rail_track',
    'water',
    'bridge',
    'dock',
    'sand',
  ];
  const tiles = {} as Record<TileKind, HTMLCanvasElement[]>;
  for (const k of tileKinds) {
    tiles[k] = buildTileVariants(k);
  }

  const props: Record<string, HTMLCanvasElement> = {};

  props['tree_oak'] = drawTree('#4ea34b', '#74c864', '#387e38');
  props['tree_round'] = drawTree('#58af65', '#82d686', '#3d874a');
  props['bigtree'] = drawTree('#3f964e', '#6bc46d', '#2d703b', true);

  // Hedge
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 1, 3, 30, 12, '#387b3c');
    px(ctx, 2, 2, 28, 9, '#55a852');
    px(ctx, 4, 3, 8, 3, '#7ad06e');
    px(ctx, 18, 4, 8, 3, '#7ad06e');
    props['hedge'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 1, 12, 30, '#387b3c');
    px(ctx, 3, 2, 10, 26, '#55a852');
    px(ctx, 5, 4, 4, 6, '#7ad06e');
    props['hedge_v'] = c;
  }

  // Houses & Shops
  props['house_red'] = drawHouse('#d95f4b', '#a84132', '#fff4e3');
  props['house_blue'] = drawHouse('#4e8fd6', '#3469a6', '#f4f8ff');
  props['house_green'] = drawHouse('#5aa874', '#3d7d53', '#f7f5e8');
  props['house_amber'] = drawHouse('#e09a3e', '#b37224', '#fff5e6');

  props['shop_bakery'] = drawShop('#e87846', '#fff2dc', '#ffe9ce', '#f8d288');
  props['shop_books'] = drawShop('#4f86c6', '#eef6ff', '#f3eadb', '#b5dcff');
  props['shop_sweets'] = drawShop('#eb6f8a', '#fff0f4', '#fff4e8', '#ffd2dc');
  props['shop_veggie'] = drawShop('#5cb35c', '#f2ffe8', '#f6efd8', '#c6f09e');

  // Fountain (48x48 pixel art -> 3x3 tiles)
  {
    const [c, ctx] = makeCanvas(48, 48);
    px(ctx, 4, 14, 40, 28, '#9e978e');
    px(ctx, 6, 16, 36, 24, '#cfc7bc');
    px(ctx, 8, 18, 32, 20, '#4caee0');
    px(ctx, 10, 20, 28, 16, '#6cc8f2');
    // Center pedestal
    px(ctx, 19, 10, 10, 18, '#b5ada1');
    px(ctx, 16, 16, 16, 4, '#dfd8ce');
    px(ctx, 21, 6, 6, 6, '#e8e2d8');
    // Water spout
    px(ctx, 22, 2, 4, 6, '#bcecff');
    px(ctx, 19, 4, 2, 4, '#dff6ff');
    px(ctx, 27, 4, 2, 4, '#dff6ff');
    props['fountain'] = c;
  }

  // Bulletin board (32x16)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 4, 11, 3, 5, '#6e4526');
    px(ctx, 25, 11, 3, 5, '#6e4526');
    px(ctx, 2, 1, 28, 12, '#8b5a33');
    px(ctx, 4, 3, 24, 8, '#f0d8a8');
    px(ctx, 6, 4, 6, 5, '#ffffff');
    px(ctx, 14, 4, 6, 4, '#ffd2d2');
    px(ctx, 22, 4, 4, 5, '#cce8ff');
    props['bulletin'] = c;
  }

  // Bench (32x16)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 12, 26, 3, 'rgba(0,0,0,0.2)');
    px(ctx, 4, 3, 24, 5, '#b8743e');
    px(ctx, 4, 8, 24, 4, '#9a5b2c');
    px(ctx, 6, 11, 2, 4, '#543318');
    px(ctx, 24, 11, 2, 4, '#543318');
    props['bench'] = c;
  }

  // Flowerbed (48x16)
  {
    const [c, ctx] = makeCanvas(48, 16);
    px(ctx, 1, 2, 46, 12, '#8b5e3c');
    px(ctx, 2, 3, 44, 10, '#624129');
    const cols = ['#ff5f6d', '#ffd447', '#ff85b3', '#ff5f6d', '#ffd447', '#ff85b3'];
    for (let i = 0; i < 6; i++) {
      const fx = 5 + i * 7;
      px(ctx, fx, 7, 3, 4, '#4ca64c');
      px(ctx, fx - 1, 4, 4, 4, cols[i]);
    }
    props['flowerbed'] = c;
  }

  // Swing (32x32)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 4, 27, 24, 3, 'rgba(0,0,0,0.18)');
    px(ctx, 5, 4, 2, 24, '#d9534f');
    px(ctx, 25, 4, 2, 24, '#d9534f');
    px(ctx, 4, 4, 24, 3, '#f0ad4e');
    px(ctx, 11, 7, 1, 14, '#777');
    px(ctx, 15, 7, 1, 14, '#777');
    px(ctx, 10, 21, 7, 2, '#5bc0de');
    px(ctx, 20, 7, 1, 14, '#777');
    px(ctx, 22, 7, 1, 14, '#777');
    px(ctx, 19, 21, 5, 2, '#5bc0de');
    props['swing'] = c;
  }

  // Slide (32x32)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 4, 27, 24, 3, 'rgba(0,0,0,0.18)');
    px(ctx, 6, 8, 2, 20, '#3b82f6');
    px(ctx, 12, 8, 2, 20, '#3b82f6');
    px(ctx, 6, 8, 8, 3, '#fbbf24');
    for (let i = 0; i < 14; i++) {
      px(ctx, 12 + i, 10 + i, 4, 3, '#f59e0b');
    }
    props['slide'] = c;
  }

  // Mailbox (16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 13, 6, 2, 'rgba(0,0,0,0.2)');
    px(ctx, 6, 4, 4, 10, '#d93838');
    px(ctx, 5, 3, 6, 3, '#eb4c4c');
    px(ctx, 6, 6, 4, 1, '#551212');
    props['mailbox'] = c;
  }

  // Curve mirror (16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 6, 2, 9, '#f29e2e');
    px(ctx, 4, 1, 8, 7, '#f29e2e');
    px(ctx, 5, 2, 6, 5, '#bfe9ff');
    px(ctx, 6, 3, 2, 2, '#ffffff');
    props['mirror'] = c;
  }

  // Sundial (16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 12, 10, 3, '#9e978e');
    px(ctx, 5, 6, 6, 7, '#cfc7bc');
    px(ctx, 4, 4, 8, 3, '#f4d06f');
    px(ctx, 7, 2, 2, 3, '#7a5c2e');
    props['sundial'] = c;
  }

  // Hydrangea & potted plant & planter & signpost & lamp & recycling & crates & crepe stall & vending & arcade arch
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 11, 10, 4, '#9a5b32');
    px(ctx, 2, 4, 12, 8, '#4ea34b');
    px(ctx, 3, 4, 4, 4, '#6aa6f8');
    px(ctx, 9, 5, 4, 4, '#9b7cf7');
    px(ctx, 6, 3, 4, 3, '#88c5ff');
    props['hydrangea'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 10, 8, 5, '#b86c3e');
    px(ctx, 3, 4, 10, 7, '#58af52');
    px(ctx, 5, 5, 2, 2, '#ff7788');
    props['potted_plant'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 2, 8, 12, 7, '#a87c52');
    px(ctx, 2, 4, 12, 5, '#59ab52');
    px(ctx, 4, 3, 3, 3, '#ffd447');
    px(ctx, 9, 4, 3, 3, '#ff6f7d');
    props['planter'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 6, 2, 9, '#7a4b2a');
    px(ctx, 2, 2, 12, 5, '#d9a466');
    px(ctx, 3, 3, 10, 3, '#f6dfb8');
    props['signpost'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 6, 27, 4, 3, '#3b424d');
    px(ctx, 7, 8, 2, 20, '#4f5866');
    px(ctx, 5, 3, 6, 6, '#ffeaa0');
    px(ctx, 4, 2, 8, 2, '#3b424d');
    props['lamp'] = c;
  }
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 3, 8, 12, '#4ea3f0');
    px(ctx, 12, 3, 8, 12, '#58b368');
    px(ctx, 22, 3, 8, 12, '#f0b84e');
    px(ctx, 4, 6, 4, 3, '#ffffff');
    px(ctx, 14, 6, 4, 3, '#ffffff');
    px(ctx, 24, 6, 4, 3, '#ffffff');
    props['recycling'] = c;
  }
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 4, 12, 11, '#b8743e');
    px(ctx, 4, 5, 8, 5, '#e63946');
    px(ctx, 18, 4, 12, 11, '#b8743e');
    px(ctx, 20, 5, 8, 5, '#52b788');
    props['veggie_crates'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 4, 8, 11, '#8b5a33');
    px(ctx, 5, 5, 6, 6, '#fff2d6');
    px(ctx, 6, 7, 4, 2, '#e87846');
    props['bakery_sign'] = c;
  }
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 16, 40, 14, '#e6a868');
    px(ctx, 4, 22, 40, 8, '#c27e42');
    for (let x = 2; x < 46; x += 6) {
      px(ctx, x, 4, 3, 8, '#f06478');
      px(ctx, x + 3, 4, 3, 8, '#ffffff');
    }
    px(ctx, 6, 12, 2, 6, '#7a4b2a');
    px(ctx, 40, 12, 2, 6, '#7a4b2a');
    props['stall_crepe'] = c;
  }
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 4, 12, 26, '#e04f5f');
    px(ctx, 4, 7, 8, 10, '#d8f3ff');
    px(ctx, 4, 22, 8, 5, '#333a44');
    props['vending'] = c;
  }
  {
    const [c, ctx] = makeCanvas(32, 16);
    // Decorative banner/skylight reflection floor strip
    px(ctx, 2, 2, 28, 12, 'rgba(255, 248, 200, 0.45)');
    px(ctx, 5, 4, 6, 8, 'rgba(180, 235, 255, 0.5)');
    px(ctx, 21, 4, 6, 8, 'rgba(180, 235, 255, 0.5)');
    props['arcade_arch'] = c;
  }

  // Wooden fence
  {
    const [c, ctx] = makeCanvas(48, 16);
    px(ctx, 0, 12, 48, 3, 'rgba(0,0,0,0.14)');
    px(ctx, 0, 5, 48, 2, '#c89b68');
    px(ctx, 0, 9, 48, 2, '#b08250');
    for (let x = 2; x < 48; x += 8) {
      px(ctx, x, 3, 3, 11, '#a67644');
      px(ctx, x, 3, 2, 2, '#dfb585');
    }
    props['fence_h'] = c;
  }

  // Pine tree (Forest)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 8, 27, 16, 4, 'rgba(15,35,18,0.25)');
    px(ctx, 13, 21, 6, 8, '#6b4226');
    for (let tier = 0; tier < 3; tier++) {
      const topY = 2 + tier * 6;
      const halfBase = 6 + tier * 3;
      for (let r = 0; r < 9; r++) {
        const w = Math.max(2, Math.round(((r + 1) / 9) * halfBase * 2));
        const x0 = 16 - Math.floor(w / 2);
        px(ctx, x0, topY + r, w, 1, r < 3 ? '#3b8c52' : r > 6 ? '#1f5932' : '#2c7342');
      }
    }
    props['tree_pine'] = c;
  }

  // Acorn oak tree (Forest)
  {
    const c = drawTree('#4f9c46', '#7ac75e', '#357431', true);
    const ctx = c.getContext('2d')!;
    // Fallen acorns at base
    for (const [ax, ay] of [[7, 26], [11, 28], [21, 27], [24, 25]]) {
      px(ctx, ax, ay, 3, 2, '#8b5a2b');
      px(ctx, ax, ay - 1, 3, 1, '#5c3a1a');
    }
    props['acorn_tree'] = c;
  }

  // Willow tree (Riverside)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 6, 27, 20, 4, 'rgba(15,40,30,0.22)');
    px(ctx, 13, 17, 6, 12, '#7d5638');
    px(ctx, 5, 4, 22, 12, '#62b86d');
    px(ctx, 8, 2, 16, 8, '#85d68a');
    for (let x = 5; x <= 25; x += 3) {
      const len = 8 + ((x * 7) % 6);
      px(ctx, x, 13, 2, len, x % 2 === 0 ? '#4ca358' : '#73c97b');
    }
    props['willow_tree'] = c;
  }

  // Ginkgo tree (Library)
  props['ginkgo_tree'] = drawTree('#d8b83c', '#f5da64', '#b08e24', true);

  // Birdhouse (Forest)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 8, 2, 7, '#6b4226');
    px(ctx, 4, 4, 8, 6, '#d9a466');
    px(ctx, 3, 3, 10, 2, '#8b5a33');
    px(ctx, 5, 2, 6, 1, '#8b5a33');
    px(ctx, 7, 6, 2, 2, '#2d1e12');
    // Tiny owl eyes inside
    px(ctx, 7, 6, 1, 1, '#ffe066');
    props['birdhouse'] = c;
  }

  // Mossy stump with mushrooms (Forest)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 12, 10, 3, 'rgba(0,0,0,0.2)');
    px(ctx, 4, 6, 8, 7, '#8c5a34');
    px(ctx, 4, 5, 8, 3, '#d9b382');
    px(ctx, 5, 6, 6, 1, '#b88c58');
    // Mushrooms
    px(ctx, 2, 10, 3, 2, '#e65c4f');
    px(ctx, 3, 12, 1, 2, '#fff4e0');
    px(ctx, 11, 9, 3, 2, '#f0a64b');
    px(ctx, 12, 11, 1, 2, '#fff4e0');
    props['stump'] = c;
  }

  // River rocks (Riverside)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 2, 8, 6, 5, '#8c949c');
    px(ctx, 3, 8, 4, 2, '#b4bcc4');
    px(ctx, 9, 6, 5, 4, '#7a828a');
    px(ctx, 10, 6, 3, 2, '#a3abb3');
    px(ctx, 7, 11, 4, 3, '#98a0a8');
    props['river_rock'] = c;
  }

  // Reed clump (Riverside)
  {
    const [c, ctx] = makeCanvas(32, 16);
    for (let x = 3; x < 29; x += 4) {
      px(ctx, x, 4, 2, 11, '#4d964b');
      px(ctx, x + 1, 6, 1, 9, '#73bd68');
      if (x % 8 === 3) px(ctx, x, 2, 2, 3, '#7a4b2a');
    }
    props['reed_clump'] = c;
  }

  // Bridge post (Riverside)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 4, 6, 11, '#8b5a33');
    px(ctx, 4, 2, 8, 3, '#c88c52');
    px(ctx, 6, 5, 2, 8, '#a66e3f');
    props['bridge_post'] = c;
  }

  // Library Building (6x4 tiles -> 96x64)
  {
    const [c, ctx] = makeCanvas(96, 64);
    px(ctx, 4, 58, 88, 5, 'rgba(30,30,40,0.22)');
    // Brick & cream walls
    px(ctx, 6, 22, 84, 37, '#f5ebd8');
    px(ctx, 6, 55, 84, 4, '#b89f82');
    // Sloped slate-blue roof
    for (let r = 0; r < 18; r++) {
      const inset = Math.max(0, 14 - r);
      px(ctx, 3 + Math.floor(inset / 2), 4 + r, 90 - inset, 1, r % 4 === 3 ? '#3b5878' : '#4f7399');
    }
    // Center pediment with clock/emblem
    px(ctx, 34, 12, 28, 12, '#efe2ca');
    px(ctx, 44, 14, 8, 8, '#3b5878');
    px(ctx, 45, 15, 6, 6, '#fff8e7');
    px(ctx, 47, 16, 1, 3, '#333');
    px(ctx, 48, 18, 2, 1, '#333');
    // Columns & grand arched entrance
    for (const cx of [14, 32, 60, 78]) {
      px(ctx, cx, 24, 4, 32, '#e2d2b8');
    }
    px(ctx, 40, 34, 16, 25, '#6b4226');
    px(ctx, 42, 36, 12, 23, '#8c5a34');
    px(ctx, 44, 38, 8, 8, '#bdeaff');
    // Tall arched windows
    for (const wx of [20, 66]) {
      px(ctx, wx, 29, 10, 16, '#5c4636');
      px(ctx, wx + 1, 30, 8, 14, '#a6e1ff');
      px(ctx, wx + 5, 30, 1, 14, '#f8f4e8');
      px(ctx, wx + 1, 36, 8, 1, '#f8f4e8');
    }
    props['building_library'] = c;
  }

  // Book kiosk (Library)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 6, 10, 4, 5, '#6e4526');
    px(ctx, 3, 3, 10, 8, '#a66e3f');
    px(ctx, 4, 4, 8, 6, '#fff3db');
    px(ctx, 5, 5, 2, 4, '#e05a4f');
    px(ctx, 8, 5, 2, 4, '#4e8fd6');
    px(ctx, 10, 5, 1, 4, '#58b368');
    props['book_kiosk'] = c;
  }

  // History stone monument (Library)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 12, 10, 3, '#8c887e');
    px(ctx, 4, 3, 8, 10, '#b8b4aa');
    px(ctx, 5, 4, 6, 8, '#d4d0c7');
    px(ctx, 6, 5, 4, 1, '#6e6a62');
    px(ctx, 6, 7, 4, 1, '#6e6a62');
    px(ctx, 6, 9, 3, 1, '#6e6a62');
    props['history_stone'] = c;
  }

  // Town map board (Library)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 4, 11, 3, 5, '#6e4526');
    px(ctx, 25, 11, 3, 5, '#6e4526');
    px(ctx, 2, 1, 28, 12, '#7d5333');
    px(ctx, 4, 3, 24, 8, '#f5e6c4');
    // Mini 3x3 map illustration
    px(ctx, 6, 4, 5, 3, '#58a85c');
    px(ctx, 13, 4, 6, 2, '#5cb8e6');
    px(ctx, 21, 4, 5, 3, '#c88c52');
    px(ctx, 6, 8, 6, 2, '#86c86b');
    px(ctx, 14, 7, 4, 3, '#e6b85c');
    px(ctx, 20, 8, 6, 2, '#d96e7a');
    props['town_map_board'] = c;
  }

  // School Building (7x4 tiles -> 112x64)
  {
    const [c, ctx] = makeCanvas(112, 64);
    px(ctx, 4, 58, 104, 5, 'rgba(30,30,40,0.22)');
    // Main cream facade
    px(ctx, 6, 16, 100, 43, '#fbf6ea');
    px(ctx, 6, 55, 100, 4, '#c7baa3');
    // Terracotta roof strip
    px(ctx, 4, 12, 104, 6, '#d46b4a');
    px(ctx, 4, 17, 104, 2, '#a84b2e');
    // Clock tower center
    px(ctx, 46, 4, 20, 14, '#f5ebd6');
    px(ctx, 44, 3, 24, 3, '#d46b4a');
    px(ctx, 52, 7, 8, 8, '#ffffff');
    px(ctx, 52, 7, 8, 1, '#4f5d6b');
    px(ctx, 55, 9, 1, 3, '#222');
    px(ctx, 56, 11, 2, 1, '#222');
    // School entrance
    px(ctx, 46, 38, 20, 21, '#7a5233');
    px(ctx, 48, 40, 16, 19, '#a6744c');
    px(ctx, 50, 42, 12, 8, '#bdeaff');
    // Classroom windows (2 rows)
    for (const wx of [12, 28, 72, 88]) {
      px(ctx, wx, 23, 12, 10, '#5e5045');
      px(ctx, wx + 1, 24, 10, 8, '#9ce0ff');
      px(ctx, wx, 39, 12, 10, '#5e5045');
      px(ctx, wx + 1, 40, 10, 8, '#9ce0ff');
    }
    props['building_school'] = c;
  }

  // Weather box / Hyakuyobako (School)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 10, 2, 5, '#d8d8d8');
    px(ctx, 9, 10, 2, 5, '#d8d8d8');
    px(ctx, 3, 3, 10, 8, '#ffffff');
    px(ctx, 2, 2, 12, 2, '#e2e6ec');
    px(ctx, 4, 5, 8, 1, '#b8c0cc');
    px(ctx, 4, 7, 8, 1, '#b8c0cc');
    px(ctx, 4, 9, 8, 1, '#b8c0cc');
    props['weather_box'] = c;
  }

  // Sunflower bed (School)
  {
    const [c, ctx] = makeCanvas(48, 16);
    px(ctx, 1, 3, 46, 11, '#8b5e3c');
    px(ctx, 2, 4, 44, 9, '#624129');
    for (let i = 0; i < 6; i++) {
      const fx = 5 + i * 7;
      px(ctx, fx + 1, 7, 2, 5, '#469e46');
      px(ctx, fx - 1, 2, 5, 5, '#ffd43b');
      px(ctx, fx, 3, 3, 3, '#6e401d');
    }
    props['sunflower_bed'] = c;
  }

  // Horizontal bar (School)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 12, 26, 3, 'rgba(0,0,0,0.16)');
    px(ctx, 4, 3, 2, 11, '#3b82f6');
    px(ctx, 15, 5, 2, 9, '#ef4444');
    px(ctx, 26, 7, 2, 7, '#f59e0b');
    px(ctx, 5, 4, 11, 2, '#cbd5e1');
    px(ctx, 16, 6, 11, 2, '#cbd5e1');
    props['horizontal_bar'] = c;
  }

  // Soccer goal (School)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 6, 6, 20, 20, 'rgba(255,255,255,0.28)');
    px(ctx, 6, 6, 2, 22, '#ffffff');
    px(ctx, 24, 6, 2, 22, '#ffffff');
    px(ctx, 6, 6, 20, 2, '#ffffff');
    for (let y = 10; y < 26; y += 4) px(ctx, 8, y, 16, 1, 'rgba(255,255,255,0.55)');
    for (let x = 10; x < 24; x += 4) px(ctx, x, 8, 1, 18, 'rgba(255,255,255,0.55)');
    props['soccer_goal'] = c;
  }

  // Station Building (6x3 tiles -> 96x48)
  {
    const [c, ctx] = makeCanvas(96, 48);
    px(ctx, 4, 43, 88, 4, 'rgba(30,30,40,0.22)');
    px(ctx, 6, 16, 84, 28, '#f4f6fa');
    px(ctx, 6, 40, 84, 4, '#a8b2c0');
    // Station blue-teal roof
    px(ctx, 3, 10, 90, 8, '#3d72a6');
    px(ctx, 3, 17, 90, 2, '#295178');
    // Center clock gable
    px(ctx, 38, 4, 20, 12, '#ffffff');
    px(ctx, 36, 3, 24, 3, '#3d72a6');
    px(ctx, 45, 6, 6, 6, '#e3f0ff');
    px(ctx, 47, 7, 1, 3, '#222');
    px(ctx, 48, 9, 2, 1, '#222');
    // Ticket gate opening
    px(ctx, 36, 25, 24, 19, '#394657');
    px(ctx, 38, 27, 20, 17, '#cfe8ff');
    px(ctx, 42, 34, 3, 10, '#e87846');
    px(ctx, 51, 34, 3, 10, '#e87846');
    // Side windows
    for (const wx of [14, 68]) {
      px(ctx, wx, 24, 14, 12, '#4a5a6e');
      px(ctx, wx + 1, 25, 12, 10, '#a6dcff');
    }
    props['building_station'] = c;
  }

  // Local Train Car (6x2 tiles -> 96x32)
  {
    const [c, ctx] = makeCanvas(96, 32);
    px(ctx, 3, 27, 90, 3, 'rgba(20,25,35,0.28)');
    px(ctx, 4, 4, 88, 23, '#fff9eb');
    px(ctx, 4, 4, 88, 4, '#3d8b6e');
    px(ctx, 4, 18, 88, 5, '#e67e22');
    px(ctx, 4, 23, 88, 4, '#3d8b6e');
    // Windows & doors
    for (let x = 10; x < 84; x += 12) {
      px(ctx, x, 9, 8, 8, '#384654');
      px(ctx, x + 1, 10, 6, 6, '#a6e1ff');
    }
    // Headlights
    px(ctx, 5, 19, 2, 3, '#ffe066');
    px(ctx, 89, 19, 2, 3, '#ff6b6b');
    props['train_car'] = c;
  }

  // Town Bus (3x2 tiles -> 48x32)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 26, 40, 4, 'rgba(20,25,35,0.25)');
    px(ctx, 4, 6, 40, 20, '#ffffff');
    px(ctx, 4, 17, 40, 6, '#3b82f6');
    px(ctx, 4, 6, 40, 3, '#60a5fa');
    // Windows
    for (let x = 7; x < 38; x += 9) {
      px(ctx, x, 10, 7, 6, '#9ce0ff');
    }
    // Wheels
    px(ctx, 9, 24, 6, 5, '#2c313d');
    px(ctx, 33, 24, 6, 5, '#2c313d');
    props['town_bus'] = c;
  }

  // Bus Stop Shelter & Sign (2x1 tiles -> 32x16)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 3, 18, 3, '#3b82f6');
    px(ctx, 5, 6, 2, 9, '#64748b');
    px(ctx, 17, 6, 2, 9, '#64748b');
    px(ctx, 7, 10, 10, 3, '#cbd5e1');
    // Bus stop round pole
    px(ctx, 25, 7, 2, 8, '#475569');
    px(ctx, 23, 2, 6, 6, '#2563eb');
    px(ctx, 24, 3, 4, 4, '#ffffff');
    props['bus_stop'] = c;
  }

  // Traffic Light (1x1 tile -> 16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 8, 2, 7, '#64748b');
    px(ctx, 4, 1, 8, 9, '#334155');
    px(ctx, 6, 2, 4, 2, '#ef4444');
    px(ctx, 6, 5, 4, 2, '#facc15');
    px(ctx, 6, 8, 4, 2, '#22c55e');
    props['traffic_light'] = c;
  }

  // Timetable Board (2x1 tiles -> 32x16)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 5, 11, 2, 5, '#475569');
    px(ctx, 25, 11, 2, 5, '#475569');
    px(ctx, 2, 1, 28, 11, '#334155');
    px(ctx, 4, 3, 24, 7, '#f8fafc');
    px(ctx, 5, 4, 10, 2, '#3b82f6');
    px(ctx, 5, 7, 10, 2, '#f59e0b');
    px(ctx, 17, 4, 9, 5, '#e2e8f0');
    px(ctx, 18, 5, 7, 1, '#ef4444');
    px(ctx, 18, 7, 7, 1, '#22c55e');
    props['timetable_board'] = c;
  }

  // Police Box / 交番 (4x3 tiles -> 64x48)
  {
    const [c, ctx] = makeCanvas(64, 48);
    px(ctx, 4, 43, 56, 4, 'rgba(30,30,40,0.22)');
    px(ctx, 6, 14, 52, 30, '#f4f7fb');
    px(ctx, 6, 40, 52, 4, '#94a3b8');
    // Navy roof + red beacon lamp
    px(ctx, 4, 10, 56, 6, '#264673');
    px(ctx, 28, 4, 8, 6, '#e53e3e');
    px(ctx, 30, 5, 4, 3, '#feb2b2');
    // Gold star emblem
    px(ctx, 29, 18, 6, 6, '#f6ad55');
    px(ctx, 31, 19, 2, 4, '#fefcbf');
    // Door & window
    px(ctx, 12, 26, 16, 18, '#3b5878');
    px(ctx, 14, 28, 12, 16, '#bde3ff');
    px(ctx, 36, 26, 16, 12, '#3b5878');
    px(ctx, 38, 28, 12, 8, '#cfeaff');
    props['building_police_box'] = c;
  }

  // Fire Station / 消防署 (5x3 tiles -> 80x48)
  {
    const [c, ctx] = makeCanvas(80, 48);
    px(ctx, 4, 43, 72, 4, 'rgba(30,30,40,0.22)');
    px(ctx, 6, 14, 68, 30, '#f8f5f0');
    px(ctx, 6, 40, 68, 4, '#a8a29e');
    // Bright red fascia & roof
    px(ctx, 4, 8, 72, 8, '#d63b3b');
    px(ctx, 4, 15, 72, 2, '#9e2626');
    // Siren dome
    px(ctx, 36, 3, 8, 5, '#ef4444');
    px(ctx, 38, 4, 4, 2, '#fecaca');
    // Wide garage bay door
    px(ctx, 12, 24, 32, 20, '#475569');
    for (let y = 26; y < 42; y += 4) {
      px(ctx, 14, y, 28, 2, '#94a3b8');
    }
    // Office window & emblem
    px(ctx, 50, 24, 18, 12, '#5c4b42');
    px(ctx, 52, 26, 14, 8, '#bae6fd');
    px(ctx, 56, 18, 6, 4, '#fbbf24');
    props['building_fire_station'] = c;
  }

  // Fire Truck / 消防車 (3x2 tiles -> 48x32)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 26, 40, 4, 'rgba(20,25,35,0.26)');
    px(ctx, 4, 8, 40, 18, '#dc2626');
    px(ctx, 4, 17, 40, 3, '#f8fafc');
    // Cab window
    px(ctx, 7, 10, 10, 7, '#bae6fd');
    // Silver ladder on top
    px(ctx, 16, 4, 26, 3, '#cbd5e1');
    for (let x = 18; x < 40; x += 4) px(ctx, x, 4, 1, 3, '#64748b');
    // Flashing beacon
    px(ctx, 10, 5, 4, 3, '#fde047');
    // Equipment shutters
    px(ctx, 22, 11, 18, 10, '#e2e8f0');
    px(ctx, 24, 13, 14, 2, '#94a3b8');
    px(ctx, 24, 17, 14, 2, '#94a3b8');
    // Wheels
    px(ctx, 9, 24, 6, 5, '#1e293b');
    px(ctx, 33, 24, 6, 5, '#1e293b');
    props['fire_truck'] = c;
  }

  // Clock Tower / 時計台 (2x3 tiles -> 32x48)
  {
    const [c, ctx] = makeCanvas(32, 48);
    px(ctx, 5, 43, 22, 4, 'rgba(30,30,40,0.24)');
    // Brick shaft
    px(ctx, 8, 12, 16, 32, '#c86d4f');
    px(ctx, 6, 38, 20, 6, '#9e533b');
    // Pointed spire roof
    for (let r = 0; r < 10; r++) {
      const w = 4 + r * 2;
      px(ctx, 16 - Math.floor(w / 2), 2 + r, w, 1, r % 2 === 0 ? '#3b5878' : '#2d445e');
    }
    // Clock face
    px(ctx, 10, 16, 12, 12, '#4a3525');
    px(ctx, 11, 17, 10, 10, '#fffdf5');
    px(ctx, 15, 19, 2, 4, '#222');
    px(ctx, 16, 22, 4, 1, '#222');
    // Decorative arch
    px(ctx, 12, 32, 8, 10, '#6e4526');
    props['clock_tower'] = c;
  }

  // Town Statue / 町の銅像 (2x2 tiles -> 32x32)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 6, 27, 20, 4, 'rgba(30,30,40,0.22)');
    // Stone pedestal
    px(ctx, 8, 19, 16, 9, '#b5ada1');
    px(ctx, 10, 17, 12, 3, '#d6cfc4');
    // Bronze dove/explorer statue
    px(ctx, 13, 6, 6, 5, '#5a8a7a');
    px(ctx, 11, 11, 10, 6, '#487365');
    px(ctx, 14, 7, 2, 2, '#82b5a4');
    props['town_statue'] = c;
  }

  // Park Rules Sign (1x1 -> 16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 9, 2, 6, '#7a4b2a');
    px(ctx, 2, 2, 12, 8, '#3b8c52');
    px(ctx, 3, 3, 10, 6, '#f4fbf6');
    px(ctx, 4, 4, 8, 1, '#3b8c52');
    px(ctx, 4, 6, 6, 1, '#e07a24');
    props['park_rules_sign'] = c;
  }

  // Crosswalk Safety Sign (1x1 -> 16x16)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 8, 2, 7, '#64748b');
    px(ctx, 3, 1, 10, 8, '#2563eb');
    px(ctx, 4, 2, 8, 6, '#ffffff');
    px(ctx, 7, 3, 2, 2, '#2563eb');
    px(ctx, 6, 5, 4, 2, '#2563eb');
    props['crosswalk_sign'] = c;
  }

  // Helper for charming 16x24 pixel-art townspeople NPCs
  const drawTownsperson = (
    hair: string,
    hat: string | null,
    top: string,
    accent: string,
    pants: string,
  ): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 24);
    // Hair & head
    px(ctx, 4, 3, 8, 7, '#ffdfc4');
    px(ctx, 4, 2, 8, 3, hair);
    px(ctx, 3, 4, 2, 4, hair);
    px(ctx, 11, 4, 2, 4, hair);
    if (hat) {
      px(ctx, 3, 1, 10, 3, hat);
      px(ctx, 4, 0, 8, 2, hat);
    }
    // Eyes & blush
    px(ctx, 5, 6, 2, 2, '#222');
    px(ctx, 9, 6, 2, 2, '#222');
    px(ctx, 4, 8, 1, 1, '#f4a29e');
    px(ctx, 11, 8, 1, 1, '#f4a29e');
    // Torso / outfit
    px(ctx, 4, 10, 8, 7, top);
    px(ctx, 6, 11, 4, 5, accent);
    // Arms
    px(ctx, 2, 11, 2, 5, top);
    px(ctx, 12, 11, 2, 5, top);
    px(ctx, 2, 15, 2, 2, '#ffdfc4');
    px(ctx, 12, 15, 2, 2, '#ffdfc4');
    // Legs & shoes
    px(ctx, 5, 17, 2, 5, pants);
    px(ctx, 9, 17, 2, 5, pants);
    px(ctx, 4, 21, 3, 2, '#4a3525');
    px(ctx, 9, 21, 3, 2, '#4a3525');
    return c;
  };

  props['npc_baker'] = drawTownsperson('#6b3e26', '#ffffff', '#e87846', '#ffffff', '#5b4636');
  props['npc_station'] = drawTownsperson('#2c313d', '#1e3a5f', '#2c5d8f', '#facc15', '#1e293b');
  props['npc_police'] = drawTownsperson('#222831', '#1e3a5f', '#284a7e', '#f6ad55', '#1e293b');
  props['npc_firefighter'] = drawTownsperson('#332924', '#dc2626', '#ef4444', '#facc15', '#334155');
  props['npc_librarian'] = drawTownsperson('#5c3d2e', null, '#8c6248', '#f5ebd8', '#4a3a30');
  props['npc_teacher'] = drawTownsperson('#3b2f2f', null, '#3f7d58', '#fff8e7', '#374151');
  props['npc_kid'] = drawTownsperson('#7a4420', '#f59e0b', '#fb923c', '#fef3c7', '#3b82f6');
  props['npc_shopper'] = drawTownsperson('#6e473b', null, '#d96e8c', '#ffe4ec', '#4b5563');
  props['npc_elder'] = drawTownsperson('#cbd5e1', '#8b5a33', '#528065', '#e2f0e6', '#475569');

  registerExtraAssets(tiles, props);
  applyIllustratedBrushup(tiles, props);
  registerTownExtraProps(props);
  registerTownLifeV14Props(props);
  registerTownV15Props(props);

  return { tiles, props };
}

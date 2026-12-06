import type { AreaId, WorldProp } from '../types';

export const TILE_SIZE = 48;
export const AREA_COLS = 32;
export const AREA_ROWS = 24;
export const MAP_COLS = AREA_COLS * 3; // 96
export const MAP_ROWS = AREA_ROWS * 3; // 72
export const WORLD_WIDTH = MAP_COLS * TILE_SIZE;
export const WORLD_HEIGHT = MAP_ROWS * TILE_SIZE;

export type TileKind =
  | 'grass'
  | 'grass_flower'
  | 'clover'
  | 'forest_floor'
  | 'dirt_path'
  | 'stone_plaza'
  | 'stone_trim'
  | 'wood_floor'
  | 'school_ground'
  | 'residential_road'
  | 'arcade_floor'
  | 'asphalt'
  | 'crosswalk'
  | 'platform'
  | 'rail_track'
  | 'water'
  | 'bridge'
  | 'dock'
  | 'sand'
  | 'school_hall_floor'
  | 'school_class_floor'
  | 'school_entrance_tile'
  | 'school_wall'
  | 'school_carpet'
  | 'school_mat';

export interface TownMapData {
  cols: number;
  rows: number;
  tiles: TileKind[][];
  solidTiles: boolean[][];
  props: WorldProp[];
}

export function getAreaAtTile(tx: number, ty: number): AreaId {
  const col = tx < AREA_COLS ? 0 : tx < AREA_COLS * 2 ? 1 : 2;
  const row = ty < AREA_ROWS ? 0 : ty < AREA_ROWS * 2 ? 1 : 2;
  if (row === 0) {
    if (col === 0) return 'forest';
    if (col === 1) return 'riverside';
    return 'library';
  }
  if (row === 1) {
    if (col === 0) return 'park';
    if (col === 1) return 'plaza';
    return 'school';
  }
  if (col === 0) return 'residential';
  if (col === 1) return 'shopping';
  return 'station';
}

export function getAreaAtWorld(wx: number, wy: number): AreaId {
  const tx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wx / TILE_SIZE)));
  const ty = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wy / TILE_SIZE)));
  return getAreaAtTile(tx, ty);
}

function fillRect(
  grid: TileKind[][],
  x0: number,
  y0: number,
  w: number,
  h: number,
  kind: TileKind,
): void {
  for (let y = y0; y < y0 + h; y++) {
    if (y < 0 || y >= MAP_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= MAP_COLS) continue;
      grid[y][x] = kind;
    }
  }
}

function fillSolid(
  solid: boolean[][],
  x0: number,
  y0: number,
  w: number,
  h: number,
  value: boolean,
): void {
  for (let y = y0; y < y0 + h; y++) {
    if (y < 0 || y >= MAP_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= MAP_COLS) continue;
      solid[y][x] = value;
    }
  }
}

export function buildTownMap(): TownMapData {
  const tiles: TileKind[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => 'grass' as TileKind),
  );
  const solidTiles: boolean[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => false),
  );

  // Base terrain tinting and deterministic flower/clover accents
  for (let y = 1; y < MAP_ROWS - 1; y++) {
    for (let x = 1; x < MAP_COLS - 1; x++) {
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (x < 32 && y < 24) {
        // Forest floor
        tiles[y][x] = 'forest_floor';
        if (hash % 17 === 0) tiles[y][x] = 'clover';
        else if (hash % 23 === 0) tiles[y][x] = 'grass_flower';
      } else if (x < 32 && y >= 24 && y < 48) {
        // Park grass with extra flowers/clover
        if (hash % 13 === 0) tiles[y][x] = 'grass_flower';
        else if (hash % 9 === 0) tiles[y][x] = 'clover';
      } else if (hash % 19 === 0) {
        tiles[y][x] = 'grass_flower';
      }
    }
  }

  // ==================== ROW 0: FOREST / RIVERSIDE / LIBRARY (ty: 0..23) ====================

  // ---- 1. FOREST (Top-Left: tx 0..31, ty 0..23) ----
  fillRect(tiles, 14, 11, 3, 13, 'dirt_path'); // N-S path south into Park
  fillRect(tiles, 14, 15, 18, 3, 'dirt_path'); // E-W main trail east to Riverside
  fillRect(tiles, 8, 9, 14, 3, 'dirt_path'); // Upper forest loop
  fillRect(tiles, 7, 11, 3, 7, 'dirt_path'); // West trail to birdhouse
  fillRect(tiles, 19, 4, 13, 2, 'dirt_path'); // North trail connecting to north riverbank
  fillRect(tiles, 20, 6, 3, 10, 'dirt_path'); // Connector between north trail and main trail
  fillRect(tiles, 11, 13, 8, 3, 'clover'); // Central forest clearing

  // ---- 2. RIVERSIDE & BRIDGE (Top-Center: tx 32..63, ty 0..23) ----
  // Sandy & grassy banks
  fillRect(tiles, 32, 6, 32, 2, 'sand'); // North riverbank sand
  fillRect(tiles, 32, 13, 32, 2, 'sand'); // South riverbank sand
  // Flowing river (solid water)
  fillRect(tiles, 32, 8, 32, 5, 'water');
  fillSolid(solidTiles, 32, 8, 32, 5, true);

  // Walkable wooden bridge crossing the river (tx: 45..48, ty: 7..13)
  fillRect(tiles, 45, 7, 4, 7, 'bridge');
  fillSolid(solidTiles, 45, 7, 4, 7, false);

  // Small riverside viewing dock on south bank (tx: 37..38, ty: 12..14)
  fillRect(tiles, 37, 12, 2, 2, 'dock');
  fillSolid(solidTiles, 37, 12, 2, 2, false);

  // Connecting paths
  fillRect(tiles, 45, 14, 4, 10, 'stone_plaza'); // South to Central Plaza
  fillRect(tiles, 32, 15, 32, 3, 'dirt_path'); // E-W riverbank promenade (Forest <-> Library)
  fillRect(tiles, 32, 4, 28, 2, 'dirt_path'); // North riverbank trail
  fillRect(tiles, 45, 4, 4, 3, 'stone_trim'); // North bridge approach

  // ---- 3. LIBRARY (Top-Right: tx 64..95, ty 0..23) ----
  fillRect(tiles, 68, 6, 22, 14, 'stone_trim');
  fillRect(tiles, 70, 9, 18, 9, 'wood_floor'); // Quiet wooden reading courtyard
  fillRect(tiles, 64, 15, 18, 3, 'stone_trim'); // West to Riverside
  fillRect(tiles, 77, 13, 3, 11, 'stone_plaza'); // South to School
  fillRect(tiles, 74, 8, 6, 3, 'stone_plaza'); // Library entrance steps

  // ==================== ROW 1: PARK / PLAZA / SCHOOL (ty: 24..47) ====================
  const R1 = 24;

  // ---- 4. PARK (Middle-Left: tx 0..31, ty 24..47) ----
  fillRect(tiles, 4, R1 + 18, 9, 4, 'clover');
  fillRect(tiles, 4, R1 + 11, 6, 4, 'sand');
  // Park pond (tx: 19..26, ty: 29..33)
  fillRect(tiles, 19, R1 + 5, 8, 5, 'water');
  fillSolid(solidTiles, 19, R1 + 5, 8, 5, true);
  // Wooden dock jutting onto south edge of pond (walkable)
  tiles[R1 + 9][19] = 'dock';
  solidTiles[R1 + 9][19] = false;
  tiles[R1 + 10][19] = 'dock';

  // Park dirt paths (connected north to Forest, east to Plaza, south to Residential)
  fillRect(tiles, 14, R1 + 0, 3, 13, 'dirt_path'); // North to Forest
  fillRect(tiles, 16, R1 + 11, 16, 3, 'dirt_path'); // East to Plaza
  fillRect(tiles, 10, R1 + 11, 7, 2, 'dirt_path'); // West to playground
  fillRect(tiles, 14, R1 + 13, 3, 11, 'dirt_path'); // South to Residential
  fillRect(tiles, 17, R1 + 10, 8, 2, 'dirt_path'); // Along pond shore
  fillRect(tiles, 10, R1 + 8, 5, 3, 'dirt_path'); // Garden loop

  // ---- 5. CENTRAL PLAZA (Middle-Center: tx 32..63, ty 24..47) ----
  fillRect(tiles, 36, R1 + 5, 22, 14, 'stone_trim');
  fillRect(tiles, 37, R1 + 6, 20, 12, 'stone_plaza');
  // Connecting avenues in all 4 directions
  fillRect(tiles, 32, R1 + 11, 5, 3, 'stone_plaza'); // West to Park
  fillRect(tiles, 45, R1 + 18, 4, 6, 'stone_plaza'); // South to Shopping Street
  fillRect(tiles, 45, R1 + 0, 4, 6, 'stone_plaza'); // North to Riverside & Bridge
  fillRect(tiles, 57, R1 + 11, 7, 3, 'stone_plaza'); // East to School

  // ---- 6. SCHOOL (Middle-Right: tx 64..95, ty 24..47) ----
  fillRect(tiles, 67, R1 + 9, 24, 12, 'school_ground'); // Spacious sandy athletic field
  fillRect(tiles, 71, R1 + 12, 16, 6, 'grass'); // Inner track turf
  fillRect(tiles, 77, R1 + 0, 3, 9, 'stone_plaza'); // North to Library
  fillRect(tiles, 64, R1 + 11, 8, 3, 'stone_trim'); // West to Central Plaza
  fillRect(tiles, 77, R1 + 18, 3, 6, 'stone_plaza'); // South to Station Front

  // ==================== ROW 2: RESIDENTIAL / SHOPPING / STATION (ty: 48..71) ====================
  const R2 = 48;

  // ---- 7. RESIDENTIAL (Bottom-Left: tx 0..31, ty 48..71) ----
  fillRect(tiles, 14, R2 + 0, 3, 19, 'residential_road'); // N-S from Park
  fillRect(tiles, 5, R2 + 9, 27, 3, 'residential_road'); // E-W to Shopping
  fillRect(tiles, 5, R2 + 4, 22, 2, 'residential_road'); // Upper lane
  fillRect(tiles, 5, R2 + 16, 22, 2, 'residential_road'); // Lower lane
  fillRect(tiles, 6, R2 + 3, 2, 2, 'stone_trim');
  fillRect(tiles, 21, R2 + 3, 2, 2, 'stone_trim');
  fillRect(tiles, 6, R2 + 14, 2, 2, 'stone_trim');
  fillRect(tiles, 21, R2 + 14, 2, 2, 'stone_trim');

  // ---- 8. SHOPPING STREET (Bottom-Center: tx 32..63, ty 48..71) ----
  fillRect(tiles, 45, R2 + 0, 4, 20, 'arcade_floor'); // N-S from Plaza
  fillRect(tiles, 32, R2 + 9, 32, 4, 'arcade_floor'); // Main E-W Shopping Street -> Station Front
  fillRect(tiles, 35, R2 + 5, 24, 4, 'stone_trim'); // Shopfront promenade
  fillRect(tiles, 38, R2 + 13, 20, 5, 'stone_trim'); // South stalls courtyard

  // ---- 9. STATION FRONT (Bottom-Right: tx 64..95, ty 48..71) ----
  fillRect(tiles, 66, R2 + 2, 26, 15, 'stone_plaza'); // Station forecourt plaza
  fillRect(tiles, 64, R2 + 9, 14, 4, 'asphalt'); // Road from Shopping into bus rotary
  fillRect(tiles, 67, R2 + 4, 9, 8, 'asphalt'); // Bus rotary
  fillRect(tiles, 70, R2 + 6, 3, 4, 'stone_trim'); // Rotary center planter island
  fillRect(tiles, 74, R2 + 9, 2, 4, 'crosswalk'); // Pedestrian crosswalk
  fillRect(tiles, 77, R2 + 0, 3, 14, 'stone_plaza'); // North avenue from School to Station
  // Station platform & railway tracks along south edge
  fillRect(tiles, 66, R2 + 17, 27, 2, 'platform'); // Walkable platform (ty: 65..66)
  fillRect(tiles, 64, R2 + 19, 32, 2, 'rail_track'); // Solid tracks (ty: 67..68)
  fillSolid(solidTiles, 64, R2 + 19, 32, 2, true);

  // ==================== PROPS & BUILDINGS ====================
  const props: WorldProp[] = [];
  let autoId = 1;
  const addProp = (
    type: string,
    tx: number,
    ty: number,
    wTiles = 1,
    hTiles = 1,
    solid = true,
    colliderInset?: WorldProp['colliderInset'],
    id?: string,
  ) => {
    props.push({
      id: id ?? `prop_${autoId++}`,
      type,
      tx,
      ty,
      wTiles,
      hTiles,
      solid,
      colliderInset,
    });
  };

  // Outer perimeter border around the entire 96x72 town
  for (let x = 0; x < MAP_COLS; x += 2) {
    const northTree = x < 32 ? 'tree_pine' : x < 64 ? 'tree_oak' : 'tree_round';
    addProp(northTree, x, 0, 2, 2, true, { top: 18, left: 10, right: 10, bottom: 4 });
    if (x < 64) {
      addProp('hedge', x, MAP_ROWS - 2, 2, 1, true);
    }
  }
  for (let y = 2; y < MAP_ROWS - 2; y += 2) {
    // Left perimeter
    const leftProp = y < 24 ? 'tree_pine' : y < 48 ? 'tree_oak' : 'hedge_v';
    addProp(leftProp, 0, y, leftProp === 'hedge_v' ? 1 : 2, 2, true, {
      top: 12,
      left: 6,
      right: 6,
      bottom: 4,
    });
    // Right perimeter (leave gap for railway tracks at ty 67..68)
    const railGap = y >= R2 + 18 && y <= R2 + 21;
    if (!railGap) {
      addProp(y < 24 ? 'tree_round' : 'tree_oak', MAP_COLS - 2, y, 2, 2, true, {
        top: 16,
        left: 10,
        right: 10,
        bottom: 4,
      });
    }
  }

  // ---- 1. FOREST PROPS ----
  addProp('tree_pine', 3, 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_pine', 12, 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_pine', 26, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_oak', 8, 6, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('acorn_tree', 20, 6, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_pine', 3, 12, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_pine', 3, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_oak', 26, 10, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_pine', 27, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 10, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('birdhouse', 7, 17, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('stump', 24, 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('stump', 12, 12, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('bench', 17, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('signpost', 17, 21, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('signpost', 29, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 2. RIVERSIDE PROPS ----
  addProp('willow_tree', 34, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('willow_tree', 53, 2, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('willow_tree', 34, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('willow_tree', 57, 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('river_rock', 38, 6, 1, 1, false);
  addProp('river_rock', 52, 6, 1, 1, false);
  addProp('reed_clump', 55, 13, 2, 1, false);
  addProp('reed_clump', 41, 13, 2, 1, false);
  // Bridge side posts
  addProp('bridge_post', 44, 7, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
  addProp('bridge_post', 49, 7, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
  addProp('bridge_post', 44, 13, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
  addProp('bridge_post', 49, 13, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
  addProp('bench', 50, 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('lamp', 44, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('signpost', 43, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 3. LIBRARY PROPS ----
  addProp('building_library', 74, 4, 6, 4, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('book_kiosk', 77, 9, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('history_stone', 69, 11, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('town_map_board', 85, 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('ginkgo_tree', 86, 17, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 66, 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 89, 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('bench', 71, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('bench', 81, 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('planter', 73, 9, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('planter', 80, 9, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('lamp', 75, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('lamp', 80, 18, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('signpost', 66, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 4. PARK PROPS (shifted +24) ----
  addProp('tree_oak', 3, R1 + 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_oak', 28, R1 + 3, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 3, R1 + 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 28, R1 + 17, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_oak', 22, R1 + 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });

  addProp('slide', 4, R1 + 11, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 6 });
  addProp('swing', 7, R1 + 12, 2, 2, true, { top: 18, left: 6, right: 6, bottom: 6 });
  addProp('park_rules_sign', 5, R1 + 13, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('bench', 14, R1 + 9, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('bench', 24, R1 + 12, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('flowerbed', 11, R1 + 13, 3, 1, false);
  addProp('flowerbed', 9, R1 + 7, 3, 1, false);
  addProp('signpost', 29, R1 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('lamp', 17, R1 + 14, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });

  // ---- 5. CENTRAL PLAZA PROPS (shifted +24) ----
  addProp('fountain', 46, R1 + 10, 3, 3, true, { top: 16, left: 10, right: 10, bottom: 10 });
  addProp('bulletin', 46, R1 + 6, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('bigtree', 37, R1 + 7, 2, 2, true, { top: 34, left: 16, right: 16, bottom: 6 });
  addProp('town_statue', 40, R1 + 7, 2, 2, true, { top: 20, left: 10, right: 10, bottom: 4 });
  addProp('clock_tower', 59, R1 + 6, 2, 3, true, { top: 30, left: 8, right: 8, bottom: 4 });
  addProp('sundial', 55, R1 + 9, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
  addProp('bench', 40, R1 + 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('bench', 52, R1 + 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('bench', 50, R1 + 15, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('planter', 39, R1 + 15, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('planter', 55, R1 + 15, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('lamp', 44, R1 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('lamp', 50, R1 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('signpost', 44, R1 + 18, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('signpost', 58, R1 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('signpost', 44, R1 + 2, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 6. SCHOOL PROPS (tx 64..95, ty 24..47) ----
  addProp('building_school', 74, R1 + 3, 7, 4, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('weather_box', 68, R1 + 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('sunflower_bed', 84, R1 + 8, 3, 1, false);
  addProp('horizontal_bar', 84, R1 + 16, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('soccer_goal', 88, R1 + 13, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('fence_h', 67, R1 + 2, 4, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
  addProp('fence_h', 84, R1 + 2, 5, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
  addProp('tree_oak', 66, R1 + 18, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('tree_round', 90, R1 + 19, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('bench', 69, R1 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('signpost', 66, R1 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 7. RESIDENTIAL AREA PROPS (shifted +24) ----
  addProp('house_red', 5, R2 + 1, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('house_blue', 20, R2 + 1, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('house_green', 5, R2 + 12, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('house_amber', 20, R2 + 12, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('building_police_box', 26, R2 + 4, 4, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('mailbox', 11, R2 + 9, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('mirror', 21, R2 + 8, 1, 1, true, { top: 20, left: 14, right: 14, bottom: 4 });
  addProp('hydrangea', 13, R2 + 15, 1, 1, false);
  addProp('potted_plant', 8, R2 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('potted_plant', 24, R2 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('potted_plant', 9, R2 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('fence_h', 10, R2 + 2, 3, 1, true, { top: 16, left: 2, right: 2, bottom: 4 });
  addProp('lamp', 13, R2 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('tree_round', 27, R2 + 13, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });

  // ---- 8. SHOPPING STREET PROPS (shifted +24) ----
  addProp('shop_bakery', 36, R2 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('shop_books', 41, R2 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('shop_sweets', 49, R2 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('shop_veggie', 54, R2 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('veggie_crates', 55, R2 + 5, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('bakery_sign', 38, R2 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
  addProp('stall_crepe', 40, R2 + 14, 3, 2, true, { top: 16, left: 6, right: 6, bottom: 4 });
  addProp('vending', 50, R2 + 14, 1, 2, true, { top: 28, left: 8, right: 8, bottom: 4 });
  addProp('recycling', 56, R2 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('arcade_arch', 46, R2 + 7, 2, 1, false);
  addProp('lamp', 34, R2 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('lamp', 58, R2 + 8, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('planter', 44, R2 + 13, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('planter', 49, R2 + 13, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('signpost', 60, R2 + 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- 9. STATION FRONT PROPS (tx 64..95, ty 48..71) ----
  addProp('building_fire_station', 83, R2 + 1, 5, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('fire_truck', 88, R2 + 2, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('building_station', 76, R2 + 14, 6, 3, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('train_car', 76, R2 + 19, 6, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('town_bus', 68, R2 + 3, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('bus_stop', 70, R2 + 6, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('traffic_light', 74, R2 + 8, 1, 1, true, { top: 20, left: 14, right: 14, bottom: 4 });
  addProp('crosswalk_sign', 76, R2 + 11, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
  addProp('timetable_board', 84, R2 + 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('vending', 86, R2 + 6, 1, 2, true, { top: 28, left: 8, right: 8, bottom: 4 });
  addProp('bench', 83, R2 + 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('planter', 75, R2 + 14, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('planter', 82, R2 + 14, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });
  addProp('lamp', 76, R2 + 6, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('lamp', 81, R2 + 6, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });
  addProp('signpost', 66, R2 + 13, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // ---- NEW MONUMENTS & LIFE STUDIES PROPS ACROSS THE 9 AREAS ----
  // Forest
  addProp('mascot_statue', 18, 11, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
  addProp('maple_tree', 10, 16, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('pinecone_spot', 5, 11, 1, 1, false);

  // Riverside
  addProp('river_stone_monument', 42, 17, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
  addProp('cosmos_bed', 53, 17, 2, 1, false);

  // Library
  addProp('hero_statue', 70, 17, 2, 2, true, { top: 20, left: 10, right: 10, bottom: 4 });
  addProp('book_return_box', 81, 9, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });

  // Park
  addProp('peace_bell', 10, R1 + 3, 2, 2, true, { top: 20, left: 8, right: 8, bottom: 4 });
  addProp('dandelion_patch', 16, R1 + 17, 2, 1, false);

  // Central Plaza
  addProp('compass_rose', 46, R1 + 15, 2, 1, false);
  addProp('security_lamp', 38, R1 + 12, 1, 2, true, { top: 54, left: 14, right: 14, bottom: 4 });

  // School (including School Entrance Mat right in front of building_school door)
  addProp('school_entrance_mat', 77, R1 + 7, 1, 1, false);
  addProp('weathervane_tower', 82, R1 + 5, 1, 2, true, { top: 28, left: 10, right: 10, bottom: 4 });
  addProp('sakura_tree', 70, R1 + 4, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });
  addProp('sweet_potato_patch', 86, R1 + 10, 2, 1, false);

  // Residential
  addProp('time_capsule_monument', 18, R2 + 12, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
  addProp('fire_hydrant', 13, R2 + 6, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('garbage_sign', 6, R2 + 8, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('herb_pot', 24, R2 + 5, 1, 1, false);
  addProp('persimmon_tree', 11, R2 + 12, 2, 2, true, { top: 24, left: 14, right: 14, bottom: 6 });

  // Shopping Street
  addProp('shopping_mascot_statue', 43, R2 + 13, 1, 2, true, { top: 24, left: 8, right: 8, bottom: 4 });
  addProp('shopping_lantern', 51, R2 + 7, 1, 2, true, { top: 48, left: 12, right: 12, bottom: 4 });

  // Station Front
  addProp('welcome_arch_monument', 77, R2 + 4, 3, 2, false);
  addProp('tactile_paving', 79, R2 + 17, 2, 1, false);
  addProp('public_phone', 85, R2 + 14, 1, 2, true, { top: 30, left: 8, right: 8, bottom: 4 });
  addProp('bicycle_rack', 88, R2 + 8, 2, 1, true, { top: 14, left: 4, right: 4, bottom: 4 });

  // ---- SUPERMARKET, HOME ENTRANCE & TOWN-WIDE LIFE/SAFETY PROPS ----
  // Shopping Street: Supermarket + Eco-bag & Tray Recycle + Delivery Truck
  fillRect(tiles, 59, R2 + 5, 4, 4, 'stone_trim');
  addProp('building_supermarket', 59, R2 + 2, 4, 3, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('super_ecobag_stand', 59, R2 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
  addProp('super_recycle_tray', 62, R2 + 5, 1, 1, true, { top: 14, left: 10, right: 10, bottom: 4 });
  addProp('town_delivery_truck', 33, R2 + 6, 2, 2, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // Residential: Home Entrance Mat + Life & Infrastructure Checkpoints
  addProp('home_entrance_mat', 6, R2 + 4, 2, 1, false);
  addProp('town_garbage_truck', 3, R2 + 8, 2, 2, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('town_laundry_line', 25, R2 + 2, 2, 1, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('town_home_extinguisher', 10, R2 + 3, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
  addProp('town_disaster_board', 17, R2 + 3, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('town_house_nameplate', 9, R2 + 14, 1, 1, false);
  addProp('town_solar_panel', 19, R2 + 12, 1, 1, false);
  addProp('town_manhole', 15, R2 + 8, 1, 1, false);
  addProp('town_rain_drain', 13, R2 + 10, 1, 1, false);
  addProp('town_rice_field', 3, R2 + 15, 3, 2, false);

  // Station: Safe Crossing Button, AED, Wheelchair Ramp, Braille Guide
  addProp('town_crosswalk_button', 73, R2 + 10, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('town_wheelchair_ramp', 74, R2 + 15, 2, 1, false);
  addProp('town_braille_guide', 83, R2 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('town_aed', 78, R2 + 13, 1, 1, false);

  // Plaza: Utility Pole, Disaster Speaker, Public Restroom
  addProp('town_utility_pole', 34, R1 + 12, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });
  addProp('town_disaster_speaker', 57, R1 + 6, 1, 2, true, { top: 52, left: 14, right: 14, bottom: 4 });
  addProp('town_public_restroom', 36, R1 + 16, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });

  // Park: Water Fountain, Sandbox, Fallen Leaves
  addProp('town_park_water_fountain', 12, R1 + 12, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('town_park_sandbox', 5, R1 + 15, 2, 2, false);
  addProp('town_park_fallen_leaves', 20, R1 + 17, 2, 1, false);

  // Riverside: Water Level Gauge, Sluice Gate, Water Plants
  addProp('town_river_gauge', 49, 13, 1, 1, true, { top: 16, left: 12, right: 12, bottom: 4 });
  addProp('town_river_sluice', 57, 12, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('town_river_waterplant', 35, 13, 2, 1, false);

  // Forest: Community Shrine + Nature/Culture
  addProp('town_shrine_festival', 24, 5, 2, 2, true, { top: 14, left: 6, right: 6, bottom: 4 });
  addProp('culture_shrine_torii', 22, 2, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 4 });
  addProp('nature_cicada_shell', 13, 5, 1, 1, false);
  addProp('nature_mantis_egg', 5, 8, 1, 1, false);
  addProp('nature_spider_web', 17, 7, 1, 1, false);
  addProp('nature_tree_rings', 24, 17, 1, 1, false);
  addProp('wonders_frost', 6, 20, 1, 1, false);

  // Riverside: Nature & Weather Wonders
  addProp('nature_tsukushi', 39, 17, 1, 1, false);
  addProp('wonders_rainbow', 50, 14, 1, 1, false);
  addProp('wonders_clouds', 42, 4, 1, 1, false);
  addProp('nature_morning_dew', 56, 4, 1, 1, false);
  addProp('nature_bird_feather', 37, 19, 1, 1, false);

  // Library: Librarian Desk & Culture Boards
  addProp('library_sort_desk', 79, 10, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('culture_hall_board', 86, 15, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
  addProp('culture_old_photo_board', 67, 11, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
  addProp('culture_temple_bell', 89, 12, 2, 2, true, { top: 16, left: 8, right: 8, bottom: 4 });

  // Park: Equipment, Clock & Nature
  addProp('equip_bollard', 28, R1 + 12, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });
  addProp('equip_storm_grate', 16, R1 + 20, 1, 1, false);
  addProp('culture_park_clock', 18, R1 + 4, 1, 2, true, { top: 34, left: 10, right: 10, bottom: 4 });
  addProp('nature_earthworm', 12, R1 + 18, 1, 1, false);
  addProp('nature_butterfly_pupa', 10, R1 + 8, 1, 1, false);
  addProp('nature_frog_eggs', 21, R1 + 10, 1, 1, false);
  addProp('wonders_windmill', 7, R1 + 5, 1, 1, false);

  // Plaza: Utility Equipment, Culture Boards & Puddle
  addProp('equip_transformer', 34, R1 + 6, 1, 2, true, { top: 44, left: 12, right: 12, bottom: 4 });
  addProp('equip_hydrant_sign', 59, R1 + 17, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('equip_evac_sign', 54, R1 + 18, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('equip_guide_map', 42, R1 + 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('wonders_puddle', 42, R1 + 10, 1, 1, false);
  addProp('culture_festival_board', 40, R1 + 4, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('culture_election_board', 50, R1 + 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });

  // School Yard: Rainwater Tank
  addProp('equip_rainwater_tank', 71, R1 + 7, 1, 2, true, { top: 36, left: 10, right: 10, bottom: 4 });

  // Residential: Road Equipment, Patrol Car, Coin Laundry & Cucumber
  addProp('equip_gutter', 17, R2 + 9, 1, 1, false);
  addProp('equip_road_white_line', 18, R2 + 11, 1, 1, false);
  addProp('equip_water_meter', 9, R2 + 5, 1, 1, false);
  addProp('culture_patrol_car', 26, R2 + 8, 2, 2, true, { top: 14, left: 4, right: 4, bottom: 4 });
  addProp('shop_coin_laundry', 14, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('nature_cucumber', 8, R2 + 17, 1, 1, false);

  // Shopping Street: South Promenade & Diverse Local Shops
  fillRect(tiles, 33, R2 + 16, 28, 4, 'stone_trim');
  addProp('shop_florist', 34, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_cleaning', 38, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_shoes', 42, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_barber', 49, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_wagashi', 53, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_clock', 57, R2 + 17, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_post_sorting', 34, R2 + 13, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_repair', 38, R2 + 12, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_pharmacy', 33, R2 + 2, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_recycle', 52, R2 + 13, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_petshop', 60, R2 + 13, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });

  // Station Front: Traffic Safety Equipment, Ambulance & Station Services
  addProp('equip_guardrail', 69, R2 + 11, 2, 1, true, { top: 14, left: 4, right: 4, bottom: 4 });
  addProp('equip_road_sign_stop', 67, R2 + 8, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('equip_stop_line', 73, R2 + 9, 1, 1, false);
  addProp('equip_bus_bench', 73, R2 + 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('equip_road_reflector', 66, R2 + 10, 1, 1, false);
  addProp('equip_acoustic_signal', 75, R2 + 10, 1, 2, true, { top: 52, left: 12, right: 12, bottom: 4 });
  addProp('culture_ambulance', 91, R2 + 2, 2, 2, true, { top: 14, left: 4, right: 4, bottom: 4 });
  addProp('shop_bikeshop', 90, R2 + 8, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_bank', 89, R2 + 12, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_bento', 67, R2 + 15, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_gas_station', 72, R2 + 2, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('shop_auto_repair', 65, R2 + 2, 2, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });

  // ---- V14 LIFE STUDIES (生活科) CLEANLY ARRANGED PROPS (4 PER DISTRICT = 36) ----
  // 1. Forest
  addProp('v14_forest_tree_plate', 19, 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_forest_wildlife_sign', 13, 18, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_forest_water_spring', 5, 14, 2, 1, false);
  addProp('v14_forest_trail_marker', 23, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // 2. Riverside
  addProp('v14_lifebuoy_box', 51, 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_river_fish_board', 35, 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_river_cleanup_sign', 59, 14, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_river_stepping_stones', 39, 6, 2, 1, false);

  // 3. Library
  addProp('v14_reading_lamp_bench', 73, 16, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_braille_book_guide', 72, 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_library_flower_clock', 83, 8, 2, 1, false);
  addProp('v14_umbrella_lock_stand', 81, 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });

  // 4. Park
  addProp('v14_birdbath', 17, R1 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_insect_hotel', 25, R1 + 15, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_park_exercise_bar', 19, R1 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_park_compost', 12, R1 + 5, 1, 1, true, { top: 16, left: 8, right: 8, bottom: 4 });

  // 5. Central Plaza
  addProp('v14_eco_station', 52, R1 + 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_plaza_seasonal_bed', 40, R1 + 14, 2, 1, false);
  addProp('v14_drinking_tap_plaza', 56, R1 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_dog_manner_sign', 35, R1 + 10, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // 6. School
  addProp('v14_rain_gauge', 69, R1 + 7, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('v14_insect_obs_corner', 84, R1 + 7, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_crossing_flag_box', 76, R1 + 21, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('v14_school_footwash', 72, R1 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // 7. Residential
  addProp('v14_kodomo_110', 19, R2 + 3, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_newspaper_box', 4, R2 + 3, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_milk_box', 4, R2 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_gas_meter', 25, R2 + 14, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });

  // 8. Shopping Street
  addProp('v14_shopping_map', 42, R2 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_milk_carton_box', 58, R2 + 5, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v14_wooden_bench_rest', 42, R2 + 8, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_point_card_board', 50, R2 + 8, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // 9. Station Front
  addProp('v14_station_coin_locker', 84, R2 + 13, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_station_taxi_stand', 69, R2 + 13, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v14_station_evac_map', 80, R2 + 3, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v14_station_curved_mirror', 76, R2 + 3, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });

  // ---- V15 ADDITIONAL DISCOVERY POINTS ACROSS ALL 9 AREAS (30) ----
  // 1. Forest (4)
  addProp('v15_forest_squirrel', 27, 7, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_forest_woodpecker', 16, 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_forest_moss_fern', 20, 20, 1, 1, false);
  addProp('v15_forest_thinning_sign', 28, 12, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // 2. Riverside (3)
  addProp('v15_river_grasshopper', 53, 20, 1, 1, false);
  addProp('v15_river_reed_filter', 61, 18, 2, 1, false);
  addProp('v15_river_ferry_sign', 43, 21, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });

  // 3. Library (4)
  addProp('v15_library_bookmobile', 69, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_library_telescope', 86, 4, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_library_local_archive', 70, 20, 1, 1, true, { top: 18, left: 10, right: 10, bottom: 4 });
  addProp('v15_library_pressed_flower', 84, 20, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });

  // 4. Park (3)
  addProp('v15_park_kingfisher', 24, R1 + 3, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_park_kamado_bench', 25, R1 + 18, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_park_green_curtain', 5, R1 + 7, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // 5. Central Plaza (3)
  addProp('v15_plaza_permeable_paving', 37, R1 + 3, 2, 1, false);
  addProp('v15_plaza_solar_light', 60, R1 + 3, 1, 1, true, { top: 18, left: 12, right: 12, bottom: 4 });
  addProp('v15_plaza_fire_hose_box', 39, R1 + 20, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });

  // 6. School (4)
  addProp('v15_school_gourd_trellis', 68, R1 + 14, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_school_line_marker', 82, R1 + 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_school_flagpole', 80, R1 + 10, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_school_rabbit_hutch', 89, R1 + 4, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // 7. Residential (3)
  addProp('v15_res_ev_charger', 21, R2 + 18, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_res_delivery_locker', 11, R2 + 19, 1, 1, true, { top: 16, left: 10, right: 10, bottom: 4 });
  addProp('v15_res_green_hedge', 27, R2 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // 8. Shopping Street (3)
  addProp('v15_shop_tofu', 53, R2 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_shop_dagashi', 46, R2 + 19, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_shop_electronics', 57, R2 + 20, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  // 9. Station Front (3)
  addProp('v15_station_info_kiosk', 69, R2 + 1, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_station_disaster_shed', 91, R2 + 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('v15_station_ticket_gate', 88, R2 + 16, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });

  return {
    cols: MAP_COLS,
    rows: MAP_ROWS,
    tiles,
    solidTiles,
    props,
  };
}

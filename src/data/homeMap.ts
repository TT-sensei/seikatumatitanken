import type { PortalDef, WorldProp } from '../types';
import type { TileKind, TownMapData } from './townMap';

export const HOME_COLS = 28;
export const HOME_ROWS = 20;

export const HOME_PORTALS: PortalDef[] = [
  {
    id: 'enter_home',
    label: '自分の家の玄関',
    sublabel: 'くらし体験モードへ！',
    actionLabel: '中に入る',
    fromMap: 'town',
    toMap: 'home_inside',
    tx: 6.5,
    ty: 52,
    destTx: 13.5,
    destTy: 16.4,
    range: 84,
  },
  {
    id: 'exit_home',
    label: 'おうちの玄関（外へ）',
    sublabel: '住宅街（まち）へ戻る',
    actionLabel: '外へ出る',
    fromMap: 'home_inside',
    toMap: 'town',
    tx: 13.5,
    ty: 17.8,
    destTx: 6.5,
    destTy: 52.8,
    range: 80,
  },
];

function fillRect(
  grid: TileKind[][],
  x0: number,
  y0: number,
  w: number,
  h: number,
  kind: TileKind,
): void {
  for (let y = y0; y < y0 + h; y++) {
    if (y < 0 || y >= HOME_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= HOME_COLS) continue;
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
    if (y < 0 || y >= HOME_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= HOME_COLS) continue;
      solid[y][x] = value;
    }
  }
}

/**
 * Builds the cozy indoor Home (自分の家) exploration & life-simulation map (28x20 tiles):
 * - Top-left:     台所・ダイニング (Kitchen & Dining) -> Cooking mini-game!
 * - Top-right:    洗面所・お風呂・洗濯場 (Washbasin, Bath & Laundry)
 * - Bottom-left:  リビング (Living Room) -> Cleaning & Tidying mini-game!
 * - Bottom-center:玄関 (Genkan / Entrance) -> Morning Routine mini-game & Exit!
 * - Bottom-right: 子ども部屋・寝室 (Bedroom & Closet)
 */
export function buildHomeMap(): TownMapData {
  const tiles: TileKind[][] = Array.from({ length: HOME_ROWS }, () =>
    Array.from({ length: HOME_COLS }, () => 'school_wall' as TileKind),
  );
  const solidTiles: boolean[][] = Array.from({ length: HOME_ROWS }, () =>
    Array.from({ length: HOME_COLS }, () => true),
  );

  const carveRoom = (x: number, y: number, w: number, h: number, floor: TileKind) => {
    fillRect(tiles, x, y, w, h, floor);
    fillSolid(solidTiles, x, y, w, h, false);
  };

  // Central Hallway connecting all rooms (tx 2..25, ty 9..11)
  carveRoom(2, 9, 24, 3, 'school_hall_floor');

  // Top-Left: 台所・ダイニング (tx 2..14, ty 2..7) + wide doorway at tx 7..9, ty 8
  carveRoom(2, 2, 13, 6, 'wood_floor');
  carveRoom(7, 8, 3, 1, 'school_hall_floor');

  // Top-Right: 洗面所・お風呂・洗濯場 (tx 16..25, ty 2..7) + doorway at tx 19..20, ty 8
  carveRoom(16, 2, 10, 6, 'school_entrance_tile');
  carveRoom(19, 8, 2, 1, 'school_hall_floor');

  // Bottom-Left: リビング (tx 2..10, ty 13..17) + doorway at tx 5..6, ty 12
  carveRoom(2, 13, 9, 5, 'school_class_floor');
  fillRect(tiles, 4, 14, 5, 3, 'school_carpet');
  carveRoom(5, 12, 2, 1, 'school_hall_floor');

  // Bottom-Center: 玄関 (tx 12..15, ty 12..18)
  carveRoom(12, 12, 4, 4, 'school_hall_floor');
  carveRoom(12, 16, 4, 3, 'school_entrance_tile');
  fillRect(tiles, 13, 17, 2, 1, 'school_mat');

  // Bottom-Right: 子ども部屋・寝室 (tx 17..25, ty 13..17) + doorway at tx 20..21, ty 12
  carveRoom(17, 13, 9, 5, 'school_class_floor');
  fillRect(tiles, 19, 14, 5, 3, 'school_carpet');
  carveRoom(20, 12, 2, 1, 'school_hall_floor');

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
  ) => {
    props.push({
      id: `home_prop_${autoId++}`,
      type,
      tx,
      ty,
      wTiles,
      hTiles,
      solid,
      colliderInset,
    });
  };

  // ---- 台所・ダイニング (Top-Left) ----
  addProp('home_kitchen_counter', 2, 2, 3, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('home_sink', 5, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('home_fridge', 8, 2, 2, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
  addProp('home_cupboard', 12, 2, 2, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
  addProp('home_dining_table', 4, 5, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });

  // ---- 洗面所・お風呂・洗濯場 (Top-Right) ----
  addProp('home_washbasin', 16, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('home_washing_machine', 19, 2, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('home_bathtub', 22, 2, 3, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });

  // ---- 廊下 (Hallway) ----
  addProp('home_light_switch', 11, 9, 1, 1, false);
  addProp('home_wall_clock', 15, 9, 1, 1, false);
  addProp('home_outlet', 23, 9, 1, 1, false);

  // ---- リビング (Bottom-Left) ----
  addProp('home_sofa', 3, 14, 3, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('home_window_spot', 2, 13, 2, 1, false);
  addProp('home_cleaning_closet', 9, 13, 1, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('planter', 2, 16, 1, 1, true, { top: 14, left: 8, right: 8, bottom: 4 });

  // ---- 玄関 (Bottom-Center) ----
  addProp('home_shoe_shelf', 12, 15, 1, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('home_genkan_shoes', 15, 16, 1, 1, false);

  // ---- 子ども部屋・寝室 (Bottom-Right) ----
  addProp('home_bed', 22, 14, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('home_closet', 17, 13, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('study_table', 18, 16, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });

  // ---- 暮らしの道具チェックポイント (v10) ----
  addProp('home_broom_dustpan', 7, 14, 1, 1, false);
  addProp('home_clothespin', 21, 5, 1, 1, false);
  addProp('home_thermometer', 21, 16, 1, 1, false);
  addProp('home_thermos', 10, 6, 1, 1, false);
  addProp('home_flashlight_battery', 14, 13, 1, 1, false);
  addProp('home_calendar_alarm', 17, 15, 1, 1, false);
  addProp('home_measuring_cup', 3, 4, 1, 1, false);
  addProp('home_umbrella_mat', 15, 17, 1, 1, false);
  addProp('home_food_container', 11, 5, 1, 1, false);

  return {
    cols: HOME_COLS,
    rows: HOME_ROWS,
    tiles,
    solidTiles,
    props,
  };
}

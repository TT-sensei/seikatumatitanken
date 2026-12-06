import type { PortalDef, WorldProp } from '../types';
import type { TileKind, TownMapData } from './townMap';

export const SCHOOL_COLS = 36;
export const SCHOOL_ROWS = 24;

export const PORTALS: PortalDef[] = [
  {
    id: 'enter_school',
    label: '学校の入り口（昇降口）',
    sublabel: '学校探検モードへ！',
    actionLabel: '中に入る',
    fromMap: 'town',
    toMap: 'school_inside',
    tx: 77,
    ty: 31,
    destTx: 17.5,
    destTy: 20.2,
    range: 76,
  },
  {
    id: 'exit_school',
    label: '昇降口の出口',
    sublabel: '学校の校庭（まち）へ戻る',
    actionLabel: '外へ出る',
    fromMap: 'school_inside',
    toMap: 'town',
    tx: 17.5,
    ty: 21.8,
    destTx: 77.5,
    destTy: 31.8,
    range: 76,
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
    if (y < 0 || y >= SCHOOL_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= SCHOOL_COLS) continue;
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
    if (y < 0 || y >= SCHOOL_ROWS) continue;
    for (let x = x0; x < x0 + w; x++) {
      if (x < 0 || x >= SCHOOL_COLS) continue;
      solid[y][x] = value;
    }
  }
}

/**
 * Builds the indoor elementary school exploration map (36x24 tiles):
 * - Top-left:     1年・2年の教室 (Classroom)
 * - Top-center:   理科室・生活科室 (Science & Life Studies Room)
 * - Top-right:    音楽室 (Music Room)
 * - Middle:       広い廊下 (Main Hallway)
 * - Bottom-left:  図書コーナー (School Library Corner)
 * - Bottom-center:昇降口 / 玄関 (Entrance Hall with Exit to Town)
 * - Bottom-right: 保健室 (Infirmary / Nurse's Office)
 */
export function buildSchoolMap(): TownMapData {
  const tiles: TileKind[][] = Array.from({ length: SCHOOL_ROWS }, () =>
    Array.from({ length: SCHOOL_COLS }, () => 'school_wall' as TileKind),
  );
  const solidTiles: boolean[][] = Array.from({ length: SCHOOL_ROWS }, () =>
    Array.from({ length: SCHOOL_COLS }, () => true),
  );

  const carveRoom = (x: number, y: number, w: number, h: number, floor: TileKind) => {
    fillRect(tiles, x, y, w, h, floor);
    fillSolid(solidTiles, x, y, w, h, false);
  };

  // Main Hallway (tx 2..33, ty 11..14)
  carveRoom(2, 11, 32, 4, 'school_hall_floor');

  // Top-Left: 1年・2年の教室 (tx 2..11, ty 2..9) + doorway at tx 6..7, ty 10
  carveRoom(2, 2, 10, 8, 'school_class_floor');
  carveRoom(6, 10, 2, 1, 'school_hall_floor');

  // Top-Center: 理科室・生活科室 (tx 13..22, ty 2..9) + doorway at tx 17..18, ty 10
  carveRoom(13, 2, 10, 8, 'school_class_floor');
  carveRoom(17, 10, 2, 1, 'school_hall_floor');

  // Top-Right: 音楽室 (tx 24..33, ty 2..9) + doorway at tx 28..29, ty 10
  carveRoom(24, 2, 10, 8, 'school_class_floor');
  carveRoom(28, 10, 2, 1, 'school_hall_floor');

  // Bottom-Left: 図書コーナー (tx 2..13, ty 16..21) + doorway at tx 7..8, ty 15
  carveRoom(2, 16, 12, 6, 'school_class_floor');
  fillRect(tiles, 4, 18, 6, 3, 'school_carpet'); // Cozy reading mat
  carveRoom(7, 15, 2, 1, 'school_hall_floor');

  // Bottom-Center: 昇降口 (Entrance Hall: tx 15..20, ty 15..22)
  carveRoom(15, 15, 6, 4, 'school_hall_floor');
  carveRoom(15, 19, 6, 3, 'school_entrance_tile');
  fillRect(tiles, 17, 21, 2, 1, 'school_mat');

  // Bottom-Right: 保健室 (Infirmary: tx 22..33, ty 16..21) + doorway at tx 26..27, ty 15
  carveRoom(22, 16, 12, 6, 'school_class_floor');
  fillRect(tiles, 25, 18, 5, 3, 'school_carpet');
  carveRoom(26, 15, 2, 1, 'school_hall_floor');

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
      id: `sch_prop_${autoId++}`,
      type,
      tx,
      ty,
      wTiles,
      hTiles,
      solid,
      colliderInset,
    });
  };

  // ---- 昇降口 (Entrance Hall) ----
  addProp('shoe_locker', 15, 19, 1, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('umbrella_stand', 20, 19, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
  addProp('school_motto_board', 19, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });

  // ---- 広い廊下 (Main Hallway) ----
  addProp('evacuation_map', 11, 11, 2, 1, false);
  addProp('handwash_sink', 14, 11, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('fire_extinguisher', 22, 11, 1, 1, true, { top: 14, left: 12, right: 12, bottom: 4 });
  addProp('lunch_cart', 24, 11, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('student_art_board', 3, 11, 2, 1, false);

  // ---- 1年・2年の教室 (Top-Left) ----
  addProp('blackboard', 4, 2, 4, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
  addProp('teacher_desk', 5, 4, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('school_desk', 3, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('school_desk', 7, 6, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('school_desk', 3, 8, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('morning_glory_pot', 10, 3, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
  addProp('randoseru_shelf', 2, 3, 1, 2, true, { top: 8, left: 4, right: 4, bottom: 4 });

  // ---- 理科室・生活科室 (Top-Center) ----
  addProp('blackboard', 16, 2, 3, 1, true, { top: 6, left: 4, right: 4, bottom: 4 });
  addProp('science_table', 14, 5, 3, 2, true, { top: 10, left: 6, right: 6, bottom: 4 });
  addProp('microscope', 15, 5, 1, 1, false);
  addProp('medaka_tank', 19, 4, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('school_globe', 21, 7, 1, 1, true, { top: 12, left: 8, right: 8, bottom: 4 });
  addProp('hyacinth_jar', 14, 8, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });

  // ---- 音楽室 (Top-Right) ----
  addProp('grand_piano', 25, 3, 3, 2, true, { top: 12, left: 6, right: 6, bottom: 4 });
  addProp('xylophone', 30, 5, 2, 1, true, { top: 12, left: 4, right: 4, bottom: 4 });
  addProp('music_stand', 26, 7, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });
  addProp('music_stand', 30, 7, 1, 1, true, { top: 12, left: 10, right: 10, bottom: 4 });

  // ---- 図書コーナー (Bottom-Left) ----
  addProp('bookshelf_tall', 2, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('bookshelf_tall', 5, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('bookshelf_tall', 10, 16, 2, 1, true, { top: 8, left: 4, right: 4, bottom: 4 });
  addProp('study_table', 10, 19, 3, 2, true, { top: 10, left: 6, right: 6, bottom: 4 });

  // ---- 保健室 (Bottom-Right) ----
  addProp('infirmary_bed', 30, 17, 3, 2, true, { top: 10, left: 4, right: 4, bottom: 4 });
  addProp('height_scale', 23, 17, 1, 2, true, { top: 12, left: 8, right: 8, bottom: 4 });
  addProp('eye_chart', 29, 16, 1, 1, false);
  addProp('first_aid_desk', 23, 20, 2, 1, true, { top: 10, left: 4, right: 4, bottom: 4 });

  // ---- 生活の不思議道具 (v10) ----
  addProp('wonders_magnet_compass', 18, 7, 1, 1, false);
  addProp('wonders_pencil_eraser', 8, 8, 1, 1, false);

  return {
    cols: SCHOOL_COLS,
    rows: SCHOOL_ROWS,
    tiles,
    solidTiles,
    props,
  };
}

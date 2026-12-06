export const PROP_PNG_KEYS = [
  'acorn_tree',
  'bench',
  'bicycle_rack',
  'bigtree',
  'birdhouse',
  'book_kiosk',
  'book_return_box',
  'building_fire_station',
  'building_library',
  'building_police_box',
  'building_school',
  'building_station',
  'building_supermarket',
  'bulletin',
  'bus_stop',
  'clock_tower',
  'compass_rose',
  'fire_hydrant',
  'fire_truck',
  'flowerbed',
  'fountain',
  'ginkgo_tree',
  'hedge',
  'hero_statue',
  'history_stone',
  'horizontal_bar',
  'house_amber',
  'house_blue',
  'house_green',
  'house_red',
  'hydrangea',
  'lamp',
  'mailbox',
  'maple_tree',
  'mascot_statue',
  'mirror',
  'peace_bell',
  'persimmon_tree',
  'public_phone',
  'recycling',
  'river_stone_monument',
  'sakura_tree',
  'security_lamp',
  'shop_bakery',
  'shop_books',
  'shop_sweets',
  'shop_veggie',
  'shopping_lantern',
  'shopping_mascot_statue',
  'signpost',
  'slide',
  'soccer_goal',
  'stall_crepe',
  'stump',
  'sundial',
  'sunflower_bed',
  'swing',
  'time_capsule_monument',
  'timetable_board',
  'town_aed',
  'town_bus',
  'town_delivery_truck',
  'town_disaster_board',
  'town_disaster_speaker',
  'town_garbage_truck',
  'town_map_board',
  'town_park_sandbox',
  'town_park_water_fountain',
  'town_public_restroom',
  'town_rice_field',
  'town_river_gauge',
  'town_river_sluice',
  'town_shrine_festival',
  'town_statue',
  'town_utility_pole',
  'train_car',
  'tree_oak',
  'tree_pine',
  'tree_round',
  'veggie_crates',
  'vending',
  'weather_box',
  'weathervane_tower',
  'welcome_arch_monument',
  'willow_tree',
] as const;

export function loadPropImages(): Record<string, HTMLImageElement> {
  const map: Record<string, HTMLImageElement> = {};
  for (const key of PROP_PNG_KEYS) {
    const img = new Image();
    img.src = `assets/props/${key}.png`;
    map[key] = img;
  }
  return map;
}

const FLAT_CONTAIN_TYPES = new Set([
  'compass_rose',
  'town_park_sandbox',
  'town_rice_field',
  'flowerbed',
  'sunflower_bed',
  'hedge',
]);

const WIDTH_FIT_TYPES = new Set([
  'building_school',
  'building_library',
  'building_station',
  'building_fire_station',
  'building_police_box',
  'building_supermarket',
  'town_public_restroom',
  'town_shrine_festival',
  'house_red',
  'house_blue',
  'house_green',
  'house_amber',
  'shop_bakery',
  'shop_books',
  'shop_sweets',
  'shop_veggie',
  'fountain',
  'welcome_arch_monument',
  'stall_crepe',
  'bus_stop',
  'train_car',
  'town_bus',
  'fire_truck',
  'town_delivery_truck',
  'town_garbage_truck',
  'town_river_sluice',
  'swing',
  'slide',
  'soccer_goal',
  'bicycle_rack',
  'recycling',
  'veggie_crates',
  'bench',
  'bulletin',
  'town_map_board',
  'timetable_board',
  'town_disaster_board',
  'horizontal_bar',
]);

export interface PropDrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
  drawShadow: boolean;
  shadowRx: number;
  shadowRy: number;
}

export function computePropDrawRect(
  type: string,
  px: number,
  py: number,
  pw: number,
  ph: number,
  imgW: number,
  imgH: number,
): PropDrawRect {
  const aspect = imgW / Math.max(1, imgH);

  if (FLAT_CONTAIN_TYPES.has(type)) {
    if (type === 'compass_rose') {
      const size = Math.min(pw * 0.78, ph * 1.42);
      return {
        x: px + (pw - size) / 2,
        y: py + (ph - size) / 2,
        w: size,
        h: size,
        drawShadow: false,
        shadowRx: 0,
        shadowRy: 0,
      };
    }
    const pad = type === 'hedge' ? 0.98 : 0.94;
    const scale = Math.min((pw * pad) / imgW, (ph * pad) / imgH);
    const w = imgW * scale;
    const h = imgH * scale;
    return {
      x: px + (pw - w) / 2,
      y: py + (ph - h) / 2,
      w,
      h,
      drawShadow: false,
      shadowRx: 0,
      shadowRy: 0,
    };
  }

  if (WIDTH_FIT_TYPES.has(type)) {
    let w = pw * 0.98;
    let h = w / aspect;
    const maxH =
      type === 'building_school' || type === 'building_station'
        ? ph * 1.42
        : type.startsWith('building_') || type.startsWith('house_') || type.startsWith('shop_')
          ? ph * 1.3
          : ph * 1.25;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    const bottomPad = type === 'fountain' ? 8 : 2;
    return {
      x: px + (pw - w) / 2,
      y: py + ph - h - bottomPad,
      w,
      h,
      drawShadow: true,
      shadowRx: Math.min(w * 0.46, pw * 0.48),
      shadowRy: Math.max(6, ph * 0.08),
    };
  }

  // Tall upright monuments, trees, lamps, poles, and 1x1 props
  let heightFactor = 1.14;
  let maxWidthFactor = 1.25;
  if (type === 'bigtree') {
    heightFactor = 1.28;
    maxWidthFactor = 1.38;
  } else if (type.endsWith('_tree')) {
    heightFactor = 1.16;
    maxWidthFactor = 1.22;
  } else if (type === 'clock_tower' || type === 'town_utility_pole' || type === 'town_disaster_speaker') {
    heightFactor = 1.24;
    maxWidthFactor = 1.05;
  } else if (type === 'lamp' || type === 'security_lamp' || type === 'shopping_lantern') {
    heightFactor = 1.08;
    maxWidthFactor = 0.95;
  }

  let h = ph * heightFactor;
  let w = h * aspect;
  if (w > pw * maxWidthFactor) {
    w = pw * maxWidthFactor;
    h = w / aspect;
  }

  return {
    x: px + (pw - w) / 2,
    y: py + ph - h - 2,
    w,
    h,
    drawShadow: true,
    shadowRx: Math.min(w * 0.42, pw * 0.42),
    shadowRy: Math.max(5, Math.min(12, ph * 0.09)),
  };
}

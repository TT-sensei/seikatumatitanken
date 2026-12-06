import type { TileKind } from '../data/townMap';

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

function drawTreeVariant(main: string, light: string, dark: string, fruit?: string): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(32, 32);
  px(ctx, 8, 26, 16, 4, 'rgba(20,30,20,0.22)');
  px(ctx, 13, 18, 6, 11, '#7a4b2a');
  px(ctx, 14, 18, 2, 10, '#96613a');
  px(ctx, 6, 6, 20, 14, dark);
  px(ctx, 8, 4, 16, 14, main);
  px(ctx, 5, 9, 22, 9, main);
  px(ctx, 9, 5, 6, 5, light);
  px(ctx, 17, 7, 5, 4, light);
  if (fruit) {
    px(ctx, 9, 10, 2, 2, fruit);
    px(ctx, 20, 12, 2, 2, fruit);
    px(ctx, 14, 14, 2, 2, fruit);
    px(ctx, 17, 6, 2, 2, fruit);
  }
  return c;
}

function drawNpc(
  hair: string,
  hat: string | null,
  top: string,
  accent: string,
  pants: string,
): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(16, 24);
  px(ctx, 4, 3, 8, 7, '#ffdfc4');
  px(ctx, 4, 2, 8, 3, hair);
  px(ctx, 3, 4, 2, 4, hair);
  px(ctx, 11, 4, 2, 4, hair);
  if (hat) {
    px(ctx, 3, 1, 10, 3, hat);
    px(ctx, 4, 0, 8, 2, hat);
  }
  px(ctx, 5, 6, 2, 2, '#222');
  px(ctx, 9, 6, 2, 2, '#222');
  px(ctx, 4, 8, 1, 1, '#f4a29e');
  px(ctx, 11, 8, 1, 1, '#f4a29e');
  px(ctx, 4, 10, 8, 7, top);
  px(ctx, 6, 11, 4, 5, accent);
  px(ctx, 2, 11, 2, 5, top);
  px(ctx, 12, 11, 2, 5, top);
  px(ctx, 2, 15, 2, 2, '#ffdfc4');
  px(ctx, 12, 15, 2, 2, '#ffdfc4');
  px(ctx, 5, 17, 2, 5, pants);
  px(ctx, 9, 17, 2, 5, pants);
  px(ctx, 4, 21, 3, 2, '#4a3525');
  px(ctx, 9, 21, 3, 2, '#4a3525');
  return c;
}

export function registerExtraAssets(
  tiles: Record<TileKind, HTMLCanvasElement[]>,
  props: Record<string, HTMLCanvasElement>,
): void {
  // ==================== SCHOOL INTERIOR TILES ====================
  {
    // school_hall_floor: warm polished hallway planks
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 16, '#dfb784');
    px(ctx, 0, 7, 16, 1, '#c69963');
    px(ctx, 0, 15, 16, 1, '#c69963');
    px(ctx, 8, 0, 1, 7, '#c69963');
    px(ctx, 4, 8, 1, 7, '#c69963');
    px(ctx, 1, 2, 6, 1, '#edd0a6');
    px(ctx, 6, 10, 6, 1, '#edd0a6');
    tiles['school_hall_floor'] = [c];
  }
  {
    // school_class_floor: bright classroom wood floor
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 16, '#edd3a8');
    px(ctx, 0, 7, 16, 1, '#d7b988');
    px(ctx, 0, 15, 16, 1, '#d7b988');
    px(ctx, 5, 0, 1, 7, '#d7b988');
    px(ctx, 11, 8, 1, 7, '#d7b988');
    px(ctx, 1, 2, 3, 1, '#f7e5c5');
    px(ctx, 6, 10, 4, 1, '#f7e5c5');
    tiles['school_class_floor'] = [c];
  }
  {
    // school_entrance_tile: slate genkan tile
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 16, '#cfd6de');
    px(ctx, 0, 7, 16, 1, '#b3bcc7');
    px(ctx, 7, 0, 1, 16, '#b3bcc7');
    px(ctx, 1, 1, 5, 5, '#dce2e9');
    px(ctx, 9, 9, 5, 5, '#dce2e9');
    tiles['school_entrance_tile'] = [c];
  }
  {
    // school_wall: clean cream & teal wainscot interior wall
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 9, '#f6f1e3');
    px(ctx, 0, 9, 16, 1, '#c8b99e');
    px(ctx, 0, 10, 16, 5, '#6a8f8c');
    px(ctx, 0, 15, 16, 1, '#4d6b69');
    px(ctx, 0, 0, 16, 2, '#4a5568');
    tiles['school_wall'] = [c];
  }
  {
    // school_carpet: soft mint-blue reading/infirmary rug
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 16, '#9fd4c4');
    px(ctx, 1, 1, 14, 14, '#b6e2d4');
    px(ctx, 3, 3, 2, 2, '#9fd4c4');
    px(ctx, 11, 11, 2, 2, '#9fd4c4');
    tiles['school_carpet'] = [c];
  }
  {
    // school_mat: welcoming red-amber exit mat
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 0, 0, 16, 16, '#cfd6de');
    px(ctx, 1, 2, 14, 12, '#d97236');
    px(ctx, 2, 3, 12, 10, '#f09a59');
    px(ctx, 6, 7, 4, 2, '#fff5e6');
    tiles['school_mat'] = [c];
  }

  // ==================== NEW TOWN MONUMENTS ====================
  // 1. Forest Mascot Owl Statue (1x2 -> 16x32)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 27, 12, 4, 'rgba(20,30,20,0.22)');
    px(ctx, 3, 20, 10, 8, '#a69e92');
    px(ctx, 2, 19, 12, 2, '#c8c0b4');
    // Carved owl body
    px(ctx, 4, 8, 8, 11, '#7a8a78');
    px(ctx, 5, 6, 6, 4, '#8fa08d');
    px(ctx, 4, 5, 2, 2, '#627060');
    px(ctx, 10, 5, 2, 2, '#627060');
    // Eyes & beak
    px(ctx, 5, 9, 2, 2, '#f7f3e3');
    px(ctx, 9, 9, 2, 2, '#f7f3e3');
    px(ctx, 6, 9, 1, 1, '#222');
    px(ctx, 9, 9, 1, 1, '#222');
    px(ctx, 7, 11, 2, 2, '#d4a24c');
    props['mascot_statue'] = c;
  }

  // 2. Hero / Founder Statue (2x2 -> 32x32)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 5, 27, 22, 4, 'rgba(25,30,40,0.22)');
    px(ctx, 7, 19, 18, 9, '#9f988d');
    px(ctx, 9, 17, 14, 3, '#c9c2b6');
    px(ctx, 11, 22, 10, 4, '#d9b86c'); // gold plaque
    // Bronze founder figure holding a scroll/book
    px(ctx, 13, 5, 6, 5, '#4c7c6f');
    px(ctx, 11, 10, 10, 7, '#3f695d');
    px(ctx, 19, 9, 4, 5, '#689b8d');
    px(ctx, 14, 6, 2, 2, '#7ab0a1');
    props['hero_statue'] = c;
  }

  // 3. Peace Bell Pavilion (2x2 -> 32x32)
  {
    const [c, ctx] = makeCanvas(32, 32);
    px(ctx, 4, 27, 24, 4, 'rgba(25,30,40,0.2)');
    // Stone base
    px(ctx, 6, 24, 20, 4, '#b8b0a2');
    // Wooden pillars
    px(ctx, 8, 9, 3, 16, '#7a4b2a');
    px(ctx, 21, 9, 3, 16, '#7a4b2a');
    // Curved roof
    px(ctx, 4, 6, 24, 4, '#4b6584');
    px(ctx, 7, 3, 18, 3, '#627d9c');
    // Hanging bronze bell
    px(ctx, 15, 9, 2, 3, '#4a3525');
    px(ctx, 12, 12, 8, 8, '#c59d43');
    px(ctx, 11, 19, 10, 2, '#9e7a2b');
    px(ctx, 14, 13, 2, 4, '#f0d47c');
    props['peace_bell'] = c;
  }

  // 4. Weathervane Monument (1x2 -> 16x32)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 4, 27, 8, 3, 'rgba(25,30,40,0.2)');
    px(ctx, 5, 22, 6, 6, '#b5ada1');
    px(ctx, 7, 8, 2, 15, '#475569');
    // N-E-S-W crossbar
    px(ctx, 3, 12, 10, 1, '#64748b');
    // Rooster silhouette on top
    px(ctx, 4, 4, 8, 4, '#d97706');
    px(ctx, 3, 3, 3, 2, '#dc2626');
    px(ctx, 10, 2, 3, 3, '#f59e0b');
    props['weathervane_tower'] = c;
  }

  // 5. River Guardian Stone Monument (1x2 -> 16x32)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 27, 12, 4, 'rgba(20,30,40,0.22)');
    px(ctx, 3, 22, 10, 6, '#8f9aa6');
    px(ctx, 4, 7, 8, 16, '#a8b4c0');
    px(ctx, 5, 5, 6, 3, '#c4cfd9');
    // Wave motif carved in blue
    px(ctx, 5, 11, 6, 2, '#3b82c4');
    px(ctx, 5, 15, 6, 2, '#5ca8e6');
    px(ctx, 6, 19, 4, 1, '#3b82c4');
    props['river_stone_monument'] = c;
  }

  // 6. Station Welcome Arch Monument (3x2 -> 48x32)
  {
    const [c, ctx] = makeCanvas(48, 32);
    // Two side columns
    px(ctx, 3, 8, 5, 23, '#3b5878');
    px(ctx, 40, 8, 5, 23, '#3b5878');
    px(ctx, 2, 27, 7, 4, '#94a3b8');
    px(ctx, 39, 27, 7, 4, '#94a3b8');
    // Top banner arch
    px(ctx, 2, 3, 44, 7, '#2563eb');
    px(ctx, 4, 4, 40, 5, '#fef3c7');
    // Colorful lettering dots
    px(ctx, 9, 6, 5, 2, '#ef4444');
    px(ctx, 17, 6, 6, 2, '#f59e0b');
    px(ctx, 26, 6, 6, 2, '#10b981');
    px(ctx, 35, 6, 4, 2, '#3b82f6');
    props['welcome_arch_monument'] = c;
  }

  // 7. Shopping Street Lucky Cat Statue (1x2 -> 16x32)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 3, 27, 10, 4, 'rgba(30,20,20,0.2)');
    px(ctx, 3, 21, 10, 7, '#b45309');
    // White ceramic maneki-neko
    px(ctx, 4, 10, 8, 11, '#fffdf7');
    px(ctx, 4, 7, 2, 3, '#e11d48'); // ear
    px(ctx, 10, 7, 2, 3, '#e11d48');
    px(ctx, 5, 11, 2, 1, '#222');
    px(ctx, 9, 11, 2, 1, '#222');
    px(ctx, 4, 14, 8, 2, '#e11d48'); // red collar
    px(ctx, 7, 15, 2, 2, '#facc15'); // gold bell
    px(ctx, 11, 11, 2, 4, '#fffdf7'); // beckoning paw
    props['shopping_mascot_statue'] = c;
  }

  // 8. Time Capsule Monument (1x2 -> 16x32)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 3, 27, 10, 4, 'rgba(20,30,40,0.2)');
    px(ctx, 3, 20, 10, 8, '#cbd5e1');
    px(ctx, 5, 9, 6, 12, '#38bdf8');
    px(ctx, 6, 7, 4, 3, '#7dd3fc');
    px(ctx, 6, 13, 4, 4, '#fef08a');
    props['time_capsule_monument'] = c;
  }

  // 9. Plaza Compass Rose Stone Inlay (2x1 -> 32x16)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 4, 1, 24, 14, '#cfc5b4');
    px(ctx, 6, 2, 20, 12, '#f5efe6');
    // Star points
    px(ctx, 15, 2, 2, 12, '#2563eb');
    px(ctx, 8, 7, 16, 2, '#2563eb');
    px(ctx, 15, 2, 2, 5, '#dc2626'); // North red arrow
    px(ctx, 14, 6, 4, 4, '#f59e0b');
    props['compass_rose'] = c;
  }

  // ==================== NEW TOWN LIFE STUDIES PROPS ====================
  props['maple_tree'] = drawTreeVariant('#d9532f', '#f08243', '#a6361c');
  props['sakura_tree'] = drawTreeVariant('#f7a8c4', '#ffd1e3', '#d97ba0');
  props['persimmon_tree'] = drawTreeVariant('#4ea34b', '#74c864', '#387e38', '#f97316');

  // Pinecone spot (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 7, 4, 5, '#7c4a26');
    px(ctx, 4, 6, 2, 1, '#9c6238');
    px(ctx, 9, 9, 4, 5, '#6b3e1f');
    px(ctx, 10, 8, 2, 1, '#9c6238');
    props['pinecone_spot'] = c;
  }
  // Cosmos bed (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    for (let i = 0; i < 5; i++) {
      const fx = 3 + i * 6;
      px(ctx, fx + 1, 8, 1, 6, '#3f8f45');
      px(ctx, fx, 4, 4, 4, i % 2 === 0 ? '#f472b6' : '#fbcfe8');
      px(ctx, fx + 1, 5, 2, 2, '#facc15');
    }
    props['cosmos_bed'] = c;
  }
  // Dandelion patch (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    for (let i = 0; i < 5; i++) {
      const fx = 3 + i * 6;
      px(ctx, fx + 1, 9, 1, 5, '#4ca64c');
      px(ctx, fx, 5, 4, 4, i === 2 || i === 4 ? '#f8fafc' : '#facc15');
    }
    props['dandelion_patch'] = c;
  }
  // Sweet potato patch (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 1, 3, 30, 11, '#7c5132');
    px(ctx, 2, 5, 28, 3, '#5a3a22');
    px(ctx, 2, 10, 28, 3, '#5a3a22');
    for (let i = 0; i < 5; i++) {
      px(ctx, 4 + i * 5, 3, 4, 3, '#4ca64c');
      px(ctx, 6 + i * 5, 8, 4, 3, '#65b856');
    }
    props['sweet_potato_patch'] = c;
  }
  // Herb pot (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 9, 8, 6, '#c2693e');
    px(ctx, 3, 8, 10, 2, '#d97b4c');
    px(ctx, 4, 3, 8, 5, '#34a853');
    px(ctx, 6, 2, 4, 3, '#6ee7b7');
    props['herb_pot'] = c;
  }
  // Book return box (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 4, 10, 11, '#2563eb');
    px(ctx, 2, 3, 12, 2, '#1d4ed8');
    px(ctx, 5, 6, 6, 2, '#0f172a');
    px(ctx, 5, 10, 6, 3, '#fef3c7');
    props['book_return_box'] = c;
  }
  // Security lamp (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 7, 6, 2, 24, '#64748b');
    px(ctx, 5, 28, 6, 3, '#475569');
    px(ctx, 6, 4, 7, 3, '#fef08a');
    px(ctx, 4, 14, 4, 3, '#38bdf8'); // neighborhood watch sticker
    props['security_lamp'] = c;
  }
  // School entrance mat (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 1, 3, 14, 10, '#d97236');
    px(ctx, 2, 4, 12, 8, '#f59e0b');
    px(ctx, 6, 6, 4, 4, '#fffbeb');
    props['school_entrance_mat'] = c;
  }
  // Fire hydrant (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 5, 6, 10, '#dc2626');
    px(ctx, 4, 4, 8, 2, '#b91c1c');
    px(ctx, 3, 7, 10, 2, '#ef4444');
    px(ctx, 6, 2, 4, 2, '#facc15');
    props['fire_hydrant'] = c;
  }
  // Garbage sorting sign (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 9, 2, 6, '#64748b');
    px(ctx, 2, 2, 12, 8, '#0ea5e9');
    px(ctx, 3, 3, 10, 6, '#ffffff');
    px(ctx, 4, 4, 3, 4, '#22c55e');
    px(ctx, 8, 4, 4, 2, '#f59e0b');
    px(ctx, 8, 7, 4, 1, '#3b82f6');
    props['garbage_sign'] = c;
  }
  // Shopping lantern (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 7, 4, 2, 26, '#7a4b2a');
    px(ctx, 4, 6, 8, 10, '#ef4444');
    px(ctx, 5, 8, 6, 6, '#fef3c7');
    px(ctx, 5, 5, 6, 1, '#1f2937');
    px(ctx, 5, 16, 6, 1, '#1f2937');
    props['shopping_lantern'] = c;
  }
  // Tactile paving highlight (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 1, 3, 30, 10, '#facc15');
    for (let x = 3; x < 30; x += 4) {
      px(ctx, x, 5, 2, 2, '#eab308');
      px(ctx, x, 9, 2, 2, '#eab308');
    }
    props['tactile_paving'] = c;
  }
  // Public phone booth (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 4, 12, 26, '#16a34a');
    px(ctx, 4, 8, 8, 12, '#bbf7d0');
    px(ctx, 5, 11, 6, 5, '#15803d');
    px(ctx, 3, 2, 10, 3, '#15803d');
    props['public_phone'] = c;
  }
  // Bicycle rack (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 12, 28, 2, '#64748b');
    for (const bx of [5, 14, 23]) {
      px(ctx, bx, 6, 3, 6, '#334155');
      px(ctx, bx + 1, 4, 4, 2, '#3b82f6');
      px(ctx, bx + 4, 6, 3, 6, '#334155');
    }
    props['bicycle_rack'] = c;
  }

  // ==================== SCHOOL INTERIOR PROPS ====================
  // Shoe locker (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 3, 12, 27, '#b07b4b');
    px(ctx, 3, 5, 10, 23, '#8c5d34');
    for (let r = 0; r < 4; r++) {
      px(ctx, 4, 6 + r * 5, 4, 4, '#f8fafc');
      px(ctx, 9, 6 + r * 5, 3, 4, '#fef3c7');
    }
    props['shoe_locker'] = c;
  }
  // Umbrella stand (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 7, 8, 8, '#64748b');
    px(ctx, 5, 2, 2, 6, '#ef4444');
    px(ctx, 8, 1, 2, 7, '#3b82f6');
    px(ctx, 10, 3, 2, 5, '#facc15');
    props['umbrella_stand'] = c;
  }
  // School motto board (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 2, 28, 12, '#8b5a33');
    px(ctx, 4, 4, 24, 8, '#fffbeb');
    px(ctx, 6, 6, 20, 2, '#d97706');
    px(ctx, 8, 9, 16, 2, '#3b82f6');
    props['school_motto_board'] = c;
  }
  // Evacuation map (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 2, 28, 12, '#16a34a');
    px(ctx, 4, 4, 24, 8, '#ffffff');
    px(ctx, 6, 5, 12, 6, '#dbeafe');
    px(ctx, 19, 6, 7, 4, '#22c55e');
    px(ctx, 10, 7, 8, 2, '#ef4444');
    props['evacuation_map'] = c;
  }
  // Handwash sink (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 4, 28, 11, '#e2e8f0');
    px(ctx, 4, 6, 24, 6, '#bae6fd');
    px(ctx, 8, 3, 2, 4, '#64748b');
    px(ctx, 15, 3, 2, 4, '#64748b');
    px(ctx, 22, 3, 2, 4, '#64748b');
    props['handwash_sink'] = c;
  }
  // Fire extinguisher (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 5, 6, 10, '#dc2626');
    px(ctx, 6, 3, 4, 2, '#1f2937');
    px(ctx, 10, 4, 2, 6, '#334155');
    px(ctx, 6, 8, 4, 3, '#fef08a');
    props['fire_extinguisher'] = c;
  }
  // Lunch cart (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 4, 26, 9, '#cbd5e1');
    px(ctx, 5, 2, 7, 5, '#94a3b8'); // soup pot
    px(ctx, 14, 3, 6, 4, '#fef3c7'); // bread tray
    px(ctx, 22, 3, 5, 4, '#93c5fd'); // milk crate
    px(ctx, 5, 13, 3, 2, '#334155');
    px(ctx, 24, 13, 3, 2, '#334155');
    props['lunch_cart'] = c;
  }
  // Student art board (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 2, 28, 12, '#a16207');
    px(ctx, 4, 4, 7, 8, '#fecaca');
    px(ctx, 13, 4, 7, 8, '#bbf7d0');
    px(ctx, 22, 4, 6, 8, '#bfdbfe');
    props['student_art_board'] = c;
  }
  // Blackboard (4x1 -> 64x16)
  {
    const [c, ctx] = makeCanvas(64, 16);
    px(ctx, 2, 2, 60, 12, '#7a4b2a');
    px(ctx, 4, 4, 56, 8, '#1f4e3d');
    px(ctx, 8, 6, 18, 1, '#f8fafc');
    px(ctx, 8, 9, 12, 1, '#fef08a');
    px(ctx, 44, 11, 8, 1, '#ffffff'); // chalk tray
    props['blackboard'] = c;
  }
  // Teacher desk (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 4, 26, 10, '#a1683a');
    px(ctx, 4, 5, 24, 5, '#c48652');
    px(ctx, 20, 6, 5, 3, '#ffffff');
    props['teacher_desk'] = c;
  }
  // School desk (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 4, 12, 8, '#d4a373');
    px(ctx, 18, 4, 12, 8, '#d4a373');
    px(ctx, 4, 12, 8, 3, '#a1683a');
    px(ctx, 20, 12, 8, 3, '#a1683a');
    props['school_desk'] = c;
  }
  // Morning glory pot (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 10, 8, 5, '#2563eb');
    px(ctx, 5, 2, 1, 9, '#16a34a');
    px(ctx, 10, 2, 1, 9, '#16a34a');
    px(ctx, 6, 4, 4, 6, '#22c55e');
    px(ctx, 4, 3, 4, 3, '#8b5cf6');
    px(ctx, 9, 5, 4, 3, '#ec4899');
    props['morning_glory_pot'] = c;
  }
  // Randoseru shelf (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 2, 3, 12, 27, '#b07b4b');
    px(ctx, 4, 5, 8, 5, '#ef4444'); // red randoseru
    px(ctx, 4, 12, 8, 5, '#1e293b'); // black randoseru
    px(ctx, 4, 19, 8, 5, '#3b82f6'); // blue randoseru
    props['randoseru_shelf'] = c;
  }
  // Science table (3x2)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 3, 6, 42, 22, '#334155');
    px(ctx, 5, 8, 38, 16, '#475569');
    px(ctx, 28, 10, 6, 6, '#bae6fd'); // sink basin
    props['science_table'] = c;
  }
  // Microscope (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 4, 12, 8, 3, '#1e293b');
    px(ctx, 9, 5, 2, 8, '#cbd5e1');
    px(ctx, 5, 3, 4, 6, '#f8fafc');
    px(ctx, 4, 9, 6, 2, '#38bdf8');
    props['microscope'] = c;
  }
  // Medaka tank (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 3, 28, 11, '#64748b');
    px(ctx, 4, 5, 24, 7, '#7dd3fc');
    px(ctx, 6, 9, 4, 3, '#22c55e');
    px(ctx, 20, 8, 4, 4, '#22c55e');
    px(ctx, 11, 7, 3, 1, '#f97316'); // medaka
    px(ctx, 16, 9, 3, 1, '#facc15');
    props['medaka_tank'] = c;
  }
  // School globe (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 13, 6, 2, '#7a4b2a');
    px(ctx, 7, 10, 2, 3, '#94a3b8');
    px(ctx, 4, 2, 8, 8, '#38bdf8');
    px(ctx, 5, 4, 3, 3, '#22c55e');
    px(ctx, 9, 6, 2, 3, '#22c55e');
    props['school_globe'] = c;
  }
  // Hyacinth hydroponic jar (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 5, 7, 6, 8, '#bae6fd');
    px(ctx, 6, 10, 4, 4, '#f8fafc'); // roots
    px(ctx, 6, 5, 4, 3, '#a16207'); // bulb
    px(ctx, 5, 2, 6, 4, '#a855f7'); // purple flower
    props['hyacinth_jar'] = c;
  }
  // Grand piano (3x2)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 4, 38, 22, '#1e293b');
    px(ctx, 6, 6, 30, 14, '#0f172a');
    px(ctx, 6, 20, 24, 5, '#ffffff'); // white keys
    for (let x = 8; x < 28; x += 4) {
      px(ctx, x, 20, 2, 3, '#0f172a');
    }
    px(ctx, 12, 26, 12, 4, '#7a4b2a'); // bench
    props['grand_piano'] = c;
  }
  // Xylophone (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 3, 4, 26, 9, '#7a4b2a');
    const barColors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6'];
    for (let i = 0; i < 6; i++) {
      px(ctx, 5 + i * 4, 5, 3, 7 - Math.floor(i / 2), barColors[i]);
    }
    props['xylophone'] = c;
  }
  // Music stand (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 7, 8, 2, 7, '#334155');
    px(ctx, 3, 3, 10, 6, '#475569');
    px(ctx, 4, 4, 8, 4, '#ffffff');
    props['music_stand'] = c;
  }
  // Tall bookshelf (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 2, 28, 13, '#8b5a33');
    px(ctx, 4, 4, 24, 4, '#6e4526');
    px(ctx, 4, 9, 24, 4, '#6e4526');
    const bCols = ['#ef4444', '#3b82f6', '#facc15', '#22c55e', '#ec4899', '#8b5cf6'];
    for (let i = 0; i < 6; i++) {
      px(ctx, 5 + i * 4, 4, 3, 4, bCols[i]);
      px(ctx, 5 + i * 4, 9, 3, 4, bCols[(i + 2) % 6]);
    }
    props['bookshelf_tall'] = c;
  }
  // Study table (3x2)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 6, 40, 20, '#c48652');
    px(ctx, 6, 8, 36, 16, '#dfb183');
    px(ctx, 10, 11, 10, 7, '#ffffff'); // open encyclopedia
    px(ctx, 26, 12, 10, 7, '#dbeafe');
    props['study_table'] = c;
  }
  // Infirmary bed (3x2)
  {
    const [c, ctx] = makeCanvas(48, 32);
    px(ctx, 4, 6, 40, 20, '#94a3b8');
    px(ctx, 6, 8, 36, 16, '#ffffff');
    px(ctx, 20, 8, 22, 16, '#93c5fd'); // blanket
    px(ctx, 8, 10, 9, 12, '#fef3c7'); // pillow
    props['infirmary_bed'] = c;
  }
  // Height & weight scale (1x2)
  {
    const [c, ctx] = makeCanvas(16, 32);
    px(ctx, 3, 24, 10, 6, '#e2e8f0');
    px(ctx, 7, 5, 2, 20, '#64748b');
    px(ctx, 4, 6, 7, 2, '#3b82f6');
    px(ctx, 5, 25, 6, 3, '#38bdf8');
    props['height_scale'] = c;
  }
  // Eye chart (1x1)
  {
    const [c, ctx] = makeCanvas(16, 16);
    px(ctx, 3, 2, 10, 12, '#ffffff');
    px(ctx, 6, 4, 4, 3, '#1e293b');
    px(ctx, 5, 8, 2, 2, '#1e293b');
    px(ctx, 9, 8, 2, 2, '#1e293b');
    px(ctx, 5, 11, 6, 1, '#64748b');
    props['eye_chart'] = c;
  }
  // First aid desk (2x1)
  {
    const [c, ctx] = makeCanvas(32, 16);
    px(ctx, 2, 4, 28, 10, '#e2e8f0');
    px(ctx, 11, 5, 10, 7, '#ffffff');
    px(ctx, 15, 6, 2, 5, '#ef4444');
    px(ctx, 13, 8, 6, 1, '#ef4444');
    props['first_aid_desk'] = c;
  }

  // ==================== NEW NPC SPRITES ====================
  props['npc_nurse'] = drawNpc('#5c3d2e', null, '#ffffff', '#f472b6', '#f8fafc');
  props['npc_music'] = drawNpc('#3b2f2f', null, '#7c3aed', '#fde68a', '#334155');
  props['npc_student1'] = drawNpc('#4a3525', null, '#38bdf8', '#ffffff', '#1e3a8a');
  props['npc_student2'] = drawNpc('#6b3e26', null, '#fb7185', '#fef3c7', '#475569');
  props['npc_gardener'] = drawNpc('#5c4033', '#eab308', '#16a34a', '#fef08a', '#4b5563');
  props['npc_veggie'] = drawNpc('#2c313d', '#16a34a', '#22c55e', '#ffffff', '#374151');
  props['npc_delivery'] = drawNpc('#3b2f2f', '#2563eb', '#3b82f6', '#facc15', '#1e293b');
}

import type { TileKind } from '../data/townMap';
import { registerIllustratedPropsAndNpcs } from './illustratedProps';

const TILE_TEX_SIZE = 96;

function makeHiCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return [c, ctx];
}

function rrect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function seeded(v: number, i: number): number {
  const x = Math.sin((v + 1) * 127.1 + i * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function buildIllustratedTiles(): Record<TileKind, HTMLCanvasElement[]> {
  const out = {} as Record<TileKind, HTMLCanvasElement[]>;
  const S = TILE_TEX_SIZE; // 96x96 supersampled for 48x48 display

  const makeTile = (fn: (ctx: CanvasRenderingContext2D, v: number) => void, count = 1): HTMLCanvasElement[] => {
    const arr: HTMLCanvasElement[] = [];
    for (let v = 0; v < count; v++) {
      const [c, ctx] = makeHiCanvas(S, S);
      fn(ctx, v);
      arr.push(c);
    }
    return arr;
  };

  // Seamless warm sunlit meadow grass
  const drawGrassBase = (ctx: CanvasRenderingContext2D, v: number, dark = false) => {
    // Base warm grass tone (uniform at edges so neighboring variants tile seamlessly!)
    ctx.fillStyle = dark ? '#639e52' : '#85cb67';
    ctx.fillRect(0, 0, S, S);

    // Ultra-subtle seamless warmth variation (never forms circular spots across adjacent tiles)
    const cx = 28 + seeded(v, 1) * 40;
    const cy = 28 + seeded(v, 2) * 40;
    const rg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 40);
    rg.addColorStop(0, dark ? 'rgba(130, 185, 96, 0.08)' : 'rgba(218, 246, 158, 0.09)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, S, S);

    const sx = 24 + seeded(v, 3) * 48;
    const sy = 24 + seeded(v, 4) * 48;
    const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 36);
    sg.addColorStop(0, dark ? 'rgba(55, 102, 45, 0.07)' : 'rgba(90, 158, 65, 0.06)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, S, S);

    // Fine organic grass blade tufts (hand-drawn picture-book strokes)
    const tuftCount = 4 + (v % 3);
    for (let i = 0; i < tuftCount; i++) {
      const bx = 12 + seeded(v, 10 + i * 3) * (S - 24);
      const by = 14 + seeded(v, 11 + i * 3) * (S - 24);
      const scale = 0.75 + seeded(v, 12 + i * 3) * 0.45;
      ctx.strokeStyle = dark ? 'rgba(56, 102, 44, 0.52)' : 'rgba(82, 148, 58, 0.44)';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by + 4 * scale);
      ctx.quadraticCurveTo(bx - 2.5 * scale, by - 1, bx - 4 * scale, by - 4 * scale);
      ctx.moveTo(bx + 3 * scale, by + 4 * scale);
      ctx.quadraticCurveTo(bx + 4 * scale, by - 1, bx + 6 * scale, by - 3 * scale);
      ctx.stroke();

      // Tiny sunlit tip
      ctx.strokeStyle = dark ? 'rgba(155, 210, 118, 0.35)' : 'rgba(225, 252, 170, 0.42)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(bx + 1.5, by + 2);
      ctx.quadraticCurveTo(bx + 1.5, by - 2, bx + 2.2, by - 4.2 * scale);
      ctx.stroke();
    }
  };

  out.grass = makeTile((ctx, v) => drawGrassBase(ctx, v, false), 6);

  out.forest_floor = makeTile((ctx, v) => {
    drawGrassBase(ctx, v, true);
    // Warm fallen leaves & soft moss speckles
    for (let i = 0; i < 3; i++) {
      const lx = 16 + seeded(v, 30 + i * 2) * (S - 32);
      const ly = 16 + seeded(v, 31 + i * 2) * (S - 32);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(seeded(v, 40 + i) * Math.PI);
      ctx.fillStyle = i % 2 === 0 ? '#b67d47' : '#cf9655';
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, 4);

  const drawGrassFlower = (ctx: CanvasRenderingContext2D, v: number, dark: boolean) => {
    drawGrassBase(ctx, v, dark);
    const palettes = [
      { petal: '#fff8b8', core: '#f09432' },
      { petal: '#ffd4e5', core: '#e6648c' },
      { petal: '#ffffff', core: '#f7c948' },
      { petal: '#d9ecff', core: '#5a9be6' },
    ];
    for (let i = 0; i < 4; i++) {
      const fx = 16 + seeded(v, 50 + i * 3) * (S - 32);
      const fy = 16 + seeded(v, 51 + i * 3) * (S - 32);
      const p = palettes[(v + i) % palettes.length];
      ctx.fillStyle = dark ? '#3e7a35' : '#539e45';
      ctx.beginPath();
      ctx.ellipse(fx - 3, fy + 3, 3.5, 2, -0.4, 0, Math.PI * 2);
      ctx.ellipse(fx + 3, fy + 3, 3.5, 2, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.petal;
      for (let a = 0; a < 5; a++) {
        const ang = (a * Math.PI * 2) / 5 + v * 0.4;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(ang) * 4.2, fy + Math.sin(ang) * 4.2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = p.core;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Indices 0..2: meadow grass base; 3..5: dark forest floor base
  out.grass_flower = [
    ...makeTile((ctx, v) => drawGrassFlower(ctx, v, false), 3),
    ...makeTile((ctx, v) => drawGrassFlower(ctx, v, true), 3),
  ];

  const drawClover = (ctx: CanvasRenderingContext2D, v: number, dark: boolean) => {
    drawGrassBase(ctx, v + 2, dark);
    for (let i = 0; i < 5; i++) {
      const cx = 14 + seeded(v, 60 + i * 2) * (S - 28);
      const cy = 14 + seeded(v, 61 + i * 2) * (S - 28);
      ctx.fillStyle = dark ? '#3d8236' : '#4e9b42';
      ctx.beginPath();
      ctx.arc(cx - 3.5, cy, 3.6, 0, Math.PI * 2);
      ctx.arc(cx + 3.5, cy, 3.6, 0, Math.PI * 2);
      ctx.arc(cx, cy - 3.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#67b958' : '#7bd168';
      ctx.beginPath();
      ctx.arc(cx - 1.5, cy - 1.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      if (i % 2 === 0) {
        ctx.fillStyle = '#fbfef7';
        ctx.beginPath();
        ctx.arc(cx + 4, cy - 4, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Indices 0..2: meadow grass base; 3..5: dark forest floor base
  out.clover = [
    ...makeTile((ctx, v) => drawClover(ctx, v, false), 3),
    ...makeTile((ctx, v) => drawClover(ctx, v, true), 3),
  ];

  out.dirt_path = makeTile((ctx, v) => {
    ctx.fillStyle = '#e4c592';
    ctx.fillRect(0, 0, S, S);
    // Very subtle seamless warmth so adjacent dirt tiles never show oval patches
    const cx = 24 + seeded(v, 1) * 48;
    const cy = 24 + seeded(v, 2) * 48;
    const rg = ctx.createRadialGradient(cx, cy, 6, cx, cy, 38);
    rg.addColorStop(0, 'rgba(248, 224, 180, 0.10)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, S, S);

    // Fine warm grain streaks
    ctx.strokeStyle = 'rgba(186, 146, 88, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const gx = 14 + seeded(v, 64 + i * 2) * (S - 28);
      const gy = 14 + seeded(v, 65 + i * 2) * (S - 28);
      ctx.beginPath();
      ctx.moveTo(gx - 5, gy);
      ctx.quadraticCurveTo(gx, gy + 1.5, gx + 6, gy - 0.5);
      ctx.stroke();
    }

    // Smooth small pebbles & subtle earth dimples
    for (let i = 0; i < 6; i++) {
      const px = 12 + seeded(v, 70 + i * 3) * (S - 24);
      const py = 12 + seeded(v, 71 + i * 3) * (S - 24);
      const r = 1.8 + seeded(v, 72 + i * 3) * 2.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 240, 210, 0.36)' : 'rgba(182, 142, 86, 0.34)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.25, r * 0.85, seeded(v, 80 + i), 0, Math.PI * 2);
      ctx.fill();
    }
  }, 4);

  // Seamless warm cobblestone plaza (6 rich organic variants, edges align seamlessly!)
  out.stone_plaza = makeTile((ctx, v) => {
    // Warm mortar base
    ctx.fillStyle = '#d3c8b6';
    ctx.fillRect(0, 0, S, S);

    const tones = ['#efe8dc', '#ebe2d3', '#f4eee4', '#e5dac7', '#ede4d5', '#e8decb'];
    // Split 96x96 into organic 2x2 or 3x2 flagstone layouts whose outer joints sit at 0/48/96
    // so neighboring tiles blend without harsh grid boxes!
    const patterns: ReadonlyArray<ReadonlyArray<[number, number, number, number]>> = [
      [[2, 2, 44, 44], [50, 2, 44, 28], [50, 34, 44, 60], [2, 50, 44, 44]],
      [[2, 2, 56, 44], [62, 2, 32, 44], [2, 50, 32, 44], [38, 50, 56, 44]],
      [[2, 2, 44, 58], [50, 2, 44, 44], [2, 64, 44, 30], [50, 50, 44, 44]],
      [[2, 2, 28, 44], [34, 2, 60, 44], [2, 50, 44, 44], [50, 50, 44, 44]],
      [[2, 2, 44, 30], [2, 36, 44, 58], [50, 2, 44, 44], [50, 50, 44, 44]],
      [[2, 2, 44, 44], [50, 2, 44, 44], [2, 50, 58, 44], [64, 50, 30, 44]],
    ];
    const rects = patterns[v % patterns.length];
    rects.forEach(([x, y, w, h], idx) => {
      const col = tones[(v * 3 + idx * 5) % tones.length];
      ctx.fillStyle = col;
      rrect(ctx, x, y, w, h, 8);
      ctx.fill();
      // Subtle top highlight
      ctx.fillStyle = 'rgba(255, 253, 248, 0.55)';
      rrect(ctx, x + 3, y + 2, w - 6, 4, 2);
      ctx.fill();
      // Subtle bottom warm shade
      ctx.fillStyle = 'rgba(150, 134, 112, 0.16)';
      rrect(ctx, x + 2, y + h - 5, w - 4, 3, 2);
      ctx.fill();
      // Soft contour
      ctx.strokeStyle = 'rgba(138, 120, 98, 0.25)';
      ctx.lineWidth = 1.6;
      rrect(ctx, x, y, w, h, 8);
      ctx.stroke();
    });

    // Occasional warm pebble or tiny moss accent in a stone corner
    if (v % 2 === 1) {
      ctx.fillStyle = 'rgba(132, 165, 102, 0.35)';
      ctx.beginPath();
      ctx.arc(48, 48, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 6);

  out.stone_trim = makeTile((ctx, v) => {
    ctx.fillStyle = '#c5b49e';
    ctx.fillRect(0, 0, S, S);
    const brickCols = ['#e6d7c2', '#ded0b9', '#ebdcca', '#d8c8b0'];
    for (let row = 0; row < 2; row++) {
      const oy = row * 48;
      const ox = row === 0 ? 0 : 24;
      for (let col = -1; col < 3; col++) {
        const bx = col * 48 + ox + 2;
        const by = oy + 2;
        ctx.fillStyle = brickCols[(row + col + v + 4) % brickCols.length];
        rrect(ctx, bx, by, 44, 44, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,250,240,0.4)';
        ctx.fillRect(bx + 4, by + 3, 36, 3);
        ctx.strokeStyle = 'rgba(128, 108, 86, 0.24)';
        ctx.lineWidth = 1.5;
        rrect(ctx, bx, by, 44, 44, 6);
        ctx.stroke();
      }
    }
  }, 4);

  out.residential_road = makeTile((ctx, v) => {
    ctx.fillStyle = '#dfd3bf';
    ctx.fillRect(0, 0, S, S);
    // Warm sunlit gravel/paving feel
    for (let i = 0; i < 6; i++) {
      const rx = 10 + seeded(v, 90 + i * 2) * (S - 20);
      const ry = 10 + seeded(v, 91 + i * 2) * (S - 20);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 250, 240, 0.32)' : 'rgba(166, 146, 120, 0.18)';
      rrect(ctx, rx - 8, ry - 4, 16, 9, 4);
      ctx.fill();
    }
  }, 4);

  out.arcade_floor = makeTile((ctx, v) => {
    ctx.fillStyle = '#f5dec6';
    ctx.fillRect(0, 0, S, S);
    const warmTile = v === 0 ? '#edd0b0' : '#ead4ba';
    ctx.fillStyle = warmTile;
    rrect(ctx, 2, 2, 44, 44, 5);
    ctx.fill();
    rrect(ctx, 50, 50, 44, 44, 5);
    ctx.fill();
    ctx.fillStyle = '#f9e7d3';
    rrect(ctx, 50, 2, 44, 44, 5);
    ctx.fill();
    rrect(ctx, 2, 50, 44, 44, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(176, 128, 88, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(1, 1, 46, 46);
    ctx.strokeRect(49, 49, 46, 46);
  }, 2);

  out.water = makeTile((ctx, v) => {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#5dc0ea');
    g.addColorStop(1, '#48a5d6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // Soft glowing caustics
    const cx = 24 + ((v * 20) % 48);
    const rg = ctx.createRadialGradient(cx, 48, 4, cx, 48, 32);
    rg.addColorStop(0, 'rgba(175, 238, 255, 0.25)');
    rg.addColorStop(1, 'rgba(175, 238, 255, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, S, S);

    const shift = v * 22;
    ctx.strokeStyle = 'rgba(235, 251, 255, 0.65)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (const [wx, wy] of [[(12 + shift) % 68, 26], [(48 + shift) % 68, 66]]) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 12, wy - 6, wx + 24, wy);
      ctx.stroke();
    }
  }, 4);

  out.dock = makeTile((ctx) => {
    ctx.fillStyle = '#b97f4a';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 24) {
      const g = ctx.createLinearGradient(0, y, 0, y + 24);
      g.addColorStop(0, '#d59a63');
      g.addColorStop(1, '#b1743e');
      ctx.fillStyle = g;
      ctx.fillRect(0, y + 2, S, 20);
      ctx.fillStyle = '#7c4d25';
      ctx.fillRect(0, y, S, 2.5);
      // Wood grain line
      ctx.strokeStyle = 'rgba(110, 65, 28, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(14, y + 10);
      ctx.lineTo(74, y + 12);
      ctx.stroke();
      // Nail heads
      ctx.fillStyle = '#5c3618';
      ctx.beginPath();
      ctx.arc(12, y + 12, 2.6, 0, Math.PI * 2);
      ctx.arc(S - 12, y + 12, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  out.bridge = makeTile((ctx) => {
    ctx.fillStyle = '#c58a50';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 24) {
      const g = ctx.createLinearGradient(0, y, 0, y + 24);
      g.addColorStop(0, '#dba268');
      g.addColorStop(1, '#bd8148');
      ctx.fillStyle = g;
      ctx.fillRect(8, y + 2, S - 16, 20);
      ctx.fillStyle = '#805026';
      ctx.fillRect(8, y, S - 16, 2.5);
    }
    // Warm carved wooden side rails with highlight
    ctx.fillStyle = '#6f421c';
    ctx.fillRect(0, 0, 9, S);
    ctx.fillRect(S - 9, 0, 9, S);
    ctx.fillStyle = '#a46936';
    ctx.fillRect(2, 0, 4, S);
    ctx.fillRect(S - 6, 0, 4, S);
  });

  out.sand = makeTile((ctx, v) => {
    ctx.fillStyle = '#f2da9f';
    ctx.fillRect(0, 0, S, S);
    const rg = ctx.createRadialGradient(48, 48, 6, 48, 48, 40);
    rg.addColorStop(0, 'rgba(255, 248, 222, 0.35)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 6; i++) {
      const x = 12 + seeded(v, 110 + i * 2) * (S - 24);
      const y = 12 + seeded(v, 111 + i * 2) * (S - 24);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(182, 142, 74, 0.35)' : 'rgba(255, 250, 232, 0.55)';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 4);

  out.wood_floor = makeTile((ctx, v) => {
    ctx.fillStyle = '#e2be8f';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 32) {
      ctx.fillStyle = (y / 32 + v) % 2 === 0 ? '#e9c99d' : '#dfb886';
      ctx.fillRect(0, y + 2, S, 29);
      ctx.fillStyle = '#c29864';
      ctx.fillRect(0, y, S, 2.5);
      ctx.fillRect(y === 32 ? 36 : 68, y, 2.5, 32);
    }
  });

  out.school_ground = makeTile((ctx, v) => {
    ctx.fillStyle = '#ead099';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 5; i++) {
      const x = 12 + seeded(v, 130 + i * 2) * (S - 24);
      const y = 12 + seeded(v, 131 + i * 2) * (S - 24);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(190, 152, 92, 0.3)' : 'rgba(255, 245, 215, 0.35)';
      ctx.beginPath();
      ctx.ellipse(x, y, 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 4);

  out.asphalt = makeTile((ctx, v) => {
    ctx.fillStyle = '#8b95a2';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 6; i++) {
      const x = 10 + seeded(v, 150 + i * 2) * (S - 20);
      const y = 10 + seeded(v, 151 + i * 2) * (S - 20);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(40,48,60,0.12)';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 4);

  out.crosswalk = makeTile((ctx) => {
    ctx.fillStyle = '#87919e';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#fbfcfe';
    rrect(ctx, 8, 12, 80, 22, 4);
    ctx.fill();
    rrect(ctx, 8, 54, 80, 22, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(135, 145, 158, 0.14)';
    ctx.fillRect(10, 30, 76, 4);
    ctx.fillRect(10, 72, 76, 4);
  });

  out.platform = makeTile((ctx) => {
    ctx.fillStyle = '#d7dbe0';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#c4c9d1';
    ctx.fillRect(0, 0, S, 6);
    // Warm yellow tactile paving strip
    ctx.fillStyle = '#f5ca45';
    ctx.fillRect(0, 70, S, 18);
    ctx.fillStyle = '#e0ae24';
    for (let x = 8; x < S; x += 18) {
      rrect(ctx, x, 73, 10, 4, 2);
      ctx.fill();
      rrect(ctx, x, 81, 10, 4, 2);
      ctx.fill();
    }
    ctx.fillStyle = '#9aa1ac';
    ctx.fillRect(0, 88, S, 8);
  });

  out.rail_track = makeTile((ctx) => {
    // Crushed gravel ballast
    ctx.fillStyle = '#958d84';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#a79f96' : '#817970';
      ctx.beginPath();
      ctx.arc((i * 19 + 7) % S, (i * 29 + 11) % S, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let x = 8; x < S; x += 24) {
      ctx.fillStyle = '#6e5038';
      rrect(ctx, x, 12, 12, 72, 3);
      ctx.fill();
    }
    ctx.fillStyle = '#cfd7df';
    ctx.fillRect(0, 24, S, 10);
    ctx.fillRect(0, 62, S, 10);
    ctx.fillStyle = '#7b8590';
    ctx.fillRect(0, 32, S, 4);
    ctx.fillRect(0, 70, S, 4);
  });

  // Interior tiles (warm storybook school & home)
  out.school_hall_floor = makeTile((ctx) => {
    ctx.fillStyle = '#e4be8b';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 32) {
      ctx.fillStyle = y === 32 ? '#ebd0a5' : '#e0b884';
      ctx.fillRect(0, y + 2, S, 28);
      ctx.fillStyle = '#c69860';
      ctx.fillRect(0, y, S, 3);
    }
  });

  out.school_class_floor = makeTile((ctx) => {
    ctx.fillStyle = '#f1dbb4';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 32) {
      ctx.fillStyle = y === 32 ? '#f7e6c8' : '#edd5ab';
      ctx.fillRect(0, y + 2, S, 28);
      ctx.fillStyle = '#d7ba8b';
      ctx.fillRect(0, y, S, 3);
    }
  });

  out.school_entrance_tile = makeTile((ctx) => {
    ctx.fillStyle = '#d5dce3';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#e3e8ee';
    rrect(ctx, 4, 4, 40, 40, 6);
    ctx.fill();
    rrect(ctx, 52, 52, 40, 40, 6);
    ctx.fill();
    ctx.strokeStyle = '#bcc5cf';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 46, 46);
    ctx.strokeRect(49, 49, 46, 46);
  });

  out.school_wall = makeTile((ctx) => {
    ctx.fillStyle = '#526072';
    ctx.fillRect(0, 0, S, 12);
    const g = ctx.createLinearGradient(0, 12, 0, 60);
    g.addColorStop(0, '#fbf6ea');
    g.addColorStop(1, '#f0e7d4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 12, S, 48);
    ctx.fillStyle = '#cbb99d';
    ctx.fillRect(0, 60, S, 6);
    ctx.fillStyle = '#739895';
    ctx.fillRect(0, 66, S, 26);
    ctx.fillStyle = '#547370';
    ctx.fillRect(0, 92, S, 4);
  });

  out.school_carpet = makeTile((ctx) => {
    ctx.fillStyle = '#a3d9c8';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#bce6d8';
    rrect(ctx, 6, 6, S - 12, S - 12, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 155, 136, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
  });

  out.school_mat = makeTile((ctx) => {
    ctx.fillStyle = '#d5dce3';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#d97236';
    rrect(ctx, 8, 14, 80, 68, 12);
    ctx.fill();
    ctx.fillStyle = '#f29f5e';
    rrect(ctx, 16, 22, 64, 52, 8);
    ctx.fill();
    ctx.fillStyle = '#fff7e8';
    rrect(ctx, 34, 42, 28, 12, 6);
    ctx.fill();
  });

  return out;
}

export function applyIllustratedBrushup(
  tiles: Record<TileKind, HTMLCanvasElement[]>,
  props: Record<string, HTMLCanvasElement>,
): void {
  const illusTiles = buildIllustratedTiles();
  for (const [k, v] of Object.entries(illusTiles)) {
    tiles[k as TileKind] = v;
  }

  // Upgrade all non-PNG / interior props and all townspeople NPCs to crisp 2D illustrations
  registerIllustratedPropsAndNpcs(props);
}

const INK = '#5c4332';

function makeHi(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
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
  const safeW = Math.max(0.5, w);
  const safeH = Math.max(0.5, h);
  const rad = Math.max(0, Math.min(r, safeW / 2, safeH / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + safeW, y, x + safeW, y + safeH, rad);
  ctx.arcTo(x + safeW, y + safeH, x, y + safeH, rad);
  ctx.arcTo(x, y + safeH, x, y, rad);
  ctx.arcTo(x, y, x + safeW, y, rad);
  ctx.closePath();
}

function strokeOutline(ctx: CanvasRenderingContext2D, width = 2.4): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function shadowEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(42, 32, 22, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSignBoard1x1(
  postColor: string,
  boardBg: string,
  headerBg: string,
  glyph: string,
  accentLine: string,
): HTMLCanvasElement {
  const S = 96;
  const [c, ctx] = makeHi(S, S);
  shadowEllipse(ctx, S / 2, S - 10, 22, 6);
  // Post
  ctx.fillStyle = postColor;
  rrect(ctx, 43, 46, 10, 40, 3);
  ctx.fill();
  strokeOutline(ctx, 2.2);
  // Board
  ctx.fillStyle = boardBg;
  rrect(ctx, 16, 12, 64, 48, 8);
  ctx.fill();
  strokeOutline(ctx, 2.4);
  // Header strip
  ctx.fillStyle = headerBg;
  rrect(ctx, 18, 14, 60, 14, 5);
  ctx.fill();
  // Text/Icon
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2d231b';
  ctx.fillText(glyph, S / 2, 41);
  // Accent line
  ctx.fillStyle = accentLine;
  rrect(ctx, 24, 52, 48, 4, 2);
  ctx.fill();
  return c;
}

function drawWideInfoBoard(
  frameColor: string,
  boardBg: string,
  headerBg: string,
  headerText: string,
  drawBody: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const [c, ctx] = makeHi(192, 96);
  shadowEllipse(ctx, 96, 86, 68, 8);
  // Two posts
  ctx.fillStyle = frameColor;
  rrect(ctx, 28, 48, 12, 38, 4);
  ctx.fill();
  strokeOutline(ctx, 2.4);
  rrect(ctx, 152, 48, 12, 38, 4);
  ctx.fill();
  strokeOutline(ctx, 2.4);
  // Main frame
  ctx.fillStyle = frameColor;
  rrect(ctx, 14, 8, 164, 62, 10);
  ctx.fill();
  strokeOutline(ctx, 2.8);
  // Inner board
  ctx.fillStyle = boardBg;
  rrect(ctx, 20, 14, 152, 50, 6);
  ctx.fill();
  strokeOutline(ctx, 2);
  // Header bar
  ctx.fillStyle = headerBg;
  rrect(ctx, 20, 14, 152, 15, 5);
  ctx.fill();
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(headerText, 96, 22);
  drawBody(ctx);
  return c;
}

export function registerTownLifeV14Props(props: Record<string, HTMLCanvasElement>): void {
  const S = 96;

  // ==================== 1. FOREST (4) ====================
  // v14_forest_tree_plate: 木の樹名プレート
  props['v14_forest_tree_plate'] = drawSignBoard1x1('#8d5b35', '#fef3c7', '#4d7c0f', '🌳', '#65a30d');

  // v14_forest_wildlife_sign: 自然保護看板
  props['v14_forest_wildlife_sign'] = drawSignBoard1x1('#785233', '#f0fdf4', '#15803d', '🦉', '#22c55e');

  // v14_forest_water_spring: 森のわき水スポット (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    // Mossy stones around clear spring pool
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(96, 54, 66, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.ellipse(92, 50, 48, 17, -0.05, 0, Math.PI * 2);
    ctx.fill();
    // Ripples
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(96, 52, 22, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Mossy rocks
    const rocks = [
      [34, 48, 18, 12],
      [54, 28, 22, 13],
      [138, 30, 20, 12],
      [156, 52, 18, 13],
      [126, 72, 16, 10],
    ];
    for (const [rx, ry, rw, rh] of rocks) {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.ellipse(rx, ry, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.fillStyle = '#65a30d';
      ctx.beginPath();
      ctx.ellipse(rx - 3, ry - 4, rw * 0.55, rh * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_forest_water_spring'] = c;
  }

  // v14_forest_trail_marker: 森のみちしるべ
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 20, 6);
    ctx.fillStyle = '#925e37';
    rrect(ctx, 42, 16, 12, 70, 4);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Right arrow board
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.moveTo(46, 24);
    ctx.lineTo(78, 24);
    ctx.lineTo(86, 32);
    ctx.lineTo(78, 40);
    ctx.lineTo(46, 40);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Left arrow board
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.moveTo(50, 46);
    ctx.lineTo(18, 46);
    ctx.lineTo(10, 54);
    ctx.lineTo(18, 62);
    ctx.lineTo(50, 62);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(52, 30, 22, 4);
    ctx.fillRect(22, 52, 22, 4);
    props['v14_forest_trail_marker'] = c;
  }

  // ==================== 2. RIVERSIDE (4) ====================
  // v14_lifebuoy_box: 救命浮き輪ボックス
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 26, 7);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 20, 14, 56, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#fef2f2';
    rrect(ctx, 26, 22, 44, 46, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Orange/white lifebuoy ring
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(48, 45, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    for (let a = 0; a < 4; a++) {
      const ang = a * (Math.PI / 2);
      ctx.beginPath();
      ctx.arc(48, 45, 14, ang - 0.18, ang + 0.18);
      ctx.stroke();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(48, 45, 18.5, 0, Math.PI * 2);
    ctx.stroke();
    props['v14_lifebuoy_box'] = c;
  }

  // v14_river_fish_board: 川の生きもの図鑑ボード (2x1)
  props['v14_river_fish_board'] = drawWideInfoBoard(
    '#2563eb',
    '#eff6ff',
    '#0284c7',
    'かわの いきもの ずかん',
    (ctx) => {
      // Fish, crab, frog mini badges
      const cols = [
        { x: 46, bg: '#bae6fd', ico: '🐟' },
        { x: 96, bg: '#fecaca', ico: '🦀' },
        { x: 146, bg: '#bbf7d0', ico: '🐸' },
      ];
      for (const item of cols) {
        ctx.fillStyle = item.bg;
        rrect(ctx, item.x - 18, 33, 36, 26, 6);
        ctx.fill();
        strokeOutline(ctx, 1.8);
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.ico, item.x, 47);
      }
    },
  );

  // v14_river_cleanup_sign: 川をきれいに看板
  props['v14_river_cleanup_sign'] = drawSignBoard1x1('#475569', '#ecfeff', '#0891b2', '💧', '#38bdf8');

  // v14_river_stepping_stones: 浅瀬のとび石 (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    const stones = [
      [34, 52, 22, 16, '#cbd5e1'],
      [74, 44, 24, 17, '#e2e8f0'],
      [118, 54, 23, 16, '#cbd5e1'],
      [158, 46, 21, 15, '#e2e8f0'],
    ] as const;
    for (const [sx, sy, rx, ry, col] of stones) {
      shadowEllipse(ctx, sx, sy + 7, rx, ry * 0.7);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 2.4);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(sx - 5, sy - 4, rx * 0.45, ry * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_river_stepping_stones'] = c;
  }

  // ==================== 3. LIBRARY (4) ====================
  // v14_reading_lamp_bench: 絵本よみきかせテラス (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 74, 9);
    // Warm wooden reading bench + open picture book display
    ctx.fillStyle = '#b45309';
    rrect(ctx, 20, 42, 152, 34, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#d97706';
    rrect(ctx, 24, 26, 144, 20, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Open picture book on left
    ctx.fillStyle = '#fffbeb';
    rrect(ctx, 74, 34, 44, 26, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.beginPath();
    ctx.moveTo(96, 34);
    ctx.lineTo(96, 60);
    ctx.stroke();
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(80, 40, 10, 8);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(102, 40, 10, 8);
    props['v14_reading_lamp_bench'] = c;
  }

  // v14_braille_book_guide: 点字図書・大きな字の本案内サイン
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 22, 6);
    ctx.fillStyle = '#334155';
    rrect(ctx, 43, 50, 10, 36, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#fef08a';
    rrect(ctx, 16, 12, 64, 46, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Raised braille dots pattern
    ctx.fillStyle = '#1e293b';
    const dots = [
      [28, 24], [38, 24], [28, 34], [28, 44], [38, 44],
      [54, 24], [64, 24], [64, 34], [54, 44],
    ];
    for (const [dx, dy] of dots) {
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_braille_book_guide'] = c;
  }

  // v14_library_flower_clock: 季節ハーブ花壇 (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    ctx.fillStyle = '#b45309';
    rrect(ctx, 12, 18, 168, 62, 14);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#78350f';
    rrect(ctx, 20, 26, 152, 46, 10);
    ctx.fill();
    // Lavender & herb tufts
    const herbs = [40, 68, 96, 124, 152];
    for (let i = 0; i < herbs.length; i++) {
      const hx = herbs[i];
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(hx, 54, 14, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.8);
      ctx.fillStyle = i % 2 === 0 ? '#a855f7' : '#f472b6';
      ctx.beginPath();
      ctx.arc(hx - 4, 44, 5, 0, Math.PI * 2);
      ctx.arc(hx + 5, 42, 5, 0, Math.PI * 2);
      ctx.arc(hx, 37, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_library_flower_clock'] = c;
  }

  // v14_umbrella_lock_stand: カギつき傘立て
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 28, 7);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 16, 36, 64, 48, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 22, 42, 52, 34, 4);
    ctx.fill();
    // Colorful umbrellas inside
    const umbs = [
      { x: 32, col: '#ef4444' },
      { x: 48, col: '#3b82f6' },
      { x: 64, col: '#f59e0b' },
    ];
    for (const u of umbs) {
      ctx.strokeStyle = u.col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(u.x, 72);
      ctx.lineTo(u.x, 22);
      ctx.arc(u.x + 5, 22, 5, Math.PI, 0, false);
      ctx.stroke();
    }
    props['v14_umbrella_lock_stand'] = c;
  }

  // ==================== 4. PARK (4) ====================
  // v14_birdbath: 小鳥のバードバス
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 24, 7);
    // Stone pedestal
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 38, 44, 20, 38, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    rrect(ctx, 28, 74, 40, 10, 4);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Stone basin
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.ellipse(48, 38, 32, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Clear water inside
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.ellipse(48, 36, 24, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tiny bird perched on rim
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.ellipse(66, 27, 8, 6, -0.2, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['v14_birdbath'] = c;
  }

  // v14_insect_hotel: 虫のおうち（インセクトホテル）
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 26, 7);
    // Wooden house frame
    ctx.fillStyle = '#b45309';
    rrect(ctx, 22, 30, 52, 54, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Sloped roof
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.moveTo(14, 34);
    ctx.lineTo(48, 10);
    ctx.lineTo(82, 34);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Bamboo tubes & compartments
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 28, 36, 40, 42, 4);
    ctx.fill();
    for (let ry = 44; ry <= 70; ry += 12) {
      for (let rx = 35; rx <= 61; rx += 12) {
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    props['v14_insect_hotel'] = c;
  }

  // v14_park_exercise_bar: けんこう遊具 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 72, 8);
    // Curved green & yellow stretch bench + hand rails
    ctx.fillStyle = '#10b981';
    rrect(ctx, 26, 38, 140, 26, 12);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#facc15';
    rrect(ctx, 36, 26, 120, 14, 7);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Legs
    ctx.fillStyle = '#475569';
    rrect(ctx, 40, 62, 12, 22, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    rrect(ctx, 140, 62, 12, 22, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    props['v14_park_exercise_bar'] = c;
  }

  // v14_park_compost: 落ち葉のたいひ箱
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 28, 7);
    ctx.fillStyle = '#78350f';
    rrect(ctx, 18, 28, 60, 56, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Slatted wood planks
    ctx.fillStyle = '#a16207';
    for (let y = 34; y <= 70; y += 12) {
      rrect(ctx, 22, y, 52, 8, 2);
      ctx.fill();
      strokeOutline(ctx, 1.6);
    }
    // Pile of autumn leaves peeking out top
    const leaves = [
      [34, 24, '#f97316'],
      [48, 20, '#eab308'],
      [62, 24, '#dc2626'],
    ] as const;
    for (const [lx, ly, col] of leaves) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['v14_park_compost'] = c;
  }

  // ==================== 5. CENTRAL PLAZA (4) ====================
  // v14_eco_station: まちのエコステーション (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 78, 8);
    // Canopy roof
    ctx.fillStyle = '#16a34a';
    rrect(ctx, 12, 10, 168, 20, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('♻️ エコステーション', 96, 20);
    // 3 color-coded bins (cans, PET bottles, paper)
    const bins = [
      { x: 24, col: '#38bdf8', lbl: 'かん' },
      { x: 76, col: '#4ade80', lbl: 'ペット' },
      { x: 128, col: '#fbbf24', lbl: 'かみ' },
    ];
    for (const b of bins) {
      ctx.fillStyle = b.col;
      rrect(ctx, b.x, 34, 42, 48, 6);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.fillStyle = '#1e293b';
      rrect(ctx, b.x + 10, 42, 22, 8, 4);
      ctx.fill();
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#1e293b';
      ctx.fillText(b.lbl, b.x + 21, 66);
    }
    props['v14_eco_station'] = c;
  }

  // v14_plaza_seasonal_bed: 季節の花壇 (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    ctx.fillStyle = '#d6d3d1';
    rrect(ctx, 10, 18, 172, 62, 14);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#713f12';
    rrect(ctx, 18, 26, 156, 46, 10);
    ctx.fill();
    const colors = ['#f43f5e', '#facc15', '#fb923c', '#a855f7', '#ec4899'];
    for (let i = 0; i < 5; i++) {
      const fx = 36 + i * 30;
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(fx, 54, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(fx, 44, 9, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.8);
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fx, 44, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_plaza_seasonal_bed'] = c;
  }

  // v14_drinking_tap_plaza: 防災用 井戸ポンプ
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 26, 7);
    // Stone basin
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 18, 62, 60, 22, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Classic green cast-iron hand pump body
    ctx.fillStyle = '#15803d';
    rrect(ctx, 36, 20, 22, 46, 7);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Spout
    ctx.fillStyle = '#166534';
    rrect(ctx, 20, 38, 18, 10, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Pump lever handle
    ctx.strokeStyle = '#166534';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(58, 30);
    ctx.lineTo(78, 18);
    ctx.stroke();
    // Water drop
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(24, 56, 5, 0, Math.PI * 2);
    ctx.fill();
    props['v14_drinking_tap_plaza'] = c;
  }

  // v14_dog_manner_sign: ペットのおさんぽマナー看板
  props['v14_dog_manner_sign'] = drawSignBoard1x1('#64748b', '#fff7ed', '#ea580c', '🐕', '#fb923c');

  // ==================== 6. SCHOOL (4) ====================
  // v14_rain_gauge: 校庭の雨量計
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 20, 6);
    // Stand
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 38, 56, 20, 28, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Metal/glass rain cylinder
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 30, 18, 36, 42, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Water level inside + measurement ticks
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 34, 38, 28, 18, 3);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.8;
    for (let y = 26; y <= 50; y += 6) {
      ctx.beginPath();
      ctx.moveTo(35, y);
      ctx.lineTo(44, y);
      ctx.stroke();
    }
    props['v14_rain_gauge'] = c;
  }

  // v14_insect_obs_corner: いきもの観察コーナー (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 76, 8);
    // Wooden observation table
    ctx.fillStyle = '#d97706';
    rrect(ctx, 18, 46, 156, 36, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 22, 42, 148, 14, 5);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Green-lid insect cage on left
    ctx.fillStyle = '#e0f2fe';
    rrect(ctx, 36, 16, 48, 32, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#22c55e';
    rrect(ctx, 34, 12, 52, 10, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Magnifying glass & notebook on right
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 106, 22, 34, 24, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(152, 28, 9, 0, Math.PI * 2);
    ctx.stroke();
    props['v14_insect_obs_corner'] = c;
  }

  // v14_crossing_flag_box: 横断歩道 旗入れ
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 20, 6);
    // Pole & yellow box holder
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 36, 10, 50, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#0284c7';
    rrect(ctx, 34, 46, 28, 30, 5);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Bright yellow crossing flag sticking up
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 48);
    ctx.lineTo(48, 12);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    rrect(ctx, 48, 14, 30, 22, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    props['v14_crossing_flag_box'] = c;
  }

  // v14_school_footwash: 校庭の足あらい場 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 76, 8);
    // Tiled white/blue washbasin trough
    ctx.fillStyle = '#e0f2fe';
    rrect(ctx, 18, 36, 156, 46, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#7dd3fc';
    rrect(ctx, 26, 46, 140, 28, 5);
    ctx.fill();
    // 3 chrome faucets
    for (const fx of [52, 96, 140]) {
      ctx.fillStyle = '#94a3b8';
      rrect(ctx, fx - 5, 22, 10, 22, 4);
      ctx.fill();
      strokeOutline(ctx, 2);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(fx, 52, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v14_school_footwash'] = c;
  }

  // ==================== 7. RESIDENTIAL (4) ====================
  // v14_kodomo_110: 子ども110番の家プレート
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 22, 6);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 44, 52, 8, 34, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#facc15';
    rrect(ctx, 14, 12, 68, 48, 9);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 18, 16, 60, 14, 4);
    ctx.fill();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('こども', 48, 23);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#dc2626';
    ctx.fillText('110', 48, 45);
    props['v14_kodomo_110'] = c;
  }

  // v14_newspaper_box: 玄関の新聞受け
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 20, 6);
    ctx.fillStyle = '#475569';
    rrect(ctx, 43, 46, 10, 40, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 20, 20, 56, 34, 7);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Rolled newspaper sticking out
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 28, 28, 40, 16, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(34, 33, 28, 3);
    ctx.fillRect(34, 38, 20, 3);
    props['v14_newspaper_box'] = c;
  }

  // v14_milk_box: 牛乳配達ボックス
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 24, 6);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 22, 24, 52, 58, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Sky-blue insulated lid
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 18, 16, 60, 18, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Milk bottle icon
    ctx.fillStyle = '#0284c7';
    rrect(ctx, 41, 44, 14, 26, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 44, 52, 8, 14, 2);
    ctx.fill();
    props['v14_milk_box'] = c;
  }

  // v14_gas_meter: ガスメーター
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 22, 6);
    // Pipes
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 32, 16, 8, 70, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    rrect(ctx, 56, 16, 8, 70, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Gray meter box
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 24, 28, 48, 44, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Digital display + red safety reset button
    ctx.fillStyle = '#1e293b';
    rrect(ctx, 32, 36, 32, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(36, 41, 24, 4);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(48, 60, 5, 0, Math.PI * 2);
    ctx.fill();
    props['v14_gas_meter'] = c;
  }

  // ==================== 8. SHOPPING STREET (4) ====================
  // v14_shopping_map: 商店街のおみせ案内図 (2x1)
  props['v14_shopping_map'] = drawWideInfoBoard(
    '#ea580c',
    '#fff7ed',
    '#f97316',
    'しょうてんがい あんないず',
    (ctx) => {
      // Mini colorful shop blocks on map
      const shops = [
        [30, 34, 24, 12, '#fb923c'],
        [60, 34, 24, 12, '#38bdf8'],
        [108, 34, 24, 12, '#f472b6'],
        [138, 34, 24, 12, '#4ade80'],
        [45, 50, 102, 8, '#fed7aa'],
      ] as const;
      for (const [x, y, w, h, col] of shops) {
        ctx.fillStyle = col;
        rrect(ctx, x, y, w, h, 3);
        ctx.fill();
        strokeOutline(ctx, 1.5);
      }
    },
  );

  // v14_milk_carton_box: 牛乳パック・キャップ回収箱
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 26, 7);
    ctx.fillStyle = '#16a34a';
    rrect(ctx, 20, 20, 56, 64, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#dcfce7';
    rrect(ctx, 26, 30, 44, 46, 5);
    ctx.fill();
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#15803d';
    ctx.fillText('♻', 48, 53);
    props['v14_milk_carton_box'] = c;
  }

  // v14_wooden_bench_rest: おかいもの ひとやすみベンチ (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 74, 8);
    ctx.fillStyle = '#92400e';
    rrect(ctx, 20, 36, 152, 22, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#d97706';
    rrect(ctx, 24, 54, 144, 18, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Warm cushion pad
    ctx.fillStyle = '#fb7185';
    rrect(ctx, 64, 56, 64, 12, 4);
    ctx.fill();
    // Legs
    ctx.fillStyle = '#5c4033';
    rrect(ctx, 32, 70, 12, 16, 3);
    ctx.fill();
    rrect(ctx, 148, 70, 12, 16, 3);
    ctx.fill();
    props['v14_wooden_bench_rest'] = c;
  }

  // v14_point_card_board: スタンプカード看板
  props['v14_point_card_board'] = drawSignBoard1x1('#b45309', '#fef9c3', '#eab308', '⭐', '#f59e0b');

  // ==================== 9. STATION FRONT (4) ====================
  // v14_station_coin_locker: 駅前のコインロッカー (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 78, 8);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 16, 12, 160, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // 4x2 locker doors
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const lx = 24 + col * 37;
        const ly = 20 + row * 30;
        ctx.fillStyle = '#eff6ff';
        rrect(ctx, lx, ly, 32, 25, 4);
        ctx.fill();
        strokeOutline(ctx, 1.8);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(lx + 24, ly + 12, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    props['v14_station_coin_locker'] = c;
  }

  // v14_station_taxi_stand: タクシーのりば標識
  props['v14_station_taxi_stand'] = drawSignBoard1x1('#334155', '#fef9c3', '#0284c7', '🚕', '#eab308');

  // v14_station_evac_map: 広域避難場所マップ (2x1)
  props['v14_station_evac_map'] = drawWideInfoBoard(
    '#15803d',
    '#f0fdf4',
    '#16a34a',
    'ひなんばしょ マップ',
    (ctx) => {
      // Green running-person evacuation icon + map routes
      ctx.fillStyle = '#22c55e';
      rrect(ctx, 30, 33, 34, 26, 6);
      ctx.fill();
      strokeOutline(ctx, 1.8);
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('🏃', 47, 46);
      // Simple route lines
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(76, 54);
      ctx.lineTo(106, 40);
      ctx.lineTo(154, 40);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(154, 40, 5, 0, Math.PI * 2);
      ctx.fill();
    },
  );

  // v14_station_curved_mirror: ロータリーの安全カーブミラー
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 18, 6);
    // Yellow/black safety pole
    ctx.fillStyle = '#facc15';
    rrect(ctx, 43, 44, 10, 42, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Orange convex mirror housing
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(48, 30, 22, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Reflective glass dome
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(48, 30, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(42, 24, 6, 4, -0.5, 0, Math.PI * 2);
    ctx.fill();
    props['v14_station_curved_mirror'] = c;
  }
}

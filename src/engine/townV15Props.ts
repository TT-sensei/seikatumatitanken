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
  ctx.fillStyle = postColor;
  rrect(ctx, 43, 46, 10, 40, 3);
  ctx.fill();
  strokeOutline(ctx, 2.2);
  ctx.fillStyle = boardBg;
  rrect(ctx, 16, 12, 64, 48, 8);
  ctx.fill();
  strokeOutline(ctx, 2.4);
  ctx.fillStyle = headerBg;
  rrect(ctx, 18, 14, 60, 14, 5);
  ctx.fill();
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2d231b';
  ctx.fillText(glyph, S / 2, 41);
  ctx.fillStyle = accentLine;
  rrect(ctx, 24, 52, 48, 4, 2);
  ctx.fill();
  return c;
}

function drawShop2x1(
  roofA: string,
  roofB: string,
  wall: string,
  headerText: string,
  iconGlyph: string,
): HTMLCanvasElement {
  const [c, ctx] = makeHi(192, 96);
  shadowEllipse(ctx, 96, 86, 82, 8);
  // Wall
  ctx.fillStyle = wall;
  rrect(ctx, 14, 24, 164, 60, 8);
  ctx.fill();
  strokeOutline(ctx, 2.6);
  // Roof / awning
  ctx.fillStyle = roofA;
  rrect(ctx, 10, 10, 172, 22, 7);
  ctx.fill();
  strokeOutline(ctx, 2.6);
  for (let x = 18; x < 170; x += 22) {
    ctx.fillStyle = roofB;
    rrect(ctx, x, 24, 11, 10, 3);
    ctx.fill();
    strokeOutline(ctx, 1.5);
  }
  // Banner text
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(headerText, 96, 18);
  // Window & counter
  ctx.fillStyle = '#fef3c7';
  rrect(ctx, 26, 42, 76, 32, 5);
  ctx.fill();
  strokeOutline(ctx, 2);
  ctx.font = '20px sans-serif';
  ctx.fillText(iconGlyph, 64, 58);
  // Door
  ctx.fillStyle = '#92400e';
  rrect(ctx, 122, 42, 38, 42, 5);
  ctx.fill();
  strokeOutline(ctx, 2);
  ctx.fillStyle = '#bae6fd';
  rrect(ctx, 128, 48, 26, 16, 3);
  ctx.fill();
  return c;
}

export function registerTownV15Props(props: Record<string, HTMLCanvasElement>): void {
  const S = 96;

  // ==================== 1. FOREST (4) ====================
  // v15_forest_squirrel: 森のリスとくるみの木
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 7);
    // Low tree trunk & mossy roots
    ctx.fillStyle = '#8d5b35';
    rrect(ctx, 30, 36, 36, 48, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.arc(48, 28, 24, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Squirrel perched on branch with fluffy tail
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.ellipse(62, 54, 12, 16, 0.35, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.ellipse(46, 56, 9, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.beginPath();
    ctx.arc(44, 43, 7, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Acorn/walnut
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(37, 48, 4, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.6);
    props['v15_forest_squirrel'] = c;
  }

  // v15_forest_woodpecker: 森のキツツキ
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 20, 6);
    ctx.fillStyle = '#785233';
    rrect(ctx, 36, 14, 24, 70, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    // Hollow hole
    ctx.fillStyle = '#291a10';
    ctx.beginPath();
    ctx.arc(48, 42, 7, 0, Math.PI * 2);
    ctx.fill();
    // Woodpecker clinging on right side
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(62, 46, 7, 11, -0.2, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(60, 34, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(56, 36);
    ctx.lineTo(49, 39);
    ctx.lineTo(56, 41);
    ctx.closePath();
    ctx.fill();
    props['v15_forest_woodpecker'] = c;
  }

  // v15_forest_moss_fern: 森のコケとシダ (non-solid)
  {
    const [c, ctx] = makeHi(S, S);
    // Mossy stone pad
    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.ellipse(48, 56, 34, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.ellipse(44, 52, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Fern fronds radiating
    ctx.strokeStyle = '#15803d';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const [dx, dy] of [[-20, -18], [0, -24], [20, -16], [-14, 8], [16, 10]]) {
      ctx.beginPath();
      ctx.moveTo(48, 52);
      ctx.quadraticCurveTo(48 + dx * 0.6, 52 + dy - 6, 48 + dx, 52 + dy);
      ctx.stroke();
    }
    props['v15_forest_moss_fern'] = c;
  }

  // v15_forest_thinning_sign: 間伐看板
  props['v15_forest_thinning_sign'] = drawSignBoard1x1('#8d5b35', '#ecfccb', '#65a30d', '🌲', '#84cc16');

  // ==================== 2. RIVERSIDE (3) ====================
  // v15_river_grasshopper: 川辺のバッタ
  {
    const [c, ctx] = makeHi(S, S);
    // Tuft of tall grass + bright green grasshopper
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.ellipse(48, 66, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const gx of [30, 42, 54, 66]) {
      ctx.strokeStyle = '#16a34a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(gx, 72);
      ctx.quadraticCurveTo(gx + (gx < 48 ? -6 : 6), 44, gx + (gx < 48 ? -10 : 10), 28);
      ctx.stroke();
    }
    // Grasshopper body
    ctx.fillStyle = '#65a30d';
    ctx.beginPath();
    ctx.ellipse(48, 48, 14, 6, -0.2, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = '#365314';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(44, 48);
    ctx.lineTo(36, 36);
    ctx.lineTo(30, 54);
    ctx.stroke();
    props['v15_river_grasshopper'] = c;
  }

  // v15_river_reed_filter: 川をきれいにするヨシの群れ (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.beginPath();
    ctx.ellipse(96, 68, 76, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let x = 28; x <= 164; x += 14) {
      const h = 42 + ((x * 7) % 16);
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, 72);
      ctx.quadraticCurveTo(x + 4, 72 - h * 0.5, x + 2, 72 - h);
      ctx.stroke();
      ctx.fillStyle = '#a16207';
      rrect(ctx, x - 1, 72 - h - 6, 6, 14, 3);
      ctx.fill();
    }
    props['v15_river_reed_filter'] = c;
  }

  // v15_river_ferry_sign: むかしの渡し舟案内板
  props['v15_river_ferry_sign'] = drawSignBoard1x1('#475569', '#e0f2fe', '#0369a1', '⛵', '#38bdf8');

  // ==================== 3. LIBRARY (4) ====================
  // v15_library_bookmobile: 移動図書館停留所 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 74, 8);
    // Cute mini bookmobile van + stop sign
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 20, 28, 114, 48, 12);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 28, 36, 64, 24, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 100, 36, 26, 20, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Mini books inside window
    for (const [bx, col] of [[34, '#ef4444'], [46, '#f59e0b'], [58, '#22c55e'], [70, '#8b5cf6']] as const) {
      ctx.fillStyle = col;
      rrect(ctx, bx, 40, 8, 16, 2);
      ctx.fill();
    }
    // Wheels
    for (const wx of [44, 110]) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(wx, 76, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(wx, 76, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stop pole on right
    ctx.fillStyle = '#64748b';
    rrect(ctx, 156, 36, 8, 46, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(160, 28, 14, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📚', 160, 29);
    props['v15_library_bookmobile'] = c;
  }

  // v15_library_telescope: 天体望遠鏡展示
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 24, 6);
    // Tripod
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(48, 46);
    ctx.lineTo(28, 82);
    ctx.moveTo(48, 46);
    ctx.lineTo(68, 82);
    ctx.moveTo(48, 46);
    ctx.lineTo(48, 84);
    ctx.stroke();
    // Telescope tube
    ctx.save();
    ctx.translate(48, 40);
    ctx.rotate(-0.45);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, -24, -8, 48, 16, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 14, -10, 12, 20, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.restore();
    // Sparkle star
    ctx.font = '14px sans-serif';
    ctx.fillText('✨', 68, 22);
    props['v15_library_telescope'] = c;
  }

  // v15_library_local_archive: ふるさと新聞・郷土資料
  props['v15_library_local_archive'] = drawSignBoard1x1('#92400e', '#fffbeb', '#b45309', '📰', '#d97706');

  // v15_library_pressed_flower: 押し花・しおりコーナー
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 6);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 20, 20, 56, 62, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 28, 28, 40, 46, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Pressed flower
    for (let a = 0; a < 5; a++) {
      const ang = (Math.PI * 2 * a) / 5;
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(48 + Math.cos(ang) * 10, 48 + Math.sin(ang) * 10, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(48, 48, 5, 0, Math.PI * 2);
    ctx.fill();
    props['v15_library_pressed_flower'] = c;
  }

  // ==================== 4. PARK (3) ====================
  // v15_park_kingfisher: カワセミ観察スポット
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 22, 6);
    // Wooden perch post with bright blue-orange kingfisher
    ctx.fillStyle = '#78350f';
    rrect(ctx, 42, 42, 12, 42, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.ellipse(48, 30, 11, 13, 0.15, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(45, 34, 6, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.moveTo(38, 24);
    ctx.lineTo(24, 27);
    ctx.lineTo(38, 29);
    ctx.closePath();
    ctx.fill();
    props['v15_park_kingfisher'] = c;
  }

  // v15_park_kamado_bench: 防災かまどベンチ (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 74, 8);
    // Metal stove base
    ctx.fillStyle = '#64748b';
    rrect(ctx, 26, 46, 140, 34, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#f97316';
    rrect(ctx, 82, 54, 28, 20, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    // Wooden slat seat on top
    ctx.fillStyle = '#d97706';
    rrect(ctx, 18, 30, 156, 20, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('🔥 かまどベンチ', 96, 40);
    props['v15_park_kamado_bench'] = c;
  }

  // v15_park_green_curtain: ヘチマ・緑のカーテン (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 76, 8);
    // Trellis frame
    ctx.fillStyle = '#78350f';
    rrect(ctx, 20, 12, 152, 70, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 26, 18, 140, 58, 5);
    ctx.fill();
    // Leafy green curtain + yellow flowers + hanging loofah
    for (let x = 36; x <= 156; x += 20) {
      for (let y = 26; y <= 66; y += 16) {
        ctx.fillStyle = (x + y) % 40 === 0 ? '#16a34a' : '#22c55e';
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const lx of [58, 112, 140]) {
      ctx.fillStyle = '#84cc16';
      rrect(ctx, lx, 38, 10, 26, 5);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['v15_park_green_curtain'] = c;
  }

  // ==================== 5. PLAZA (3) ====================
  // v15_plaza_permeable_paving: 透水性舗装 (2x1 non-solid)
  {
    const [c, ctx] = makeHi(192, 96);
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 16, 20, 160, 56, 10);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 5; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#e2e8f0' : '#bae6fd';
        rrect(ctx, 24 + col * 30, 26 + row * 22, 26, 18, 4);
        ctx.fill();
        strokeOutline(ctx, 1.6);
      }
    }
    // Water droplet icon showing soaking
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(96, 48, 7, 0, Math.PI * 2);
    ctx.fill();
    props['v15_plaza_permeable_paving'] = c;
  }

  // v15_plaza_solar_light: ソーラー街灯
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 18, 5);
    ctx.fillStyle = '#475569';
    rrect(ctx, 43, 28, 10, 56, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    // Solar panel on top
    ctx.fillStyle = '#1e3a8a';
    rrect(ctx, 26, 10, 44, 16, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(40, 12);
    ctx.lineTo(40, 24);
    ctx.moveTo(56, 12);
    ctx.lineTo(56, 24);
    ctx.stroke();
    // Glowing lamp head
    ctx.fillStyle = '#fef08a';
    rrect(ctx, 36, 28, 24, 14, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['v15_plaza_solar_light'] = c;
  }

  // v15_plaza_fire_hose_box: 消防団ホース格納箱
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 26, 7);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 18, 16, 60, 68, 7);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#fee2e2';
    rrect(ctx, 26, 26, 44, 36, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(48, 44, 12, 0, Math.PI * 2);
    ctx.stroke();
    props['v15_plaza_fire_hose_box'] = c;
  }

  // ==================== 6. SCHOOL (4) ====================
  // v15_school_gourd_trellis: 校庭のアサガオ・ヘチマ棚 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 76, 8);
    ctx.fillStyle = '#b45309';
    rrect(ctx, 22, 14, 148, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ecfccb';
    rrect(ctx, 28, 20, 136, 56, 5);
    ctx.fill();
    for (let x = 40; x <= 152; x += 22) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(x, 44, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = x % 44 === 0 ? '#a855f7' : '#ec4899';
      ctx.beginPath();
      ctx.arc(x, 34, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v15_school_gourd_trellis'] = c;
  }

  // v15_school_line_marker: 白線ひき（ラインカー）
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 6);
    // White chalk line trail
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 10, 74, 42, 6, 3);
    ctx.fill();
    // Blue line marker cart
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 32, 38, 34, 32, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 38, 34, 22, 8, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Handle & wheels
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(64, 42);
    ctx.lineTo(78, 22);
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(40, 72, 8, 0, Math.PI * 2);
    ctx.arc(60, 72, 8, 0, Math.PI * 2);
    ctx.fill();
    props['v15_school_line_marker'] = c;
  }

  // v15_school_flagpole: 校庭の旗ポール
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 22, 6);
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 34, 68, 28, 16, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 45, 10, 6, 62, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 51, 14, 28, 18, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(65, 23, 5, 0, Math.PI * 2);
    ctx.fill();
    props['v15_school_flagpole'] = c;
  }

  // v15_school_rabbit_hutch: 学校の飼育小屋 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 78, 8);
    ctx.fillStyle = '#d97706';
    rrect(ctx, 16, 28, 160, 54, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 10, 12, 172, 20, 7);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    // Mesh window
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 28, 36, 136, 38, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = 'rgba(100,116,139,0.5)';
    ctx.lineWidth = 1.5;
    for (let x = 44; x < 160; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 36);
      ctx.lineTo(x, 74);
      ctx.stroke();
    }
    // Two cute rabbits inside
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐇', 72, 56);
    ctx.fillText('🐰', 120, 56);
    props['v15_school_rabbit_hutch'] = c;
  }

  // ==================== 7. RESIDENTIAL (3) ====================
  // v15_res_ev_charger: EVじゅうでんスタンド
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 22, 6);
    ctx.fillStyle = '#0ea5e9';
    rrect(ctx, 28, 16, 40, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#e0f2fe';
    rrect(ctx, 34, 24, 28, 22, 4);
    ctx.fill();
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', 48, 35);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(68, 46);
    ctx.quadraticCurveTo(80, 54, 72, 74);
    ctx.stroke();
    props['v15_res_ev_charger'] = c;
  }

  // v15_res_delivery_locker: 宅配ロッカー
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 24, 6);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 22, 16, 52, 68, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    for (let row = 0; row < 3; row++) {
      ctx.fillStyle = row === 1 ? '#fef08a' : '#e2e8f0';
      rrect(ctx, 28, 22 + row * 19, 40, 15, 3);
      ctx.fill();
      strokeOutline(ctx, 1.6);
    }
    props['v15_res_delivery_locker'] = c;
  }

  // v15_res_green_hedge: 緑の生け垣 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 84, 78, 8);
    ctx.fillStyle = '#15803d';
    rrect(ctx, 14, 28, 164, 52, 18);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    for (let x = 32; x <= 160; x += 26) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(x, 42, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(x + 4, 46, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['v15_res_green_hedge'] = c;
  }

  // ==================== 8. SHOPPING STREET (3) ====================
  // v15_shop_tofu: おとうふ屋さん (2x1)
  props['v15_shop_tofu'] = drawShop2x1('#0284c7', '#e0f2fe', '#f8fafc', 'とうふ', '🧈');

  // v15_shop_dagashi: 駄菓子屋さん (2x1)
  props['v15_shop_dagashi'] = drawShop2x1('#ea580c', '#fef3c7', '#fffbeb', 'だがしや', '🍬');

  // v15_shop_electronics: 電気屋さん (2x1)
  props['v15_shop_electronics'] = drawShop2x1('#4f46e5', '#e0e7ff', '#f1f5f9', 'でんきや', '💡');

  // ==================== 9. STATION FRONT (3) ====================
  // v15_station_info_kiosk: まち案内所 (2x1)
  props['v15_station_info_kiosk'] = drawShop2x1('#0d9488', '#ccfbf1', '#f0fdfa', 'あんない所', '🗺️');

  // v15_station_disaster_shed: 防災備蓄倉庫 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 78, 8);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 18, 20, 156, 62, 7);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 18, 16, 156, 16, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('🆘 防災びちく倉庫', 96, 24);
    // Double doors
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 56, 38, 80, 42, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.beginPath();
    ctx.moveTo(96, 38);
    ctx.lineTo(96, 80);
    ctx.stroke();
    props['v15_station_disaster_shed'] = c;
  }

  // v15_station_ticket_gate: 自動改札機 (2x1)
  {
    const [c, ctx] = makeHi(192, 96);
    shadowEllipse(ctx, 96, 86, 74, 8);
    // Two silver gate pillars + glowing blue IC reader
    for (const gx of [32, 128]) {
      ctx.fillStyle = '#cbd5e1';
      rrect(ctx, gx, 28, 32, 54, 6);
      ctx.fill();
      strokeOutline(ctx, 2.4);
      ctx.fillStyle = '#38bdf8';
      rrect(ctx, gx + 6, 32, 20, 14, 4);
      ctx.fill();
      strokeOutline(ctx, 1.6);
    }
    // Red gate flaps
    ctx.fillStyle = '#ef4444';
    rrect(ctx, 64, 48, 22, 16, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    rrect(ctx, 106, 48, 22, 16, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['v15_station_ticket_gate'] = c;
  }
}

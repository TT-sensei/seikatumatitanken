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

function drawNpcIllustrated(
  hair: string,
  hat: string | null,
  top: string,
  accent: string,
  pants: string,
): HTMLCanvasElement {
  const [c, ctx] = makeHi(64, 96);
  ctx.fillStyle = pants;
  rrect(ctx, 21, 66, 9, 20, 4);
  ctx.fill();
  strokeOutline(ctx, 2);
  rrect(ctx, 34, 66, 9, 20, 4);
  ctx.fill();
  strokeOutline(ctx, 2);

  ctx.fillStyle = '#5c402e';
  rrect(ctx, 18, 82, 13, 8, 4);
  ctx.fill();
  strokeOutline(ctx, 2);
  rrect(ctx, 33, 82, 13, 8, 4);
  ctx.fill();
  strokeOutline(ctx, 2);

  ctx.fillStyle = top;
  rrect(ctx, 11, 45, 9, 20, 4);
  ctx.fill();
  strokeOutline(ctx, 2);
  rrect(ctx, 44, 45, 9, 20, 4);
  ctx.fill();
  strokeOutline(ctx, 2);

  ctx.fillStyle = '#ffe2ca';
  ctx.beginPath();
  ctx.arc(15.5, 65, 4, 0, Math.PI * 2);
  ctx.arc(48.5, 65, 4, 0, Math.PI * 2);
  ctx.fill();
  strokeOutline(ctx, 1.8);

  ctx.fillStyle = top;
  rrect(ctx, 18, 42, 28, 28, 8);
  ctx.fill();
  strokeOutline(ctx, 2.2);

  ctx.fillStyle = accent;
  rrect(ctx, 24, 45, 16, 22, 5);
  ctx.fill();

  ctx.fillStyle = '#ffe5cf';
  ctx.beginPath();
  ctx.arc(32, 27, 16, 0, Math.PI * 2);
  ctx.fill();
  strokeOutline(ctx, 2.2);

  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(32, 22, 16, Math.PI * 0.92, Math.PI * 2.08);
  ctx.fill();
  strokeOutline(ctx, 2);

  if (hat) {
    ctx.fillStyle = hat;
    rrect(ctx, 14, 7, 36, 12, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    rrect(ctx, 20, 2, 24, 8, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
  }

  ctx.fillStyle = '#2d1e18';
  ctx.beginPath();
  ctx.arc(26, 28, 2.5, 0, Math.PI * 2);
  ctx.arc(38, 28, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8a599';
  ctx.beginPath();
  ctx.arc(21, 32, 2.8, 0, Math.PI * 2);
  ctx.arc(43, 32, 2.8, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function drawMiniShop(
  wTiles: number,
  hTiles: number,
  roof: string,
  roofStripe: string,
  wall: string,
  signBg: string,
  signSymbol: string,
  windowAccent: string,
): HTMLCanvasElement {
  const S = 96;
  const W = S * wTiles;
  const H = S * hTiles;
  const [c, ctx] = makeHi(W, H);

  shadowEllipse(ctx, W / 2, H - 10, W * 0.45, 12);

  // Main building body
  ctx.fillStyle = wall;
  rrect(ctx, 14, 34, W - 28, Math.max(24, H - 46), 12);
  ctx.fill();
  strokeOutline(ctx, 3);

  // Roof / Top cap
  ctx.fillStyle = roof;
  rrect(ctx, 8, 14, W - 16, 32, 10);
  ctx.fill();
  strokeOutline(ctx, 3);

  // Awning stripes
  const stripeW = Math.max(18, Math.floor((W - 24) / 7));
  for (let x = 14, i = 0; x < W - 18; x += stripeW, i++) {
    const sw = Math.min(stripeW, W - 14 - x);
    if (sw <= 1) break;
    ctx.fillStyle = i % 2 === 0 ? roof : roofStripe;
    rrect(ctx, x, 42, sw, 20, 4);
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.strokeRect(14, 42, W - 28, 20);

  // Signboard
  ctx.fillStyle = signBg;
  rrect(ctx, W / 2 - 46, 6, 92, 30, 8);
  ctx.fill();
  strokeOutline(ctx, 2.4);
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#3f2e21';
  ctx.fillText(signSymbol, W / 2, 22);

  if (H >= 140) {
    // Display window & door
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 26, 74, W * 0.42, H - 94, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = windowAccent;
    rrect(ctx, 34, H - 44, W * 0.34, 18, 5);
    ctx.fill();

    // Door on right
    ctx.fillStyle = '#925e37';
    rrect(ctx, W - 26 - W * 0.28, 72, W * 0.28, H - 86, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#e0f2fe';
    rrect(ctx, W - 20 - W * 0.28, 80, W * 0.28 - 12, 28, 4);
    ctx.fill();
  }

  return c;
}

function drawBadgeSign(bg: string, border: string, glyph: string, tall = false): HTMLCanvasElement {
  const S = 96;
  const [c, ctx] = makeHi(S, tall ? S * 2 : S);
  const H = tall ? S * 2 : S;
  shadowEllipse(ctx, S / 2, H - 10, 22, 7);
  // Post
  ctx.fillStyle = '#64748b';
  rrect(ctx, S / 2 - 5, H * 0.45, 10, H * 0.48, 3);
  ctx.fill();
  strokeOutline(ctx, 2.2);
  // Board
  ctx.fillStyle = bg;
  rrect(ctx, 18, 12, 60, 52, 10);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();
  strokeOutline(ctx, 2.2);
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1e293b';
  ctx.fillText(glyph, S / 2, 39);
  return c;
}

export function registerTownExtraProps(props: Record<string, HTMLCanvasElement>): void {
  const S = 96;

  // ---- New Road & Town Equipment ----
  {
    // equip_gutter (側溝)
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 10, 26, 76, 44, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    for (let x = 18; x < 78; x += 12) {
      ctx.fillStyle = '#334155';
      rrect(ctx, x, 34, 6, 28, 2);
      ctx.fill();
    }
    props['equip_gutter'] = c;
  }
  {
    // equip_guardrail (ガードレール 2x1)
    const [c, ctx] = makeHi(S * 2, S);
    shadowEllipse(ctx, S, 78, 76, 8);
    for (const px of [26, 96, 166]) {
      ctx.fillStyle = '#cbd5e1';
      rrect(ctx, px - 5, 36, 10, 44, 3);
      ctx.fill();
      strokeOutline(ctx, 2.2);
    }
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 12, 38, S * 2 - 24, 22, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(16, 46, S * 2 - 32, 6);
    props['equip_guardrail'] = c;
  }
  {
    // equip_road_white_line (道路の白線)
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 8, 20, 80, 56, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 14, 30, 68, 10, 3);
    ctx.fill();
    rrect(ctx, 18, 56, 24, 8, 3);
    ctx.fill();
    rrect(ctx, 54, 56, 24, 8, 3);
    ctx.fill();
    props['equip_road_white_line'] = c;
  }
  {
    // equip_bollard (車止め)
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 82, 26, 7);
    for (const bx of [26, 56]) {
      ctx.fillStyle = '#f8fafc';
      rrect(ctx, bx, 28, 14, 54, 7);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(bx + 2, 42, 10, 10);
    }
    props['equip_bollard'] = c;
  }
  props['equip_road_sign_stop'] = drawBadgeSign('#ef4444', '#ffffff', '止');
  {
    // equip_transformer (電線の変圧器 1x2)
    const [c, ctx] = makeHi(S, S * 2);
    shadowEllipse(ctx, 48, 178, 22, 8);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 40, 14, 16, 164, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 18, 32, 60, 8, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    // Bucket transformer
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 30, 52, 36, 44, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#facc15';
    rrect(ctx, 40, 64, 16, 18, 3);
    ctx.fill();
    props['equip_transformer'] = c;
  }
  {
    // equip_stop_line (停止線)
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 10, 18, 76, 60, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 16, 40, 64, 16, 3);
    ctx.fill();
    props['equip_stop_line'] = c;
  }
  {
    // equip_bus_bench (バス停ベンチ 2x1)
    const [c, ctx] = makeHi(S * 2, S);
    shadowEllipse(ctx, S, 80, 74, 9);
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 18, 34, S * 2 - 36, 20, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#0284c7';
    rrect(ctx, 16, 54, S * 2 - 32, 16, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(28, 70, 10, 12);
    ctx.fillRect(S * 2 - 38, 70, 10, 12);
    props['equip_bus_bench'] = c;
  }
  {
    // equip_road_reflector (反射材)
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 76, 22, 7);
    ctx.fillStyle = '#334155';
    rrect(ctx, 26, 36, 44, 34, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#fef08a';
    rrect(ctx, 34, 44, 28, 16, 4);
    ctx.fill();
    props['equip_road_reflector'] = c;
  }
  {
    // equip_water_meter (水道メーター)
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 18, 28, 60, 44, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(48, 50, 15, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(48, 50);
    ctx.lineTo(56, 42);
    ctx.stroke();
    props['equip_water_meter'] = c;
  }
  props['equip_hydrant_sign'] = drawBadgeSign('#ef4444', '#facc15', '消');
  props['equip_acoustic_signal'] = drawBadgeSign('#334155', '#22c55e', '🔊', true);
  {
    // equip_storm_grate (雨水ます)
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 18, 24, 60, 50, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#0ea5e9';
    for (let y = 32; y <= 62; y += 12) {
      ctx.fillRect(26, y, 44, 6);
    }
    props['equip_storm_grate'] = c;
  }
  props['equip_evac_sign'] = drawBadgeSign('#22c55e', '#ffffff', '🏃');
  {
    // equip_guide_map (公共施設の案内図 2x1)
    const [c, ctx] = makeHi(S * 2, S);
    shadowEllipse(ctx, S, 84, 72, 8);
    ctx.fillStyle = '#475569';
    ctx.fillRect(30, 56, 10, 28);
    ctx.fillRect(S * 2 - 40, 56, 10, 28);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 18, 14, S * 2 - 36, 52, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 28, 24, 58, 32, 4);
    ctx.fill();
    ctx.fillStyle = '#86efac';
    rrect(ctx, 94, 24, 68, 32, 4);
    ctx.fill();
    props['equip_guide_map'] = c;
  }
  {
    // equip_rainwater_tank (雨水タンク 1x2)
    const [c, ctx] = makeHi(S, S * 2);
    shadowEllipse(ctx, 48, 178, 28, 9);
    ctx.fillStyle = '#38bdf8';
    rrect(ctx, 20, 44, 56, 130, 14);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#0284c7';
    rrect(ctx, 26, 36, 44, 14, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('💧', 48, 114);
    props['equip_rainwater_tank'] = c;
  }

  // ---- New Shops & Services ----
  props['shop_florist'] = drawMiniShop(3, 2, '#ec4899', '#fbcfe8', '#fff1f2', '#fef08a', '🌷 花屋', '#f472b6');
  props['shop_cleaning'] = drawMiniShop(3, 2, '#0ea5e9', '#e0f2fe', '#f8fafc', '#ffffff', '👔 ｸﾘｰﾆﾝｸﾞ', '#7dd3fc');
  props['shop_shoes'] = drawMiniShop(3, 2, '#d97706', '#fef3c7', '#fffbeb', '#fde68a', '👟 くつ屋', '#fb923c');
  props['shop_barber'] = drawMiniShop(3, 2, '#ef4444', '#3b82f6', '#ffffff', '#e0f2fe', '💈 びよう', '#f87171');
  props['shop_pharmacy'] = drawMiniShop(3, 2, '#16a34a', '#dcfce7', '#ffffff', '#dcfce7', '💊 薬局', '#4ade80');
  props['shop_clock'] = drawMiniShop(3, 2, '#78350f', '#fde68a', '#fefce8', '#fef08a', '🕰️ とけい', '#facc15');
  props['shop_bikeshop'] = drawMiniShop(3, 2, '#2563eb', '#bfdbfe', '#f8fafc', '#fef08a', '🚲 じてんしゃ', '#60a5fa');
  props['shop_gas_station'] = drawMiniShop(3, 2, '#f97316', '#ffffff', '#f1f5f9', '#fed7aa', '⛽ ｽﾀﾝﾄﾞ', '#ef4444');
  props['shop_auto_repair'] = drawMiniShop(2, 2, '#475569', '#facc15', '#e2e8f0', '#fef08a', '🔧', '#94a3b8');
  props['shop_wagashi'] = drawMiniShop(3, 2, '#84cc16', '#ecfccb', '#fefce8', '#fef3c7', '🍡 わがし', '#a3e635');
  props['shop_bento'] = drawMiniShop(3, 2, '#ea580c', '#ffedd5', '#fff7ed', '#fef08a', '🍱 べんとう', '#fb923c');
  props['shop_coin_laundry'] = drawMiniShop(3, 2, '#06b6d4', '#cffafe', '#f0fdfa', '#ffffff', '🫧 ｺｲﾝﾗﾝﾄﾞﾘ', '#67e8f9');
  props['shop_post_sorting'] = drawMiniShop(3, 2, '#dc2626', '#fee2e2', '#fff1f2', '#ffffff', '📮 しわけ所', '#f87171');
  props['shop_bank'] = drawMiniShop(3, 2, '#1e3a8a', '#dbeafe', '#f8fafc', '#fde68a', '🏦 ぎんこう', '#93c5fd');
  props['shop_petshop'] = drawMiniShop(3, 2, '#f59e0b', '#fef3c7', '#fffbeb', '#fef08a', '🐾 ペット', '#fbbf24');
  props['shop_repair'] = drawMiniShop(2, 2, '#9a3412', '#fed7aa', '#fff7ed', '#fef3c7', '🛠️', '#fb923c');
  props['shop_recycle'] = drawMiniShop(2, 2, '#15803d', '#bbf7d0', '#f0fdf4', '#dcfce7', '♻️', '#4ade80');
  {
    // library_sort_desk (2x1)
    const [c, ctx] = makeHi(S * 2, S);
    shadowEllipse(ctx, S, 80, 74, 10);
    ctx.fillStyle = '#b45309';
    rrect(ctx, 18, 28, S * 2 - 36, 48, 8);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 28, 34, S * 2 - 56, 20, 4);
    ctx.fill();
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('📚 司書', S, 48);
    props['library_sort_desk'] = c;
  }

  // ---- New Nature, Seasons & Wonders ----
  const drawNatureSticker = (emoji: string, bg: string, ring: string): HTMLCanvasElement => {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(48, 52, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = '32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 48, 52);
    return c;
  };

  props['nature_tsukushi'] = drawNatureSticker('🌱', '#dcfce7', '#16a34a');
  props['nature_cicada_shell'] = drawNatureSticker('🪲', '#fef3c7', '#b45309');
  props['nature_mantis_egg'] = drawNatureSticker('🥚', '#fef9c3', '#a16207');
  props['nature_spider_web'] = drawNatureSticker('🕸️', '#f1f5f9', '#64748b');
  props['nature_earthworm'] = drawNatureSticker('🪱', '#fce7f3', '#9d174d');
  props['nature_butterfly_pupa'] = drawNatureSticker('🫛', '#dcfce7', '#15803d');
  props['nature_frog_eggs'] = drawNatureSticker('🫧', '#dbeafe', '#0284c7');
  props['nature_bird_feather'] = drawNatureSticker('🪶', '#f8fafc', '#475569');
  props['nature_tree_rings'] = drawNatureSticker('🪵', '#fef3c7', '#78350f');
  props['wonders_frost'] = drawNatureSticker('❄️', '#e0f2fe', '#0ea5e9');
  props['wonders_puddle'] = drawNatureSticker('💧', '#bae6fd', '#0284c7');
  props['wonders_clouds'] = drawNatureSticker('☁️', '#f0f9ff', '#38bdf8');
  props['wonders_rainbow'] = drawNatureSticker('🌈', '#fef3c7', '#ec4899');
  props['wonders_windmill'] = drawNatureSticker('🌬️', '#fce7f3', '#ec4899');
  props['nature_cucumber'] = drawNatureSticker('🥒', '#dcfce7', '#15803d');
  props['nature_morning_dew'] = drawNatureSticker('💦', '#e0f2fe', '#0284c7');

  // ---- Public Culture & Vehicles ----
  {
    // culture_shrine_torii (2x2)
    const [c, ctx] = makeHi(S * 2, S * 2);
    shadowEllipse(ctx, S, S * 2 - 12, 68, 10);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 36, 40, 22, 134, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    rrect(ctx, S * 2 - 58, 40, 22, 134, 6);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    rrect(ctx, 18, 24, S * 2 - 36, 22, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    rrect(ctx, 26, 62, S * 2 - 52, 14, 4);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    props['culture_shrine_torii'] = c;
  }
  {
    // culture_temple_bell (2x2)
    const [c, ctx] = makeHi(S * 2, S * 2);
    shadowEllipse(ctx, S, S * 2 - 12, 62, 10);
    ctx.fillStyle = '#78350f';
    rrect(ctx, 28, 36, 16, 136, 4);
    ctx.fill();
    rrect(ctx, S * 2 - 44, 36, 16, 136, 4);
    ctx.fill();
    rrect(ctx, 18, 20, S * 2 - 36, 24, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#4b5563';
    rrect(ctx, 64, 52, 64, 78, 22);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    props['culture_temple_bell'] = c;
  }
  {
    // culture_ambulance (2x2)
    const [c, ctx] = makeHi(S * 2, S * 2);
    shadowEllipse(ctx, S, S * 2 - 14, 74, 12);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 16, 56, S * 2 - 32, 92, 14);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(18, 106, S * 2 - 36, 12);
    rrect(ctx, 84, 44, 24, 14, 5);
    ctx.fill();
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🚑', S, 96);
    props['culture_ambulance'] = c;
  }
  {
    // culture_patrol_car (2x2)
    const [c, ctx] = makeHi(S * 2, S * 2);
    shadowEllipse(ctx, S, S * 2 - 14, 72, 12);
    ctx.fillStyle = '#1e293b';
    rrect(ctx, 18, 86, S * 2 - 36, 62, 12);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 32, 54, S * 2 - 64, 50, 12);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#ef4444';
    rrect(ctx, 84, 42, 24, 14, 5);
    ctx.fill();
    props['culture_patrol_car'] = c;
  }
  props['culture_festival_board'] = drawMiniShop(2, 1, '#ef4444', '#facc15', '#fffbeb', '#fef08a', '🏮 おまつり', '#f87171');
  props['culture_hall_board'] = drawBadgeSign('#f8fafc', '#0284c7', '📋');
  props['culture_election_board'] = drawBadgeSign('#fef3c7', '#d97706', '🗳️');
  props['culture_park_clock'] = drawBadgeSign('#f8fafc', '#16a34a', '🕒', true);
  props['culture_old_photo_board'] = drawBadgeSign('#fef3c7', '#78350f', '📷');

  // ---- Home & School Indoor Props ----
  props['home_broom_dustpan'] = drawNatureSticker('🧹', '#fef3c7', '#b45309');
  props['home_clothespin'] = drawNatureSticker('👕', '#e0f2fe', '#0284c7');
  props['home_thermometer'] = drawNatureSticker('🌡️', '#fee2e2', '#dc2626');
  props['home_thermos'] = drawNatureSticker('🫖', '#ffedd5', '#ea580c');
  props['home_flashlight_battery'] = drawNatureSticker('🔦', '#fef9c3', '#ca8a04');
  props['home_calendar_alarm'] = drawNatureSticker('⏰', '#ede9fe', '#7c3aed');
  props['home_measuring_cup'] = drawNatureSticker('📏', '#dbeafe', '#2563eb');
  props['home_umbrella_mat'] = drawNatureSticker('☂️', '#e0f2fe', '#0369a1');
  props['home_food_container'] = drawNatureSticker('🍱', '#dcfce7', '#16a34a');
  props['wonders_magnet_compass'] = drawNatureSticker('🧲', '#fee2e2', '#dc2626');
  props['wonders_pencil_eraser'] = drawNatureSticker('✏️', '#fef3c7', '#d97706');

  // ---- 4 New Illustrated Townspeople NPCs ----
  props['npc_florist'] = drawNpcIllustrated('#7c3aed', '#f472b6', '#ec4899', '#fef08a', '#4b5563');
  props['npc_bikeshop'] = drawNpcIllustrated('#1e293b', '#2563eb', '#3b82f6', '#facc15', '#334155');
  props['npc_postman'] = drawNpcIllustrated('#3f2e21', '#dc2626', '#ef4444', '#ffffff', '#1e293b');
  props['npc_helper'] = drawNpcIllustrated('#5c3d2e', '#f59e0b', '#fbbf24', '#ffffff', '#475569');
}

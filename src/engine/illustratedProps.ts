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
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function shadowEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(42, 32, 22, 0.20)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function strokeOutline(ctx: CanvasRenderingContext2D, width = 2.4): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawIllustratedNpc(
  hair: string,
  hat: string | null,
  top: string,
  accent: string,
  pants: string,
): HTMLCanvasElement {
  const W = 64;
  const H = 96;
  const [c, ctx] = makeHi(W, H);

  // Legs & warm brown shoes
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

  // Arms & hands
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

  // Torso & apron/vest accent
  ctx.fillStyle = top;
  rrect(ctx, 18, 42, 28, 28, 8);
  ctx.fill();
  strokeOutline(ctx, 2.2);

  ctx.fillStyle = accent;
  rrect(ctx, 24, 45, 16, 22, 5);
  ctx.fill();

  // Head
  ctx.fillStyle = '#ffe5cf';
  ctx.beginPath();
  ctx.arc(32, 27, 17, 0, Math.PI * 2);
  ctx.fill();
  strokeOutline(ctx, 2.2);

  // Hair cap + side locks
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(32, 23, 18, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(46, 22, 46, 31);
  ctx.lineTo(42, 26);
  ctx.quadraticCurveTo(32, 17, 22, 26);
  ctx.lineTo(18, 31);
  ctx.quadraticCurveTo(18, 22, 14, 23);
  ctx.closePath();
  ctx.fill();
  strokeOutline(ctx, 2);

  // Expressive eyes & rosy cheeks
  ctx.fillStyle = '#2d2118';
  ctx.beginPath();
  ctx.ellipse(25.5, 29, 2.2, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(38.5, 29, 2.2, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(24.8, 28, 0.9, 0, Math.PI * 2);
  ctx.arc(37.8, 28, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(244, 130, 128, 0.55)';
  ctx.beginPath();
  ctx.ellipse(21.5, 33, 3.2, 1.8, 0, 0, Math.PI * 2);
  ctx.ellipse(42.5, 33, 3.2, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Smile
  ctx.strokeStyle = '#6b4232';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(32, 33, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  if (hat) {
    ctx.fillStyle = hat;
    rrect(ctx, 16, 6, 32, 11, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    rrect(ctx, 12, 14, 40, 5, 2.5);
    ctx.fill();
    strokeOutline(ctx, 1.8);
  }

  return c;
}

export function registerIllustratedPropsAndNpcs(props: Record<string, HTMLCanvasElement>): void {
  const S = 96; // 96px per tile (2x supersampled over 48px tile)

  // ---- Vertical Hedge ----
  {
    const [c, ctx] = makeHi(S, S * 2);
    shadowEllipse(ctx, 48, 178, 34, 12);
    const puffs = [
      [48, 36, 28, '#3f8c44'], [48, 78, 30, '#46994b'], [48, 122, 30, '#46994b'], [48, 158, 28, '#3f8c44'],
      [38, 42, 18, '#66bd64'], [58, 92, 18, '#66bd64'], [40, 142, 18, '#66bd64'],
    ] as const;
    for (const [x, y, r, col] of puffs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#2d6332';
    ctx.lineWidth = 3;
    rrect(ctx, 18, 10, 60, 172, 28);
    ctx.stroke();
    ctx.fillStyle = '#fff9d6';
    for (const [fx, fy] of [[38, 34], [56, 68], [36, 110], [54, 152]]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    props['hedge_v'] = c;
  }

  // ---- Wooden Fence ----
  {
    const [c, ctx] = makeHi(S * 3, S);
    shadowEllipse(ctx, S * 1.5, 82, 134, 8);
    ctx.fillStyle = '#c4905c';
    rrect(ctx, 6, 36, S * 3 - 12, 11, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    rrect(ctx, 6, 58, S * 3 - 12, 11, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    for (let x = 16; x < S * 3 - 12; x += 48) {
      const g = ctx.createLinearGradient(x, 20, x + 18, 82);
      g.addColorStop(0, '#dfa972');
      g.addColorStop(1, '#b57b45');
      ctx.fillStyle = g;
      rrect(ctx, x, 20, 18, 64, 4);
      ctx.fill();
      strokeOutline(ctx, 2.2);
    }
    props['fence_h'] = c;
  }

  // ---- Planter & Potted Plant & Herb Pot ----
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 30, 8);
    ctx.fillStyle = '#b97848';
    rrect(ctx, 14, 46, 68, 36, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#d39360';
    rrect(ctx, 10, 40, 76, 12, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#53a54c';
    for (const [lx, ly, lr] of [[30, 36, 14], [48, 32, 16], [66, 36, 14]]) {
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 2);
    }
    for (const [fx, fy, col] of [[28, 30, '#ffd447'], [48, 24, '#ff6f8a'], [64, 32, '#ffd447'], [42, 36, '#ffffff']] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(fx, fy, 6, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.5);
    }
    props['planter'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 7);
    ctx.fillStyle = '#c86e44';
    ctx.beginPath();
    ctx.moveTo(26, 48);
    ctx.lineTo(70, 48);
    ctx.lineTo(62, 82);
    ctx.lineTo(34, 82);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#df865b';
    rrect(ctx, 22, 42, 52, 10, 4);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#55ab52';
    ctx.beginPath();
    ctx.arc(48, 28, 22, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#ff7b8e';
    for (const [fx, fy] of [[38, 24], [56, 20], [50, 34]]) {
      ctx.beginPath();
      ctx.arc(fx, fy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['potted_plant'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 22, 7);
    ctx.fillStyle = '#c97449';
    ctx.beginPath();
    ctx.moveTo(28, 50);
    ctx.lineTo(68, 50);
    ctx.lineTo(60, 82);
    ctx.lineTo(36, 82);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#3ca35c';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(48 + i * 7, 36 - Math.abs(i) * 2, 7, 16, i * 0.25, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['herb_pot'] = c;
  }

  // ---- Bakery A-Frame Sign & Arcade Arch ----
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 7);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 24, 22, 48, 60, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#fff5dc';
    rrect(ctx, 30, 28, 36, 42, 4);
    ctx.fill();
    // Croissant icon
    ctx.fillStyle = '#e58a42';
    ctx.beginPath();
    ctx.ellipse(48, 45, 13, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['bakery_sign'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    // Warm sunlit glass-roof skylight shimmer pattern on arcade floor
    const g = ctx.createLinearGradient(0, 0, S * 2, S);
    g.addColorStop(0, 'rgba(255, 248, 204, 0.42)');
    g.addColorStop(0.5, 'rgba(196, 236, 255, 0.35)');
    g.addColorStop(1, 'rgba(255, 248, 204, 0.42)');
    ctx.fillStyle = g;
    rrect(ctx, 8, 8, S * 2 - 16, S - 16, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 170, 96, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    props['arcade_arch'] = c;
  }

  // ---- Riverside & Forest Nature Props ----
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 76, 34, 10);
    for (const [rx, ry, rw, rh, col] of [
      [30, 56, 22, 16, '#969ea6'],
      [60, 48, 20, 14, '#838b94'],
      [48, 66, 16, 11, '#a9b1b8'],
    ] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rw, rh, -0.1, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(rx - 4, ry - 5, rw * 0.45, rh * 0.3, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    props['river_rock'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    for (let i = 0; i < 8; i++) {
      const bx = 18 + i * 22;
      ctx.strokeStyle = i % 2 === 0 ? '#4d964b' : '#69b864';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 84);
      ctx.quadraticCurveTo(bx - 5 + (i % 3) * 4, 48, bx + (i % 2 === 0 ? -4 : 6), 20);
      ctx.stroke();
      if (i % 3 === 1) {
        ctx.fillStyle = '#7a4b2a';
        rrect(ctx, bx - 4, 16, 9, 20, 4);
        ctx.fill();
        strokeOutline(ctx, 1.8);
      }
    }
    props['reed_clump'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 20, 7);
    ctx.fillStyle = '#9e683b';
    rrect(ctx, 32, 24, 32, 60, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#d3975e';
    rrect(ctx, 26, 16, 44, 16, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#f4cf6a';
    ctx.beginPath();
    ctx.arc(48, 16, 7, Math.PI, 0);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['bridge_post'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    for (const [px, py, sc] of [[30, 52, 1], [62, 64, 0.9], [46, 36, 0.8]]) {
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(sc, sc);
      ctx.fillStyle = '#8b5732';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 16, 0.3, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.strokeStyle = '#5c361a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-8, -4);
      ctx.lineTo(8, -4);
      ctx.moveTo(-9, 4);
      ctx.lineTo(9, 4);
      ctx.stroke();
      ctx.restore();
    }
    props['pinecone_spot'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    for (let i = 0; i < 6; i++) {
      const fx = 22 + i * 29;
      const fy = 40 + (i % 2) * 14;
      ctx.strokeStyle = '#479445';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(fx, 82);
      ctx.quadraticCurveTo(fx - 4, 62, fx, fy);
      ctx.stroke();
      ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#fbcfe8';
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI * 2) / 8;
        ctx.beginPath();
        ctx.ellipse(fx + Math.cos(ang) * 9, fy + Math.sin(ang) * 9, 5, 3.2, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['cosmos_bed'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    for (let i = 0; i < 6; i++) {
      const fx = 22 + i * 29;
      const fy = 44 + (i % 2) * 12;
      ctx.strokeStyle = '#4ca64c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(fx, 82);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      if (i === 2 || i === 5) {
        // Fluffy white seed puff
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(fx, fy, 11, 0, Math.PI * 2);
        ctx.fill();
        strokeOutline(ctx, 1.5);
      } else {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(fx, fy, 10, 0, Math.PI * 2);
        ctx.fill();
        strokeOutline(ctx, 1.8);
      }
    }
    props['dandelion_patch'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#8b5e3c';
    rrect(ctx, 6, 16, S * 2 - 12, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#5c3c24';
    rrect(ctx, 14, 24, S * 2 - 28, 22, 6);
    ctx.fill();
    rrect(ctx, 14, 52, S * 2 - 28, 22, 6);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#52b755' : '#6ed06b';
      ctx.beginPath();
      ctx.arc(28 + i * 32, 30, 11, 0, Math.PI * 2);
      ctx.arc(38 + i * 32, 58, 11, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.6);
    }
    props['sweet_potato_patch'] = c;
  }

  // ---- School / Station / Street Signs & Safety Props ----
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#d97236';
    rrect(ctx, 8, 18, 80, 60, 10);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#f59e0b';
    rrect(ctx, 16, 26, 64, 44, 6);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    rrect(ctx, 34, 42, 28, 12, 4);
    ctx.fill();
    props['school_entrance_mat'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#d97236';
    rrect(ctx, 10, 18, S * 2 - 20, 62, 12);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#f29f5e';
    rrect(ctx, 20, 26, S * 2 - 40, 46, 8);
    ctx.fill();
    ctx.fillStyle = '#fff8ec';
    rrect(ctx, 58, 42, 76, 14, 6);
    ctx.fill();
    props['home_entrance_mat'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 16, 5);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 46, 10, 40, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#0ea5e9';
    rrect(ctx, 14, 12, 68, 42, 7);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 20, 18, 56, 30, 4);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    rrect(ctx, 26, 24, 16, 18, 3);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    rrect(ctx, 46, 24, 24, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 46, 34, 24, 8, 2);
    ctx.fill();
    props['garbage_sign'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#facc15';
    rrect(ctx, 8, 22, S * 2 - 16, 52, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#eab308';
    for (let x = 18; x < S * 2 - 22; x += 22) {
      rrect(ctx, x, 32, 12, 10, 3);
      ctx.fill();
      rrect(ctx, x, 50, 12, 10, 3);
      ctx.fill();
    }
    props['tactile_paving'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 16, 5);
    ctx.fillStyle = '#7a4b2a';
    rrect(ctx, 43, 48, 10, 38, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#3b8c52';
    rrect(ctx, 14, 12, 68, 44, 7);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#f7fcf7';
    rrect(ctx, 20, 18, 56, 32, 4);
    ctx.fill();
    ctx.fillStyle = '#3b8c52';
    rrect(ctx, 26, 24, 44, 6, 2);
    ctx.fill();
    ctx.fillStyle = '#e07a24';
    rrect(ctx, 26, 34, 34, 6, 2);
    ctx.fill();
    props['park_rules_sign'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 16, 5);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 44, 10, 42, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 20, 10, 56, 44, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(48, 22, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(48, 28);
    ctx.lineTo(36, 46);
    ctx.lineTo(60, 46);
    ctx.closePath();
    ctx.fill();
    props['crosswalk_sign'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 16, 5);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 46, 10, 40, 3);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#334155';
    rrect(ctx, 24, 8, 48, 46, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    for (const [ly, col] of [[20, '#ef4444'], [31, '#facc15'], [42, '#22c55e']] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(48, ly, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['traffic_light'] = c;
  }

  // ---- Town Utility/Life Props (No more emoji boxes!) ----
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 28, 8);
    ctx.fillStyle = '#9c683e';
    rrect(ctx, 18, 26, 60, 56, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#22c55e';
    rrect(ctx, 26, 36, 18, 26, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    ctx.fillStyle = '#f59e0b';
    rrect(ctx, 50, 36, 18, 26, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['super_ecobag_stand'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 28, 8);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 18, 22, 60, 60, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 26, 28, 44, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 30, 50, 36, 22, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['super_recycle_tray'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    // Two timber poles + clothesline with cute colorful shirts
    ctx.fillStyle = '#9c683e';
    rrect(ctx, 14, 18, 10, 68, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    rrect(ctx, S * 2 - 24, 18, 10, 68, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(22, 26);
    ctx.quadraticCurveTo(S, 36, S * 2 - 22, 26);
    ctx.stroke();
    for (const [cx, col] of [[48, '#60a5fa'], [94, '#fb7185'], [140, '#fde047']] as const) {
      ctx.fillStyle = col;
      rrect(ctx, cx - 14, 28, 28, 30, 4);
      ctx.fill();
      strokeOutline(ctx, 2);
    }
    props['town_laundry_line'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 20, 6);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 28, 28, 40, 54, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 36, 36, 24, 40, 8);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#1e293b';
    rrect(ctx, 40, 26, 16, 10, 3);
    ctx.fill();
    props['town_home_extinguisher'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 22, 7);
    ctx.fillStyle = '#d6c3a8';
    rrect(ctx, 28, 20, 40, 62, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 34, 34, 28, 18, 3);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 38, 38, 20, 10, 2);
    ctx.fill();
    props['town_house_nameplate'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 26, 7);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 40, 56, 16, 26, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#1d4ed8';
    rrect(ctx, 14, 22, 68, 42, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 28, 56, 30);
    ctx.beginPath();
    ctx.moveTo(48, 28);
    ctx.lineTo(48, 58);
    ctx.moveTo(20, 43);
    ctx.lineTo(76, 43);
    ctx.stroke();
    props['town_solar_panel'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 86, 14, 5);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 24, 10, 62, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#facc15';
    rrect(ctx, 34, 34, 28, 32, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(48, 52, 7, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['town_crosswalk_button'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    // Gentle sloped accessible ramp with handrail
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(12, 74);
    ctx.lineTo(S * 2 - 12, 74);
    ctx.lineTo(S * 2 - 12, 36);
    ctx.lineTo(12, 58);
    ctx.closePath();
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 24, 56, 32, 14, 3);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(16, 42);
    ctx.lineTo(S * 2 - 16, 22);
    ctx.stroke();
    props['town_wheelchair_ramp'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 24, 7);
    ctx.fillStyle = '#475569';
    rrect(ctx, 42, 46, 12, 36, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fef08a';
    rrect(ctx, 18, 22, 60, 34, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#854d0e';
    for (let x = 28; x <= 68; x += 10) {
      ctx.beginPath();
      ctx.arc(x, 34, 2.5, 0, Math.PI * 2);
      ctx.arc(x, 44, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    props['town_braille_guide'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    const cols = ['#ea580c', '#f59e0b', '#dc2626', '#fbbf24', '#c2410c'];
    for (let i = 0; i < 16; i++) {
      const lx = 26 + ((i * 23) % 140);
      const ly = 32 + ((i * 17) % 40);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(i * 0.8);
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.6);
      ctx.restore();
    }
    props['town_park_fallen_leaves'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 20;
      ctx.strokeStyle = i % 2 === 0 ? '#16a34a' : '#22c55e';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, 82);
      ctx.quadraticCurveTo(x - 6, 48, x + (i % 2 === 0 ? 5 : -5), 24);
      ctx.stroke();
    }
    for (const [fx, fy] of [[48, 28], [116, 26], [148, 34]]) {
      ctx.fillStyle = '#8b5cf6';
      ctx.beginPath();
      ctx.arc(fx, fy, 7, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.5);
    }
    props['town_river_waterplant'] = c;
  }

  // ---- Crisp Illustrated Manhole & Storm Drain ----
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#757e87';
    ctx.beginPath();
    ctx.arc(48, 48, 34, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.8);
    ctx.strokeStyle = '#9aa3ad';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(48, 48, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#60a5fa';
    ctx.beginPath();
    ctx.arc(48, 48, 12, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['town_manhole'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 14, 22, 68, 52, 6);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#1e293b';
    for (let x = 22; x <= 68; x += 10) {
      rrect(ctx, x, 30, 5, 36, 2);
      ctx.fill();
    }
    props['town_rain_drain'] = c;
  }

  // ---- School Interior Props (Richly Illustrated) ----
  {
    const [c, ctx] = makeHi(S, S * 2);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 14, 14, 68, 164, 8);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#8d5b32';
    rrect(ctx, 20, 24, 56, 144, 4);
    ctx.fill();
    for (let r = 0; r < 5; r++) {
      ctx.fillStyle = '#f8fafc';
      rrect(ctx, 24, 30 + r * 28, 22, 18, 3);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      rrect(ctx, 50, 30 + r * 28, 22, 18, 3);
      ctx.fill();
    }
    props['shoe_locker'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 24, 42, 48, 42, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    for (const [ux, col] of [[32, '#ef4444'], [46, '#3b82f6'], [60, '#facc15']] as const) {
      ctx.fillStyle = col;
      rrect(ctx, ux - 4, 14, 10, 34, 5);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['umbrella_stand'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#9c683e';
    rrect(ctx, 10, 12, S * 2 - 20, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#fffbeb';
    rrect(ctx, 20, 22, S * 2 - 40, 52, 4);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    rrect(ctx, 32, 32, S * 2 - 64, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 42, 50, S * 2 - 84, 10, 3);
    ctx.fill();
    props['school_motto_board'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#16a34a';
    rrect(ctx, 10, 12, S * 2 - 20, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 20, 22, S * 2 - 40, 52, 4);
    ctx.fill();
    ctx.fillStyle = '#dbeafe';
    rrect(ctx, 30, 28, 70, 38, 4);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    rrect(ctx, 110, 34, 48, 26, 4);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    rrect(ctx, 56, 42, 46, 8, 3);
    ctx.fill();
    props['evacuation_map'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 12, 24, S * 2 - 24, 62, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 24, 34, S * 2 - 48, 32, 5);
    ctx.fill();
    for (const fx of [48, 96, 144]) {
      ctx.fillStyle = '#64748b';
      rrect(ctx, fx - 5, 16, 10, 20, 4);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['handwash_sink'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    shadowEllipse(ctx, 48, 84, 18, 6);
    ctx.fillStyle = '#dc2626';
    rrect(ctx, 30, 28, 36, 56, 12);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#1f2937';
    rrect(ctx, 36, 16, 24, 12, 4);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    rrect(ctx, 36, 46, 24, 18, 3);
    ctx.fill();
    props['fire_extinguisher'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 16, 24, S * 2 - 32, 50, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 28, 12, 42, 26, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 82, 16, 36, 22, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#93c5fd';
    rrect(ctx, 130, 16, 30, 22, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(36, 78, 8, 0, Math.PI * 2);
    ctx.arc(156, 78, 8, 0, Math.PI * 2);
    ctx.fill();
    props['lunch_cart'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#a16207';
    rrect(ctx, 10, 12, S * 2 - 20, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    for (const [px, col] of [[24, '#fecaca'], [78, '#bbf7d0'], [132, '#bfdbfe']] as const) {
      ctx.fillStyle = col;
      rrect(ctx, px, 22, 40, 52, 4);
      ctx.fill();
      strokeOutline(ctx, 1.8);
    }
    props['student_art_board'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 4, S);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 10, 10, S * 4 - 20, 76, 8);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#1f4e3d';
    rrect(ctx, 22, 20, S * 4 - 44, 54, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(46, 36);
    ctx.lineTo(148, 36);
    ctx.moveTo(46, 52);
    ctx.lineTo(116, 52);
    ctx.stroke();
    props['blackboard'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    shadowEllipse(ctx, S, 82, 74, 9);
    ctx.fillStyle = '#a1683a';
    rrect(ctx, 18, 22, S * 2 - 36, 58, 7);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#c48652';
    rrect(ctx, 24, 28, S * 2 - 48, 32, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 118, 34, 30, 18, 2);
    ctx.fill();
    strokeOutline(ctx, 1.5);
    props['teacher_desk'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    for (const dx of [12, 104]) {
      ctx.fillStyle = '#d4a373';
      rrect(ctx, dx, 20, 76, 48, 6);
      ctx.fill();
      strokeOutline(ctx, 2.2);
      ctx.fillStyle = '#a1683a';
      rrect(ctx, dx + 14, 70, 48, 16, 4);
      ctx.fill();
      strokeOutline(ctx, 2);
    }
    props['school_desk'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#2563eb';
    rrect(ctx, 24, 56, 48, 30, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(32, 56);
    ctx.lineTo(32, 16);
    ctx.moveTo(64, 56);
    ctx.lineTo(64, 16);
    ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(48, 38, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8b5cf6';
    ctx.beginPath();
    ctx.arc(36, 24, 10, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.arc(60, 32, 10, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['morning_glory_pot'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S * 2);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 14, 16, 68, 160, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    for (const [ry, col] of [[28, '#ef4444'], [74, '#1e293b'], [120, '#3b82f6']] as const) {
      ctx.fillStyle = col;
      rrect(ctx, 24, ry, 48, 34, 6);
      ctx.fill();
      strokeOutline(ctx, 2);
    }
    props['randoseru_shelf'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    ctx.fillStyle = '#334155';
    rrect(ctx, 16, 24, S * 3 - 32, S * 2 - 48, 10);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#475569';
    rrect(ctx, 26, 34, S * 3 - 52, S * 2 - 74, 6);
    ctx.fill();
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 176, 52, 46, 46, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['science_table'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#1e293b';
    rrect(ctx, 24, 68, 48, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    rrect(ctx, 54, 24, 12, 48, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 32, 16, 22, 34, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['microscope'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 12, 18, S * 2 - 24, 64, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#7dd3fc';
    rrect(ctx, 20, 26, S * 2 - 40, 48, 5);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(40, 58, 12, 0, Math.PI * 2);
    ctx.arc(136, 56, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.ellipse(82, 44, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(110, 54, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    props['medaka_tank'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#7a4b2a';
    rrect(ctx, 28, 72, 40, 14, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(48, 42, 26, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(40, 38, 10, 0, Math.PI * 2);
    ctx.arc(58, 48, 8, 0, Math.PI * 2);
    ctx.fill();
    props['school_globe'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 30, 42, 36, 44, 8);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.arc(48, 42, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(48, 24, 16, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['hyacinth_jar'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    shadowEllipse(ctx, S * 1.5, 168, 110, 14);
    ctx.fillStyle = '#1e293b';
    rrect(ctx, 20, 18, S * 3 - 40, 120, 18);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 32, 108, S * 3 - 96, 26, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    for (let x = 42; x < S * 3 - 76; x += 18) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, 108, 9, 15);
    }
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 64, 146, 84, 24, 5);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    props['grand_piano'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 14, 22, S * 2 - 28, 54, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    const bars = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#8b5cf6'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = bars[i];
      rrect(ctx, 24 + i * 24, 28, 18, 42 - i * 3, 3);
      ctx.fill();
      strokeOutline(ctx, 1.6);
    }
    props['xylophone'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#334155';
    rrect(ctx, 43, 46, 10, 40, 3);
    ctx.fill();
    ctx.fillStyle = '#475569';
    rrect(ctx, 18, 16, 60, 36, 5);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 24, 22, 48, 24, 3);
    ctx.fill();
    props['music_stand'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 10, 10, S * 2 - 20, 76, 7);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#5c3c22';
    rrect(ctx, 18, 18, S * 2 - 36, 26, 3);
    ctx.fill();
    rrect(ctx, 18, 50, S * 2 - 36, 26, 3);
    ctx.fill();
    const bCols = ['#ef4444', '#3b82f6', '#facc15', '#22c55e', '#ec4899', '#8b5cf6', '#f97316'];
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = bCols[i];
      rrect(ctx, 22 + i * 21, 20, 16, 22, 2);
      ctx.fill();
      ctx.fillStyle = bCols[(i + 3) % 7];
      rrect(ctx, 22 + i * 21, 52, 16, 22, 2);
      ctx.fill();
    }
    props['bookshelf_tall'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    shadowEllipse(ctx, S * 1.5, 162, 114, 14);
    ctx.fillStyle = '#c48652';
    rrect(ctx, 18, 30, S * 3 - 36, S * 2 - 60, 10);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#e2b382';
    rrect(ctx, 28, 40, S * 3 - 56, S * 2 - 84, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 56, 62, 60, 44, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    ctx.fillStyle = '#dbeafe';
    rrect(ctx, 156, 68, 60, 44, 4);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['study_table'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 18, 30, S * 3 - 36, S * 2 - 60, 10);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 26, 38, S * 3 - 52, S * 2 - 76, 6);
    ctx.fill();
    ctx.fillStyle = '#93c5fd';
    rrect(ctx, 110, 38, 144, S * 2 - 76, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 36, 52, 54, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['infirmary_bed'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S * 2);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 18, 138, 60, 40, 6);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 43, 24, 10, 120, 3);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 26, 30, 40, 12, 4);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['height_scale'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 20, 10, 56, 76, 5);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(48, 28, 10, 0.2 * Math.PI, 1.8 * Math.PI);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1e293b';
    ctx.stroke();
    ctx.fillRect(34, 48, 10, 10);
    ctx.fillRect(52, 48, 10, 10);
    props['eye_chart'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 12, 20, S * 2 - 24, 62, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 64, 28, 64, 42, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(92, 36, 8, 26);
    ctx.fillRect(83, 45, 26, 8);
    props['first_aid_desk'] = c;
  }

  // ---- Home Interior Furniture (All Hand-Crafted Illustrated Objects!) ----
  {
    const [c, ctx] = makeHi(S * 3, S);
    ctx.fillStyle = '#f5ead6';
    rrect(ctx, 10, 16, S * 3 - 20, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#334155';
    rrect(ctx, 24, 26, 76, 48, 6);
    ctx.fill();
    ctx.fillStyle = '#e07a5f';
    ctx.beginPath();
    ctx.arc(52, 50, 14, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#d4a373';
    rrect(ctx, 120, 28, 130, 44, 5);
    ctx.fill();
    props['home_kitchen_counter'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#e2e8f0';
    rrect(ctx, 12, 18, S * 2 - 24, 64, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 28, 30, S * 2 - 56, 38, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#64748b';
    rrect(ctx, 90, 14, 12, 22, 4);
    ctx.fill();
    props['home_sink'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 44, 10, 104, 78, 10);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(46, 42);
    ctx.lineTo(146, 42);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    rrect(ctx, 130, 20, 6, 16, 2);
    ctx.fill();
    rrect(ctx, 130, 50, 6, 22, 2);
    ctx.fill();
    props['home_fridge'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 16, 12, S * 2 - 32, 74, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#dff3ff';
    rrect(ctx, 26, 22, 62, 54, 4);
    ctx.fill();
    rrect(ctx, 104, 22, 62, 54, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(57, 48, 14, 0, Math.PI * 2);
    ctx.arc(135, 48, 14, 0, Math.PI * 2);
    ctx.fill();
    props['home_cupboard'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    shadowEllipse(ctx, S * 1.5, 160, 110, 16);
    ctx.fillStyle = '#c48652';
    rrect(ctx, 32, 34, S * 3 - 64, S * 2 - 68, 14);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#e5b98a';
    rrect(ctx, 44, 46, S * 3 - 88, S * 2 - 92, 8);
    ctx.fill();
    for (const [px, py] of [[92, 78], [194, 78], [92, 114], [194, 114]]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.fill();
      strokeOutline(ctx, 1.5);
    }
    props['home_dining_table'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#eff6ff';
    rrect(ctx, 16, 16, S * 2 - 32, 68, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.ellipse(96, 54, 42, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['home_washbasin'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 48, 12, 96, 74, 10);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(96, 54, 22, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    props['home_washing_machine'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    ctx.fillStyle = '#e0f2fe';
    rrect(ctx, 16, 18, S * 3 - 32, S * 2 - 36, 18);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#7dd3fc';
    rrect(ctx, 32, 34, S * 3 - 64, S * 2 - 68, 12);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(210, 96, 12, 0, Math.PI * 2);
    ctx.fill();
    props['home_bathtub'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 28, 20, 40, 56, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#fde047';
    rrect(ctx, 38, 36, 20, 24, 3);
    ctx.fill();
    strokeOutline(ctx, 1.6);
    props['home_light_switch'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#9c6644';
    ctx.beginPath();
    ctx.arc(48, 48, 28, 0, Math.PI * 2);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#fffdf5';
    ctx.beginPath();
    ctx.arc(48, 48, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(48, 48);
    ctx.lineTo(48, 34);
    ctx.moveTo(48, 48);
    ctx.lineTo(60, 48);
    ctx.stroke();
    props['home_wall_clock'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#f8fafc';
    rrect(ctx, 28, 22, 40, 52, 6);
    ctx.fill();
    strokeOutline(ctx, 2.2);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(38, 34, 6, 10);
    ctx.fillRect(52, 34, 6, 10);
    ctx.fillRect(38, 52, 6, 10);
    ctx.fillRect(52, 52, 6, 10);
    props['home_outlet'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S);
    shadowEllipse(ctx, S * 1.5, 84, 126, 8);
    ctx.fillStyle = '#e07a5f';
    rrect(ctx, 16, 18, S * 3 - 32, 62, 12);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#f4a288';
    rrect(ctx, 36, 40, S * 3 - 72, 34, 8);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['home_sofa'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#9c683e';
    rrect(ctx, 14, 12, S * 2 - 28, 72, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#bae6fd';
    rrect(ctx, 24, 22, S * 2 - 48, 52, 4);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(S, 22);
    ctx.lineTo(S, 74);
    ctx.stroke();
    props['home_window_spot'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S * 2);
    ctx.fillStyle = '#c48652';
    rrect(ctx, 16, 16, 64, 160, 8);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.fillStyle = '#8b5a33';
    rrect(ctx, 24, 28, 48, 136, 4);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(62, 96, 5, 0, Math.PI * 2);
    ctx.fill();
    props['home_cleaning_closet'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S * 2);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 16, 18, 64, 156, 8);
    ctx.fill();
    strokeOutline(ctx, 2.4);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 28, 34, 40, 32, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#ef4444';
    rrect(ctx, 28, 78, 40, 24, 5);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['home_shoe_shelf'] = c;
  }
  {
    const [c, ctx] = makeHi(S, S);
    ctx.fillStyle = '#3b82f6';
    rrect(ctx, 20, 44, 24, 34, 8);
    ctx.fill();
    strokeOutline(ctx, 2);
    rrect(ctx, 52, 44, 24, 34, 8);
    ctx.fill();
    strokeOutline(ctx, 2);
    props['home_genkan_shoes'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 3, S * 2);
    shadowEllipse(ctx, S * 1.5, 168, 120, 12);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 20, 20, S * 3 - 40, S * 2 - 42, 10);
    ctx.fill();
    strokeOutline(ctx, 2.6);
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 32, 32, S * 3 - 64, S * 2 - 66, 6);
    ctx.fill();
    ctx.fillStyle = '#fb7185';
    rrect(ctx, 32, 82, S * 3 - 64, S * 2 - 116, 6);
    ctx.fill();
    strokeOutline(ctx, 2);
    ctx.fillStyle = '#fef3c7';
    rrect(ctx, 64, 42, 64, 30, 8);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    rrect(ctx, 160, 42, 64, 30, 8);
    ctx.fill();
    strokeOutline(ctx, 1.8);
    props['home_bed'] = c;
  }
  {
    const [c, ctx] = makeHi(S * 2, S);
    ctx.fillStyle = '#b98350';
    rrect(ctx, 16, 12, S * 2 - 32, 74, 8);
    ctx.fill();
    strokeOutline(ctx, 2.5);
    ctx.strokeStyle = '#7a4b2a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(S, 14);
    ctx.lineTo(S, 84);
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(S - 10, 48, 4, 0, Math.PI * 2);
    ctx.arc(S + 10, 48, 4, 0, Math.PI * 2);
    ctx.fill();
    props['home_closet'] = c;
  }

  // ---- Smooth Illustrated Townspeople NPCs ----
  props['npc_baker'] = drawIllustratedNpc('#6b3e26', '#ffffff', '#e87846', '#ffffff', '#5b4636');
  props['npc_station'] = drawIllustratedNpc('#2c313d', '#1e3a5f', '#2c5d8f', '#facc15', '#1e293b');
  props['npc_police'] = drawIllustratedNpc('#222831', '#1e3a5f', '#284a7e', '#f6ad55', '#1e293b');
  props['npc_firefighter'] = drawIllustratedNpc('#332924', '#dc2626', '#ef4444', '#facc15', '#334155');
  props['npc_librarian'] = drawIllustratedNpc('#5c3d2e', null, '#8c6248', '#f5ebd8', '#4a3a30');
  props['npc_teacher'] = drawIllustratedNpc('#3b2f2f', null, '#3f7d58', '#fff8e7', '#374151');
  props['npc_kid'] = drawIllustratedNpc('#7a4420', '#f59e0b', '#fb923c', '#fef3c7', '#3b82f6');
  props['npc_shopper'] = drawIllustratedNpc('#6e473b', null, '#d96e8c', '#ffe4ec', '#4b5563');
  props['npc_elder'] = drawIllustratedNpc('#cbd5e1', '#8b5a33', '#528065', '#e2f0e6', '#475569');
  props['npc_nurse'] = drawIllustratedNpc('#5c3d2e', null, '#ffffff', '#f472b6', '#f8fafc');
  props['npc_music'] = drawIllustratedNpc('#3b2f2f', null, '#7c3aed', '#fde68a', '#334155');
  props['npc_student1'] = drawIllustratedNpc('#4a3525', null, '#38bdf8', '#ffffff', '#1e3a8a');
  props['npc_student2'] = drawIllustratedNpc('#6b3e26', null, '#fb7185', '#fef3c7', '#475569');
  props['npc_gardener'] = drawIllustratedNpc('#5c4033', '#eab308', '#16a34a', '#fef08a', '#4b5563');
  props['npc_veggie'] = drawIllustratedNpc('#2c313d', '#16a34a', '#22c55e', '#ffffff', '#374151');
}

import type { MechanismDiagramId } from '../types';
import { furiHtml } from './furigana';

export interface DiagramMeta {
  title: string;
  caption: string;
}

export const DIAGRAM_META: Record<MechanismDiagramId, DiagramMeta> = {
  manhole_sewer: {
    title: '動くしくみ図：マンホールの下の下水道',
    caption: 'まるい ふたは どの向きでも 落ちないよ！ 地下の管を通って 水をきれいにして 川へ 返すんだ。',
  },
  rain_drain: {
    title: '動くしくみ図：側溝と雨水ますの働き',
    caption: '道路の 傾きから 側溝・雨水ますへ 流れ、ゴミや砂を ためてから 排水管で 川へ 流すよ！',
  },
  electricity_grid: {
    title: '動くしくみ図：発電所から おうちへの電気',
    caption: '発電所の 電気を 電線で 運び、電柱の「変圧器」で 100Vに 下げて おうちに とどけるよ！',
  },
  water_supply: {
    title: '動くしくみ図：水道メーターと 水の旅',
    caption: '浄水場できれいに した水が 水道管を通って メーターの羽根を 回し、蛇口から 出るよ！',
  },
  traffic_signal: {
    title: '動くしくみ図：押しボタンと音響式信号機',
    caption: 'ボタンを押すと 車が 停止線で 止まり、青信号と「ピヨピヨ・カッコー」の音で 安全を 知らせるよ！',
  },
  curve_mirror_reflect: {
    title: '動くしくみ図：カーブミラーと反射材の光',
    caption: '曲がり角の見えない車も 鏡の反射で 見つけられ、反射材は 車のライトを まっすぐ 返すよ！',
  },
  tactile_braille: {
    title: '動くしくみ図：点字ブロックの 2つのサイン',
    caption: '線状ブロックは「まっすぐ すすめ」、点状ブロックは「とまれ・ちゅうい」を 足や 白杖に 伝えるよ！',
  },
  rainbow_prism: {
    title: '動くしくみ図：雨つぶと 光でできる虹',
    caption: '太陽の白い光が 空の 水滴の中で 曲がり（屈折）・はね返って（反射）、7色の 虹に わかれるよ！',
  },
  fridge_cooling: {
    title: '動くしくみ図：冷たい空気と 結露のひみつ',
    caption: '冷気は 下へ 下りるから ドアを開けると 逃げやすいよ！ あたたかい水蒸気が 冷えると 水滴になるんだ。',
  },
  evacuation_diff: {
    title: '動くしくみ図：避難場所と 避難所のちがい',
    caption: 'まず 火事や津波から すぐ逃げるのが「避難場所（広場など）」、しばらく生活するのが「避難所（学校など）」だよ！',
  },
  plant_dandelion: {
    title: '動くしくみ図：たんぽぽの 綿毛の旅',
    caption: '綿毛が パラシュートのように 風をつかまえて、遠くの 新しい場所まで 種を 運ぶよ！',
  },
  pinecone_humidity: {
    title: '動くしくみ図：松ぼっくりと 湿度のへんか',
    caption: '晴れて 乾燥すると カサが開いて 種を飛ばし、雨が降りそうな 湿気があると カサを閉じるよ！',
  },
  frog_lifecycle: {
    title: '動くしくみ図：カエルの成長（卵→カエル）',
    caption: 'たまご → おたまじゃくし → 後ろ足・前足がはえる → しっぽが 短くなって 大人カエルに 変身するよ！',
  },
  fish_gills: {
    title: '動くしくみ図：魚の「えら呼吸」',
    caption: '口から 水をすいこんで、赤い「えら」で 水のなかの 酸素を とりこみ、えらぶたから 出しているよ！',
  },
  water_evaporation: {
    title: '動くしくみ図：水たまりが 雲になるまで',
    caption: '太陽で あたためられた 水が 水蒸気になって 空へのぼり、冷えて 雲になり、また 雨で 降ってくるよ！',
  },
  thermos_vacuum: {
    title: '動くしくみ図：魔法瓶・水筒の 真空だんねつ',
    caption: '二重のかべの あいだを「真空（空気なし）」にして 熱のつたわりを 止めるから、温かさも 冷たさも 長持ち！',
  },
};

export const DIAGRAM_MAP_BY_DISCOVERY: Record<string, MechanismDiagramId> = {
  town_manhole: 'manhole_sewer',
  town_rain_drain: 'rain_drain',
  equip_gutter: 'rain_drain',
  equip_storm_grate: 'rain_drain',
  town_utility_pole: 'electricity_grid',
  equip_transformer: 'electricity_grid',
  equip_water_meter: 'water_supply',
  home_sink: 'water_supply',
  traffic_signal: 'traffic_signal',
  town_crosswalk_button: 'traffic_signal',
  equip_acoustic_signal: 'traffic_signal',
  equip_stop_line: 'traffic_signal',
  curve_mirror: 'curve_mirror_reflect',
  equip_road_reflector: 'curve_mirror_reflect',
  tactile_paving: 'tactile_braille',
  town_braille_guide: 'tactile_braille',
  wonders_rainbow: 'rainbow_prism',
  home_fridge: 'fridge_cooling',
  home_window: 'fridge_cooling',
  nature_morning_dew: 'fridge_cooling',
  town_disaster_board: 'evacuation_diff',
  equip_evac_sign: 'evacuation_diff',
  park_dandelion: 'plant_dandelion',
  forest_pinecone: 'pinecone_humidity',
  river_frog: 'frog_lifecycle',
  nature_frog_eggs: 'frog_lifecycle',
  school_medaka: 'fish_gills',
  river_sweetfish: 'fish_gills',
  wonders_puddle: 'water_evaporation',
  wonders_clouds: 'water_evaporation',
  home_thermos: 'thermos_vacuum',
};

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#463325'): void {
  ctx.font = 'bold 11px "Varela Round", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function renderDiagramFrame(ctx: CanvasRenderingContext2D, w: number, h: number, id: MechanismDiagramId, t: number): void {
  ctx.clearRect(0, 0, w, h);

  switch (id) {
    case 'manhole_sewer': {
      // Sky & Road top, underground brown soil & sewer pipe below
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 48, w, 16);
      ctx.fillStyle = '#8b5e3c';
      ctx.fillRect(0, 64, w, h - 64);

      // House on left
      drawRoundedBox(ctx, 20, 18, 46, 30, 4, '#fff4e3', '#5c4332');
      ctx.fillStyle = '#e05a47';
      ctx.beginPath();
      ctx.moveTo(14, 20);
      ctx.lineTo(43, 6);
      ctx.lineTo(72, 20);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5c4332';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Manhole cover & vertical shaft
      const lift = Math.sin(t * 2) > 0.7 ? -6 : 0;
      ctx.fillStyle = '#475569';
      ctx.fillRect(140, 56, 36, 52);
      drawRoundedBox(ctx, 136, 46 + lift, 44, 8, 3, '#334155', '#1e293b');
      drawLabel(ctx, '丸いふた(落ちない!)', 158, 36, '#1e293b');

      // Underground sewer pipe
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(36, 98, 250, 26);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(36, 98, 250, 26);
      // House drain pipe
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(40, 48, 12, 52);

      // Flowing water droplets
      for (let i = 0; i < 6; i++) {
        const px = 46 + ((t * 58 + i * 42) % 235);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(px, 111 + Math.sin(t * 4 + i) * 2, 7, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Treatment plant on right
      drawRoundedBox(ctx, 286, 56, 78, 72, 8, '#e6f7ea', '#15803d');
      drawLabel(ctx, '水再生センター', 325, 84, '#15803d');
      drawLabel(ctx, 'きれいに✨', 325, 104, '#0284c7');
      drawLabel(ctx, 'おうち', 43, 144, '#fff8e7');
      drawLabel(ctx, '地下の下水道管', 162, 144, '#fff8e7');
      break;
    }

    case 'rain_drain': {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, w, 62);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 56, w, 14);
      ctx.fillStyle = '#8b5e3c';
      ctx.fillRect(0, 70, w, h - 70);

      // Rain cloud & falling drops
      drawRoundedBox(ctx, 22, 8, 90, 22, 11, '#94a3b8');
      for (let i = 0; i < 6; i++) {
        const rx = 30 + i * 14;
        const ry = 32 + ((t * 48 + i * 11) % 24);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Tilted road arrow
      drawLabel(ctx, 'あめ → 側溝・雨水ますへ', 105, 50, '#1e293b');

      // Storm drain box with mud trap (泥だめ)
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(150, 62, 48, 76);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(150, 62, 48, 76);
      // Grate bars
      for (let x = 154; x < 194; x += 8) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(x, 56, 4, 8);
      }
      // Mud at bottom
      ctx.fillStyle = '#78350f';
      ctx.fillRect(152, 122, 44, 14);
      drawLabel(ctx, 'どろだめ', 174, 150, '#fff8e7');

      // Outflow pipe to river
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(198, 92, 92, 18);
      for (let i = 0; i < 4; i++) {
        const fx = 204 + ((t * 50 + i * 24) % 82);
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(fx, 101, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // River
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(290, 70, 90, 86);
      drawLabel(ctx, '川へ流すよ', 335, 114, '#ffffff');
      break;
    }

    case 'electricity_grid': {
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(0, 124, w, 32);

      // Power plant
      drawRoundedBox(ctx, 14, 58, 66, 68, 6, '#fed7aa', '#9a3412');
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(24, 34, 14, 24);
      ctx.fillRect(46, 40, 14, 18);
      drawLabel(ctx, '発電所', 47, 94, '#7c2d12');
      drawLabel(ctx, '6,600V+', 47, 112, '#9a3412');

      // Utility pole + bucket transformer
      ctx.fillStyle = '#64748b';
      ctx.fillRect(184, 30, 12, 96);
      ctx.fillRect(164, 42, 52, 6);
      drawRoundedBox(ctx, 174, 54, 32, 26, 4, '#475569', '#1e293b');
      drawLabel(ctx, '変圧器', 190, 71, '#fef08a');
      drawLabel(ctx, '100Vにさげる', 190, 142, '#1e293b');

      // Wires
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(60, 46);
      ctx.quadraticCurveTo(122, 62, 176, 45);
      ctx.moveTo(204, 62);
      ctx.quadraticCurveTo(252, 76, 298, 66);
      ctx.stroke();

      // House & blinking bulb
      drawRoundedBox(ctx, 294, 62, 70, 64, 6, '#fff7ed', '#5c4332');
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(286, 64);
      ctx.lineTo(329, 36);
      ctx.lineTo(372, 64);
      ctx.closePath();
      ctx.fill();
      const glow = 0.55 + 0.45 * Math.sin(t * 4);
      ctx.fillStyle = `rgba(250, 204, 21, ${glow})`;
      ctx.beginPath();
      ctx.arc(329, 92, 14, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(ctx, 'おうち 💡', 329, 96, '#713f12');

      // Electric pulses along wire
      const p1 = (t * 0.7) % 1;
      const p2 = (t * 0.7 + 0.5) % 1;
      for (const p of [p1, p2]) {
        const ex = 60 + p * 116;
        const ey = (1 - p) * (1 - p) * 46 + 2 * (1 - p) * p * 62 + p * p * 45;
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      const p3 = (t * 0.85) % 1;
      const hx = 204 + p3 * 94;
      const hy = (1 - p3) * (1 - p3) * 62 + 2 * (1 - p3) * p3 * 76 + p3 * p3 * 66;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'water_supply': {
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(0, 0, w, h);
      // Purification plant
      drawRoundedBox(ctx, 14, 34, 86, 62, 8, '#dbeafe', '#1d4ed8');
      drawLabel(ctx, '浄水場', 57, 62, '#1e3a8a');
      drawLabel(ctx, '水をきれいに', 57, 80, '#2563eb');

      // Pipe
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(100, 74, 190, 18);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.strokeRect(100, 74, 190, 18);

      // Water meter with spinning impeller
      drawRoundedBox(ctx, 162, 52, 56, 60, 10, '#e0f2fe', '#0369a1');
      ctx.save();
      ctx.translate(190, 82);
      ctx.rotate(t * 4.5);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      for (let a = 0; a < 4; a++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(13, 0);
        ctx.stroke();
      }
      ctx.restore();
      drawLabel(ctx, '水道メーター', 190, 42, '#0369a1');
      drawLabel(ctx, '羽根が回って量る', 190, 132, '#0369a1');

      // Faucet on right
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(290, 62, 46, 16);
      ctx.fillRect(322, 62, 16, 30);
      for (let i = 0; i < 4; i++) {
        const wy = 96 + ((t * 48 + i * 12) % 44);
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.arc(330, wy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, 'じゃぐち', 330, 148, '#0369a1');

      // Flow dots inside pipe
      for (let i = 0; i < 5; i++) {
        const x = 108 + ((t * 60 + i * 38) % 175);
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(x, 83, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'traffic_signal': {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 108, w, 48);
      // Stop line & crosswalk
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(108, 112, 8, 40);
      for (let y = 114; y < 152; y += 10) {
        ctx.fillRect(220, y, 54, 6);
      }
      drawLabel(ctx, '停止線', 112, 102, '#1e293b');

      // Traffic signal cycle (0..4s)
      const phase = t % 4;
      const isCarRed = phase > 1.4;
      drawRoundedBox(ctx, 146, 18, 86, 32, 10, '#334155');
      const colors = ['#22c55e', '#facc15', '#ef4444'];
      const activeIdx = phase < 0.8 ? 0 : phase < 1.4 ? 1 : 2;
      colors.forEach((col, idx) => {
        ctx.fillStyle = idx === activeIdx ? col : '#1e293b';
        ctx.beginPath();
        ctx.arc(166 + idx * 23, 34, 8, 0, Math.PI * 2);
        ctx.fill();
      });

      // Pedestrian acoustic signal pole
      ctx.fillStyle = '#475569';
      ctx.fillRect(298, 22, 8, 92);
      drawRoundedBox(ctx, 286, 20, 32, 34, 6, '#1e293b');
      ctx.fillStyle = isCarRed ? '#22c55e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(302, 37, 8, 0, Math.PI * 2);
      ctx.fill();

      // Push button
      drawRoundedBox(ctx, 292, 72, 20, 22, 4, '#facc15', '#92400e');
      drawLabel(ctx, 'ボタン', 338, 86, '#78350f');

      // Sound waves when green
      if (isCarRed) {
        const pulse = (t * 2) % 1;
        ctx.strokeStyle = `rgba(34, 197, 94, ${1 - pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(302, 32, 14 + pulse * 18, -0.7, 0.7);
        ctx.stroke();
        drawLabel(ctx, '♪ ピヨピヨ！', 340, 24, '#15803d');
      }

      // Car stopping behind stop line
      const carX = isCarRed ? 54 : Math.min(54, 10 + phase * 32);
      drawRoundedBox(ctx, carX, 118, 44, 22, 6, '#f97316', '#5c4332');
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(carX + 10, 141, 5, 0, Math.PI * 2);
      ctx.arc(carX + 34, 141, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'curve_mirror_reflect': {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      // L-shaped blind corner wall
      drawRoundedBox(ctx, 20, 68, 130, 82, 6, '#cbd5e1', '#64748b');
      drawLabel(ctx, 'かべ（見えない角）', 85, 112, '#334155');

      // Curve mirror in top corner
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(210, 38, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(210, 38, 17, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(ctx, 'カーブミラー', 210, 14, '#c2410c');

      // Light ray reflecting from hidden car -> mirror -> walker
      const pulse = (t * 0.9) % 1;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(110, 44);
      ctx.lineTo(205, 42);
      ctx.lineTo(212, 126);
      ctx.stroke();
      ctx.setLineDash([]);

      // Moving light dot
      const lx = pulse < 0.5 ? 110 + (pulse * 2) * 95 : 205 + ((pulse - 0.5) * 2) * 7;
      const ly = pulse < 0.5 ? 44 - (pulse * 2) * 2 : 42 + ((pulse - 0.5) * 2) * 84;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(lx, ly, 5, 0, Math.PI * 2);
      ctx.fill();

      drawRoundedBox(ctx, 64, 28, 44, 22, 5, '#ef4444');
      drawLabel(ctx, 'くるま', 86, 43, '#fff');
      drawRoundedBox(ctx, 194, 122, 34, 22, 8, '#38bdf8');
      drawLabel(ctx, 'あなた', 211, 137, '#0c4a6e');

      // Reflector mini-box on right
      drawRoundedBox(ctx, 266, 26, 100, 114, 10, '#1e293b');
      drawLabel(ctx, '夜の反射材', 316, 44, '#f8fafc');
      drawRoundedBox(ctx, 336, 74, 16, 28, 4, '#ffffff', '#facc15');
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(278, 86);
      ctx.lineTo(334, 86);
      ctx.moveTo(334, 92);
      ctx.lineTo(278, 92);
      ctx.stroke();
      drawLabel(ctx, '光がまっすぐ戻る!', 316, 126, '#fde047');
      break;
    }

    case 'tactile_braille': {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, w, h);
      // Linear guide block (left)
      drawRoundedBox(ctx, 26, 36, 132, 84, 8, '#facc15', '#a16207');
      for (let y = 48; y <= 108; y += 20) {
        drawRoundedBox(ctx, 38, y, 108, 8, 4, '#fde047', '#ca8a04');
      }
      drawLabel(ctx, '線状ブロック', 92, 24, '#854d0e');
      drawLabel(ctx, 'まっすぐ すすめ →', 92, 140, '#854d0e');

      // Dotted warning block (right)
      drawRoundedBox(ctx, 218, 36, 132, 84, 8, '#facc15', '#a16207');
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle = '#ca8a04';
          ctx.beginPath();
          ctx.arc(240 + c * 29, 53 + r * 25, 7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      drawLabel(ctx, '点状ブロック', 284, 24, '#854d0e');
      drawLabel(ctx, 'とまれ・ちゅうい！', 284, 140, '#b91c1c');

      // Animated white cane tip tapping
      const cx = 60 + ((t * 50) % 240);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 22, 10);
      ctx.lineTo(cx, 78);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, 78, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'rainbow_prism': {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, w, h);
      // Sun
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(40, 36, 20, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(ctx, '太陽の光', 46, 72, '#9a3412');

      // Water droplet
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(190, 74, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawLabel(ctx, '空気中の 水滴', 190, 134, '#0369a1');

      // Incoming white beam
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(60, 44);
      ctx.lineTo(154, 58);
      ctx.stroke();

      // Refracted & reflected rainbow rays inside/out
      const rainbow = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#6366f1', '#a855f7'];
      const pulse = (Math.sin(t * 3) + 1) * 0.5;
      rainbow.forEach((col, i) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5 + pulse * 0.6;
        ctx.beginPath();
        ctx.moveTo(154, 58);
        ctx.lineTo(226, 62 + i * 3);
        ctx.lineTo(164, 92 + i * 2);
        ctx.lineTo(352, 60 + i * 11);
        ctx.stroke();
      });
      drawLabel(ctx, '7色に わかれるよ🌈', 320, 44, '#7c3aed');
      break;
    }

    case 'fridge_cooling': {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      // Fridge box
      drawRoundedBox(ctx, 26, 18, 96, 122, 8, '#e0f2fe', '#0284c7');
      drawLabel(ctx, '冷蔵庫(中)', 74, 36, '#0369a1');
      // Open door
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(122, 22, 16, 114);
      // Cold air sinking out
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.7 + i * 0.25) % 1;
        const ax = 110 + p * 66;
        const ay = 46 + p * p * 84;
        ctx.fillStyle = `rgba(14, 165, 233, ${1 - p * 0.4})`;
        ctx.beginPath();
        ctx.arc(ax, ay, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, '冷気は下へ逃げる!', 170, 146, '#0284c7');

      // Window condensation on right
      drawRoundedBox(ctx, 230, 18, 132, 122, 8, '#e2e8f0', '#475569');
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(240, 28, 112, 82);
      drawLabel(ctx, '冷たい窓ガラス', 296, 22, '#1e293b');
      for (let i = 0; i < 5; i++) {
        const dy = 42 + ((t * 18 + i * 15) % 60);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(254 + i * 21, dy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, '水蒸気が水滴に(結露)', 296, 130, '#0369a1');
      break;
    }

    case 'evacuation_diff': {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(0, 0, w, h);
      // Step 1: Immediate safety spot (避難場所)
      drawRoundedBox(ctx, 16, 26, 152, 112, 12, '#dcfce7', '#16a34a');
      drawLabel(ctx, '① 避難場所（ひなんばしょ）', 92, 46, '#15803d');
      drawLabel(ctx, '🏞️ 公園・広場', 92, 74, '#166534');
      drawLabel(ctx, 'きけんから すぐ逃げる！', 92, 102, '#1e293b');

      // Arrow
      const ax = 176 + Math.sin(t * 4) * 4;
      drawLabel(ctx, '➡', ax + 14, 84, '#ea580c');

      // Step 2: Shelter (避難所)
      drawRoundedBox(ctx, 212, 26, 152, 112, 12, '#dbeafe', '#2563eb');
      drawLabel(ctx, '② 避難所（ひなんじょ）', 288, 46, '#1d4ed8');
      drawLabel(ctx, '🏫 学校・公民館', 288, 74, '#1e40af');
      drawLabel(ctx, 'おちついたら しばらく過ごす', 288, 102, '#1e293b');
      break;
    }

    case 'plant_dandelion': {
      ctx.fillStyle = '#f0fdf4';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#86efac';
      ctx.fillRect(0, 124, w, 32);
      // Dandelion stalk
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(64, 128);
      ctx.lineTo(64, 68);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(64, 62, 18, 0, Math.PI * 2);
      ctx.fill();

      // Wind lines + flying parachute seeds
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.45 + i * 0.25) % 1;
        const sx = 82 + p * 255;
        const sy = 56 + Math.sin(p * 6 + i) * 14 + p * 56;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy + 10);
        ctx.moveTo(sx - 6, sy - 4);
        ctx.lineTo(sx, sy);
        ctx.lineTo(sx + 6, sy - 4);
        ctx.stroke();
        ctx.fillStyle = '#78350f';
        ctx.beginPath();
        ctx.arc(sx, sy + 11, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, '風に乗って 遠くへ たねを 運ぶよ！', 210, 26, '#15803d');
      break;
    }

    case 'pinecone_humidity': {
      ctx.fillStyle = '#fefce8';
      ctx.fillRect(0, 0, w, h);
      const isDry = Math.sin(t * 1.4) > 0;
      // Left: Sunny & Open
      drawRoundedBox(ctx, 20, 20, 158, 120, 10, '#fff7ed', isDry ? '#f59e0b' : '#e2e8f0');
      drawLabel(ctx, '☀️ 晴れ・かんそう', 99, 40, '#b45309');
      // Open pinecone scales
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.ellipse(99 - 14, 60 + r * 14, 16, 5, -0.4, 0, Math.PI * 2);
        ctx.ellipse(99 + 14, 60 + r * 14, 16, 5, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, 'カサが開いて 種を飛ばす', 99, 128, '#78350f');

      // Right: Rainy & Closed
      drawRoundedBox(ctx, 202, 20, 158, 120, 10, '#eff6ff', !isDry ? '#3b82f6' : '#e2e8f0');
      drawLabel(ctx, '☔ 雨・しっけが高い', 281, 40, '#1d4ed8');
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(281, 82, 16, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(ctx, 'カサを閉じて 種をまもる', 281, 128, '#1e3a8a');
      break;
    }

    case 'frog_lifecycle': {
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(0, 0, w, h);
      const step = Math.floor(t * 0.9) % 4;
      const stages = ['① たまご', '② おたまじゃくし', '③ 足がはえる', '④ カエルに変身'];
      stages.forEach((label, i) => {
        const bx = 14 + i * 90;
        drawRoundedBox(ctx, bx, 28, 82, 98, 10, i === step ? '#dcfce7' : '#ffffff', i === step ? '#16a34a' : '#cbd5e1');
        drawLabel(ctx, label, bx + 41, 114, '#1e293b');
      });
      // Icons per stage
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(46, 66, 8, 0, Math.PI * 2);
      ctx.arc(62, 72, 8, 0, Math.PI * 2);
      ctx.fill();
      // Tadpole
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(140, 68, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(150, 66, 14, 3);
      // Tadpole with legs
      ctx.beginPath();
      ctx.ellipse(230, 68, 10, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(240, 67, 10, 3);
      ctx.fillRect(232, 74, 4, 9);
      // Frog
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(325, 70, 14, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(319, 60, 4, 0, Math.PI * 2);
      ctx.arc(331, 60, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'fish_gills': {
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(0, 0, w, h);
      // Fish body
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.ellipse(190, 78, 82, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(270, 78);
      ctx.lineTo(310, 52);
      ctx.lineTo(310, 104);
      ctx.closePath();
      ctx.fill();
      // Eye
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(134, 68, 5, 0, Math.PI * 2);
      ctx.fill();
      // Gills pulsing red
      const gOpen = 3 + Math.sin(t * 4) * 2.5;
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(158, 78, 16, -0.7, 0.7);
      ctx.stroke();
      ctx.strokeStyle = '#9a3412';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(162 + gOpen, 78, 18, -0.8, 0.8);
      ctx.stroke();

      // Water + O2 bubbles entering mouth & exiting gill
      for (let i = 0; i < 3; i++) {
        const x = 66 + ((t * 40 + i * 16) % 44);
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(x, 78, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, '口から水＋酸素 →', 72, 54, '#0369a1');
      drawLabel(ctx, 'えらで酸素を吸収！', 196, 26, '#b91c1c');
      drawLabel(ctx, 'えらぶたから水が出る', 238, 134, '#0369a1');
      break;
    }

    case 'water_evaporation': {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, 0, w, h);
      // Sun
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(48, 36, 18, 0, Math.PI * 2);
      ctx.fill();
      // Puddle shrinking/pulsing
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.ellipse(98, 132, 64, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      drawLabel(ctx, '水たまり', 98, 136, '#ffffff');
      // Rising vapor
      for (let i = 0; i < 4; i++) {
        const vy = 114 - ((t * 36 + i * 20) % 72);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(74 + i * 16, vy, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawLabel(ctx, '↑ 水蒸気になって上へ', 112, 82, '#0369a1');

      // Cloud on right + rain
      drawRoundedBox(ctx, 232, 22, 118, 34, 17, '#ffffff', '#94a3b8');
      drawLabel(ctx, '冷えて 雲に！☁️', 291, 44, '#334155');
      for (let i = 0; i < 5; i++) {
        const ry = 60 + ((t * 50 + i * 16) % 72);
        ctx.fillStyle = '#0284c7';
        ctx.beginPath();
        ctx.arc(248 + i * 21, ry, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawLabel(ctx, '雨になって 地面へ', 291, 144, '#0284c7');
      break;
    }

    case 'thermos_vacuum': {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(0, 0, w, h);
      // Outer shell
      drawRoundedBox(ctx, 118, 22, 144, 114, 16, '#94a3b8', '#475569');
      // Vacuum gap
      drawRoundedBox(ctx, 132, 34, 116, 90, 12, '#f8fafc', '#64748b');
      // Inner hot/cold liquid
      drawRoundedBox(ctx, 146, 44, 88, 70, 8, '#fb923c', '#c2410c');
      drawLabel(ctx, 'あたたかい飲み物', 190, 82, '#ffffff');
      drawLabel(ctx, '真空のすきま（熱を通さない!）', 190, 14, '#334155');

      // Heat arrows bouncing back!
      const bounce = Math.abs(Math.sin(t * 3.5)) * 14;
      ctx.fillStyle = '#ef4444';
      drawLabel(ctx, '熱 ⛔', 92 + bounce * 0.4, 82, '#dc2626');
      drawLabel(ctx, '⛔ 熱', 288 - bounce * 0.4, 82, '#dc2626');
      drawLabel(ctx, '二重の壁のあいだが 真空だから 冷めにくい！', 190, 148, '#9a3412');
      break;
    }
  }
}

export function mountMechanismDiagram(containerEl: HTMLElement, diagramId: MechanismDiagramId): () => void {
  const meta = DIAGRAM_META[diagramId];
  containerEl.innerHTML = furiHtml(`
    <div class="mech-diagram-card">
      <div class="mech-diagram-head">🎬 ${meta.title}</div>
      <canvas class="mech-diagram-canvas" width="380" height="156"></canvas>
      <p class="mech-diagram-caption">${meta.caption}</p>
    </div>
  `);

  const canvas = containerEl.querySelector<HTMLCanvasElement>('.mech-diagram-canvas');
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let rafId = 0;
  let running = true;
  const start = performance.now();

  const tick = (now: number) => {
    if (!running) return;
    const t = (now - start) / 1000;
    renderDiagramFrame(ctx, canvas.width, canvas.height, diagramId, t);
    rafId = requestAnimationFrame(tick);
  };
  renderDiagramFrame(ctx, canvas.width, canvas.height, diagramId, 0);
  rafId = requestAnimationFrame(tick);

  return () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

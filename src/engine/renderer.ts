import { CHARACTERS } from '../data/characters';
import { isDiscoveryActiveNow } from '../data/discoveries';
import type {
  DiscoveryDef,
  DiscoveryRecord,
  MapId,
  PortalDef,
  SeasonKind,
  TownspersonDef,
  WeatherKind,
} from '../types';
import { TILE_SIZE, type TileKind, type TownMapData } from '../data/townMap';
import type { Camera } from './camera';
import { computePropDrawRect } from './propImages';
import type { PixelAssets } from './tileset';

export interface CharacterRenderState {
  id: keyof typeof CHARACTERS;
  x: number;
  y: number;
  facing: 'left' | 'right';
  moving: boolean;
  walkPhase: number;
  isPlayer: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface SpeechBubbleState {
  speakerId: string;
  speakerName: string;
  speakerSub: string;
  color: string;
  text: string;
  x: number;
  y: number;
  timer: number;
}

export type NearbyTarget =
  | { kind: 'discovery'; discovery: DiscoveryDef; dist: number; isNew: boolean }
  | { kind: 'npc'; characterId: keyof typeof CHARACTERS; dist: number }
  | { kind: 'townsperson'; townsperson: TownspersonDef; dist: number }
  | { kind: 'portal'; portal: PortalDef; dist: number };

const SPRITE_TARGET_HEIGHT = 72;

const MEADOW_TILES = new Set<TileKind>(['grass', 'grass_flower', 'clover', 'forest_floor']);
const SOFT_PATH_TILES = new Set<TileKind>(['dirt_path', 'sand', 'school_ground', 'residential_road', 'stone_trim']);

function tileHash(tx: number, ty: number): number {
  let h = (tx * 374761393 + ty * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function drawTerrainEdgeTransitions(
  ctx: CanvasRenderingContext2D,
  map: TownMapData,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number,
  elapsedSec: number,
): void {
  const tileAt = (tx: number, ty: number): TileKind | null => {
    if (tx < 0 || tx >= map.cols || ty < 0 || ty >= map.rows) return null;
    return map.tiles[ty][tx];
  };

  for (let ty = startRow; ty <= endRow; ty++) {
    for (let tx = startCol; tx <= endCol; tx++) {
      const kind = map.tiles[ty][tx];
      const x = tx * TILE_SIZE;
      const y = ty * TILE_SIZE;

      // 1. Soft scalloped grass overhanging onto adjacent paths / sand / trim
      if (SOFT_PATH_TILES.has(kind)) {
        const drawGrassEdge = (side: 'n' | 's' | 'w' | 'e', ntx: number, nty: number) => {
          const neighbor = tileAt(ntx, nty);
          if (!neighbor || !MEADOW_TILES.has(neighbor)) return;
          const dark =
            neighbor === 'forest_floor' ||
            ((neighbor === 'clover' || neighbor === 'grass_flower') && ntx < 32 && nty < 24);
          ctx.fillStyle = dark ? '#639e52' : '#85cb67';
          ctx.strokeStyle = dark ? 'rgba(58, 104, 46, 0.38)' : 'rgba(84, 152, 60, 0.34)';
          ctx.lineWidth = 1.2;
          for (let i = 0; i < 4; i++) {
            const off = 6 + i * 12;
            const r = 4.5 + ((tx + ty + i) % 2) * 1.4;
            ctx.beginPath();
            if (side === 'n') ctx.arc(x + off, y, r, 0, Math.PI);
            else if (side === 's') ctx.arc(x + off, y + TILE_SIZE, r, Math.PI, Math.PI * 2);
            else if (side === 'w') ctx.arc(x, y + off, r, -Math.PI / 2, Math.PI / 2);
            else ctx.arc(x + TILE_SIZE, y + off, r, Math.PI / 2, Math.PI * 1.5);
            ctx.fill();
            ctx.stroke();
          }
        };
        drawGrassEdge('n', tx, ty - 1);
        drawGrassEdge('s', tx, ty + 1);
        drawGrassEdge('w', tx - 1, ty);
        drawGrassEdge('e', tx + 1, ty);
      }

      // 2. Warm stone curb bevel along stone_plaza / stone_trim edges next to grass or asphalt
      if (kind === 'stone_plaza' || kind === 'stone_trim') {
        const isSoft = (n: TileKind | null) =>
          n !== null && n !== 'stone_plaza' && n !== 'stone_trim' && n !== 'arcade_floor' && n !== 'water';
        ctx.fillStyle = 'rgba(130, 112, 92, 0.20)';
        if (isSoft(tileAt(tx, ty + 1))) ctx.fillRect(x, y + TILE_SIZE - 4, TILE_SIZE, 4);
        if (isSoft(tileAt(tx + 1, ty))) ctx.fillRect(x + TILE_SIZE - 3, y, 3, TILE_SIZE);
        ctx.fillStyle = 'rgba(255, 252, 244, 0.32)';
        if (isSoft(tileAt(tx, ty - 1))) ctx.fillRect(x, y, TILE_SIZE, 3);
      }

      // 3. Gentle riverbank shading & shimmering shoreline foam on water edges
      if (kind === 'water') {
        const wave = Math.sin(elapsedSec * 2.2 + tx * 0.7 + ty * 0.5) * 1.4;
        const nTop = tileAt(tx, ty - 1);
        const nBot = tileAt(tx, ty + 1);
        const nLeft = tileAt(tx - 1, ty);
        const nRight = tileAt(tx + 1, ty);

        if (nTop && nTop !== 'water' && nTop !== 'bridge') {
          ctx.fillStyle = 'rgba(42, 96, 128, 0.24)';
          ctx.fillRect(x, y, TILE_SIZE, 7);
          ctx.strokeStyle = 'rgba(235, 251, 255, 0.72)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 3, y + 6 + wave);
          ctx.quadraticCurveTo(x + 24, y + 4 - wave, x + TILE_SIZE - 3, y + 6 + wave);
          ctx.stroke();
        }
        if (nBot && nBot !== 'water' && nBot !== 'bridge') {
          ctx.strokeStyle = 'rgba(235, 251, 255, 0.65)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + 3, y + TILE_SIZE - 5 - wave);
          ctx.quadraticCurveTo(x + 24, y + TILE_SIZE - 7 + wave, x + TILE_SIZE - 3, y + TILE_SIZE - 5 - wave);
          ctx.stroke();
        }
        if (nLeft && nLeft !== 'water' && nLeft !== 'bridge') {
          ctx.fillStyle = 'rgba(42, 96, 128, 0.18)';
          ctx.fillRect(x, y, 5, TILE_SIZE);
        }
        if (nRight && nRight !== 'water' && nRight !== 'bridge') {
          ctx.fillStyle = 'rgba(42, 96, 128, 0.18)';
          ctx.fillRect(x + TILE_SIZE - 5, y, 5, TILE_SIZE);
        }
      }
    }
  }
}

const SCHOOL_ROOM_LABELS = [
  { label: '1・2ねんせいの きょうしつ', tx: 6.5, ty: 1.5 },
  { label: 'りかしつ・せいかつかしつ', tx: 17.5, ty: 1.5 },
  { label: 'おんがくしつ', tx: 28.5, ty: 1.5 },
  { label: 'としょコーナー', tx: 7.5, ty: 15.5 },
  { label: 'しょうこうぐち（でいりぐち）', tx: 17.5, ty: 15.5 },
  { label: 'ほけんしつ', tx: 27.5, ty: 15.5 },
];

const HOME_ROOM_LABELS = [
  { label: '🍲 だいどころ・ダイニング', tx: 8, ty: 1.5 },
  { label: '🛁 せんめんじょ・おふろ・せんたく', tx: 20.5, ty: 1.5 },
  { label: '🛋️ リビング・おそうじ', tx: 6, ty: 12.5 },
  { label: '🏠 げんかん（でいりぐち）', tx: 13.5, ty: 12.5 },
  { label: '🛏️ こどもべや・しんしつ', tx: 21, ty: 12.5 },
];

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  map: TownMapData,
  mapId: MapId,
  portals: PortalDef[],
  assets: PixelAssets,
  charImages: Record<string, HTMLImageElement>,
  characters: CharacterRenderState[],
  townspeople: TownspersonDef[],
  discoveries: DiscoveryDef[],
  discovered: Record<string, DiscoveryRecord>,
  nearby: NearbyTarget | null,
  particles: Particle[],
  speechBubble: SpeechBubbleState | null,
  elapsedSec: number,
  timeMinutes: number,
  propImages: Record<string, HTMLImageElement> = {},
  weather: WeatherKind = 'sunny',
  season: SeasonKind = 'spring',
  tapMarker: { x: number; y: number } | null = null,
): void {
  const startCol = Math.max(0, Math.floor(cam.x / TILE_SIZE) - 1);
  const endCol = Math.min(map.cols - 1, Math.ceil((cam.x + cam.viewW) / TILE_SIZE) + 1);
  const startRow = Math.max(0, Math.floor(cam.y / TILE_SIZE) - 1);
  const endRow = Math.min(map.rows - 1, Math.ceil((cam.y + cam.viewH) / TILE_SIZE) + 1);

  if (mapId === 'school_inside' || mapId === 'home_inside') {
    ctx.fillStyle = mapId === 'home_inside' ? '#3d352e' : '#334155';
    ctx.fillRect(0, 0, cam.viewW, cam.viewH);
  }

  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

  // 1. Tilemap ground pass (warm illustrated 96x96 textures drawn into 48x48 tiles)
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const waterFrame = Math.floor(elapsedSec * 2.4) % 4;

  for (let ty = startRow; ty <= endRow; ty++) {
    for (let tx = startCol; tx <= endCol; tx++) {
      const kind = map.tiles[ty][tx];
      const variants = assets.tiles[kind];
      if (!variants || variants.length === 0) continue;
      let variantIdx = 0;
      if (kind === 'water') {
        variantIdx = (waterFrame + ((tx + ty) % variants.length)) % variants.length;
      } else if ((kind === 'clover' || kind === 'grass_flower') && variants.length >= 6) {
        const isForest = mapId === 'town' && tx < 32 && ty < 24;
        variantIdx = (isForest ? 3 : 0) + (tileHash(tx, ty) % 3);
      } else if (variants.length > 1) {
        variantIdx = tileHash(tx, ty) % variants.length;
      }

      ctx.drawImage(
        variants[variantIdx],
        tx * TILE_SIZE,
        ty * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }
  }

  if (mapId === 'town') {
    drawTerrainEdgeTransitions(ctx, map, startRow, endRow, startCol, endCol, elapsedSec);
  }

  // Park pond ripple rings (only on town map)
  if (mapId === 'town') {
    const rx = 19 * TILE_SIZE + 24;
    const ry = (24 + 8) * TILE_SIZE + 28;
    const p1 = (elapsedSec * 0.65) % 1;
    const p2 = (elapsedSec * 0.65 + 0.5) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${(1 - p1) * 0.55})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 6 + p1 * 22, 4 + p1 * 13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${(1 - p2) * 0.55})`;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 6 + p2 * 22, 4 + p2 * 13, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Interior room signage plates on walls (School & Home)
  if (mapId === 'school_inside' || mapId === 'home_inside') {
    const roomList = mapId === 'school_inside' ? SCHOOL_ROOM_LABELS : HOME_ROOM_LABELS;
    ctx.save();
    ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const room of roomList) {
      const rx = room.tx * TILE_SIZE + 24;
      const ry = room.ty * TILE_SIZE + 22;
      const tw = ctx.measureText(room.label).width + 20;
      ctx.fillStyle = 'rgba(255, 251, 235, 0.94)';
      ctx.strokeStyle = mapId === 'home_inside' ? '#e06470' : '#d97706';
      ctx.lineWidth = 2;
      roundRect(ctx, rx - tw / 2, ry - 11, tw, 22, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.fillText(room.label, rx, ry);
    }
    ctx.restore();
  }

  // Portal markers (School Entrance / Home Entrance / Exits)
  for (const portal of portals) {
    if (portal.fromMap !== mapId) continue;
    const px = portal.tx * TILE_SIZE + 24;
    const py = portal.ty * TILE_SIZE + 24;
    const pulse = 0.7 + Math.sin(elapsedSec * 4) * 0.3;
    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${0.85 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py + 4, 24 + pulse * 4, 12 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();

    const tag =
      portal.toMap === 'school_inside'
        ? '🏫 がっこうに はいる'
        : portal.toMap === 'home_inside'
          ? '🏠 じぶんの いえに はいる'
          : '🚪 そとへ でる';
    ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
    const tw = ctx.measureText(tag).width + 16;
    ctx.fillStyle = 'rgba(255, 247, 237, 0.95)';
    ctx.strokeStyle = portal.toMap === 'home_inside' ? '#e06470' : '#ea580c';
    ctx.lineWidth = 2;
    roundRect(ctx, px - tw / 2, py - 28 - pulse * 3, tw, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9a3412';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, px, py - 17 - pulse * 3);
    ctx.restore();
  }

  // Highlight ring beneath nearby interactable
  if (nearby) {
    const pulse = 0.75 + Math.sin(elapsedSec * 5) * 0.25;
    let hx = 0;
    let hy = 0;
    if (nearby.kind === 'discovery') {
      hx = nearby.discovery.tx * TILE_SIZE + 24;
      hy = nearby.discovery.ty * TILE_SIZE + 28;
    } else if (nearby.kind === 'townsperson') {
      hx = nearby.townsperson.tx * TILE_SIZE + 24;
      hy = nearby.townsperson.ty * TILE_SIZE + 24;
    } else if (nearby.kind === 'portal') {
      hx = nearby.portal.tx * TILE_SIZE + 24;
      hy = nearby.portal.ty * TILE_SIZE + 26;
    } else {
      const npc = characters.find((c) => c.id === nearby.characterId);
      if (npc) {
        hx = npc.x;
        hy = npc.y;
      }
    }
    ctx.save();
    ctx.strokeStyle =
      nearby.kind === 'discovery' && nearby.isNew
        ? `rgba(255, 196, 48, ${0.75 * pulse})`
        : nearby.kind === 'portal'
          ? `rgba(234, 88, 12, ${0.85 * pulse})`
          : nearby.kind === 'townsperson' && (nearby.townsperson.opensBakery || nearby.townsperson.opensMinigame)
            ? `rgba(240, 138, 36, ${0.8 * pulse})`
            : `rgba(120, 210, 255, ${0.65 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 22 + pulse * 4, 12 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Build Y-sorted drawables (props + characters + townspeople + world creatures)
  interface Drawable {
    sortY: number;
    draw: () => void;
  }
  const drawables: Drawable[] = [];
  const hiddenPropByPos = new Set<string>();
  for (const d of discoveries) {
    if (!isDiscoveryActiveNow(d, season, weather)) {
      hiddenPropByPos.add(`${d.propType}:${d.tx},${d.ty}`);
    }
  }
  const lampLights: { x: number; y: number; color: string; r: number }[] = [];

  for (const prop of map.props) {
    const px = prop.tx * TILE_SIZE;
    const py = prop.ty * TILE_SIZE;
    const pw = prop.wTiles * TILE_SIZE;
    const ph = prop.hTiles * TILE_SIZE;
    if (
      px + pw < cam.x - 112 ||
      px > cam.x + cam.viewW + 112 ||
      py + ph < cam.y - 112 ||
      py > cam.y + cam.viewH + 112
    ) {
      continue;
    }
    if (prop.solid === false && hiddenPropByPos.has(`${prop.type}:${prop.tx},${prop.ty}`)) {
      continue;
    }
    if (
      prop.type === 'lamp' ||
      prop.type === 'security_lamp' ||
      prop.type === 'shopping_lantern'
    ) {
      lampLights.push({
        x: px + pw * 0.5,
        y: py + ph * 0.25,
        color: prop.type === 'shopping_lantern' ? 'rgba(255, 180, 90, 0.55)' : 'rgba(255, 232, 145, 0.50)',
        r: prop.type === 'shopping_lantern' ? 68 : 78,
      });
    }
    const png = propImages[prop.type];
    const hasPng = Boolean(png && png.complete && png.naturalWidth > 0);
    const sprite = assets.props[prop.type];
    if (!hasPng && !sprite) continue;
    const sortY = prop.solid === false ? py + 4 : py + ph - 4;
    const isHiRes = hasPng || (sprite ? sprite.width >= pw * 0.75 : true);
    drawables.push({
      sortY,
      draw: () => {
        ctx.imageSmoothingEnabled = isHiRes;
        if (isHiRes) ctx.imageSmoothingQuality = 'high';
        if (hasPng && png) {
          const rect = computePropDrawRect(prop.type, px, py, pw, ph, png.naturalWidth, png.naturalHeight);
          if (rect.drawShadow) {
            ctx.fillStyle = 'rgba(38, 30, 22, 0.20)';
            ctx.beginPath();
            ctx.ellipse(
              px + pw / 2,
              py + ph - 4,
              rect.shadowRx,
              rect.shadowRy,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
          ctx.drawImage(png, rect.x, rect.y, rect.w, rect.h);
        } else if (sprite) {
          ctx.drawImage(sprite, px, py, pw, ph);
        }
        // Animated fountain sparkles
        if (prop.type === 'fountain') {
          for (let i = 0; i < 7; i++) {
            const ang = elapsedSec * 2.2 + i * 0.9;
            const sx = px + pw * 0.5 + Math.cos(ang) * 26;
            const sy = py + ph * 0.42 + Math.sin(ang * 2) * 10 - Math.abs(Math.sin(elapsedSec * 4 + i)) * 10;
            ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#bfefff';
            ctx.beginPath();
            ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
    });
  }

  // Animated small creatures & clover / leaf-boat details
  for (const d of discoveries) {
    if (!isDiscoveryActiveNow(d, season, weather)) continue;
    const wx = d.tx * TILE_SIZE + 24;
    const wy = d.ty * TILE_SIZE + 24;
    if (wx < cam.x - 64 || wx > cam.x + cam.viewW + 64 || wy < cam.y - 64 || wy > cam.y + cam.viewH + 64) {
      continue;
    }

    if (d.propType === 'butterfly') {
      drawables.push({
        sortY: wy + 8,
        draw: () => {
          const bx = wx + Math.sin(elapsedSec * 2.2) * 18;
          const by = wy - 10 + Math.cos(elapsedSec * 3.1) * 7;
          const flap = Math.abs(Math.sin(elapsedSec * 12));
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.beginPath();
          ctx.ellipse(bx, wy + 8, 5, 2.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fffef0';
          ctx.beginPath();
          ctx.ellipse(bx - 4 * flap, by, 5 * flap + 1, 4, -0.3, 0, Math.PI * 2);
          ctx.ellipse(bx + 4 * flap, by, 5 * flap + 1, 4, 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#333';
          ctx.fillRect(bx - 1, by - 3, 2, 6);
        },
      });
    } else if (d.propType === 'duck') {
      drawables.push({
        sortY: wy + 6,
        draw: () => {
          const dx = wx + Math.sin(elapsedSec * 0.9) * 20;
          const dy = wy + Math.cos(elapsedSec * 1.3) * 4;
          ctx.fillStyle = '#8b5e3c';
          ctx.beginPath();
          ctx.ellipse(dx, dy, 11, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#5c4028';
          ctx.beginPath();
          ctx.arc(dx + 8, dy - 6, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(dx + 12, dy - 7, 4, 2);
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(dx - 16, dy + 3, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(dx - 13, dy - 2, 3.5, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    } else if (d.propType === 'sparrow') {
      drawables.push({
        sortY: wy + 8,
        draw: () => {
          const hop = Math.abs(Math.sin(elapsedSec * 5)) * 5;
          const sx = wx + Math.sin(elapsedSec * 1.1) * 10;
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.beginPath();
          ctx.ellipse(sx, wy + 8, 6, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#9c6b43';
          ctx.beginPath();
          ctx.ellipse(sx, wy + 3 - hop, 7, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f5efe6';
          ctx.beginPath();
          ctx.arc(sx + 2, wy + 4 - hop, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#222';
          ctx.fillRect(sx + 4, wy + 1 - hop, 2, 2);
        },
      });
    } else if (d.propType === 'cat') {
      drawables.push({
        sortY: wy + 10,
        draw: () => {
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.beginPath();
          ctx.ellipse(wx, wy + 9, 13, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff9f0';
          ctx.beginPath();
          ctx.ellipse(wx, wy + 3, 12, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e07a32';
          ctx.beginPath();
          ctx.arc(wx - 4, wy + 1, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#33302e';
          ctx.beginPath();
          ctx.arc(wx + 4, wy + 4, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff9f0';
          ctx.beginPath();
          ctx.arc(wx - 7, wy - 4, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e07a32';
          ctx.beginPath();
          ctx.moveTo(wx - 12, wy - 8);
          ctx.lineTo(wx - 10, wy - 14);
          ctx.lineTo(wx - 7, wy - 9);
          ctx.fill();
          ctx.fillStyle = '#33302e';
          ctx.beginPath();
          ctx.moveTo(wx - 5, wy - 9);
          ctx.lineTo(wx - 3, wy - 14);
          ctx.lineTo(wx - 1, wy - 8);
          ctx.fill();
          ctx.strokeStyle = '#e07a32';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(wx + 11, wy + 3);
          ctx.quadraticCurveTo(wx + 18, wy - 3 + Math.sin(elapsedSec * 2) * 3, wx + 15, wy - 8);
          ctx.stroke();
        },
      });
    } else if (d.propType === 'ladybug') {
      drawables.push({
        sortY: wy + 12,
        draw: () => {
          const lx = wx + Math.sin(elapsedSec * 1.4) * 4;
          const ly = wy - 14 + Math.cos(elapsedSec * 1.7) * 2;
          ctx.fillStyle = '#e63946';
          ctx.beginPath();
          ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1d1d1d';
          ctx.fillRect(lx - 2, ly - 5, 4, 2);
          ctx.fillRect(lx - 2, ly - 1, 1.5, 1.5);
          ctx.fillRect(lx + 1, ly, 1.5, 1.5);
        },
      });
    } else if (d.propType === 'clover') {
      drawables.push({
        sortY: wy - 4,
        draw: () => {
          for (const [ox, oy] of [[-10, -4], [0, 4], [10, -2]]) {
            ctx.fillStyle = '#3f9142';
            ctx.beginPath();
            ctx.arc(wx + ox, wy + oy, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(wx + ox + 1, wy + oy - 3, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    } else if (d.propType === 'stag_beetle') {
      drawables.push({
        sortY: wy + 12,
        draw: () => {
          const sx = wx + Math.sin(elapsedSec * 1.1) * 3;
          const sy = wy - 10 + Math.cos(elapsedSec * 1.4) * 2;
          ctx.fillStyle = '#2d1e18';
          ctx.beginPath();
          ctx.ellipse(sx, sy, 5, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4a3126';
          ctx.beginPath();
          ctx.ellipse(sx - 1, sy - 1, 2, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#2d1e18';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx - 2, sy - 6);
          ctx.quadraticCurveTo(sx - 6, sy - 12, sx - 1, sy - 14);
          ctx.moveTo(sx + 2, sy - 6);
          ctx.quadraticCurveTo(sx + 6, sy - 12, sx + 1, sy - 14);
          ctx.stroke();
        },
      });
    } else if (d.propType === 'fish') {
      drawables.push({
        sortY: wy + 4,
        draw: () => {
          for (let i = 0; i < 3; i++) {
            const fx = wx - 12 + i * 12 + Math.sin(elapsedSec * 1.9 + i * 1.4) * 14;
            const fy = wy - 16 + i * 6 + Math.cos(elapsedSec * 2.4 + i) * 3;
            ctx.fillStyle = '#d9f2ff';
            ctx.beginPath();
            ctx.ellipse(fx, fy, 7, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5fa8d3';
            ctx.beginPath();
            ctx.moveTo(fx - 6, fy);
            ctx.lineTo(fx - 11, fy - 3);
            ctx.lineTo(fx - 11, fy + 3);
            ctx.closePath();
            ctx.fill();
          }
        },
      });
    } else if (d.propType === 'water_strider') {
      drawables.push({
        sortY: wy + 4,
        draw: () => {
          const sx = wx + Math.sin(elapsedSec * 2.6) * 14;
          const sy = wy - 20 + Math.cos(elapsedSec * 1.8) * 5;
          ctx.strokeStyle = 'rgba(255,255,255,0.55)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(sx, sy + 2, 10, 4, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#2c3e50';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx - 8, sy - 4);
          ctx.lineTo(sx + 8, sy + 4);
          ctx.moveTo(sx - 8, sy + 4);
          ctx.lineTo(sx + 8, sy - 4);
          ctx.stroke();
          ctx.fillStyle = '#1f2937';
          ctx.fillRect(sx - 4, sy - 1.5, 8, 3);
        },
      });
    } else if (d.propType === 'dragonfly') {
      drawables.push({
        sortY: wy + 10,
        draw: () => {
          const dx = wx + Math.sin(elapsedSec * 2.0) * 22;
          const dy = wy - 16 + Math.cos(elapsedSec * 3.4) * 6;
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.beginPath();
          ctx.ellipse(dx, wy + 8, 6, 2.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(240, 250, 255, 0.85)';
          ctx.beginPath();
          ctx.ellipse(dx - 5, dy - 3, 7, 2.2, -0.2, 0, Math.PI * 2);
          ctx.ellipse(dx + 5, dy - 3, 7, 2.2, 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e53935';
          ctx.fillRect(dx - 1.5, dy - 5, 3, 12);
          ctx.fillStyle = '#b71c1c';
          ctx.beginPath();
          ctx.arc(dx, dy - 6, 2.5, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    } else if (d.propType === 'leaf_boat_spot') {
      drawables.push({
        sortY: wy + 4,
        draw: () => {
          // Cute floating bamboo leaf boats (ささぶね) bobbing along the river edge
          for (let i = 0; i < 2; i++) {
            const bx = wx - 14 + ((elapsedSec * 14 + i * 24) % 44);
            const by = wy - 62 + i * 10 + Math.sin(elapsedSec * 3 + i) * 2;
            ctx.fillStyle = '#3f9e4d';
            ctx.beginPath();
            ctx.ellipse(bx, by, 10, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7cd67c';
            ctx.beginPath();
            ctx.ellipse(bx, by - 1, 6, 2, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    } else if (d.propType === 'beetle') {
      drawables.push({
        sortY: wy + 10,
        draw: () => {
          const bx = wx + Math.sin(elapsedSec * 1.2) * 3;
          const by = wy - 4;
          ctx.fillStyle = '#4a2511';
          ctx.beginPath();
          ctx.ellipse(bx, by, 6, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6b381a';
          ctx.beginPath();
          ctx.ellipse(bx - 1, by - 1, 2.5, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          // Horn
          ctx.strokeStyle = '#3b1c0b';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(bx, by - 7);
          ctx.lineTo(bx, by - 14);
          ctx.moveTo(bx - 3, by - 13);
          ctx.lineTo(bx + 3, by - 13);
          ctx.stroke();
        },
      });
    } else if (d.propType === 'cicada') {
      drawables.push({
        sortY: wy + 10,
        draw: () => {
          const vib = Math.sin(elapsedSec * 30) * 0.8;
          ctx.fillStyle = '#3f6212';
          ctx.beginPath();
          ctx.ellipse(wx + vib, wy - 6, 5, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(220, 252, 231, 0.78)';
          ctx.beginPath();
          ctx.ellipse(wx - 4 + vib, wy - 4, 3, 9, -0.25, 0, Math.PI * 2);
          ctx.ellipse(wx + 4 + vib, wy - 4, 3, 9, 0.25, 0, Math.PI * 2);
          ctx.fill();
        },
      });
    } else if (d.propType === 'frog') {
      drawables.push({
        sortY: wy + 8,
        draw: () => {
          const hop = Math.max(0, Math.sin(elapsedSec * 3.2)) * 8;
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.beginPath();
          ctx.ellipse(wx, wy + 8, 7, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.ellipse(wx, wy + 2 - hop, 7, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(wx - 3, wy - 2 - hop, 2.2, 0, Math.PI * 2);
          ctx.arc(wx + 3, wy - 2 - hop, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.fillRect(wx - 3.5, wy - 3 - hop, 1.5, 1.5);
          ctx.fillRect(wx + 2.5, wy - 3 - hop, 1.5, 1.5);
        },
      });
    } else if (d.propType === 'crab') {
      drawables.push({
        sortY: wy + 8,
        draw: () => {
          const cx = wx + Math.sin(elapsedSec * 2.2) * 10;
          const cy = wy + 2;
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.ellipse(cx, cy, 6.5, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx - 7, cy - 3, 2.8, 0, Math.PI * 2);
          ctx.arc(cx + 7, cy - 3, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.fillRect(cx - 3, cy - 4, 1.5, 1.5);
          ctx.fillRect(cx + 2, cy - 4, 1.5, 1.5);
        },
      });
    } else if (d.propType === 'pillbug') {
      drawables.push({
        sortY: wy + 6,
        draw: () => {
          const px = wx + Math.sin(elapsedSec * 1.1) * 5;
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.ellipse(px, wy + 2, 5.5, 3.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px - 2, wy - 1);
          ctx.lineTo(px - 2, wy + 5);
          ctx.moveTo(px + 2, wy - 1);
          ctx.lineTo(px + 2, wy + 5);
          ctx.stroke();
        },
      });
    } else if (d.propType === 'ants') {
      drawables.push({
        sortY: wy + 4,
        draw: () => {
          for (let i = 0; i < 4; i++) {
            const ax = wx - 14 + ((elapsedSec * 12 + i * 9) % 32);
            const ay = wy + 2 + Math.sin(elapsedSec * 4 + i) * 2;
            ctx.fillStyle = '#1f2937';
            ctx.beginPath();
            ctx.arc(ax, ay, 2, 0, Math.PI * 2);
            ctx.arc(ax + 3, ay, 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    } else if (d.propType === 'pigeon') {
      drawables.push({
        sortY: wy + 8,
        draw: () => {
          const px = wx + Math.sin(elapsedSec * 0.9) * 12;
          const bob = Math.abs(Math.sin(elapsedSec * 4.5)) * 2.5;
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.beginPath();
          ctx.ellipse(px, wy + 9, 8, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.ellipse(px, wy + 3 - bob, 8.5, 5.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.arc(px + 6, wy - 2 - bob, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(px + 3, wy - 1 - bob, 4, 2);
        },
      });
    } else if (d.propType === 'swallow_nest') {
      drawables.push({
        sortY: wy + 12,
        draw: () => {
          ctx.fillStyle = '#8b5e3c';
          ctx.beginPath();
          ctx.arc(wx, wy - 14, 9, 0, Math.PI);
          ctx.fill();
          // Two cute chicks peeking
          const peek = Math.sin(elapsedSec * 3) * 1.5;
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(wx - 3, wy - 16 - peek, 3, 0, Math.PI * 2);
          ctx.arc(wx + 3, wy - 16 + peek, 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#facc15';
          ctx.fillRect(wx - 4, wy - 16 - peek, 2, 1.5);
          ctx.fillRect(wx + 2, wy - 16 + peek, 2, 1.5);
        },
      });
    } else if (d.propType === 'honeybee') {
      drawables.push({
        sortY: wy + 10,
        draw: () => {
          const bx = wx + Math.cos(elapsedSec * 3.1) * 14;
          const by = wy - 12 + Math.sin(elapsedSec * 5.2) * 5;
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.ellipse(bx - 2, by - 4, 3.5, 2, -0.4, 0, Math.PI * 2);
          ctx.ellipse(bx + 2, by - 4, 3.5, 2, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.ellipse(bx, by, 5, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1f2937';
          ctx.fillRect(bx - 2, by - 3, 1.5, 6);
          ctx.fillRect(bx + 1, by - 3, 1.5, 6);
        },
      });
    }
  }

  // Townspeople NPCs (pixel-art townspeople around the 9 areas)
  for (const tp of townspeople) {
    const tx = tp.tx * TILE_SIZE + 24;
    const ty = tp.ty * TILE_SIZE + 24;
    if (tx < cam.x - 64 || tx > cam.x + cam.viewW + 64 || ty < cam.y - 64 || ty > cam.y + cam.viewH + 64) {
      continue;
    }
    const sprite = assets.props[tp.spriteType];
    if (!sprite) continue;
    drawables.push({
      sortY: ty,
      draw: () => {
        const bob = Math.sin(elapsedSec * 2.4 + tp.tx) * 1.6;
        ctx.save();
        ctx.fillStyle = 'rgba(20, 28, 45, 0.22)';
        ctx.beginPath();
        ctx.ellipse(tx, ty - 2, 14, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const w = 44;
        const h = 66;
        ctx.drawImage(sprite, Math.round(tx - w / 2), Math.round(ty - h + 4 + bob), w, h);
        ctx.restore();

        if (
          nearby?.kind === 'townsperson' &&
          nearby.townsperson.id === tp.id &&
          (!speechBubble || speechBubble.speakerId !== tp.id)
        ) {
          ctx.save();
          ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
          const textW = ctx.measureText(tp.name).width;
          const pillW = textW + 18;
          ctx.fillStyle = 'rgba(255, 252, 244, 0.94)';
          ctx.strokeStyle = tp.color;
          ctx.lineWidth = 2;
          roundRect(ctx, tx - pillW / 2, ty - h - 20, pillW, 22, 11);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#2c303a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tp.name, tx, ty - h - 9);
          ctx.restore();
        }
      },
    });
  }

  // Characters (player + 5 town navigators)
  for (const ch of characters) {
    const img = charImages[ch.id];
    drawables.push({
      sortY: ch.y,
      draw: () => {
        const bob = ch.moving ? Math.abs(Math.sin(ch.walkPhase)) * 5 : 0;
        const tilt = ch.moving ? Math.sin(ch.walkPhase) * 0.055 : 0;
        const breathe = ch.moving ? 0 : Math.sin(elapsedSec * 2.5 + (ch.isPlayer ? 0 : 1.7)) * 0.022;

        ctx.save();
        ctx.fillStyle = ch.isPlayer ? 'rgba(20, 28, 45, 0.28)' : 'rgba(20, 28, 45, 0.22)';
        const shadowScale = 1 - bob * 0.025;
        ctx.beginPath();
        ctx.ellipse(ch.x, ch.y - 2, 16 * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.translate(ch.x, ch.y - bob);
        ctx.rotate(tilt);
        const flipX = ch.facing === 'left' ? -1 : 1;
        ctx.scale(flipX * (1 - breathe * 0.5), 1 + breathe);

        if (img && img.complete && img.naturalWidth > 0) {
          const aspect = img.naturalWidth / img.naturalHeight;
          const h = SPRITE_TARGET_HEIGHT;
          const w = h * aspect;
          ctx.drawImage(img, -w / 2, -h + 4, w, h);
        } else {
          ctx.fillStyle = CHARACTERS[ch.id].color;
          ctx.beginPath();
          ctx.arc(0, -24, 14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (
          !ch.isPlayer &&
          nearby?.kind === 'npc' &&
          nearby.characterId === ch.id &&
          (!speechBubble || speechBubble.speakerId !== ch.id)
        ) {
          const def = CHARACTERS[ch.id];
          ctx.save();
          ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
          const textW = ctx.measureText(def.name).width;
          const pillW = textW + 18;
          ctx.fillStyle = 'rgba(255, 252, 244, 0.94)';
          ctx.strokeStyle = def.color;
          ctx.lineWidth = 2;
          roundRect(ctx, ch.x - pillW / 2, ch.y - SPRITE_TARGET_HEIGHT - 22, pillW, 22, 11);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#2c303a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(def.name, ch.x, ch.y - SPRITE_TARGET_HEIGHT - 11);
          ctx.restore();
        }
      },
    });
  }

  drawables.sort((a, b) => a.sortY - b.sortY);
  for (const item of drawables) {
    item.draw();
  }

  // 3. Context prompt indicator above nearby discovery/NPC/townsperson
  if (nearby && !speechBubble) {
    const bob = Math.sin(elapsedSec * 5) * 3;
    let mx = 0;
    let my = 0;
    let badge = '？';
    let bg = '#ffbe2e';
    let fg = '#432806';

    if (nearby.kind === 'discovery') {
      mx = nearby.discovery.tx * TILE_SIZE + 24;
      my = nearby.discovery.ty * TILE_SIZE - 14 + bob;
      if (nearby.discovery.minigameId) {
        badge = '🎮';
        bg = '#dcfce7';
        fg = '#15803d';
      } else if (!nearby.isNew) {
        badge = '✓';
        bg = '#e8f5e9';
        fg = '#2e7d32';
      }
    } else if (nearby.kind === 'portal') {
      mx = nearby.portal.tx * TILE_SIZE + 24;
      my = nearby.portal.ty * TILE_SIZE - 18 + bob;
      badge =
        nearby.portal.toMap === 'school_inside'
          ? '🏫'
          : nearby.portal.toMap === 'home_inside'
            ? '🏠'
            : '🚪';
      bg = '#ffedd5';
      fg = '#c2410c';
    } else if (nearby.kind === 'townsperson') {
      mx = nearby.townsperson.tx * TILE_SIZE + 24;
      my = nearby.townsperson.ty * TILE_SIZE - 78 + bob;
      badge = nearby.townsperson.opensMinigame
        ? '🎮'
        : nearby.townsperson.opensBakery
          ? '🥐'
          : '💬';
      bg = '#ffffff';
      fg = nearby.townsperson.color;
    } else {
      const npc = characters.find((c) => c.id === nearby.characterId);
      if (npc) {
        mx = npc.x;
        my = npc.y - SPRITE_TARGET_HEIGHT - 38 + bob;
        badge = '💬';
        bg = '#ffffff';
        fg = '#2563eb';
      }
    }

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.arc(mx, my + 2, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(mx, my, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.font = 'bold 14px "Varela Round", "IPA Pゴシック", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, mx, my + 1);
    ctx.restore();
  }

  // 3b. Tap-to-move destination marker (pulsing ring)
  if (tapMarker) {
    const pulse = 1 + Math.sin(elapsedSec * 6) * 0.16;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(tapMarker.x, tapMarker.y, 13 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#2b7de9';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tapMarker.x, tapMarker.y, 13 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#2b7de9';
    ctx.beginPath();
    ctx.arc(tapMarker.x, tapMarker.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4. Particles
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 4b. Rain puddles shimmering in world space (outdoor town only)
  if (mapId === 'town' && weather === 'rainy') {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const rx = ((Math.floor(cam.x / 220) * 220 + i * 197 + 90) % (map.cols * TILE_SIZE - 120)) + 60;
      const ry = ((Math.floor(cam.y / 180) * 180 + (i * 131) + 70) % (map.rows * TILE_SIZE - 120)) + 60;
      const pulse = (elapsedSec * 1.4 + i * 0.37) % 1;
      ctx.fillStyle = 'rgba(135, 206, 250, 0.24)';
      ctx.beginPath();
      ctx.ellipse(rx, ry, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - pulse) * 0.5})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 4 + pulse * 11, 2 + pulse * 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4c. Warm glowing halos for lamps/lanterns at evening & night
  const hour = timeMinutes / 60;
  if (mapId === 'town' && (hour >= 17 || hour < 5.5)) {
    ctx.save();
    const lampStrength = hour >= 18.5 || hour < 5.5 ? 1 : Math.min(1, (hour - 17) / 1.5);
    ctx.globalAlpha = lampStrength;
    for (const light of lampLights) {
      const g = ctx.createRadialGradient(light.x, light.y, 4, light.x, light.y, light.r);
      g.addColorStop(0, light.color);
      g.addColorStop(1, 'rgba(255, 220, 120, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(light.x, light.y, light.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. In-world speech bubble
  if (speechBubble) {
    drawSpeechBubble(ctx, speechBubble, cam);
  }

  ctx.restore();

  // 6. Seasonal ambient particles + weather + time-of-day atmospheric tint (outdoor town only)
  if (mapId === 'town') {
    const w = cam.viewW;
    const h = cam.viewH;

    // Seasonal floating particles
    ctx.save();
    if (season === 'spring') {
      for (let i = 0; i < 16; i++) {
        const sx = (i * 97 + elapsedSec * (22 + (i % 4) * 6)) % (w + 40) - 20;
        const sy = (i * 67 + elapsedSec * (28 + (i % 3) * 8)) % (h + 40) - 20;
        const sway = Math.sin(elapsedSec * 2 + i) * 10;
        ctx.save();
        ctx.translate(sx + sway, sy);
        ctx.rotate(elapsedSec * 1.4 + i);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 192, 212, 0.78)' : 'rgba(255, 224, 236, 0.78)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (season === 'autumn') {
      for (let i = 0; i < 16; i++) {
        const ax = (i * 113 + elapsedSec * (26 + (i % 4) * 5)) % (w + 40) - 20;
        const ay = (i * 73 + elapsedSec * (32 + (i % 3) * 7)) % (h + 40) - 20;
        const sway = Math.sin(elapsedSec * 2.2 + i) * 12;
        ctx.save();
        ctx.translate(ax + sway, ay);
        ctx.rotate(elapsedSec * 1.8 + i * 0.9);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(234, 88, 12, 0.75)' : i % 3 === 1 ? 'rgba(245, 158, 11, 0.78)' : 'rgba(220, 38, 38, 0.68)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (season === 'winter') {
      for (let i = 0; i < 24; i++) {
        const fx = (i * 89 + Math.sin(elapsedSec * 1.2 + i) * 18) % w;
        const fy = (i * 59 + elapsedSec * (36 + (i % 4) * 8)) % (h + 20) - 10;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc((fx + w) % w, fy, 2 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (season === 'summer' && weather === 'sunny') {
      for (let i = 0; i < 10; i++) {
        const gx = (i * 137 + Math.sin(elapsedSec * 0.9 + i) * 24) % w;
        const gy = (i * 83 + Math.cos(elapsedSec * 1.1 + i) * 18) % h;
        const pulse = 0.25 + 0.45 * Math.abs(Math.sin(elapsedSec * 2.2 + i));
        ctx.fillStyle = `rgba(254, 240, 138, ${pulse.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc((gx + w) % w, (gy + h) % h, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Rain overlay
    if (weather === 'rainy') {
      ctx.save();
      ctx.fillStyle = 'rgba(30, 58, 95, 0.14)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.56)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 71 + elapsedSec * 120) % (w + 80)) - 40;
        const ry = ((i * 53 + elapsedSec * 520) % (h + 80)) - 40;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 7, ry + 18);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Season subtle tint + Time of day tint (ゆうがた / よる)
    if (season === 'autumn' && hour < 16.5) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.045)';
      ctx.fillRect(0, 0, w, h);
    } else if (season === 'winter' && hour < 16.5) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.07)';
      ctx.fillRect(0, 0, w, h);
    }

    if (hour >= 18.5 || hour < 5.5) {
      ctx.fillStyle = 'rgba(16, 28, 68, 0.30)';
      ctx.fillRect(0, 0, w, h);
    } else if (hour >= 16.0) {
      const strength = Math.min(0.16, ((hour - 16.0) / 2.5) * 0.16);
      ctx.fillStyle = `rgba(255, 145, 65, ${strength.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bubble: SpeechBubbleState,
  cam: Camera,
): void {
  ctx.save();
  ctx.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';

  const maxLineW = 215;
  const lines: string[] = [];
  let current = '';
  for (const ch of bubble.text) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxLineW && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const lineH = 20;
  const padX = 14;
  const padY = 10;
  const headerH = 20;
  const headerText = `${bubble.speakerName}（${bubble.speakerSub}）`;
  ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
  const headerW = ctx.measureText(headerText).width;
  ctx.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';
  const contentW = Math.max(
    115,
    headerW,
    ...lines.map((l) => ctx.measureText(l).width),
  );
  const boxW = contentW + padX * 2;
  const boxH = headerH + lines.length * lineH + padY * 2;

  let bx = bubble.x - boxW / 2;
  let by = bubble.y - SPRITE_TARGET_HEIGHT - boxH - 18;
  bx = Math.max(cam.x + 12, Math.min(cam.x + cam.viewW - boxW - 12, bx));
  by = Math.max(cam.y + 64, by);

  ctx.fillStyle = 'rgba(30, 35, 45, 0.18)';
  roundRect(ctx, bx + 2, by + 4, boxW, boxH, 14);
  ctx.fill();

  ctx.fillStyle = '#fffdf7';
  ctx.strokeStyle = bubble.color;
  ctx.lineWidth = 2.5;
  roundRect(ctx, bx, by, boxW, boxH, 14);
  ctx.fill();
  ctx.stroke();

  const tailX = Math.max(bx + 18, Math.min(bx + boxW - 18, bubble.x));
  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.moveTo(tailX - 7, by + boxH - 1);
  ctx.lineTo(tailX + 7, by + boxH - 1);
  ctx.lineTo(tailX, by + boxH + 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = bubble.color;
  ctx.beginPath();
  ctx.moveTo(tailX - 7, by + boxH);
  ctx.lineTo(tailX, by + boxH + 10);
  ctx.lineTo(tailX + 7, by + boxH);
  ctx.stroke();

  ctx.fillStyle = bubble.color;
  ctx.font = 'bold 12px "Varela Round", "IPA Pゴシック", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(headerText, bx + padX, by + padY);

  ctx.fillStyle = '#2d3138';
  ctx.font = '14px "Varela Round", "IPA Pゴシック", sans-serif';
  lines.forEach((line, idx) => {
    ctx.fillText(line, bx + padX, by + padY + headerH + idx * lineH);
  });

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

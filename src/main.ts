import { SoundEngine } from './audio';
import { MINIGAME_MAP } from './data/badges';
import { AREAS, CHARACTERS, CHARACTER_ORDER } from './data/characters';
import { DISCOVERIES, DISCOVERY_MAP, isDiscoveryActiveNow } from './data/discoveries';
import { buildHomeMap, HOME_PORTALS } from './data/homeMap';
import {
  applyMissionEvent,
  initActiveMissionState,
  MISSION_MAP,
  type MissionEvent,
} from './data/missions';
import { QUIZ_MAP } from './data/quizzes';
import { computeMeijinRank, getDiscoveryTitleProgress } from './data/ranks';
import { buildSchoolMap, PORTALS } from './data/schoolMap';
import { BREAD_MENU, TOWNSPEOPLE } from './data/townspeople';
import { buildTownMap, getAreaAtWorld, TILE_SIZE, type TownMapData } from './data/townMap';
import { Camera } from './engine/camera';
import { buildPropColliders, moveWithCollision } from './engine/collision';
import { findTapPath } from './engine/pathfind';
import {
  drawWorld,
  type CharacterRenderState,
  type NearbyTarget,
  type Particle,
  type SpeechBubbleState,
} from './engine/renderer';
import { loadPropImages } from './engine/propImages';
import { createPixelAssets, type PixelAssets } from './engine/tileset';
import {
  createDefaultSave,
  deleteSketchDataUrl,
  loadSaveData,
  loadSketchDataUrl,
  persistAudioEnabled,
  persistSaveData,
  registerAutoSave,
  saveSketchDataUrl,
  setTouchControls,
} from './platform';
import type {
  AreaId,
  CharacterId,
  MapId,
  MinigameId,
  ModalKind,
  PropCollider,
  SaveData,
  SeasonKind,
  WeatherKind,
} from './types';
import { GameOverlays, getTimePeriod, SEASON_META, WEATHER_META } from './ui/overlays';

const MOVE_SPEED = 236;
const INTERACT_RANGE = 76;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const townMap = buildTownMap();
const schoolMap = buildSchoolMap();
const homeMap = buildHomeMap();
const ALL_PORTALS = [...PORTALS, ...HOME_PORTALS];

const MAPS: Record<MapId, TownMapData> = {
  town: townMap,
  school_inside: schoolMap,
  home_inside: homeMap,
};

const COLLIDERS: Record<MapId, PropCollider[]> = {
  town: buildPropColliders(townMap.props),
  school_inside: buildPropColliders(schoolMap.props),
  home_inside: buildPropColliders(homeMap.props),
};

const camera = new Camera();
const audio = new SoundEngine();

let pixelAssets: PixelAssets | null = null;
const propImages = loadPropImages();
const charImages: Record<string, HTMLImageElement> = {};
for (const id of CHARACTER_ORDER) {
  const img = new Image();
  img.src = CHARACTERS[id].imagePath;
  charImages[id] = img;
}

let save: SaveData = createDefaultSave();
const sketchCache: Record<string, string> = {};
let screen: 'title' | 'playing' | 'gameover' = 'title';
let modal: ModalKind = 'none';
let paused = false;
let elapsedSec = 0;

let playerFacing: 'left' | 'right' = 'right';
let playerMoving = false;
let playerWalkPhase = 0;
let playerVx = 0;
let playerVy = 0;
let currentArea: AreaId = getAreaAtWorld(save.playerX, save.playerY);
let speechBubble: SpeechBubbleState | null = null;

interface TapMoveState {
  path: { x: number; y: number }[];
  index: number;
  mapId: MapId;
  stillTime: number;
  lastX: number;
  lastY: number;
}
let tapMove: TapMoveState | null = null;
const particles: Particle[] = [];
const npcDialogueIndex: Record<CharacterId, number> = {
  riku: 0,
  sora: 0,
  kai: 0,
  saku: 0,
  tsuki: 0,
  nami: 0,
};
const townspersonDialogueIndex: Record<string, number> = {};

const pressedKeys = new Set<string>();

function syncAudioEnvironment(): void {
  audio.setEnvironment({
    season: save.season,
    weather: save.weather,
    timeMinutes: save.timeMinutes,
    mapId: save.currentMap,
  });
}

function getActiveMap(): TownMapData {
  return MAPS[save.currentMap];
}

function getActiveColliders(): PropCollider[] {
  return COLLIDERS[save.currentMap];
}

function resolveCurrentArea(): AreaId {
  if (save.currentMap === 'school_inside') return 'school_inside';
  if (save.currentMap === 'home_inside') return 'home_inside';
  return getAreaAtWorld(save.playerX, save.playerY);
}

function syncCameraWorldSize(): void {
  const m = getActiveMap();
  camera.setWorldSize(m.cols * TILE_SIZE, m.rows * TILE_SIZE);
}

function spawnBurst(x: number, y: number, color: string, count = 14): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = 40 + Math.random() * 75;
    particles.push({
      x,
      y: y - 20,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 25,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.75,
      color,
      size: 2.5 + Math.random() * 3,
    });
  }
}

function getNpcPosition(id: CharacterId): { x: number; y: number; area: AreaId } {
  const { period } = getTimePeriod(save.timeMinutes);
  const spot = CHARACTERS[id].spots[period];
  return {
    x: spot.tx * TILE_SIZE + 24,
    y: spot.ty * TILE_SIZE + 24,
    area: spot.area,
  };
}

const PROP_EXTRA_RANGE: Record<string, number> = {
  fountain: 122,
  bigtree: 98,
  acorn_tree: 98,
  ginkgo_tree: 98,
  maple_tree: 98,
  sakura_tree: 98,
  persimmon_tree: 98,
  swing: 98,
  bulletin: 96,
  town_map_board: 96,
  timetable_board: 96,
  book_kiosk: 96,
  bakery: 96,
  veggiestall: 98,
  recycling: 94,
  flowerbed: 92,
  sunflower_bed: 96,
  horizontal_bar: 96,
  bus_stop: 100,
  train_car: 118,
  building_police_box: 105,
  building_fire_station: 112,
  clock_tower: 105,
  hero_statue: 98,
  peace_bell: 98,
  welcome_arch_monument: 105,
  grand_piano: 105,
  blackboard: 96,
  bookshelf_tall: 96,
  dock: 90,
  shop_florist: 102,
  shop_cleaning: 102,
  shop_shoes: 102,
  shop_barber: 102,
  shop_pharmacy: 102,
  shop_clock: 102,
  shop_bikeshop: 102,
  shop_gas_station: 102,
  shop_auto_repair: 98,
  shop_wagashi: 102,
  shop_bento: 102,
  shop_coin_laundry: 102,
  shop_post_sorting: 102,
  shop_bank: 102,
  shop_petshop: 102,
  shop_repair: 98,
  shop_recycle: 98,
  library_sort_desk: 98,
  culture_shrine_torii: 98,
  culture_temple_bell: 98,
  culture_ambulance: 98,
  culture_patrol_car: 98,
  equip_guardrail: 96,
  equip_transformer: 94,
  equip_guide_map: 96,
  equip_rainwater_tank: 94,
};

function findNearbyTarget(): NearbyTarget | null {
  let best: NearbyTarget | null = null;
  let bestDist = INTERACT_RANGE;

  // 0. Check map portals (School Entrance / Home Entrance / Exits)
  for (const portal of ALL_PORTALS) {
    if (portal.fromMap !== save.currentMap) continue;
    const px = portal.tx * TILE_SIZE + 24;
    const py = portal.ty * TILE_SIZE + 24;
    const d = Math.hypot(px - save.playerX, py - save.playerY);
    const maxR = portal.range ?? INTERACT_RANGE;
    if (d <= maxR && d < bestDist) {
      bestDist = d;
      best = { kind: 'portal', portal, dist: d };
    }
  }

  // 1. Check 5 town navigators (only on town map)
  if (save.currentMap === 'town') {
    for (const id of CHARACTER_ORDER) {
      if (id === save.activeCharacter) continue;
      const pos = getNpcPosition(id);
      const d = Math.hypot(pos.x - save.playerX, pos.y - save.playerY);
      if (d <= bestDist) {
        bestDist = d;
        best = { kind: 'npc', characterId: id, dist: d };
      }
    }
  }

  // 2. Check townspeople & school NPCs on current map
  for (const tp of TOWNSPEOPLE) {
    if ((tp.mapId ?? 'town') !== save.currentMap) continue;
    const tx = tp.tx * TILE_SIZE + 24;
    const ty = tp.ty * TILE_SIZE + 24;
    const d = Math.hypot(tx - save.playerX, ty - save.playerY);
    if (d <= bestDist) {
      bestDist = d;
      best = { kind: 'townsperson', townsperson: tp, dist: d };
    }
  }

  // 3. Check discoveries on current map (respecting season & weather)
  for (const disc of DISCOVERIES) {
    if ((disc.mapId ?? 'town') !== save.currentMap) continue;
    if (!isDiscoveryActiveNow(disc, save.season, save.weather)) continue;
    const dx = disc.tx * TILE_SIZE + 24;
    const dy = disc.ty * TILE_SIZE + 24;
    const d = Math.hypot(dx - save.playerX, dy - save.playerY);
    const maxR = disc.range ?? PROP_EXTRA_RANGE[disc.propType] ?? INTERACT_RANGE;
    if (d <= maxR && (!best || d < bestDist + (maxR - INTERACT_RANGE) - 6)) {
      bestDist = d;
      best = {
        kind: 'discovery',
        discovery: disc,
        dist: d,
        isNew: !save.discovered[disc.id],
      };
    }
  }

  return best;
}

function formatClockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function pushJournal(kind: SaveData['journal'][number]['kind'], title: string, detail: string): void {
  save.journal.unshift({
    kind,
    title,
    detail,
    characterId: save.activeCharacter,
    area: currentArea,
    timeLabel: formatClockLabel(save.timeMinutes),
  });
  if (save.journal.length > 50) save.journal.length = 50;
}

function transitionToMap(toMap: MapId, destTx: number, destTy: number): void {
  if (save.currentMap === 'town' && (toMap === 'school_inside' || toMap === 'home_inside')) {
    save.townX = save.playerX;
    save.townY = save.playerY;
  }
  save.currentMap = toMap;
  save.playerX = destTx * TILE_SIZE + 24;
  save.playerY = destTy * TILE_SIZE + 24;
  speechBubble = null;
  syncCameraWorldSize();
  camera.snapTo(save.playerX, save.playerY);

  const nextArea = resolveCurrentArea();
  currentArea = nextArea;
  if (!save.visitedAreas.includes(nextArea)) {
    save.visitedAreas.push(nextArea);
    pushJournal('area', `${AREAS[nextArea].name}へ！`, AREAS[nextArea].subtitle);
  }
  overlays.showAreaBanner(nextArea);
  overlays.updateHud(save, currentArea);
  spawnBurst(save.playerX, save.playerY, '#f59e0b', 16);
  syncAudioEnvironment();
  audio.playSwitch();
  void persistSaveData(save);
}

function openMinigame(id: MinigameId): void {
  if (screen !== 'playing') return;
  audio.playUiClick();
  modal = id;
  speechBubble = null;
  setTouchControls(false);
  overlays.openMinigame(id, save);
}

function handleMissionEvent(event: MissionEvent): void {
  if (save.playMode !== 'mission' || !save.activeMission) return;
  const prevRank = computeMeijinRank(save).current;
  const res = applyMissionEvent(save, event);
  if (!res.updated) return;

  if (res.justCompleted && res.mission) {
    const m = res.mission;
    pushJournal('mission', `${m.icon} ミッション「${m.title}」クリア！`, `+${m.rewardCoins}ニコ かくとく！`);
    const nextRank = computeMeijinRank(save).current;
    const newRank = nextRank.level > prevRank.level ? nextRank : undefined;
    if (newRank) {
      pushJournal('rank', `${newRank.icon} ランク${newRank.grade}「${newRank.name}」にアップ！`, newRank.message);
    }
    audio.playDiscovery();
    spawnBurst(save.playerX, save.playerY, '#f59e0b', 24);
    overlays.showCelebrationToast({ clearedMission: m, newRank });
  }
  overlays.updateHud(save, currentArea);
  void persistSaveData(save);
}

async function preloadMissingSketches(): Promise<void> {
  const obsEntries = Object.values(save.observations ?? {});
  for (const entry of obsEntries) {
    if (entry.hasSketch && !sketchCache[entry.id]) {
      const url = await loadSketchDataUrl(entry.id);
      if (url) sketchCache[entry.id] = url;
    }
  }
}

function openModal(kind: ModalKind): void {
  if (screen !== 'playing') return;
  audio.playUiClick();
  modal = kind;
  speechBubble = null;
  setTouchControls(false);

  if (kind === 'switch') overlays.openSwitchModal(save);
  else if (kind === 'encyclopedia') overlays.openEncyclopediaModal(save);
  else if (kind === 'journal') {
    overlays.setJournalTab('journal');
    overlays.openJournalModal(save, sketchCache);
    void preloadMissingSketches().then(() => {
      if (modal === 'journal') overlays.openJournalModal(save, sketchCache);
    });
  } else if (kind === 'report') {
    overlays.setJournalTab('report');
    overlays.openJournalModal(save, sketchCache);
  } else if (kind === 'map') overlays.openMapModal(save, currentArea);
  else if (kind === 'missions') overlays.openMissionsModal(save);
  else if (kind === 'observation_list') {
    overlays.openObservationList(save, sketchCache);
    void preloadMissingSketches().then(() => {
      if (modal === 'observation_list') overlays.openObservationList(save, sketchCache);
    });
  }
}

function closeModal(): void {
  if (modal === 'none') return;
  audio.playUiClick();
  modal = 'none';
  overlays.closeModal();
  if (screen === 'playing') {
    setTouchControls(true);
  }
}

function triggerAction(): void {
  if (screen !== 'playing') return;
  audio.unlock();

  if (modal === 'discovery') {
    closeModal();
    return;
  }
  if (modal !== 'none') return;

  if (speechBubble) {
    speechBubble = null;
    audio.playUiClick();
    return;
  }

  const nearby = findNearbyTarget();
  if (!nearby) return;

  if (nearby.kind === 'portal') {
    const p = nearby.portal;
    transitionToMap(p.toMap, p.destTx, p.destTy);
    return;
  }

  if (nearby.kind === 'discovery') {
    const d = nearby.discovery;
    const isNew = !save.discovered[d.id];
    let celebration: {
      newTitle?: ReturnType<typeof getDiscoveryTitleProgress>['current'];
      newRank?: ReturnType<typeof computeMeijinRank>['current'];
    } = {};

    if (isNew) {
      const prevDiscCount = Object.keys(save.discovered).length;
      const prevTitle = getDiscoveryTitleProgress(prevDiscCount).current;
      const prevRank = computeMeijinRank(save).current;

      save.discovered[d.id] = {
        id: d.id,
        discoveredBy: save.activeCharacter,
        area: d.area,
        timestamp: Date.now(),
      };
      pushJournal('discovery', `${d.name}を 発見！`, `${AREAS[d.area].name}で みつけた`);

      const nextTitle = getDiscoveryTitleProgress(prevDiscCount + 1).current;
      const nextRank = computeMeijinRank(save).current;
      if (nextTitle.minCount > prevTitle.minCount) {
        celebration.newTitle = nextTitle;
        pushJournal('rank', `${nextTitle.icon} 称号「${nextTitle.name}」を獲得！`, nextTitle.message);
      }
      if (nextRank.level > prevRank.level) {
        celebration.newRank = nextRank;
        pushJournal('rank', `${nextRank.icon} ランク${nextRank.grade}「${nextRank.name}」にアップ！`, nextRank.message);
      }

      audio.playDiscovery();
      spawnBurst(d.tx * TILE_SIZE + 24, d.ty * TILE_SIZE + 24, '#ffd147', 18);
      if (celebration.newTitle || celebration.newRank) {
        overlays.showCelebrationToast(celebration);
      }
      void persistSaveData(save);
    } else {
      audio.playExamine();
    }

    handleMissionEvent({
      kind: 'discover',
      discovery: d,
      season: save.season,
      weather: save.weather,
      timePeriod: getTimePeriod(save.timeMinutes).period,
    });

    modal = 'discovery';
    setTouchControls(false);
    overlays.updateHud(save, currentArea);
    overlays.openDiscoveryModal(
      d,
      save.activeCharacter,
      isNew,
      Boolean(save.clearedQuizzes[d.id]),
      celebration,
      Boolean(save.observations?.[`obs_${d.id}`]),
    );
  } else if (nearby.kind === 'townsperson') {
    const tp = nearby.townsperson;
    const tx = tp.tx * TILE_SIZE + 24;
    const ty = tp.ty * TILE_SIZE + 24;

    if (!save.talkedTownspeople.includes(tp.id)) {
      save.talkedTownspeople.push(tp.id);
      pushJournal('talk', `${tp.name}と おしゃべり`, `${AREAS[tp.area].name}で あった`);
      void persistSaveData(save);
    }
    handleMissionEvent({ kind: 'talk_townsperson', townspersonId: tp.id, area: tp.area });

    if (tp.opensMinigame) {
      audio.playTalk();
      openMinigame(tp.opensMinigame);
      return;
    }

    if (tp.opensBakery) {
      audio.playTalk();
      modal = 'bakery';
      setTouchControls(false);
      overlays.openBakeryModal(save, null);
      return;
    }

    const { period, label: timeLabel } = getTimePeriod(save.timeMinutes);
    const seasonInfo = SEASON_META[save.season];
    const weatherInfo = WEATHER_META[save.weather];
    const envLines: string[] = [];
    if (save.weather === 'rainy') {
      envLines.push('あめの ひは まちの うすいますや みずたまり、あまがえるが みつかりやすいよ！');
    }
    if (save.season === 'spring') envLines.push('はるの きせつは つくしや タンポポ、サクラが とっても きれいだね♪');
    else if (save.season === 'summer') envLines.push('なつは セミや ぬけがら、アジサイが みつけられる きせつだよ！');
    else if (save.season === 'autumn') envLines.push('あきは どんぐり・まつぼっくり・おちばを さがしてみよう！');
    else if (save.season === 'winter') envLines.push('ふゆの さむい あさは もりの しもの けっしょうが キラキラしてるよ！');

    const timeLines = tp.linesByTime?.[period] ?? [];
    const pool = [...envLines, ...timeLines, ...tp.lines];
    const idx = townspersonDialogueIndex[tp.id] ?? 0;
    townspersonDialogueIndex[tp.id] = idx + 1;
    const text = pool[idx % pool.length];

    speechBubble = {
      speakerId: tp.id,
      speakerName: tp.name,
      speakerSub: `${tp.role}・${seasonInfo.label}/${weatherInfo.label}/${timeLabel}`,
      color: tp.color,
      text,
      x: tx,
      y: ty,
      timer: 5.5,
    };
    audio.playTalk();
  } else {
    // Talk to town navigator (time-of-day + season + weather + location-aware dialogue variety!)
    const npcId = nearby.characterId;
    const npcDef = CHARACTERS[npcId];
    const pos = getNpcPosition(npcId);
    const { period, label: timeLabel } = getTimePeriod(save.timeMinutes);
    const seasonInfo = SEASON_META[save.season];
    const weatherInfo = WEATHER_META[save.weather];

    const undiscoveredInOwnArea = DISCOVERIES.filter(
      (item) => item.area === pos.area && !save.discovered[item.id] && isDiscoveryActiveNow(item, save.season, save.weather),
    );
    const anyUndiscovered = DISCOVERIES.filter(
      (item) => !save.discovered[item.id] && isDiscoveryActiveNow(item, save.season, save.weather),
    );

    const rainyNaviLines: Record<CharacterId, string> = {
      riku: 'アメの日は 広場に 水たまりが できるよ！ 雨水ますの はたらきや 虹も さがしてみよう！',
      sora: 'アメでも 探検は たのしいぜ！ ただし 川には 近づきすぎず、すべらないよう 気をつけような！',
      kai: '雨が ふると ミミズや カエルが 出てきやすくなるんだよ。雨粒と 光で 虹が できる しくみも 見てみて！',
      saku: 'あめ音が やさしいね♪ 商店街の アーケードの 下なら ぬれずに お買い物できるよ！',
      tsuki: 'あめの しずくを 浴びた 葉っぱや あじさい、とっても キラキラして きれいだよ！',
      nami: '雨の日は 道路の みぞや 雨水ますの しくみが よく わかるね。足もとに 気をつけて 歩こう！',
    };
    const seasonNaviLines: Record<SeasonKind, string> = {
      spring: 'はるは 川辺の つくし・公園の タンポポ・学校の サクラが 見ごろだよ！',
      summer: 'なつは 森の セミや セミのぬけがら、おうちの そばの アジサイが 元気いっぱい！',
      autumn: 'あきは 森の どんぐりや 松ぼっくり、公園の カラフルな 落ち葉を さがしてみよう！',
      winter: 'ふゆは 寒い 朝に 森の しもの結晶が キラキラ！ 商店街の ちょうちんも あたたかいね♪',
    };

    const turn = npcDialogueIndex[npcId]++;
    const timePool = npcDef.timeGreetings[period];
    const areaPool = npcDef.areaLines[pos.area] ?? npcDef.greetings;
    const cycle = turn % 5;
    let text: string;

    if (cycle === 0) {
      text = save.weather === 'rainy' ? rainyNaviLines[npcId] : seasonNaviLines[save.season];
    } else if (cycle === 1) {
      text = timePool[Math.floor(turn / 5) % timePool.length];
    } else if (cycle === 2) {
      text = areaPool[Math.floor(turn / 5) % areaPool.length];
    } else if (cycle === 3 && undiscoveredInOwnArea.length > 0) {
      text = npcDef.hintsByArea[pos.area];
    } else if (cycle === 3 && anyUndiscovered.length > 0) {
      const target = anyUndiscovered[turn % anyUndiscovered.length];
      text = npcDef.hintsByArea[target.area];
    } else {
      text = npcDef.greetings[Math.floor(turn / 5) % npcDef.greetings.length];
    }

    speechBubble = {
      speakerId: npcId,
      speakerName: npcDef.name,
      speakerSub: `${npcDef.trait}・${seasonInfo.label}/${weatherInfo.label}/${timeLabel}`,
      color: npcDef.color,
      text,
      x: pos.x,
      y: pos.y,
      timer: 5.5,
    };

    if (!save.talkedNpcs.includes(npcId)) {
      save.talkedNpcs.push(npcId);
      pushJournal('talk', `${npcDef.name}と おしゃべり`, `${AREAS[pos.area].name}で あった`);
      void persistSaveData(save);
    }
    handleMissionEvent({ kind: 'talk_npc', characterId: npcId });
    audio.playTalk();
  }
}

const overlays = new GameOverlays({
  onStartGame(selectedChar, mode) {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    audio.unlock();
    syncAudioEnvironment();
    audio.setEnabled(save.audioEnabled);
    save.activeCharacter = selectedChar;
    save.playMode = mode;
    screen = 'playing';
    modal = 'none';
    syncCameraWorldSize();
    camera.snapTo(save.playerX, save.playerY);
    currentArea = resolveCurrentArea();
    overlays.updateHud(save, currentArea);
    if (mode === 'mission') {
      openModal('missions');
    } else {
      overlays.showAreaBanner(currentArea);
      setTouchControls(true);
    }
    void persistSaveData(save);
  },
  onSelectCharacter(id) {
    if (id !== save.activeCharacter) {
      const prev = CHARACTERS[save.activeCharacter];
      const next = CHARACTERS[id];
      const nextSpot = getNpcPosition(id);
      save.activeCharacter = id;
      save.currentMap = 'town';
      save.playerX = nextSpot.x;
      save.playerY = nextSpot.y;
      syncCameraWorldSize();
      const prevArea = currentArea;
      currentArea = resolveCurrentArea();
      if (!save.visitedAreas.includes(currentArea)) {
        save.visitedAreas.push(currentArea);
        pushJournal('area', `${AREAS[currentArea].name}へ！`, AREAS[currentArea].subtitle);
      }
      pushJournal('switch', `${next.name}に 交代！`, `${prev.name}から バトンタッチ（${AREAS[currentArea].name}）`);
      camera.snapTo(save.playerX, save.playerY);
      spawnBurst(save.playerX, save.playerY, next.color, 16);
      syncAudioEnvironment();
      audio.playSwitch();
      if (currentArea !== prevArea) {
        overlays.showAreaBanner(currentArea);
      }
      handleMissionEvent({ kind: 'switch_char', characterId: id });
      void persistSaveData(save);
    }
    modal = 'none';
    overlays.closeModal();
    overlays.updateHud(save, currentArea);
    setTouchControls(true);
  },
  onOpenModal: openModal,
  onCloseModal: closeModal,
  onAction: triggerAction,
  onToggleAudio() {
    save.audioEnabled = !save.audioEnabled;
    if (save.audioEnabled) {
      audio.unlock();
      syncAudioEnvironment();
      audio.setEnabled(true);
      audio.playUiClick();
    } else {
      audio.setEnabled(false);
    }
    overlays.updateAudioToggleUi(save.audioEnabled);
    if (screen === 'playing') {
      overlays.updateHud(save, currentArea);
    }
    persistAudioEnabled(save.audioEnabled);
    void persistSaveData(save);
  },
  onCycleSeason() {
    audio.unlock();
    const order: SeasonKind[] = ['spring', 'summer', 'autumn', 'winter'];
    const next = order[(order.indexOf(save.season) + 1) % order.length];
    save.season = next;
    syncAudioEnvironment();
    audio.playSeasonSwitch(next);
    spawnBurst(save.playerX, save.playerY, next === 'spring' ? '#f472b6' : next === 'summer' ? '#22c55e' : next === 'autumn' ? '#f59e0b' : '#bae6fd', 14);
    handleMissionEvent({
      kind: 'set_env',
      season: save.season,
      weather: save.weather,
      timePeriod: getTimePeriod(save.timeMinutes).period,
    });
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onToggleWeather() {
    audio.unlock();
    const next: WeatherKind = save.weather === 'sunny' ? 'rainy' : 'sunny';
    save.weather = next;
    syncAudioEnvironment();
    audio.playWeatherSwitch(next);
    spawnBurst(save.playerX, save.playerY, next === 'rainy' ? '#38bdf8' : '#facc15', 14);
    handleMissionEvent({
      kind: 'set_env',
      season: save.season,
      weather: save.weather,
      timePeriod: getTimePeriod(save.timeMinutes).period,
    });
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onCycleTime() {
    audio.unlock();
    const curLabel = getTimePeriod(save.timeMinutes).label;
    const slots: { label: string; minutes: number }[] = [
      { label: 'あさ', minutes: 9 * 60 + 0 },
      { label: 'ひる', minutes: 13 * 60 + 30 },
      { label: 'ゆうがた', minutes: 17 * 60 + 0 },
      { label: 'よる', minutes: 19 * 60 + 30 },
    ];
    const idx = slots.findIndex((s) => s.label === curLabel);
    const next = slots[(idx + 1) % slots.length];
    save.timeMinutes = next.minutes;
    syncAudioEnvironment();
    audio.playTimeSwitch(save.timeMinutes);
    handleMissionEvent({
      kind: 'set_env',
      season: save.season,
      weather: save.weather,
      timePeriod: getTimePeriod(save.timeMinutes).period,
    });
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onStartQuiz(discoveryId, returnTo) {
    const disc = DISCOVERY_MAP[discoveryId];
    const quiz = QUIZ_MAP[discoveryId];
    if (!disc || !quiz) return;
    audio.playUiClick();
    modal = 'quiz';
    setTouchControls(false);
    overlays.openQuizModal(disc, quiz, save.activeCharacter, Boolean(save.clearedQuizzes[discoveryId]), returnTo);
  },
  onQuizCleared(discoveryId) {
    const disc = DISCOVERY_MAP[discoveryId];
    const firstClear = !save.clearedQuizzes[discoveryId];
    save.clearedQuizzes[discoveryId] = true;
    if (firstClear && disc) {
      pushJournal('quiz', `💡 ${disc.name}クイズ クリア！`, `${AREAS[disc.area].name}の 生活クイズに せいかい`);
      void persistSaveData(save);
    }
    handleMissionEvent({ kind: 'quiz', discoveryId });
    audio.playDiscovery();
    spawnBurst(save.playerX, save.playerY, '#47b870', 18);
  },
  onQuizWrong() {
    audio.playUiClick();
  },
  onBuyBread(breadId) {
    const item = BREAD_MENU.find((b) => b.id === breadId);
    if (!item || save.nicoCoins < item.price) return;
    save.nicoCoins -= item.price;
    save.boughtBreads.push(item.name);
    if (save.boughtBreads.length > 20) save.boughtBreads.shift();
    pushJournal('shop', `🥐 ${item.name}を お買い物！`, `商店街の パン屋さん（${item.price}ニコ）`);
    handleMissionEvent({ kind: 'buy_bread', breadId });
    audio.playDiscovery();
    spawnBurst(save.playerX, save.playerY, '#f08a24', 14);
    void persistSaveData(save);
    overlays.openBakeryModal(save, item.bakerReply);
  },
  onRefillCoins() {
    save.nicoCoins += 300;
    audio.playSwitch();
    void persistSaveData(save);
    overlays.openBakeryModal(save, 'おてつだい ありがとう！ まちの おかいものチケット 300ニコを プレゼントするよ♪');
  },
  onOpenMinigame(id) {
    openMinigame(id);
  },
  onMinigameCompleted(id, note) {
    const prev = save.completedMinigames[id];
    save.completedMinigames[id] = {
      id,
      count: (prev?.count ?? 0) + 1,
      completedBy: save.activeCharacter,
      note,
      timestamp: Date.now(),
    };
    const meta = MINIGAME_MAP[id];
    pushJournal('minigame', `${meta.icon} ${meta.title}を クリア！`, note);
    handleMissionEvent({ kind: 'minigame', minigameId: id });
    audio.playDiscovery();
    spawnBurst(save.playerX, save.playerY, '#22c55e', 22);
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onStartMission(missionId) {
    const mission = MISSION_MAP[missionId];
    if (!mission) return;
    save.playMode = 'mission';
    initActiveMissionState(mission, save, getTimePeriod(save.timeMinutes).period);
    modal = 'none';
    overlays.closeModal();
    overlays.updateHud(save, currentArea);
    setTouchControls(true);
    spawnBurst(save.playerX, save.playerY, '#f59e0b', 16);
    audio.playSwitch();
    void persistSaveData(save);
  },
  onSwitchPlayMode(mode) {
    save.playMode = mode;
    audio.playUiClick();
    if (modal === 'missions') {
      overlays.openMissionsModal(save);
    }
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onAbandonMission() {
    save.activeMission = null;
    audio.playUiClick();
    if (modal === 'missions') {
      overlays.openMissionsModal(save);
    }
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
  },
  onOpenObservationEditor(target) {
    if (screen !== 'playing') return;
    audio.playUiClick();
    modal = 'observation_editor';
    speechBubble = null;
    setTouchControls(false);
    const entry =
      target.entry ??
      (target.discovery ? save.observations?.[`obs_${target.discovery.id}`] : undefined);
    const openNow = (sketchUrl: string | null) => {
      if (modal !== 'observation_editor') return;
      overlays.openObservationEditor(
        {
          discovery: target.discovery,
          entry,
          isFree: target.isFree,
          currentArea,
          timeLabel: getTimePeriod(save.timeMinutes).label,
        },
        save,
        sketchUrl,
      );
    };
    if (entry?.hasSketch && !sketchCache[entry.id]) {
      void loadSketchDataUrl(entry.id).then((url) => {
        if (url) sketchCache[entry.id] = url;
        openNow(url);
      });
    } else {
      openNow(entry ? sketchCache[entry.id] ?? null : null);
    }
  },
  onSaveObservation(entry, sketchDataUrl) {
    const prevRank = computeMeijinRank(save).current;
    const isNewObs = !save.observations?.[entry.id];
    save.observations[entry.id] = entry;
    if (sketchDataUrl) {
      sketchCache[entry.id] = sketchDataUrl;
      void saveSketchDataUrl(entry.id, sketchDataUrl);
    } else {
      delete sketchCache[entry.id];
      void deleteSketchDataUrl(entry.id);
    }
    pushJournal(
      'observation',
      `🎨 「${entry.title}」のかんさつ日記`,
      `${AREAS[entry.area].name} ・ ${entry.memo || 'スケッチをきろく'}`,
    );
    const nextRank = computeMeijinRank(save).current;
    const newRank = isNewObs && nextRank.level > prevRank.level ? nextRank : undefined;
    if (newRank) {
      pushJournal('rank', `${newRank.icon} ランク${newRank.grade}「${newRank.name}」にアップ！`, newRank.message);
    }
    handleMissionEvent({
      kind: 'observation',
      entryId: entry.id,
      area: entry.area,
      category: entry.category,
    });
    audio.playDiscovery();
    spawnBurst(save.playerX, save.playerY, '#22c55e', 18);
    if (newRank) {
      overlays.showCelebrationToast({ newRank });
    }
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
    modal = 'observation_list';
    overlays.openObservationList(save, sketchCache, entry.title);
  },
  onDeleteObservation(obsId) {
    delete save.observations[obsId];
    delete sketchCache[obsId];
    void deleteSketchDataUrl(obsId);
    audio.playUiClick();
    overlays.updateHud(save, currentArea);
    void persistSaveData(save);
    if (modal === 'observation_list') {
      overlays.openObservationList(save, sketchCache);
    } else if (modal === 'journal') {
      overlays.openJournalModal(save, sketchCache);
    }
  },
  onPlayClick() {
    audio.playUiClick();
  },
  onPlaySuccess() {
    audio.playDiscovery();
  },
});

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  camera.resize(w, h);
}

function readMovementInput(): { ix: number; iy: number } {
  let ix = 0;
  let iy = 0;

  if (pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA')) ix -= 1;
  if (pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD')) ix += 1;
  if (pressedKeys.has('ArrowUp') || pressedKeys.has('KeyW')) iy -= 1;
  if (pressedKeys.has('ArrowDown') || pressedKeys.has('KeyS')) iy += 1;

  // Hardware gamepad polling
  if (typeof navigator.getGamepads === 'function') {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad) continue;
      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;
      if (Math.abs(axX) > 0.25) ix += Math.sign(axX);
      if (Math.abs(axY) > 0.25) iy += Math.sign(axY);
      if (pad.buttons[14]?.pressed) ix -= 1;
      if (pad.buttons[15]?.pressed) ix += 1;
      if (pad.buttons[12]?.pressed) iy -= 1;
      if (pad.buttons[13]?.pressed) iy += 1;
    }
  }

  ix = Math.max(-1, Math.min(1, ix));
  iy = Math.max(-1, Math.min(1, iy));

  if (ix !== 0 && iy !== 0) {
    const inv = 1 / Math.SQRT2;
    ix *= inv;
    iy *= inv;
  }
  return { ix, iy };
}

function stepGame(dt: number): void {
  if (paused) return;
  elapsedSec += dt;

  // Update particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 90 * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  if (screen === 'title') {
    // Gentle scenic pan around Central Plaza fountain
    camera.setWorldSize(townMap.cols * TILE_SIZE, townMap.rows * TILE_SIZE);
    const panX = 46 * TILE_SIZE + Math.sin(elapsedSec * 0.28) * 140;
    const panY = 36 * TILE_SIZE + Math.cos(elapsedSec * 0.22) * 55;
    camera.snapTo(panX, panY);
    return;
  }

  overlays.tickBanner(dt);
  overlays.tickToast(dt);

  if (speechBubble) {
    speechBubble.timer -= dt;
    if (speechBubble.timer <= 0) speechBubble = null;
  }

  // Advance gentle town clock (1 game hour every ~90 real seconds, looping 08:30 -> 21:00)
  if (modal === 'none') {
    const prevLabel = getTimePeriod(save.timeMinutes).label;
    save.timeMinutes += dt * 0.65;
    if (save.timeMinutes >= 21 * 60) {
      save.timeMinutes = 8 * 60 + 30;
    }
    if (getTimePeriod(save.timeMinutes).label !== prevLabel) {
      syncAudioEnvironment();
      overlays.updateHud(save, currentArea);
    }
  }

  if (modal === 'none') {
    let { ix, iy } = readMovementInput();
    if (ix !== 0 || iy !== 0) {
      // Manual input always wins over tap-to-move.
      tapMove = null;
    } else if (tapMove) {
      if (tapMove.mapId !== save.currentMap) {
        tapMove = null;
      } else {
        const wp = tapMove.path[tapMove.index];
        const wdx = wp.x - save.playerX;
        const wdy = wp.y - save.playerY;
        const wdist = Math.hypot(wdx, wdy);
        if (wdist < 9) {
          tapMove.index += 1;
          if (tapMove.index >= tapMove.path.length) tapMove = null;
        } else {
          ix = wdx / wdist;
          iy = wdy / wdist;
          if (Math.hypot(save.playerX - tapMove.lastX, save.playerY - tapMove.lastY) < 0.4) {
            tapMove.stillTime += dt;
            if (tapMove.stillTime > 1.2) tapMove = null;
          } else {
            tapMove.stillTime = 0;
          }
          tapMove.lastX = save.playerX;
          tapMove.lastY = save.playerY;
        }
      }
    }
    playerVx = ix * MOVE_SPEED;
    playerVy = iy * MOVE_SPEED;
    playerMoving = ix !== 0 || iy !== 0;

    if (playerMoving) {
      if (ix < -0.05) playerFacing = 'left';
      else if (ix > 0.05) playerFacing = 'right';

      const prevX = save.playerX;
      const prevY = save.playerY;
      const moved = moveWithCollision(
        save.playerX,
        save.playerY,
        playerVx * dt,
        playerVy * dt,
        getActiveMap(),
        getActiveColliders(),
      );
      save.playerX = moved.x;
      save.playerY = moved.y;
      playerWalkPhase += dt * 13;

      if (Math.hypot(save.playerX - prevX, save.playerY - prevY) > 0.3) {
        audio.playStep();
      }
      if (speechBubble && Math.hypot(save.playerX - speechBubble.x, save.playerY - speechBubble.y) > 130) {
        speechBubble = null;
      }

      const nextArea = resolveCurrentArea();
      if (nextArea !== currentArea) {
        currentArea = nextArea;
        if (!save.visitedAreas.includes(nextArea)) {
          save.visitedAreas.push(nextArea);
          pushJournal('area', `${AREAS[nextArea].name}へ！`, AREAS[nextArea].subtitle);
          void persistSaveData(save);
        }
        overlays.showAreaBanner(nextArea);
        overlays.updateHud(save, currentArea);
      }
    }
  } else {
    playerMoving = false;
    playerVx = 0;
    playerVy = 0;
    tapMove = null;
  }

  camera.follow(save.playerX, save.playerY, dt);
}

function renderFrame(): void {
  if (!pixelAssets) pixelAssets = createPixelAssets();

  const activeMapId: MapId = screen === 'title' ? 'town' : save.currentMap;
  const activeMap = MAPS[activeMapId];
  const nearby = screen === 'playing' && modal === 'none' ? findNearbyTarget() : null;
  overlays.updateContextPrompt(nearby, modal, screen);

  const renderChars: CharacterRenderState[] = [];

  for (const id of CHARACTER_ORDER) {
    if (id === save.activeCharacter) {
      renderChars.push({
        id,
        x: save.playerX,
        y: save.playerY,
        facing: playerFacing,
        moving: playerMoving,
        walkPhase: playerWalkPhase,
        isPlayer: true,
      });
    } else if (activeMapId === 'town') {
      const pos = getNpcPosition(id);
      const facingToPlayer =
        Math.hypot(save.playerX - pos.x, save.playerY - pos.y) < 120
          ? save.playerX < pos.x
            ? 'left'
            : 'right'
          : 'right';
      renderChars.push({
        id,
        x: pos.x,
        y: pos.y,
        facing: facingToPlayer,
        moving: false,
        walkPhase: 0,
        isPlayer: false,
      });
    }
  }

  const activeTownspeople = TOWNSPEOPLE.filter((tp) => (tp.mapId ?? 'town') === activeMapId);
  const activeDiscoveries = DISCOVERIES.filter((d) => (d.mapId ?? 'town') === activeMapId);

  ctx.clearRect(0, 0, camera.viewW, camera.viewH);
  drawWorld(
    ctx,
    camera,
    activeMap,
    activeMapId,
    ALL_PORTALS,
    pixelAssets,
    charImages,
    renderChars,
    activeTownspeople,
    activeDiscoveries,
    save.discovered,
    nearby,
    particles,
    speechBubble,
    elapsedSec,
    save.timeMinutes,
    propImages,
    save.weather,
    save.season,
    tapMove ? tapMove.path[tapMove.path.length - 1] : null,
  );

  // Sync window.game.state
  if (window.game) {
    const discCount = Object.keys(save.discovered).length;
    const rankInfo = computeMeijinRank(save);
    const titleInfo = getDiscoveryTitleProgress(discCount);
    window.game.state.screen = screen;
    window.game.state.score = discCount;
    window.game.state.activeCharacter = save.activeCharacter;
    window.game.state.playMode = save.playMode;
    window.game.state.activeMissionId = save.activeMission?.missionId ?? null;
    window.game.state.completedMissionCount = Object.keys(save.completedMissions ?? {}).length;
    window.game.state.observationCount = Object.keys(save.observations ?? {}).length;
    window.game.state.mapId = save.currentMap;
    window.game.state.area = currentArea;
    window.game.state.areaName = AREAS[currentArea].name;
    window.game.state.weather = save.weather;
    window.game.state.season = save.season;
    window.game.state.timeSlot = getTimePeriod(save.timeMinutes).label;
    window.game.state.discoveredCount = discCount;
    window.game.state.totalDiscoveries = DISCOVERIES.length;
    window.game.state.clearedQuizCount = Object.keys(save.clearedQuizzes).length;
    window.game.state.completedMinigameCount = Object.keys(save.completedMinigames).length;
    window.game.state.discoveryTitle = titleInfo.current.name;
    window.game.state.meijinRank = `ランク${rankInfo.current.grade} ${rankInfo.current.name}`;
    window.game.state.meijinPoints = rankInfo.points;
    window.game.state.audioEnabled = save.audioEnabled;
    window.game.state.modal = modal;
    window.game.state.player.x = Math.round(save.playerX);
    window.game.state.player.y = Math.round(save.playerY);
    window.game.state.player.vx = Math.round(playerVx);
    window.game.state.player.vy = Math.round(playerVy);
    window.game.state.player.facing = playerFacing;
  }
}

function handleFirstAudioGesture(): void {
  audio.unlock();
  syncAudioEnvironment();
}

window.addEventListener('pointerdown', handleFirstAudioGesture, { capture: true, passive: true });

// World position of the floating prompt bubble for a nearby target.
// Mirrors the marker positions drawn in renderer.ts.
function getNearbyMarkerPos(nearby: NearbyTarget): { x: number; y: number } {
  if (nearby.kind === 'discovery') {
    return { x: nearby.discovery.tx * TILE_SIZE + 24, y: nearby.discovery.ty * TILE_SIZE - 14 };
  }
  if (nearby.kind === 'portal') {
    return { x: nearby.portal.tx * TILE_SIZE + 24, y: nearby.portal.ty * TILE_SIZE - 18 };
  }
  if (nearby.kind === 'townsperson') {
    return { x: nearby.townsperson.tx * TILE_SIZE + 24, y: nearby.townsperson.ty * TILE_SIZE - 78 };
  }
  const pos = getNpcPosition(nearby.characterId);
  return { x: pos.x, y: pos.y - 110 };
}

// Tap-to-move: tapping the map walks there (pathfinding around obstacles);
// tapping the floating prompt bubble opens it, just like the action button.
canvas.addEventListener('pointerdown', (e) => {
  if (screen !== 'playing' || modal !== 'none') return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const wx = camera.x + ((e.clientX - rect.left) / rect.width) * camera.viewW;
  const wy = camera.y + ((e.clientY - rect.top) / rect.height) * camera.viewH;

  const nearby = findNearbyTarget();
  if (nearby && !speechBubble) {
    const mp = getNearbyMarkerPos(nearby);
    if (Math.hypot(wx - mp.x, wy - mp.y) <= 44) {
      tapMove = null;
      triggerAction();
      return;
    }
  }

  const path = findTapPath(getActiveMap(), getActiveColliders(), save.playerX, save.playerY, wx, wy);
  if (path && path.length > 0) {
    tapMove = {
      path,
      index: 0,
      mapId: save.currentMap,
      stillTime: 0,
      lastX: save.playerX,
      lastY: save.playerY,
    };
  }
});
window.addEventListener('touchstart', handleFirstAudioGesture, { capture: true, passive: true });

window.addEventListener('keydown', (e) => {
  handleFirstAudioGesture();
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    if (e.code === 'Escape' && modal !== 'none') closeModal();
    return;
  }

  pressedKeys.add(e.code);
  pressedKeys.add(e.key);

  if (e.code === 'Space' || e.code === 'Enter') {
    if (screen === 'title') {
      e.preventDefault();
      document.getElementById('btn-start-game')?.click();
    } else if (screen === 'playing') {
      e.preventDefault();
      triggerAction();
    }
  } else if (e.code === 'KeyM' || e.code === 'Tab' || e.key === 'm' || e.key === 'M') {
    if (screen === 'playing') {
      e.preventDefault();
      if (modal === 'switch') closeModal();
      else if (modal === 'none') openModal('switch');
    }
  } else if (e.code === 'KeyT' || e.key === 't' || e.key === 'T') {
    if (screen === 'playing') {
      e.preventDefault();
      if (modal === 'map') closeModal();
      else if (modal === 'none') openModal('map');
    }
  } else if (e.code === 'Escape') {
    if (modal !== 'none') closeModal();
  }
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.code);
  pressedKeys.delete(e.key);
});

window.addEventListener('blur', () => pressedKeys.clear());
window.addEventListener('resize', resizeCanvas);

// Expose deterministic game handle for pf-playtest and debugging
window.game = {
  state: {
    screen: 'title',
    score: 0,
    lives: 1,
    activeCharacter: save.activeCharacter,
    playMode: save.playMode,
    activeMissionId: null,
    completedMissionCount: 0,
    observationCount: 0,
    mapId: save.currentMap,
    area: currentArea,
    areaName: AREAS[currentArea].name,
    weather: save.weather,
    season: save.season,
    timeSlot: getTimePeriod(save.timeMinutes).label,
    discoveredCount: 0,
    totalDiscoveries: DISCOVERIES.length,
    clearedQuizCount: 0,
    completedMinigameCount: 0,
    audioEnabled: save.audioEnabled,
    modal: 'none',
    player: {
      x: Math.round(save.playerX),
      y: Math.round(save.playerY),
      vx: 0,
      vy: 0,
      facing: 'right',
    },
  },
  sim(seconds: number) {
    const steps = Math.max(1, Math.round(seconds * 60));
    const dt = 1 / 60;
    for (let i = 0; i < steps; i++) {
      stepGame(dt);
    }
    renderFrame();
  },
  pause() {
    paused = true;
  },
  resume() {
    paused = false;
  },
};

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  stepGame(dt);
  renderFrame();
  requestAnimationFrame(loop);
}

async function boot(): Promise<void> {
  resizeCanvas();
  pixelAssets = createPixelAssets();
  overlays.renderTitle(save);
  setTouchControls(false);

  // Hydrate saved state asynchronously so title renders immediately
  const hydrated = await loadSaveData();
  if (screen === 'title') {
    const needsTitleRefresh =
      hydrated.activeCharacter !== save.activeCharacter ||
      hydrated.audioEnabled !== save.audioEnabled ||
      Object.keys(hydrated.discovered).length !== Object.keys(save.discovered).length ||
      Object.keys(hydrated.completedMissions ?? {}).length !== Object.keys(save.completedMissions ?? {}).length ||
      Object.keys(hydrated.observations ?? {}).length !== Object.keys(save.observations ?? {}).length;
    save = hydrated;
    currentArea = resolveCurrentArea();
    syncAudioEnvironment();
    audio.setEnabled(save.audioEnabled);
    if (needsTitleRefresh) {
      overlays.renderTitle(save);
    }
  }
  void preloadMissingSketches();

  registerAutoSave(() => save);
  requestAnimationFrame(loop);
}

void boot();

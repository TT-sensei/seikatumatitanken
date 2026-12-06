import type {
  ActiveMissionState,
  AreaId,
  CharacterId,
  DiscoveryRecord,
  MapId,
  MinigameId,
  MinigameRecord,
  MissionRecord,
  ObservationEntry,
  PlayMode,
  SaveData,
  SeasonKind,
  WeatherKind,
} from './types';

const SAVE_KEY = 'navi_town_save_v1';
const AUDIO_PREF_KEY = 'navi_town_audio_enabled';
const SKETCH_KEY_PREFIX = 'navi_sketch_';
const memoryFallback = new Map<string, string>();

export function persistAudioEnabled(enabled: boolean): void {
  const val = enabled ? '1' : '0';
  try {
    window.localStorage.setItem(AUDIO_PREF_KEY, val);
  } catch {
    memoryFallback.set(AUDIO_PREF_KEY, val);
  }
}

function readLocalAudioEnabled(): boolean | null {
  try {
    const raw = window.localStorage.getItem(AUDIO_PREF_KEY);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    const mem = memoryFallback.get(AUDIO_PREF_KEY);
    if (mem === '1' || mem === 'true') return true;
    if (mem === '0' || mem === 'false') return false;
  }
  return null;
}

const VALID_CHARS: CharacterId[] = ['riku', 'sora', 'kai', 'saku', 'tsuki', 'nami'];
const VALID_WEATHERS: WeatherKind[] = ['sunny', 'rainy'];
const VALID_SEASONS: SeasonKind[] = ['spring', 'summer', 'autumn', 'winter'];
const VALID_OBS_CATS: ObservationEntry['category'][] = ['creatures', 'plants', 'wonders', 'free'];
const VALID_AREAS: AreaId[] = [
  'forest',
  'riverside',
  'library',
  'park',
  'plaza',
  'school',
  'school_inside',
  'residential',
  'home_inside',
  'shopping',
  'station',
];

export function createDefaultSave(): SaveData {
  return {
    schemaVersion: 6,
    activeCharacter: 'riku',
    currentMap: 'town',
    // Start in Central Plaza (middle-center of the 3x3 town) right below the fountain promenade
    playerX: 46 * 48 + 24,
    playerY: 38 * 48 + 24,
    townX: 46 * 48 + 24,
    townY: 38 * 48 + 24,
    discovered: {},
    clearedQuizzes: {},
    completedMinigames: {},
    visitedAreas: ['plaza'],
    talkedNpcs: [],
    talkedTownspeople: [],
    nicoCoins: 500,
    boughtBreads: [],
    journal: [],
    audioEnabled: true,
    timeMinutes: 9 * 60 + 30,
    weather: 'sunny',
    season: 'spring',
    playMode: 'free',
    activeMission: null,
    completedMissions: {},
    observations: {},
  };
}

function hydrateSave(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<SaveData>;

  const activeCharacter: CharacterId = VALID_CHARS.includes(r.activeCharacter as CharacterId)
    ? (r.activeCharacter as CharacterId)
    : def.activeCharacter;

  const currentMap: MapId =
    r.currentMap === 'school_inside'
      ? 'school_inside'
      : r.currentMap === 'home_inside'
        ? 'home_inside'
        : 'town';

  const discovered: Record<string, DiscoveryRecord> = {};
  if (r.discovered && typeof r.discovered === 'object') {
    for (const [k, v] of Object.entries(r.discovered)) {
      if (v && typeof v === 'object' && typeof v.id === 'string') {
        discovered[k] = {
          id: v.id,
          discoveredBy: VALID_CHARS.includes(v.discoveredBy as CharacterId)
            ? (v.discoveredBy as CharacterId)
            : 'riku',
          area: VALID_AREAS.includes(v.area as AreaId) ? (v.area as AreaId) : 'plaza',
          timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now(),
        };
      }
    }
  }

  const clearedQuizzes: Record<string, boolean> = {};
  if (r.clearedQuizzes && typeof r.clearedQuizzes === 'object') {
    for (const [k, v] of Object.entries(r.clearedQuizzes)) {
      if (v === true) clearedQuizzes[k] = true;
    }
  }

  const completedMinigames: Record<string, MinigameRecord> = {};
  if (r.completedMinigames && typeof r.completedMinigames === 'object') {
    for (const [k, v] of Object.entries(r.completedMinigames)) {
      if (v && typeof v === 'object' && typeof v.id === 'string') {
        completedMinigames[k] = {
          id: v.id as MinigameId,
          count: Number.isFinite(v.count) ? Math.max(1, Math.floor(v.count)) : 1,
          completedBy: VALID_CHARS.includes(v.completedBy as CharacterId)
            ? (v.completedBy as CharacterId)
            : 'riku',
          note: typeof v.note === 'string' ? v.note : '',
          timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now(),
        };
      }
    }
  }

  const visitedAreas: AreaId[] = Array.isArray(r.visitedAreas)
    ? r.visitedAreas.filter((a): a is AreaId => VALID_AREAS.includes(a as AreaId))
    : [...def.visitedAreas];
  if (visitedAreas.length === 0) visitedAreas.push('plaza');

  const talkedNpcs: CharacterId[] = Array.isArray(r.talkedNpcs)
    ? r.talkedNpcs.filter((c): c is CharacterId => VALID_CHARS.includes(c as CharacterId))
    : [];

  const talkedTownspeople: string[] = Array.isArray(r.talkedTownspeople)
    ? r.talkedTownspeople.filter((s): s is string => typeof s === 'string')
    : [];

  const boughtBreads: string[] = Array.isArray(r.boughtBreads)
    ? r.boughtBreads.filter((s): s is string => typeof s === 'string')
    : [];

  const nicoCoins = Number.isFinite(r.nicoCoins) ? Math.max(0, Math.floor(r.nicoCoins as number)) : def.nicoCoins;

  const journal = Array.isArray(r.journal) ? r.journal.slice(0, 60) : [];

  const isLegacyV1 = (r.schemaVersion ?? 1) < 2;
  let playerX = Number.isFinite(r.playerX) ? (r.playerX as number) : def.playerX;
  let playerY = Number.isFinite(r.playerY) ? (r.playerY as number) : def.playerY;
  if (isLegacyV1 && Number.isFinite(r.playerY)) {
    playerY += 24 * 48;
  }
  const maxX = currentMap === 'school_inside' ? 35 * 48 : currentMap === 'home_inside' ? 27 * 48 : 95 * 48;
  const maxY = currentMap === 'school_inside' ? 23 * 48 : currentMap === 'home_inside' ? 19 * 48 : 71 * 48;
  if (playerX < 48 || playerX > maxX || playerY < 48 || playerY > maxY) {
    playerX =
      currentMap === 'school_inside'
        ? 17.5 * 48 + 24
        : currentMap === 'home_inside'
          ? 13.5 * 48 + 24
          : def.playerX;
    playerY =
      currentMap === 'school_inside'
        ? 20 * 48 + 24
        : currentMap === 'home_inside'
          ? 16.5 * 48 + 24
          : def.playerY;
  }

  const weather: WeatherKind = VALID_WEATHERS.includes(r.weather as WeatherKind)
    ? (r.weather as WeatherKind)
    : def.weather;
  const season: SeasonKind = VALID_SEASONS.includes(r.season as SeasonKind)
    ? (r.season as SeasonKind)
    : def.season;

  const playMode: PlayMode = r.playMode === 'mission' ? 'mission' : 'free';

  let activeMission: ActiveMissionState | null = null;
  if (r.activeMission && typeof r.activeMission === 'object' && typeof r.activeMission.missionId === 'string') {
    const stepCounts: Record<string, number> = {};
    if (r.activeMission.stepCounts && typeof r.activeMission.stepCounts === 'object') {
      for (const [sk, sv] of Object.entries(r.activeMission.stepCounts)) {
        if (Number.isFinite(sv)) stepCounts[sk] = Math.max(0, Math.floor(sv));
      }
    }
    const matchedKeys: Record<string, string[]> = {};
    if (r.activeMission.matchedKeys && typeof r.activeMission.matchedKeys === 'object') {
      for (const [mk, mv] of Object.entries(r.activeMission.matchedKeys)) {
        if (Array.isArray(mv)) {
          matchedKeys[mk] = mv.filter((s): s is string => typeof s === 'string');
        }
      }
    }
    activeMission = {
      missionId: r.activeMission.missionId,
      stepCounts,
      matchedKeys,
      startedAt: Number.isFinite(r.activeMission.startedAt) ? r.activeMission.startedAt : Date.now(),
    };
  }

  const completedMissions: Record<string, MissionRecord> = {};
  if (r.completedMissions && typeof r.completedMissions === 'object') {
    for (const [k, v] of Object.entries(r.completedMissions)) {
      if (v && typeof v === 'object' && typeof v.id === 'string') {
        completedMissions[k] = {
          id: v.id,
          count: Number.isFinite(v.count) ? Math.max(1, Math.floor(v.count)) : 1,
          completedBy: VALID_CHARS.includes(v.completedBy as CharacterId) ? (v.completedBy as CharacterId) : 'riku',
          timestamp: Number.isFinite(v.timestamp) ? v.timestamp : Date.now(),
        };
      }
    }
  }

  const observations: Record<string, ObservationEntry> = {};
  if (r.observations && typeof r.observations === 'object') {
    for (const [k, v] of Object.entries(r.observations)) {
      if (v && typeof v === 'object' && typeof v.id === 'string' && typeof v.title === 'string') {
        observations[k] = {
          id: v.id,
          discoveryId: typeof v.discoveryId === 'string' ? v.discoveryId : undefined,
          title: v.title,
          category: VALID_OBS_CATS.includes(v.category as ObservationEntry['category'])
            ? (v.category as ObservationEntry['category'])
            : 'free',
          area: VALID_AREAS.includes(v.area as AreaId) ? (v.area as AreaId) : 'plaza',
          season: VALID_SEASONS.includes(v.season as SeasonKind) ? (v.season as SeasonKind) : 'spring',
          weather: VALID_WEATHERS.includes(v.weather as WeatherKind) ? (v.weather as WeatherKind) : 'sunny',
          timeLabel: typeof v.timeLabel === 'string' ? v.timeLabel : 'あさ',
          characterId: VALID_CHARS.includes(v.characterId as CharacterId) ? (v.characterId as CharacterId) : 'riku',
          stamps: Array.isArray(v.stamps) ? v.stamps.filter((s): s is string => typeof s === 'string').slice(0, 10) : [],
          soundNote: typeof v.soundNote === 'string' ? v.soundNote.slice(0, 80) : '',
          memo: typeof v.memo === 'string' ? v.memo.slice(0, 320) : '',
          hasSketch: Boolean(v.hasSketch),
          createdAt: Number.isFinite(v.createdAt) ? v.createdAt : Date.now(),
          updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now(),
        };
      }
    }
  }

  return {
    schemaVersion: 6,
    activeCharacter,
    currentMap,
    playerX,
    playerY,
    townX: Number.isFinite(r.townX) ? (r.townX as number) : def.townX,
    townY: Number.isFinite(r.townY) ? (r.townY as number) : def.townY,
    discovered,
    clearedQuizzes,
    completedMinigames,
    visitedAreas,
    talkedNpcs,
    talkedTownspeople,
    nicoCoins,
    boughtBreads,
    journal,
    audioEnabled: typeof r.audioEnabled === 'boolean' ? r.audioEnabled : true,
    timeMinutes: Number.isFinite(r.timeMinutes) ? (r.timeMinutes as number) : def.timeMinutes,
    weather,
    season,
    playMode,
    activeMission,
    completedMissions,
    observations,
  };
}

export async function loadSaveData(): Promise<SaveData> {
  const localAudio = readLocalAudioEnabled();
  const applyLocalAudioFallback = (save: SaveData, hasStoredSave: boolean): SaveData => {
    if (!hasStoredSave && localAudio !== null) {
      save.audioEnabled = localAudio;
    }
    return save;
  };

  try {
    const rawStr = window.localStorage.getItem(SAVE_KEY);
    if (rawStr) return applyLocalAudioFallback(hydrateSave(JSON.parse(rawStr)), true);
  } catch {
    const mem = memoryFallback.get(SAVE_KEY);
    if (mem) {
      try {
        return applyLocalAudioFallback(hydrateSave(JSON.parse(mem)), true);
      } catch {
        return applyLocalAudioFallback(createDefaultSave(), false);
      }
    }
  }
  return applyLocalAudioFallback(createDefaultSave(), false);
}

export async function persistSaveData(data: SaveData): Promise<void> {
  persistAudioEnabled(data.audioEnabled);
  const serialized = JSON.stringify(data);
  try {
    window.localStorage.setItem(SAVE_KEY, serialized);
  } catch {
    memoryFallback.set(SAVE_KEY, serialized);
  }
}

export async function loadSketchDataUrl(obsId: string): Promise<string | null> {
  const key = `${SKETCH_KEY_PREFIX}${obsId}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw && raw.startsWith('data:image/')) return raw;
  } catch {
    const mem = memoryFallback.get(key);
    if (mem && mem.startsWith('data:image/')) return mem;
  }
  return null;
}

export async function saveSketchDataUrl(obsId: string, dataUrl: string): Promise<void> {
  const key = `${SKETCH_KEY_PREFIX}${obsId}`;
  try {
    window.localStorage.setItem(key, dataUrl);
  } catch {
    memoryFallback.set(key, dataUrl);
  }
}

export async function deleteSketchDataUrl(obsId: string): Promise<void> {
  const key = `${SKETCH_KEY_PREFIX}${obsId}`;
  try {
    window.localStorage.removeItem(key);
  } catch {
    memoryFallback.delete(key);
  }
}

export function registerAutoSave(getSnapshot: () => SaveData): () => void {
  const onBeforeUnload = () => {
    const serialized = JSON.stringify(getSnapshot());
    try {
      window.localStorage.setItem(SAVE_KEY, serialized);
    } catch {
      memoryFallback.set(SAVE_KEY, serialized);
    }
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
}

// ==================== タッチ操作ボタン（自前実装） ====================

let touchControlsBound = false;

function ensureTouchControls(): HTMLElement | null {
  const el = document.getElementById('touch-controls');
  if (!el) return null;
  if (!touchControlsBound) {
    touchControlsBound = true;
    const send = (type: 'keydown' | 'keyup', key: string, code: string) => {
      window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
    };
    el.querySelectorAll<HTMLButtonElement>('button[data-key]').forEach((btn) => {
      const key = btn.dataset.key ?? '';
      const code = btn.dataset.code ?? '';
      const down = (e: Event) => {
        e.preventDefault();
        btn.classList.add('is-pressed');
        send('keydown', key, code);
      };
      const up = (e: Event) => {
        e.preventDefault();
        if (btn.classList.contains('is-pressed')) {
          btn.classList.remove('is-pressed');
          send('keyup', key, code);
        }
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }
  return el;
}

function releaseTouchControls(el: HTMLElement): void {
  el.querySelectorAll<HTMLButtonElement>('button.is-pressed').forEach((btn) => {
    btn.classList.remove('is-pressed');
    window.dispatchEvent(
      new KeyboardEvent('keyup', {
        key: btn.dataset.key ?? '',
        code: btn.dataset.code ?? '',
        bubbles: true,
      }),
    );
  });
}

export function setTouchControls(active: boolean): void {
  const el = ensureTouchControls();
  if (!el) return;
  const touchCapable = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  if (active && touchCapable) {
    el.classList.add('is-visible');
  } else {
    releaseTouchControls(el);
    el.classList.remove('is-visible');
  }
}

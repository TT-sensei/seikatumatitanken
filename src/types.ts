export type AreaId =
  | 'forest'
  | 'riverside'
  | 'library'
  | 'park'
  | 'plaza'
  | 'school'
  | 'school_inside'
  | 'residential'
  | 'home_inside'
  | 'shopping'
  | 'station';

export type MapId = 'town' | 'school_inside' | 'home_inside';

export type CharacterId = 'riku' | 'sora' | 'kai' | 'saku' | 'tsuki' | 'nami';

export type DiscoveryCategory = 'creatures' | 'plants' | 'equipment' | 'town' | 'wonders';

export type MechanismDiagramId =
  | 'manhole_sewer'
  | 'rain_drain'
  | 'electricity_grid'
  | 'water_supply'
  | 'traffic_signal'
  | 'curve_mirror_reflect'
  | 'tactile_braille'
  | 'rainbow_prism'
  | 'fridge_cooling'
  | 'evacuation_diff'
  | 'plant_dandelion'
  | 'pinecone_humidity'
  | 'frog_lifecycle'
  | 'fish_gills'
  | 'water_evaporation'
  | 'thermos_vacuum';

export type LearningDomain =
  | 'self_life'
  | 'family_life'
  | 'food_life'
  | 'clothing_life'
  | 'housing_life'
  | 'community'
  | 'traffic_safety'
  | 'nature'
  | 'consumer_eco'
  | 'people';

export type MinigameId =
  | 'supermarket'
  | 'cooking'
  | 'cleaning'
  | 'morning_routine'
  | 'trash_sort'
  | 'safe_crossing'
  | 'job_firefighter'
  | 'job_police'
  | 'job_delivery'
  | 'mail_sorting'
  | 'bike_check'
  | 'flower_bouquet'
  | 'librarian_sort';

export type TimePeriod = 'morning' | 'afternoon' | 'evening';

export type WeatherKind = 'sunny' | 'rainy';

export type SeasonKind = 'spring' | 'summer' | 'autumn' | 'winter';

export type PlayMode = 'free' | 'mission';

export type MissionCategory =
  | 'safety'
  | 'nature'
  | 'life'
  | 'shop_job'
  | 'town_public'
  | 'navi_wonders';

export type MissionDifficulty = 1 | 2 | 3;

export type MissionStepMatcher =
  | {
      kind: 'discover';
      discoveryIds?: string[];
      area?: AreaId;
      category?: DiscoveryCategory;
      domain?: LearningDomain;
      distinctAreas?: boolean;
      season?: SeasonKind;
      weather?: WeatherKind;
      timePeriod?: TimePeriod;
    }
  | {
      kind: 'quiz';
      area?: AreaId;
      domain?: LearningDomain;
      category?: DiscoveryCategory;
      discoveryIds?: string[];
    }
  | {
      kind: 'minigame';
      minigameIds: MinigameId[];
    }
  | {
      kind: 'talk_npc';
      characterIds?: CharacterId[];
    }
  | {
      kind: 'talk_townsperson';
      townspersonIds?: string[];
      area?: AreaId;
    }
  | {
      kind: 'buy_bread';
    }
  | {
      kind: 'switch_char';
    }
  | {
      kind: 'set_env';
      season?: SeasonKind;
      weather?: WeatherKind;
      timePeriod?: TimePeriod;
    }
  | {
      kind: 'observation';
      area?: AreaId;
      category?: 'creatures' | 'plants' | 'wonders' | 'free';
    };

export interface MissionStepDef {
  id: string;
  label: string;
  hint: string;
  targetCount: number;
  matcher: MissionStepMatcher;
}

export interface MissionDef {
  id: string;
  title: string;
  icon: string;
  category: MissionCategory;
  difficulty: MissionDifficulty;
  subjectLabel: string;
  description: string;
  recommendedArea?: AreaId;
  rewardCoins: number;
  clearMessage: string;
  steps: MissionStepDef[];
}

export interface MissionRecord {
  id: string;
  count: number;
  completedBy: CharacterId;
  timestamp: number;
}

export interface ActiveMissionState {
  missionId: string;
  stepCounts: Record<string, number>;
  matchedKeys: Record<string, string[]>;
  startedAt: number;
}

export interface ObservationEntry {
  id: string;
  discoveryId?: string;
  title: string;
  category: 'creatures' | 'plants' | 'wonders' | 'free';
  area: AreaId;
  season: SeasonKind;
  weather: WeatherKind;
  timeLabel: string;
  characterId: CharacterId;
  stamps: string[];
  soundNote: string;
  memo: string;
  hasSketch: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ModalKind =
  | 'none'
  | 'switch'
  | 'encyclopedia'
  | 'journal'
  | 'report'
  | 'discovery'
  | 'map'
  | 'quiz'
  | 'bakery'
  | 'missions'
  | 'observation_list'
  | 'observation_editor'
  | MinigameId;

export interface PortalDef {
  id: string;
  label: string;
  sublabel: string;
  actionLabel: string;
  fromMap: MapId;
  toMap: MapId;
  tx: number;
  ty: number;
  destTx: number;
  destTy: number;
  range?: number;
}

export interface AreaInfo {
  id: AreaId;
  name: string;
  subtitle: string;
  accent: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  shortName: string;
  trait: string;
  specialty: string;
  specialtyTheme: string;
  specialtyDomains: LearningDomain[];
  specialtyTip: string;
  color: string;
  bgTint: string;
  imagePath: string;
  facePath: string;
  intro: string;
  /** Home/schedule coordinates in tile units */
  spots: Record<TimePeriod, { area: AreaId; tx: number; ty: number; note: string }>;
  greetings: string[];
  timeGreetings: Record<TimePeriod, string[]>;
  areaLines: Record<AreaId, string[]>;
  hintsByArea: Record<AreaId, string>;
}

export interface TownspersonDef {
  id: string;
  name: string;
  role: string;
  area: AreaId;
  mapId?: MapId;
  tx: number;
  ty: number;
  spriteType: string;
  color: string;
  lines: string[];
  linesByTime?: Record<TimePeriod, string[]>;
  opensBakery?: boolean;
  opensMinigame?: MinigameId;
}

export interface DiscoveryDef {
  id: string;
  name: string;
  category: DiscoveryCategory;
  domain?: LearningDomain;
  minigameId?: MinigameId;
  diagramId?: MechanismDiagramId;
  seasons?: SeasonKind[];
  weathers?: WeatherKind[];
  area: AreaId;
  mapId?: MapId;
  tx: number;
  ty: number;
  range?: number;
  propType: string;
  summary: string;
  trivia: string;
  comments: Record<CharacterId, string>;
}

export interface QuizDef {
  discoveryId: string;
  domain?: LearningDomain;
  diagramId?: MechanismDiagramId;
  question: string;
  choices: [string, string, string];
  correctIndex: 0 | 1 | 2;
  explanation: string;
  wrongReasons?: [string, string, string];
}

export interface BadgeDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
}

export interface DiscoveryRecord {
  id: string;
  discoveredBy: CharacterId;
  area: AreaId;
  timestamp: number;
}

export interface MinigameRecord {
  id: MinigameId;
  count: number;
  completedBy: CharacterId;
  note: string;
  timestamp: number;
}

export interface JournalEntry {
  kind: 'discovery' | 'area' | 'talk' | 'switch' | 'quiz' | 'shop' | 'minigame' | 'rank' | 'mission' | 'observation';
  title: string;
  detail: string;
  characterId: CharacterId;
  area: AreaId;
  timeLabel: string;
}

export interface PropCollider {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WorldProp {
  id: string;
  type: string;
  tx: number;
  ty: number;
  wTiles: number;
  hTiles: number;
  solid?: boolean;
  colliderInset?: { top?: number; bottom?: number; left?: number; right?: number };
  label?: string;
}

export interface SaveData {
  schemaVersion: number;
  activeCharacter: CharacterId;
  currentMap: MapId;
  playerX: number;
  playerY: number;
  townX?: number;
  townY?: number;
  discovered: Record<string, DiscoveryRecord>;
  clearedQuizzes: Record<string, boolean>;
  completedMinigames: Record<string, MinigameRecord>;
  visitedAreas: AreaId[];
  talkedNpcs: CharacterId[];
  talkedTownspeople: string[];
  nicoCoins: number;
  boughtBreads: string[];
  journal: JournalEntry[];
  audioEnabled: boolean;
  timeMinutes: number;
  weather: WeatherKind;
  season: SeasonKind;
  playMode: PlayMode;
  activeMission: ActiveMissionState | null;
  completedMissions: Record<string, MissionRecord>;
  observations: Record<string, ObservationEntry>;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    score: number;
    lives: number;
    activeCharacter: CharacterId;
    playMode: PlayMode;
    activeMissionId: string | null;
    completedMissionCount: number;
    observationCount: number;
    mapId: MapId;
    area: AreaId;
    areaName: string;
    weather: WeatherKind;
    season: SeasonKind;
    timeSlot: string;
    discoveredCount: number;
    totalDiscoveries: number;
    clearedQuizCount: number;
    completedMinigameCount: number;
    discoveryTitle?: string;
    meijinRank?: string;
    meijinPoints?: number;
    audioEnabled: boolean;
    modal: ModalKind;
    player: {
      x: number;
      y: number;
      vx: number;
      vy: number;
      facing: 'left' | 'right';
    };
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave?(
          callback: (reason: string) => Record<string, unknown> | unknown | void | Promise<Record<string, unknown> | unknown | void>,
          options?: { intervalMs?: number; key?: string },
        ): () => void;
      };
      gamepad?: {
        setControls(controls: {
          dpad?: true | 'arrows' | 'wasd';
          a?: true | string | { label: string; key: string };
          b?: true | string | { label: string; key: string };
          x?: true | string | { label: string; key: string };
          y?: true | string | { label: string; key: string };
          look?: (dx: number, dy: number) => void;
          zoom?: true;
        } | null): void;
      };
    };
  }
}

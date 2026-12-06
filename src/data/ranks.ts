import type {
  DiscoveryCategory,
  DiscoveryDef,
  LearningDomain,
  MinigameId,
  QuizDef,
  SaveData,
} from '../types';
import {
  BADGES,
  CATEGORY_ICONS,
  CATEGORY_LABELS,
  DOMAIN_ICONS,
  DOMAIN_LABELS,
  DOMAIN_ORDER,
  getDiscoveryDomain,
  MINIGAME_LIST,
} from './badges';
import { AREAS } from './characters';
import { DISCOVERIES, DISCOVERY_MAP } from './discoveries';
import { MISSIONS } from './missions';
import { QUIZZES, QUIZ_MAP } from './quizzes';

export interface DiscoveryTitleDef {
  id: string;
  minCount: number;
  name: string;
  icon: string;
  color: string;
  bgColor: string;
  message: string;
}

export const DISCOVERY_TITLES: DiscoveryTitleDef[] = [
  {
    id: 'apprentice',
    minCount: 0,
    name: 'みならい探検家',
    icon: '🌱',
    color: '#15803d',
    bgColor: '#dcfce7',
    message: 'これから まちの ふしぎや いきものを いっぱい みつけよう！',
  },
  {
    id: 'town_explorer',
    minCount: 10,
    name: 'まちのたんけんか',
    icon: '🧭',
    color: '#0369a1',
    bgColor: '#e0f2fe',
    message: '10こ 発見！ まちを あるく たのしさに めざめたね！',
  },
  {
    id: 'nature_doctor',
    minCount: 30,
    name: 'しぜんはかせ',
    icon: '🌿',
    color: '#15803d',
    bgColor: '#bbf7d0',
    message: '30こ 発見！ いきものや しょくぶつに とても くわしくなったね！',
  },
  {
    id: 'life_expert',
    minCount: 60,
    name: 'せいかつのたつじん',
    icon: '💡',
    color: '#b45309',
    bgColor: '#fef3c7',
    message: '60こ 発見！ くらしの ちえや まちの くふうが どんどん わかるね！',
  },
  {
    id: 'town_meijin',
    minCount: 100,
    name: 'まちのめいじん',
    icon: '🏅',
    color: '#c2410c',
    bgColor: '#ffedd5',
    message: '100こ 発見！ まちじゅうの ひみつを しりつくす めいじんだ！',
  },
  {
    id: 'life_master',
    minCount: 150,
    name: 'せいかつマスター',
    icon: '🌟',
    color: '#7e22ce',
    bgColor: '#f3e8ff',
    message: '150こ 発見！ 生活科の ちしきが ばつぐんの せいかつマスター！',
  },
  {
    id: 'legend_navi',
    minCount: 200,
    name: 'でんせつのナビ',
    icon: '👑',
    color: '#a16207',
    bgColor: '#fef08a',
    message: '200こ いじょう 大発見！ みんなが あこがれる でんせつのナビ！',
  },
];

export interface DiscoveryTitleProgress {
  foundCount: number;
  totalCount: number;
  current: DiscoveryTitleDef;
  next: DiscoveryTitleDef | null;
  remaining: number;
  progressPct: number;
  isAllComplete: boolean;
}

export function getDiscoveryTitleProgress(foundCount: number): DiscoveryTitleProgress {
  const totalCount = DISCOVERIES.length;
  let current = DISCOVERY_TITLES[0];
  let next: DiscoveryTitleDef | null = null;

  for (let i = 0; i < DISCOVERY_TITLES.length; i++) {
    const tier = DISCOVERY_TITLES[i];
    if (foundCount >= tier.minCount) {
      current = tier;
      next = DISCOVERY_TITLES[i + 1] ?? null;
    } else {
      break;
    }
  }

  const remaining = next ? Math.max(0, next.minCount - foundCount) : 0;
  let progressPct = 100;
  if (next) {
    const span = Math.max(1, next.minCount - current.minCount);
    progressPct = Math.min(100, Math.max(0, Math.round(((foundCount - current.minCount) / span) * 100)));
  }

  return {
    foundCount,
    totalCount,
    current,
    next,
    remaining,
    progressPct,
    isAllComplete: foundCount >= totalCount,
  };
}

export interface MeijinRankDef {
  level: number;
  grade: 'E' | 'D' | 'C' | 'B' | 'A' | 'S' | 'SS';
  minPoints: number;
  name: string;
  icon: string;
  color: string;
  bgColor: string;
  message: string;
}

export const MEIJIN_RANKS: MeijinRankDef[] = [
  {
    level: 1,
    grade: 'E',
    minPoints: 0,
    name: 'せいかつビギナー',
    icon: '🌱',
    color: '#475569',
    bgColor: '#f1f5f9',
    message: 'まずは まちを あるいて 発見したり、クイズに ちょうせんしよう！',
  },
  {
    level: 2,
    grade: 'D',
    minPoints: 30,
    name: 'まち歩きチャレンジャー',
    icon: '👟',
    color: '#0369a1',
    bgColor: '#e0f2fe',
    message: 'いい スタート！ クイズや くらし体験・お仕事体験も ためしてみよう！',
  },
  {
    level: 3,
    grade: 'C',
    minPoints: 90,
    name: 'きづきのルーキー',
    icon: '🔎',
    color: '#15803d',
    bgColor: '#dcfce7',
    message: 'くらしの なかの「なるほど！」が どんどん ふえてきたね！',
  },
  {
    level: 4,
    grade: 'B',
    minPoints: 180,
    name: 'くらしのベテラン',
    icon: '📘',
    color: '#b45309',
    bgColor: '#fef3c7',
    message: 'じぶんの くらしも まちの しごとも バランスよく まなべているよ！',
  },
  {
    level: 5,
    grade: 'A',
    minPoints: 300,
    name: '生活めいじん',
    icon: '🏅',
    color: '#c2410c',
    bgColor: '#ffedd5',
    message: 'はんぶん いじょう たっせい！ まいにちの 生活を いわせる めいじんだ！',
  },
  {
    level: 6,
    grade: 'S',
    minPoints: 450,
    name: 'まちのスーパーめいじん',
    icon: '🌟',
    color: '#7e22ce',
    bgColor: '#f3e8ff',
    message: 'すごい！ どの 分野も ばっちり きわめている スーパーめいじん！',
  },
  {
    level: 7,
    grade: 'SS',
    minPoints: 570,
    name: 'きわめし生活大めいじん',
    icon: '👑',
    color: '#a16207',
    bgColor: '#fef08a',
    message: 'さいこう ランク！ まちと くらしの すべてを しりつくした 大めいじん！',
  },
];

export interface MeijinRankProgress {
  points: number;
  maxPoints: number;
  ratePct: number;
  discoveredPts: number;
  quizPts: number;
  minigamePts: number;
  missionPts: number;
  observationPts: number;
  current: MeijinRankDef;
  next: MeijinRankDef | null;
  pointsToNext: number;
  progressPct: number;
}

export function computeMeijinRank(save: SaveData): MeijinRankProgress {
  const discoveredCount = Object.keys(save.discovered ?? {}).length;
  const clearedQuizCount = Object.keys(save.clearedQuizzes ?? {}).length;
  const completedMinigameCount = Object.keys(save.completedMinigames ?? {}).length;
  const completedMissionCount = Object.keys(save.completedMissions ?? {}).length;
  const observationCount = Object.keys(save.observations ?? {}).length;

  const discoveredPts = discoveredCount * 1;
  const quizPts = clearedQuizCount * 2;
  const minigamePts = completedMinigameCount * 10;
  const missionPts = completedMissionCount * 4;
  const observationPts = Math.min(60, observationCount * 3);
  const points = discoveredPts + quizPts + minigamePts + missionPts + observationPts;
  const maxPoints = DISCOVERIES.length * 1 + QUIZZES.length * 2 + MINIGAME_LIST.length * 10 + MISSIONS.length * 4 + 60;
  const ratePct = maxPoints > 0 ? Math.min(100, Math.round((points / maxPoints) * 100)) : 0;

  let current = MEIJIN_RANKS[0];
  let next: MeijinRankDef | null = null;
  for (let i = 0; i < MEIJIN_RANKS.length; i++) {
    const rank = MEIJIN_RANKS[i];
    if (points >= rank.minPoints) {
      current = rank;
      next = MEIJIN_RANKS[i + 1] ?? null;
    } else {
      break;
    }
  }

  const pointsToNext = next ? Math.max(0, next.minPoints - points) : 0;
  let progressPct = 100;
  if (next) {
    const span = Math.max(1, next.minPoints - current.minPoints);
    progressPct = Math.min(100, Math.max(0, Math.round(((points - current.minPoints) / span) * 100)));
  }

  return {
    points,
    maxPoints,
    ratePct,
    discoveredPts,
    quizPts,
    minigamePts,
    missionPts,
    observationPts,
    current,
    next,
    pointsToNext,
    progressPct,
  };
}

export interface CategoryReportRow {
  category: DiscoveryCategory;
  label: string;
  icon: string;
  found: number;
  total: number;
  foundPct: number;
  quizCleared: number;
  quizTotal: number;
  quizPct: number;
  overallPct: number;
  stampText: string;
  stampTone: 'great' | 'good' | 'trying' | 'start';
}

export interface DomainReportRow {
  domain: LearningDomain;
  label: string;
  icon: string;
  found: number;
  discTotal: number;
  quizCleared: number;
  quizTotal: number;
  mgCleared: number;
  mgTotal: number;
  overallPct: number;
  stampText: string;
  stampTone: 'great' | 'good' | 'trying' | 'start';
}

export interface ClearedQuizRecord {
  discovery: DiscoveryDef;
  quiz: QuizDef;
  areaName: string;
  categoryIcon: string;
  categoryLabel: string;
}

export interface ReportCardData {
  titleProgress: DiscoveryTitleProgress;
  rankProgress: MeijinRankProgress;
  summary: {
    discoveredCount: number;
    totalDiscoveries: number;
    clearedQuizCount: number;
    totalQuizzes: number;
    wondersQuizCleared: number;
    wondersQuizTotal: number;
    completedLifeCount: number;
    totalLifeGames: number;
    completedJobCount: number;
    totalJobGames: number;
    totalMinigamePlays: number;
    clearedMissionCount: number;
    totalMissions: number;
    totalMissionClears: number;
    observationCount: number;
    visitedAreaCount: number;
    totalAreas: number;
    talkedNpcCount: number;
    totalNpcs: number;
    boughtBreadsCount: number;
    totalBadges: number;
  };
  categoryRows: CategoryReportRow[];
  domainRows: DomainReportRow[];
  clearedQuizItems: ClearedQuizRecord[];
  minigameItems: {
    id: MinigameId;
    title: string;
    icon: string;
    kind: 'life' | 'job';
    domain: LearningDomain;
    count: number;
    note: string;
    completedBy?: string;
    cleared: boolean;
  }[];
}

function getStampForPct(pct: number): { text: string; tone: 'great' | 'good' | 'trying' | 'start' } {
  if (pct >= 80) return { text: '💮 たいへんよくできました', tone: 'great' };
  if (pct >= 45) return { text: '⭐ よくできました', tone: 'good' };
  if (pct > 0) return { text: '👍 がんばってるね', tone: 'trying' };
  return { text: '🌱 これから', tone: 'start' };
}

export function buildReportCardData(save: SaveData): ReportCardData {
  const discovered = save.discovered ?? {};
  const clearedQuizzes = save.clearedQuizzes ?? {};
  const completedMgs = save.completedMinigames ?? {};
  const completedMissions = save.completedMissions ?? {};
  const observations = save.observations ?? {};

  const discoveredCount = Object.keys(discovered).length;
  const clearedQuizCount = Object.keys(clearedQuizzes).length;
  const clearedMissionCount = Object.keys(completedMissions).length;
  const totalMissionClears = Object.values(completedMissions).reduce((acc, r) => acc + (r?.count ?? 0), 0);
  const observationCount = Object.keys(observations).length;

  const titleProgress = getDiscoveryTitleProgress(discoveredCount);
  const rankProgress = computeMeijinRank(save);

  const categories: DiscoveryCategory[] = ['creatures', 'plants', 'equipment', 'town', 'wonders'];
  const categoryRows: CategoryReportRow[] = categories.map((cat) => {
    const items = DISCOVERIES.filter((d) => d.category === cat);
    const found = items.filter((d) => Boolean(discovered[d.id])).length;
    const quizItems = items.filter((d) => Boolean(QUIZ_MAP[d.id]));
    const quizCleared = quizItems.filter((d) => Boolean(clearedQuizzes[d.id])).length;

    const totalUnits = items.length + quizItems.length;
    const doneUnits = found + quizCleared;
    const overallPct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
    const foundPct = items.length > 0 ? Math.round((found / items.length) * 100) : 0;
    const quizPct = quizItems.length > 0 ? Math.round((quizCleared / quizItems.length) * 100) : 0;
    const stamp = getStampForPct(overallPct);

    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      icon: CATEGORY_ICONS[cat],
      found,
      total: items.length,
      foundPct,
      quizCleared,
      quizTotal: quizItems.length,
      quizPct,
      overallPct,
      stampText: stamp.text,
      stampTone: stamp.tone,
    };
  });

  const domainRows: DomainReportRow[] = DOMAIN_ORDER.map((domain) => {
    const discItems = DISCOVERIES.filter((d) => getDiscoveryDomain(d) === domain);
    const found = discItems.filter((d) => Boolean(discovered[d.id])).length;

    const quizItems = QUIZZES.filter((q) => {
      const qDom = q.domain ?? (DISCOVERY_MAP[q.discoveryId] ? getDiscoveryDomain(DISCOVERY_MAP[q.discoveryId]) : undefined);
      return qDom === domain;
    });
    const quizCleared = quizItems.filter((q) => Boolean(clearedQuizzes[q.discoveryId])).length;

    const mgItems = MINIGAME_LIST.filter((m) => m.domain === domain);
    const mgCleared = mgItems.filter((m) => Boolean(completedMgs[m.id])).length;

    const totalUnits = discItems.length + quizItems.length * 2 + mgItems.length * 5;
    const doneUnits = found + quizCleared * 2 + mgCleared * 5;
    const overallPct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
    const stamp = getStampForPct(overallPct);

    return {
      domain,
      label: DOMAIN_LABELS[domain],
      icon: DOMAIN_ICONS[domain],
      found,
      discTotal: discItems.length,
      quizCleared,
      quizTotal: quizItems.length,
      mgCleared,
      mgTotal: mgItems.length,
      overallPct,
      stampText: stamp.text,
      stampTone: stamp.tone,
    };
  });

  const wondersRow = categoryRows.find((r) => r.category === 'wonders');
  const lifeGames = MINIGAME_LIST.filter((m) => m.kind !== 'job');
  const jobGames = MINIGAME_LIST.filter((m) => m.kind === 'job');
  const completedLifeCount = lifeGames.filter((m) => Boolean(completedMgs[m.id])).length;
  const completedJobCount = jobGames.filter((m) => Boolean(completedMgs[m.id])).length;
  const totalMinigamePlays = Object.values(completedMgs).reduce((acc, rec) => acc + (rec?.count ?? 0), 0);

  const clearedQuizItems: ClearedQuizRecord[] = [];
  for (const q of QUIZZES) {
    if (!clearedQuizzes[q.discoveryId]) continue;
    const d = DISCOVERY_MAP[q.discoveryId];
    if (!d) continue;
    clearedQuizItems.push({
      discovery: d,
      quiz: q,
      areaName: AREAS[d.area].name,
      categoryIcon: CATEGORY_ICONS[d.category],
      categoryLabel: CATEGORY_LABELS[d.category],
    });
  }

  const minigameItems = MINIGAME_LIST.map((m) => {
    const rec = completedMgs[m.id];
    return {
      id: m.id,
      title: m.title,
      icon: m.icon,
      kind: (m.kind === 'job' ? 'job' : 'life') as 'life' | 'job',
      domain: m.domain,
      count: rec?.count ?? 0,
      note: rec?.note ?? '',
      completedBy: rec?.completedBy,
      cleared: Boolean(rec),
    };
  });

  return {
    titleProgress,
    rankProgress,
    summary: {
      discoveredCount,
      totalDiscoveries: DISCOVERIES.length,
      clearedQuizCount,
      totalQuizzes: QUIZZES.length,
      wondersQuizCleared: wondersRow?.quizCleared ?? 0,
      wondersQuizTotal: wondersRow?.quizTotal ?? 0,
      completedLifeCount,
      totalLifeGames: lifeGames.length,
      completedJobCount,
      totalJobGames: jobGames.length,
      totalMinigamePlays,
      clearedMissionCount,
      totalMissions: MISSIONS.length,
      totalMissionClears,
      observationCount,
      visitedAreaCount: save.visitedAreas?.length ?? 0,
      totalAreas: 11,
      talkedNpcCount: save.talkedNpcs?.length ?? 0,
      totalNpcs: 6,
      boughtBreadsCount: save.boughtBreads?.length ?? 0,
      totalBadges: BADGES.length,
    },
    categoryRows,
    domainRows,
    clearedQuizItems,
    minigameItems,
  };
}

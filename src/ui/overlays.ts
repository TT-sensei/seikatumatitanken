import {
  BADGES,
  CATEGORY_ICONS,
  CATEGORY_LABELS,
  DOMAIN_ICONS,
  DOMAIN_LABELS,
  getDiscoveryDomain,
  MINIGAME_LIST,
  MINIGAME_MAP,
} from '../data/badges';
import { AREA_GRID, AREA_ICONS, AREAS, CHARACTERS, CHARACTER_ORDER } from '../data/characters';
import { DISCOVERIES, DISCOVERY_MAP } from '../data/discoveries';
import {
  getMissionRemainingSummary,
  getTodaysRecommendedMissions,
  MISSION_CATEGORY_META,
  MISSION_CATEGORY_ORDER,
  MISSION_MAP,
  MISSIONS,
} from '../data/missions';
import { QUIZZES, QUIZ_MAP } from '../data/quizzes';
import {
  buildReportCardData,
  computeMeijinRank,
  DISCOVERY_TITLES,
  getDiscoveryTitleProgress,
  MEIJIN_RANKS,
  type DiscoveryTitleDef,
  type MeijinRankDef,
} from '../data/ranks';
import { BREAD_MENU } from '../data/townspeople';
import type {
  AreaId,
  CharacterId,
  DiscoveryCategory,
  DiscoveryDef,
  MinigameId,
  MissionCategory,
  MissionDef,
  ModalKind,
  ObservationEntry,
  PlayMode,
  QuizDef,
  SaveData,
  TimePeriod,
} from '../types';
import type { NearbyTarget } from '../engine/renderer';
import { furiHtml } from './furigana';
import { mountMechanismDiagram } from './mechanismDiagrams';
import { openMinigameModal } from './minigames';
import {
  bindObservationListListeners,
  isNatureObservable,
  openObservationEditorModal,
  openObservationListModal,
  renderObservationListHtml,
} from './observationSketch';

export interface OverlayCallbacks {
  onStartGame(selectedChar: CharacterId, mode: PlayMode): void;
  onSelectCharacter(id: CharacterId): void;
  onOpenModal(kind: ModalKind): void;
  onCloseModal(): void;
  onAction(): void;
  onToggleAudio(): void;
  onCycleSeason(): void;
  onToggleWeather(): void;
  onCycleTime(): void;
  onStartQuiz(discoveryId: string, returnTo: 'none' | 'encyclopedia' | 'report'): void;
  onQuizCleared(discoveryId: string): void;
  onQuizWrong(): void;
  onBuyBread(breadId: string): void;
  onRefillCoins(): void;
  onOpenMinigame(id: MinigameId): void;
  onMinigameCompleted(id: MinigameId, note: string): void;
  onStartMission(missionId: string): void;
  onSwitchPlayMode(mode: PlayMode): void;
  onAbandonMission(): void;
  onOpenObservationEditor(target: { discovery?: DiscoveryDef; entry?: ObservationEntry; isFree?: boolean }): void;
  onSaveObservation(entry: ObservationEntry, sketchDataUrl: string | null): void;
  onDeleteObservation(obsId: string): void;
  onPlayClick(): void;
  onPlaySuccess(): void;
}

export const SEASON_META: Record<'spring' | 'summer' | 'autumn' | 'winter', { label: string; icon: string }> = {
  spring: { label: 'はる', icon: '🌸' },
  summer: { label: 'なつ', icon: '🌻' },
  autumn: { label: 'あき', icon: '🍁' },
  winter: { label: 'ふゆ', icon: '❄️' },
};

export const WEATHER_META: Record<'sunny' | 'rainy', { label: string; icon: string }> = {
  sunny: { label: 'ハレ', icon: '☀️' },
  rainy: { label: 'アメ', icon: '☔' },
};

export function getTimePeriod(timeMinutes: number): { period: TimePeriod; label: string; icon: string } {
  const hour = timeMinutes / 60;
  if (hour >= 18.5 || hour < 5.5) return { period: 'evening', label: 'よる', icon: '🌙' };
  if (hour < 11.5) return { period: 'morning', label: 'あさ', icon: '🌅' };
  if (hour < 16.0) return { period: 'afternoon', label: 'ひる', icon: '☀️' };
  return { period: 'evening', label: 'ゆうがた', icon: '🌇' };
}

export function computeEarnedBadges(save: SaveData): Set<string> {
  const earned = new Set<string>();
  const discIds = Object.keys(save.discovered);
  if (discIds.length >= 1) earned.add('first_step');
  if (discIds.length >= 200) earned.add('explorer_200');
  if (discIds.length >= DISCOVERIES.length) earned.add('complete_town');

  const isCatComplete = (cat: DiscoveryCategory) => {
    const items = DISCOVERIES.filter((d) => d.category === cat);
    return items.length > 0 && items.every((d) => Boolean(save.discovered[d.id]));
  };

  if (isCatComplete('creatures')) earned.add('creatures_master');
  if (isCatComplete('plants')) earned.add('plants_master');
  const equipFound = DISCOVERIES.filter((d) => d.category === 'equipment' && Boolean(save.discovered[d.id])).length;
  if (equipFound >= 20) earned.add('equipment_master');
  const townFound = DISCOVERIES.filter((d) => d.category === 'town' && Boolean(save.discovered[d.id])).length;
  if (townFound >= 30) earned.add('town_master');
  const wondersFound = DISCOVERIES.filter((d) => d.category === 'wonders' && Boolean(save.discovered[d.id])).length;
  if (wondersFound >= 20) earned.add('wonders_master');

  const schoolFound = DISCOVERIES.filter(
    (d) => d.area === 'school_inside' && Boolean(save.discovered[d.id]),
  ).length;
  if (schoolFound >= 10) earned.add('school_explorer');

  const homeFound = DISCOVERIES.filter(
    (d) => d.area === 'home_inside' && Boolean(save.discovered[d.id]),
  ).length;
  if (homeFound >= 10) earned.add('home_explorer');

  if (save.completedMinigames?.supermarket) earned.add('supermarket_pro');
  if (Object.keys(save.completedMinigames ?? {}).length >= 3) earned.add('life_experience_master');
  if (
    save.completedMinigames?.job_firefighter &&
    save.completedMinigames?.job_police &&
    save.completedMinigames?.job_delivery
  ) {
    earned.add('job_experience_master');
  }

  if (save.visitedAreas.length >= 11) earned.add('all_areas');
  if (save.talkedNpcs.length >= 5) earned.add('all_friends');
  if (Object.keys(save.clearedQuizzes).length >= 5) earned.add('quiz_master');
  if (Object.keys(save.completedMissions ?? {}).length >= 1) earned.add('mission_first');
  if (Object.keys(save.completedMissions ?? {}).length >= 10) earned.add('mission_master');
  if (Object.keys(save.observations ?? {}).length >= 3) earned.add('sketch_artist');
  return earned;
}

export class GameOverlays {
  private titleEl: HTMLElement;
  private hudEl: HTMLElement;
  private modalEl: HTMLElement;
  private promptEl: HTMLElement;
  private areaBannerEl: HTMLElement;
  private toastEl: HTMLElement;

  private titleSelectedChar: CharacterId = 'riku';
  private activeEncycloTab: DiscoveryCategory | 'experiences' | 'jobs' | 'report' = 'creatures';
  private activeEncycloFilter: 'all' | 'diagram' | 'quiz' | 'found' = 'all';
  private activeJournalTab: 'journal' | 'observation' | 'report' = 'journal';
  private activeMissionFilter: 'all' | MissionCategory = 'all';
  private activeMissionStatus: 'all' | 'todo' | 'done' = 'all';
  private expandedDiscoveryId: string | null = null;
  private activeDiagramCleanup: (() => void) | null = null;
  private bannerTimer = 0;
  private toastTimer = 0;

  constructor(private callbacks: OverlayCallbacks) {
    this.titleEl = document.getElementById('title-overlay')!;
    this.hudEl = document.getElementById('hud-overlay')!;
    this.modalEl = document.getElementById('modal-overlay')!;
    this.promptEl = document.getElementById('context-prompt')!;
    this.areaBannerEl = document.getElementById('area-banner')!;
    this.toastEl = document.getElementById('celebration-toast')!;

    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) {
        this.callbacks.onCloseModal();
      }
    });
  }

  setJournalTab(tab: 'journal' | 'observation' | 'report'): void {
    this.activeJournalTab = tab;
  }

  setEncycloTab(tab: DiscoveryCategory | 'experiences' | 'jobs' | 'report'): void {
    this.activeEncycloTab = tab;
  }

  showCelebrationToast(opts: {
    newTitle?: DiscoveryTitleDef;
    newRank?: MeijinRankDef;
    clearedMission?: MissionDef;
    observationSaved?: string;
  }): void {
    if (!opts.newTitle && !opts.newRank && !opts.clearedMission && !opts.observationSaved) return;
    const rows: string[] = [];
    if (opts.clearedMission) {
      const m = opts.clearedMission;
      rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:#fef3c7; color:#b45309">${m.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🎉 きょうのミッション クリア！ (+${m.rewardCoins}ニコ)</div>
            <div class="celebration-title">「${m.title}」</div>
            <div class="celebration-desc">${m.clearMessage}</div>
            <div class="celebration-actions-inline">
              <button class="report-mini-btn" id="btn-toast-next-mission" type="button">🎯 つぎの ミッションを えらぶ</button>
            </div>
          </div>
        </div>
      `);
    }
    if (opts.observationSaved) {
      rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:#dcfce7; color:#15803d">🎨</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">📓 かんさつ日記に きろくしたよ！</div>
            <div class="celebration-title">「${opts.observationSaved}」</div>
            <div class="celebration-desc">スケッチと メモが ほぞんされたよ！ 「🎨 かんさつ」から いつでも 見かえせるよ。</div>
          </div>
        </div>
      `);
    }
    if (opts.newTitle) {
      rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:${opts.newTitle.bgColor}; color:${opts.newTitle.color}">${opts.newTitle.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🎉 あたらしい 称号を 獲得！</div>
            <div class="celebration-title">「${opts.newTitle.name}」になったよ！</div>
            <div class="celebration-desc">${opts.newTitle.message}</div>
          </div>
        </div>
      `);
    }
    if (opts.newRank) {
      rows.push(`
        <div class="celebration-row">
          <span class="celebration-ico" style="background:${opts.newRank.bgColor}; color:${opts.newRank.color}">${opts.newRank.icon}</span>
          <div class="celebration-text">
            <div class="celebration-eyebrow">🏆 生活めいじんランク アップ！</div>
            <div class="celebration-title">ランク${opts.newRank.grade}「${opts.newRank.name}」</div>
            <div class="celebration-desc">${opts.newRank.message}</div>
          </div>
        </div>
      `);
    }

    this.toastEl.innerHTML = furiHtml(`
      <div class="celebration-card">
        <div class="celebration-rows">${rows.join('')}</div>
        <button class="celebration-close" id="btn-toast-close" type="button" aria-label="とじる">✕</button>
      </div>
    `);
    this.toastEl.classList.remove('is-hidden');
    this.toastEl.classList.add('is-visible');
    this.toastTimer = opts.clearedMission ? 7.5 : 5.2;

    document.getElementById('btn-toast-next-mission')?.addEventListener('click', () => {
      this.toastTimer = 0;
      this.toastEl.classList.remove('is-visible');
      this.toastEl.classList.add('is-hidden');
      this.callbacks.onOpenModal('missions');
    });

    document.getElementById('btn-toast-close')?.addEventListener('click', () => {
      this.toastTimer = 0;
      this.toastEl.classList.remove('is-visible');
      this.toastEl.classList.add('is-hidden');
    });
  }

  tickToast(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.classList.remove('is-visible');
        this.toastEl.classList.add('is-hidden');
      }
    }
  }

  private clearActiveDiagram(): void {
    if (this.activeDiagramCleanup) {
      this.activeDiagramCleanup();
      this.activeDiagramCleanup = null;
    }
  }

  openMinigame(id: MinigameId, save: SaveData): void {
    this.clearActiveDiagram();
    openMinigameModal(this.modalEl, id, save, {
      onComplete: (mgId, note) => this.callbacks.onMinigameCompleted(mgId, note),
      onClose: () => this.callbacks.onCloseModal(),
      onPlayClick: () => this.callbacks.onPlayClick(),
      onPlaySuccess: () => this.callbacks.onPlaySuccess(),
    });
  }

  renderTitle(save: SaveData): void {
    this.titleSelectedChar = save.activeCharacter;
    const foundCount = Object.keys(save.discovered).length;
    const clearedMissionsCount = Object.keys(save.completedMissions ?? {}).length;
    const obsCount = Object.keys(save.observations ?? {}).length;

    const cardsHtml = CHARACTER_ORDER.map((id) => {
      const ch = CHARACTERS[id];
      const active = id === this.titleSelectedChar ? 'is-selected' : '';
      return `
        <button class="title-char-chip ${active}" data-char="${id}" type="button">
          <img src="${ch.imagePath}" alt="${ch.name}" />
          <span class="title-char-name">${ch.name}</span>
          <span class="title-char-trait">${ch.specialtyTheme}</span>
        </button>
      `;
    }).join('');

    const sharedProgressHtml =
      foundCount > 0 || clearedMissionsCount > 0 || obsCount > 0
        ? `
          <div class="title-shared-bar">
            <span>📖 発見 <strong>${foundCount}</strong>/${DISCOVERIES.length}</span>
            <span>🎯 ミッション <strong>${clearedMissionsCount}</strong>/${MISSIONS.length}</span>
            <span>🎨 かんさつ日記 <strong>${obsCount}</strong>さつ</span>
            <span class="title-shared-note">※ どちらの 入り口から でも 記録は 共通！</span>
          </div>
        `
        : '<div class="title-shared-note-top">✨ どちらの 入り口から はじめても 発見や 図鑑・ランクは 共通で つみあがるよ！</div>';

    this.titleEl.innerHTML = furiHtml(`
      <div class="title-card">
        <div class="title-eyebrow">6人のナビと あるく・たいけんする・みつける・かんさつする</div>
        <h1 class="title-heading">ナビたちのまち探検</h1>
        <p class="title-lead">
          9つの町エリア＋「学校の中」＋「自分の家」をあるいて、全${DISCOVERIES.length}この 発見や かんさつ日記、お仕事体験・ミッションを たのしもう！
        </p>
        <div class="title-char-label">いっしょに出発する ナビを えらんでね</div>
        <div class="title-char-grid">${cardsHtml}</div>
        ${sharedProgressHtml}
        <div class="title-mode-grid">
          <button id="btn-start-game" class="title-mode-btn is-free" data-start="true" aria-label="Start じゆうに たんけん" type="button">
            <span class="mode-ico">🧭</span>
            <span class="mode-title">${foundCount > 0 ? 'じゆうに たんけん（つづき）' : 'じゆうに たんけん'}</span>
            <span class="mode-desc">すきな 場所へ 自由に出発！ 町や 生きものを たんけんしよう！</span>
          </button>
          <button id="btn-start-mission" class="title-mode-btn is-mission" aria-label="きょうの ミッション" type="button">
            <span class="mode-ico">🎯</span>
            <span class="mode-title">きょうの ミッション（全${MISSIONS.length}こ）</span>
            <span class="mode-desc">安全・自然・くらし・お仕事の 目標を えらんで 出発しよう！</span>
          </button>
        </div>
        <div class="title-actions">
          <div class="title-footer-row">
            <span class="title-controls-hint">いどう: 矢印キー / WASD　・　しらべる / はなす / はいる: Space / Enter　・　交代: M　・　マップ: T</span>
            <button
              id="btn-title-toggle-audio"
              class="title-audio-btn ${save.audioEnabled ? 'is-on' : 'is-off'}"
              type="button"
              aria-label="おとの オン・オフ 切替"
              aria-pressed="${save.audioEnabled ? 'true' : 'false'}"
            >
              <span class="title-audio-ico">${save.audioEnabled ? '🔊' : '🔇'}</span>
              <span class="title-audio-label">${save.audioEnabled ? 'おと：オン' : 'おと：オフ'}</span>
            </button>
          </div>
        </div>
      </div>
    `);
    this.titleEl.classList.remove('is-hidden');
    this.hudEl.classList.add('is-hidden');
    this.promptEl.classList.add('is-hidden');

    this.titleEl.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.titleSelectedChar = btn.dataset.char as CharacterId;
        this.titleEl.querySelectorAll('.title-char-chip').forEach((el) => el.classList.remove('is-selected'));
        btn.classList.add('is-selected');
      });
    });

    document.getElementById('btn-start-game')?.addEventListener('click', () => {
      this.titleEl.classList.add('is-hidden');
      this.hudEl.classList.remove('is-hidden');
      this.callbacks.onStartGame(this.titleSelectedChar, 'free');
    });

    document.getElementById('btn-start-mission')?.addEventListener('click', () => {
      this.titleEl.classList.add('is-hidden');
      this.hudEl.classList.remove('is-hidden');
      this.callbacks.onStartGame(this.titleSelectedChar, 'mission');
    });

    document.getElementById('btn-title-toggle-audio')?.addEventListener('click', () => {
      this.callbacks.onToggleAudio();
    });
  }

  updateAudioToggleUi(enabled: boolean): void {
    const titleBtn = document.getElementById('btn-title-toggle-audio');
    if (titleBtn) {
      titleBtn.classList.toggle('is-on', enabled);
      titleBtn.classList.toggle('is-off', !enabled);
      titleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      titleBtn.innerHTML = furiHtml(
        `<span class="title-audio-ico">${enabled ? '🔊' : '🔇'}</span><span class="title-audio-label">${enabled ? 'おと：オン' : 'おと：オフ'}</span>`,
      );
    }
    const hudBtn = document.getElementById('btn-toggle-audio');
    if (hudBtn) {
      hudBtn.classList.toggle('is-on', enabled);
      hudBtn.classList.toggle('is-off', !enabled);
      hudBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      hudBtn.innerHTML = furiHtml(
        `<span class="hud-btn-ico">${enabled ? '🔊' : '🔇'}</span><span>${enabled ? 'おと オン' : 'おと オフ'}</span>`,
      );
    }
  }

  hideTitle(): void {
    this.titleEl.classList.add('is-hidden');
    this.hudEl.classList.remove('is-hidden');
  }

  updateHud(save: SaveData, currentArea: AreaId): void {
    const ch = CHARACTERS[save.activeCharacter];
    const area = AREAS[currentArea];
    const found = Object.keys(save.discovered).length;
    const total = DISCOVERIES.length;
    const { label: timeLabel, icon: timeIcon } = getTimePeriod(save.timeMinutes);
    const seasonInfo = SEASON_META[save.season];
    const weatherInfo = WEATHER_META[save.weather];
    const rankInfo = computeMeijinRank(save);
    const titleInfo = getDiscoveryTitleProgress(found);

    const activeMissionDef = save.activeMission ? MISSION_MAP[save.activeMission.missionId] : undefined;
    let missionTrackerHtml = '';
    if (save.playMode === 'mission') {
      if (activeMissionDef) {
        const sum = getMissionRemainingSummary(activeMissionDef, save);
        const nextStep = activeMissionDef.steps.find(
          (s) => (save.activeMission?.stepCounts[s.id] ?? 0) < s.targetCount,
        );
        const stepProgressText = nextStep
          ? `▶ ${nextStep.label}（${Math.min(nextStep.targetCount, save.activeMission?.stepCounts[nextStep.id] ?? 0)}/${nextStep.targetCount}）`
          : '🎉 クリア！';
        missionTrackerHtml = `
          <div class="hud-mission-tracker">
            <div class="hud-mission-top">
              <span class="hud-mission-badge">${activeMissionDef.icon} ${activeMissionDef.title}</span>
              <span class="hud-mission-rem ${sum.isComplete ? 'is-done' : ''}">${sum.isComplete ? 'クリア！' : `あと ${sum.remainingUnits}つ`}</span>
            </div>
            <div class="hud-mission-step">${stepProgressText}</div>
            <div class="hud-mission-actions">
              <button class="hud-mission-btn" id="btn-hud-mission-detail" type="button">詳細・変更</button>
              <button class="hud-mission-btn is-soft" id="btn-hud-mode-free" type="button">🧭 じゆうへ</button>
            </div>
          </div>
        `;
      } else {
        missionTrackerHtml = `
          <div class="hud-mission-tracker is-empty">
            <span class="hud-mission-empty-txt">🎯 きょうの ミッションを えらんでみよう！</span>
            <div class="hud-mission-actions">
              <button class="hud-mission-btn" id="btn-hud-mission-detail" type="button">ミッション一覧</button>
              <button class="hud-mission-btn is-soft" id="btn-hud-mode-free" type="button">🧭 じゆうへ</button>
            </div>
          </div>
        `;
      }
    }

    this.hudEl.innerHTML = furiHtml(`
      <div class="hud-left-col">
        <div class="hud-top-left">
          <div class="hud-avatar" style="border-color:${ch.color}; background:${ch.bgTint}">
            <img src="${ch.facePath}" alt="${ch.name}" />
          </div>
          <div class="hud-info">
            <div class="hud-area-row">
              <button class="hud-env-pill" id="btn-cycle-season" type="button" title="きせつをかえる">${seasonInfo.icon} ${seasonInfo.label}</button>
              <button class="hud-env-pill" id="btn-toggle-weather" type="button" title="てんきをかえる">${weatherInfo.icon} ${weatherInfo.label}</button>
              <button class="hud-env-pill" id="btn-cycle-time" type="button" title="じかんをかえる">${timeIcon} ${timeLabel}</button>
              <span class="hud-area-name">${AREA_ICONS[currentArea]} ${area.name}</span>
            </div>
            <div class="hud-char-row">
              <span class="hud-char-name" style="color:${ch.color}">${ch.name}</span>
              <span class="hud-dot">•</span>
              <span class="hud-progress">発見 <strong>${found}</strong> / ${total}</span>
              <button class="hud-rank-pill" id="btn-hud-report" type="button" title="成績表と生活めいじんランクをみる">
                ${rankInfo.current.icon} ランク${rankInfo.current.grade} ・ ${titleInfo.current.icon} ${titleInfo.current.name}
              </button>
            </div>
          </div>
        </div>
        ${missionTrackerHtml}
      </div>
      <div class="hud-top-right">
        <button class="hud-btn ${save.playMode === 'mission' ? 'is-mode-active' : ''}" data-open="missions" type="button" title="きょうのミッション・モード切替">
          <span class="hud-btn-ico">🎯</span><span>ミッション</span>
        </button>
        <button class="hud-btn" data-open="observation_list" type="button" title="いきもの・しぜん かんさつ日記">
          <span class="hud-btn-ico">🎨</span><span>かんさつ</span>
        </button>
        <button class="hud-btn" data-open="switch" type="button" title="キャラクター交代 (M)">
          <span class="hud-btn-ico">👥</span><span>交代</span>
        </button>
        <button class="hud-btn" data-open="encyclopedia" type="button" title="図鑑を見る">
          <span class="hud-btn-ico">📖</span><span>図鑑</span>
        </button>
        <button class="hud-btn" data-open="journal" type="button" title="冒険日誌と成績表">
          <span class="hud-btn-ico">📓</span><span>日誌</span>
        </button>
        <button class="hud-btn" data-open="map" type="button" title="まちのマップ (T)">
          <span class="hud-btn-ico">🗺️</span><span>マップ</span>
        </button>
        <button
          class="hud-btn hud-audio-btn ${save.audioEnabled ? 'is-on' : 'is-off'}"
          id="btn-toggle-audio"
          type="button"
          aria-label="おとの オン・オフ 切替"
          aria-pressed="${save.audioEnabled ? 'true' : 'false'}"
          title="おと（環境音・効果音）の オン・オフ"
        >
          <span class="hud-btn-ico">${save.audioEnabled ? '🔊' : '🔇'}</span><span>${save.audioEnabled ? 'おと オン' : 'おと オフ'}</span>
        </button>
      </div>
    `);

    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onOpenModal(btn.dataset.open as ModalKind);
      });
    });
    document.getElementById('btn-hud-report')?.addEventListener('click', () => {
      this.callbacks.onOpenModal('report');
    });
    document.getElementById('btn-hud-mission-detail')?.addEventListener('click', () => {
      this.callbacks.onOpenModal('missions');
    });
    document.getElementById('btn-hud-mode-free')?.addEventListener('click', () => {
      this.callbacks.onSwitchPlayMode('free');
    });
    document.getElementById('btn-cycle-season')?.addEventListener('click', () => {
      this.callbacks.onCycleSeason();
    });
    document.getElementById('btn-toggle-weather')?.addEventListener('click', () => {
      this.callbacks.onToggleWeather();
    });
    document.getElementById('btn-cycle-time')?.addEventListener('click', () => {
      this.callbacks.onCycleTime();
    });
    document.getElementById('btn-toggle-audio')?.addEventListener('click', () => {
      this.callbacks.onToggleAudio();
    });
  }

  showAreaBanner(areaId: AreaId): void {
    const area = AREAS[areaId];
    this.areaBannerEl.innerHTML = furiHtml(`
      <span class="area-banner-title">${area.name}</span>
      <span class="area-banner-sub">${area.subtitle}</span>
    `);
    this.areaBannerEl.classList.add('is-visible');
    this.bannerTimer = 2.6;
  }

  tickBanner(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.areaBannerEl.classList.remove('is-visible');
      }
    }
  }

  private lastPromptKey = '';

  updateContextPrompt(nearby: NearbyTarget | null, modal: ModalKind, activeScreen: string): void {
    const key =
      activeScreen !== 'playing' || modal !== 'none' || !nearby
        ? 'hidden'
        : nearby.kind === 'discovery'
          ? `disc:${nearby.discovery.id}:${nearby.isNew}`
          : nearby.kind === 'townsperson'
            ? `tp:${nearby.townsperson.id}`
            : nearby.kind === 'portal'
              ? `portal:${nearby.portal.id}`
              : `npc:${nearby.characterId}`;

    if (key === this.lastPromptKey) return;
    this.lastPromptKey = key;

    if (key === 'hidden' || !nearby) {
      this.promptEl.classList.add('is-hidden');
      return;
    }

    if (nearby.kind === 'portal') {
      const p = nearby.portal;
      const ico = p.toMap === 'home_inside' ? '🏠' : p.toMap === 'school_inside' ? '🏫' : '🚪';
      this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-new">${ico} ${p.sublabel}</span>
            <div class="prompt-title">${p.label}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">${p.actionLabel}</button>
        </div>
      `);
    } else if (nearby.kind === 'discovery') {
      const d = nearby.discovery;
      const mgMeta = d.minigameId ? MINIGAME_MAP[d.minigameId] : null;
      const badge = mgMeta
        ? mgMeta.kind === 'job'
          ? '<span class="prompt-new">🧑‍🚒 おしごと体験あり！</span>'
          : '<span class="prompt-new">🎮 くらし体験あり！</span>'
        : nearby.isNew
          ? '<span class="prompt-new">？ 新しい発見</span>'
          : '<span class="prompt-done">✓ 発見ずみ</span>';
      this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            ${badge}
            <div class="prompt-title">${d.name}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">しらべる</button>
        </div>
      `);
    } else if (nearby.kind === 'townsperson') {
      const tp = nearby.townsperson;
      const mg = tp.opensMinigame ? MINIGAME_MAP[tp.opensMinigame] : null;
      const actionLabel = mg
        ? mg.kind === 'job'
          ? 'おしごと体験'
          : '体験する'
        : tp.opensBakery
          ? 'お買い物'
          : 'はなす';
      const titleText = mg ? `${mg.icon} ${mg.title}` : tp.opensBakery ? 'パン屋さんでお買い物！' : `${tp.name} と はなす`;
      this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-npc">${tp.role}</span>
            <div class="prompt-title">${titleText}</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">${actionLabel}</button>
        </div>
      `);
    } else {
      const ch = CHARACTERS[nearby.characterId];
      this.promptEl.innerHTML = furiHtml(`
        <div class="prompt-card">
          <div class="prompt-text">
            <span class="prompt-npc">${ch.specialtyTheme}のナビ</span>
            <div class="prompt-title">${ch.name} と はなす</div>
          </div>
          <button class="prompt-action-btn" id="btn-context-action" type="button">はなす</button>
        </div>
      `);
    }

    this.promptEl.classList.remove('is-hidden');
    document.getElementById('btn-context-action')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onAction();
    });
    // The whole prompt card is tappable, not just its small button.
    this.promptEl.querySelector('.prompt-card')?.addEventListener('click', () => {
      this.callbacks.onAction();
    });
  }

  openSwitchModal(save: SaveData): void {
    this.clearActiveDiagram();
    const { period } = getTimePeriod(save.timeMinutes);
    const cards = CHARACTER_ORDER.map((id) => {
      const ch = CHARACTERS[id];
      const isActive = id === save.activeCharacter;
      const spot = ch.spots[period];
      const spotArea = AREAS[spot.area].name;
      return `
        <button class="switch-card ${isActive ? 'is-active' : ''}" data-pick-char="${id}" type="button">
          <div class="switch-card-top">
            <div class="switch-avatar" style="background:${ch.bgTint}; border-color:${ch.color}">
              <img src="${ch.imagePath}" alt="${ch.name}" />
            </div>
            <div class="switch-meta">
              <div class="switch-name-row">
                <span class="switch-initial" style="background:${ch.color}">${ch.shortName}</span>
                <span class="switch-name">${ch.name}</span>
              </div>
              <div class="switch-trait">${ch.specialtyTheme}</div>
              <div class="switch-status ${isActive ? 'status-active' : ''}">
                ${isActive ? '★ 探検中' : `町にいる（${spotArea}）`}
              </div>
            </div>
          </div>
          <div class="switch-intro">${ch.specialty}</div>
        </button>
      `;
    }).join('');

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>だれと探検する？</h2>
            <p class="modal-sub">いつでも すきな ナビに 交代できるよ！ だれを えらんでも すべての 体験が できて、得意分野の アドバイスが もらえるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="switch-grid">${cards}</div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-pick-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.pickChar as CharacterId;
        this.callbacks.onSelectCharacter(picked);
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openDiscoveryModal(
    discovery: DiscoveryDef,
    activeChar: CharacterId,
    isNew: boolean,
    quizCleared = false,
    celebration?: { newTitle?: DiscoveryTitleDef; newRank?: MeijinRankDef },
    hasObservation = false,
  ): void {
    this.clearActiveDiagram();
    const ch = CHARACTERS[activeChar];
    const catLabel = CATEGORY_LABELS[discovery.category];
    const catIcon = CATEGORY_ICONS[discovery.category];
    const domain = getDiscoveryDomain(discovery);
    const domainBadge = `<span class="domain-chip">${DOMAIN_ICONS[domain]} ${DOMAIN_LABELS[domain]}</span>`;
    const areaName = AREAS[discovery.area].name;
    const hasQuiz = Boolean(QUIZ_MAP[discovery.id]);
    const mgMeta = discovery.minigameId ? MINIGAME_MAP[discovery.minigameId] : null;
    const isSpecialty = ch.specialtyDomains.includes(domain);
    const canObserve = isNatureObservable(discovery);

    const celebrationHtml =
      celebration?.newTitle || celebration?.newRank
        ? `
          <div class="discovery-celebration-box">
            ${
              celebration.newTitle
                ? `<div class="discovery-celebration-line">${celebration.newTitle.icon} <strong>あたらしい称号「${celebration.newTitle.name}」</strong>を 獲得したよ！</div>`
                : ''
            }
            ${
              celebration.newRank
                ? `<div class="discovery-celebration-line">${celebration.newRank.icon} <strong>生活めいじんランク${celebration.newRank.grade}「${celebration.newRank.name}」</strong>に アップ！</div>`
                : ''
            }
          </div>
        `
        : '';

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-discovery modal-discovery-detail">
        <div class="discovery-banner ${isNew ? 'is-new' : ''}">
          <span>${isNew ? '✨ あたらしい発見！ 発見ノートに とうろくされたよ' : '📖 もういちど かんさつしてみよう'}</span>
        </div>
        ${celebrationHtml}
        <div class="discovery-body">
          <div class="discovery-col">
            <div class="discovery-header">
              <div class="discovery-badge-chip">${catIcon} ${catLabel} ・ ${areaName}${domainBadge}</div>
              <h2>${discovery.name}${quizCleared ? '<span class="quiz-cleared-pill">⭐ クイズクリア！</span>' : ''}${hasObservation ? '<span class="obs-done-pill">🎨 スケッチあり</span>' : ''}</h2>
            </div>
            <p class="discovery-summary">${discovery.summary}</p>
          </div>
          <div class="discovery-col">
            <div class="discovery-trivia-box">
              <div class="trivia-label">💡 もっと しりたい！ 暮らしの知恵</div>
              <p>${discovery.trivia}</p>
            </div>
            ${
              isSpecialty
                ? `<div class="specialty-banner"><strong>✨ ${ch.name}の 得意分野（${ch.specialtyTheme}）アドバイス：</strong>${ch.specialtyTip}</div>`
                : ''
            }
            <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
              <img src="${ch.facePath}" alt="${ch.name}" />
              <div>
                <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
                <p>「${discovery.comments[activeChar]}」</p>
              </div>
            </div>
          </div>
        </div>
        ${discovery.diagramId ? '<div id="discovery-diagram-slot"></div>' : ''}
        <div class="discovery-footer-actions">
          ${
            mgMeta
              ? `<button class="btn-minigame-cta" id="btn-launch-mg" type="button">${mgMeta.icon} ${mgMeta.kind === 'job' ? 'おしごと体験へ！' : `${mgMeta.title}を体験！`}</button>`
              : ''
          }
          ${
            canObserve
              ? `<button class="btn-obs-cta" id="btn-open-obs-sketch" type="button">${hasObservation ? '🎨 かんさつ日記を みる・かく' : '🎨 かんさつ日記（スケッチ）'}</button>`
              : ''
          }
          ${
            hasQuiz
              ? `<button class="btn-quiz-cta" id="btn-start-quiz" type="button">${quizCleared ? '⭐ クイズに もういちど ちょうせん' : '💡 生活クイズに ちょうせん！'}</button>`
              : ''
          }
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');
    if (discovery.diagramId) {
      const slot = document.getElementById('discovery-diagram-slot');
      if (slot) {
        this.activeDiagramCleanup = mountMechanismDiagram(slot, discovery.diagramId);
      }
    }
    document.getElementById('btn-launch-mg')?.addEventListener('click', () => {
      if (discovery.minigameId) this.callbacks.onOpenMinigame(discovery.minigameId);
    });
    document.getElementById('btn-open-obs-sketch')?.addEventListener('click', () => {
      this.callbacks.onOpenObservationEditor({ discovery });
    });
    document.getElementById('btn-start-quiz')?.addEventListener('click', () => {
      this.callbacks.onStartQuiz(discovery.id, 'none');
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openQuizModal(
    discovery: DiscoveryDef,
    quiz: QuizDef,
    activeChar: CharacterId,
    alreadyCleared: boolean,
    returnTo: 'none' | 'encyclopedia' | 'report',
  ): void {
    this.clearActiveDiagram();
    const ch = CHARACTERS[activeChar];
    const catIcon = CATEGORY_ICONS[discovery.category];
    const areaName = AREAS[discovery.area].name;
    const diagramId = quiz.diagramId ?? discovery.diagramId;

    // Deterministically rotate choices based on discoveryId so the right answer varies across ①/②/③
    let hash = 0;
    for (let i = 0; i < discovery.id.length; i++) {
      hash = (hash * 31 + discovery.id.charCodeAt(i)) >>> 0;
    }
    const offset = hash % 3;
    const order = [0, 1, 2].map((i) => (i + offset) % 3);
    const displayChoices = order.map((origIdx) => ({
      text: quiz.choices[origIdx],
      isCorrect: origIdx === quiz.correctIndex,
      wrongReason: quiz.wrongReasons?.[origIdx] ?? '',
    }));

    const nums = ['①', '②', '③'];
    const choicesHtml = displayChoices
      .map(
        (c, idx) => `
          <button class="quiz-choice-btn" data-choice-idx="${idx}" data-correct="${c.isCorrect ? '1' : '0'}" type="button">
            <span class="quiz-choice-num">${nums[idx]}</span>
            <span>${c.text}</span>
          </button>
        `,
      )
      .join('');

    const backLabel =
      returnTo === 'encyclopedia'
        ? '発見ノートに もどる'
        : returnTo === 'report'
          ? '成績表に もどる'
          : 'とじる';

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-discovery">
        <div class="quiz-banner">
          <span>💡 生活の知恵クイズ ・ ${catIcon} ${discovery.name}（${areaName}）</span>
        </div>
        <div class="quiz-question-box">
          <div class="quiz-q-label">${alreadyCleared ? '⭐ クリアずみ！ もういっかい かんがえてみよう' : 'もんだい（なんどでも ちょうせん できるよ！）'}</div>
          <p class="quiz-question-text">${quiz.question}</p>
        </div>
        <div class="quiz-choices" id="quiz-choices">${choicesHtml}</div>
        <div class="quiz-feedback is-hidden" id="quiz-feedback"></div>
        <div id="quiz-diagram-slot" class="is-hidden"></div>
        <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
          <img src="${ch.facePath}" alt="${ch.name}" />
          <div>
            <div class="comment-speaker" style="color:${ch.color}">${ch.name}のおうえん</div>
            <p id="quiz-cheer-text">「まちや おうちの 場面を おもいうかべて、これだ！と おもう こたえを えらんでね！」</p>
          </div>
        </div>
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-quiz-back" type="button">
            ${backLabel}
          </button>
        </div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    let solved = false;
    const feedbackEl = document.getElementById('quiz-feedback')!;
    const cheerEl = document.getElementById('quiz-cheer-text')!;
    const backBtn = document.getElementById('btn-quiz-back')!;
    const diagramSlot = document.getElementById('quiz-diagram-slot');

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-choice-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const idx = Number(btn.dataset.choiceIdx);
        const choice = displayChoices[idx];
        if (choice.isCorrect) {
          solved = true;
          btn.classList.add('is-correct');
          this.modalEl.querySelectorAll<HTMLButtonElement>('[data-choice-idx]').forEach((b) => {
            b.disabled = true;
          });
          feedbackEl.className = 'quiz-feedback is-correct';
          feedbackEl.innerHTML = furiHtml(`
            <div class="quiz-feedback-title">🎉 せいかい！ なるほど発見！</div>
            <div>${quiz.explanation}</div>
          `);
          if (diagramId && diagramSlot) {
            diagramSlot.classList.remove('is-hidden');
            this.clearActiveDiagram();
            this.activeDiagramCleanup = mountMechanismDiagram(diagramSlot, diagramId);
          }
          cheerEl.innerHTML = furiHtml('「やったね！ 毎日の 暮らしに やくだつ 知恵が またひとつ ふえたよ！」');
          backBtn.className = 'btn-primary-cta';
          backBtn.innerHTML = furiHtml(
            returnTo === 'encyclopedia'
              ? '発見ノートに もどる'
              : returnTo === 'report'
                ? '成績表に もどる'
                : '探検にもどる',
          );
          this.callbacks.onQuizCleared(discovery.id);
        } else {
          btn.classList.add('is-wrong');
          btn.disabled = true;
          const reasonHtml = choice.wrongReason
            ? choice.wrongReason
            : 'なるほど、そう おもうことも あるよね！ もういちど 場面を おもいうかべて、のこりの こたえから えらんでみよう！';
          feedbackEl.className = 'quiz-feedback is-wrong';
          feedbackEl.innerHTML = furiHtml(`
            <div class="quiz-feedback-title">💡 なるほど、もういちど かんがえてみよう！</div>
            <div>${reasonHtml}</div>
          `);
          cheerEl.innerHTML = furiHtml('「まちがえても だいじょうぶ！ 理由が わかると つぎは もっと バッチリ わかるよ！」');
          this.callbacks.onQuizWrong();
        }
      });
    });

    backBtn.addEventListener('click', () => {
      if (returnTo === 'encyclopedia') {
        this.callbacks.onOpenModal('encyclopedia');
      } else if (returnTo === 'report') {
        this.callbacks.onOpenModal('report');
      } else {
        this.callbacks.onCloseModal();
      }
    });
  }

  private renderReportCardHtml(save: SaveData, returnTo: 'encyclopedia' | 'report'): string {
    const data = buildReportCardData(save);
    const { titleProgress: tp, rankProgress: rp, summary: s } = data;

    const rankLadderHtml = MEIJIN_RANKS.map((r) => {
      const reached = rp.points >= r.minPoints;
      const isCur = rp.current.level === r.level;
      return `
        <div class="report-ladder-chip ${reached ? 'is-reached' : 'is-locked'} ${isCur ? 'is-current' : ''}" title="${r.name}（${r.minPoints}pt〜）">
          <span class="ladder-grade">${r.icon} ${r.grade}</span>
          <span class="ladder-pt">${r.minPoints}pt</span>
        </div>
      `;
    }).join('');

    const titleMilestonesHtml = DISCOVERY_TITLES.map((t) => {
      const earned = tp.foundCount >= t.minCount;
      const isCur = tp.current.id === t.id;
      return `
        <div class="report-milestone-chip ${earned ? 'is-earned' : 'is-locked'} ${isCur ? 'is-current' : ''}">
          <span class="ms-icon">${earned ? t.icon : '🔒'}</span>
          <div class="ms-body">
            <div class="ms-name">${t.name}</div>
            <div class="ms-req">${t.minCount}こ〜${earned ? ' ✓獲得ずみ' : `（あと ${t.minCount - tp.foundCount}こ）`}</div>
          </div>
        </div>
      `;
    }).join('');

    const catRowsHtml = data.categoryRows
      .map(
        (c) => `
          <div class="report-cat-row">
            <div class="report-cat-head">
              <span class="report-cat-title">${c.icon} ${c.label}</span>
              <span class="report-stamp tone-${c.stampTone}">${c.stampText}</span>
            </div>
            <div class="report-cat-metrics">
              <div class="report-metric">
                <div class="report-metric-top">
                  <span>🔍 発見</span>
                  <strong>${c.found} / ${c.total}（${c.foundPct}%）</strong>
                </div>
                <div class="report-bar-track"><div class="report-bar-fill fill-disc" style="width:${c.foundPct}%"></div></div>
              </div>
              <div class="report-metric">
                <div class="report-metric-top">
                  <span>💡 生活クイズ</span>
                  <strong>${c.quizCleared} / ${c.quizTotal}（${c.quizPct}%）</strong>
                </div>
                <div class="report-bar-track"><div class="report-bar-fill fill-quiz" style="width:${c.quizPct}%"></div></div>
              </div>
            </div>
          </div>
        `,
      )
      .join('');

    const domainRowsHtml = data.domainRows
      .map(
        (d) => `
          <div class="report-domain-card">
            <div class="report-domain-head">
              <span class="report-domain-name">${d.icon} ${d.label}</span>
              <span class="report-stamp-mini tone-${d.stampTone}">${d.overallPct}%</span>
            </div>
            <div class="report-bar-track"><div class="report-bar-fill fill-domain" style="width:${d.overallPct}%"></div></div>
            <div class="report-domain-counts">
              <span>🔍 発見 ${d.found}/${d.discTotal}</span>
              <span>💡 クイズ ${d.quizTotal > 0 ? `${d.quizCleared}/${d.quizTotal}` : '—'}</span>
              <span>🎮 体験 ${d.mgTotal > 0 ? `${d.mgCleared}/${d.mgTotal}` : '—'}</span>
            </div>
          </div>
        `,
      )
      .join('');

    const clearedQuizHtml =
      data.clearedQuizItems.length === 0
        ? '<p class="journal-empty">まだ クリアした クイズは ありません。町の発見を しらべて「💡 生活クイズ」に ちょうせんしてみよう！</p>'
        : `
          <div class="report-quiz-grid">
            ${data.clearedQuizItems
              .slice(0, 24)
              .map(
                (item) => `
                  <div class="report-quiz-chip">
                    <div class="report-quiz-top">
                      <span>${item.categoryIcon} <strong>${item.discovery.name}</strong></span>
                      <button class="report-mini-btn" data-report-quiz="${item.discovery.id}" data-return-to="${returnTo}" type="button">もういちど</button>
                    </div>
                    <div class="report-quiz-sub">${item.areaName} ・ ${item.categoryLabel}</div>
                    <div class="report-quiz-exp">${item.quiz.explanation}</div>
                  </div>
                `,
              )
              .join('')}
          </div>
          ${
            data.clearedQuizItems.length > 24
              ? `<p class="report-more-note">ほかにも ${data.clearedQuizItems.length - 24}もんの クイズを クリアしているよ！（発見ノートで ぜんぶ みられるよ）</p>`
              : ''
          }
        `;

    const mgRecordsHtml = data.minigameItems
      .map(
        (m) => `
          <div class="report-mg-chip ${m.cleared ? 'is-done' : ''}">
            <div class="report-mg-top">
              <span>${m.icon} <strong>${m.title}</strong></span>
              <button class="report-mini-btn" data-launch-mg="${m.id}" type="button">${m.cleared ? `${m.count}回・もう1回` : 'やってみる'}</button>
            </div>
            <div class="report-mg-sub">${m.kind === 'job' ? '🧑‍🚒 お仕事体験' : '🎮 くらし体験'} ・ ${DOMAIN_LABELS[m.domain]}</div>
            ${m.cleared ? `<div class="report-mg-note">📝 ${m.note}</div>` : '<div class="report-mg-note is-muted">まだ 体験していません</div>'}
          </div>
        `,
      )
      .join('');

    return `
      <div class="report-root">
        <div class="report-hero-grid">
          <div class="report-hero-card is-rank">
            <div class="report-hero-eyebrow">🏆 生活めいじんランク</div>
            <div class="report-hero-main">
              <div class="report-big-badge" style="background:${rp.current.bgColor}; color:${rp.current.color}; border-color:${rp.current.color}">
                <span class="report-big-ico">${rp.current.icon}</span>
                <span class="report-big-grade">ランク ${rp.current.grade}</span>
              </div>
              <div class="report-hero-meta">
                <div class="report-hero-name">${rp.current.name}</div>
                <div class="report-hero-pts">めいじんポイント: <strong>${rp.points}</strong> / ${rp.maxPoints} pt（${rp.ratePct}%）</div>
              </div>
            </div>
            <div class="report-pt-breakdown">
              <span>🔍 発見 ${rp.discoveredPts}pt</span>
              <span>💡 クイズ ${rp.quizPts}pt</span>
              <span>🎮 体験 ${rp.minigamePts}pt</span>
              <span>🎯 ミッション ${rp.missionPts}pt</span>
              <span>🎨 かんさつ ${rp.observationPts}pt</span>
            </div>
            <div class="report-bar-track is-tall"><div class="report-bar-fill fill-rank" style="width:${rp.progressPct}%"></div></div>
            <div class="report-next-hint">
              ${
                rp.next
                  ? `つぎの「${rp.next.icon} ランク${rp.next.grade} ${rp.next.name}」まで あと <strong>${rp.pointsToNext}</strong> pt！`
                  : '🎉 さいこうランク「きわめし生活大めいじん」たっせい！'
              }
            </div>
            <div class="report-ladder">${rankLadderHtml}</div>
          </div>

          <div class="report-hero-card is-title">
            <div class="report-hero-eyebrow">🎖️ 発見の 称号（しょうごう）</div>
            <div class="report-hero-main">
              <div class="report-big-badge" style="background:${tp.current.bgColor}; color:${tp.current.color}; border-color:${tp.current.color}">
                <span class="report-big-ico">${tp.current.icon}</span>
                <span class="report-big-grade">${tp.foundCount}こ</span>
              </div>
              <div class="report-hero-meta">
                <div class="report-hero-name">${tp.current.name}</div>
                <div class="report-hero-pts">発見した数: <strong>${tp.foundCount}</strong> / ${tp.totalCount} こ</div>
              </div>
            </div>
            <p class="report-hero-msg">${tp.current.message}</p>
            <div class="report-bar-track is-tall"><div class="report-bar-fill fill-title" style="width:${tp.progressPct}%"></div></div>
            <div class="report-next-hint">
              ${
                tp.next
                  ? `つぎの 称号「${tp.next.icon} ${tp.next.name}（${tp.next.minCount}こ）」まで あと <strong>${tp.remaining}</strong> こ！`
                  : tp.isAllComplete
                    ? '👑 全224この 発見を 完全制覇したよ！'
                    : `🎉 さいこう 称号「${tp.current.name}」を かくとく！（全制覇まであと ${tp.totalCount - tp.foundCount}こ）`
              }
            </div>
          </div>
        </div>

        <div class="report-section">
          <div class="report-section-title">🎖️ 発見個数でもらえる 称号リスト（全7だんかい）</div>
          <div class="report-milestone-grid">${titleMilestonesHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📈 これまでの たんけん・生活のきろく</div>
          <div class="report-stats-grid">
            <div class="report-stat-box">
              <div class="stat-label">🔍 発見した数</div>
              <div class="stat-val"><strong>${s.discoveredCount}</strong> / ${s.totalDiscoveries}</div>
              <div class="stat-sub">達成率 ${Math.round((s.discoveredCount / Math.max(1, s.totalDiscoveries)) * 100)}%</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">💡 生活科クイズ</div>
              <div class="stat-val"><strong>${s.clearedQuizCount}</strong> / ${s.totalQuizzes}</div>
              <div class="stat-sub">生活の不思議: ${s.wondersQuizCleared}/${s.wondersQuizTotal}もん</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🎮 くらし・お仕事体験</div>
              <div class="stat-val"><strong>${s.completedLifeCount + s.completedJobCount}</strong> / ${s.totalLifeGames + s.totalJobGames}</div>
              <div class="stat-sub">くらし ${s.completedLifeCount}/${s.totalLifeGames} ・ お仕事 ${s.completedJobCount}/${s.totalJobGames}（合計 ${s.totalMinigamePlays}かい）</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🎯 ミッション＆🎨 かんさつ</div>
              <div class="stat-val"><strong>${s.clearedMissionCount}</strong> / ${s.totalMissions} ミッション</div>
              <div class="stat-sub">クリア合計 ${s.totalMissionClears}回 ・ かんさつ日記 ${s.observationCount}さつ</div>
            </div>
            <div class="report-stat-box">
              <div class="stat-label">🗺️ まちと 仲間</div>
              <div class="stat-val"><strong>${s.visitedAreaCount}</strong> / ${s.totalAreas} エリア</div>
              <div class="stat-sub">ナビ ${s.talkedNpcCount}/${s.totalNpcs}にん ・ パン ${s.boughtBreadsCount}こ</div>
            </div>
          </div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📊 図鑑カテゴリー別の 成績表（5分野）</div>
          <div class="report-cat-list">${catRowsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">📚 生活科テーマ別の 成績表（10分野）</div>
          <div class="report-domain-grid">${domainRowsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">🎮 くらし・お仕事体験の きろく（${s.completedLifeCount + s.completedJobCount} / ${s.totalLifeGames + s.totalJobGames}）</div>
          <div class="report-mg-grid">${mgRecordsHtml}</div>
        </div>

        <div class="report-section">
          <div class="report-section-title">💡 クリアした 生活クイズの 振り返り（${s.clearedQuizCount} / ${s.totalQuizzes}）</div>
          ${clearedQuizHtml}
        </div>
      </div>
    `;
  }

  private bindReportCardListeners(): void {
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-report-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.reportQuiz!;
        const ret = (btn.dataset.returnTo as 'encyclopedia' | 'report') || 'report';
        this.callbacks.onStartQuiz(id, ret);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-launch-mg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onOpenMinigame(btn.dataset.launchMg as MinigameId);
      });
    });
  }

  openEncyclopediaModal(save: SaveData): void {
    this.clearActiveDiagram();
    const categories: DiscoveryCategory[] = ['creatures', 'plants', 'equipment', 'town', 'wonders'];
    const lifeGames = MINIGAME_LIST.filter((m) => m.kind !== 'job');
    const jobGames = MINIGAME_LIST.filter((m) => m.kind === 'job');
    const completedLifeCount = lifeGames.filter((m) => Boolean(save.completedMinigames?.[m.id])).length;
    const completedJobCount = jobGames.filter((m) => Boolean(save.completedMinigames?.[m.id])).length;
    const completedMgCount = completedLifeCount + completedJobCount;
    const rankInfo = computeMeijinRank(save);

    const tabsHtml =
      categories
        .map((cat) => {
          const total = DISCOVERIES.filter((d) => d.category === cat).length;
          const found = DISCOVERIES.filter((d) => d.category === cat && save.discovered[d.id]).length;
          const active = cat === this.activeEncycloTab ? 'is-active' : '';
          return `
            <button class="encyclo-tab ${active}" data-tab="${cat}" type="button">
              <span>${CATEGORY_ICONS[cat]} ${CATEGORY_LABELS[cat]}</span>
              <span class="tab-count">${found}/${total}</span>
            </button>
          `;
        })
        .join('') +
      `
        <button class="encyclo-tab ${this.activeEncycloTab === 'experiences' ? 'is-active' : ''}" data-tab="experiences" type="button">
          <span>🎮 くらし体験</span>
          <span class="tab-count">${completedLifeCount}/${lifeGames.length}</span>
        </button>
        <button class="encyclo-tab ${this.activeEncycloTab === 'jobs' ? 'is-active' : ''}" data-tab="jobs" type="button">
          <span>🧑‍🚒 お仕事体験</span>
          <span class="tab-count">${completedJobCount}/${jobGames.length}</span>
        </button>
        <button class="encyclo-tab ${this.activeEncycloTab === 'report' ? 'is-active' : ''}" data-tab="report" type="button">
          <span>📊 成績表・ランク</span>
          <span class="tab-count">ランク${rankInfo.current.grade}</span>
        </button>
      `;

    let filterHtml = '';
    let listHtml = '';
    if (this.activeEncycloTab === 'report') {
      listHtml = this.renderReportCardHtml(save, 'encyclopedia');
    } else if (this.activeEncycloTab === 'experiences' || this.activeEncycloTab === 'jobs') {
      const pool = this.activeEncycloTab === 'jobs' ? jobGames : lifeGames;
      listHtml = pool
        .map((m) => {
          const rec = save.completedMinigames?.[m.id];
          return `
            <div class="mg-notebook-card ${rec ? 'is-done' : ''}">
              <div class="encyclo-card-head">
                <span class="encyclo-icon">${m.icon}</span>
                <div class="encyclo-title-block">
                  <div class="encyclo-title">
                    ${m.title}
                    ${rec ? `<span class="quiz-cleared-pill">⭐ ${rec.count}回クリア！</span>` : ''}
                  </div>
                  <div class="encyclo-area">${DOMAIN_ICONS[m.domain]} ${DOMAIN_LABELS[m.domain]} ・ 場所: ${m.locationHint}</div>
                </div>
                <button class="encyclo-more-btn" data-launch-mg="${m.id}" type="button">
                  ${rec ? 'もういちど遊ぶ' : '体験する'}
                </button>
              </div>
              <p class="encyclo-summary">${m.summary}</p>
              ${rec ? `<div class="encyclo-trivia"><strong>きろく：</strong>${rec.note}</div>` : ''}
            </div>
          `;
        })
        .join('');
    } else {
      const filterOpts: { id: 'all' | 'found' | 'diagram' | 'quiz'; label: string }[] = [
        { id: 'all', label: 'すべて' },
        { id: 'found', label: '✓ 発見ずみ' },
        { id: 'diagram', label: '🎬 動くしくみ図つき' },
        { id: 'quiz', label: '💡 クイズあり' },
      ];
      filterHtml = `
        <div class="encyclo-filter-row">
          ${filterOpts
            .map(
              (f) =>
                `<button class="encyclo-filter-pill ${this.activeEncycloFilter === f.id ? 'is-active' : ''}" data-filter="${f.id}" type="button">${f.label}</button>`,
            )
            .join('')}
        </div>
      `;

      const items = DISCOVERIES.filter((d) => {
        if (d.category !== this.activeEncycloTab) return false;
        if (this.activeEncycloFilter === 'found') return Boolean(save.discovered[d.id]);
        if (this.activeEncycloFilter === 'diagram') return Boolean(d.diagramId);
        if (this.activeEncycloFilter === 'quiz') return Boolean(QUIZ_MAP[d.id]);
        return true;
      });
      listHtml =
        items.length === 0
          ? '<p class="journal-empty">この条件に あてはまる 項目は まだ ありません。ほかの フィルターや タブも みてみよう！</p>'
          : items
              .map((d) => {
                const rec = save.discovered[d.id];
                const domain = getDiscoveryDomain(d);
                if (!rec) {
                  const condHints: string[] = [];
                  if (d.seasons?.length) condHints.push(d.seasons.map((s) => SEASON_META[s].label).join('・'));
                  if (d.weathers?.length) condHints.push(d.weathers.map((w) => WEATHER_META[w].label).join('・'));
                  const condTag = condHints.length > 0 ? `【${condHints.join(' / ')}限定】` : '';
                  return `
                    <div class="encyclo-card is-locked">
                      <div class="encyclo-card-head">
                        <span class="encyclo-q">？</span>
                        <div>
                          <div class="encyclo-title">まだ みつかっていない 発見 ${condTag}</div>
                          <div class="encyclo-area">ヒント: ${AREAS[d.area].name}を あるいてみよう（${DOMAIN_LABELS[domain]}）</div>
                        </div>
                      </div>
                    </div>
                  `;
                }
                const finder = CHARACTERS[rec.discoveredBy];
                const expanded = this.expandedDiscoveryId === d.id;
                const quizCleared = Boolean(save.clearedQuizzes[d.id]);
                const hasQuiz = Boolean(QUIZ_MAP[d.id]);
                const canObserve = isNatureObservable(d);
                const hasObs = Boolean(save.observations?.[`obs_${d.id}`]);
                return `
                  <div class="encyclo-card is-found">
                    <div class="encyclo-card-head">
                      <span class="encyclo-icon">${CATEGORY_ICONS[d.category]}</span>
                      <div class="encyclo-title-block">
                        <div class="encyclo-title">
                          ${d.name}
                          <span class="domain-chip">${DOMAIN_ICONS[domain]} ${DOMAIN_LABELS[domain]}</span>
                          ${d.diagramId ? '<span class="quiz-cleared-pill">🎬 しくみ図</span>' : ''}
                          ${quizCleared ? '<span class="quiz-cleared-pill">⭐ クイズクリア！</span>' : ''}
                          ${hasObs ? '<span class="obs-done-pill">🎨 スケッチあり</span>' : ''}
                        </div>
                        <div class="encyclo-area">${AREAS[d.area].name} ・ ${finder.name}が 発見</div>
                      </div>
                      <button class="encyclo-more-btn" data-expand="${d.id}" type="button">
                        ${expanded ? 'とじる' : 'くわしく'}
                      </button>
                    </div>
                    <p class="encyclo-summary">${d.summary}</p>
                    ${
                      expanded
                        ? `
                          <div class="encyclo-detail">
                            <div class="encyclo-trivia"><strong>暮らしの知恵：</strong>${d.trivia}</div>
                            ${d.diagramId ? `<div id="encyclo-diagram-slot-${d.id}"></div>` : ''}
                            <div class="encyclo-comment" style="border-left-color:${CHARACTERS[save.activeCharacter].color}">
                              <strong>${CHARACTERS[save.activeCharacter].name}：</strong>「${d.comments[save.activeCharacter]}」
                            </div>
                            ${
                              hasQuiz || d.minigameId || canObserve
                                ? `
                                  <div class="encyclo-quiz-row">
                                    ${
                                      d.minigameId
                                        ? `<button class="btn-encyclo-quiz" data-launch-mg="${d.minigameId}" type="button">${MINIGAME_MAP[d.minigameId].icon} ${MINIGAME_MAP[d.minigameId].kind === 'job' ? 'おしごと体験へ！' : '体験ミニゲームへ！'}</button>`
                                        : ''
                                    }
                                    ${
                                      canObserve
                                        ? `<button class="btn-encyclo-obs" data-obs-disc-id="${d.id}" type="button">${hasObs ? '🎨 かんさつ日記を みる・かく' : '🎨 かんさつ日記に かく'}</button>`
                                        : ''
                                    }
                                    ${
                                      hasQuiz
                                        ? `<button class="btn-encyclo-quiz" data-quiz-id="${d.id}" type="button">${quizCleared ? '⭐ クイズに もういちど ちょうせん' : '💡 生活クイズに ちょうせん！'}</button>`
                                        : ''
                                    }
                                  </div>
                                `
                                : ''
                            }
                          </div>
                        `
                        : ''
                    }
                  </div>
                `;
              })
              .join('');
    }

    const totalFound = Object.keys(save.discovered).length;
    const totalQuizzesCleared = Object.keys(save.clearedQuizzes).length;
    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>📖 まちの発見ノート（${totalFound} / ${DISCOVERIES.length}）</h2>
            <p class="modal-sub">町の設備・生活の不思議・お仕事体験が 記録されるよ！ クイズ: ${totalQuizzesCleared}/${QUIZZES.length} ／ 体験: ${completedMgCount}/${MINIGAME_LIST.length}</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="encyclo-tabs">${tabsHtml}</div>
        ${filterHtml}
        <div class="encyclo-list">${listHtml}</div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    if (this.expandedDiscoveryId) {
      const expDisc = DISCOVERY_MAP[this.expandedDiscoveryId];
      if (expDisc?.diagramId) {
        const slot = document.getElementById(`encyclo-diagram-slot-${expDisc.id}`);
        if (slot) {
          this.activeDiagramCleanup = mountMechanismDiagram(slot, expDisc.diagramId);
        }
      }
    }

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeEncycloTab = btn.dataset.tab as DiscoveryCategory | 'experiences' | 'jobs' | 'report';
        this.expandedDiscoveryId = null;
        this.openEncyclopediaModal(save);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeEncycloFilter = btn.dataset.filter as 'all' | 'found' | 'diagram' | 'quiz';
        this.expandedDiscoveryId = null;
        this.openEncyclopediaModal(save);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-expand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.expand!;
        this.expandedDiscoveryId = this.expandedDiscoveryId === id ? null : id;
        this.openEncyclopediaModal(save);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-obs-disc-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const disc = DISCOVERY_MAP[btn.dataset.obsDiscId!];
        if (disc) this.callbacks.onOpenObservationEditor({ discovery: disc });
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-quiz-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quizId!;
        this.callbacks.onStartQuiz(id, 'encyclopedia');
      });
    });
    this.bindReportCardListeners();
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openJournalModal(save: SaveData, sketches: Record<string, string> = {}): void {
    this.clearActiveDiagram();
    const earned = computeEarnedBadges(save);
    const rankInfo = computeMeijinRank(save);
    const titleInfo = getDiscoveryTitleProgress(Object.keys(save.discovered).length);
    const clearedMissionCount = Object.keys(save.completedMissions ?? {}).length;
    const obsCount = Object.keys(save.observations ?? {}).length;

    const tabsHtml = `
      <div class="journal-tabs is-3col">
        <button class="journal-tab ${this.activeJournalTab === 'journal' ? 'is-active' : ''}" data-jtab="journal" type="button">
          📓 日誌とバッジ（${earned.size}/${BADGES.length}）
        </button>
        <button class="journal-tab ${this.activeJournalTab === 'observation' ? 'is-active' : ''}" data-jtab="observation" type="button">
          🎨 かんさつ日記（${obsCount}さつ）
        </button>
        <button class="journal-tab ${this.activeJournalTab === 'report' ? 'is-active' : ''}" data-jtab="report" type="button">
          📊 成績表・ランク（${rankInfo.current.grade}）
        </button>
      </div>
    `;

    let bodyHtml = '';
    if (this.activeJournalTab === 'report') {
      bodyHtml = this.renderReportCardHtml(save, 'report');
    } else if (this.activeJournalTab === 'observation') {
      bodyHtml = renderObservationListHtml(save, sketches);
    } else {
      const badgesHtml = BADGES.map((b) => {
        const ok = earned.has(b.id);
        return `
          <div class="badge-card ${ok ? 'is-earned' : 'is-locked'}">
            <div class="badge-icon" style="${ok ? `background:${b.color}` : ''}">${ok ? b.icon : '🔒'}</div>
            <div>
              <div class="badge-name">${b.name}</div>
              <div class="badge-desc">${b.description}</div>
            </div>
          </div>
        `;
      }).join('');

      const entriesHtml =
        save.journal.length === 0
          ? '<p class="journal-empty">まだ きろくが ありません。町を あるいて 気になるものを しらべたり、お仕事体験に ちょうせんしよう！</p>'
          : save.journal
              .slice(0, 20)
              .map((e) => {
                const ch = CHARACTERS[e.characterId];
                return `
                  <div class="journal-row">
                    <span class="journal-time">${e.timeLabel}</span>
                    <span class="journal-char" style="background:${ch.color}">${ch.shortName}</span>
                    <div class="journal-body">
                      <div class="journal-title">${e.title}</div>
                      <div class="journal-detail">${e.detail}</div>
                    </div>
                  </div>
                `;
              })
              .join('');

      bodyHtml = `
        <div class="journal-rank-banner">
          <div class="journal-rank-info">
            <span class="journal-rank-pill">${rankInfo.current.icon} ランク${rankInfo.current.grade}「${rankInfo.current.name}」</span>
            <span class="journal-title-pill">${titleInfo.current.icon} 称号「${titleInfo.current.name}」</span>
            <span class="journal-title-pill">🎯 ミッション ${clearedMissionCount}/${MISSIONS.length}</span>
          </div>
          <button class="encyclo-more-btn" id="btn-jump-report" type="button">📊 成績表を くわしく見る</button>
        </div>
        <div class="journal-section-title">🏅 探検バッジ（${earned.size} / ${BADGES.length}）</div>
        <div class="badge-grid">${badgesHtml}</div>
        <div class="journal-section-title">📝 きょうの あしあと</div>
        <div class="journal-list">${entriesHtml}</div>
      `;
    }

    const visitedNames = save.visitedAreas.map((a) => AREAS[a].name).join('・');
    const clearedQuizCount = Object.keys(save.clearedQuizzes).length;
    const completedMgCount = Object.keys(save.completedMinigames ?? {}).length;

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>${this.activeJournalTab === 'report' ? '📊 成績表と 生活めいじんランク' : this.activeJournalTab === 'observation' ? '🎨 いきもの・しぜん かんさつ日記' : '📓 冒険日誌とバッジ'}</h2>
            <p class="modal-sub">エリア: ${visitedNames} ／ 🎯 ミッション: ${clearedMissionCount}/${MISSIONS.length} ／ 💡 クイズ: ${clearedQuizCount}/${QUIZZES.length} ／ 🎮 体験: ${completedMgCount}/${MINIGAME_LIST.length}</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        ${tabsHtml}
        ${bodyHtml}
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-jtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeJournalTab = btn.dataset.jtab as 'journal' | 'observation' | 'report';
        this.openJournalModal(save, sketches);
      });
    });
    document.getElementById('btn-jump-report')?.addEventListener('click', () => {
      this.activeJournalTab = 'report';
      this.openJournalModal(save, sketches);
    });
    if (this.activeJournalTab === 'report') {
      this.bindReportCardListeners();
    } else if (this.activeJournalTab === 'observation') {
      bindObservationListListeners(this.modalEl, save, {
        onOpenEditor: (target) => this.callbacks.onOpenObservationEditor(target),
        onDeleteEntry: (obsId) => this.callbacks.onDeleteObservation(obsId),
        onClose: () => this.callbacks.onCloseModal(),
        onPlayClick: () => this.callbacks.onPlayClick(),
      });
    }
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openMissionsModal(save: SaveData): void {
    this.clearActiveDiagram();
    const clearedCount = Object.keys(save.completedMissions ?? {}).length;
    const totalClears = Object.values(save.completedMissions ?? {}).reduce((a, r) => a + (r?.count ?? 0), 0);
    const activeDef = save.activeMission ? MISSION_MAP[save.activeMission.missionId] : undefined;
    const recommended = getTodaysRecommendedMissions(save);

    const diffLabel = (d: 1 | 2 | 3) => (d === 1 ? '★ かんたん' : d === 2 ? '★★ ふつう' : '★★★ チャレンジ');

    const activeCardHtml = activeDef
      ? (() => {
          const sum = getMissionRemainingSummary(activeDef, save);
          const stepsHtml = activeDef.steps
            .map((s) => {
              const cur = Math.min(s.targetCount, save.activeMission?.stepCounts[s.id] ?? 0);
              const done = cur >= s.targetCount;
              return `
                <div class="mission-step-row ${done ? 'is-done' : ''}">
                  <span class="mission-step-check">${done ? '✅' : '⬜'}</span>
                  <div class="mission-step-body">
                    <div class="mission-step-label">${s.label} <strong>(${cur}/${s.targetCount})</strong></div>
                    ${!done ? `<div class="mission-step-hint">💡 ヒント：${s.hint}</div>` : ''}
                  </div>
                </div>
              `;
            })
            .join('');
          return `
            <div class="mission-active-panel">
              <div class="mission-active-head">
                <div>
                  <span class="mission-active-eyebrow">🔥 いま ちょうせん中の ミッション（あと ${sum.remainingUnits}つ！）</span>
                  <h3>${activeDef.icon} ${activeDef.title}</h3>
                </div>
                <button class="mission-abandon-btn" id="btn-mission-abandon" type="button">いったん やめる</button>
              </div>
              <div class="mission-steps-list">${stepsHtml}</div>
            </div>
          `;
        })()
      : '';

    const recCardsHtml = recommended
      .map((m) => {
        const rec = save.completedMissions?.[m.id];
        const cat = MISSION_CATEGORY_META[m.category];
        const isCurrent = save.activeMission?.missionId === m.id;
        return `
          <div class="mission-rec-card ${isCurrent ? 'is-current' : ''}">
            <div class="mission-card-top">
              <span class="mission-cat-pill" style="background:${cat.bgColor}; color:${cat.color}">${cat.icon} ${cat.label}</span>
              <span class="mission-diff-pill">${diffLabel(m.difficulty)}</span>
            </div>
            <div class="mission-card-title">${m.icon} ${m.title}</div>
            <p class="mission-card-desc">${m.description}</p>
            <div class="mission-card-foot">
              <span class="mission-reward">🪙 +${m.rewardCoins}ニコ ${rec ? `・ ⭐ ${rec.count}回クリア` : ''}</span>
              <button class="mission-go-btn" data-start-mission="${m.id}" type="button" ${isCurrent ? 'disabled' : ''}>
                ${isCurrent ? '挑戦中' : 'えらんで出発！'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const catTabsHtml = `
      <button class="encyclo-filter-pill ${this.activeMissionFilter === 'all' ? 'is-active' : ''}" data-mcat="all" type="button">すべて (${MISSIONS.length})</button>
      ${MISSION_CATEGORY_ORDER.map((c) => {
        const meta = MISSION_CATEGORY_META[c];
        return `<button class="encyclo-filter-pill ${this.activeMissionFilter === c ? 'is-active' : ''}" data-mcat="${c}" type="button">${meta.icon} ${meta.label}</button>`;
      }).join('')}
    `;

    const statusTabsHtml = `
      <button class="mission-status-pill ${this.activeMissionStatus === 'all' ? 'is-active' : ''}" data-mstatus="all" type="button">ぜんぶ</button>
      <button class="mission-status-pill ${this.activeMissionStatus === 'todo' ? 'is-active' : ''}" data-mstatus="todo" type="button">まだクリアしてない</button>
      <button class="mission-status-pill ${this.activeMissionStatus === 'done' ? 'is-active' : ''}" data-mstatus="done" type="button">⭐ クリアずみ</button>
    `;

    const filteredMissions = MISSIONS.filter((m) => {
      if (this.activeMissionFilter !== 'all' && m.category !== this.activeMissionFilter) return false;
      const done = Boolean(save.completedMissions?.[m.id]);
      if (this.activeMissionStatus === 'todo' && done) return false;
      if (this.activeMissionStatus === 'done' && !done) return false;
      return true;
    });

    const listHtml =
      filteredMissions.length === 0
        ? '<p class="journal-empty">あてはまる ミッションが ありません。ほかの フィルターも みてみてね！</p>'
        : filteredMissions
            .map((m) => {
              const rec = save.completedMissions?.[m.id];
              const cat = MISSION_CATEGORY_META[m.category];
              const isCurrent = save.activeMission?.missionId === m.id;
              const areaName = m.recommendedArea ? AREAS[m.recommendedArea]?.name : 'まち全体';
              const stepsPreview = m.steps.map((s) => `<li>${s.label}</li>`).join('');
              return `
                <div class="mission-item-card ${rec ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}">
                  <div class="mission-item-head">
                    <div class="mission-item-badges">
                      <span class="mission-cat-pill" style="background:${cat.bgColor}; color:${cat.color}">${cat.icon} ${cat.label}</span>
                      <span class="mission-diff-pill">${diffLabel(m.difficulty)}</span>
                      <span class="mission-subj-pill">📘 ${m.subjectLabel}</span>
                      ${rec ? `<span class="quiz-cleared-pill">⭐ ${rec.count}回クリア</span>` : ''}
                    </div>
                    <button class="mission-go-btn" data-start-mission="${m.id}" type="button" ${isCurrent ? 'disabled' : ''}>
                      ${isCurrent ? 'ちょうせん中' : rec ? 'もう1回ちょうせん' : 'このミッションへ！'}
                    </button>
                  </div>
                  <div class="mission-item-title">${m.icon} ${m.title}</div>
                  <p class="mission-item-desc">${m.description}</p>
                  <ul class="mission-item-steps">${stepsPreview}</ul>
                  <div class="mission-item-meta">📍 おすすめ場所：${areaName}　／　🪙 ごほうび：+${m.rewardCoins}ニコ</div>
                </div>
              `;
            })
            .join('');

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>🎯 きょうの ミッション（クリア ${clearedCount} / ${MISSIONS.length}しゅるい ・ 合計${totalClears}回）</h2>
            <p class="modal-sub">小学生の 生活・安全・自然・社会につながる ミッションが いっぱい！ どの 発見も 図鑑と 共通で つみあがるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>

        <div class="mission-mode-switcher">
          <button class="mode-switch-pill ${save.playMode === 'free' ? 'is-active' : ''}" id="btn-mode-free" type="button">
            🧭 じゆうに たんけんモード
          </button>
          <button class="mode-switch-pill ${save.playMode === 'mission' ? 'is-active' : ''}" id="btn-mode-mission" type="button">
            🎯 きょうの ミッションモード
          </button>
        </div>

        ${activeCardHtml}

        <div class="mission-section-head">🌟 きょうの おすすめミッション（きせつ・てんきに合わせて 3つ）</div>
        <div class="mission-rec-grid">${recCardsHtml}</div>

        <div class="mission-section-head">📋 すべての ミッション一覧（${MISSIONS.length}しゅるい）</div>
        <div class="encyclo-filter-row">${catTabsHtml}</div>
        <div class="mission-status-row">${statusTabsHtml}</div>
        <div class="mission-list">${listHtml}</div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    document.getElementById('btn-mode-free')?.addEventListener('click', () => {
      this.callbacks.onSwitchPlayMode('free');
    });
    document.getElementById('btn-mode-mission')?.addEventListener('click', () => {
      this.callbacks.onSwitchPlayMode('mission');
    });
    document.getElementById('btn-mission-abandon')?.addEventListener('click', () => {
      this.callbacks.onAbandonMission();
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-start-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onStartMission(btn.dataset.startMission!);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-mcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onPlayClick();
        this.activeMissionFilter = btn.dataset.mcat as 'all' | MissionCategory;
        this.openMissionsModal(save);
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-mstatus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onPlayClick();
        this.activeMissionStatus = btn.dataset.mstatus as 'all' | 'todo' | 'done';
        this.openMissionsModal(save);
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openObservationList(save: SaveData, sketches: Record<string, string>, savedTitle?: string): void {
    this.clearActiveDiagram();
    openObservationListModal(
      this.modalEl,
      save,
      sketches,
      {
        onOpenEditor: (target) => this.callbacks.onOpenObservationEditor(target),
        onDeleteEntry: (obsId) => this.callbacks.onDeleteObservation(obsId),
        onClose: () => this.callbacks.onCloseModal(),
        onPlayClick: () => this.callbacks.onPlayClick(),
      },
      savedTitle,
    );
  }

  openObservationEditor(
    params: {
      discovery?: DiscoveryDef;
      entry?: ObservationEntry;
      isFree?: boolean;
      currentArea: AreaId;
      timeLabel: string;
    },
    save: SaveData,
    existingSketchUrl: string | null,
  ): void {
    this.clearActiveDiagram();
    openObservationEditorModal(this.modalEl, params, save, existingSketchUrl, {
      onSave: (entry, sketchDataUrl) => this.callbacks.onSaveObservation(entry, sketchDataUrl),
      onBackToList: () => this.callbacks.onOpenModal('observation_list'),
      onClose: () => this.callbacks.onCloseModal(),
      onPlayClick: () => this.callbacks.onPlayClick(),
    });
  }

  openMapModal(save: SaveData, currentArea: AreaId): void {
    this.clearActiveDiagram();
    const { period, label: timeLabel, icon: timeIcon } = getTimePeriod(save.timeMinutes);
    const seasonInfo = SEASON_META[save.season];
    const weatherInfo = WEATHER_META[save.weather];
    const cellsHtml = AREA_GRID.flat()
      .map((areaId) => {
        const info = AREAS[areaId];
        const isCurrent = areaId === currentArea;
        const visited = save.visitedAreas.includes(areaId);
        const areaDiscoveries = DISCOVERIES.filter((d) => d.area === areaId);
        const foundCount = areaDiscoveries.filter((d) => Boolean(save.discovered[d.id])).length;

        const navsHere = CHARACTER_ORDER.filter((charId) => {
          if (charId === save.activeCharacter) return isCurrent;
          return CHARACTERS[charId].spots[period].area === areaId;
        });

        const navBadges = navsHere
          .map((charId) => {
            const ch = CHARACTERS[charId];
            const isPlayer = charId === save.activeCharacter;
            return `<span class="map-nav-dot ${isPlayer ? 'is-player' : ''}" style="background:${ch.color}" title="${ch.name}${isPlayer ? '（探検中）' : ''}">${ch.shortName}</span>`;
          })
          .join('');

        return `
          <div class="map-cell ${isCurrent ? 'is-current' : ''} ${visited ? '' : 'is-unvisited'}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS[areaId]} ${info.name}</span>
              ${isCurrent ? '<span class="map-cell-here">いまここ</span>' : ''}
            </div>
            <div class="map-cell-sub">${info.subtitle}</div>
            <div class="map-cell-foot">
              <span class="map-cell-count">発見 ${foundCount} / ${areaDiscoveries.length}</span>
              <div class="map-cell-navs">${navBadges}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const schoolInfo = AREAS.school_inside;
    const schoolDiscoveries = DISCOVERIES.filter((d) => d.area === 'school_inside');
    const schoolFound = schoolDiscoveries.filter((d) => Boolean(save.discovered[d.id])).length;
    const inSchoolNow = currentArea === 'school_inside';
    const visitedSchool = save.visitedAreas.includes('school_inside');

    const homeInfo = AREAS.home_inside;
    const homeDiscoveries = DISCOVERIES.filter((d) => d.area === 'home_inside');
    const homeFound = homeDiscoveries.filter((d) => Boolean(save.discovered[d.id])).length;
    const inHomeNow = currentArea === 'home_inside';
    const visitedHome = save.visitedAreas.includes('home_inside');

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>まちの 全体マップ（${seasonInfo.icon}${seasonInfo.label} ・ ${weatherInfo.icon}${weatherInfo.label} ・ ${timeIcon}${timeLabel}）</h2>
            <p class="modal-sub">9つの町エリア＋「学校の中」＋「自分の家」！ おとずれた エリア: ${save.visitedAreas.length} / 11</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="town-map-grid">${cellsHtml}</div>
        <div class="map-interior-row">
          <div class="map-cell ${inSchoolNow ? 'is-current' : ''} ${visitedSchool ? '' : 'is-unvisited'}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS.school_inside} ${schoolInfo.name}（学校探検）</span>
              ${inSchoolNow ? '<span class="map-cell-here">いまここ</span>' : '<span class="map-cell-count">学校の いりぐちから はいる</span>'}
            </div>
            <div class="map-cell-sub">${schoolInfo.subtitle}</div>
            <div class="map-cell-foot"><span class="map-cell-count">発見 ${schoolFound} / ${schoolDiscoveries.length}</span></div>
          </div>
          <div class="map-cell ${inHomeNow ? 'is-current' : ''} ${visitedHome ? '' : 'is-unvisited'}">
            <div class="map-cell-top">
              <span class="map-cell-name">${AREA_ICONS.home_inside} ${homeInfo.name}（くらし体験）</span>
              ${inHomeNow ? '<span class="map-cell-here">いまここ</span>' : '<span class="map-cell-count">住宅街の あかい家から はいる</span>'}
            </div>
            <div class="map-cell-sub">${homeInfo.subtitle}</div>
            <div class="map-cell-foot"><span class="map-cell-count">発見 ${homeFound} / ${homeDiscoveries.length}</span></div>
          </div>
        </div>
        <div class="map-legend">まるい アイコンは いまの じかんたいに いる ナビたち。がめん左上の バッジで きせつ・てんき・じかんを いつでも 変えられるよ！</div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  openBakeryModal(save: SaveData, lastReply: string | null): void {
    this.clearActiveDiagram();
    const ch = CHARACTERS[save.activeCharacter];
    const { period } = getTimePeriod(save.timeMinutes);
    const defaultByTime: Record<TimePeriod, string> = {
      morning: '「おはよう！ ちょうど 焼きたての パンが オーブンから 出たところだよ♪ すきな パンを えらんでね！」',
      afternoon: '「いらっしゃいませ！ お昼ごはんや おやつに ぴったりの パンが そろっているよ♪」',
      evening: '「こんばんは！ 夕方の パン屋さんへ ようこそ。あしたの 朝ごはんも えらんでいく？」',
    };
    const cardsHtml = BREAD_MENU.map((item) => {
      const canBuy = save.nicoCoins >= item.price;
      return `
        <div class="bakery-card">
          <div class="bakery-card-head">
            <span class="bakery-item-name">${item.icon} ${item.name}</span>
            <span class="bakery-item-price">${item.price} ニコ</span>
          </div>
          <p class="bakery-item-desc">${item.description}</p>
          <button class="bakery-buy-btn" data-buy-bread="${item.id}" type="button" ${canBuy ? '' : 'disabled'}>
            ${canBuy ? 'これにする！' : 'ニコが たりないよ'}
          </button>
        </div>
      `;
    }).join('');

    const bagSummary =
      save.boughtBreads.length === 0
        ? 'まだ パンは かっていません。すきな パンを えらんでみてね！'
        : `👜 おかいものバッグ：${save.boughtBreads.slice(-6).join('・')}（合計 ${save.boughtBreads.length}こ）`;

    const replyText = lastReply ?? defaultByTime[period];

    this.modalEl.innerHTML = furiHtml(`
      <div class="modal-panel modal-wide">
        <div class="modal-header">
          <div>
            <h2>🥐 商店街の パン屋さん お買い物体験</h2>
            <p class="modal-sub">ゲームの中の「ニコ」で お買い物してみよう！ 商店街の おみせの くふうも まなべるよ。</p>
          </div>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
        <div class="bakery-wallet-bar">
          <span>🎫 もっている ニコ：<strong>${save.nicoCoins} ニコ</strong></span>
          ${
            save.nicoCoins < 180
              ? '<button class="encyclo-more-btn" id="btn-refill-coins" type="button">✨ おてつだいで +300ニコ</button>'
              : '<span>※ ゲームの なかの お買い物ポイントです</span>'
          }
        </div>
        <div class="bakery-reply-box">
          <strong>👩‍🍳 パン屋さんの 店員さん：</strong>${replyText}
        </div>
        <div class="bakery-grid">${cardsHtml}</div>
        <div class="bakery-bag-row">${bagSummary}</div>
        <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
          <img src="${ch.facePath}" alt="${ch.name}" />
          <div>
            <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
            <p>「商店街の おみせどうしで 協力して パンを 作っているんだね！ とっても おいしそう！」</p>
          </div>
        </div>
      </div>
    `);
    this.modalEl.classList.remove('is-hidden');

    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-bread]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onBuyBread(btn.dataset.buyBread!);
      });
    });
    document.getElementById('btn-refill-coins')?.addEventListener('click', () => {
      this.callbacks.onRefillCoins();
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => {
      this.callbacks.onCloseModal();
    });
  }

  closeModal(): void {
    this.clearActiveDiagram();
    this.modalEl.classList.add('is-hidden');
    this.modalEl.innerHTML = '';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }
}

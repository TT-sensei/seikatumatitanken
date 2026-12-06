import { CATEGORY_ICONS } from '../data/badges';
import { AREAS, CHARACTERS } from '../data/characters';
import { DISCOVERIES, DISCOVERY_MAP } from '../data/discoveries';
import type {
  AreaId,
  DiscoveryDef,
  ObservationEntry,
  SaveData,
} from '../types';
import { furiHtml } from './furigana';

export interface ObservationListCallbacks {
  onOpenEditor(target: { discovery?: DiscoveryDef; entry?: ObservationEntry; isFree?: boolean }): void;
  onDeleteEntry(obsId: string): void;
  onClose(): void;
  onPlayClick(): void;
}

export interface ObservationEditorCallbacks {
  onSave(entry: ObservationEntry, sketchDataUrl: string | null): void;
  onBackToList(): void;
  onClose(): void;
  onPlayClick(): void;
}

export const OBS_STAMPS = [
  '🦋 ひらひら',
  '🏃 げんきいっぱい',
  '🎵 いいこえ',
  '✨ キラキラ',
  '🌱 すくすく',
  '🔍 ふしぎ！',
  '💧 みずみずしい',
  '😴 ゆったり',
];

export const OBS_SOUND_CHIPS = [
  'チュンチュン',
  'ケロケロ',
  'ミーンミーン',
  'ホーホー',
  'サラサラ・ザザー',
  'しずかだったよ',
];

export const OBS_MEMO_CHIPS = [
  'よくみると きれいな もようが あったよ！',
  'いいにおいが したよ！',
  'おもったより おおきかったよ！',
  'ちいさくて かわいかったよ！',
  '太陽の ひかりで キラキラしてた！',
  'そっと うごいていたよ！',
];

const SKETCH_COLORS = [
  { id: 'ink', label: 'くろ', hex: '#2c313d' },
  { id: 'brown', label: 'ちゃいろ', hex: '#8b5a2b' },
  { id: 'red', label: 'あか', hex: '#ef4444' },
  { id: 'orange', label: 'オレンジ', hex: '#f97316' },
  { id: 'yellow', label: 'きいろ', hex: '#eab308' },
  { id: 'green', label: 'みどり', hex: '#22c55e' },
  { id: 'blue', label: 'あお', hex: '#3b82f6' },
  { id: 'pink', label: 'ピンク', hex: '#ec4899' },
  { id: 'eraser', label: 'けしゴム', hex: '#fffdf7' },
];

const BRUSH_SIZES = [
  { id: 's', label: 'ほそい', px: 3 },
  { id: 'm', label: 'ふつう', px: 7 },
  { id: 'l', label: 'ふとい', px: 14 },
];

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isNatureObservable(d: DiscoveryDef): boolean {
  if (d.category === 'creatures' || d.category === 'plants') return true;
  if (d.domain === 'nature') return true;
  return d.id.startsWith('nature_') || d.id.startsWith('wonders_');
}

const SEASON_LABELS: Record<SaveData['season'], string> = {
  spring: '🌸 はる',
  summer: '🌻 なつ',
  autumn: '🍁 あき',
  winter: '❄️ ふゆ',
};

const WEATHER_LABELS: Record<SaveData['weather'], string> = {
  sunny: '☀️ ハレ',
  rainy: '☔ アメ',
};

export function renderObservationListHtml(
  save: SaveData,
  sketches: Record<string, string>,
  savedTitle?: string,
): string {
  const entries = Object.values(save.observations ?? {}).sort((a, b) => b.updatedAt - a.updatedAt);

  const discoveredNature = DISCOVERIES.filter(
    (d) => Boolean(save.discovered[d.id]) && isNatureObservable(d),
  );

  const savedBannerHtml = savedTitle
    ? `<div class="discovery-banner is-new"><span>🎉 「${escapeHtml(savedTitle)}」を かんさつ日記に ほぞんしたよ！</span></div>`
    : '';

  const entriesHtml =
    entries.length === 0
      ? '<p class="journal-empty">まだ かんさつ日記が ありません。したの「みつけた 生きもの・植物」や「じゆうスケッチ」から 1さつ かいてみよう！</p>'
      : `
        <div class="obs-card-grid">
          ${entries
            .map((e) => {
              const sketchUrl = sketches[e.id];
              const ch = CHARACTERS[e.characterId];
              const areaName = AREAS[e.area]?.name ?? 'まち';
              const stampsHtml =
                e.stamps.length > 0
                  ? `<div class="obs-stamp-row">${e.stamps.map((s) => `<span class="obs-stamp-pill">${escapeHtml(s)}</span>`).join('')}</div>`
                  : '';
              const soundHtml = e.soundNote
                ? `<div class="obs-sound-line">🔊 <strong>おと・鳴き声：</strong>${escapeHtml(e.soundNote)}</div>`
                : '';
              const memoHtml = e.memo
                ? `<div class="obs-memo-line">📝 ${escapeHtml(e.memo)}</div>`
                : '<div class="obs-memo-line is-muted">（メモなし）</div>';
              return `
                <div class="obs-entry-card">
                  <div class="obs-entry-thumb">
                    ${
                      sketchUrl
                        ? `<img src="${sketchUrl}" alt="${escapeHtml(e.title)}のスケッチ" />`
                        : `<div class="obs-thumb-empty">${e.category === 'creatures' ? '🦋' : e.category === 'plants' ? '🌷' : '🌿'}<span>スケッチなし</span></div>`
                    }
                  </div>
                  <div class="obs-entry-body">
                    <div class="obs-entry-head">
                      <div class="obs-entry-title">${escapeHtml(e.title)}</div>
                      <span class="obs-char-tag" style="background:${ch.bgTint}; color:${ch.color}; border-color:${ch.color}">${ch.name}</span>
                    </div>
                    <div class="obs-meta-row">
                      <span>📍 ${areaName}</span>
                      <span>${SEASON_LABELS[e.season]}</span>
                      <span>${WEATHER_LABELS[e.weather]}</span>
                      <span>🕒 ${escapeHtml(e.timeLabel)}</span>
                    </div>
                    ${stampsHtml}
                    ${soundHtml}
                    ${memoHtml}
                    <div class="obs-entry-actions">
                      <button class="report-mini-btn" data-edit-obs="${escapeHtml(e.id)}" type="button">✏️ みる・かきなおす</button>
                      <button class="obs-del-btn" data-del-obs="${escapeHtml(e.id)}" type="button">けす</button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

  const quickPickHtml =
    discoveredNature.length === 0
      ? '<p class="obs-quick-empty">まだ 生きもの・植物の 発見が ありません。公園・森・川辺などを あるいて しらべてみよう！（「じゆうスケッチ」は いつでも かけるよ！）</p>'
      : `
        <div class="obs-quick-grid">
          ${discoveredNature
            .slice(0, 24)
            .map((d) => {
              const obsId = `obs_${d.id}`;
              const hasObs = Boolean(save.observations?.[obsId]);
              return `
                <button class="obs-quick-chip ${hasObs ? 'is-done' : ''}" data-new-obs-disc="${d.id}" type="button">
                  <span>${CATEGORY_ICONS[d.category]} ${d.name}</span>
                  <span class="obs-quick-badge">${hasObs ? '✓ かいた' : 'かく'}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `;

  return `
    <div class="obs-list-root">
      ${savedBannerHtml}
      <div class="obs-hero-bar">
        <div>
          <div class="obs-hero-title">🎨 いきもの・しぜん かんさつ日記（${entries.length}さつ）</div>
          <div class="obs-hero-sub">まちで みつけた 虫・鳥・お花・自然を スケッチして、きせつや 鳴き声の メモを のこそう！</div>
        </div>
        <button class="btn-primary-cta obs-free-btn" id="btn-obs-free-new" type="button">✏️ じゆうスケッチを かく</button>
      </div>

      <div class="obs-section-block">
        <div class="obs-section-title">📓 これまでにかいた かんさつ日記</div>
        ${entriesHtml}
      </div>

      <div class="obs-section-block">
        <div class="obs-section-title">🌱 みつけた 生きもの・植物から えらんでかく（${discoveredNature.length}しゅるい発見ずみ）</div>
        ${quickPickHtml}
      </div>
    </div>
  `;
}

export function bindObservationListListeners(
  container: HTMLElement,
  save: SaveData,
  callbacks: ObservationListCallbacks,
): void {
  container.querySelector('#btn-obs-free-new')?.addEventListener('click', () => {
    callbacks.onPlayClick();
    callbacks.onOpenEditor({ isFree: true });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-new-obs-disc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      const disc = DISCOVERY_MAP[btn.dataset.newObsDisc!];
      if (!disc) return;
      const existing = save.observations?.[`obs_${disc.id}`];
      callbacks.onOpenEditor({ discovery: disc, entry: existing });
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-edit-obs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      const entry = save.observations?.[btn.dataset.editObs!];
      if (!entry) return;
      const disc = entry.discoveryId ? DISCOVERY_MAP[entry.discoveryId] : undefined;
      callbacks.onOpenEditor({ discovery: disc, entry });
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-del-obs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      callbacks.onDeleteEntry(btn.dataset.delObs!);
    });
  });
}

export function openObservationListModal(
  modalEl: HTMLElement,
  save: SaveData,
  sketches: Record<string, string>,
  callbacks: ObservationListCallbacks,
  savedTitle?: string,
): void {
  modalEl.innerHTML = furiHtml(`
    <div class="modal-panel modal-wide">
      <div class="modal-header">
        <div>
          <h2>🎨 いきもの・しぜん かんさつ日記</h2>
          <p class="modal-sub">スケッチした 絵と 観察メモは いつでも 見かえせるよ！ 3つ かくと バッジも もらえるよ♪</p>
        </div>
        <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
      </div>
      ${renderObservationListHtml(save, sketches, savedTitle)}
    </div>
  `);
  modalEl.classList.remove('is-hidden');

  bindObservationListListeners(modalEl, save, callbacks);
  document.getElementById('btn-modal-close')?.addEventListener('click', () => {
    callbacks.onClose();
  });
}

export function openObservationEditorModal(
  modalEl: HTMLElement,
  params: {
    discovery?: DiscoveryDef;
    entry?: ObservationEntry;
    isFree?: boolean;
    currentArea: AreaId;
    timeLabel: string;
  },
  save: SaveData,
  existingSketchUrl: string | null,
  callbacks: ObservationEditorCallbacks,
): void {
  const disc = params.discovery;
  const entry = params.entry;

  const obsId = entry?.id ?? (disc ? `obs_${disc.id}` : `obs_free_${Date.now()}`);
  const titleDefault = entry?.title ?? disc?.name ?? '';
  const area = entry?.area ?? disc?.area ?? params.currentArea;
  const season = entry?.season ?? save.season;
  const weather = entry?.weather ?? save.weather;
  const timeLabel = entry?.timeLabel ?? params.timeLabel;
  const category: ObservationEntry['category'] =
    entry?.category ??
    (disc?.category === 'creatures'
      ? 'creatures'
      : disc?.category === 'plants'
        ? 'plants'
        : disc
          ? 'wonders'
          : 'free');
  const ch = CHARACTERS[save.activeCharacter];

  const selectedStamps = new Set<string>(entry?.stamps ?? []);

  const colorButtonsHtml = SKETCH_COLORS.map(
    (c, idx) => `
      <button
        class="sketch-color-btn ${idx === 0 ? 'is-active' : ''} ${c.id === 'eraser' ? 'is-eraser' : ''}"
        data-sketch-color="${c.hex}"
        type="button"
        title="${c.label}"
        aria-label="${c.label}"
      >
        <span class="sketch-color-dot" style="background:${c.hex}"></span>
        <span class="sketch-color-lbl">${c.id === 'eraser' ? 'けす' : ''}</span>
      </button>
    `,
  ).join('');

  const sizeButtonsHtml = BRUSH_SIZES.map(
    (b, idx) => `
      <button class="sketch-size-btn ${idx === 1 ? 'is-active' : ''}" data-sketch-size="${b.px}" type="button">
        ${b.label}
      </button>
    `,
  ).join('');

  const stampChipsHtml = OBS_STAMPS.map((st) => {
    const active = selectedStamps.has(st) ? 'is-active' : '';
    return `<button class="obs-stamp-btn ${active}" data-stamp="${st}" type="button">${st}</button>`;
  }).join('');

  const soundChipsHtml = OBS_SOUND_CHIPS.map(
    (s) => `<button class="obs-quick-text-btn" data-sound-chip="${s}" type="button">${s}</button>`,
  ).join('');

  const memoChipsHtml = OBS_MEMO_CHIPS.map(
    (m) => `<button class="obs-quick-text-btn" data-memo-chip="${m}" type="button">+ ${m}</button>`,
  ).join('');

  modalEl.innerHTML = furiHtml(`
    <div class="modal-panel modal-wide obs-editor-panel">
      <div class="modal-header">
        <div>
          <h2>🎨 かんさつ日記をかこう</h2>
          <p class="modal-sub">みつけた いきものや しぜんの 絵を かいて、ようすを メモしよう！</p>
        </div>
        <div class="obs-head-btns">
          <button class="modal-close" id="btn-obs-back-list" type="button">一覧へ</button>
          <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>

      <div class="obs-context-bar">
        <span class="obs-ctx-pill">📍 ${AREAS[area]?.name ?? 'まち'}</span>
        <span class="obs-ctx-pill">${SEASON_LABELS[season]}</span>
        <span class="obs-ctx-pill">${WEATHER_LABELS[weather]}</span>
        <span class="obs-ctx-pill">🕒 ${escapeHtml(timeLabel)}</span>
        <span class="obs-ctx-pill" style="border-color:${ch.color}; background:${ch.bgTint}">👤 ${ch.name}</span>
      </div>

      <div class="obs-title-row">
        <label class="obs-field-label" for="obs-title-input">かんさつした もの（なまえ）</label>
        <input id="obs-title-input" class="obs-text-input" type="text" maxlength="40" placeholder="例：モンシロチョウ、おおきな木、みずたまり…" />
      </div>

      <div class="obs-editor-grid">
        <div class="obs-sketch-col">
          <div class="obs-sub-label">✏️ スケッチ（ゆび や マウスで かけるよ！）</div>
          <div class="sketch-canvas-wrap">
            <canvas id="obs-sketch-canvas" width="360" height="260"></canvas>
          </div>
          <div class="sketch-toolbar">
            <div class="sketch-colors">${colorButtonsHtml}</div>
            <div class="sketch-sizes-row">
              <div class="sketch-sizes">${sizeButtonsHtml}</div>
              <div class="sketch-actions">
                <button class="sketch-tool-btn" id="btn-sketch-undo" type="button">↩️ もどす</button>
                <button class="sketch-tool-btn" id="btn-sketch-clear" type="button">🗑️ ぜんぶけす</button>
              </div>
            </div>
          </div>
        </div>

        <div class="obs-memo-col">
          <div class="obs-sub-label">🏷️ ようすスタンプ（えらんでね）</div>
          <div class="obs-stamp-picker">${stampChipsHtml}</div>

          <div class="obs-sub-label">🔊 なきごえ・おと（タップで入るよ）</div>
          <div class="obs-chip-row">${soundChipsHtml}</div>
          <input id="obs-sound-input" class="obs-text-input" type="text" maxlength="60" placeholder="例：チュンチュン、サラサラ…" />

          <div class="obs-sub-label">📝 みつけた ようす・おもったこと</div>
          <div class="obs-chip-row">${memoChipsHtml}</div>
          <textarea id="obs-memo-input" class="obs-textarea" rows="3" maxlength="260" placeholder="色やかたち、うごき、みつけたときのおどろきを かいてみよう！"></textarea>
        </div>
      </div>

      <div class="obs-editor-footer">
        <button class="btn-primary-cta" id="btn-obs-save" type="button">💾 かんさつ日記に ほぞんする！</button>
        <button class="btn-secondary-cta" id="btn-obs-cancel" type="button">やめる</button>
      </div>
    </div>
  `);
  modalEl.classList.remove('is-hidden');

  // Set input values AFTER furiHtml so user strings are never transformed into <ruby>
  const titleInput = document.getElementById('obs-title-input') as HTMLInputElement;
  const soundInput = document.getElementById('obs-sound-input') as HTMLInputElement;
  const memoInput = document.getElementById('obs-memo-input') as HTMLTextAreaElement;
  titleInput.value = titleDefault;
  soundInput.value = entry?.soundNote ?? '';
  memoInput.value = entry?.memo ?? '';
  if (disc) {
    titleInput.readOnly = false;
  }

  // Sketch canvas setup
  const sketchCanvas = document.getElementById('obs-sketch-canvas') as HTMLCanvasElement;
  const sCtx = sketchCanvas.getContext('2d')!;
  const PAPER_BG = '#fffdf7';

  const fillPaper = () => {
    sCtx.fillStyle = PAPER_BG;
    sCtx.fillRect(0, 0, sketchCanvas.width, sketchCanvas.height);
  };
  fillPaper();

  const history: ImageData[] = [];
  const pushHistory = () => {
    try {
      history.push(sCtx.getImageData(0, 0, sketchCanvas.width, sketchCanvas.height));
      if (history.length > 16) history.shift();
    } catch {
      // ignore
    }
  };

  let hasDrawn = false;
  if (existingSketchUrl) {
    const img = new Image();
    img.onload = () => {
      fillPaper();
      sCtx.drawImage(img, 0, 0, sketchCanvas.width, sketchCanvas.height);
      hasDrawn = true;
    };
    img.src = existingSketchUrl;
  }

  let brushColor = SKETCH_COLORS[0].hex;
  let brushSize = 7;
  let drawing = false;
  let lastPt: { x: number; y: number } | null = null;

  const getCanvasPt = (e: PointerEvent): { x: number; y: number } => {
    const rect = sketchCanvas.getBoundingClientRect();
    const scaleX = sketchCanvas.width / Math.max(1, rect.width);
    const scaleY = sketchCanvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  sketchCanvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pushHistory();
    drawing = true;
    hasDrawn = true;
    sketchCanvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPt(e);
    lastPt = pt;
    sCtx.fillStyle = brushColor;
    sCtx.beginPath();
    sCtx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
    sCtx.fill();
  });

  sketchCanvas.addEventListener('pointermove', (e) => {
    if (!drawing || !lastPt) return;
    e.preventDefault();
    const pt = getCanvasPt(e);
    sCtx.strokeStyle = brushColor;
    sCtx.lineWidth = brushSize;
    sCtx.lineCap = 'round';
    sCtx.lineJoin = 'round';
    sCtx.beginPath();
    sCtx.moveTo(lastPt.x, lastPt.y);
    sCtx.lineTo(pt.x, pt.y);
    sCtx.stroke();
    lastPt = pt;
  });

  const endDraw = (e: PointerEvent) => {
    if (!drawing) return;
    drawing = false;
    lastPt = null;
    if (sketchCanvas.hasPointerCapture(e.pointerId)) {
      sketchCanvas.releasePointerCapture(e.pointerId);
    }
  };
  sketchCanvas.addEventListener('pointerup', endDraw);
  sketchCanvas.addEventListener('pointercancel', endDraw);

  modalEl.querySelectorAll<HTMLButtonElement>('[data-sketch-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      brushColor = btn.dataset.sketchColor!;
      modalEl.querySelectorAll('.sketch-color-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  modalEl.querySelectorAll<HTMLButtonElement>('[data-sketch-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      brushSize = Number(btn.dataset.sketchSize) || 7;
      modalEl.querySelectorAll('.sketch-size-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
    });
  });

  document.getElementById('btn-sketch-undo')?.addEventListener('click', () => {
    callbacks.onPlayClick();
    const prev = history.pop();
    if (prev) {
      sCtx.putImageData(prev, 0, 0);
    }
  });

  document.getElementById('btn-sketch-clear')?.addEventListener('click', () => {
    callbacks.onPlayClick();
    pushHistory();
    fillPaper();
    hasDrawn = false;
  });

  modalEl.querySelectorAll<HTMLButtonElement>('[data-stamp]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      const st = btn.dataset.stamp!;
      if (selectedStamps.has(st)) {
        selectedStamps.delete(st);
        btn.classList.remove('is-active');
      } else {
        selectedStamps.add(st);
        btn.classList.add('is-active');
      }
    });
  });

  modalEl.querySelectorAll<HTMLButtonElement>('[data-sound-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      const s = btn.dataset.soundChip!;
      soundInput.value = soundInput.value ? `${soundInput.value}、${s}` : s;
    });
  });

  modalEl.querySelectorAll<HTMLButtonElement>('[data-memo-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPlayClick();
      const m = btn.dataset.memoChip!;
      memoInput.value = memoInput.value ? `${memoInput.value}\n${m}` : m;
    });
  });

  document.getElementById('btn-obs-save')?.addEventListener('click', () => {
    const cleanTitle = titleInput.value.trim() || (disc?.name ?? 'まちの しぜん');
    let sketchDataUrl: string | null = null;
    if (hasDrawn) {
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = 280;
      exportCanvas.height = 202;
      const eCtx = exportCanvas.getContext('2d')!;
      eCtx.fillStyle = PAPER_BG;
      eCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
      eCtx.drawImage(sketchCanvas, 0, 0, exportCanvas.width, exportCanvas.height);
      const webp = exportCanvas.toDataURL('image/webp', 0.72);
      sketchDataUrl = webp.startsWith('data:image/webp')
        ? webp
        : exportCanvas.toDataURL('image/jpeg', 0.72);
    }

    const savedEntry: ObservationEntry = {
      id: obsId,
      discoveryId: disc?.id ?? entry?.discoveryId,
      title: cleanTitle,
      category,
      area,
      season,
      weather,
      timeLabel,
      characterId: save.activeCharacter,
      stamps: [...selectedStamps],
      soundNote: soundInput.value.trim(),
      memo: memoInput.value.trim(),
      hasSketch: Boolean(sketchDataUrl),
      createdAt: entry?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    callbacks.onSave(savedEntry, sketchDataUrl);
  });

  document.getElementById('btn-obs-back-list')?.addEventListener('click', () => {
    callbacks.onPlayClick();
    callbacks.onBackToList();
  });
  document.getElementById('btn-obs-cancel')?.addEventListener('click', () => {
    callbacks.onClose();
  });
  document.getElementById('btn-modal-close')?.addEventListener('click', () => {
    callbacks.onClose();
  });
}

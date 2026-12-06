import type { CharacterId, MinigameId } from '../types';
import { furiHtml } from './furigana';

export interface ExtraMinigameHelpers {
  onComplete(id: MinigameId, note: string): void;
  onClose(): void;
  onPlayClick(): void;
  onPlaySuccess(): void;
  charCommentHtml(charId: CharacterId, text: string): string;
  renderCompletionView(modalEl: HTMLElement, id: MinigameId, charId: CharacterId, detail: string): void;
}

function setHtml(modalEl: HTMLElement, html: string): void {
  modalEl.innerHTML = furiHtml(html);
}

// ==================== 1. MAIL SORTING (郵便物しわけ体験) ====================
export function renderMailSorting(modalEl: HTMLElement, charId: CharacterId, h: ExtraMinigameHelpers): void {
  interface MailItem {
    postal: string;
    to: string;
    note: string;
    district: 'shopping' | 'residential' | 'school' | 'park';
    hint: string;
  }

  const LETTERS: MailItem[] = [
    {
      postal: '〒110-0012',
      to: 'パン屋さん さま',
      note: '🥐 あたらしい 小麦粉の チラシ',
      district: 'shopping',
      hint: '「〒110」は 商店街エリア（パン屋さんや お花屋さん）だよ！',
    },
    {
      postal: '〒210-0005',
      to: '住宅街 2ばんち さくら さま',
      note: '💌 おばあちゃんからの お手紙',
      district: 'residential',
      hint: '「〒210」は おうちが ならぶ 住宅街エリアだよ！',
    },
    {
      postal: '〒310-0001',
      to: 'ナビ小学校 2年1組 さま',
      note: '📚 図書館からの おしらせ',
      district: 'school',
      hint: '「〒310」は 学校・図書館エリアだよ！',
    },
    {
      postal: '〒410-0008',
      to: '公園かんり事務所 さま',
      note: '🌷 チューリップの 球根の お知らせ',
      district: 'park',
      hint: '「〒410」は 公園・森エリアだよ！',
    },
    {
      postal: '〒210-0019',
      to: 'まちの 交番 さま',
      note: '📮 地域あんぜん ニュース',
      district: 'residential',
      hint: '交番は 住宅街に あるから「〒210」だね！',
    },
  ];

  let idx = 0;
  let stage: 'sort' | 'priority' = 'sort';
  let feedback = '';

  const draw = () => {
    if (stage === 'sort') {
      const mail = LETTERS[idx];
      const pct = Math.round(((idx + 1) / (LETTERS.length + 1)) * 100);
      setHtml(
        modalEl,
        `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📮 郵便物しわけ体験（${idx + 1} / ${LETTERS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-mail-card">
              <div class="mg-mail-stamp">🇯🇵 きって</div>
              <div class="mg-mail-postal">${mail.postal}</div>
              <div class="mg-mail-to">あてさき：<strong>${mail.to}</strong></div>
              <div class="mg-mail-note">${mail.note}</div>
            </div>
            <p class="mg-q-prompt">郵便番号を みて、どの 地域の 仕分け棚（たな）に 入れるか えらぼう！</p>
            <div class="mg-bin-grid">
              <button class="mg-bin-btn" data-dist="shopping" type="button">🛍️ 〒110<br>商店街</button>
              <button class="mg-bin-btn" data-dist="residential" type="button">🏡 〒210<br>住宅街</button>
              <button class="mg-bin-btn" data-dist="school" type="button">🏫 〒310<br>学校・図書館</button>
              <button class="mg-bin-btn" data-dist="park" type="button">🌳 〒410<br>公園・森</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${h.charCommentHtml(charId, '最初の 3けたの 郵便番号を みると、まちの どの エリアか 一瞬で わかるんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `,
      );
      modalEl.querySelectorAll<HTMLButtonElement>('[data-dist]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.dist === mail.district) {
            h.onPlaySuccess();
            feedback = '';
            idx++;
            if (idx >= LETTERS.length) stage = 'priority';
            draw();
          } else {
            h.onPlayClick();
            feedback = `💡 ${mail.hint}`;
            draw();
          }
        });
      });
    } else {
      setHtml(
        modalEl,
        `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📮 郵便物しわけ体験（しあげ）：とどけ方の ルール！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:92%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">✉️ 右上に<strong>赤い線と「速達（そくたつ）」</strong>の ハンコが 押された 手紙が 見つかったよ！</div>
            <p class="mg-q-prompt">この「速達」の 手紙は どうやって 届けるのが 正しいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🚀 ふつうの 郵便より 優先して、いちばん 早く 届ける</button>
              <button class="quiz-choice-btn" data-ans="wait" type="button">🐢 1週間 あとで ゆっくり 届ける</button>
              <button class="quiz-choice-btn" data-ans="drop" type="button">🗑️ ポストに もどしておく</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${h.charCommentHtml(charId, '赤い「速達」マークには 大事な 意味があるんだ！ 正しい 対応を えらぼう！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `,
      );
      modalEl.querySelectorAll<HTMLButtonElement>('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.ans === 'ok') {
            h.onPlaySuccess();
            const detail = '〒110・〒210・〒310・〒410の 郵便番号ごとの 地域仕分けと、急ぎの「速達」の ルールまで、郵便局の お仕事を バッチリ 体験したよ！';
            h.onComplete('mail_sorting', detail);
            h.renderCompletionView(modalEl, 'mail_sorting', charId, detail);
          } else {
            h.onPlayClick();
            feedback = '💡 「速達」は 急いで とどけたい お手紙の しるし！ ほかの 郵便より 先に 届けるんだよ！';
            draw();
          }
        });
      });
    }
    modalEl.classList.remove('is-hidden');
    document.getElementById('btn-modal-close')?.addEventListener('click', () => h.onClose());
  };

  draw();
}

// ==================== 2. BIKE SAFETY CHECK (自転車点検：ブタハシャベル) ====================
export function renderBikeCheck(modalEl: HTMLElement, charId: CharacterId, h: ExtraMinigameHelpers): void {
  interface BikePart {
    id: string;
    letter: string;
    name: string;
    icon: string;
    situation: string;
    options: { label: string; ok: boolean; hint: string }[];
  }

  const PARTS: BikePart[] = [
    {
      id: 'brake',
      letter: 'ブ',
      name: 'ブレーキ',
      icon: '🛑',
      situation: '左の ブレーキレバーを にぎったら、ハンドルに くっつくくらい スカスカだったよ！',
      options: [
        { label: '🔧 ワイヤーを しめて、しっかり 止まるように 調整する', ok: true, hint: '' },
        { label: '💨 そのまま 急いで のりだす', ok: false, hint: 'ブレーキが 効かないと 止まれなくて とても 危険だよ！' },
      ],
    },
    {
      id: 'tire',
      letter: 'タ',
      name: 'タイヤ',
      icon: '⭕',
      situation: '指で タイヤを 押してみたら、ペコペコして 空気が すくなかったよ！',
      options: [
        { label: '🌬️ 空気入れで ちょうどいい 硬さまで 空気を 入れる', ok: true, hint: '' },
        { label: '💧 水を かけて そのまま 乗る', ok: false, hint: '空気が すくないと パンクしやすくて 運転も ふらふらするよ！' },
      ],
    },
    {
      id: 'handle',
      letter: 'ハ',
      name: 'ハンドル',
      icon: '🚲',
      situation: 'ハンドルが グラグラ 少し 傾いていて、サドルの 高さも 足が つかないくらい 高いみたい！',
      options: [
        { label: '🔩 まっすぐ 固定して、両足の つま先が つく 高さに 合わせる', ok: true, hint: '' },
        { label: '🎈 立ったまま 乗るから 直さなくてよい', ok: false, hint: '止まるとき 両足が 地面に つく 高さが 安全なんだよ！' },
      ],
    },
    {
      id: 'frame',
      letter: 'シャ',
      name: '車体（チェーン）',
      icon: '⛓️',
      situation: 'チェーンが サビて 少し たるんでいて、ペダルが ギシギシ 重いよ！',
      options: [
        { label: '🧴 専用の 油を さして、たるみを 直してもらう', ok: true, hint: '' },
        { label: '🪵 木の棒で チェーンを はずす', ok: false, hint: '油を さして 整えると スムーズに こげて チェーン外れも 防げるよ！' },
      ],
    },
    {
      id: 'bell',
      letter: 'ベル',
      name: 'ベル・ライト・反射材',
      icon: '🔔',
      situation: 'ベルは 鳴るけれど、前照灯（ライト）の 電気が つかず、後ろの 反射材も 泥で よごれていたよ！',
      options: [
        { label: '💡 ライトを 点くように 直して、反射材も きれいに ふく', ok: true, hint: '' },
        { label: '🌙 昼間しか 乗らないから ほっておく', ok: false, hint: '夕方暗くなったときや トンネルでも、ライトと 反射材が 命を まもるんだよ！' },
      ],
    },
  ];

  const fixed = new Set<string>();
  let activePartIdx = 0;
  let feedback = '';

  const draw = () => {
    const part = PARTS[activePartIdx];
    const doneAll = fixed.size === PARTS.length;
    const pct = Math.round((fixed.size / PARTS.length) * 100);

    const pills = PARTS.map((p, idx) => {
      const ok = fixed.has(p.id);
      const cur = idx === activePartIdx;
      return `
        <button class="mg-bike-chip ${ok ? 'is-done' : ''} ${cur ? 'is-active' : ''}" data-part-idx="${idx}" type="button">
          <span class="mg-bike-letter">${p.letter}</span>
          <span>${p.icon} ${p.name}</span>
          <span>${ok ? '✅' : '🔍'}</span>
        </button>
      `;
    }).join('');

    setHtml(
      modalEl,
      `
      <div class="modal-panel modal-wide">
        <div class="discovery-banner is-new"><span>🚲 じてんしゃ安全点検「ブタハシャベル」（${fixed.size} / ${PARTS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-bike-chips">${pills}</div>
        ${
          doneAll
            ? `
              <div class="mg-checkout-card">
                <div class="mg-recycle-item">🪖 仕上げに：あごひもを しめて <strong>ヘルメット</strong> を かぶったら 点検カンペキ！</div>
                <div class="discovery-footer-actions">
                  <button class="btn-primary-cta" id="btn-bike-finish" type="button">✨ 点検を かんりょうする！</button>
                </div>
              </div>
            `
            : `
              <div class="mg-checkout-card">
                <div class="mg-recycle-item">${part.icon} <strong>【${part.letter}】${part.name}</strong>：${part.situation}</div>
                <p class="mg-q-prompt">どう 整備（せいび）すれば 安全に 乗れるかな？</p>
                <div class="quiz-choices">
                  ${part.options
                    .map(
                      (op, oi) =>
                        `<button class="quiz-choice-btn" data-opt="${oi}" type="button">${op.label}</button>`,
                    )
                    .join('')}
                </div>
                ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
              </div>
            `
        }
        ${h.charCommentHtml(charId, '乗るまえに「ブ・タ・ハ・シャ・ベル」を 点検すると、事故を ふせげて 安心だね！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `,
    );

    modalEl.classList.remove('is-hidden');
    modalEl.querySelectorAll<HTMLButtonElement>('[data-part-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        h.onPlayClick();
        activePartIdx = Number(btn.dataset.partIdx);
        feedback = '';
        draw();
      });
    });
    modalEl.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = part.options[Number(btn.dataset.opt)];
        if (op.ok) {
          h.onPlaySuccess();
          fixed.add(part.id);
          feedback = '';
          const next = PARTS.findIndex((p) => !fixed.has(p.id));
          if (next >= 0) activePartIdx = next;
          draw();
        } else {
          h.onPlayClick();
          feedback = `💡 ${op.hint}`;
          draw();
        }
      });
    });
    document.getElementById('btn-bike-finish')?.addEventListener('click', () => {
      h.onPlaySuccess();
      const detail = 'ブレーキ・タイヤ・ハンドル・車体（チェーン）・ベルとライトの「ブタハシャベル」5か所を 点検・整備し、ヘルメット着用も 確認できたよ！';
      h.onComplete('bike_check', detail);
      h.renderCompletionView(modalEl, 'bike_check', charId, detail);
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => h.onClose());
  };

  draw();
}

// ==================== 3. FLOWER BOUQUET (お花屋さんの花束づくり) ====================
export function renderFlowerBouquet(modalEl: HTMLElement, charId: CharacterId, h: ExtraMinigameHelpers): void {
  interface FlowerDef {
    id: string;
    name: string;
    icon: string;
    season: 'spring' | 'summer' | 'autumn';
    meaning: string;
  }

  const FLOWERS: FlowerDef[] = [
    { id: 'tulip', name: 'チューリップ', icon: '🌷', season: 'spring', meaning: 'おもいやり' },
    { id: 'sakura', name: 'サクラの小枝', icon: '🌸', season: 'spring', meaning: 'やさしい心' },
    { id: 'clover_f', name: 'シロツメクサ', icon: '🌼', season: 'spring', meaning: 'こううん' },
    { id: 'sunflower', name: 'ヒマワリ', icon: '🌻', season: 'summer', meaning: 'げんきいっぱい' },
    { id: 'hibiscus', name: 'アジサイ', icon: '💠', season: 'summer', meaning: 'なかよし' },
    { id: 'cosmos', name: 'コスモス', icon: '🌺', season: 'autumn', meaning: 'まごころ' },
  ];

  interface Order {
    customer: string;
    request: string;
    needIds: string[];
    ribbon: string;
    hint: string;
  }

  const ORDERS: Order[] = [
    {
      customer: '学校の せんせい',
      request: '「春に 入学する 1ねんせいに、チューリップ・サクラ・シロツメクサの 春の花束を おくりたいな♪」',
      needIds: ['tulip', 'sakura', 'clover_f'],
      ribbon: '🎀 ピンクのリボン',
      hint: '春の お花「🌷チューリップ・🌸サクラ・🌼シロツメクサ」を 3つ えらんでね！',
    },
    {
      customer: '公園の ハルくん',
      request: '「おじいちゃんに 元気が でる ヒマワリ・アジサイ・コスモスの カラフル花束を わたしたい！」',
      needIds: ['sunflower', 'hibiscus', 'cosmos'],
      ribbon: '🎗️ きいろのリボン',
      hint: '「🌻ヒマワリ・💠アジサイ・🌺コスモス」の 3つを えらんで 花束にしよう！',
    },
  ];

  let orderIdx = 0;
  const chosen = new Set<string>();
  let feedback = '';

  const draw = () => {
    const order = ORDERS[orderIdx];
    const pct = Math.round(((orderIdx + chosen.size / 3) / ORDERS.length) * 100);

    const cards = FLOWERS.map((f) => {
      const sel = chosen.has(f.id);
      return `
        <button class="mg-item-card ${sel ? 'is-selected' : ''}" data-flw="${f.id}" type="button">
          <div class="mg-item-top">
            <span class="mg-item-ico">${f.icon}</span>
            <div class="mg-item-meta">
              <div class="mg-item-name">${f.name}</div>
              <div class="mg-item-sub">花ことば：${f.meaning}</div>
            </div>
          </div>
          <div class="mg-item-tip">${sel ? '💐 花束に いれた！' : 'クリックして えらぶ'}</div>
        </button>
      `;
    }).join('');

    setHtml(
      modalEl,
      `
      <div class="modal-panel modal-wide">
        <div class="discovery-banner is-new"><span>💐 お花屋さん体験：花束づくり（注文 ${orderIdx + 1} / ${ORDERS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">🗣️ <strong>${order.customer}</strong>：${order.request}</div>
          <div class="mg-bouquet-preview">
            ${
              chosen.size === 0
                ? 'えらんだ お花（0/3）：下から 3本 えらんでね'
                : `えらんだ 花束（${chosen.size}/3）：${[...chosen]
                    .map((id) => FLOWERS.find((f) => f.id === id)!)
                    .map((f) => `${f.icon}${f.name}`)
                    .join(' ＋ ')} ＋ ${order.ribbon}`
            }
          </div>
          <div class="mg-shop-grid">${cards}</div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          <div class="discovery-footer-actions" style="margin-top:10px;">
            <button class="btn-primary-cta" id="btn-wrap-bouquet" type="button" ${chosen.size === 3 ? '' : 'disabled'}>
              🎀 3本で 花束を ラッピングする！
            </button>
          </div>
        </div>
        ${h.charCommentHtml(charId, 'きせつの お花と 相手を おもう キモチを 花束に こめようね♪')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `,
    );

    modalEl.classList.remove('is-hidden');
    modalEl.querySelectorAll<HTMLButtonElement>('[data-flw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        h.onPlayClick();
        const id = btn.dataset.flw!;
        if (chosen.has(id)) chosen.delete(id);
        else if (chosen.size < 3) chosen.add(id);
        feedback = '';
        draw();
      });
    });

    document.getElementById('btn-wrap-bouquet')?.addEventListener('click', () => {
      const ok = order.needIds.every((id) => chosen.has(id));
      if (!ok) {
        h.onPlayClick();
        feedback = `💡 ${order.hint}`;
        draw();
        return;
      }
      h.onPlaySuccess();
      chosen.clear();
      feedback = '';
      if (orderIdx + 1 < ORDERS.length) {
        orderIdx++;
        draw();
      } else {
        const detail = '季節の お花（チューリップ・サクラ・ヒマワリ・アジサイ・コスモス）の特徴と 花ことばを 考えて、2つの すてきな 花束を つくったよ！';
        h.onComplete('flower_bouquet', detail);
        h.renderCompletionView(modalEl, 'flower_bouquet', charId, detail);
      }
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => h.onClose());
  };

  draw();
}

// ==================== 4. LIBRARIAN BOOK SORTING (図書館の司書さん体験) ====================
export function renderLibrarianSort(modalEl: HTMLElement, charId: CharacterId, h: ExtraMinigameHelpers): void {
  interface BookTask {
    code: string;
    title: string;
    shelf: 'nature' | 'society' | 'life' | 'story';
    hint: string;
  }

  const BOOKS: BookTask[] = [
    {
      code: '480（生き物）',
      title: '🦋 まちの こんちゅう大図鑑',
      shelf: 'nature',
      hint: '400番台（4類）は 理科や 生き物・自然の 棚だよ！',
    },
    {
      code: '360（社会）',
      title: '🚒 しょうぼうしさんの 1日',
      shelf: 'society',
      hint: '300番台（3類）は まちの仕事や 社会・くらしの ルールの 棚だよ！',
    },
    {
      code: '590（くらし）',
      title: '🍲 子どもと つくる お料理ノート',
      shelf: 'life',
      hint: '500番台（5類）は お料理や 裁縫など 家庭・くらしの 棚だよ！',
    },
    {
      code: '913（ものがたり）',
      title: '📖 森の フクロウと 小さな ぼうけん',
      shelf: 'story',
      hint: '900番台（9類）は えほんや 小説・ものがたりの 棚だよ！',
    },
    {
      code: '470（植物）',
      title: '🌻 季節の お花と たねの ひみつ',
      shelf: 'nature',
      hint: '400番台（4類）は 植物や 生き物の 棚だよ！',
    },
  ];

  let idx = 0;
  let stage: 'shelf' | 'repair' = 'shelf';
  let feedback = '';

  const draw = () => {
    if (stage === 'shelf') {
      const book = BOOKS[idx];
      const pct = Math.round(((idx + 1) / (BOOKS.length + 1)) * 100);
      setHtml(
        modalEl,
        `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📚 図書館の 司書さん体験（${idx + 1} / ${BOOKS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-book-card">
              <span class="mg-book-code">分類番号：${book.code}</span>
              <div class="mg-book-title">${book.title}</div>
            </div>
            <p class="mg-q-prompt">返却された 本を、どの 分類の本だなに もどせばよいかな？</p>
            <div class="mg-bin-grid">
              <button class="mg-bin-btn" data-shelf="nature" type="button">🌿 4類<br>生き物・植物</button>
              <button class="mg-bin-btn" data-shelf="society" type="button">🏘️ 3類<br>町の仕事・社会</button>
              <button class="mg-bin-btn" data-shelf="life" type="button">🍳 5類<br>料理・くらし</button>
              <button class="mg-bin-btn" data-shelf="story" type="button">📖 9類<br>えほん・物語</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${h.charCommentHtml(charId, '分類番号の 先頭の 数字を 見ると、どの 本だなに 並べるか すぐ わかるんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `,
      );
      modalEl.querySelectorAll<HTMLButtonElement>('[data-shelf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.shelf === book.shelf) {
            h.onPlaySuccess();
            feedback = '';
            idx++;
            if (idx >= BOOKS.length) stage = 'repair';
            draw();
          } else {
            h.onPlayClick();
            feedback = `💡 ${book.hint}`;
            draw();
          }
        });
      });
    } else {
      setHtml(
        modalEl,
        `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📚 司書さん体験（しあげ）：やぶれた 本の 守り方！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:92%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📄 借りられていた 絵本の ページが すこし やぶれて しまったみたい！</div>
            <p class="mg-q-prompt">みんなが 読む 本を 長持ちさせるには、どう するのが いちばん よいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-fix="ok" type="button">🩹 自分で セロハンテープを 貼らずに 司書さんに つたえて 専用の 補修テープで 直してもらう</button>
              <button class="quiz-choice-btn" data-fix="tape" type="button">✂️ セロハンテープで べったり 貼って かくす</button>
              <button class="quiz-choice-btn" data-fix="hide" type="button">🤫 だまって 棚の おくに 隠しておく</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${h.charCommentHtml(charId, 'さいごの クイズ！ セロハンテープは 時間が たつと 黄色くなって 紙を 傷めちゃうんだって！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `,
      );
      modalEl.querySelectorAll<HTMLButtonElement>('[data-fix]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.fix === 'ok') {
            h.onPlaySuccess();
            const detail = '3類（社会）・4類（自然）・5類（くらし）・9類（物語）の 分類番号どおりに 本を 棚へ もどし、本を 傷めない 修理の ルールまで 司書さん体験を クリアしたよ！';
            h.onComplete('librarian_sort', detail);
            h.renderCompletionView(modalEl, 'librarian_sort', charId, detail);
          } else {
            h.onPlayClick();
            feedback = '💡 セロハンテープは 紙が 変色して 傷む 原因に なるよ。司書さんに 教えて 専用の テープで 直すのが 本を まもる コツなんだ！';
            draw();
          }
        });
      });
    }
    modalEl.classList.remove('is-hidden');
    document.getElementById('btn-modal-close')?.addEventListener('click', () => h.onClose());
  };

  draw();
}

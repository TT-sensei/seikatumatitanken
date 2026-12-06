import { CHARACTERS } from '../data/characters';
import { MINIGAME_MAP } from '../data/badges';
import type { CharacterId, MinigameId, SaveData } from '../types';
import { furiHtml } from './furigana';
import {
  renderBikeCheck,
  renderFlowerBouquet,
  renderLibrarianSort,
  renderMailSorting,
} from './minigamesExtra';

function setModalHtml(modalEl: HTMLElement, html: string): void {
  modalEl.innerHTML = furiHtml(html);
}

export interface MinigameCallbacks {
  onComplete(id: MinigameId, note: string): void;
  onClose(): void;
  onPlayClick(): void;
  onPlaySuccess(): void;
}

interface SupermarketItem {
  id: string;
  needGroup: 'veggie' | 'meat' | 'tofu' | 'milk' | 'extra';
  name: string;
  icon: string;
  price: number;
  amount: string;
  label: {
    ingredients: string;
    expiryKind: '消費期限' | '賞味期限';
    expiryText: string;
    storage: string;
    origin: string;
  };
  tip: string;
}

const SUPERMARKET_ITEMS: SupermarketItem[] = [
  {
    id: 'veggie_set',
    needGroup: 'veggie',
    name: 'にんじん・たまねぎセット',
    icon: '🥕',
    price: 220,
    amount: '3本＋2個（約500g）',
    label: {
      ingredients: 'にんじん、たまねぎ',
      expiryKind: '賞味期限',
      expiryText: 'お早めにお召し上がりください',
      storage: '涼しい場所または野菜室',
      origin: 'ナビのまち産（地元農家）',
    },
    tip: '地元でとれた新鮮な野菜セット。スープにもぴったり！',
  },
  {
    id: 'veggie_big',
    needGroup: 'veggie',
    name: '特大やさいファミリー袋',
    icon: '🥬',
    price: 420,
    amount: '1.2kg（たくさん入り）',
    label: {
      ingredients: 'キャベツ、にんじん、じゃがいも、たまねぎ',
      expiryKind: '賞味期限',
      expiryText: 'お早めにお召し上がりください',
      storage: '冷蔵（野菜室）',
      origin: '国産',
    },
    tip: '量が多い分すこし高め。今夜食べきれるかも考えよう！',
  },
  {
    id: 'meat_pack',
    needGroup: 'meat',
    name: 'とりむね肉（こま切れ）',
    icon: '🍗',
    price: 280,
    amount: '250g',
    label: {
      ingredients: '鶏肉',
      expiryKind: '消費期限',
      expiryText: '2日後（加熱してお召し上がりください）',
      storage: '要冷蔵（4℃以下）',
      origin: '国産',
    },
    tip: '夕ごはんにちょうどいい量で、予算にもやさしいお肉！',
  },
  {
    id: 'meat_steak',
    needGroup: 'meat',
    name: '特選ステーキ用お肉',
    icon: '🥩',
    price: 580,
    amount: '200g',
    label: {
      ingredients: '牛肉',
      expiryKind: '消費期限',
      expiryText: '2日後（要加熱）',
      storage: '要冷蔵（4℃以下）',
      origin: '国産',
    },
    tip: 'ごちそうだけど、1,000円の予算をこえないかチェックしよう！',
  },
  {
    id: 'tofu_pack',
    needGroup: 'tofu',
    name: 'きぬごし豆腐',
    icon: '🧊',
    price: 110,
    amount: '300g（1丁）',
    label: {
      ingredients: '大豆（国産）、凝固剤（にがり）',
      expiryKind: '消費期限',
      expiryText: '5日後',
      storage: '要冷蔵（10℃以下）',
      origin: 'ナビのまち豆腐店',
    },
    tip: 'なめらかでおみそ汁にもスープにも合うよ！',
  },
  {
    id: 'milk_1l',
    needGroup: 'milk',
    name: 'まきば牛乳（1000ml）',
    icon: '🥛',
    price: 210,
    amount: '1000ml（1リットル）',
    label: {
      ingredients: '生乳100%',
      expiryKind: '賞味期限',
      expiryText: '7日後（開封後は早めに）',
      storage: '要冷蔵（10℃以下）',
      origin: 'みどり牧場（国内製造）',
    },
    tip: 'カルシウムたっぷり！ 飲み終わった紙パックはリサイクル箱へ！',
  },
  {
    id: 'milk_small',
    needGroup: 'milk',
    name: 'ミニ牛乳（500ml）',
    icon: '🥛',
    price: 140,
    amount: '500ml',
    label: {
      ingredients: '生乳100%',
      expiryKind: '賞味期限',
      expiryText: '7日後',
      storage: '要冷蔵（10℃以下）',
      origin: 'みどり牧場（国内製造）',
    },
    tip: '少し小さめサイズ。1000mlと内容量・値段をくらべてみよう！',
  },
  {
    id: 'snack_candy',
    needGroup: 'extra',
    name: 'キラキラおかし大袋',
    icon: '🍬',
    price: 260,
    amount: '180g',
    label: {
      ingredients: '砂糖、水あめ、果汁、香料',
      expiryKind: '賞味期限',
      expiryText: '6か月後',
      storage: '直射日光・高温多湿をさけて保存',
      origin: '国内製造',
    },
    tip: 'おいしそうだけど…今日の買い物リストに本当に必要かな？',
  },
];

const NEED_GROUPS: { key: 'veggie' | 'meat' | 'tofu' | 'milk'; label: string }[] = [
  { key: 'veggie', label: '野菜' },
  { key: 'meat', label: '肉' },
  { key: 'tofu', label: '豆腐' },
  { key: 'milk', label: '牛乳' },
];

export function openMinigameModal(
  modalEl: HTMLElement,
  id: MinigameId,
  save: SaveData,
  cb: MinigameCallbacks,
): void {
  const extraHelpers = {
    onComplete: cb.onComplete,
    onClose: cb.onClose,
    onPlayClick: cb.onPlayClick,
    onPlaySuccess: cb.onPlaySuccess,
    charCommentHtml,
    renderCompletionView: (el: HTMLElement, mgId: MinigameId, chId: CharacterId, detail: string) =>
      renderCompletionView(el, mgId, chId, detail, cb),
  };
  if (id === 'supermarket') renderSupermarket(modalEl, save.activeCharacter, cb);
  else if (id === 'cooking') renderCooking(modalEl, save.activeCharacter, cb);
  else if (id === 'cleaning') renderCleaning(modalEl, save.activeCharacter, cb);
  else if (id === 'morning_routine') renderMorningRoutine(modalEl, save.activeCharacter, cb);
  else if (id === 'trash_sort') renderTrashSort(modalEl, save.activeCharacter, cb);
  else if (id === 'safe_crossing') renderSafeCrossing(modalEl, save.activeCharacter, cb);
  else if (id === 'job_firefighter') renderJobFirefighter(modalEl, save.activeCharacter, cb);
  else if (id === 'job_police') renderJobPolice(modalEl, save.activeCharacter, cb);
  else if (id === 'job_delivery') renderJobDelivery(modalEl, save.activeCharacter, cb);
  else if (id === 'mail_sorting') renderMailSorting(modalEl, save.activeCharacter, extraHelpers);
  else if (id === 'bike_check') renderBikeCheck(modalEl, save.activeCharacter, extraHelpers);
  else if (id === 'flower_bouquet') renderFlowerBouquet(modalEl, save.activeCharacter, extraHelpers);
  else if (id === 'librarian_sort') renderLibrarianSort(modalEl, save.activeCharacter, extraHelpers);
}

function charCommentHtml(charId: CharacterId, text: string): string {
  const ch = CHARACTERS[charId];
  return `
    <div class="discovery-char-comment" style="border-color:${ch.color}; background:${ch.bgTint}">
      <img src="${ch.imagePath}" alt="${ch.name}" />
      <div>
        <div class="comment-speaker" style="color:${ch.color}">${ch.name}のひとこと</div>
        <p>「${text}」</p>
      </div>
    </div>
  `;
}

function renderCompletionView(
  modalEl: HTMLElement,
  id: MinigameId,
  charId: CharacterId,
  resultDetail: string,
  cb: MinigameCallbacks,
): void {
  const meta = MINIGAME_MAP[id];
  const isJob = meta.kind === 'job';
  setModalHtml(
    modalEl,
    `
    <div class="modal-panel modal-discovery">
      <div class="discovery-banner is-new">
        <span>🎉 ${meta.icon} ${meta.title} クリア！</span>
      </div>
      <div class="mg-complete-box">
        <div class="mg-complete-badge">${isJob ? '🏅 おしごと体験きろくに とうろくされたよ！' : '⭐ たいけん記録に とうろくされたよ！'}</div>
        <p class="mg-complete-detail">${resultDetail}</p>
        <div class="mg-reallife-box">
          <div class="mg-reallife-title">🏡 おうちや まちでも やってみよう！</div>
          <p>${meta.realLifeTip}</p>
        </div>
      </div>
      ${charCommentHtml(charId, isJob ? 'まちの ひとを まもる おしごと、とっても カッコよかったよ！' : 'とっても 上手に できたね！ 毎日の くらしでも ぜひ 活かしてみよう！')}
      <div class="discovery-footer-actions">
        <button class="btn-secondary-cta" id="btn-mg-retry" type="button">もういちど遊ぶ</button>
        <button class="btn-primary-cta" id="btn-mg-done" type="button">探検にもどる</button>
      </div>
    </div>
  `,
  );
  modalEl.classList.remove('is-hidden');
  document.getElementById('btn-mg-retry')?.addEventListener('click', () => {
    cb.onPlayClick();
    openMinigameModal(modalEl, id, { activeCharacter: charId } as SaveData, cb);
  });
  document.getElementById('btn-mg-done')?.addEventListener('click', () => cb.onClose());
}

// ==================== 1. SUPERMARKET SHOPPING + FOOD LABELS + ECO-BAG + RECYCLING ====================
function renderSupermarket(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const BUDGET = 1000;
  const basket = new Set<string>();
  let inspectingId: string | null = null;
  let stage: 'shop' | 'checkout' | 'recycle' = 'shop';
  let useEcoBag = true;
  let feedbackMsg = '';
  let checkoutFeedback = '';
  let recycleDone = 0;

  const RECYCLE_TASKS = [
    { item: '牛乳パック（洗ってひらいたもの）', correct: 'paper_pack', hint: '紙パック回収箱へ入れるとトイレットペーパーなどに生まれ変わるよ！' },
    { item: '洗って乾かした食品トレイ', correct: 'tray', hint: '食品トレイ回収箱へ！ きれいなトレイはまたトレイにリサイクルされるよ！' },
    { item: 'キャップとラベルを外したペットボトル', correct: 'pet', hint: 'ペットボトル回収箱へ！ キャップとラベルを分けるのがポイントだよ！' },
  ];

  const draw = () => {
    const selectedItems = SUPERMARKET_ITEMS.filter((it) => basket.has(it.id));
    const subtotal = selectedItems.reduce((s, it) => s + it.price, 0);
    const bagFee = useEcoBag ? 0 : 5;
    const total = subtotal + bagFee;
    const remaining = BUDGET - subtotal;

    if (stage === 'shop') {
      const checklistHtml = NEED_GROUPS.map((g) => {
        const has = selectedItems.some((it) => it.needGroup === g.key);
        return `<span class="mg-check-pill ${has ? 'is-ok' : ''}">${has ? '✓' : '☐'} ${g.label}</span>`;
      }).join('');

      const inspected = inspectingId ? SUPERMARKET_ITEMS.find((i) => i.id === inspectingId) : null;
      const labelBoxHtml = inspected
        ? `
          <div class="mg-food-label">
            <div class="mg-food-label-head">
              <strong>🏷️ 食品表示ラベル：${inspected.icon} ${inspected.name}</strong>
              <button class="encyclo-more-btn" id="btn-close-label" type="button">とじる</button>
            </div>
            <div class="mg-label-grid">
              <div><span>内容量</span><strong>${inspected.amount}</strong></div>
              <div><span>産地</span><strong>${inspected.label.origin}</strong></div>
              <div><span>${inspected.label.expiryKind}</span><strong>${inspected.label.expiryText}</strong></div>
              <div><span>保存方法</span><strong>${inspected.label.storage}</strong></div>
              <div class="mg-label-wide"><span>原材料名</span><strong>${inspected.label.ingredients}</strong></div>
            </div>
            <div class="mg-label-tip">💡 ${inspected.tip}</div>
          </div>
        `
        : '';

      const itemsHtml = SUPERMARKET_ITEMS.map((it) => {
        const inCart = basket.has(it.id);
        return `
          <div class="mg-shop-card ${inCart ? 'is-in-cart' : ''}">
            <div class="mg-shop-top">
              <span class="mg-shop-name">${it.icon} ${it.name}</span>
              <span class="mg-shop-price">${it.price}円</span>
            </div>
            <div class="mg-shop-amount">内容量: ${it.amount}</div>
            <div class="mg-shop-actions">
              <button class="mg-small-btn" data-inspect="${it.id}" type="button">🏷️ ラベル</button>
              <button class="mg-cart-btn ${inCart ? 'is-added' : ''}" data-toggle="${it.id}" type="button">
                ${inCart ? 'かごから出す' : 'かごに入れる'}
              </button>
            </div>
          </div>
        `;
      }).join('');

      const overBudget = subtotal > BUDGET;
      const allNeeded = NEED_GROUPS.every((g) => selectedItems.some((it) => it.needGroup === g.key));
      const budgetStatus = overBudget
        ? `<div class="mg-warn-box">💡 <strong>あと ${subtotal - BUDGET}円 オーバーだよ！</strong> どの商品を選び直すといいかな？ 内容量や「本当に必要かな？」をくらべてみよう！</div>`
        : feedbackMsg
          ? `<div class="mg-info-box">${feedbackMsg}</div>`
          : '';

      setModalHtml(modalEl, `
        <div class="modal-panel modal-wide">
          <div class="modal-header">
            <div>
              <h2>🛒 スーパーでお買い物体験（予算 1,000円）</h2>
              <p class="modal-sub">ナミからのおねがい：「今日の夕ごはんの材料を、1,000円以内で買ってきてね！」</p>
            </div>
            <button class="modal-close" id="btn-modal-close" type="button">とじる</button>
          </div>
          <div class="mg-status-bar">
            <div class="mg-checklist"><strong>買い物リスト：</strong>${checklistHtml}</div>
            <div class="mg-budget-pill ${overBudget ? 'is-over' : ''}">
              合計 <strong>${subtotal}円</strong> ／ 予算 ${BUDGET}円（${overBudget ? `${subtotal - BUDGET}円オーバー` : `のこり ${remaining}円`}）
            </div>
          </div>
          ${budgetStatus}
          ${labelBoxHtml}
          <div class="mg-shop-grid">${itemsHtml}</div>
          <div class="discovery-footer-actions">
            <button class="btn-primary-cta" id="btn-go-register" type="button">🧾 レジへ進む（${selectedItems.length}点）</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          cb.onPlayClick();
          const itemId = btn.dataset.toggle!;
          if (basket.has(itemId)) basket.delete(itemId);
          else basket.add(itemId);
          feedbackMsg = '';
          draw();
        });
      });
      modalEl.querySelectorAll<HTMLButtonElement>('[data-inspect]').forEach((btn) => {
        btn.addEventListener('click', () => {
          cb.onPlayClick();
          inspectingId = btn.dataset.inspect!;
          draw();
        });
      });
      document.getElementById('btn-close-label')?.addEventListener('click', () => {
        cb.onPlayClick();
        inspectingId = null;
        draw();
      });
      document.getElementById('btn-go-register')?.addEventListener('click', () => {
        cb.onPlayClick();
        if (subtotal > BUDGET) {
          feedbackMsg = `あと ${subtotal - BUDGET}円 オーバーだよ！ どの商品を選び直すといいかな？`;
          draw();
          return;
        }
        if (!allNeeded) {
          const missing = NEED_GROUPS.filter((g) => !selectedItems.some((it) => it.needGroup === g.key))
            .map((g) => g.label)
            .join('・');
          feedbackMsg = `買い物リストの「${missing}」がまだかごに入っていないよ！ さがしてみよう！`;
          draw();
          return;
        }
        stage = 'checkout';
        checkoutFeedback = '';
        draw();
      });
      document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
    } else if (stage === 'checkout') {
      const correctChange = BUDGET - total;
      const distractA = Math.max(10, correctChange + 100);
      const distractB = Math.max(0, correctChange - 50 === correctChange ? correctChange + 50 : Math.abs(correctChange - 50));
      const options = Array.from(new Set([correctChange, distractA, distractB])).sort((a, b) => a - b);

      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧾 レジでお会計・エコバッグ選び</span></div>
          <div class="mg-checkout-card">
            <p><strong>選んだ商品（${selectedItems.length}点）：</strong>${selectedItems.map((i) => `${i.icon}${i.name}(${i.price}円)`).join('、')}</p>
            <div class="mg-ecobag-row">
              <span>🛍️ 買い物袋はどうする？</span>
              <div class="mg-ecobag-btns">
                <button class="mg-small-btn ${useEcoBag ? 'is-selected' : ''}" id="btn-eco-yes" type="button">🌿 エコバッグを使う（0円・エコ！）</button>
                <button class="mg-small-btn ${!useEcoBag ? 'is-selected' : ''}" id="btn-eco-no" type="button">🛍️ レジ袋をもらう（+5円）</button>
              </div>
            </div>
            <div class="mg-total-big">お支払い合計：<strong>${total}円</strong>（1,000円札で払います）</div>
            <div class="mg-q-prompt">💰 1,000円を出したとき、おつりは いくらになるかな？</div>
            <div class="mg-change-row">
              ${options
                .map(
                  (amt) => `<button class="quiz-choice-btn" data-change="${amt}" type="button"><strong>${amt}円</strong></button>`,
                )
                .join('')}
            </div>
            ${checkoutFeedback ? `<div class="mg-warn-box">${checkoutFeedback}</div>` : ''}
          </div>
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-back-shop" type="button">売り場にもどる</button>
          </div>
        </div>
      `);

      document.getElementById('btn-eco-yes')?.addEventListener('click', () => {
        cb.onPlayClick();
        useEcoBag = true;
        checkoutFeedback = '';
        draw();
      });
      document.getElementById('btn-eco-no')?.addEventListener('click', () => {
        cb.onPlayClick();
        if (subtotal + 5 > BUDGET) {
          checkoutFeedback = 'レジ袋(+5円)を足すと1,000円をこえちゃうよ！ エコバッグを使ってみよう！';
        } else {
          useEcoBag = false;
          checkoutFeedback = '';
        }
        draw();
      });
      modalEl.querySelectorAll<HTMLButtonElement>('[data-change]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = Number(btn.dataset.change);
          if (picked === correctChange) {
            cb.onPlaySuccess();
            stage = 'recycle';
            recycleDone = 0;
            checkoutFeedback = '';
            draw();
          } else {
            cb.onPlayClick();
            checkoutFeedback = `おしい！ 1,000円 − ${total}円 を ゆっくり計算してみよう！`;
            draw();
          }
        });
      });
      document.getElementById('btn-back-shop')?.addEventListener('click', () => {
        cb.onPlayClick();
        stage = 'shop';
        draw();
      });
    } else {
      const task = RECYCLE_TASKS[recycleDone];
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>♻️ 仕上げ：お店のリサイクル箱へ！（${recycleDone + 1} / ${RECYCLE_TASKS.length}）</span></div>
          <div class="mg-checkout-card">
            <p class="mg-q-prompt">お会計バッチリ！ 最後に、おうちから持ってきた資源を正しい回収箱に入れよう：</p>
            <div class="mg-recycle-item">📦 <strong>${task.item}</strong></div>
            <div class="mg-change-row">
              <button class="quiz-choice-btn" data-bin="paper_pack" type="button">🥛 紙パック回収箱</button>
              <button class="quiz-choice-btn" data-bin="tray" type="button">🍱 食品トレイ回収箱</button>
              <button class="quiz-choice-btn" data-bin="pet" type="button">🧴 ペットボトル回収箱</button>
            </div>
            ${checkoutFeedback ? `<div class="mg-warn-box">${checkoutFeedback}</div>` : ''}
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-bin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.bin === task.correct) {
            cb.onPlaySuccess();
            recycleDone++;
            checkoutFeedback = '';
            if (recycleDone >= RECYCLE_TASKS.length) {
              const ecoNote = useEcoBag ? 'エコバッグも使って' : '';
              const detail = `${ecoNote}予算1,000円以内で夕ごはんの材料（合計${total}円・おつり${BUDGET - total}円）を上手に買い、リサイクルまで完了したよ！`;
              cb.onComplete('supermarket', detail);
              renderCompletionView(modalEl, 'supermarket', charId, detail, cb);
            } else {
              draw();
            }
          } else {
            cb.onPlayClick();
            checkoutFeedback = `おしい！ ${task.hint}`;
            draw();
          }
        });
      });
    }
    modalEl.classList.remove('is-hidden');
  };

  draw();
}

// ==================== 2. COOKING MINI-GAME (野菜スープづくり) ====================
function renderCooking(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const STEPS = [
    {
      title: 'ステップ1：調理をはじめる前にすることは？',
      choices: [
        { text: '🧼 せっけんで手をきれいに洗い、エプロンをつける', ok: true, reason: '清潔な手とエプロンで、安心・安全にお料理スタート！' },
        { text: '🏃 外から帰ってそのまま野菜をさわる', ok: false, reason: '手にバイキンがついていることがあるよ。まずはせっけんで手を洗おう！' },
        { text: '🔥 まずコンロの火を最大につける', ok: false, reason: '材料の準備をする前に火をつけると危ないよ。まずは手洗いと準備から！' },
      ],
    },
    {
      title: 'ステップ2：にんじんやキャベツの野菜はどうする？',
      choices: [
        { text: '💧 流水できれいに洗う', ok: true, reason: '土や汚れをしっかり落とすと、おいしくて安全なスープになるよ！' },
        { text: '🧻 洗わずにティッシュで軽くふくだけ', ok: false, reason: '野菜の表面には土や汚れがついていることがあるよ。水でしっかり洗おう！' },
        { text: '🧊 洗わずにそのまま冷凍する', ok: false, reason: 'まずは水で洗ってから下ごしらえをするのが大切だよ！' },
      ],
    },
    {
      title: 'ステップ3：材料を切るときの安全な約束は？',
      choices: [
        { text: '🐱 大人の人と一緒に、指を丸める「猫の手」でゆっくり切る', ok: true, reason: '猫の手にすると指先を守れるよ！ 包丁は必ず大人の人と一緒に使おうね。' },
        { text: '⚡ よそ見をしながらすごい速さで切る', ok: false, reason: 'よそ見やあわてて切ると指をけがしやすいよ。手元をしっかり見てゆっくり！' },
        { text: '✂️ まな板を使わず空中で切る', ok: false, reason: 'まな板の上で安定させて切ることが安全の基本だよ！' },
      ],
    },
    {
      title: 'ステップ4：野菜スープを煮込むのにぴったりな道具は？',
      choices: [
        { text: '🍲 おなべ と おたま', ok: true, reason: 'おなべでコトコト煮込んで、おたまでやさしく混ぜよう！' },
        { text: '🧹 ほうき と ちりとり', ok: false, reason: 'それはお掃除の道具だよ！ 料理に合う道具を選ぼう！' },
        { text: '🥣 プラスチックのザルを直接コンロにのせる', ok: false, reason: 'プラスチックを火にかけると溶けてとても危険！ 調理用のおなべを使おうね。' },
      ],
    },
    {
      title: 'ステップ5：あつあつのスープができた！ 盛り付けで気をつけることは？',
      choices: [
        { text: '🧤 やけどに気をつけて、おたまを使ってゆっくり器によそう', ok: true, reason: '熱いおなべや湯気に気をつけて盛り付けられたね！ とってもおいしそう！' },
        { text: '🖐️ 熱いおなべを素手でぎゅっとつかむ', ok: false, reason: '熱いおなべを素手でさわるとやけどするよ！ なべつかみを使おうね。' },
        { text: '💨 器を持って走りながらテーブルへ運ぶ', ok: false, reason: '熱いスープを持って走るとこぼれてやけどの危険があるよ。ゆっくり運ぼう！' },
      ],
    },
    {
      title: 'ステップ6：「ごちそうさま！」のあとに大切なことは？',
      choices: [
        { text: '🧽 使った食器や道具を片付け、台所をきれいにする', ok: true, reason: '最後まで片付けができると、次にお料理するときも気持ちよく使えるね！' },
        { text: '🙈 そのまま出しっぱなしにして遊びに行く', ok: false, reason: '食べ残しや汚れを放置すると不衛生だよ。みんなで協力して片付けよう！' },
        { text: '💧 水道の水を出しっぱなしにする', ok: false, reason: '水を大切に！ こまめに止めながら洗って片付けようね。' },
      ],
    },
  ];

  let stepIdx = 0;
  let feedback = '';
  let isWrong = false;

  const draw = () => {
    const st = STEPS[stepIdx];
    const progressPct = Math.round((stepIdx / STEPS.length) * 100);
    setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🍲 料理をつくろう：野菜スープ（${stepIdx + 1} / ${STEPS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${progressPct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">${st.title}</p>
          <div class="quiz-choices">
            ${st.choices
              .map(
                (c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`,
              )
              .join('')}
          </div>
          ${feedback ? `<div class="${isWrong ? 'mg-warn-box' : 'mg-info-box'}">${feedback}</div>` : ''}
        </div>
        ${charCommentHtml(charId, '安全と衛生に気をつけて、おいしい野菜スープをつくろう！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    modalEl.classList.remove('is-hidden');

    modalEl.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = st.choices[Number(btn.dataset.opt)];
        if (opt.ok) {
          cb.onPlaySuccess();
          stepIdx++;
          feedback = '';
          isWrong = false;
          if (stepIdx >= STEPS.length) {
            const detail = '手洗い・野菜洗い・安全な道具選び・盛り付け・後片付けまで、おいしい野菜スープの段取りをマスターしたよ！';
            cb.onComplete('cooking', detail);
            renderCompletionView(modalEl, 'cooking', charId, detail, cb);
          } else {
            draw();
          }
        } else {
          cb.onPlayClick();
          feedback = `💡 ${opt.reason} もういちど選んでみよう！`;
          isWrong = true;
          draw();
        }
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 3. CLEANING & TIDYING MINI-GAME ====================
function renderCleaning(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const SPOTS = [
    { spot: '床にたまったほこりやパンくず', correct: 'broom', wrongHint: '床のほこりには「ほうき・掃除機」がぴったりだよ！' },
    { spot: 'ごはんを食べたあとの机のよごれ', correct: 'cloth', wrongHint: '食卓の机は清潔な「ふきん」でふこうね！' },
    { spot: 'くもってしまった窓ガラス', correct: 'window', wrongHint: '窓には「窓ふき用の布（クロス）」を使うとピカピカになるよ！' },
    { spot: '床に出しっぱなしの絵本やノート', correct: 'shelf', wrongHint: '通り道に物を置くとつまずくよ。「本棚」にしまおう！' },
    { spot: '空き缶と丸めた紙ごみ', correct: 'trash', wrongHint: '種類ごとに「分別してごみ箱」へ入れよう！' },
  ];

  const TOOLS = [
    { id: 'broom', label: '🧹 ほうき・掃除機' },
    { id: 'cloth', label: '🧻 清潔なふきん' },
    { id: 'window', label: '✨ 窓ふきクロス' },
    { id: 'shelf', label: '📚 本棚へしまう' },
    { id: 'trash', label: '♻️ 分別してごみ箱へ' },
  ];

  let idx = 0;
  let feedback = '';

  const draw = () => {
    const cur = SPOTS[idx];
    const pct = Math.round((idx / SPOTS.length) * 100);
    setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🧹 お部屋のお片付け・掃除（きれい度 ${pct}%）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">🏠 お掃除ポイント（${idx + 1}/${SPOTS.length}）：<strong>${cur.spot}</strong></div>
          <p class="mg-q-prompt">どの道具・片付けかたがぴったりかな？</p>
          <div class="mg-tool-grid">
            ${TOOLS.map((t) => `<button class="quiz-choice-btn" data-tool="${t.id}" type="button">${t.label}</button>`).join('')}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
        </div>
        ${charCommentHtml(charId, '場所や汚れに合う道具を選ぶと、お部屋があっという間にピカピカになるよ！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    modalEl.classList.remove('is-hidden');

    modalEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tool === cur.correct) {
          cb.onPlaySuccess();
          idx++;
          feedback = '';
          if (idx >= SPOTS.length) {
            const detail = '床・机・窓・本棚・ごみの分別まで、正しい道具と収納でお部屋を100%ピカピカにしたよ！';
            cb.onComplete('cleaning', detail);
            renderCompletionView(modalEl, 'cleaning', charId, detail, cb);
          } else {
            draw();
          }
        } else {
          cb.onPlayClick();
          feedback = `💡 ${cur.wrongHint}`;
          draw();
        }
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 4. MORNING ROUTINE MISSION ====================
function renderMorningRoutine(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const TASKS = [
    { id: 'wash', label: '🧼 顔を洗う', order: 0, note: '冷たい水でシャキッと目がさめた！' },
    { id: 'dress', label: '👕 天気に合った服に着替える', order: 1, note: '動きやすい服装にチェンジ！' },
    { id: 'eat', label: '🍚 朝ごはんをしっかり食べる', order: 2, note: '頭と体のエネルギー満タン！' },
    { id: 'brush', label: '🪥 歯をていねいにみがく', order: 3, note: '食べたあとの歯みがきでピカピカ！' },
    { id: 'bag', label: '🎒 持ち物（ハンカチ・連絡帳・水筒）を確認する', order: 4, note: '忘れ物なし！ バッチリ確認したよ！' },
    { id: 'go', label: '⏰ 時計を見て「いってきます！」と出発する', order: 5, note: '時間に余裕をもって安全に出発！' },
  ];

  // Display in shuffled deterministic order
  const displayOrder = [2, 0, 4, 1, 5, 3];
  let nextStep = 0;
  let feedback = '起きたばかり！ まずは何から始めようかな？ 順番にタップしてね！';
  let isWarn = false;

  const draw = () => {
    const pct = Math.round((nextStep / TASKS.length) * 100);
    setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>☀️ 朝の準備ミッション（${nextStep} / ${TASKS.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">起床から出発まで、気持ちよい順番で準備をすすめよう！</p>
          <div class="quiz-choices">
            ${displayOrder
              .map((idx) => {
                const t = TASKS[idx];
                const done = t.order < nextStep;
                return `
                  <button class="quiz-choice-btn ${done ? 'is-correct' : ''}" data-task="${t.order}" type="button" ${done ? 'disabled' : ''}>
                    ${done ? `✅ ${t.order + 1}. ` : ''}${t.label}
                  </button>
                `;
              })
              .join('')}
          </div>
          <div class="${isWarn ? 'mg-warn-box' : 'mg-info-box'}">${feedback}</div>
        </div>
        ${charCommentHtml(charId, '順番を考えて準備すると、あわてず忘れ物ゼロで元気に一日をはじめられるよ！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    modalEl.classList.remove('is-hidden');

    modalEl.querySelectorAll<HTMLButtonElement>('[data-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = Number(btn.dataset.task);
        if (picked === nextStep) {
          cb.onPlaySuccess();
          feedback = `✨ ${TASKS[picked].note}`;
          isWarn = false;
          nextStep++;
          if (nextStep >= TASKS.length) {
            const detail = '洗顔→着替え→朝ごはん→歯みがき→持ち物確認→時計を見て出発まで、パーフェクトな朝の準備ができたよ！';
            cb.onComplete('morning_routine', detail);
            renderCompletionView(modalEl, 'morning_routine', charId, detail, cb);
          } else {
            draw();
          }
        } else {
          cb.onPlayClick();
          isWarn = true;
          if (picked === 3 && nextStep < 3) feedback = '💡 歯みがきは「朝ごはんを食べたあと」にするとスッキリきれいだよ！';
          else if (picked === 5) feedback = '💡 出発する前に、まだ終わっていない朝の準備があるよ！';
          else feedback = `💡 その前に「${TASKS[nextStep].label}」をやっておくとスムーズだよ！`;
          draw();
        }
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 5. TRASH SORTING CHALLENGE ====================
function renderTrashSort(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const ITEMS = [
    { name: '🥫 飲み終わった空き缶（水ですすいだもの）', bin: 'can_pet', hint: '空き缶は「資源ごみ（かん・ペットボトル）」へ！ 新しいアルミや鉄に生まれ変わるよ。' },
    { name: '🧴 ペットボトル（キャップ・ラベルを外したもの）', bin: 'can_pet', hint: 'ペットボトルは「資源ごみ（かん・ペットボトル）」へ！ 服の繊維やボトルに再利用されるよ。' },
    { name: '📰 読み終わった新聞紙・段ボール', bin: 'paper', hint: 'きれいな紙は「資源ごみ（古紙）」へ！ また新しい紙にリサイクルできるよ。' },
    { name: '🍌 野菜のくず・食べ残しの生ごみ', bin: 'burnable', hint: '生ごみは水気を切って「燃えるごみ」へ！ 食べ残しを減らす工夫も大切だね。' },
    { name: '🍱 洗って乾かした食品トレイ', bin: 'special', hint: 'スーパーや町の「特別回収・トレイリサイクル」へ出すと資源になるよ！' },
    { name: '🔋 使い終わった乾電池', bin: 'special', hint: '乾電池は燃えるごみに混ぜると発火の危険があるよ。「特別回収（有害・資源）」へ出そう！' },
  ];

  const BINS = [
    { id: 'burnable', label: '🔥 燃えるごみ' },
    { id: 'can_pet', label: '🥫 資源：かん・ペットボトル' },
    { id: 'paper', label: '📰 資源：古紙（紙類）' },
    { id: 'special', label: '♻️ 特別回収（電池・トレイ）' },
  ];

  let idx = 0;
  let feedback = '';

  const draw = () => {
    const cur = ITEMS[idx];
    const pct = Math.round((idx / ITEMS.length) * 100);
    setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>♻️ ごみ分別チャレンジ（${idx + 1} / ${ITEMS.length}）</span></div>
        <div class="mg-rule-note">※ これは<strong>「ナビのまち」の分別ルール</strong>だよ（実際に住んでいる地域によってルールがちがうこともあるよ！）</div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <div class="mg-recycle-item">${cur.name}</div>
          <p class="mg-q-prompt">どのごみ箱・回収区分に分けるといいかな？</p>
          <div class="mg-tool-grid">
            ${BINS.map((b) => `<button class="quiz-choice-btn" data-bin="${b.id}" type="button">${b.label}</button>`).join('')}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
        </div>
        ${charCommentHtml(charId, '正しく分別すると、たくさんの資源が新しいものへ生まれ変われるんだよ！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    modalEl.classList.remove('is-hidden');

    modalEl.querySelectorAll<HTMLButtonElement>('[data-bin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.bin === cur.bin) {
          cb.onPlaySuccess();
          idx++;
          feedback = '';
          if (idx >= ITEMS.length) {
            const detail = '空き缶・ペットボトル・古紙・生ごみ・トレイ・乾電池の6種類を「ナビのまち」のルールで正しく分別できたよ！';
            cb.onComplete('trash_sort', detail);
            renderCompletionView(modalEl, 'trash_sort', charId, detail, cb);
          } else {
            draw();
          }
        } else {
          cb.onPlayClick();
          feedback = `💡 ${cur.hint}`;
          draw();
        }
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 6. SAFE CROSSING & SCHOOL ROUTE ====================
function renderSafeCrossing(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const SCENES = [
    {
      title: '場面1：押しボタン信号が「青」に変わったよ！',
      choices: [
        { text: '✋ いったん止まって「みぎ・ひだり・みぎ」を確認し、車が止まってから渡る', ok: true, reason: '大せいかい！ 信号が青でも、曲がってくる車や自転車が止まったか確認しようね！' },
        { text: '🏃 青になった瞬間にダッシュで飛び出す', ok: false, reason: '止まりきれない車や曲がってくる自転車とぶつかる危険があるよ！' },
        { text: '👀 まっすぐ前だけを見て渡る', ok: false, reason: '左右から来る車や自転車に気づけるように、首を振ってしっかり確認しよう！' },
      ],
    },
    {
      title: '場面2：歩道のない細い道路を歩くとき、どこを歩くのが安全？',
      choices: [
        { text: '🚶 対向車が前からよく見える「右側のはし」を歩く', ok: true, reason: '大せいかい！ 歩行者は右側通行。前から来る車が見えるから安全に避けられるよ！' },
        { text: '🛣️ 道路のど真ん中を横に広がって歩く', ok: false, reason: '車が通る場所の真ん中を歩くととても危険！ 端を一列で歩こうね。' },
        { text: '🙈 後ろから来る車が見えない左側の車道寄り', ok: false, reason: '歩道がない道では、向かってくる車が見える右側のはしを歩くのがルールだよ！' },
      ],
    },
    {
      title: '場面3：見通しの悪い住宅街の曲がり角にきたよ！',
      choices: [
        { text: '🪞 一度立ち止まり、カーブミラーと自分の目で左右を確認する', ok: true, reason: '大せいかい！ 飛び出しを防ぐために、見通しの悪い角では必ず止まって確認しよう！' },
        { text: '💨 早く学校へ着きたいから止まらずに曲がる', ok: false, reason: '角の向こうから自転車や車が来ているかもしれないよ。かならず一度止まろう！' },
        { text: '🎧 まわりの音が聞こえない状態で歩く', ok: false, reason: '車の近づく音に気づけることも大切！ しっかり見て聞いて安全確認しよう！' },
      ],
    },
    {
      title: '場面4：大雨で川の水が増えてきたみたい…どう行動する？',
      choices: [
        { text: '🏫 川には近づかず、安全な高い場所や大人と決めた避難経路へ行く', ok: true, reason: '大せいかい！ 大雨の川は急に増水して危険。絶対に近づかず、安全なルートを選ぼう！' },
        { text: '🌊 どれくらい増えたか川のすぐそばまで見に行く', ok: false, reason: '足元がすべりやすく、急に水かさが増えるので絶対に近づいてはいけないよ！' },
        { text: '☔ 近いからといって増水した川のわきの細い道を通る', ok: false, reason: '近道よりも「安全な道」を選ぶことが命を守るいちばんの知恵だよ！' },
      ],
    },
  ];

  let idx = 0;
  let feedback = '';

  const draw = () => {
    const sc = SCENES[idx];
    const pct = Math.round((idx / SCENES.length) * 100);
    setModalHtml(modalEl, `
      <div class="modal-panel modal-discovery">
        <div class="discovery-banner is-new"><span>🚦 安全な通学路・道路の渡り方（${idx + 1} / ${SCENES.length}）</span></div>
        <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
        <div class="mg-checkout-card">
          <p class="mg-q-prompt">${sc.title}</p>
          <div class="quiz-choices">
            ${sc.choices
              .map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`)
              .join('')}
          </div>
          ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
        </div>
        ${charCommentHtml(charId, '近道よりも「安全」がいちばん大切！ 毎日の通学路を思い浮かべて考えてみよう！')}
        <div class="discovery-footer-actions">
          <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
        </div>
      </div>
    `);
    modalEl.classList.remove('is-hidden');

    modalEl.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = sc.choices[Number(btn.dataset.opt)];
        if (opt.ok) {
          cb.onPlaySuccess();
          idx++;
          feedback = '';
          if (idx >= SCENES.length) {
            const detail = '横断歩道・右側通行・曲がり角の確認・大雨の川辺の安全判断まで、安全な通学路の知恵をマスターしたよ！';
            cb.onComplete('safe_crossing', detail);
            renderCompletionView(modalEl, 'safe_crossing', charId, detail, cb);
          } else {
            draw();
          }
        } else {
          cb.onPlayClick();
          feedback = `⚠️ ${opt.reason} もういちど安全な行動を選んでみよう！`;
          draw();
        }
      });
    });
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 7. JOB EXPERIENCE: FIREFIGHTER (しょうぼうし体験) ====================
function renderJobFirefighter(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  interface GearItem {
    id: string;
    label: string;
    needed: boolean;
    hint: string;
  }
  const GEARS: GearItem[] = [
    { id: 'suit', label: '🧥 あつさに つよい 防火服', needed: true, hint: '火や あつい けむりから からだを まもる 大切な ふくだよ！' },
    { id: 'helmet', label: '⛑️ ほご ヘルメット', needed: true, hint: '上から ものが おちてきても あたまを まもれるよ！' },
    { id: 'hose', label: '🚿 ほうすい ホース', needed: true, hint: 'たくさんの 水を とおくまで とばして 火を けすよ！' },
    { id: 'extinguisher', label: '🧯 しょうかき', needed: true, hint: 'ちいさな 火を すぐに けす だいじな どうぐだよ！' },
    { id: 'sandals', label: '🩴 ビーチサンダル', needed: false, hint: 'ビーチサンダルだと ガラスや あつい ゆかで あしを けがしちゃうよ！' },
    { id: 'balloon', label: '🎈 おまつりの ふうせん', needed: false, hint: 'ふうせんは 火に よわくて すぐ われちゃう。しゅつどうには いらないね！' },
  ];

  const HAZARDS = [
    {
      place: 'おうちの だいどころ',
      scene: '🔥 コンロの すぐ よこに タオルや かみぶくろが 山づみに なっている！',
      choices: [
        { text: '🧹 コンロの まわりは すっきり かたづけて、もえる ものを とおくに おく', ok: true, reason: '大せいかい！ コンロの まわりに もえやすい ものを おかないのが「ひのようじん」の きほんだよ！' },
        { text: '🍳 そのまま 火を つけて お料理を つづける', ok: false, reason: '火が タオルや かみに うつると おおきな 火事に なる 危険が あるよ！' },
        { text: '🧻 タオルを コンロの うえに かぶせる', ok: false, reason: 'タオルが すぐ もえて とても あぶないよ！ はなれた ばしょへ かたづけよう！' },
      ],
    },
    {
      place: 'おうちの コンセント',
      scene: '⚡ テレビの うしろの コンセントに、ほこりが びっしり たまっている！',
      choices: [
        { text: '🔌 おとなの 人と プラグを ぬいて、かわいた ぬので ほこりを とる', ok: true, reason: '大せいかい！ たまった ほこりが 原因で 火が出る（トラッキング火災）のを ふせげるよ！' },
        { text: '💧 水を ばしゃっと かけて あらう', ok: false, reason: '電気の コンセントに 水を かけると 感電や 火事の もとに なって あぶないよ！' },
        { text: '🙈 みえない ふりをして そのままにする', ok: false, reason: 'ほこりを ためたままにすると 発火する ことが あるよ。みつけたら そうじしよう！' },
      ],
    },
    {
      place: 'がっこうの ろうか',
      scene: '🚪 ひじょうぐち（にげる ドア）の まえに おおきな にもつが おいてある！',
      choices: [
        { text: '📦 にもつを べつの あんぜんな ばしょに うごかし、とおりみちを ひろくする', ok: true, reason: '大せいかい！ いざというとき だれでも すぐ 避難できるように まえを あけておくんだよ！' },
        { text: '🪜 にもつの うえに のって あそぶ', ok: false, reason: 'つまずいたり おちたりして けがをするし、にげ道が ふさがれて 危険だよ！' },
        { text: '🔒 ひじょうぐちに かぎを かけて あかないようにする', ok: false, reason: 'ひじょうぐちは 火事や 地震のときに にげる 大切な 出口だよ！' },
      ],
    },
  ];

  const CALL_QUIZ = {
    place: 'まちの 119ばん・ひなん れんしゅう',
    scene: '📞「火事や きゅうきゅうの ときに しょうぼうしょを よぶ ばんごうは いくつかな？」',
    choices: [
      { text: '🚒 119ばん（おちついて ばしょと なにが おきたか つたえる）', ok: true, reason: 'バッチリ！ おとなの 人と 119ばんに かけたら、あわてず「お・は・し・も」で あんぜんな ばしょへ ひなんしよう！' },
      { text: '🚓 110ばん', ok: false, reason: '110ばんは けいさつ（こうばん）だよ！ 火事や きゅうきゅう車は「119ばん」をおぼえておこう！' },
      { text: '⏰ 117ばん', ok: false, reason: '117ばんは 時刻（いま 何時か）を おしえてくれる ばんごうだよ！ 火事は「119ばん」だね！' },
    ],
  };

  let stage: 'gear' | 'patrol' | 'call' = 'gear';
  const pickedGear = new Set<string>();
  let patrolIdx = 0;
  let feedback = 'しゅつどうに ひつような 4つの そうびを タップして えらぼう！';
  let isWarn = false;

  const draw = () => {
    if (stage === 'gear') {
      const pct = Math.min(25, Math.round((pickedGear.size / 4) * 25));
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ①：しゅつどう じゅんび！（ステップ 1 / 3）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <p class="mg-q-prompt">🚒 しょうぼうしゃで しゅつどう！ ひつような 4つの そうびを えらんでね：</p>
            <div class="mg-tool-grid">
              ${GEARS.map((g) => {
                const on = pickedGear.has(g.id);
                return `
                  <button class="quiz-choice-btn ${on ? 'is-correct' : ''}" data-gear="${g.id}" type="button">
                    ${on ? '✅ ' : '☐ '}${g.label}
                  </button>
                `;
              }).join('')}
            </div>
            <div class="${isWarn ? 'mg-warn-box' : 'mg-info-box'}">${feedback}</div>
          </div>
          ${charCommentHtml(charId, 'しょうぼうしさんの 大切な どうぐを かくにんして、まちの 安全を まもりに いこう！')}
          <div class="discovery-footer-actions">
            <button class="btn-primary-cta" id="btn-ff-go" type="button">🚒 そうびよし！ しゅつどうする</button>
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.classList.remove('is-hidden');

      modalEl.querySelectorAll<HTMLButtonElement>('[data-gear]').forEach((btn) => {
        btn.addEventListener('click', () => {
          cb.onPlayClick();
          const id = btn.dataset.gear!;
          if (pickedGear.has(id)) pickedGear.delete(id);
          else pickedGear.add(id);
          isWarn = false;
          feedback = `いま ${pickedGear.size}こ えらんでいるよ（ひつような そうびは 4つ！）`;
          draw();
        });
      });
      document.getElementById('btn-ff-go')?.addEventListener('click', () => {
        const wrongPicked = GEARS.find((g) => !g.needed && pickedGear.has(g.id));
        if (wrongPicked) {
          cb.onPlayClick();
          isWarn = true;
          feedback = `💡 ${wrongPicked.hint}`;
          draw();
          return;
        }
        const missing = GEARS.find((g) => g.needed && !pickedGear.has(g.id));
        if (missing) {
          cb.onPlayClick();
          isWarn = true;
          feedback = `💡 まだ たりない そうびが あるよ！「${missing.label}」も わすれずに えらぼう！`;
          draw();
          return;
        }
        cb.onPlaySuccess();
        stage = 'patrol';
        patrolIdx = 0;
        isWarn = false;
        feedback = '';
        draw();
      });
      document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
    } else if (stage === 'patrol') {
      const hz = HAZARDS[patrolIdx];
      const pct = 30 + Math.round((patrolIdx / HAZARDS.length) * 45);
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ②：ひのようじん パトロール（${patrolIdx + 1} / ${HAZARDS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📍 <strong>${hz.place}</strong><br>${hz.scene}</div>
            <p class="mg-q-prompt">あぶない ところを みつけた！ しょうぼうしとして どう なおす？</p>
            <div class="quiz-choices">
              ${hz.choices.map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`).join('')}
            </div>
            ${feedback ? `<div class="${isWarn ? 'mg-warn-box' : 'mg-info-box'}">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, '火事を ふせぐには、まいにちの 小さな「ひのようじん」チェックが いちばん 大切なんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.classList.remove('is-hidden');

      modalEl.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const opt = hz.choices[Number(btn.dataset.opt)];
          if (opt.ok) {
            cb.onPlaySuccess();
            patrolIdx++;
            feedback = '';
            isWarn = false;
            if (patrolIdx >= HAZARDS.length) {
              stage = 'call';
            }
            draw();
          } else {
            cb.onPlayClick();
            isWarn = true;
            feedback = `💡 ${opt.reason} もういちど えらんでみよう！`;
            draw();
          }
        });
      });
      document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
    } else {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>🧑‍🚒 しょうぼうし体験 ③：119ばんと ひなんの やくそく（さいご！）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:85%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">${CALL_QUIZ.scene}</div>
            <p class="mg-q-prompt">ただしい ばんごうと こうどうを えらぼう！</p>
            <div class="quiz-choices">
              ${CALL_QUIZ.choices.map((c, i) => `<button class="quiz-choice-btn" data-opt="${i}" type="button">${c.text}</button>`).join('')}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'あと すこしで しょうぼうし体験 クリア！ みんなを まもる やくそくを たしかめよう！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.classList.remove('is-hidden');

      modalEl.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const opt = CALL_QUIZ.choices[Number(btn.dataset.opt)];
          if (opt.ok) {
            cb.onPlaySuccess();
            const detail = '防火服やホースの そうびチェック、だいどころ・コンセント・非常口の「ひのようじん」点検、119ばんの やくそくまで しょうぼうしのお仕事を ばっちり 体験したよ！';
            cb.onComplete('job_firefighter', detail);
            renderCompletionView(modalEl, 'job_firefighter', charId, detail, cb);
          } else {
            cb.onPlayClick();
            feedback = `💡 ${opt.reason}`;
            draw();
          }
        });
      });
      document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
    }
  };

  draw();
}

// ==================== 8. JOB EXPERIENCE: POLICE OFFICER (おまわりさん体験) ====================
function renderJobPolice(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  let step: 1 | 2 | 3 | 4 = 1;
  let feedback = '';

  const MINI_MAP: { id: string; label: string; icon: string; isTarget?: boolean; isHere?: boolean }[] = [
    { id: 'forest', label: '森エリア', icon: '🌲' },
    { id: 'riverside', label: '川辺', icon: '🌉' },
    { id: 'library', label: '図書館', icon: '📚', isTarget: true },
    { id: 'park', label: '公園', icon: '🌷' },
    { id: 'plaza', label: '中央広場', icon: '⛲' },
    { id: 'school', label: '学校', icon: '🏫' },
    { id: 'residential', label: '住宅街（交番）', icon: '🏡', isHere: true },
    { id: 'shopping', label: '商店街', icon: '🥐' },
    { id: 'station', label: '駅前', icon: '🚉' },
  ];

  const draw = () => {
    const pct = (step - 1) * 25;
    if (step === 1) {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ①：おとしもの うけつけ（1 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🗣️「おまわりさん！ 公園の ブランコの よこで、<strong>『ほしマークの ついた きいろい ぼうし』</strong>を ひろったよ！」</div>
            <p class="mg-q-prompt">おとしもの ノートに 記録して、ただしい おとしものを さがそう！ どれかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🧢⭐ ほしマークの きいろい ぼうし（ひろった ばしょ：公園と メモする）</button>
              <button class="quiz-choice-btn" data-ans="wrong_item" type="button">🧣 あかい マフラー（おとしものと ちがう もの）</button>
              <button class="quiz-choice-btn" data-ans="wrong_memo" type="button">🧢⭐ ほしマークの きいろい ぼうし（どこで ひろったか メモせずに しまう）</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'ひろった もの・ばしょ・時間を きちんと メモすると、持ち主が さがしやすくなるよ！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = btn.dataset.ans;
          if (v === 'ok') {
            cb.onPlaySuccess();
            step = 2;
            feedback = '';
            draw();
          } else {
            cb.onPlayClick();
            feedback = v === 'wrong_item'
              ? '💡 とどけてくれた 人の おはなしを よく きいて、「ほしマークの きいろい ぼうし」を えらぼう！'
              : '💡「いつ・どこで ひろったか」を メモしておくと、さがしに きた 人に すぐ わたせるよ！';
            draw();
          }
        });
      });
    } else if (step === 2) {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ②：まいごの おともだちを たすけよう！（2 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🧒「うわーん、おかあさんと はぐれちゃった… おおきな <strong>噴水（ふんすい）と 時計台（とけいだい）</strong>の そばで まちあわせ してたの…」</div>
            <p class="mg-q-prompt">あんしんさせて おはなしを きいたよ！ おかあさんが 待っているのは どのエリアかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">⛲ 中央広場（噴水と 時計台が ある まちの まんなか！）</button>
              <button class="quiz-choice-btn" data-ans="forest" type="button">🌲 森エリア</button>
              <button class="quiz-choice-btn" data-ans="station" type="button">🚉 駅前エリア</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'はぐれてしまったときは、うごきまわらず 交番や おみせの ひとに たすけを よぶのが あんしんだよ！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.ans === 'ok') {
            cb.onPlaySuccess();
            step = 3;
            feedback = '';
            draw();
          } else {
            cb.onPlayClick();
            feedback = '💡「おおきな 噴水と 時計台」が あるのは まちの まんなかの エリアだよ！ もういちど さがしてみよう！';
            draw();
          }
        });
      });
    } else if (step === 3) {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ③：ちずを みて みちあんない！（3 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🧳「おまわりさん！ いま <strong>住宅街の 交番（ひだりした）</strong>に いるのですが、<strong>『図書館』</strong>は マップの どこですか？」</div>
            <p class="mg-q-prompt">ちずの なかから「📚 図書館」を タップして おしえてあげよう！</p>
            <div class="town-map-grid">
              ${MINI_MAP.map((cell) => `
                <button class="map-cell ${cell.isHere ? 'is-current' : ''}" data-map="${cell.id}" type="button" style="cursor:pointer; text-align:left; font-family:var(--font-ui);">
                  <div class="map-cell-top">
                    <span class="map-cell-name">${cell.icon} ${cell.label}</span>
                    ${cell.isHere ? '<span class="map-cell-here">いまここ</span>' : ''}
                  </div>
                </button>
              `).join('')}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, '交番の おまわりさんは、まちの ちずが あたまの なかに ぜんぶ はいっているんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.dataset.map;
          if (picked === 'library') {
            cb.onPlaySuccess();
            step = 4;
            feedback = '';
            draw();
          } else {
            cb.onPlayClick();
            const label = MINI_MAP.find((m) => m.id === picked)?.label ?? '';
            feedback = `💡 そこは「${label}」だよ！「📚 図書館」を マップから みつけて タップしてね！`;
            draw();
          }
        });
      });
    } else {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>👮 おまわりさん体験 ④：ゆうがたの あんぜん パトロール（4 / 4）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:75%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🌆 もうすぐ 夕方！ まちの パトロールで みんなに つたえたい 大切な ことは？</div>
            <p class="mg-q-prompt">おまわりさんの パトロールの ひとことを えらぼう！</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-ans="ok" type="button">🔦「くらくなったら 防犯灯の ある あかるい 道を とおって、はやめに おうちへ かえろうね！」</button>
              <button class="quiz-choice-btn" data-ans="w1" type="button">🌑「まっくらな ほそい みちの ほうが ワクワクするから おすすめだよ！」</button>
              <button class="quiz-choice-btn" data-ans="w2" type="button">🏃「カーブミラーは みないで はしって 帰って だいじょうぶ！」</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'さいごの ミッションだよ！ みんなが あんぜんに 帰れるように 声を かけよう！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.ans === 'ok') {
            cb.onPlaySuccess();
            const detail = 'おとしものの うけつけ・まいごの おたすけ・地図を つかった 道あんない・夕方の パトロールまで、おまわりさんのお仕事を りっぱに やりとげたよ！';
            cb.onComplete('job_police', detail);
            renderCompletionView(modalEl, 'job_police', charId, detail, cb);
          } else {
            cb.onPlayClick();
            feedback = '💡 あかるい 道と カーブミラーの かくにんが まちの 安全を まもる ポイントだよ！';
            draw();
          }
        });
      });
    }
    modalEl.classList.remove('is-hidden');
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

// ==================== 9. JOB EXPERIENCE: DELIVERY CARRIER (はいたつやさん体験) ====================
function renderJobDelivery(modalEl: HTMLElement, charId: CharacterId, cb: MinigameCallbacks): void {
  const PARCELS = [
    {
      name: '🐟 しんせんな おさかな（れいぞう）',
      bin: 'cool',
      hint: 'つめたい おさかなは いたみやすいよ！「❄️ クールびん」の つめたい かごへ いれよう！',
    },
    {
      name: '🍶 ガラスの びん（われもの 注意）',
      bin: 'fragile',
      hint: 'ガラスの びんは われたら 大変！「🫧 われもの注意（クッション かご）」で やさしく はこぼう！',
    },
    {
      name: '✉️ おばあちゃんへの おてがみ',
      bin: 'normal',
      hint: 'ふつうの おてがみや ハガキは「📮 ふつうびん（てがみ かご）」へ いれるよ！',
    },
    {
      name: '🍨 アイスクリーム（れいとう）',
      bin: 'cool',
      hint: 'とけちゃう前に！「❄️ クールびん（つめたい かご）」で しっかり ひやして とどけよう！',
    },
    {
      name: '🪴 おはなの うえきばち（うえむき 注意）',
      bin: 'fragile',
      hint: 'ひっくりかえらないように「🫧 われもの注意（クッション かご）」で ていねいに はこぼう！',
    },
  ];

  const BINS = [
    { id: 'normal', label: '📮 ふつうびん（てがみ かご）' },
    { id: 'cool', label: '❄️ クールびん（つめたい かご）' },
    { id: 'fragile', label: '🫧 われもの注意（クッション かご）' },
  ];

  let stage: 'sort' | 'address' | 'absent' = 'sort';
  let sortIdx = 0;
  let feedback = '';

  const draw = () => {
    if (stage === 'sort') {
      const p = PARCELS[sortIdx];
      const pct = Math.round((sortIdx / PARCELS.length) * 60);
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ①：にもつの しわけ（${sortIdx + 1} / ${PARCELS.length}）</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:${pct}%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">${p.name}</div>
            <p class="mg-q-prompt">この てがみ・にもつは どの かごに わけるのが 正しいかな？</p>
            <div class="quiz-choices">
              ${BINS.map((b) => `<button class="quiz-choice-btn" data-bin="${b.id}" type="button">${b.label}</button>`).join('')}
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'にもつの しゅるいに あわせて わけると、きずつけず おいしいまま とどけられるんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-bin]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.bin === p.bin) {
            cb.onPlaySuccess();
            sortIdx++;
            feedback = '';
            if (sortIdx >= PARCELS.length) {
              stage = 'address';
            }
            draw();
          } else {
            cb.onPlayClick();
            feedback = `💡 ${p.hint}`;
            draw();
          }
        });
      });
    } else if (stage === 'address') {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ②：おうちの ひょうさつ（表札）チェック！</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:72%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">📄 でんぴょう（おとどけさき）：<br><strong>「🏡 住宅街 2ばんち　さくら さま」</strong></div>
            <p class="mg-q-prompt">おうちを まちがえないように、表札と ばんちを しっかり みて とどけよう！</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-house="tanaka" type="button">🏠 表札「たなか」 ・ 住宅街 2ばんち</button>
              <button class="quiz-choice-btn" data-house="sakura_2" type="button">🏠 表札「さくら」 ・ 住宅街 2ばんち</button>
              <button class="quiz-choice-btn" data-house="sakura_5" type="button">🏠 表札「さくら」 ・ 住宅街 5ばんち</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'おなじ 苗字（みょうじ）のおうちも あるから、ばんちと 名前を 両方 たしかめるのが プロだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-house]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.dataset.house;
          if (picked === 'sakura_2') {
            cb.onPlaySuccess();
            stage = 'absent';
            feedback = '';
            draw();
          } else {
            cb.onPlayClick();
            feedback = picked === 'tanaka'
              ? '💡 ばんちは 2ばんち だけど、表札の おなまえが ちがうよ！ もういちど みてみよう！'
              : '💡 おなまえは「さくら」だけど、ばんちが「5ばんち」になっているよ！ 2ばんちを さがそう！';
            draw();
          }
        });
      });
    } else {
      setModalHtml(modalEl, `
        <div class="modal-panel modal-discovery">
          <div class="discovery-banner is-new"><span>📦 はいたつやさん体験 ③：おうちが るす（不在）のときは？</span></div>
          <div class="mg-progress-track"><div class="mg-progress-fill" style="width:90%"></div></div>
          <div class="mg-checkout-card">
            <div class="mg-recycle-item">🔔 ピンポーン… おうちの方が いま お出かけちゅう（不在）みたい！</div>
            <p class="mg-q-prompt">たいせつな 荷物を まもるため、はいたつやさんは どうするのが 正しいかな？</p>
            <div class="quiz-choices">
              <button class="quiz-choice-btn" data-act="ok" type="button">📝「ご不在連絡票」を ポストに いれて、もってかえる（または 宅配ボックスへ）</button>
              <button class="quiz-choice-btn" data-act="street" type="button">🛣️ どうろの まんなかに おきっぱなしにして かえる</button>
              <button class="quiz-choice-btn" data-act="trash" type="button">🗑️ ちかくの ごみばこに いれる</button>
            </div>
            ${feedback ? `<div class="mg-warn-box">${feedback}</div>` : ''}
          </div>
          ${charCommentHtml(charId, 'さいごの ステップ！ おるすの ときも あんしんして うけとれる しくみが あるんだね！')}
          <div class="discovery-footer-actions">
            <button class="btn-secondary-cta" id="btn-modal-close" type="button">とじる</button>
          </div>
        </div>
      `);
      modalEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.act === 'ok') {
            cb.onPlaySuccess();
            const detail = 'クールびん・われものの しわけから、表札と 住所の確認、不在のときの「ご不在連絡票」の ルールまで、はいたつやさんのお仕事を カンペキに 体験したよ！';
            cb.onComplete('job_delivery', detail);
            renderCompletionView(modalEl, 'job_delivery', charId, detail, cb);
          } else {
            cb.onPlayClick();
            feedback = '💡 外に おきっぱなしだと 雨に ぬれたり なくなったり するよ。「ご不在連絡票」を いれて もういちど とどけるのが ルールだよ！';
            draw();
          }
        });
      });
    }
    modalEl.classList.remove('is-hidden');
    document.getElementById('btn-modal-close')?.addEventListener('click', () => cb.onClose());
  };

  draw();
}

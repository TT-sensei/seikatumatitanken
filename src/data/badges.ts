import type { BadgeDef, DiscoveryCategory, DiscoveryDef, LearningDomain, MinigameId } from '../types';

export const CATEGORY_LABELS: Record<DiscoveryCategory, string> = {
  creatures: '生き物図鑑',
  plants: '植物図鑑',
  equipment: '町の設備',
  town: '町・おみせ',
  wonders: '生活の不思議',
};

export const CATEGORY_ICONS: Record<DiscoveryCategory, string> = {
  creatures: '🦋',
  plants: '🌷',
  equipment: '🚦',
  town: '🏘️',
  wonders: '🔍',
};

export const DOMAIN_ORDER: LearningDomain[] = [
  'self_life',
  'family_life',
  'food_life',
  'clothing_life',
  'housing_life',
  'community',
  'traffic_safety',
  'nature',
  'consumer_eco',
  'people',
];

export const DOMAIN_LABELS: Record<LearningDomain, string> = {
  self_life: '① 自分の生活',
  family_life: '② 家庭生活',
  food_life: '③ 食生活',
  clothing_life: '④ 衣生活',
  housing_life: '⑤ 住生活',
  community: '⑥ 地域・社会',
  traffic_safety: '⑦ 交通・安全',
  nature: '⑧ 自然・生き物',
  consumer_eco: '⑨ 消費・環境',
  people: '⑩ 人との関わり',
};

export const DOMAIN_ICONS: Record<LearningDomain, string> = {
  self_life: '⏰',
  family_life: '🏡',
  food_life: '🥗',
  clothing_life: '👕',
  housing_life: '🧹',
  community: '🏛️',
  traffic_safety: '🚦',
  nature: '🌿',
  consumer_eco: '♻️',
  people: '🤝',
};

export interface MinigameMeta {
  id: MinigameId;
  title: string;
  icon: string;
  kind?: 'life' | 'job';
  domain: LearningDomain;
  locationHint: string;
  summary: string;
  realLifeTip: string;
}

export const MINIGAME_LIST: MinigameMeta[] = [
  {
    id: 'job_firefighter',
    title: 'しょうぼうし体験！ まちの火の用心＆しゅつどう',
    icon: '🧑‍🚒',
    kind: 'job',
    domain: 'traffic_safety',
    locationHint: '駅前エリアの「まちの消防署」',
    summary: 'しょうぼうしの そうびを えらび、まちの「ひのようじん」チェックや 119ばんの やくそくを たいけんしよう！',
    realLifeTip: 'おうちでも コンロや コンセントの まわりが あんぜんか、おうちの 人と みまわってみよう！',
  },
  {
    id: 'job_police',
    title: 'おまわりさん体験！ おとしもの・まいご・みちあんない',
    icon: '👮',
    kind: 'job',
    domain: 'community',
    locationHint: '住宅街の「まちの交番」',
    summary: 'おとしものの うけつけや、まいごの おともだちの おたすけ、ちずを みた みちあんないに ちょうせん！',
    realLifeTip: 'まちで まよったり こまったりしたら、こうばんの おまわりさんや おみせの 人に すぐ たよろうね！',
  },
  {
    id: 'job_delivery',
    title: 'はいたつやさん体験！ てがみ・にもつの しわけ＆おとどけ',
    icon: '📦',
    kind: 'job',
    domain: 'community',
    locationHint: '商店街の「宅配トラック」・住宅街の「ポスト」',
    summary: 'クールびんや われものなどの しわけから、ひょうさつチェック、おるすのときの マナーまで おしごとたいけん！',
    realLifeTip: 'おうちに とどいた にもつや てがみは、じゅうしょや 宛名（あてな）を みるくふうも さがしてみよう！',
  },
  {
    id: 'mail_sorting',
    title: 'ゆうびんしわけ体験！ 郵便番号で おとどけしよう',
    icon: '📮',
    kind: 'job',
    domain: 'community',
    locationHint: '商店街の「ゆうびんしわけ所」',
    summary: 'ゆうびん番号（〒110・〒210・〒310・〒410）と きって・マークを みて、手紙や はがきを まちの ちいきごとに しわけよう！',
    realLifeTip: 'おうちにとどいた はがきや 封筒の ゆうびん番号が、どの まちを あらわしているか 見てみよう！',
  },
  {
    id: 'flower_bouquet',
    title: 'お花屋さん体験！ きせつの 花束づくり',
    icon: '💐',
    kind: 'job',
    domain: 'people',
    locationHint: '商店街の「お花屋さん」',
    summary: 'おきゃくさんの きもちや きせつに あわせて 3本のお花と リボンを えらび、すてきな 花束を つくろう！',
    realLifeTip: 'だれかに「ありがとう」や「げんきでね」の きもちを、お花や お手紙で つたえてみるのも すてきだね！',
  },
  {
    id: 'librarian_sort',
    title: '図書館の 司書さん体験！ 本のぶんるい＆せいとん',
    icon: '📚',
    kind: 'job',
    domain: 'community',
    locationHint: '図書館エリアの「司書さんカウンター」',
    summary: '返ってきた 本を ぶんるい番号（NDC）と テーマを みて ただしい 本だなへ もどし、本を まもる おしごとを 体験しよう！',
    realLifeTip: '図書館の 本の 背表紙に ついている「ぶんるいラベル」を みると、さがしたい 本が すぐ 見つかるよ！',
  },
  {
    id: 'supermarket',
    title: 'スーパーでお買い物',
    icon: '🛒',
    kind: 'life',
    domain: 'consumer_eco',
    locationHint: '商店街のスーパーマーケット',
    summary: '予算1,000円で 夕ごはんの 材料を えらび、食品ラベル・エコバッグ・おつり・リサイクルまで 体験！',
    realLifeTip: 'おうちの 人と いっしょに、スーパーで 食品ラベルや 値段を くらべてみよう！',
  },
  {
    id: 'cooking',
    title: '料理をつくろう（野菜スープ）',
    icon: '🍲',
    kind: 'life',
    domain: 'food_life',
    locationHint: '自分の家の「台所」',
    summary: '手洗い・食材洗い・安全な 道具えらび・盛り付け・かたづけまで、お料理の だんどりを 体験しよう！',
    realLifeTip: 'おうちでも、あんぜんに きをつけて 料理の お手伝いを してみよう！',
  },
  {
    id: 'cleaning',
    title: 'お部屋のお片付け・掃除',
    icon: '🧹',
    kind: 'life',
    domain: 'housing_life',
    locationHint: '自分の家の「掃除道具入れ」',
    summary: '場所や よごれに あった そうじどうぐを えらんで、みんなが きもちよく くららせる お部屋にしよう！',
    realLifeTip: 'じぶんの 机や リビングも、つかった 道具を もとの 場所に もどしてみよう！',
  },
  {
    id: 'morning_routine',
    title: '朝の準備ミッション',
    icon: '☀️',
    kind: 'life',
    domain: 'self_life',
    locationHint: '自分の家の「玄関の整理棚」',
    summary: '洗顔・着替え・朝ごはん・歯みがき・持ち物かくにんを じゅんばんよく すすめて 出発しよう！',
    realLifeTip: 'あしたの 朝も、じぶんで 時計を みながら 忘れ物が ないか チェックしてみよう！',
  },
  {
    id: 'trash_sort',
    title: 'ごみ分別チャレンジ',
    icon: '♻️',
    kind: 'life',
    domain: 'consumer_eco',
    locationHint: '住宅街の「ごみ収集車・分別看板」',
    summary: 'ナビのまちの 分別ルールに そって、資源ごみと 燃えるごみを 正しく わけてみよう！',
    realLifeTip: 'じぶんの すんでいる 地域の ごみ分別ルールも、おうちの 人と たしかめてみよう！',
  },
  {
    id: 'safe_crossing',
    title: '安全な通学路・道路の渡り方',
    icon: '🚦',
    kind: 'life',
    domain: 'traffic_safety',
    locationHint: '駅前の「横断歩道の押しボタン」',
    summary: '信号・歩道・曲がり角・大雨の 川辺など、まいにちの あんぜんを まもる 判断を 体験しよう！',
    realLifeTip: 'いつもの 通学路でも、止まって「みぎ・ひだり・みぎ」を わすれずにね！',
  },
  {
    id: 'bike_check',
    title: 'じてんしゃ安全点検（ブタハシャベル）',
    icon: '🚲',
    kind: 'life',
    domain: 'traffic_safety',
    locationHint: '駅前の「じてんしゃ屋さん」',
    summary: 'ブレーキ・タイヤ・ハンドル・しゃたい（チェーン）・ベルと ライトの 5か所を てんけんして 安全に 出発しよう！',
    realLifeTip: 'じてんしゃに のるまえは「ブタハシャベル」と ヘルメットを わすれずに チェックしよう！',
  },
];

export const MINIGAME_MAP: Record<MinigameId, MinigameMeta> = Object.fromEntries(
  MINIGAME_LIST.map((m) => [m.id, m]),
) as Record<MinigameId, MinigameMeta>;

export function getDiscoveryDomain(d: DiscoveryDef): LearningDomain {
  if (d.domain) return d.domain;
  if (d.category === 'creatures' || d.category === 'plants') return 'nature';
  if (d.category === 'equipment') {
    if (
      d.id.includes('traffic') ||
      d.id.includes('crosswalk') ||
      d.id.includes('fire') ||
      d.id.includes('hydrant') ||
      d.id.includes('guardrail') ||
      d.id.includes('mirror') ||
      d.id.includes('reflector') ||
      d.id.includes('stop') ||
      d.id.includes('evac') ||
      d.id.includes('bollard') ||
      d.id.includes('lamp') ||
      d.id.includes('ambulance') ||
      d.id.includes('patrol') ||
      d.id.includes('aed') ||
      d.id.includes('acoustic')
    ) {
      return 'traffic_safety';
    }
    if (d.id.includes('tactile') || d.id.includes('braille') || d.id.includes('ramp')) {
      return 'people';
    }
    return 'community';
  }
  if (d.id.includes('traffic') || d.id.includes('crosswalk') || d.id.includes('fire') || d.id.includes('police') || d.id.includes('evacuation') || d.id.includes('curve_mirror') || d.id.includes('security_lamp')) {
    return 'traffic_safety';
  }
  if (d.id.includes('recycling') || d.id.includes('garbage') || d.id.includes('vending')) {
    return 'consumer_eco';
  }
  if (d.id.includes('bakery') || d.id.includes('lunch') || d.id.includes('veggie')) {
    return 'food_life';
  }
  if (d.id.includes('tactile') || d.id.includes('peace_bell') || d.id.includes('park_etiquette')) {
    return 'people';
  }
  if (d.id.includes('handwash') || d.id.includes('height') || d.id.includes('eye_chart') || d.id.includes('infirmary')) {
    return 'self_life';
  }
  return 'community';
}

export const BADGES: BadgeDef[] = [
  {
    id: 'first_step',
    name: 'はじめての発見',
    description: '町や 学校・おうちの なかで さいしょの 発見を みつけた！',
    icon: '🌟',
    color: '#f5b041',
  },
  {
    id: 'creatures_master',
    name: '生き物博士',
    description: '生き物図鑑を すべて あつめた！',
    icon: '🦋',
    color: '#58b368',
  },
  {
    id: 'plants_master',
    name: '花と緑の友だち',
    description: '植物図鑑を すべて あつめた！',
    icon: '🌻',
    color: '#e67e22',
  },
  {
    id: 'equipment_master',
    name: '町の設備はかせ',
    description: '町の設備を 20こ 以上 みつけた！',
    icon: '🚦',
    color: '#0ea5e9',
  },
  {
    id: 'town_master',
    name: 'まちの名案内人',
    description: '町・おみせの 発見を 30こ 以上 あつめた！',
    icon: '🏘️',
    color: '#5dade2',
  },
  {
    id: 'wonders_master',
    name: 'ふしぎ探求者',
    description: '生活の不思議を 20こ 以上 あつめた！',
    icon: '🔭',
    color: '#9b59b6',
  },
  {
    id: 'school_explorer',
    name: '学校探検マスター',
    description: '学校の中モードで 10こ 以上 発見した！',
    icon: '🎒',
    color: '#e07a24',
  },
  {
    id: 'home_explorer',
    name: 'おうち生活マスター',
    description: '自分の家モードで 10こ 以上 発見した！',
    icon: '🏡',
    color: '#e06470',
  },
  {
    id: 'supermarket_pro',
    name: 'お買い物名人',
    description: 'スーパーで お買い物体験を クリアした！',
    icon: '🛒',
    color: '#16a34a',
  },
  {
    id: 'life_experience_master',
    name: 'くらし体験マスター',
    description: '体験ミニゲームを 3つ 以上 クリアした！',
    icon: '🎮',
    color: '#0284c7',
  },
  {
    id: 'job_experience_master',
    name: 'おしごと体験マスター',
    description: 'しょうぼうし・おまわりさん・はいたつやさんの 3つの お仕事を クリアした！',
    icon: '🧑‍🚒',
    color: '#dc2626',
  },
  {
    id: 'all_areas',
    name: 'まちの探検家',
    description: '町の 9エリア＋学校の中＋自分の家 すべてを あるいた！',
    icon: '🧭',
    color: '#2e86c1',
  },
  {
    id: 'all_friends',
    name: 'みんなとおともだち',
    description: 'なかまの ナビたちと はなした（5人 以上）',
    icon: '💬',
    color: '#ec7063',
  },
  {
    id: 'quiz_master',
    name: '生活の知恵名人',
    description: '生活クイズを 5もん 以上 クリアした！',
    icon: '💡',
    color: '#f39c12',
  },
  {
    id: 'explorer_200',
    name: 'まちの大博士（200発見）',
    description: '町・学校・おうちで 200こ 以上の 発見を あつめた！',
    icon: '🏆',
    color: '#d97706',
  },
  {
    id: 'mission_first',
    name: 'ミッション初クリア',
    description: 'きょうのミッションを はじめて クリアした！',
    icon: '🎯',
    color: '#2563eb',
  },
  {
    id: 'mission_master',
    name: 'ミッション名人',
    description: 'きょうのミッションを 10こ 以上 クリアした！',
    icon: '🎖️',
    color: '#ea580c',
  },
  {
    id: 'sketch_artist',
    name: 'かんさつ日記めいじん',
    description: 'いきもの・しぜん かんさつ日記（スケッチ）を 3つ 以上 かいた！',
    icon: '🎨',
    color: '#16a34a',
  },
  {
    id: 'complete_town',
    name: 'まち探検コンプリート',
    description: 'すべての 発見を たっせいした！',
    icon: '👑',
    color: '#d4ac0d',
  },
];

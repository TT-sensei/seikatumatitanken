import type {
  AreaId,
  CharacterId,
  DiscoveryDef,
  MinigameId,
  MissionCategory,
  MissionDef,
  MissionStepDef,
  SaveData,
  SeasonKind,
  TimePeriod,
  WeatherKind,
} from '../types';
import { getDiscoveryDomain } from './badges';
import { DISCOVERY_MAP } from './discoveries';

export const MISSION_CATEGORY_META: Record<
  MissionCategory,
  { label: string; icon: string; color: string; bgColor: string }
> = {
  safety: { label: 'こうつう・あんぜん', icon: '🚦', color: '#b45309', bgColor: '#fef3c7' },
  nature: { label: 'しぜん・いきもの', icon: '🦋', color: '#15803d', bgColor: '#dcfce7' },
  life: { label: 'くらし・かていか', icon: '🏡', color: '#be185d', bgColor: '#fce7f3' },
  shop_job: { label: 'おみせ・おしごと', icon: '🛒', color: '#1d4ed8', bgColor: '#dbeafe' },
  town_public: { label: 'まちのしくみ', icon: '🏛️', color: '#7e22ce', bgColor: '#f3e8ff' },
  navi_wonders: { label: 'ナビ・ふしぎ', icon: '🔭', color: '#0f766e', bgColor: '#ccfbf1' },
};

export const MISSION_CATEGORY_ORDER: MissionCategory[] = [
  'safety',
  'nature',
  'life',
  'shop_job',
  'town_public',
  'navi_wonders',
];

export const MISSIONS: MissionDef[] = [
  // ==================== 1. 交通安全・まちの安全 (5) ====================
  {
    id: 'mission_safety_crosswalk',
    title: '「みぎ・ひだり・みぎ」あんぜんわたり',
    icon: '🚦',
    category: 'safety',
    difficulty: 1,
    subjectLabel: 'あんぜん・生活科',
    description: 'おうだんほどうの わたりかたを しらべて、駅前で あんぜん通学路チャレンジを クリアしよう！',
    recommendedArea: 'station',
    rewardCoins: 80,
    clearMessage: '止まって「みぎ・ひだり・みぎ」の やくそく、バッチリ 身についたね！',
    steps: [
      {
        id: 'step_crosswalk_disc',
        label: '横断歩道の 押しボタン か 道路のわたりかたを しらべる',
        hint: '駅前エリアの おうだんほどう 近くを みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_crosswalk_button', 'crosswalk_safety'] },
      },
      {
        id: 'step_crosswalk_mg',
        label: '「安全な通学路」ミニゲームを クリアする',
        hint: '駅前の こうつうあんぜんのかかりいんさん に 話しかけてね！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['safe_crossing'] },
      },
    ],
  },
  {
    id: 'mission_safety_signs',
    title: '道路の ３つの あんぜんマーク',
    icon: '🛑',
    category: 'safety',
    difficulty: 2,
    subjectLabel: '社会科・あんぜん',
    description: 'まちを あんぜんに あるくための 信号機・カーブミラー・道路標識の ３つを みつけて しらべよう！',
    recommendedArea: 'residential',
    rewardCoins: 100,
    clearMessage: 'まちの あちこちに、みんなを まもる あんぜんの くふうが たくさん あるんだね！',
    steps: [
      {
        id: 'step_signal',
        label: '「信号機の色のひみつ」を しらべる',
        hint: '駅前エリアや 商店街の こうさてん 近くを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['traffic_signal'] },
      },
      {
        id: 'step_mirror',
        label: '「まちかどのカーブミラー」を しらべる',
        hint: '住宅街の まがりかどに ある 丸い かがみだよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['curve_mirror'] },
      },
      {
        id: 'step_stop_sign',
        label: '「『止まれ』などの 道路標識」を しらべる',
        hint: '交差点の ちかくの 赤い さんかくの ひょうしきを さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['equip_road_sign_stop', 'equip_stop_line'] },
      },
    ],
  },
  {
    id: 'mission_safety_night',
    title: 'よる道と ぼうはんの まもり',
    icon: '💡',
    category: 'safety',
    difficulty: 2,
    subjectLabel: 'あんぜん教育',
    description: 'ゆうがた や よるに なると はたらく まちの あかり・ぼうはん灯・反射材を しらべよう！',
    recommendedArea: 'plaza',
    rewardCoins: 90,
    clearMessage: 'くらい 道でも あんしんして かえれる くふうが わかったね！',
    steps: [
      {
        id: 'step_night_env',
        label: 'じかんを「ゆうがた」か「よる」に 切りかえる',
        hint: 'がめん左上の じかんバッジを おしてみよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', timePeriod: 'evening' },
      },
      {
        id: 'step_night_lamp',
        label: '「まちの防犯灯」か「夜の安全をまもる街灯」を しらべる',
        hint: '中央広場や 住宅街の みちぞいの あかりを しらべてね！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['plaza_security_lamp', 'town_street_light'] },
      },
      {
        id: 'step_night_reflector',
        label: '「夜に 光る 道路の 反射材」を しらべる',
        hint: '住宅街や 駅前の 道路わきを よく みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['equip_road_reflector'] },
      },
    ],
  },
  {
    id: 'mission_safety_disaster',
    title: 'いざというときの 防災・ひなん',
    icon: '🧑‍🚒',
    category: 'safety',
    difficulty: 3,
    subjectLabel: 'あんぜん・社会科',
    description: '消火栓・避難場所・消防署の 3ステップで、まちの 防災の しくみを まなぼう！',
    recommendedArea: 'station',
    rewardCoins: 130,
    clearMessage: '火の用心と ひなん場所のかくにん、とても だいじな 学びだったね！',
    steps: [
      {
        id: 'step_hydrant',
        label: '「赤い消火栓」か「廊下の消火器」を しらべる',
        hint: '住宅街の あかい 消火栓か、学校の なかの 消火器だよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['fire_hydrant', 'school_fire_extinguisher', 'town_home_extinguisher', 'equip_hydrant_sign'] },
      },
      {
        id: 'step_evac',
        label: '「防災掲示板と避難場所」か「避難場所標識」を しらべる',
        hint: '中央広場や 公園・学校の 近くの 看板を さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_disaster_board', 'equip_evac_sign', 'school_evacuation_map'] },
      },
      {
        id: 'step_firefighter',
        label: '「しょうぼうし体験」を クリアする',
        hint: '駅前エリアの しょうぼうしょ に いる しょうぼうしさんに 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['job_firefighter'] },
      },
    ],
  },
  {
    id: 'mission_safety_bike',
    title: 'じてんしゃ「ブタハシャベル」点検',
    icon: '🚲',
    category: 'safety',
    difficulty: 2,
    subjectLabel: 'あんぜん・体育/生活',
    description: 'じてんしゃの 安全点検「ブタハシャベル」を おぼえて、駅前で 点検に ちょうせんしよう！',
    recommendedArea: 'station',
    rewardCoins: 95,
    clearMessage: 'ブレーキ・タイヤ・ハンドル・しゃたい・ベルとライト！ のるまえに チェックしようね！',
    steps: [
      {
        id: 'step_bikeshop',
        label: '「駅前の じてんしゃ屋さん」か「駐輪場」を しらべる',
        hint: '駅前エリアの ひがしがわを あるいてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['shop_bikeshop', 'station_bicycle_rack'] },
      },
      {
        id: 'step_bike_mg',
        label: '「じてんしゃ安全点検」ミニゲームを クリアする',
        hint: 'じてんしゃやさんの おじさんに 話しかけてね！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['bike_check'] },
      },
    ],
  },

  // ==================== 2. 自然・季節・生き物 (5) ====================
  {
    id: 'mission_nature_park',
    title: '公園の いきもの かんさつたい',
    icon: '🦋',
    category: 'nature',
    difficulty: 1,
    subjectLabel: '生活科・理科',
    description: '公園エリアで ちがう 生きものを 2つ みつけて、ひとつ「かんさつ日記」に スケッチしよう！',
    recommendedArea: 'park',
    rewardCoins: 90,
    clearMessage: '生きものの ようすを よく みて スケッチできたね！ 立派な かんさつたいだ！',
    steps: [
      {
        id: 'step_park_creatures',
        label: '公園エリアで 生きものを 2しゅるい しらべる',
        hint: 'チョウ・カルガモ・ダンゴムシ・アリなどを さがしてみてね！',
        targetCount: 2,
        matcher: { kind: 'discover', area: 'park', category: 'creatures' },
      },
      {
        id: 'step_park_sketch',
        label: '生きもの か 植物を「かんさつ日記」に 1つ かく',
        hint: 'みつけた 生きものの がめん や 右上の「🎨 かんさつ」から かけるよ！',
        targetCount: 1,
        matcher: { kind: 'observation' },
      },
    ],
  },
  {
    id: 'mission_nature_spring',
    title: 'はるの お花と ちょうちょを さがそう',
    icon: '🌸',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '生活科・理科',
    description: 'きせつを「はる」にして、はるに げんきに さく 植物や ちょうちょを かんさつしよう！',
    recommendedArea: 'park',
    rewardCoins: 95,
    clearMessage: 'はるの しぜんは あたたかくて カラフルだね！',
    steps: [
      {
        id: 'step_spring_env',
        label: 'きせつを「はる 🌸」に する',
        hint: 'がめん左上の きせつバッジを おしてね！',
        targetCount: 1,
        matcher: { kind: 'set_env', season: 'spring' },
      },
      {
        id: 'step_spring_plant',
        label: '「タンポポと綿毛」「つくし」「サクラの木」の どれかを しらべる',
        hint: '公園・川辺・学校エリアを あるいてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['park_dandelion', 'nature_tsukushi', 'school_sakura', 'tulip_bed'] },
      },
      {
        id: 'step_spring_butterfly',
        label: '「モンシロチョウ」か「ミツバチ」を しらべる',
        hint: '公園や 学校の花壇の まわりを みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['monarch_butterfly', 'school_honeybee'] },
      },
    ],
  },
  {
    id: 'mission_nature_rain',
    title: 'あめの 日の しぜんと 水の ふしぎ',
    icon: '☔',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '理科・生活科',
    description: 'てんきを「アメ」に 変えて、あめの日に あらわれる 発見と 雨水の ゆくえを しらべよう！',
    recommendedArea: 'riverside',
    rewardCoins: 100,
    clearMessage: '雨の日だからこそ みつかる 自然や まちの くふうが いっぱい あるんだね！',
    steps: [
      {
        id: 'step_rain_env',
        label: 'てんきを「アメ ☔」に する',
        hint: 'がめん左上の てんきバッジを おしてね！',
        targetCount: 1,
        matcher: { kind: 'set_env', weather: 'rainy' },
      },
      {
        id: 'step_rain_discovery',
        label: '雨の日ならではの 発見（アマガエル・水たまり・虹・アジサイ・ミミズ）を 1つ しらべる',
        hint: '川辺・中央広場・住宅街を あるいてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['river_frog', 'wonders_puddle', 'wonders_rainbow', 'potted_hydrangea', 'nature_earthworm', 'plaza_fountain'] },
      },
      {
        id: 'step_rain_drain',
        label: '「雨水ます」か「雨水タンク」か「側溝」を しらべる',
        hint: '道路の はしや 学校の 校庭を みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_rain_drain', 'equip_rainwater_tank', 'equip_gutter', 'equip_storm_grate'] },
      },
    ],
  },
  {
    id: 'mission_nature_forest',
    title: '森の いのちの めぐり調査',
    icon: '🌲',
    category: 'nature',
    difficulty: 3,
    subjectLabel: '理科・環境',
    description: '森エリアの 生きものや 植物を 3つ しらべて、クイズと スケッチにも ちょうせんしよう！',
    recommendedArea: 'forest',
    rewardCoins: 130,
    clearMessage: '木や きのこ、虫、鳥が みんなで 森の いのちを つないでいるんだね！',
    steps: [
      {
        id: 'step_forest_3',
        label: '森エリアで 発見を 3つ しらべる',
        hint: 'まちの 北西にある 森エリアを じっくり あるこう！',
        targetCount: 3,
        matcher: { kind: 'discover', area: 'forest' },
      },
      {
        id: 'step_forest_quiz',
        label: '自然や 生きものの 生活クイズに 1もん 正解する',
        hint: 'しらべた 画面の「💡 生活クイズに ちょうせん！」から 解けるよ！',
        targetCount: 1,
        matcher: { kind: 'quiz', domain: 'nature' },
      },
      {
        id: 'step_forest_obs',
        label: '森や 自然の ようすを「かんさつ日記」に 1つ かく',
        hint: '見つけた 植物や 生きものの 画面から かんさつ日記を ひらこう！',
        targetCount: 1,
        matcher: { kind: 'observation' },
      },
    ],
  },
  {
    id: 'mission_nature_autumn_winter',
    title: 'あき・ふゆの 季節を みつけよう',
    icon: '🍁',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '生活科・季節',
    description: 'きせつを「あき」か「ふゆ」に して、その季節に ぴったりの 自然の 発見を 2つ みつけよう！',
    recommendedArea: 'forest',
    rewardCoins: 95,
    clearMessage: 'きせつを かえると、まちの けしきも 見つかるものも かわって おもしろいね！',
    steps: [
      {
        id: 'step_aw_env',
        label: 'きせつを「あき 🍁」か「ふゆ ❄️」に 切りかえる',
        hint: 'がめん左上の きせつバッジを タップしてね！',
        targetCount: 1,
        matcher: { kind: 'set_env', season: 'autumn' },
      },
      {
        id: 'step_aw_items',
        label: 'どんぐり・マツぼっくり・モミジ・落ち葉・柿・霜の どれかを 2つ しらべる',
        hint: '森・公園・住宅街を さがしてみよう！（ふゆの 朝は「霜の結晶」も！）',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: [
            'acorn_oak',
            'forest_pinecone',
            'forest_maple',
            'town_park_fallen_leaves',
            'residential_persimmon',
            'wonders_frost',
            'courtyard_ginkgo',
            'river_cosmos',
          ],
        },
      },
    ],
  },

  // ==================== 3. くらし・家庭科 (5) ====================
  {
    id: 'mission_life_morning',
    title: 'げんきな 朝の じゅんび名人',
    icon: '☀️',
    category: 'life',
    difficulty: 1,
    subjectLabel: '家庭科・生活習慣',
    description: '住宅街の あかい屋根の「自分の家」に はいって、朝の 準備を じゅんばんよく しよう！',
    recommendedArea: 'home_inside',
    rewardCoins: 85,
    clearMessage: '早起き・朝ごはん・歯みがき・持ち物チェック！ まいにち 元気に 出発だね！',
    steps: [
      {
        id: 'step_home_morning_disc',
        label: '自分の家で「玄関の整理棚」か「洗面所と手洗い」を しらべる',
        hint: '住宅街の あかい家から なかに はいってね！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_shoe_shelf', 'home_washbasin', 'home_genkan', 'home_calendar_alarm'] },
      },
      {
        id: 'step_morning_mg',
        label: '「朝の準備ミッション」を クリアする',
        hint: '玄関の整理棚（または図鑑のくらし体験）から 遊べるよ！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['morning_routine'] },
      },
    ],
  },
  {
    id: 'mission_life_cooking',
    title: 'あんぜん・おいしい お料理チャレンジ',
    icon: '🍲',
    category: 'life',
    difficulty: 2,
    subjectLabel: '家庭科・食生活',
    description: 'おうちの 台所や 冷蔵庫の ひみつを しらべて、野菜スープづくりに ちょうせんしよう！',
    recommendedArea: 'home_inside',
    rewardCoins: 100,
    clearMessage: '手洗い・道具の あんぜん・かたづけまで ばっちり！ おいしい スープが できたね！',
    steps: [
      {
        id: 'step_kitchen_disc',
        label: '自分の家で「台所」か「冷蔵庫」か「計量カップ」を しらべる',
        hint: '自分の家の 台所コーナーを しらべてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_kitchen', 'home_fridge', 'home_measuring_cup', 'home_food_container'] },
      },
      {
        id: 'step_cooking_mg',
        label: '「料理をつくろう（野菜スープ）」を クリアする',
        hint: '台所を しらべて「体験！」ボタンを おそう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['cooking'] },
      },
    ],
  },
  {
    id: 'mission_life_clean_eco',
    title: 'おうちピッカピカ＆エコ生活',
    icon: '🧹',
    category: 'life',
    difficulty: 3,
    subjectLabel: '家庭科・環境教育',
    description: 'お片付け・節電や節水・ごみ分別の 3つを こなして、エコで きれいな くらしを 体験しよう！',
    recommendedArea: 'home_inside',
    rewardCoins: 130,
    clearMessage: 'おうちも まちも ピッカピカ！ 電気や 水、しげんを たいせつに できたね！',
    steps: [
      {
        id: 'step_cleaning_mg',
        label: '「お部屋のお片付け・掃除」を クリアする',
        hint: '自分の家の 掃除道具入れ（または図鑑のくらし体験）から 遊べるよ！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['cleaning'] },
      },
      {
        id: 'step_eco_disc',
        label: '「照明スイッチと節電」か「流し台と水の節約」か「お風呂と節水」を しらべる',
        hint: '自分の家の なかを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_light_switch', 'home_sink', 'home_bath', 'home_window'] },
      },
      {
        id: 'step_trash_mg',
        label: '「ごみ分別チャレンジ」を クリアする',
        hint: '住宅街の せいそうのかかりいんさんに 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['trash_sort'] },
      },
    ],
  },
  {
    id: 'mission_life_health',
    title: 'けんこうと からだの チェック',
    icon: '🩺',
    category: 'life',
    difficulty: 2,
    subjectLabel: '保健・家庭科',
    description: 'おうちの 体温計や 学校の 保健室を めぐって、じぶんの けんこうを まもる 道具を しらべよう！',
    recommendedArea: 'school_inside',
    rewardCoins: 95,
    clearMessage: 'たいちょう管理と 手洗い・うがい、まいにち つづけて 元気に すごそう！',
    steps: [
      {
        id: 'step_home_health',
        label: '「体温計」か「洗面所」か「寝室と睡眠」を しらべる',
        hint: '自分の家の なかで しらべられるよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_thermometer', 'home_washbasin', 'home_bedroom'] },
      },
      {
        id: 'step_school_health',
        label: '学校の中の 保健室で「身長計と体重計」か「視力検査表」を しらべる',
        hint: '学校の いりぐちから 校舎の なかへ はいって 右下へ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['school_height_scale', 'school_eye_chart', 'school_handwash_sink'] },
      },
    ],
  },
  {
    id: 'mission_life_home_safety',
    title: 'おうちの 電気・道具の あんぜん',
    icon: '🔌',
    category: 'life',
    difficulty: 2,
    subjectLabel: '家庭科・理科',
    description: 'おうちの コンセントや 乾電池の ひみつを しらべて、くらしの クイズに 正解しよう！',
    recommendedArea: 'home_inside',
    rewardCoins: 95,
    clearMessage: '電気や 道具を 正しく つかうと、あんぜんで とても べんりだね！',
    steps: [
      {
        id: 'step_outlet',
        label: '「コンセントと電気の安全」か「懐中電灯と乾電池」を しらべる',
        hint: '自分の家の リビングなどを しらべてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_outlet', 'home_flashlight_battery', 'home_thermos'] },
      },
      {
        id: 'step_home_quiz',
        label: 'おうち（自分の家）に関する 生活クイズに 1もん 正解する',
        hint: 'おうちの なかの 発見の 画面から クイズに ちょうせんしよう！',
        targetCount: 1,
        matcher: { kind: 'quiz', area: 'home_inside' },
      },
    ],
  },

  // ==================== 4. お店・お買い物・おしごと (5) ====================
  {
    id: 'mission_shop_super',
    title: '予算1,000円！ スーパーで お買い物',
    icon: '🛒',
    category: 'shop_job',
    difficulty: 2,
    subjectLabel: '家庭科・算数/消費',
    description: '食品ラベルや 値段の くらべ方を しらべて、スーパーで 予算内の お買い物に ちょうせんしよう！',
    recommendedArea: 'shopping',
    rewardCoins: 110,
    clearMessage: 'さんち・きげん・エコバッグ・おつりの 計算まで かんぺき！ お買い物名人だね！',
    steps: [
      {
        id: 'step_super_label',
        label: '「食品表示ラベル」か「値札と内容量」か「エコバッグ」を しらべる',
        hint: '商店街の 東側にある スーパーの まわりを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['super_food_label', 'super_price_tag', 'super_ecobag', 'super_building'] },
      },
      {
        id: 'step_super_mg',
        label: '「スーパーでお買い物」ミニゲームを クリアする',
        hint: 'スーパーの てんいんさんに 話しかけて スタートしよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['supermarket'] },
      },
    ],
  },
  {
    id: 'mission_shop_bakery_veggie',
    title: '商店街の おいしい めぐり',
    icon: '🥐',
    category: 'shop_job',
    difficulty: 1,
    subjectLabel: '生活科・地域社会',
    description: '商店街で おいしい パンを 買って、八百屋さんや お店の人と つながりを かんじよう！',
    recommendedArea: 'shopping',
    rewardCoins: 85,
    clearMessage: '商店街の お店どうしが たすけあって、おいしい 食卓を とどけてくれているんだね！',
    steps: [
      {
        id: 'step_buy_bread',
        label: 'パン屋さんで パンを 1つ 買う',
        hint: '商店街の パンやさんの てんいんさんに 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'buy_bread' },
      },
      {
        id: 'step_shop_discover',
        label: '「八百屋さんの旬やさい」か「和菓子屋さん」か「おべんとう屋さん」を しらべる',
        hint: '商店街の いろんな おみせを みてまわろう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['greengrocer_veggies', 'shop_wagashi', 'shop_bento', 'bakery_display'] },
      },
    ],
  },
  {
    id: 'mission_job_town_heroes',
    title: 'まちを まもる・つなぐ お仕事たいけん',
    icon: '👮',
    category: 'shop_job',
    difficulty: 3,
    subjectLabel: '社会科・キャリア',
    description: 'おまわりさん と はいたつやさん（または ゆうびんしわけ）の お仕事を たいけんしよう！',
    recommendedArea: 'residential',
    rewardCoins: 140,
    clearMessage: 'まちには みんなの くらしを まもったり つないだりする お仕事が いっぱいだね！',
    steps: [
      {
        id: 'step_job_police',
        label: '「おまわりさん体験」を クリアする',
        hint: '住宅街の こうばんに いる おまわりさんに 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['job_police'] },
      },
      {
        id: 'step_job_delivery',
        label: '「はいたつやさん体験」か「ゆうびんしわけ体験」を クリアする',
        hint: '商店街の 宅配トラック か 郵便しわけ所の かかりいんさんに 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['job_delivery', 'mail_sorting'] },
      },
    ],
  },
  {
    id: 'mission_job_flower_gift',
    title: 'ありがとうを 届ける 花束づくり',
    icon: '💐',
    category: 'shop_job',
    difficulty: 2,
    subjectLabel: '生活科・人との関わり',
    description: '商店街の お花屋さんを しらべて、おくる あいてを おもいながら 花束をつくろう！',
    recommendedArea: 'shopping',
    rewardCoins: 95,
    clearMessage: 'きもちを こめた すてきな 花束！ だれかに ありがとうを つたえたくなるね♪',
    steps: [
      {
        id: 'step_florist_disc',
        label: '「商店街の お花屋さん」を しらべる',
        hint: '商店街の みなみがわに ある お花屋さんを さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['shop_florist'] },
      },
      {
        id: 'step_florist_mg',
        label: '「お花屋さん体験（花束づくり）」を クリアする',
        hint: 'お花屋さんの おねえさんに 話しかけてね！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['flower_bouquet'] },
      },
    ],
  },
  {
    id: 'mission_job_librarian',
    title: '図書館の 司書さんに なろう',
    icon: '📚',
    category: 'shop_job',
    difficulty: 2,
    subjectLabel: '国語・社会科',
    description: '図書館エリアの 本の しくみを しらべて、本の ぶんるいと せいとんに ちょうせんしよう！',
    recommendedArea: 'library',
    rewardCoins: 100,
    clearMessage: '本の ばんごうの ひみつが わかったね！ これからは 読みたい本が すぐ 見つかるよ！',
    steps: [
      {
        id: 'step_lib_disc',
        label: '図書館エリアで 発見を 2つ しらべる',
        hint: '北東の 図書館エリアで えほんコーナー・返却ポスト・司書カウンターなどを さがそう！',
        targetCount: 2,
        matcher: { kind: 'discover', area: 'library' },
      },
      {
        id: 'step_lib_mg',
        label: '「図書館の 司書さん体験」を クリアする',
        hint: '図書館の 司書スタッフさんに 話しかけて スタートしよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['librarian_sort'] },
      },
    ],
  },

  // ==================== 5. まちのしくみ・公共施設 (5) ====================
  {
    id: 'mission_town_infra',
    title: 'くらしを ささえる 電気と水',
    icon: '⚡',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '社会科・生活科',
    description: 'じめんの したや 空の 上から 毎日のおうちに 電気と水が とどく しくみを しらべよう！',
    recommendedArea: 'residential',
    rewardCoins: 100,
    clearMessage: 'みえない ところでも、まちの せつびが くらしを しっかり ささえているんだね！',
    steps: [
      {
        id: 'step_manhole',
        label: '「道路のマンホールと下水道」を しらべる',
        hint: '住宅街や 商店街の 道路の まるい ふたを さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_manhole'] },
      },
      {
        id: 'step_elec_water',
        label: '「電柱と電気」か「変圧器」か「水道メーター」を しらべる',
        hint: '住宅街や 中央広場を よく みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_utility_pole', 'equip_transformer', 'equip_water_meter'] },
      },
    ],
  },
  {
    id: 'mission_town_barrierfree',
    title: 'だれにも やさしい バリアフリー',
    icon: '♿',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '道徳・社会科',
    description: 'みんなが あんしんして くららせる「バリアフリー」の くふうを まちで 2つ みつけよう！',
    recommendedArea: 'station',
    rewardCoins: 105,
    clearMessage: 'みんなが つかいやすい くふうを しると、人への やさしさも どんどん ひろがるね！',
    steps: [
      {
        id: 'step_tactile',
        label: '「点字ブロック」か「点字案内板」を しらべる',
        hint: '駅前エリアの ほどうや 駅の ホームを みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['tactile_paving', 'town_braille_guide'] },
      },
      {
        id: 'step_ramp_sound',
        label: '「車いす用スロープ」か「音響式信号機」か「みんなが使いやすい公衆トイレ」を しらべる',
        hint: '駅前・公園・図書館の ちかくを さがしてみてね！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_wheelchair_ramp', 'equip_acoustic_signal', 'town_public_restroom'] },
      },
    ],
  },
  {
    id: 'mission_town_station',
    title: 'まちの げんかんぐち・駅を 調査！',
    icon: '🚉',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '社会科・生活科',
    description: '電車・バス・時刻表など 駅前エリアの しくみを 調査して、駅員さんに 話を きこう！',
    recommendedArea: 'station',
    rewardCoins: 95,
    clearMessage: '電車も バスも じこくどおりに 動いて、みんなの お出かけを ささえているんだね！',
    steps: [
      {
        id: 'step_station_disc',
        label: '駅前エリアで 発見を 2つ しらべる',
        hint: 'まちの 南東にある 駅前エリアを 探検しよう！',
        targetCount: 2,
        matcher: { kind: 'discover', area: 'station' },
      },
      {
        id: 'step_station_talk',
        label: '「えきいんさん」に 話しかける',
        hint: '駅の ホームの そばにいる えきいんさんを さがそう！',
        targetCount: 1,
        matcher: { kind: 'talk_townsperson', townspersonIds: ['station_staff'] },
      },
    ],
  },
  {
    id: 'mission_town_school_tour',
    title: '小学校の ひみつ 大探検',
    icon: '🏫',
    category: 'town_public',
    difficulty: 3,
    subjectLabel: '生活科・学校探検',
    description: '学校の なかに はいって 教室・理科室・音楽室・保健室を まわり、学校の人と 話そう！',
    recommendedArea: 'school_inside',
    rewardCoins: 125,
    clearMessage: '学校の なかには 学びを たすける お部屋と すてきな 道具が いっぱいあったね！',
    steps: [
      {
        id: 'step_school_inside_3',
        label: '「学校の中」で 発見を 3つ しらべる',
        hint: '学校エリアの いりぐち（昇降口）から 校舎の なかへ はいろう！',
        targetCount: 3,
        matcher: { kind: 'discover', area: 'school_inside' },
      },
      {
        id: 'step_school_talk',
        label: '校内の 先生か おともだち（ほけんしつ・おんがくしつ・ユイ・レン）と 1人 話す',
        hint: 'それぞれの お部屋に いる 人に 話しかけてみてね！',
        targetCount: 1,
        matcher: { kind: 'talk_townsperson', townspersonIds: ['school_nurse', 'music_teacher', 'library_kid', 'class_kid', 'teacher'] },
      },
    ],
  },
  {
    id: 'mission_town_history',
    title: '100年まえの まちを しろう',
    icon: '🗺️',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '社会科・歴史',
    description: '図書館の 古地図や 歴史の石碑・むかしの写真から、このまちが どうやって できたか しらべよう！',
    recommendedArea: 'library',
    rewardCoins: 100,
    clearMessage: '昔と 今を くらべると、まちの 成長や 変わらない 自然の たいせつさが みえてくるね！',
    steps: [
      {
        id: 'step_history_stone',
        label: '「町の歴史の石碑」か「昔と今のまち写真掲示板」を しらべる',
        hint: '図書館エリアや 公民館の まわりを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['history_monument', 'culture_old_photo_board', 'founder_hero_statue'] },
      },
      {
        id: 'step_old_map',
        label: '「むかしの町の古地図ボード」を しらべる',
        hint: '図書館の なかにわに 展示されているよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['old_town_map'] },
      },
    ],
  },

  // ==================== 6. ナビたちとの交流・ふしぎ発見 (5) ====================
  {
    id: 'mission_navi_talk',
    title: 'まちの ナビたちと おしゃべりしよう',
    icon: '💬',
    category: 'navi_wonders',
    difficulty: 1,
    subjectLabel: '人との関わり',
    description: 'まちの あちこちに いる ナビの なかまたち（2人）に 話しかけて、探検の ヒントを もらおう！',
    recommendedArea: 'plaza',
    rewardCoins: 80,
    clearMessage: 'みんなと 話すと、いろんな エリアの ひみつが わかって もっと たのしくなるね！',
    steps: [
      {
        id: 'step_talk_2_navis',
        label: 'まちに いる ナビ（リク・ソラ・カイ・サク・ツキ・ナミ）に 2人 話しかける',
        hint: 'マップを みると いま どこに だれが いるか わかるよ！',
        targetCount: 2,
        matcher: { kind: 'talk_npc' },
      },
    ],
  },
  {
    id: 'mission_navi_switch',
    title: 'バトンタッチ！ ナビ交代たんけん',
    icon: '👥',
    category: 'navi_wonders',
    difficulty: 2,
    subjectLabel: '人との関わり・生活',
    description: 'メニューの「交代」から べつの ナビに バトンタッチして、いっしょに まちの 発見を 1つ しらべよう！',
    recommendedArea: 'plaza',
    rewardCoins: 90,
    clearMessage: 'ナビによって ひとことや 得意な アドバイスが ちがうから、交代すると おもしろいね！',
    steps: [
      {
        id: 'step_switch_char',
        label: '「交代（Mキー）」で べつの ナビに バトンタッチする',
        hint: 'がめん右上の「👥 交代」ボタンを おしてみてね！',
        targetCount: 1,
        matcher: { kind: 'switch_char' },
      },
      {
        id: 'step_switch_discover',
        label: '交代した ナビで 発見を 1つ しらべる',
        hint: 'ちかくの 気になる ものを スペースキー か タップで しらべよう！',
        targetCount: 1,
        matcher: { kind: 'discover' },
      },
    ],
  },
  {
    id: 'mission_wonders_science',
    title: 'まちの「なぜ？」生活の不思議ハカセ',
    icon: '🔭',
    category: 'navi_wonders',
    difficulty: 3,
    subjectLabel: '理科・生活の不思議',
    description: '「生活の不思議」を 3つ しらべて、なぜ そうなるのか クイズにも 2もん 正解しよう！',
    recommendedArea: 'plaza',
    rewardCoins: 140,
    clearMessage: '「なぜだろう？」を かんがえて ためすのが 理科の だいご味！ きみは 立派な ハカセだ！',
    steps: [
      {
        id: 'step_wonders_3',
        label: '「生活の不思議」カテゴリーの 発見を 3つ しらべる',
        hint: '噴水・波紋・カーブミラー・磁石・日時計など まちじゅうに あるよ！',
        targetCount: 3,
        matcher: { kind: 'discover', category: 'wonders' },
      },
      {
        id: 'step_wonders_quiz_2',
        label: '生活クイズに 2もん 正解する',
        hint: '発見の 画面から「💡 生活クイズに ちょうせん！」を やってみてね！',
        targetCount: 2,
        matcher: { kind: 'quiz' },
      },
    ],
  },
  {
    id: 'mission_wonders_sky_water',
    title: '太陽・風・水の ふしぎ実験',
    icon: '🌈',
    category: 'navi_wonders',
    difficulty: 2,
    subjectLabel: '理科・自然のしくみ',
    description: '太陽の かげや 虹、風や 気温をはかる しくみを 2つ くらべて しらべよう！',
    recommendedArea: 'plaza',
    rewardCoins: 100,
    clearMessage: '光・風・水の はたらきが わかると、まいにちの 天気や 自然を みるのが 楽しくなるね！',
    steps: [
      {
        id: 'step_sun_rainbow',
        label: '「中央広場の噴水と虹」か「広場の日時計と影」を しらべる',
        hint: '中央広場の まんなかを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['plaza_fountain', 'clock_sundial'] },
      },
      {
        id: 'step_wind_weather',
        label: '「学校の百葉箱」か「校庭の風見鶏」か「かざぐるま」を しらべる',
        hint: '学校エリアや 川辺を あるいてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['weather_station', 'school_weathervane', 'wonders_windmill'] },
      },
    ],
  },
  {
    id: 'mission_grand_explorer',
    title: '今日の まち探検 スペシャル！',
    icon: '🌟',
    category: 'navi_wonders',
    difficulty: 3,
    subjectLabel: '総合・生活科',
    description: 'ちがう エリアでの 発見・クイズ・たいけん の 3つに ちょうせんする スペシャルミッション！',
    recommendedArea: 'plaza',
    rewardCoins: 160,
    clearMessage: 'あるく・しらべる・かんがえる・たいけんする！ きょうの まち探検、大成功だね！！',
    steps: [
      {
        id: 'step_grand_disc',
        label: 'ちがう 2つ以上の エリアで 発見を 合計 3つ しらべる',
        hint: 'いろんな エリアを あるいて 気になる ものを 3つ しらべてね！',
        targetCount: 3,
        matcher: { kind: 'discover', distinctAreas: true },
      },
      {
        id: 'step_grand_quiz',
        label: '生活クイズに 1もん 正解する',
        hint: '発見の 画面から クイズに ちょうせんしよう！',
        targetCount: 1,
        matcher: { kind: 'quiz' },
      },
      {
        id: 'step_grand_mg',
        label: 'くらし体験 か お仕事体験を 1つ クリアする',
        hint: '図鑑の「くらし体験」「お仕事体験」タブや 町の人から 挑戦できるよ！',
        targetCount: 1,
        matcher: {
          kind: 'minigame',
          minigameIds: [
            'supermarket',
            'cooking',
            'cleaning',
            'morning_routine',
            'trash_sort',
            'safe_crossing',
            'job_firefighter',
            'job_police',
            'job_delivery',
            'mail_sorting',
            'bike_check',
            'flower_bouquet',
            'librarian_sort',
          ],
        },
      },
    ],
  },

  // ==================== 7. 追加ミッション：交通安全・防災 (3) ====================
  {
    id: 'mission_safety_school_route',
    title: '通学路の「子ども110番」と 黄色い旗',
    icon: '🚩',
    category: 'safety',
    difficulty: 1,
    subjectLabel: 'あんぜん・生活科',
    description: '学校へ 行く みちで みんなを まもってくれる「子ども110番の家」と「横断歩道 旗入れ」を しらべよう！',
    recommendedArea: 'school',
    rewardCoins: 85,
    clearMessage: '通学路の たすけ合いの 目印を おぼえたね！ こまった ときは すぐ 大人の 人に たよろう！',
    steps: [
      {
        id: 'step_kodomo_110',
        label: '住宅街で「『子ども110番の家』プレート」を しらべる',
        hint: '住宅街の あおいおうちの ちかく（北側）にある きいろと 赤の プレートだよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_kodomo_110'] },
      },
      {
        id: 'step_crossing_flag',
        label: '学校まえの「通学路の 横断歩道 旗入れ」を しらべる',
        hint: '学校エリアの みなみ側の 出口ちかくを みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_crossing_flag_box'] },
      },
    ],
  },
  {
    id: 'mission_safety_water_rescue',
    title: '水辺の あんぜん・川を まもる しくみ',
    icon: '🛟',
    category: 'safety',
    difficulty: 2,
    subjectLabel: 'あんぜん・社会科',
    description: '川辺を 安全に たのしむための 救命浮き輪・水位表示・水門の しくみを しらべよう！',
    recommendedArea: 'riverside',
    rewardCoins: 100,
    clearMessage: '川には みんなを まもる 大事な 設備が たくさん あるんだね。大雨の 日は 川に 近づかないよう 気をつけよう！',
    steps: [
      {
        id: 'step_lifebuoy',
        label: '「川辺の 救命浮き輪ボックス」を しらべる',
        hint: '川辺エリアの みなみ岸（橋の 東がわ）に ある 赤い ボックスだよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_lifebuoy_box'] },
      },
      {
        id: 'step_river_gauge_sluice',
        label: '「川の水位表示」か「川の水門と治水のくふう」を しらべる',
        hint: '川辺エリアの 川ぎしを ひがしへ あるいて さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_river_gauge', 'town_river_sluice'] },
      },
    ],
  },
  {
    id: 'mission_safety_disaster_prep',
    title: 'もしもの そなえ・まちの 防災グッズ',
    icon: '🆘',
    category: 'safety',
    difficulty: 3,
    subjectLabel: 'あんぜん・防災',
    description: '公園の かまどベンチや 駅前の 備蓄倉庫・井戸ポンプを しらべて、交通安全・防災クイズに 正解しよう！',
    recommendedArea: 'station',
    rewardCoins: 135,
    clearMessage: '食べもの・水・あかり・お料理の そなえ！ まちじゅうの 防災の くふうが わかったね！',
    steps: [
      {
        id: 'step_disaster_shed_bench',
        label: '「駅前の 防災備蓄倉庫」か「公園の 防災かまどベンチ」か「広域避難場所マップ」を しらべる',
        hint: '駅前エリアの 消防署まえ か、公園の ひがしがわを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v15_station_disaster_shed', 'v15_park_kamado_bench', 'v14_station_evac_map'] },
      },
      {
        id: 'step_disaster_pump_hose',
        label: '「災害時にも使える 井戸ポンプ」か「消防団ホース格納箱」か「ガスメーター」を しらべる',
        hint: '中央広場や 住宅街で さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_drinking_tap_plaza', 'v15_plaza_fire_hose_box', 'v14_gas_meter'] },
      },
      {
        id: 'step_safety_quiz',
        label: '交通・安全に 関する 生活クイズに 1もん 正解する',
        hint: 'しらべた 防災・安全の 画面から クイズに ちょうせんしよう！',
        targetCount: 1,
        matcher: { kind: 'quiz', domain: 'traffic_safety' },
      },
    ],
  },

  // ==================== 8. 追加ミッション：自然・季節・観察 (4) ====================
  {
    id: 'mission_nature_summer',
    title: 'なつの 虫とりと あじさい 観察',
    icon: '🌻',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '生活科・理科',
    description: 'きせつを「なつ 🌻」に して、夏の 森の セミや カブトムシ、住宅街の アジサイを みつけよう！',
    recommendedArea: 'forest',
    rewardCoins: 100,
    clearMessage: 'セミの 声や カブトムシ、みずみずしい アジサイ！ 夏ならではの 自然が いっぱいだね！',
    steps: [
      {
        id: 'step_summer_env',
        label: 'きせつを「なつ 🌻」に する',
        hint: 'がめん左上の きせつバッジを おして 夏に しよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', season: 'summer' },
      },
      {
        id: 'step_summer_items',
        label: 'セミ・セミのぬけがら・カブトムシ・アジサイ・ヒマワリの どれかを 2つ しらべる',
        hint: '森エリア、住宅街の おうちの前、学校の 観察園を あるいてみよう！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: ['forest_cicada', 'nature_cicada_shell', 'rhino_beetle', 'potted_hydrangea', 'sunflower_garden'],
        },
      },
    ],
  },
  {
    id: 'mission_nature_winter_morning',
    title: 'ふゆの 朝の しもと 小鳥たち',
    icon: '❄️',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '生活科・理科',
    description: 'きせつを「ふゆ ❄️」、じかんを「あさ 🌅」にして、寒い 朝ならではの 結晶や 森・公園の 生きものを かんさつしよう！',
    recommendedArea: 'forest',
    rewardCoins: 110,
    clearMessage: 'さむい 冬の 朝でも、霜の キラキラや 元気な 動物たちが 待っていたね！',
    steps: [
      {
        id: 'step_winter_env',
        label: 'きせつを「ふゆ ❄️」に する',
        hint: 'がめん左上の きせつバッジを おして 冬に しよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', season: 'winter' },
      },
      {
        id: 'step_morning_env',
        label: 'じかんを「あさ 🌅」に する',
        hint: 'がめん左上の じかんバッジを おして「あさ」に しよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', timePeriod: 'morning' },
      },
      {
        id: 'step_winter_disc',
        label: '「霜の結晶」か「小鳥のバードバス」か「森のリス」か「フクロウの巣箱」を 2つ しらべる',
        hint: '森エリアの みなみ西や 公園の バードバスを さがしてみよう！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: ['wonders_frost', 'v14_birdbath', 'v15_forest_squirrel', 'forest_owl', 'v15_park_kingfisher'],
        },
      },
    ],
  },
  {
    id: 'mission_nature_riverside_life',
    title: 'きれいな 川と 生きもの 調査隊',
    icon: '🐟',
    category: 'nature',
    difficulty: 2,
    subjectLabel: '理科・環境教育',
    description: '川辺エリアで 魚や 水辺の 植物を 2つ しらべて、川辺の 自然を かんさつ日記に かこう！',
    recommendedArea: 'riverside',
    rewardCoins: 105,
    clearMessage: 'きれいな 川に たくさんの 生きものが くらしていることが よく わかったね！',
    steps: [
      {
        id: 'step_river_nature_2',
        label: '川辺エリアで 生きもの・植物を 2つ しらべる',
        hint: 'アユ・アメンボ・サワガニ・バッタ・ヨシ・コスモスなどを さがそう！',
        targetCount: 2,
        matcher: { kind: 'discover', area: 'riverside', domain: 'nature' },
      },
      {
        id: 'step_river_obs',
        label: '川辺エリアの 発見を「かんさつ日記」に 1つ かく',
        hint: '川辺で みつけた 画面から「🎨 かんさつ日記にかく」を おしてね！',
        targetCount: 1,
        matcher: { kind: 'observation', area: 'riverside' },
      },
    ],
  },
  {
    id: 'mission_nature_sketch_pro',
    title: 'お外で スケッチ！ かんさつ日記マスター',
    icon: '🎨',
    category: 'nature',
    difficulty: 3,
    subjectLabel: '生活科・図工/理科',
    description: '学校や 公園の 生きもの・植物を 2つ しらべて、かんさつ日記に 2さつ スケッチしよう！',
    recommendedArea: 'school',
    rewardCoins: 140,
    clearMessage: 'よく 見て、色や かたちを かんさつして かけたね！ きみは かんさつ日記マスターだ！',
    steps: [
      {
        id: 'step_obs_targets',
        label: '学校の ウサギ小屋・アサガオ棚・ヒマワリ畑・公園のカワセミ・ヘチマの どれかを 2つ しらべる',
        hint: '学校エリアや 公園エリアを じっくり 探検しよう！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: [
            'v15_school_rabbit_hutch',
            'v15_school_gourd_trellis',
            'sunflower_garden',
            'v15_park_kingfisher',
            'v15_park_green_curtain',
            'v14_insect_obs_corner',
          ],
        },
      },
      {
        id: 'step_obs_2',
        label: '「かんさつ日記」に 合計 2つ スケッチを かく',
        hint: 'みつけた 植物や 生きものの 画面から かんさつ日記を かいてみよう！',
        targetCount: 2,
        matcher: { kind: 'observation' },
      },
    ],
  },

  // ==================== 9. 追加ミッション：くらし・家庭科 (3) ====================
  {
    id: 'mission_life_utilities',
    title: 'おうちの 水道・ガス・電気の しくみ',
    icon: '🔋',
    category: 'life',
    difficulty: 2,
    subjectLabel: '家庭科・社会科',
    description: 'おうちの まわりにある 水道メーター・ガスメーター・クリーンエネルギーの 設備を しらべよう！',
    recommendedArea: 'residential',
    rewardCoins: 100,
    clearMessage: 'まいにち 使う 水・ガス・電気を はかる メーターと エコな 設備の ひみつが わかったね！',
    steps: [
      {
        id: 'step_meters',
        label: '「水道メーター」か「ガスメーター」を しらべる',
        hint: '住宅街の おうちの そとを あるいて さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['equip_water_meter', 'v14_gas_meter'] },
      },
      {
        id: 'step_clean_energy',
        label: '「太陽光パネルと省エネ」か「EVじゅうでんスタンド」か「家の照明スイッチ」を しらべる',
        hint: '住宅街の みなみがわ や 自分の家の なかを みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['town_solar_panel', 'v15_res_ev_charger', 'home_light_switch'] },
      },
    ],
  },
  {
    id: 'mission_life_clothing_laundry',
    title: 'おようふくと おせんたくの くふう',
    icon: '👕',
    category: 'life',
    difficulty: 2,
    subjectLabel: '家庭科・衣生活',
    description: 'おうちと まちを めぐって、おようふくを きれいに たもつ 洗濯や 季節の 服装の くふうを しらべよう！',
    recommendedArea: 'home_inside',
    rewardCoins: 95,
    clearMessage: 'せんたく表示や お日さまの 力を いかすと、お気に入りの 服が ずっと 長持ちするね！',
    steps: [
      {
        id: 'step_home_clothes',
        label: '自分の家で「洗濯機と洗濯表示」か「洗濯ばさみとハンガー」か「クローゼット」を しらべる',
        hint: '住宅街の あかい屋根の おうちに はいって しらべよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_washing_machine', 'home_clothespin', 'home_closet'] },
      },
      {
        id: 'step_town_laundry',
        label: '「コインランドリー」か「庭の洗濯物と天気」か「クリーニング店」を しらべる',
        hint: '住宅街や 商店街に あるよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['shop_coin_laundry', 'town_laundry_line', 'shop_cleaning'] },
      },
    ],
  },
  {
    id: 'mission_life_food_table',
    title: 'おいしい 食卓と 食べものの 旅',
    icon: '🥢',
    category: 'life',
    difficulty: 3,
    subjectLabel: '家庭科・食生活',
    description: 'まちの お店から おうちの 食卓まで、食べものを おいしく 安全に まもる 知恵を しらべて クイズに 答えよう！',
    recommendedArea: 'shopping',
    rewardCoins: 130,
    clearMessage: 'つくってくれる 人と まもる 知恵のおかげで、まいにち おいしく「いただきます」ができるんだね！',
    steps: [
      {
        id: 'step_food_shop',
        label: '「朝づくり おとうふ屋さん」か「八百屋さんの旬やさい」か「食品表示ラベル」を しらべる',
        hint: '商店街の お店を まわってみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v15_shop_tofu', 'greengrocer_veggies', 'super_food_label'] },
      },
      {
        id: 'step_food_home',
        label: '自分の家で「食卓と食事のマナー」か「食品保存容器と保冷剤」か「冷蔵庫」を しらべる',
        hint: '自分の家の ダイニング・台所へ いってみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['home_dining_table', 'home_food_container', 'home_fridge'] },
      },
      {
        id: 'step_food_quiz',
        label: '食生活に 関する 生活クイズに 1もん 正解する',
        hint: 'おとうふ屋さん・冷蔵庫・お野菜などの クイズに ちょうせんしよう！',
        targetCount: 1,
        matcher: { kind: 'quiz', domain: 'food_life' },
      },
    ],
  },

  // ==================== 10. 追加ミッション：お店・おしごと (3) ====================
  {
    id: 'mission_job_mail_news',
    title: 'てがみと ニュースを 届ける しごと',
    icon: '📮',
    category: 'shop_job',
    difficulty: 2,
    subjectLabel: '社会科・生活科',
    description: 'ポストや 新聞受けの しくみを しらべて、商店街で「ゆうびんしわけ体験」か「はいたつやさん体験」を クリアしよう！',
    recommendedArea: 'shopping',
    rewardCoins: 105,
    clearMessage: '郵便番号や あて名のおかげで、たいせつな お手紙や ニュースが まちじゅうに 届くんだね！',
    steps: [
      {
        id: 'step_post_news_disc',
        label: '「レトロな丸型ポスト」か「玄関の 新聞受け」か「宅配ロッカー」を しらべる',
        hint: '住宅街の 道路ぞいや おうちの 前を みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['red_mailbox', 'v14_newspaper_box', 'v15_res_delivery_locker'] },
      },
      {
        id: 'step_mail_mg',
        label: '「ゆうびんしわけ体験」か「はいたつやさん体験」を クリアする',
        hint: '商店街の 郵便しわけ所 か 宅配トラックの まえに いる 人に 話しかけよう！',
        targetCount: 1,
        matcher: { kind: 'minigame', minigameIds: ['mail_sorting', 'job_delivery'] },
      },
    ],
  },
  {
    id: 'mission_shop_eco_loop',
    title: 'もったいない！ まちの エコショップめぐり',
    icon: '♻️',
    category: 'shop_job',
    difficulty: 2,
    subjectLabel: '社会科・消費/環境',
    description: '回収ボックスと 直して使う お店を めぐって、「3R（リデュース・リユース・リサイクル）」を まちで みつけよう！',
    recommendedArea: 'shopping',
    rewardCoins: 100,
    clearMessage: 'なおして つかったり 分けて 集めたり！ 「もったいない」の 心が まちに いっぱいだね！',
    steps: [
      {
        id: 'step_eco_boxes',
        label: '「牛乳パック回収箱」か「食品トレイのリサイクル箱」か「エコステーション」を しらべる',
        hint: '商店街の スーパーまえ や 中央広場に あるよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_milk_carton_box', 'super_recycle_tray', 'v14_eco_station'] },
      },
      {
        id: 'step_eco_shops',
        label: '「なんでも修理屋さん」か「リサイクルショップ」か「まちの電気屋さん（LEDと省エネ）」を しらべる',
        hint: '商店街の みなみがわを あるいて さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['shop_repair', 'shop_recycle', 'v15_shop_electronics'] },
      },
    ],
  },
  {
    id: 'mission_shop_craft_town',
    title: '商店街の すてきな お店めぐり',
    icon: '🍬',
    category: 'shop_job',
    difficulty: 1,
    subjectLabel: '生活科・地域社会',
    description: '商店街の いろんな 専門のお店を 2つ しらべて、商店街にいる まちの人と 1人 おしゃべりしよう！',
    recommendedArea: 'shopping',
    rewardCoins: 90,
    clearMessage: '商店街には それぞれ とくいな ことを もつ お店が ならんでいて、とっても にぎやかだね！',
    steps: [
      {
        id: 'step_shops_2',
        label: '駄菓子屋さん・和菓子屋さん・とけい屋さん・くつ屋さん・薬局の どれかを 2つ しらべる',
        hint: '商店街の きた側と みなみ側を ぐるっと 歩いてみよう！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: ['v15_shop_dagashi', 'shop_wagashi', 'shop_clock', 'shop_shoes', 'shop_pharmacy', 'v15_shop_tofu'],
        },
      },
      {
        id: 'step_shop_talk',
        label: '商店街に いる まちの人（八百屋さん・お客さん など）と 1人 話す',
        hint: '商店街を あるいている 人に スペースキー か タップで 話しかけてね！',
        targetCount: 1,
        matcher: { kind: 'talk_townsperson', area: 'shopping' },
      },
    ],
  },

  // ==================== 11. 追加ミッション：まちのしくみ・公共 (3) ====================
  {
    id: 'mission_town_weather_watch',
    title: '校庭の お天気かんそく隊！',
    icon: '🌡️',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '理科・気象',
    description: '百葉箱・雨量計・風見鶏・雲など、まちの お天気を はかる 道具を 3つ しらべよう！',
    recommendedArea: 'school',
    rewardCoins: 110,
    clearMessage: '気温・雨の量・風の向き・雲の かたち！ ぜんぶ あわせると 天気の 変化が みえてくるね！',
    steps: [
      {
        id: 'step_hyakuyou',
        label: '「学校の百葉箱」を しらべる',
        hint: '学校エリアの にしがわ（校舎の よこ）にある 白い 箱だよ！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['weather_station'] },
      },
      {
        id: 'step_rain_wind',
        label: '「校庭の 雨量計」か「校庭の 風見鶏」を しらべる',
        hint: '学校の 校庭の まわりを さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v14_rain_gauge', 'school_weathervane'] },
      },
      {
        id: 'step_clouds_sun',
        label: '「天気を おしえる 雲の かたち」か「広場の日時計と影」を しらべる',
        hint: '川辺の きた側 か 中央広場を あるいてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['wonders_clouds', 'clock_sundial'] },
      },
    ],
  },
  {
    id: 'mission_town_public_services',
    title: 'みんなの ための 公共しせつ・案内板',
    icon: '🏛️',
    category: 'town_public',
    difficulty: 2,
    subjectLabel: '社会科・生活科',
    description: 'まちを わかりやすく 案内する 地図や、みんなが 使える 公共サービスを 2つ しらべよう！',
    recommendedArea: 'library',
    rewardCoins: 100,
    clearMessage: '案内板や 移動図書館・公衆トイレなど、みんなが べんりに すごせる くふうが たくさんだね！',
    steps: [
      {
        id: 'step_info_boards',
        label: '「公共施設 案内図」か「商店街 おみせ案内図」か「駅前の まち案内所」を しらべる',
        hint: '中央広場・商店街・駅前の いりぐち付近を さがそう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['equip_guide_map', 'v14_shopping_map', 'v15_station_info_kiosk'] },
      },
      {
        id: 'step_public_services',
        label: '「移動図書館『そよかぜ号』」か「公民館の掲示板」か「公衆トイレ」を しらべる',
        hint: '図書館エリアや 中央広場を みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v15_library_bookmobile', 'culture_hall_board', 'town_public_restroom'] },
      },
    ],
  },
  {
    id: 'mission_town_school_yard',
    title: '校庭・ともだち・健康の 発見',
    icon: '🏃',
    category: 'town_public',
    difficulty: 1,
    subjectLabel: '生活科・体育',
    description: '小学校の 校庭で スポーツや 学校の 設備を 2つ しらべて、校庭の 先生に 話しかけよう！',
    recommendedArea: 'school',
    rewardCoins: 85,
    clearMessage: '校庭は 体を うごかしたり 自然を かんさつしたり できる すてきな 場所だね！',
    steps: [
      {
        id: 'step_school_yard_2',
        label: '学校（校庭）エリアで 発見を 2つ しらべる',
        hint: '鉄棒・白線ひき・旗ポール・足あらい場・ウサギ小屋などを さがそう！',
        targetCount: 2,
        matcher: { kind: 'discover', area: 'school' },
      },
      {
        id: 'step_school_yard_talk',
        label: '校庭の「がっこうの せんせい」に 話しかける',
        hint: '校舎の いりぐちの すぐ 前に いるよ！',
        targetCount: 1,
        matcher: { kind: 'talk_townsperson', townspersonIds: ['teacher'] },
      },
    ],
  },

  // ==================== 12. 追加ミッション：ナビ・ふしぎ (4) ====================
  {
    id: 'mission_wonders_evening_lights',
    title: 'ゆうがた〜よるの まちの あかり散歩',
    icon: '🏮',
    category: 'navi_wonders',
    difficulty: 2,
    subjectLabel: '理科・あんぜん',
    description: 'じかんを「ゆうがた」か「よる」に 切りかえて、まちを やさしく 照らす 2つの あかりを しらべよう！',
    recommendedArea: 'shopping',
    rewardCoins: 100,
    clearMessage: '夕方の あたたかい ちょうちんや ソーラー街灯、あかりにも いろんな 種類が あるんだね！',
    steps: [
      {
        id: 'step_evening_set',
        label: 'じかんを「ゆうがた 🌇」か「よる 🌙」に する',
        hint: 'がめん左上の じかんバッジを おして 夕方や 夜に しよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', timePeriod: 'evening' },
      },
      {
        id: 'step_evening_lights',
        label: '「商店街のちょうちん」「ソーラー街灯」「防犯灯」「街灯」の どれかを 2つ しらべる',
        hint: '商店街や 中央広場を あるいて みてね！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: ['shopping_lantern', 'v15_plaza_solar_light', 'plaza_security_lamp', 'town_street_light'],
        },
      },
    ],
  },
  {
    id: 'mission_wonders_sunny_light',
    title: 'ハレの日の ひかり・かげ・電気の ふしぎ',
    icon: '🌞',
    category: 'navi_wonders',
    difficulty: 2,
    subjectLabel: '理科・エネルギー',
    description: 'てんきを「ハレ ☀️」に して、太陽の 光を いかす まちの くふうを 2つ しらべよう！',
    recommendedArea: 'plaza',
    rewardCoins: 100,
    clearMessage: 'おひさまの 光は かげで 時刻を おしえてくれたり、電気を つくったり 大活躍だね！',
    steps: [
      {
        id: 'step_sunny_set',
        label: 'てんきを「ハレ ☀️」に する',
        hint: 'がめん左上の てんきバッジが ☀️ ハレに なっているか たしかめよう！',
        targetCount: 1,
        matcher: { kind: 'set_env', weather: 'sunny' },
      },
      {
        id: 'step_sunny_items',
        label: '「日時計と影」「天窓と風通し」「太陽光パネル」「ソーラー街灯」「望遠鏡」の どれかを 2つ しらべる',
        hint: '中央広場・商店街・住宅街・図書館を めぐってみよう！',
        targetCount: 2,
        matcher: {
          kind: 'discover',
          discoveryIds: ['clock_sundial', 'arcade_skylight', 'town_solar_panel', 'v15_plaza_solar_light', 'v15_library_telescope'],
        },
      },
    ],
  },
  {
    id: 'mission_navi_town_cross',
    title: 'ナビと いっしょに！ まち大横断ミッション',
    icon: '🧭',
    category: 'navi_wonders',
    difficulty: 3,
    subjectLabel: '総合・人との関わり',
    description: 'ナビの なかまと おしゃべりし、べつの ナビに バトンタッチして、ちがう エリアを 大横断しよう！',
    recommendedArea: 'plaza',
    rewardCoins: 145,
    clearMessage: 'ナビどうしで バトンタッチしながら まちじゅうを 探検！ すばらしい チームワークだ！',
    steps: [
      {
        id: 'step_cross_talk',
        label: 'まちに いる ほかの ナビに 1人 話しかける',
        hint: 'マップを みて ちかくの ナビに 話しかけてみよう！',
        targetCount: 1,
        matcher: { kind: 'talk_npc' },
      },
      {
        id: 'step_cross_switch',
        label: '「交代（Mキー）」で べつの ナビに 交代する',
        hint: '右上の「👥 交代」から べつの ナビを えらぼう！',
        targetCount: 1,
        matcher: { kind: 'switch_char' },
      },
      {
        id: 'step_cross_discover',
        label: 'ちがう 2つ以上の エリアで 発見を 合計 3つ しらべる',
        hint: '交代した 先の エリアと となりの エリアで 3つ みつけてね！',
        targetCount: 3,
        matcher: { kind: 'discover', distinctAreas: true },
      },
    ],
  },
  {
    id: 'mission_wonders_sound_science',
    title: 'まちの 音と 科学の なぞを とけ！',
    icon: '🔬',
    category: 'navi_wonders',
    difficulty: 3,
    subjectLabel: '理科・生活の不思議',
    description: '音で しらせる しくみと 電気・電波の ふしぎを しらべて、「生活の不思議」クイズに 正解しよう！',
    recommendedArea: 'station',
    rewardCoins: 140,
    clearMessage: '身のまわりの「なぜ？」には、ちゃんとした 科学の 理由が あるんだね！',
    steps: [
      {
        id: 'step_sound_item',
        label: '「音響式信号機」「つり鐘」「防災行政無線」「平和のかね」の どれかを 1つ しらべる',
        hint: '駅前・図書館・中央広場・公園を みてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['equip_acoustic_signal', 'culture_temple_bell', 'town_disaster_speaker', 'park_peace_bell'] },
      },
      {
        id: 'step_science_item',
        label: '「自動改札機とICカード」「LEDと省エネ」「透水性舗装」の どれかを 1つ しらべる',
        hint: '駅前・商店街・中央広場の あたらしい 発見を さがしてみよう！',
        targetCount: 1,
        matcher: { kind: 'discover', discoveryIds: ['v15_station_ticket_gate', 'v15_shop_electronics', 'v15_plaza_permeable_paving'] },
      },
      {
        id: 'step_wonders_quiz',
        label: '「生活の不思議」カテゴリーの クイズに 1もん 正解する',
        hint: '発見の 画面から「💡 生活クイズに ちょうせん！」を やってね！',
        targetCount: 1,
        matcher: { kind: 'quiz', category: 'wonders' },
      },
    ],
  },
];

export const MISSION_MAP: Record<string, MissionDef> = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

export function getMissionRemainingSummary(mission: MissionDef, save: SaveData): {
  completedSteps: number;
  totalSteps: number;
  remainingUnits: number;
  isComplete: boolean;
} {
  const active = save.activeMission?.missionId === mission.id ? save.activeMission : null;
  let completedSteps = 0;
  let remainingUnits = 0;
  for (const step of mission.steps) {
    const cur = Math.min(step.targetCount, active?.stepCounts[step.id] ?? 0);
    if (cur >= step.targetCount) completedSteps++;
    remainingUnits += Math.max(0, step.targetCount - cur);
  }
  return {
    completedSteps,
    totalSteps: mission.steps.length,
    remainingUnits,
    isComplete: remainingUnits === 0,
  };
}

export function getTodaysRecommendedMissions(save: SaveData): MissionDef[] {
  const uncompleted = MISSIONS.filter((m) => !save.completedMissions?.[m.id]);
  const pool = uncompleted.length >= 3 ? uncompleted : MISSIONS;

  const prioritized: MissionDef[] = [];
  const pushUnique = (m?: MissionDef) => {
    if (m && !prioritized.some((x) => x.id === m.id)) prioritized.push(m);
  };

  // Weather/season/time-smart pick first!
  if (save.weather === 'rainy') {
    pushUnique(pool.find((m) => m.id === 'mission_nature_rain'));
  } else {
    pushUnique(pool.find((m) => m.id === 'mission_wonders_sunny_light'));
  }
  if (save.season === 'spring') {
    pushUnique(pool.find((m) => m.id === 'mission_nature_spring'));
  } else if (save.season === 'summer') {
    pushUnique(pool.find((m) => m.id === 'mission_nature_summer'));
  } else if (save.season === 'autumn') {
    pushUnique(pool.find((m) => m.id === 'mission_nature_autumn_winter'));
  } else if (save.season === 'winter') {
    pushUnique(pool.find((m) => m.id === 'mission_nature_winter_morning'));
  }
  const hour = (save.timeMinutes ?? 600) / 60;
  if (hour >= 16.0 || hour < 5.5) {
    pushUnique(pool.find((m) => m.id === 'mission_wonders_evening_lights'));
  }

  // Easy starter or diverse categories
  const catOrder: MissionCategory[] = ['safety', 'nature', 'life', 'shop_job', 'town_public', 'navi_wonders'];
  for (const cat of catOrder) {
    if (prioritized.length >= 3) break;
    const match = pool.find((m) => m.category === cat && !prioritized.some((p) => p.id === m.id));
    pushUnique(match);
  }
  for (const m of pool) {
    if (prioritized.length >= 3) break;
    pushUnique(m);
  }
  return prioritized.slice(0, 3);
}

export type MissionEvent =
  | { kind: 'discover'; discovery: DiscoveryDef; season: SeasonKind; weather: WeatherKind; timePeriod: TimePeriod }
  | { kind: 'quiz'; discoveryId: string }
  | { kind: 'minigame'; minigameId: MinigameId }
  | { kind: 'talk_npc'; characterId: CharacterId }
  | { kind: 'talk_townsperson'; townspersonId: string; area: AreaId }
  | { kind: 'buy_bread'; breadId: string }
  | { kind: 'switch_char'; characterId: CharacterId }
  | { kind: 'set_env'; season: SeasonKind; weather: WeatherKind; timePeriod: TimePeriod }
  | { kind: 'observation'; entryId: string; area: AreaId; category: 'creatures' | 'plants' | 'wonders' | 'free' };

function doesStepMatchEvent(
  step: MissionStepDef,
  event: MissionEvent,
  alreadyMatchedKeys: string[],
): { matched: boolean; uniqueKey: string } {
  const m = step.matcher;
  if (m.kind === 'discover' && event.kind === 'discover') {
    const d = event.discovery;
    if (m.discoveryIds && !m.discoveryIds.includes(d.id)) return { matched: false, uniqueKey: '' };
    if (m.area && d.area !== m.area) return { matched: false, uniqueKey: '' };
    if (m.category && d.category !== m.category) return { matched: false, uniqueKey: '' };
    if (m.domain && getDiscoveryDomain(d) !== m.domain) return { matched: false, uniqueKey: '' };
    if (m.season && event.season !== m.season) return { matched: false, uniqueKey: '' };
    if (m.weather && event.weather !== m.weather) return { matched: false, uniqueKey: '' };
    if (m.timePeriod && event.timePeriod !== m.timePeriod) return { matched: false, uniqueKey: '' };

    const uniqueKey = `disc:${d.id}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };

    // If distinctAreas is set and this is the final step unit, check if we already have >=2 distinct areas
    if (m.distinctAreas && alreadyMatchedKeys.length >= step.targetCount - 1) {
      const existingAreas = new Set(
        alreadyMatchedKeys
          .map((k) => DISCOVERY_MAP[k.replace('disc:', '')]?.area)
          .filter(Boolean),
      );
      existingAreas.add(d.area);
      if (existingAreas.size < 2) {
        return { matched: false, uniqueKey: '' };
      }
    }
    return { matched: true, uniqueKey };
  }

  if (m.kind === 'quiz' && event.kind === 'quiz') {
    const d = DISCOVERY_MAP[event.discoveryId];
    if (m.discoveryIds && !m.discoveryIds.includes(event.discoveryId)) return { matched: false, uniqueKey: '' };
    if (m.area && (!d || d.area !== m.area)) return { matched: false, uniqueKey: '' };
    if (m.category && (!d || d.category !== m.category)) return { matched: false, uniqueKey: '' };
    if (m.domain && (!d || getDiscoveryDomain(d) !== m.domain)) return { matched: false, uniqueKey: '' };
    const uniqueKey = `quiz:${event.discoveryId}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };
    return { matched: true, uniqueKey };
  }

  if (m.kind === 'minigame' && event.kind === 'minigame') {
    if (!m.minigameIds.includes(event.minigameId)) return { matched: false, uniqueKey: '' };
    const uniqueKey = `mg:${event.minigameId}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };
    return { matched: true, uniqueKey };
  }

  if (m.kind === 'talk_npc' && event.kind === 'talk_npc') {
    if (m.characterIds && !m.characterIds.includes(event.characterId)) return { matched: false, uniqueKey: '' };
    const uniqueKey = `npc:${event.characterId}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };
    return { matched: true, uniqueKey };
  }

  if (m.kind === 'talk_townsperson' && event.kind === 'talk_townsperson') {
    if (m.townspersonIds && !m.townspersonIds.includes(event.townspersonId)) return { matched: false, uniqueKey: '' };
    if (m.area && event.area !== m.area) return { matched: false, uniqueKey: '' };
    const uniqueKey = `tp:${event.townspersonId}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };
    return { matched: true, uniqueKey };
  }

  if (m.kind === 'buy_bread' && event.kind === 'buy_bread') {
    return { matched: true, uniqueKey: `bread:${alreadyMatchedKeys.length}` };
  }

  if (m.kind === 'switch_char' && event.kind === 'switch_char') {
    return { matched: true, uniqueKey: `switch:${event.characterId}` };
  }

  if (m.kind === 'set_env' && event.kind === 'set_env') {
    if (m.season) {
      // Allow autumn OR winter for autumn/winter mission if step id is step_aw_env
      if (step.id === 'step_aw_env') {
        if (event.season !== 'autumn' && event.season !== 'winter') return { matched: false, uniqueKey: '' };
      } else if (event.season !== m.season) {
        return { matched: false, uniqueKey: '' };
      }
    }
    if (m.weather && event.weather !== m.weather) return { matched: false, uniqueKey: '' };
    if (m.timePeriod) {
      if (event.timePeriod !== m.timePeriod) return { matched: false, uniqueKey: '' };
    }
    return { matched: true, uniqueKey: `env:${step.id}` };
  }

  if (m.kind === 'observation' && event.kind === 'observation') {
    if (m.area && event.area !== m.area) return { matched: false, uniqueKey: '' };
    if (m.category && event.category !== m.category) return { matched: false, uniqueKey: '' };
    const uniqueKey = `obs:${event.entryId}`;
    if (alreadyMatchedKeys.includes(uniqueKey)) return { matched: false, uniqueKey: '' };
    return { matched: true, uniqueKey };
  }

  return { matched: false, uniqueKey: '' };
}

export function applyMissionEvent(
  save: SaveData,
  event: MissionEvent,
): { updated: boolean; justCompleted: boolean; mission?: MissionDef } {
  const active = save.activeMission;
  if (!active) return { updated: false, justCompleted: false };
  const mission = MISSION_MAP[active.missionId];
  if (!mission) return { updated: false, justCompleted: false };

  let updated = false;
  for (const step of mission.steps) {
    const curCount = active.stepCounts[step.id] ?? 0;
    if (curCount >= step.targetCount) continue;
    const keys = active.matchedKeys[step.id] ?? [];
    const check = doesStepMatchEvent(step, event, keys);
    if (check.matched) {
      active.stepCounts[step.id] = Math.min(step.targetCount, curCount + 1);
      active.matchedKeys[step.id] = [...keys, check.uniqueKey];
      updated = true;
    }
  }

  if (!updated) return { updated: false, justCompleted: false };

  const allDone = mission.steps.every((s) => (active.stepCounts[s.id] ?? 0) >= s.targetCount);
  if (allDone) {
    const prev = save.completedMissions[mission.id];
    save.completedMissions[mission.id] = {
      id: mission.id,
      count: (prev?.count ?? 0) + 1,
      completedBy: save.activeCharacter,
      timestamp: Date.now(),
    };
    save.nicoCoins += mission.rewardCoins;
    save.activeMission = null;
    return { updated: true, justCompleted: true, mission };
  }

  return { updated: true, justCompleted: false, mission };
}

/** Pre-satisfies any `set_env` step if the environment ALREADY matches when starting a mission */
export function initActiveMissionState(mission: MissionDef, save: SaveData, timePeriod: TimePeriod): void {
  const stepCounts: Record<string, number> = {};
  const matchedKeys: Record<string, string[]> = {};
  for (const step of mission.steps) {
    if (step.matcher.kind === 'set_env') {
      const m = step.matcher;
      let ok = true;
      if (m.season) {
        if (step.id === 'step_aw_env') ok = save.season === 'autumn' || save.season === 'winter';
        else ok = save.season === m.season;
      }
      if (ok && m.weather) ok = save.weather === m.weather;
      if (ok && m.timePeriod) ok = timePeriod === m.timePeriod;
      if (ok) {
        stepCounts[step.id] = 1;
        matchedKeys[step.id] = [`env:${step.id}`];
      }
    }
  }
  save.activeMission = {
    missionId: mission.id,
    stepCounts,
    matchedKeys,
    startedAt: Date.now(),
  };
}

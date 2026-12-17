import { getBundledQuestions } from '../constants/questions';
import { evaluateMatch } from '../lib/matchLogic';
import { computePairStats } from '../lib/pairStats';
import type {
  CalendarDaySummary,
  CustomQuestionItem,
  HistoryDayItem,
  PairAiReportRecord,
  PairEntitlement,
  PairStats,
  Question,
  SwipeDirection,
} from '../types';

export interface PromoQuestionPreset {
  id: string;
  label: string;
  description: string;
  questions: Question[];
  /** 「あえて不一致」撮影用の推奨・自分回答 */
  recommendedMyAnswers: Record<string, SwipeDirection>;
  /** 「あえて不一致」撮影用の推奨・相手回答 */
  recommendedPartnerMismatchAnswers: Record<string, SwipeDirection>;
  /** 「100%一致」撮影用の推奨・相手回答 */
  recommendedPartnerMatchAnswers: Record<string, SwipeDirection>;
}

/**
 * 紹介動画構成案（docs/Kotaeai 紹介動画 制作ガイド＆構成案.md）に基づく
 * 冒頭フック・スワイプ撮影用のプリセット質問セット
 */
export const PROMO_QUESTION_PRESETS: PromoQuestionPreset[] = [
  {
    id: 'holiday_classic',
    label: '休日・王道フック（おすすめ）',
    description: 'SNS縦長・Playストア動画のメイン構成にそのまま使える3問',
    questions: [
      {
        id: 'promo_q1',
        categoryKey: 'holidays',
        category: '休日',
        title: '休日の理想の過ごし方は？',
        choices: {
          UP: '昼までゆっくり寝る',
          DOWN: '遠出ドライブに行く',
          LEFT: 'カフェ巡りをする',
          RIGHT: '家で映画三昧',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_q2',
        categoryKey: 'affection',
        category: '愛情・ケア',
        title: '疲れた日に一番うれしいのは？',
        choices: {
          UP: 'そっと放っておいてほしい',
          DOWN: '美味しいごはんを用意',
          LEFT: 'ゆっくり話を聞いてほしい',
          RIGHT: 'ぎゅっとハグしてほしい',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_q3',
        categoryKey: 'travel',
        category: '旅行・お出かけ',
        title: '急に1週間の休みができたら？',
        choices: {
          UP: '海外へ思い切って旅行',
          DOWN: '温泉宿でのんびり連泊',
          LEFT: '国内グルメ食べ歩き',
          RIGHT: '家でとことんダラダラ',
        },
        matchRule: 'exact',
      },
    ],
    recommendedMyAnswers: {
      promo_q1: 'RIGHT',
      promo_q2: 'DOWN',
      promo_q3: 'DOWN',
    },
    recommendedPartnerMismatchAnswers: {
      promo_q1: 'DOWN',
      promo_q2: 'DOWN',
      promo_q3: 'UP',
    },
    recommendedPartnerMatchAnswers: {
      promo_q1: 'RIGHT',
      promo_q2: 'DOWN',
      promo_q3: 'DOWN',
    },
  },
  {
    id: 'values_debate',
    label: '価値観・コメント伸び系',
    description: '「うちもこれ違う！」とシェア・DM転送されやすい価値観3問',
    questions: [
      {
        id: 'promo_v1',
        categoryKey: 'communication',
        category: 'コミュニケーション',
        title: '連絡の頻度、本音はどれくらい？',
        choices: {
          UP: '用事がある時だけでOK',
          DOWN: '毎日こまめにやり取り',
          LEFT: '夜に1回まとめ連絡',
          RIGHT: '電話で声だけ聞きたい',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_v2',
        categoryKey: 'relationship',
        category: 'ふたりの関係',
        title: 'ケンカしたあと、どうしてほしい？',
        choices: {
          UP: '少し時間をおいて冷静に',
          DOWN: 'その日のうちに話し合う',
          LEFT: '甘いものを買って仲直り',
          RIGHT: 'まず謝ってハグしてほしい',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_v3',
        categoryKey: 'money_future',
        category: 'お金・将来',
        title: '記念日のプレゼント、うれしいのは？',
        choices: {
          UP: 'サプライズで選んでほしい',
          DOWN: '一緒に買い物して決める',
          LEFT: 'モノより旅行や体験',
          RIGHT: '手紙や言葉が一番うれしい',
        },
        matchRule: 'exact',
      },
    ],
    recommendedMyAnswers: {
      promo_v1: 'LEFT',
      promo_v2: 'DOWN',
      promo_v3: 'LEFT',
    },
    recommendedPartnerMismatchAnswers: {
      promo_v1: 'DOWN',
      promo_v2: 'UP',
      promo_v3: 'LEFT',
    },
    recommendedPartnerMatchAnswers: {
      promo_v1: 'LEFT',
      promo_v2: 'DOWN',
      promo_v3: 'LEFT',
    },
  },
  {
    id: 'what_if_fun',
    label: 'もしも・妄想系',
    description: '付き合いたて〜夫婦までライトに盛り上がる妄想系3問',
    questions: [
      {
        id: 'promo_w1',
        categoryKey: 'money_future',
        category: 'お金・将来',
        title: '宝くじが当たったら最初に何する？',
        choices: {
          UP: '仕事を辞めて世界一周',
          DOWN: 'まずは全額しっかり貯金',
          LEFT: '理想のマイホームを建てる',
          RIGHT: '贅沢ディナーでお祝い',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_w2',
        categoryKey: 'food',
        category: '食・好み',
        title: '夜中に急に食べたくなるのは？',
        choices: {
          UP: 'こってりラーメン',
          DOWN: 'コンビニスイーツ',
          LEFT: 'ポテトチップス',
          RIGHT: 'お茶漬けであっさり',
        },
        matchRule: 'exact',
      },
      {
        id: 'promo_w3',
        categoryKey: 'lifestyle',
        category: '暮らし',
        title: 'ふたりで暮らすなら理想のエリアは？',
        choices: {
          UP: '駅近で便利な都心',
          DOWN: '自然が多い静かな郊外',
          LEFT: '海の近くの街',
          RIGHT: 'カフェが多いおしゃれな街',
        },
        matchRule: 'exact',
      },
    ],
    recommendedMyAnswers: {
      promo_w1: 'LEFT',
      promo_w2: 'UP',
      promo_w3: 'RIGHT',
    },
    recommendedPartnerMismatchAnswers: {
      promo_w1: 'DOWN',
      promo_w2: 'DOWN',
      promo_w3: 'RIGHT',
    },
    recommendedPartnerMatchAnswers: {
      promo_w1: 'LEFT',
      promo_w2: 'UP',
      promo_w3: 'RIGHT',
    },
  },
];

const DIRECTIONS: readonly SwipeDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map((n) => Number(n));
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export interface PromoDemoHistoryBundle {
  historyDays: HistoryDayItem[];
  calendarDays: Record<string, CalendarDaySummary>;
  pairStats: PairStats;
  pairStartDate: string;
}

/**
 * カレンダー・履歴・月間/年間リキャップ撮影用のリアルなデモ履歴を生成する
 */
export function buildPromoDemoHistory(
  todayDate: string,
  totalDaysCount = 64,
  streakOverride?: number | null
): PromoDemoHistoryBundle {
  const bundled = getBundledQuestions();
  const safeCount = Math.max(7, Math.min(180, Math.floor(totalDaysCount)));
  const historyDays: HistoryDayItem[] = [];
  const calendarDays: Record<string, CalendarDaySummary> = {};

  for (let offset = 0; offset < safeCount; offset += 1) {
    const quizDate = shiftIsoDate(todayDate, -offset);
    // 撮影映えするよう、直近は連続回答・途中に数日だけ未回答日を混ぜてリアルさを出す
    const isGapDay = offset >= 18 && offset % 11 === 5;
    if (isGapDay) {
      calendarDays[quizDate] = {
        quizDate,
        totalQuestions: 3,
        myAnsweredCount: 0,
        partnerAnsweredCount: 3,
        isMyCompleted: false,
        isPartnerCompleted: true,
        isRevealed: false,
      };
      continue;
    }

    const dayQuestions: Question[] = [];
    for (let qIdx = 0; qIdx < 3; qIdx += 1) {
      const idx = (offset * 3 + qIdx) % bundled.length;
      dayQuestions.push(bundled[idx]);
    }

    const items = dayQuestions.map((q, qIdx) => {
      const seed = offset * 7 + qIdx * 13;
      const myAnswer = DIRECTIONS[seed % 4];
      // 約70%一致・30%不一致にして自然な相性バランスにする
      const shouldMatch = (seed + qIdx) % 10 < 7;
      const partnerAnswer = shouldMatch
        ? q.matchRule === 'mirror_up_down' && (myAnswer === 'UP' || myAnswer === 'DOWN')
          ? myAnswer === 'UP'
            ? 'DOWN'
            : 'UP'
          : myAnswer
        : DIRECTIONS[(seed + 1) % 4];

      return {
        question: q,
        myAnswer,
        partnerAnswer,
        isMatched: evaluateMatch(q, myAnswer, partnerAnswer),
      };
    });

    historyDays.push({
      quizDate,
      totalQuestions: 3,
      myAnsweredCount: 3,
      partnerAnsweredCount: 3,
      isMyCompleted: true,
      isPartnerCompleted: true,
      isRevealed: true,
      isPremiumUnlocked: false,
      canAnswerPastDay: false,
      isLockedPastDay: false,
      items,
    });

    calendarDays[quizDate] = {
      quizDate,
      totalQuestions: 3,
      myAnsweredCount: 3,
      partnerAnsweredCount: 3,
      isMyCompleted: true,
      isPartnerCompleted: true,
      isRevealed: true,
    };
  }

  const pairStartDate = shiftIsoDate(todayDate, -safeCount);
  const computed = computePairStats({
    effectiveCalendarDays: calendarDays,
    historyDays,
    hasPair: true,
    pairStartDate,
    todayDate,
    isMyCompleted: true,
    isPartnerCompleted: true,
    todayMatchDetails: historyDays[0]?.items ?? [],
    otherCategoryLabel: 'その他',
  });
  const pairStats: PairStats = {
    ...computed,
    totalRevealedDays: Math.max(computed.totalRevealedDays, totalDaysCount),
    currentStreak:
      typeof streakOverride === 'number' && Number.isFinite(streakOverride)
        ? Math.max(0, Math.floor(streakOverride))
        : computed.currentStreak,
  };

  return {
    historyDays,
    calendarDays,
    pairStats,
    pairStartDate,
  };
}

/**
 * 「二人の質問」画面撮影用のデモカスタム質問データ
 */
export function buildPromoDemoCustomQuestions(todayDate: string): CustomQuestionItem[] {
  const yesterday = shiftIsoDate(todayDate, -1);
  return [
    {
      id: 'promo-custom-1',
      pairId: 'promo-pair-id',
      createdBy: 'promo-partner',
      isMine: false,
      categoryKey: 'travel',
      title: '次の連休、どっちに行ってみたい？',
      choices: {
        UP: '京都で食べ歩き',
        DOWN: '軽井沢でコテージ泊',
        LEFT: '沖縄で海を眺める',
        RIGHT: '箱根で温泉めぐり',
      },
      matchRule: 'exact',
      scheduledDate: todayDate,
      createdAt: `${todayDate}T09:00:00Z`,
      updatedAt: `${todayDate}T09:00:00Z`,
      myAnswer: null,
      partnerAnswer: 'DOWN',
      partnerAnswered: true,
      isRevealed: false,
    },
    {
      id: 'promo-custom-2',
      pairId: 'promo-pair-id',
      createdBy: 'promo-me',
      isMine: true,
      categoryKey: 'food',
      title: '今週末の夜ごはん、何が食べたい？',
      choices: {
        UP: 'おうちで手巻き寿司',
        DOWN: '近所のイタリアン',
        LEFT: 'とろとろオムライス',
        RIGHT: '焼肉でお疲れさま会',
      },
      matchRule: 'exact',
      scheduledDate: yesterday,
      createdAt: `${yesterday}T11:30:00Z`,
      updatedAt: `${yesterday}T18:20:00Z`,
      myAnswer: 'DOWN',
      partnerAnswer: 'DOWN',
      partnerAnswered: true,
      isRevealed: true,
    },
  ];
}

/**
 * AI相性診断レポート画面撮影用のリアルなデモレポート
 */
export function buildPromoDemoAiReport(
  myName: string,
  partnerName: string,
  analyzedDays: number
): PairAiReportRecord {
  const days = Math.max(14, analyzedDays);
  return {
    id: 'promo-ai-report-latest',
    locale: 'ja',
    analyzedDays: days,
    analyzedAnswers: days * 3,
    modelUsed: 'gemini-2.5-flash',
    createdAt: new Date().toISOString(),
    report: {
      reportType: 'compatibility',
      customQuestionsIncluded: true,
      overallScore: 86,
      myType: {
        tag: 'マイペース癒やし派',
        desc: `${myName}さんは、おうち時間や穏やかなペースを大切にしながら、相手の気持ちに寄り添おうとするタイプです。`,
      },
      partnerType: {
        tag: 'ワクワク行動派',
        desc: `${partnerName}さんは、新しいお出かけや小さなイベントを提案して、ふたりの日常に彩りを作るのが得意なタイプです。`,
      },
      chemistrySummary:
        '休日の過ごし方では「家でゆっくり」と「外へお出かけ」で好みが分かれやすいものの、愛情表現や食の好みが非常に近く、お互いの違いを面白がりながら補い合える好相性なペアです。',
      riskPoints: [
        {
          title: '休日のペース配分のすれ違い',
          level: 'medium',
          desc: '疲れている週末に「外に出たい」と「家で休みたい」がぶつかりやすい傾向があります。',
          advice: '土曜はお出かけ・日曜はおうちデーなど、あらかじめ半日ずつ役割を決めるとお互いに満足度が上がります。',
        },
        {
          title: 'ケンカ後のクールダウン時間',
          level: 'low',
          desc: 'すぐ話したいタイミングと、少し気持ちを整理したいタイミングに数時間の差が出やすいようです。',
          advice: '「30分だけ落ち着いてから話そう」と時間を区切る一言を添えると安心感が生まれます。',
        },
      ],
      nextActionTip:
        '今週末は「おうちで映画を1本観たあと、近所の気になっていたカフェに散歩する」ハイブリッドプランがおすすめです。',
    },
  };
}

/**
 * 課金状態シミュレーション用の PairEntitlement を生成
 */
export function buildPromoEntitlement(params: {
  billingMode: 'free' | 'premium_me' | 'premium_partner';
  billingPlan: 'monthly' | 'yearly';
  pairStartDate: string;
  revealedDaysCount: number;
  latestReport: PairAiReportRecord | null;
}): PairEntitlement {
  const { billingMode, billingPlan, pairStartDate, revealedDaysCount, latestReport } = params;
  const isPremium = billingMode !== 'free';
  const paidByMe = billingMode === 'premium_me';
  const paidByPartner = billingMode === 'premium_partner';
  const expires = new Date();
  expires.setMonth(expires.getMonth() + (billingPlan === 'yearly' ? 12 : 1));

  return {
    hasPair: true,
    isPremium,
    paidByMe,
    paidByPartner,
    status: isPremium ? 'active' : 'free',
    productId: isPremium
      ? billingPlan === 'yearly'
        ? 'kotaeai_premium_yearly'
        : 'kotaeai_premium_monthly'
      : null,
    expiresAt: isPremium ? expires.toISOString() : null,
    willRenew: isPremium,
    pairStartDate,
    revealedDaysCount,
    pastPartnerOnlyDaysCount: 3,
    pastUnansweredDaysCount: 4,
    analyzableDaysCount: Math.max(14, revealedDaysCount),
    latestReport: isPremium ? latestReport : null,
  };
}

import {
  computeCoupleTreeProgress,
  getTreeStageGrowthFraction,
  pickTreeSpecies,
  type CoupleTreeProgress,
  type TreeSpeciesId,
} from '../constants/coupleTree';
import type { KotaeaiWidgetProps, WidgetStatusKind } from './widgetTypes';

export type WidgetTranslationKey =
  | 'widget.brand'
  | 'widget.streak'
  | 'widget.treeLabel'
  | 'widget.status.lockedTitle'
  | 'widget.status.lockedSub'
  | 'widget.status.unpairedTitle'
  | 'widget.status.unpairedSub'
  | 'widget.status.partnerAnsweredTitle'
  | 'widget.status.partnerAnsweredSub'
  | 'widget.status.todayReadyTitle'
  | 'widget.status.todayReadySub'
  | 'widget.status.waitingPartnerTitle'
  | 'widget.status.waitingPartnerSub'
  | 'widget.status.bothCompletedTitle'
  | 'widget.status.bothCompletedSub';

export interface WidgetSnapshotInput {
  hasPair: boolean;
  pairId: string | null;
  isMyCompleted: boolean;
  isPartnerCompleted: boolean;
  currentStreak: number;
  totalRevealedDays: number;
  isAppLockEnabled: boolean;
  t: (key: WidgetTranslationKey, options?: { count?: number }) => string;
}

const APP_SCHEME = 'couple-swipe-app://';

/**
 * ふたりの木の成長段階と樹種から、ウィジェット用の控えめな絵文字アイコンを返す。
 */
export function getWidgetTreeEmoji(
  progress: CoupleTreeProgress,
  species: TreeSpeciesId
): string {
  const days = progress.daysInCurrentTree;
  if (days <= 2) return '🌱';
  if (days <= 9) return '🌿';
  if (days < 40) return '🌳';

  switch (species) {
    case 'sakura':
      return '🌸';
    case 'maple':
      return '🍁';
    case 'winter':
      return '❄️';
    case 'broadleaf':
    default:
      return '🌳';
  }
}

/**
 * ホーム画面ウィジェット用スナップショットを構築する純粋関数。
 *
 * プライバシー設計:
 * - 質問文や回答内容は一切出力しない
 * - アプリロック有効時はステータス・連続日数・木の進捗もすべて伏せ、ホーム（ロック画面）のみへ遷移させる
 */
export function buildKotaeaiWidgetSnapshot(input: WidgetSnapshotInput): KotaeaiWidgetProps {
  const {
    hasPair,
    pairId,
    isMyCompleted,
    isPartnerCompleted,
    currentStreak,
    totalRevealedDays,
    isAppLockEnabled,
    t,
  } = input;

  const brandLabel = t('widget.brand');

  // アプリロック有効時: 最小限のプライバシー保護表示のみ
  if (isAppLockEnabled) {
    return {
      statusKind: 'locked',
      isPrivacyMasked: true,
      brandLabel,
      headline: t('widget.status.lockedTitle'),
      subtext: t('widget.status.lockedSub'),
      streakText: '',
      treeLabel: '',
      treeEmoji: '🔒',
      treeFractionText: '',
      treeProgress: 0,
      deepLinkUrl: APP_SCHEME,
    };
  }

  // 未ペア時
  if (!hasPair) {
    return {
      statusKind: 'unpaired',
      isPrivacyMasked: false,
      brandLabel,
      headline: t('widget.status.unpairedTitle'),
      subtext: t('widget.status.unpairedSub'),
      streakText: '',
      treeLabel: t('widget.treeLabel'),
      treeEmoji: '🌱',
      treeFractionText: '0/1',
      treeProgress: 0,
      deepLinkUrl: APP_SCHEME,
    };
  }

  // ペア連携済み: 今日のステータス判定
  let statusKind: WidgetStatusKind;
  let headline: string;
  let subtext: string;
  let deepLinkUrl: string;

  if (isMyCompleted && isPartnerCompleted) {
    statusKind = 'both_completed';
    headline = t('widget.status.bothCompletedTitle');
    subtext = t('widget.status.bothCompletedSub');
    deepLinkUrl = `${APP_SCHEME}result`;
  } else if (isMyCompleted && !isPartnerCompleted) {
    statusKind = 'waiting_partner';
    headline = t('widget.status.waitingPartnerTitle');
    subtext = t('widget.status.waitingPartnerSub');
    deepLinkUrl = `${APP_SCHEME}waiting`;
  } else if (!isMyCompleted && isPartnerCompleted) {
    statusKind = 'partner_answered';
    headline = t('widget.status.partnerAnsweredTitle');
    subtext = t('widget.status.partnerAnsweredSub');
    deepLinkUrl = `${APP_SCHEME}quiz`;
  } else {
    statusKind = 'today_ready';
    headline = t('widget.status.todayReadyTitle');
    subtext = t('widget.status.todayReadySub');
    deepLinkUrl = `${APP_SCHEME}quiz`;
  }

  const safeStreak = Math.max(0, Math.floor(Number.isFinite(currentStreak) ? currentStreak : 0));
  const streakText = safeStreak > 0 ? t('widget.streak', { count: safeStreak }) : '';

  const treeProgressInfo = computeCoupleTreeProgress(totalRevealedDays);
  const fraction = getTreeStageGrowthFraction(treeProgressInfo);
  const species = pickTreeSpecies(pairId, treeProgressInfo.currentTreeNumber);
  const treeEmoji = getWidgetTreeEmoji(treeProgressInfo, species);
  const treeProgress =
    fraction.target > 0
      ? Math.min(1, Math.max(0, fraction.current / fraction.target))
      : 0;

  return {
    statusKind,
    isPrivacyMasked: false,
    brandLabel,
    headline,
    subtext,
    streakText,
    treeLabel: t('widget.treeLabel'),
    treeEmoji,
    treeFractionText: fraction.label,
    treeProgress,
    deepLinkUrl,
  };
}

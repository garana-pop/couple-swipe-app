export const KOTAEAI_WIDGET_NAME = 'KotaeaiStatusWidget';

export type WidgetStatusKind =
  | 'locked'
  | 'unpaired'
  | 'partner_answered'
  | 'today_ready'
  | 'waiting_partner'
  | 'both_completed';

/**
 * Android ホーム画面ウィジェットに渡すシリアライズ可能なスナップショット。
 * プライバシー保護のため、質問文や回答内容は一切含めません。
 */
export interface KotaeaiWidgetProps {
  statusKind: WidgetStatusKind;
  isPrivacyMasked: boolean;
  brandLabel: string;
  headline: string;
  subtext: string;
  streakText: string;
  treeLabel: string;
  treeEmoji: string;
  treeFractionText: string;
  /** 0.0 〜 1.0 */
  treeProgress: number;
  deepLinkUrl: string;
}

/**
 * アプリ初回起動前やデータ未同期時の安全なデフォルト表示。
 */
export const DEFAULT_KOTAEAI_WIDGET_PROPS: KotaeaiWidgetProps = {
  statusKind: 'today_ready',
  isPrivacyMasked: false,
  brandLabel: 'Kotaeai',
  headline: 'Kotaeai',
  subtext: 'Tap to open',
  streakText: '',
  treeLabel: '',
  treeEmoji: '🌱',
  treeFractionText: '',
  treeProgress: 0,
  deepLinkUrl: 'couple-swipe-app://',
};

import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Web やネイティブモジュール未リンク環境でも安全にフォールバックする触覚フィードバックヘルパー。
 * animate-expo の原則に従い、1イベントにつき1回・視覚フィードバックと同フレームで発火する用途に限定する。
 */
export function triggerSelectionHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    // ネイティブ未対応環境では静かに無視
  }
}

export function triggerImpactLightHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // ネイティブ未対応環境では静かに無視
  }
}

export function triggerImpactMediumHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    // ネイティブ未対応環境では静かに無視
  }
}

export function triggerSuccessHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    // ネイティブ未対応環境では静かに無視
  }
}

export function triggerErrorHaptic(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  } catch {
    // ネイティブ未対応環境では静かに無視
  }
}

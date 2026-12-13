import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { buildKotaeaiWidgetSnapshot, type WidgetSnapshotInput } from './widgetSnapshot';
import type { KotaeaiWidgetProps } from './widgetTypes';

type WidgetInstance = {
  updateSnapshot: (props: KotaeaiWidgetProps) => void;
};

let cachedWidgetInstance: WidgetInstance | null | undefined;
let lastSyncedPayload: string | null = null;

function isAndroidWidgetRuntimeAvailable(): boolean {
  if (Platform.OS !== 'android') return false;
  // Expo Go には expo-widgets のネイティブモジュールが含まれないためスキップする
  if (Constants.executionEnvironment === 'storeClient') return false;
  try {
    return requireOptionalNativeModule('ExpoWidgets') != null;
  } catch {
    return false;
  }
}

function getWidgetInstance(): WidgetInstance | null {
  if (cachedWidgetInstance !== undefined) {
    return cachedWidgetInstance;
  }
  if (!isAndroidWidgetRuntimeAvailable()) {
    cachedWidgetInstance = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../widgets/KotaeaiStatusWidget') as { default?: WidgetInstance };
    cachedWidgetInstance = mod?.default ?? null;
  } catch {
    cachedWidgetInstance = null;
  }
  return cachedWidgetInstance;
}

/**
 * Android ホーム画面ウィジェットへ最新スナップショットを安全に反映する。
 * Expo Go・Web・iOS・古い開発ビルドでは何もせず静かに終了する。
 */
export function syncKotaeaiAndroidWidget(input: WidgetSnapshotInput): void {
  const widget = getWidgetInstance();
  if (!widget) return;

  const snapshot = buildKotaeaiWidgetSnapshot(input);
  const serialized = JSON.stringify(snapshot);
  if (serialized === lastSyncedPayload) {
    return;
  }

  try {
    widget.updateSnapshot(snapshot);
    lastSyncedPayload = serialized;
  } catch {
    // ウィジェット更新失敗でアプリ本体のUXを阻害しない
  }
}

const withAndroidWidgets =
  require('expo-widgets/plugin/build/android/withAndroidWidgets').default;

/**
 * Android 向けにのみ expo-widgets のネイティブ設定（AppWidgetProvider・XML・Manifest）を適用する
 * ローカル Config Plugin。
 *
 * expo-widgets 標準プラグインは iOS bundleIdentifier があると iOS 側にも Widget Extension
 * (ExpoWidgetsTarget) と App Group を自動追加するため、Android 先行対応の段階では
 * Android 専用プラグインのみを呼び出し、既存の iOS EAS ビルドに影響が出ないようにしています。
 */
function withAndroidOnlyWidgets(config, props = {}) {
  const widgets = Array.isArray(props.widgets) ? props.widgets : [];
  return withAndroidWidgets(config, {
    enablePushNotifications: Boolean(props.enablePushNotifications),
    widgets,
  });
}

module.exports = withAndroidOnlyWidgets;

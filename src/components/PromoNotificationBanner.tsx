import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IS_PROMO_STUDIO_ENABLED, usePromoMode } from '../context/PromoModeContext';
import { useTheme } from '../context/ThemeContext';

/**
 * 撮影用：画面上部からスライドダウンする擬似プッシュ通知バナー。
 * 待機画面（秘密ロック）→ 通知タップ → 結果画面同時開封のカットを1台のエミュレータで収録するための演出用。
 */
export const PromoNotificationBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { isAvailable, notificationBanner, dismissNotificationBanner } = usePromoMode();
  const [translateY] = useState(() => new Animated.Value(-140));

  const isVisible = Boolean(IS_PROMO_STUDIO_ENABLED && isAvailable && notificationBanner?.visible);

  useEffect(() => {
    if (!isVisible) {
      translateY.setValue(-140);
      return;
    }

    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      friction: 8,
      tension: 65,
    }).start();
  }, [isVisible, translateY]);

  if (!isVisible || !notificationBanner) {
    return null;
  }

  const handlePress = () => {
    const target = notificationBanner.targetRoute;
    dismissNotificationBanner();
    router.replace(target);
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        {
          paddingTop: insets.top + 8,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        style={[
          styles.banner,
          {
            backgroundColor: isDark ? '#2A2522' : '#FFFFFF',
            borderColor: isDark ? '#423A35' : '#E8DFD5',
          },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: colors.primary }]}>
          <Ionicons name="heart" size={16} color="#FFFFFF" />
        </View>
        <View style={styles.textWrap}>
          <View style={styles.titleRow}>
            <Text style={[styles.appName, { color: colors.text }]} numberOfLines={1}>
              {notificationBanner.title}
            </Text>
            <Text style={[styles.timeText, { color: colors.textLight }]}>たった今</Text>
          </View>
          <Text style={[styles.bodyText, { color: colors.textMuted }]} numberOfLines={2}>
            {notificationBanner.body}
          </Text>
        </View>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            dismissNotificationBanner();
          }}
          hitSlop={10}
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={16} color={colors.textLight} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    paddingHorizontal: 12,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  appName: {
    fontSize: 13,
    fontWeight: '800',
  },
  timeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  bodyText: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  closeBtn: {
    padding: 4,
  },
});

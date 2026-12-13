import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { completeAuthFromUrl, isOAuthFlowPending } from '../../lib/auth';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';

/**
 * OAuth リダイレクト（couple-swipe-app://auth/callback）で開かれた場合の受け口画面
 * セキュリティ対策:
 * - 自アプリ起点の OAuth 進行中かつ PKCE code を含む場合のみ処理し、外部からのトークン注入を遮断
 */
export default function AuthCallbackScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const url = Linking.useLinkingURL();

  useEffect(() => {
    let active = true;
    async function finalize() {
      if (url && url.includes('code=') && isOAuthFlowPending()) {
        await completeAuthFromUrl(url);
      }
      if (active) {
        router.replace('/settings');
      }
    }
    void finalize();
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <SafeAreaView style={styles.container}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.text}>{t('authCallback.completing')}</Text>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingHorizontal: 24,
    },
    text: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 21,
    },
  });

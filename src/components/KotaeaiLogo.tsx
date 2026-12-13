import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';

/**
 * ホーム画面ヘッダー用の「Kotaeai」ブランドロゴ
 * （重なり合う2枚のカードモチーフ＋温かみのあるスタイリッシュなワードマーク）
 */
export const KotaeaiLogo: React.FC = () => {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container} accessible accessibilityLabel="Kotaeai">
      {/* 重なる2枚のカードモチーフ（アプリアイコンと統一） */}
      <View style={styles.markWrap}>
        <View style={styles.cardBack} />
        <View style={styles.cardFront}>
          <View style={styles.cardFrontDot} />
        </View>
      </View>

      {/* ワードマーク（Kotae + アクセントカラーの ai + さりげないドット） */}
      <View style={styles.wordmarkRow}>
        <Text style={styles.wordPrimary}>Kotae</Text>
        <Text style={styles.wordAccent}>ai</Text>
        <View style={styles.endDot} />
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
    },
    markWrap: {
      width: 26,
      height: 24,
      position: 'relative',
      justifyContent: 'center',
      alignItems: 'center',
    },
    cardBack: {
      position: 'absolute',
      left: 1,
      top: 3,
      width: 15,
      height: 18,
      borderRadius: 5,
      backgroundColor: isDark ? '#5A3A30' : '#F2C1AC',
      borderWidth: 1,
      borderColor: isDark ? '#784E40' : '#E5A38A',
      transform: [{ rotate: '-11deg' }],
    },
    cardFront: {
      position: 'absolute',
      right: 1,
      top: 2,
      width: 16,
      height: 19,
      borderRadius: 5,
      backgroundColor: colors.primary,
      borderWidth: 1.2,
      borderColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      transform: [{ rotate: '8deg' }],
      shadowColor: isDark ? '#000000' : '#8E4A36',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.35 : 0.18,
      shadowRadius: 3,
      elevation: 2,
    },
    cardFrontDot: {
      width: 4.5,
      height: 4.5,
      borderRadius: 2.5,
      backgroundColor: '#FFF7F2',
    },
    wordmarkRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      paddingTop: 2,
    },
    wordPrimary: {
      fontSize: 23,
      lineHeight: 27,
      color: colors.text,
      letterSpacing: 1.1,
      fontFamily: 'JosefinSans-Light',
      includeFontPadding: false,
    },
    wordAccent: {
      fontSize: 23,
      lineHeight: 27,
      color: colors.primary,
      letterSpacing: 1.1,
      fontFamily: 'JosefinSans-Regular',
      includeFontPadding: false,
    },
    endDot: {
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.secondary,
      marginLeft: 2,
      marginBottom: 1,
    },
  });

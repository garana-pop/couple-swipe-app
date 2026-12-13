import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { useTranslation } from 'react-i18next';
import { useAppLock } from '../context/AppLockContext';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { AppLockAuthKind } from '../lib/appLock';
import { KotaeaiLogo } from './KotaeaiLogo';

function getUnlockIconName(kind: AppLockAuthKind): keyof typeof Ionicons.glyphMap {
  switch (kind) {
    case 'face':
      return 'scan-outline';
    case 'fingerprint':
      return 'finger-print-outline';
    case 'iris':
      return 'eye-outline';
    default:
      return 'lock-open-outline';
  }
}

export const AppLockOverlay: React.FC = () => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const {
    isReady,
    isLocked,
    isOverlayVisible,
    isAuthenticating,
    availability,
    authErrorReason,
    unlockApp,
    disableAppLock,
  } = useAppLock();

  const handleOpenDeviceSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
    } catch {
      // 端末設定画面を開けない環境では無視
    }
  }, []);

  const handleDisableUnenrolledLock = useCallback(() => {
    void disableAppLock({ skipAuthIfUnenrolled: true });
  }, [disableAppLock]);

  const handleAndroidBackNoop = useCallback(() => {
    // ロック中はハードウェア戻るボタンによる解除を禁止する
  }, []);

  if (!isOverlayVisible) {
    return null;
  }

  const isNotEnrolledRecovery =
    isReady && isLocked && authErrorReason === 'not_enrolled' && !availability.canUseAppLock;
  const showInteractiveLock = isReady && isLocked;

  const statusMessage = (() => {
    if (!showInteractiveLock || !authErrorReason) return null;
    switch (authErrorReason) {
      case 'cancelled':
        return t('appLock.screen.cancelledHint');
      case 'lockout':
        return t('appLock.screen.lockoutHint');
      case 'not_enrolled':
        return t('appLock.screen.notEnrolledHint');
      case 'failed':
        return t('appLock.screen.failedHint');
      default:
        return null;
    }
  })();

  const isWarningStatus =
    authErrorReason === 'lockout' || authErrorReason === 'not_enrolled' || authErrorReason === 'failed';

  const overlayContent = (
    <View
      style={[
        styles.surface,
        {
          paddingTop: Math.max(insets.top, 24) + 24,
          paddingBottom: Math.max(insets.bottom, 24) + 24,
          paddingLeft: Math.max(insets.left, 24),
          paddingRight: Math.max(insets.right, 24),
        },
      ]}
      accessibilityViewIsModal
    >
      <View style={styles.brandWrap}>
        <KotaeaiLogo />
      </View>

      {showInteractiveLock ? (
        <View style={styles.centerBlock}>
          <View style={styles.haloOuter}>
            <View style={[styles.lockCircle, shadows.cardSmall]}>
              <Ionicons
                name={isAuthenticating ? 'lock-open-outline' : 'lock-closed'}
                size={34}
                color={colors.primary}
              />
            </View>
          </View>

          <Text style={styles.title}>{t('appLock.screen.title')}</Text>
          <Text style={styles.subtitle}>{t('appLock.screen.subtitle')}</Text>

          {statusMessage ? (
            <View
              style={[
                styles.noticeCard,
                isWarningStatus ? styles.noticeCardWarn : styles.noticeCardMuted,
              ]}
            >
              <Ionicons
                name={isWarningStatus ? 'alert-circle-outline' : 'information-circle-outline'}
                size={18}
                color={isWarningStatus ? colors.primaryDark : colors.textMuted}
                style={styles.noticeIcon}
              />
              <Text
                style={[
                  styles.noticeText,
                  isWarningStatus ? styles.noticeTextWarn : styles.noticeTextMuted,
                ]}
              >
                {statusMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.actionsWrap}>
            {isNotEnrolledRecovery ? (
              <>
                <TouchableOpacity
                  style={[styles.primaryButton, shadows.cardSmall]}
                  activeOpacity={0.85}
                  onPress={() => void handleOpenDeviceSettings()}
                >
                  <Ionicons name="settings-outline" size={19} color="#FFFFFF" />
                  <Text style={styles.primaryButtonText}>
                    {t('appLock.screen.openSettingsButton')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryButton}
                  activeOpacity={0.8}
                  disabled={isAuthenticating}
                  onPress={handleDisableUnenrolledLock}
                >
                  <Text style={styles.secondaryButtonText}>
                    {t('appLock.screen.disableAndOpenButton')}
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  shadows.cardSmall,
                  isAuthenticating && styles.primaryButtonDisabled,
                ]}
                activeOpacity={0.85}
                disabled={isAuthenticating}
                onPress={() => void unlockApp()}
              >
                {isAuthenticating ? (
                  <>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.primaryButtonText}>
                      {t('appLock.screen.authenticating')}
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons
                      name={getUnlockIconName(availability.primaryKind)}
                      size={20}
                      color="#FFFFFF"
                    />
                    <Text style={styles.primaryButtonText}>
                      {t('appLock.screen.unlockButton')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : (
        <View style={styles.coverCenter}>
          <View style={styles.coverLockPill}>
            <Ionicons name="lock-closed" size={16} color={colors.textMuted} />
          </View>
        </View>
      )}
    </View>
  );

  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{overlayContent}</FullWindowOverlay>;
  }

  if (Platform.OS === 'android') {
    return (
      <>
        {/* 即時フレームで背面の画面内容露出を防ぐフォールバック背景 */}
        <View style={styles.backdrop} pointerEvents="auto" />
        {/* 既存の他モーダルより前面に描画し、ハードウェア戻るボタンを遮断 */}
        <Modal
          visible
          transparent={false}
          animationType="none"
          statusBarTranslucent
          hardwareAccelerated
          onRequestClose={handleAndroidBackNoop}
        >
          {overlayContent}
        </Modal>
      </>
    );
  }

  return <View style={styles.backdrop}>{overlayContent}</View>;
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    zIndex: 9999,
    elevation: 9999,
  },
  surface: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 12,
  },
  centerBlock: {
    flex: 1,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 32,
  },
  haloOuter: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: isDark ? 'rgba(230, 125, 99, 0.16)' : 'rgba(224, 109, 83, 0.11)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  lockCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13.5,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  noticeCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 20,
    borderWidth: 1,
  },
  noticeCardMuted: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  noticeCardWarn: {
    backgroundColor: colors.primaryLight,
    borderColor: isDark ? '#5C3A32' : '#EFC6B8',
  },
  noticeIcon: {
    marginTop: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  noticeTextMuted: {
    color: colors.textMuted,
  },
  noticeTextWarn: {
    color: colors.primaryDark,
    fontWeight: '600',
  },
  actionsWrap: {
    width: '100%',
    gap: 10,
  },
  primaryButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 20,
  },
  primaryButtonDisabled: {
    opacity: 0.78,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryButton: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
  },
  coverCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 40,
  },
  coverLockPill: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  });

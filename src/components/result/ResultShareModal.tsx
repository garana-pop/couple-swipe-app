import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { showAlert } from '../../lib/alert';
import { runWithAppLockBypass } from '../../lib/appLock';
import { APP_DISPLAY_NAME, APP_SHORT_NAME } from '../../lib/links';
import {
  captureViewAsPng,
  type CaptureViewRef,
  isNativeImageCaptureSupported,
  safeReleaseCapture,
} from '../../lib/viewShot';

interface ResultShareModalProps {
  visible: boolean;
  isPastResult: boolean;
  shortTargetDate: string;
  myName: string;
  partnerName: string;
  percentage: number;
  matchedCount: number;
  total: number;
  currentStreak: number;
  overallComment: string;
  onClose: () => void;
  onShareText: () => Promise<void>;
}

export const ResultShareModal = React.memo(function ResultShareModal({
  visible,
  isPastResult,
  shortTargetDate,
  myName,
  partnerName,
  percentage,
  matchedCount,
  total,
  currentStreak,
  overallComment,
  onClose,
  onShareText,
}: ResultShareModalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [sharingImage, setSharingImage] = useState(false);

  const shareCardCaptureRef = useRef<CaptureViewRef | null>(null);
  const lastCapturedUriRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      safeReleaseCapture(lastCapturedUriRef.current);
      lastCapturedUriRef.current = null;
    };
  }, []);

  const handleShareImage = async () => {
    if (sharingImage) return;
    if (!isNativeImageCaptureSupported) {
      await onShareText();
      return;
    }

    setSharingImage(true);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        await onShareText();
        return;
      }

      const prevUri = lastCapturedUriRef.current;
      const uri = await captureViewAsPng(shareCardCaptureRef, 'kotaeai-match-card');
      lastCapturedUriRef.current = uri;
      if (prevUri && prevUri !== uri) {
        safeReleaseCapture(prevUri);
      }

      await runWithAppLockBypass(
        () =>
          Sharing.shareAsync(uri, {
            mimeType: 'image/png',
            UTI: 'public.png',
            dialogTitle: t('result.share.imageDialogTitle', { brand: APP_DISPLAY_NAME }),
          }),
        { maxDurationMs: 120_000 }
      );
    } catch {
      showAlert(t('result.share.imageErrorTitle'), t('result.share.imageErrorBody'));
    } finally {
      setSharingImage(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.shareModalOverlay,
          {
            paddingTop: Math.max(insets.top + 12, 20),
            paddingBottom: Math.max(insets.bottom + 12, 20),
          },
        ]}
      >
        <Pressable style={styles.shareModalBackdrop} onPress={onClose} />
        <View style={styles.shareModalSheet}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View
              ref={shareCardCaptureRef}
              collapsable={false}
              style={styles.shareCardCaptureFrame}
            >
              <View style={[styles.shareCard, shadows.darkCardFloating]}>
                <View style={styles.shareCardAccent} />
                <View style={styles.shareCardBody}>
                  <View style={styles.shareCardTopRow}>
                    <View style={styles.shareBrandPill}>
                      <Ionicons name="layers-outline" size={11} color={colors.secondary} />
                      <Text style={styles.shareBrandText}>{APP_SHORT_NAME}</Text>
                    </View>
                    <Text style={styles.shareDateText}>{shortTargetDate}</Text>
                  </View>

                  <Text style={styles.sharePairNames} numberOfLines={1}>
                    {myName} & {partnerName}
                  </Text>

                  <View style={styles.shareRing}>
                    <Text
                      style={styles.shareRingLabel}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('result.share.ringLabel')}
                    </Text>
                    <Text style={styles.shareRingPercent}>{percentage}%</Text>
                    <Text
                      style={styles.shareRingSub}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {t('result.matchedFraction', { matched: matchedCount, total })}
                    </Text>
                  </View>

                  {!isPastResult && currentStreak > 0 && (
                    <View style={styles.shareStreakChip}>
                      <Ionicons name="flame" size={13} color={colors.secondary} />
                      <Text style={styles.shareStreakText}>
                        {t('result.share.streak', { count: currentStreak })}
                      </Text>
                    </View>
                  )}

                  <Text style={styles.shareCardComment}>{overallComment}</Text>
                  <Text style={styles.shareCardFooterTag}>
                    {t('result.share.footerTag', { brand: APP_SHORT_NAME })}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={styles.sharePrivacyHint}>{t('result.share.privacyHint')}</Text>

            {isNativeImageCaptureSupported ? (
              <>
                <TouchableOpacity
                  style={[styles.shareActionBtn, sharingImage && styles.shareActionBtnDisabled]}
                  activeOpacity={0.85}
                  disabled={sharingImage}
                  onPress={() => void handleShareImage()}
                >
                  {sharingImage ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="image-outline" size={17} color="#FFFFFF" />
                  )}
                  <Text style={styles.shareActionBtnText}>
                    {sharingImage
                      ? t('result.share.imageSharing')
                      : t('result.share.imageActionBtn')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.shareSecondaryActionBtn}
                  activeOpacity={0.8}
                  disabled={sharingImage}
                  onPress={() => void onShareText()}
                >
                  <Ionicons name="paper-plane-outline" size={15} color={colors.primaryDark} />
                  <Text style={styles.shareSecondaryActionBtnText}>
                    {t('result.share.actionBtn')}
                  </Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={styles.shareActionBtn}
                activeOpacity={0.85}
                onPress={() => void onShareText()}
              >
                <Ionicons name="paper-plane-outline" size={17} color="#FFFFFF" />
                <Text style={styles.shareActionBtnText}>{t('result.share.actionBtn')}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.shareCloseBtn} activeOpacity={0.75} onPress={onClose}>
              <Text style={styles.shareCloseBtnText}>{t('common.close')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    shareModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(24, 18, 15, 0.65)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    },
    shareModalBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    shareModalSheet: {
      width: '100%',
      maxWidth: 368,
      maxHeight: '90%',
      backgroundColor: colors.background,
      borderRadius: 26,
      padding: 18,
      borderWidth: 1,
      borderColor: colors.border,
    },
    shareCardCaptureFrame: {
      backgroundColor: colors.background,
      padding: 8,
      borderRadius: 24,
      marginBottom: 8,
    },
    shareCard: {
      backgroundColor: colors.darkCard,
      borderRadius: 22,
      overflow: 'hidden',
      borderWidth: 1.5,
      borderColor: colors.darkCardBorder,
    },
    shareCardAccent: {
      height: 5,
      backgroundColor: colors.primary,
    },
    shareCardBody: {
      padding: 20,
      alignItems: 'center',
    },
    shareCardTopRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 14,
    },
    shareBrandPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: 'rgba(242, 160, 126, 0.18)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 10,
    },
    shareBrandText: {
      fontSize: 11,
      fontWeight: '800',
      color: colors.secondary,
      letterSpacing: 0.5,
    },
    shareDateText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.darkCardMuted,
    },
    sharePairNames: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.darkCardText,
      marginBottom: 16,
    },
    shareRing: {
      width: 146,
      height: 146,
      borderRadius: 73,
      backgroundColor: 'rgba(255, 255, 255, 0.06)',
      borderWidth: 5,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 10,
      marginBottom: 14,
    },
    shareRingLabel: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.darkCardMuted,
      lineHeight: 15,
    },
    shareRingPercent: {
      fontSize: 38,
      fontWeight: '900',
      color: colors.secondary,
      letterSpacing: -1,
      marginVertical: -2,
    },
    shareRingSub: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.darkCardText,
      textAlign: 'center',
      lineHeight: 16,
    },
    shareStreakChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: 'rgba(217, 117, 89, 0.2)',
      paddingHorizontal: 11,
      paddingVertical: 4,
      borderRadius: 12,
      marginBottom: 10,
    },
    shareStreakText: {
      fontSize: 11.5,
      fontWeight: '800',
      color: colors.secondary,
      lineHeight: 17,
    },
    shareCardComment: {
      fontSize: 12,
      color: colors.darkCardText,
      textAlign: 'center',
      lineHeight: 19,
      marginBottom: 12,
      paddingHorizontal: 4,
    },
    shareCardFooterTag: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.darkCardMuted,
      letterSpacing: 0.4,
      textAlign: 'center',
    },
    sharePrivacyHint: {
      fontSize: 11,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
      marginBottom: 12,
    },
    shareActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.primary,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderRadius: 15,
      marginBottom: 8,
    },
    shareActionBtnDisabled: {
      opacity: 0.7,
    },
    shareActionBtnText: {
      color: '#FFFFFF',
      fontSize: 13.5,
      fontWeight: '800',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 19,
    },
    shareSecondaryActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 14,
      marginBottom: 6,
    },
    shareSecondaryActionBtnText: {
      color: colors.primaryDark,
      fontSize: 12.5,
      fontWeight: '700',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 18,
    },
    shareCloseBtn: {
      alignItems: 'center',
      paddingVertical: 9,
    },
    shareCloseBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textMuted,
      lineHeight: 19,
    },
  });

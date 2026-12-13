import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Modal,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { QrCodeSvg } from '../QrCodeSvg';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { showAlert } from '../../lib/alert';
import { buildRelinkQrPayload } from '../../lib/qrPairing';

interface RelinkCodeModalProps {
  visible: boolean;
  onClose: () => void;
  onIssueRelinkCode: () => Promise<{
    ok: boolean;
    code?: string;
    expiresAt?: string;
    error?: string;
  }>;
}

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const RelinkCodeModal = React.memo(function RelinkCodeModal({
  visible,
  onClose,
  onIssueRelinkCode,
}: RelinkCodeModalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [relinkCode, setRelinkCode] = useState<string | null>(null);
  const [relinkExpiresAt, setRelinkExpiresAt] = useState<string | null>(null);
  const [relinkNowMs, setRelinkNowMs] = useState(() => Date.now());
  const [issuingRelink, setIssuingRelink] = useState(false);
  const [relinkCopied, setRelinkCopied] = useState(false);

  useEffect(() => {
    if (visible) {
      setRelinkCopied(false);
      setRelinkNowMs(Date.now());
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !relinkExpiresAt) return;
    const timer = setInterval(() => {
      setRelinkNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [visible, relinkExpiresAt]);

  const relinkRemainingSec = relinkExpiresAt
    ? Math.max(0, Math.ceil((Date.parse(relinkExpiresAt) - relinkNowMs) / 1000))
    : 0;
  const isRelinkExpired = Boolean(relinkCode && relinkExpiresAt && relinkRemainingSec <= 0);
  const relinkQrPayload = relinkCode ? buildRelinkQrPayload(relinkCode) : '';

  const handleClose = () => {
    if (!issuingRelink) onClose();
  };

  const handleIssue = async () => {
    setIssuingRelink(true);
    try {
      const res = await onIssueRelinkCode();
      if (!res.ok || !res.code) {
        showAlert(t('home.alerts.issueErrorTitle'), res.error ?? t('errors.relinkIssueFailed'));
        return;
      }
      setRelinkCode(res.code);
      setRelinkExpiresAt(res.expiresAt ?? new Date(Date.now() + 5 * 60 * 1000).toISOString());
      setRelinkNowMs(Date.now());
      setRelinkCopied(false);
    } finally {
      setIssuingRelink(false);
    }
  };

  const handleCopy = async () => {
    if (!relinkCode) return;
    await Clipboard.setStringAsync(relinkCode);
    setRelinkCopied(true);
    setTimeout(() => setRelinkCopied(false), 2000);
    showAlert(
      t('home.alerts.relinkCopiedTitle'),
      t('home.alerts.relinkCopiedBody', { code: relinkCode })
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View
        style={[
          styles.confirmOverlay,
          {
            paddingTop: Math.max(insets.top + 12, 20),
            paddingBottom: Math.max(insets.bottom + 12, 20),
          },
        ]}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={[styles.confirmDialog, shadows.cardFloating]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <View style={[styles.confirmIconCircle, { backgroundColor: colors.primaryLight }]}>
              <Ionicons name="key-outline" size={22} color={colors.primaryDark} />
            </View>
            <Text style={styles.confirmTitle}>{t('home.relinkModal.title')}</Text>
            <Text style={styles.confirmMessage}>
              <Text style={styles.relinkBold}>{t('home.relinkModal.messageValidityBold')}</Text>
              {'\n'}
              {t('home.relinkModal.messageGoogleNote')}
            </Text>

            {relinkCode ? (
              <View style={styles.relinkCodeBox}>
                {relinkQrPayload ? (
                  <View style={styles.relinkQrSection}>
                    <View style={styles.relinkQrFrame}>
                      {/* QRコードは読み取り精度維持のため常に白背景＋暗モジュール */}
                      <QrCodeSvg
                        value={relinkQrPayload}
                        size={156}
                        color={isRelinkExpired ? '#B0A59E' : '#2D2522'}
                        backgroundColor="#FFFFFF"
                        ecc="M"
                        border={4}
                        accessibilityLabel={t('home.relinkModal.title')}
                      />
                      {isRelinkExpired ? (
                        <View style={styles.relinkQrExpiredOverlay}>
                          <Ionicons name="lock-closed" size={20} color="#B84A39" />
                          <Text style={styles.relinkQrExpiredLabel}>
                            {t('home.qr.relink.expiredOverlay')}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {!isRelinkExpired ? (
                      <Text style={styles.relinkQrCaption}>{t('home.qr.relink.label')}</Text>
                    ) : null}
                  </View>
                ) : null}

                <Text
                  style={[
                    styles.relinkCodeValue,
                    isRelinkExpired && styles.relinkCodeValueExpired,
                  ]}
                  selectable
                >
                  {relinkCode}
                </Text>
                <View
                  style={[styles.relinkTimerPill, isRelinkExpired && styles.relinkTimerPillExpired]}
                >
                  <Ionicons
                    name={isRelinkExpired ? 'alert-circle-outline' : 'time-outline'}
                    size={13}
                    color={isRelinkExpired ? colors.dangerText : colors.successText}
                  />
                  <Text
                    style={[
                      styles.relinkTimerText,
                      isRelinkExpired && styles.relinkTimerTextExpired,
                    ]}
                  >
                    {isRelinkExpired
                      ? t('home.relinkModal.expired')
                      : t('home.relinkModal.remaining', {
                          time: formatCountdown(relinkRemainingSec),
                        })}
                  </Text>
                </View>

                <View style={styles.relinkActionStack}>
                  <TouchableOpacity
                    style={[
                      styles.relinkPrimaryBtn,
                      isRelinkExpired && styles.relinkPrimaryBtnDisabled,
                    ]}
                    activeOpacity={0.85}
                    disabled={isRelinkExpired || issuingRelink}
                    onPress={() => void handleCopy()}
                  >
                    <Ionicons
                      name={relinkCopied ? 'checkmark-circle' : 'copy-outline'}
                      size={16}
                      color="#FFFFFF"
                    />
                    <Text style={styles.relinkPrimaryBtnText}>
                      {relinkCopied
                        ? t('home.relinkModal.copiedBtn')
                        : t('home.relinkModal.copyBtn')}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.confirmActionsRow}>
                    <TouchableOpacity
                      style={styles.confirmCancelBtn}
                      activeOpacity={0.8}
                      disabled={issuingRelink}
                      onPress={() => void handleIssue()}
                    >
                      {issuingRelink ? (
                        <ActivityIndicator size="small" color={colors.primaryDark} />
                      ) : (
                        <Text style={styles.confirmCancelBtnText}>
                          {t('home.relinkModal.reissueBtn')}
                        </Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.confirmCancelBtn}
                      activeOpacity={0.8}
                      disabled={issuingRelink}
                      onPress={handleClose}
                    >
                      <Text style={styles.confirmCancelBtnText}>{t('common.close')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.confirmActionsRow}>
                <TouchableOpacity
                  style={styles.confirmCancelBtn}
                  activeOpacity={0.8}
                  disabled={issuingRelink}
                  onPress={handleClose}
                >
                  <Text style={styles.confirmCancelBtnText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.relinkIssueBtn}
                  activeOpacity={0.85}
                  disabled={issuingRelink}
                  onPress={() => void handleIssue()}
                >
                  {issuingRelink ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.relinkPrimaryBtnText}>
                      {t('home.relinkModal.issueBtn')}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    confirmOverlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
      backgroundColor: colors.overlayBg,
    },
    confirmDialog: {
      width: '100%',
      maxWidth: 368,
      maxHeight: '88%',
      backgroundColor: colors.card,
      borderRadius: 22,
      padding: 22,
      borderWidth: 1,
      borderColor: colors.border,
      zIndex: 1,
    },
    confirmIconCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      marginBottom: 12,
    },
    confirmTitle: {
      fontSize: 17,
      fontWeight: '800',
      color: colors.text,
      textAlign: 'center',
      lineHeight: 24,
      marginBottom: 10,
    },
    confirmMessage: {
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 21,
      marginBottom: 16,
    },
    relinkBold: {
      fontWeight: '800',
      color: colors.text,
    },
    relinkCodeBox: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
    },
    relinkQrSection: {
      alignItems: 'center',
      marginBottom: 10,
    },
    relinkQrFrame: {
      backgroundColor: '#FFFFFF',
      padding: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      position: 'relative',
      overflow: 'hidden',
    },
    relinkQrExpiredOverlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'rgba(255, 255, 255, 0.88)',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      padding: 8,
    },
    relinkQrExpiredLabel: {
      fontSize: 12,
      fontWeight: '800',
      color: '#B84A39',
      textAlign: 'center',
    },
    relinkQrCaption: {
      marginTop: 6,
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 16,
    },
    relinkCodeValue: {
      fontSize: 26,
      fontWeight: '900',
      color: colors.primaryDark,
      letterSpacing: 3.2,
      marginBottom: 8,
    },
    relinkCodeValueExpired: {
      color: colors.textLight,
      textDecorationLine: 'line-through',
    },
    relinkTimerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.successBg,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      marginBottom: 14,
      maxWidth: '100%',
    },
    relinkTimerPillExpired: {
      backgroundColor: colors.dangerBg,
    },
    relinkTimerText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.successText,
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 17,
    },
    relinkTimerTextExpired: {
      color: colors.dangerText,
    },
    relinkActionStack: {
      width: '100%',
      gap: 8,
    },
    relinkPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 12,
    },
    relinkPrimaryBtnDisabled: {
      opacity: 0.45,
    },
    relinkPrimaryBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: '#FFFFFF',
      flexShrink: 1,
      textAlign: 'center',
      lineHeight: 18,
    },
    relinkIssueBtn: {
      flex: 1,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmActionsRow: {
      flexDirection: 'row',
      gap: 10,
    },
    confirmCancelBtn: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    confirmCancelBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
      lineHeight: 18,
    },
  });

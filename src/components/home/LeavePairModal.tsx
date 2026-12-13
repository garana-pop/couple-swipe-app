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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';
import { showAlert } from '../../lib/alert';

interface LeavePairModalProps {
  visible: boolean;
  isPairConnected: boolean;
  onClose: () => void;
  onLeavePair: () => Promise<{ ok: boolean; error?: string }>;
  onLeavePairAndBlock: () => Promise<{ ok: boolean; error?: string }>;
  onOpenReflection: () => void;
}

export const LeavePairModal = React.memo(function LeavePairModal({
  visible,
  isPairConnected,
  onClose,
  onLeavePair,
  onLeavePairAndBlock,
  onOpenReflection,
}: LeavePairModalProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [leavingPair, setLeavingPair] = useState(false);
  const [blockOnLeave, setBlockOnLeave] = useState(false);

  useEffect(() => {
    if (visible) {
      setBlockOnLeave(false);
    }
  }, [visible]);

  const handleClose = () => {
    if (leavingPair) return;
    setBlockOnLeave(false);
    onClose();
  };

  const handleConfirm = async () => {
    const shouldBlock = isPairConnected && blockOnLeave;
    setLeavingPair(true);
    try {
      const res = shouldBlock ? await onLeavePairAndBlock() : await onLeavePair();
      setBlockOnLeave(false);
      onClose();
      if (!res.ok) {
        showAlert(t('common.error'), res.error ?? t('home.alerts.leaveErrorBody'));
      } else if (shouldBlock) {
        showAlert(
          t('customQuestions.blockConfirm.doneTitle'),
          t('customQuestions.blockConfirm.doneBody')
        );
      }
    } finally {
      setLeavingPair(false);
    }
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
            <View style={styles.confirmIconCircle}>
              <Ionicons name="unlink-outline" size={22} color={colors.dangerText} />
            </View>
            <Text style={styles.confirmTitle}>{t('home.leaveModal.title')}</Text>
            <Text style={styles.confirmMessage}>{t('home.leaveModal.message')}</Text>

            <TouchableOpacity
              style={styles.reflectionGuideBtn}
              activeOpacity={0.85}
              disabled={leavingPair}
              onPress={onOpenReflection}
            >
              <Ionicons name="book-outline" size={16} color={colors.reflectionText} />
              <Text style={styles.reflectionGuideBtnText}>
                {t('home.leaveModal.reflectionGuide')}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.reflectionText} />
            </TouchableOpacity>

            {isPairConnected ? (
              <TouchableOpacity
                style={[styles.leaveBlockRow, blockOnLeave && styles.leaveBlockRowActive]}
                activeOpacity={0.75}
                disabled={leavingPair}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: blockOnLeave }}
                onPress={() => setBlockOnLeave((prev) => !prev)}
              >
                <Ionicons
                  name={blockOnLeave ? 'checkbox' : 'square-outline'}
                  size={19}
                  color={blockOnLeave ? colors.dangerText : colors.textMuted}
                />
                <Text style={[styles.leaveBlockText, blockOnLeave && styles.leaveBlockTextActive]}>
                  {t('home.leaveModal.blockOption')}
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.confirmActionsRow}>
              <TouchableOpacity
                style={styles.confirmCancelBtn}
                activeOpacity={0.8}
                disabled={leavingPair}
                onPress={handleClose}
              >
                <Text style={styles.confirmCancelBtnText}>{t('common.cancel')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmDangerBtn}
                activeOpacity={0.85}
                disabled={leavingPair}
                onPress={() => void handleConfirm()}
              >
                {leavingPair ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmDangerBtnText}>
                    {isPairConnected && blockOnLeave
                      ? t('home.leaveModal.confirmBlockBtn')
                      : t('home.leaveModal.confirmBtn')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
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
      backgroundColor: colors.dangerBg,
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
    reflectionGuideBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.reflectionBg,
      borderWidth: 1,
      borderColor: colors.reflectionBorder,
      borderRadius: 14,
      paddingVertical: 12,
      paddingHorizontal: 13,
      marginBottom: 16,
    },
    reflectionGuideBtnText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.reflectionText,
      lineHeight: 19,
    },
    leaveBlockRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: 'transparent',
      backgroundColor: colors.background,
      marginBottom: 14,
    },
    leaveBlockRowActive: {
      backgroundColor: colors.dangerBg,
      borderColor: colors.dangerBorder,
    },
    leaveBlockText: {
      flex: 1,
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.textMuted,
      lineHeight: 17,
    },
    leaveBlockTextActive: {
      color: colors.dangerText,
      fontWeight: '700',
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
    confirmDangerBtn: {
      flex: 1,
      backgroundColor: colors.dangerButton,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmDangerBtnText: {
      fontSize: 13,
      fontWeight: '800',
      color: '#FFFFFF',
      textAlign: 'center',
      lineHeight: 18,
    },
  });

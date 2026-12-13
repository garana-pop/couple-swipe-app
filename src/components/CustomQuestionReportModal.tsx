import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { UgcReportReason } from '../types';

const REPORT_REASONS: UgcReportReason[] = [
  'harassment',
  'hate',
  'sexual',
  'violence',
  'spam',
  'other',
];

interface CustomQuestionReportModalProps {
  visible: boolean;
  questionTitle: string;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (reason: UgcReportReason, detail: string) => Promise<void>;
}

export const CustomQuestionReportModal: React.FC<CustomQuestionReportModalProps> = ({
  visible,
  questionTitle,
  submitting,
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [selectedReason, setSelectedReason] = useState<UgcReportReason>('harassment');
  const [detail, setDetail] = useState('');

  const handleClose = () => {
    if (submitting) return;
    setDetail('');
    setSelectedReason('harassment');
    onClose();
  };

  const handleConfirm = async () => {
    if (submitting) return;
    await onSubmit(selectedReason, detail.trim());
    setDetail('');
    setSelectedReason('harassment');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={[styles.card, shadows.cardFloating]}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="flag-outline" size={20} color={colors.dangerText} />
              <Text style={styles.title}>{t('customQuestions.report.title')}</Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              disabled={submitting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.subtitle}>{t('customQuestions.report.subtitle')}</Text>
            {questionTitle ? (
              <View style={styles.previewBox}>
                <Text style={styles.previewText} numberOfLines={2}>
                  {t('common.quoted', { text: questionTitle })}
                </Text>
              </View>
            ) : null}

            <View style={styles.reasonList}>
              {REPORT_REASONS.map((reason) => {
                const active = selectedReason === reason;
                return (
                  <TouchableOpacity
                    key={reason}
                    style={[styles.reasonRow, active && styles.reasonRowActive]}
                    activeOpacity={0.75}
                    onPress={() => setSelectedReason(reason)}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={active ? colors.dangerText : colors.textLight}
                    />
                    <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                      {t(`customQuestions.report.reasons.${reason}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              style={styles.detailInput}
              value={detail}
              onChangeText={setDetail}
              placeholder={t('customQuestions.report.detailPlaceholder')}
              placeholderTextColor={colors.textLight}
              multiline
              maxLength={300}
              textAlignVertical="top"
            />
            <Text style={styles.charCount}>{detail.length}/300</Text>
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.cancelBtn}
              disabled={submitting}
              onPress={handleClose}
            >
              <Text style={styles.cancelBtnText}>{t('common.cancel')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.submitBtn}
              disabled={submitting}
              onPress={() => void handleConfirm()}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>{t('customQuestions.report.submitBtn')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(30, 23, 20, 0.5)',
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '86%',
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  body: {
    marginBottom: 14,
  },
  subtitle: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 18,
    marginBottom: 10,
  },
  previewBox: {
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  previewText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  reasonList: {
    gap: 8,
    marginBottom: 12,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonRowActive: {
    backgroundColor: colors.dangerBg,
    borderColor: isDark ? colors.dangerBorder : '#E3A497',
  },
  reasonText: {
    fontSize: 13.5,
    color: colors.text,
    flex: 1,
  },
  reasonTextActive: {
    fontWeight: '700',
    color: isDark ? colors.dangerText : '#9C3B2B',
  },
  detailInput: {
    minHeight: 76,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: isDark ? colors.inputBg : colors.background,
    padding: 10,
    fontSize: 13.5,
    color: colors.text,
  },
  charCount: {
    marginTop: 4,
    textAlign: 'right',
    fontSize: 11,
    color: colors.textLight,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  submitBtn: {
    flex: 1.4,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.dangerButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  });

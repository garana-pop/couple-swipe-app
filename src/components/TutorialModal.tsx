import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';

interface TutorialModalProps {
  visible: boolean;
  onClose: () => void;
}

export const TutorialModal: React.FC<TutorialModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [currentStep, setCurrentStep] = useState(0);

  const steps = [
    {
      title: t('tutorial.step1.title'),
      subtitle: t('tutorial.step1.subtitle'),
      renderGraphic: () => (
        <View style={styles.diagramContainer}>
          <View style={[styles.diagramSlot, styles.slotUp]}>
            <Ionicons name="arrow-up" size={14} color={colors.directions.UP.color} />
            <Text style={styles.diagramSlotText} numberOfLines={1} adjustsFontSizeToFit>
              {t('tutorial.step1.up')}
            </Text>
          </View>

          <View style={styles.diagramMiddleRow}>
            <View style={[styles.diagramSlot, styles.diagramSideSlot]}>
              <Ionicons name="arrow-back" size={13} color={colors.directions.LEFT.color} />
              <Text
                style={styles.diagramSlotText}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t('tutorial.step1.left')}
              </Text>
            </View>

            <View style={[styles.diagramCenterCard, shadows.cardSmall]}>
              <View style={styles.diagramCardInner}>
                <View style={styles.diagramCardAccent} />
                <View style={styles.diagramCardBody}>
                  <View style={styles.diagramCategoryTag}>
                    <Text
                      style={styles.diagramCategoryText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {t('tutorial.step1.cardTag')}
                    </Text>
                  </View>
                  <Text
                    style={styles.diagramCardTitle}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {t('tutorial.step1.cardTitle')}
                  </Text>
                  <View style={styles.diagramSwipeHint}>
                    <Ionicons name="move" size={11} color={colors.secondary} />
                    <Text
                      style={styles.diagramSwipeText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {t('tutorial.step1.drag')}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={[styles.diagramSlot, styles.diagramSideSlot]}>
              <Text
                style={styles.diagramSlotText}
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {t('tutorial.step1.right')}
              </Text>
              <Ionicons name="arrow-forward" size={13} color={colors.directions.RIGHT.color} />
            </View>
          </View>

          <View style={[styles.diagramSlot, styles.slotDown]}>
            <Text style={styles.diagramSlotText} numberOfLines={1} adjustsFontSizeToFit>
              {t('tutorial.step1.down')}
            </Text>
            <Ionicons name="arrow-down" size={14} color={colors.directions.DOWN.color} />
          </View>
        </View>
      ),
      description: t('tutorial.step1.description'),
    },
    {
      title: t('tutorial.step2.title'),
      subtitle: t('tutorial.step2.subtitle'),
      renderGraphic: () => (
        <View style={styles.secretGraphicContainer}>
          <View style={[styles.secretCircle, shadows.cardSmall]}>
            <Ionicons name="lock-closed" size={38} color={colors.primary} />
          </View>
          <View style={styles.secretUsersRow}>
            <View style={styles.secretUserBox}>
              <View style={[styles.secretAvatar, { backgroundColor: colors.primaryLight }]}>
                <Text style={styles.secretAvatarText} numberOfLines={1}>
                  {t('tutorial.step2.me')}
                </Text>
              </View>
              <Text style={styles.secretStatusText} numberOfLines={2}>
                {t('tutorial.step2.done')}
              </Text>
            </View>
            <Ionicons name="ellipsis-horizontal" size={22} color={colors.border} />
            <View style={styles.secretUserBox}>
              <View style={[styles.secretAvatar, { backgroundColor: colors.partnerTagBg }]}>
                <Text style={styles.secretAvatarText} numberOfLines={1}>
                  {t('tutorial.step2.partner')}
                </Text>
              </View>
              <Text style={styles.secretStatusText} numberOfLines={2}>
                {t('tutorial.step2.waiting')}
              </Text>
            </View>
          </View>
        </View>
      ),
      description: t('tutorial.step2.description'),
    },
    {
      title: t('tutorial.step3.title'),
      subtitle: t('tutorial.step3.subtitle'),
      renderGraphic: () => (
        <View style={styles.resultGraphicContainer}>
          <View style={styles.matchCircleMock}>
            <Text style={styles.matchCirclePercent}>100%</Text>
            <Text
              style={styles.matchCircleSub}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {t('tutorial.step3.matchRate')}
            </Text>
          </View>
          <View style={styles.repeatNoticeBox}>
            <Ionicons name="time-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.repeatNoticeText}>{t('tutorial.step3.repeatNotice')}</Text>
          </View>
        </View>
      ),
      description: t('tutorial.step3.description'),
    },
    {
      title: t('tutorial.step4.title'),
      subtitle: t('tutorial.step4.subtitle'),
      renderGraphic: () => (
        <View style={styles.premiumGraphicContainer}>
          <View style={styles.premiumBadge}>
            <Ionicons name="diamond" size={12} color={colors.warningText} />
            <Text style={styles.premiumBadgeText} numberOfLines={1}>
              {t('tutorial.step4.badge')}
            </Text>
          </View>

          <View style={styles.premiumList}>
            <View style={styles.premiumFeatureRow}>
              <View style={[styles.premiumFeatureIcon, { backgroundColor: colors.primaryLight }]}>
                <Ionicons name="sparkles" size={15} color={colors.primary} />
              </View>
              <View style={styles.premiumFeatureTextBox}>
                <Text style={styles.premiumFeatureTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('tutorial.step4.aiTitle')}
                </Text>
                <Text style={styles.premiumFeatureSub} numberOfLines={2}>
                  {t('tutorial.step4.aiSub')}
                </Text>
              </View>
            </View>

            <View style={styles.premiumFeatureRow}>
              <View style={[styles.premiumFeatureIcon, { backgroundColor: colors.warningBg }]}>
                <Ionicons name="create-outline" size={15} color={colors.warningText} />
              </View>
              <View style={styles.premiumFeatureTextBox}>
                <Text style={styles.premiumFeatureTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('tutorial.step4.customTitle')}
                </Text>
                <Text style={styles.premiumFeatureSub} numberOfLines={2}>
                  {t('tutorial.step4.customSub')}
                </Text>
              </View>
            </View>

            <View style={styles.premiumFeatureRow}>
              <View style={[styles.premiumFeatureIcon, { backgroundColor: colors.successBg }]}>
                <Ionicons name="calendar-outline" size={15} color={colors.directions.UP.color} />
              </View>
              <View style={styles.premiumFeatureTextBox}>
                <Text style={styles.premiumFeatureTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  {t('tutorial.step4.pastTitle')}
                </Text>
                <Text style={styles.premiumFeatureSub} numberOfLines={2}>
                  {t('tutorial.step4.pastSub')}
                </Text>
              </View>
            </View>
          </View>
        </View>
      ),
      description: t('tutorial.step4.description'),
    },
  ];

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleFinish();
    }
  };

  const handleFinish = () => {
    setCurrentStep(0);
    onClose();
  };

  const stepData = steps[currentStep];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleFinish}
    >
      <View
        style={[
          styles.overlay,
          {
            paddingTop: Math.max(insets.top + 12, 18),
            paddingBottom: Math.max(insets.bottom + 12, 18),
            paddingLeft: Math.max(insets.left + 12, 18),
            paddingRight: Math.max(insets.right + 12, 18),
          },
        ]}
      >
        <View
          style={[
            styles.container,
            shadows.cardFloating,
            { width: Math.min(screenWidth - 36, 388) },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.stepIndicator}>
              {steps.map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    currentStep === i ? styles.dotActive : styles.dotInactive,
                  ]}
                />
              ))}
            </View>
            <TouchableOpacity onPress={handleFinish} style={styles.skipButton}>
              <Text style={styles.skipText}>{t('tutorial.skip')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            <Text style={styles.title}>{stepData.title}</Text>
            <Text style={styles.subtitle}>{stepData.subtitle}</Text>

            <View style={styles.graphicArea}>{stepData.renderGraphic()}</View>

            <Text style={styles.description}>{stepData.description}</Text>
          </ScrollView>

          <View style={styles.footer}>
            {currentStep > 0 ? (
              <TouchableOpacity
                onPress={() => setCurrentStep((prev) => prev - 1)}
                style={styles.backButton}
              >
                <Text style={styles.backButtonText}>{t('tutorial.back')}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.backButtonPlaceholder} />
            )}

            <TouchableOpacity
              onPress={handleNext}
              style={styles.nextButton}
              activeOpacity={0.8}
            >
              <Text style={styles.nextButtonText} numberOfLines={1}>
                {currentStep === steps.length - 1 ? t('tutorial.start') : t('tutorial.next')}
              </Text>
              <Ionicons
                name={currentStep === steps.length - 1 ? 'checkmark' : 'arrow-forward'}
                size={16}
                color="#FFFFFF"
              />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(30, 24, 20, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  container: {
    maxHeight: '90%',
    backgroundColor: colors.background,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  stepIndicator: {
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 22,
    backgroundColor: colors.primary,
  },
  dotInactive: {
    width: 6,
    backgroundColor: isDark ? colors.border : '#E2D7CC',
  },
  skipButton: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  skipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 18,
  },
  content: {
    alignItems: 'center',
  },
  title: {
    fontSize: 17.5,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 25,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  graphicArea: {
    width: '100%',
    minHeight: 184,
    backgroundColor: colors.background,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 10,
    marginBottom: 16,
  },
  description: {
    fontSize: 13,
    color: colors.text,
    textAlign: 'center',
    lineHeight: 21,
    paddingHorizontal: 4,
    marginBottom: 18,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  backButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexShrink: 1,
  },
  backButtonPlaceholder: {
    width: 48,
  },
  backButtonText: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '600',
    lineHeight: 19,
  },
  nextButton: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 14,
    flexShrink: 1,
  },
  nextButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 20,
  },
  diagramContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  diagramSlot: {
    paddingVertical: 3,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  diagramSideSlot: {
    flex: 1,
    minWidth: 0,
  },
  slotUp: {
    marginBottom: 8,
  },
  slotDown: {
    marginTop: 8,
  },
  diagramSlotText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 15,
    flexShrink: 1,
    textAlign: 'center',
  },
  diagramMiddleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 4,
  },
  diagramCenterCard: {
    width: 114,
    minHeight: 84,
    backgroundColor: colors.darkCard,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.darkCardBorder,
    flexShrink: 0,
  },
  diagramCardInner: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  diagramCardAccent: {
    height: 3,
    width: '100%',
    backgroundColor: colors.primary,
  },
  diagramCardBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 6,
    gap: 3,
  },
  diagramCategoryTag: {
    backgroundColor: 'rgba(242, 160, 126, 0.18)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: '100%',
  },
  diagramCategoryText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: colors.secondary,
    lineHeight: 12,
  },
  diagramCardTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.darkCardText,
    lineHeight: 16,
  },
  diagramSwipeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    maxWidth: '100%',
  },
  diagramSwipeText: {
    fontSize: 8.5,
    color: colors.darkCardMuted,
    fontWeight: '600',
    lineHeight: 12,
  },
  secretGraphicContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  secretCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  secretUsersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  secretUserBox: {
    alignItems: 'center',
    flex: 1,
  },
  secretAvatar: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 4,
    maxWidth: '100%',
  },
  secretAvatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 16,
  },
  secretStatusText: {
    fontSize: 10.5,
    color: colors.textMuted,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 15,
  },
  resultGraphicContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  matchCircleMock: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.successBg,
    borderWidth: 3,
    borderColor: colors.directions.UP.color,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  matchCirclePercent: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.directions.UP.color,
  },
  matchCircleSub: {
    fontSize: 9.5,
    color: colors.textMuted,
    fontWeight: '700',
    lineHeight: 14,
  },
  repeatNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '100%',
  },
  repeatNoticeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
    flexShrink: 1,
    lineHeight: 17,
  },
  premiumGraphicContainer: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  premiumBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.warningText,
    lineHeight: 15,
  },
  premiumList: {
    width: '100%',
    gap: 6,
  },
  premiumFeatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  premiumFeatureIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  premiumFeatureTextBox: {
    flex: 1,
    minWidth: 0,
  },
  premiumFeatureTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 17,
  },
  premiumFeatureSub: {
    fontSize: 10.5,
    color: colors.textMuted,
    lineHeight: 14.5,
  },
  });

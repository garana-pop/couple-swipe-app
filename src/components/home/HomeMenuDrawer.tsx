import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Modal,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ThemeColors } from '../../constants/theme';
import { useTheme, useThemedStyles } from '../../context/ThemeContext';

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

function projectVelocity(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

interface HomeMenuDrawerProps {
  visible: boolean;
  isPairConnected: boolean;
  hasPair: boolean;
  isSupabaseReady: boolean;
  isAnonymous: boolean;
  pairCode: string;
  myName: string;
  partnerName: string;
  myUnansweredDays: number;
  unansweredCustomQuestionsCount: number;
  onClose: () => void;
  onOpenHistory: () => void;
  onOpenCustomQuestions: () => void;
  onOpenAiReport: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onShareInvite: () => void;
  onOpenLeavePair: () => void;
  onDeleteAccount: () => void;
}

export const HomeMenuDrawer = React.memo(function HomeMenuDrawer({
  visible,
  isPairConnected,
  hasPair,
  isSupabaseReady,
  isAnonymous,
  pairCode,
  myName,
  partnerName,
  myUnansweredDays,
  unansweredCustomQuestionsCount,
  onClose,
  onOpenHistory,
  onOpenCustomQuestions,
  onOpenAiReport,
  onOpenSettings,
  onOpenTutorial,
  onShareInvite,
  onOpenLeavePair,
  onDeleteAccount,
}: HomeMenuDrawerProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);

  const drawerWidth = Math.min(Math.max(240, windowWidth * 0.8), 340);
  const [modalVisible, setModalVisible] = useState(visible);
  const translateX = useSharedValue(drawerWidth);
  const contextX = useSharedValue(0);
  const drawerWidthSV = useSharedValue(drawerWidth);
  const visibleRef = useRef(visible);
  const dragDismissedRef = useRef(false);

  useEffect(() => {
    drawerWidthSV.set(drawerWidth);
  }, [drawerWidth, drawerWidthSV]);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  const handleExitComplete = useCallback(() => {
    if (!visibleRef.current) {
      setModalVisible(false);
    }
  }, []);

  const handleDragDismissComplete = useCallback(() => {
    dragDismissedRef.current = true;
    setModalVisible(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (visible) {
      dragDismissedRef.current = false;
      setModalVisible(true);
      cancelAnimation(translateX);
      translateX.set(drawerWidth);
      translateX.set(
        withTiming(0, {
          duration: 280,
          easing: EASE_SHEET,
          reduceMotion: ReduceMotion.System,
        })
      );
      return;
    }

    if (dragDismissedRef.current) {
      dragDismissedRef.current = false;
      return;
    }

    if (modalVisible) {
      cancelAnimation(translateX);
      translateX.set(
        withTiming(
          drawerWidth,
          {
            duration: 220,
            easing: EASE_SHEET,
            reduceMotion: ReduceMotion.System,
          },
          (finished) => {
            'worklet';
            if (finished) {
              scheduleOnRN(handleExitComplete);
            }
          }
        )
      );
    }
  }, [visible, drawerWidth, modalVisible, translateX, handleExitComplete]);

  const panGesture = usePanGesture({
    activeOffsetX: [-12, 12],
    onActivate: () => {
      'worklet';
      cancelAnimation(translateX);
      contextX.set(translateX.get());
    },
    onUpdate: (e) => {
      'worklet';
      const width = drawerWidthSV.get();
      const next = contextX.get() + e.translationX;
      // 右方向へは指に1:1追従、左端を越える引っ張りはラバーバンド抵抗
      translateX.set(next >= 0 ? Math.min(width, next) : rubberband(next, width * 0.25));
    },
    onDeactivate: (e) => {
      'worklet';
      const width = drawerWidthSV.get();
      const projected = translateX.get() + projectVelocity(e.velocityX);
      if (!e.canceled && projected > width * 0.35) {
        translateX.set(
          withSpring(
            width,
            {
              duration: 260,
              dampingRatio: 1,
              velocity: e.velocityX,
              overshootClamping: true,
              reduceMotion: ReduceMotion.System,
            },
            (finished) => {
              'worklet';
              if (finished) {
                scheduleOnRN(handleDragDismissComplete);
              }
            }
          )
        );
      } else {
        translateX.set(
          withSpring(0, {
            duration: 300,
            dampingRatio: 0.85,
            velocity: e.velocityX,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    },
  });

  const backdropAnimatedStyle = useAnimatedStyle(() => {
    const width = drawerWidthSV.get() > 0 ? drawerWidthSV.get() : 320;
    return {
      opacity: interpolate(translateX.get(), [0, width], [1, 0], Extrapolation.CLAMP),
    };
  });

  const drawerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  return (
    <Modal visible={modalVisible} transparent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.modalRoot}>
        <View style={styles.modalOverlay}>
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.backdropLayer, backdropAnimatedStyle]}
          >
            <Pressable style={styles.backdrop} onPress={onClose} />
          </Animated.View>

          <GestureDetector gesture={panGesture}>
            <Animated.View
              style={[
                styles.menuDrawer,
                shadows.cardFloating,
                {
                  width: drawerWidth,
                  paddingTop: Math.max(insets.top + 14, 50),
                  paddingBottom: Math.max(insets.bottom + 16, 28),
                },
                drawerAnimatedStyle,
              ]}
            >
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>{t('home.menu.title')}</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.drawerContent} showsVerticalScrollIndicator={false}>
            <View style={styles.drawerUserBanner}>
              <Ionicons name="layers-outline" size={16} color={colors.primary} />
              <Text style={styles.drawerUserText} numberOfLines={2}>
                {isPairConnected
                  ? `${myName} & ${partnerName}`
                  : t('home.menu.unpairedUser', { name: myName })}
              </Text>
            </View>

            <View style={styles.drawerSectionDivider} />

            <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenHistory}>
              <View style={styles.menuItemIconBox}>
                <Ionicons name="git-compare-outline" size={20} color={colors.iconNeutral} />
              </View>
              <View style={styles.menuItemTextBox}>
                <Text style={styles.menuItemTitle}>{t('home.menu.historyTitle')}</Text>
                <Text style={styles.menuItemSubtext}>{t('home.menu.historySub')}</Text>
              </View>
              {myUnansweredDays > 0 && (
                <View style={styles.menuUnansweredBadge}>
                  <Text style={styles.menuUnansweredBadgeText}>
                    {t('home.unansweredDays', { count: myUnansweredDays })}
                  </Text>
                </View>
              )}
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={onOpenCustomQuestions}
            >
              <View style={styles.menuItemIconBox}>
                <Ionicons name="create-outline" size={20} color={colors.iconNeutral} />
              </View>
              <View style={styles.menuItemTextBox}>
                <Text style={styles.menuItemTitle}>{t('home.menu.customTitle')}</Text>
                <Text style={styles.menuItemSubtext}>{t('home.menu.customSub')}</Text>
              </View>
              {unansweredCustomQuestionsCount > 0 && (
                <View style={styles.menuUnansweredBadge}>
                  <Text style={styles.menuUnansweredBadgeText}>
                    {unansweredCustomQuestionsCount}
                  </Text>
                </View>
              )}
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenAiReport}>
              <View style={styles.menuItemIconBox}>
                <Ionicons name="analytics-outline" size={20} color={colors.iconNeutral} />
              </View>
              <View style={styles.menuItemTextBox}>
                <Text style={styles.menuItemTitle}>{t('home.menu.aiTitle')}</Text>
                <Text style={styles.menuItemSubtext}>{t('home.menu.aiSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenSettings}>
              <View style={styles.menuItemIconBox}>
                <Ionicons name="settings-outline" size={20} color={colors.iconNeutral} />
              </View>
              <View style={styles.menuItemTextBox}>
                <Text style={styles.menuItemTitle}>{t('home.menu.settingsTitle')}</Text>
                <Text style={styles.menuItemSubtext}>
                  {isAnonymous
                    ? t('home.menu.settingsSubAnon')
                    : t('home.menu.settingsSubLinked')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenTutorial}>
              <View style={styles.menuItemIconBox}>
                <Ionicons name="help-circle-outline" size={20} color={colors.iconNeutral} />
              </View>
              <View style={styles.menuItemTextBox}>
                <Text style={styles.menuItemTitle}>{t('home.menu.tutorialTitle')}</Text>
                <Text style={styles.menuItemSubtext}>{t('home.menu.tutorialSub')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textLight} />
            </TouchableOpacity>

            {!isPairConnected && pairCode ? (
              <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onShareInvite}>
                <View style={styles.menuItemIconBox}>
                  <Ionicons name="share-social-outline" size={20} color={colors.iconNeutral} />
                </View>
                <View style={styles.menuItemTextBox}>
                  <Text style={styles.menuItemTitle}>{t('home.menu.shareCodeTitle')}</Text>
                  <Text style={styles.menuItemSubtext}>{pairCode}</Text>
                </View>
                <Ionicons name="share-outline" size={16} color={colors.textLight} />
              </TouchableOpacity>
            ) : null}

            {hasPair && (
              <TouchableOpacity
                style={styles.menuItem}
                activeOpacity={0.7}
                onPress={onOpenLeavePair}
              >
                <View style={[styles.menuItemIconBox, { backgroundColor: colors.dangerBg }]}>
                  <Ionicons name="unlink-outline" size={20} color={colors.dangerText} />
                </View>
                <View style={styles.menuItemTextBox}>
                  <Text style={[styles.menuItemTitle, { color: colors.dangerText }]}>
                    {t('home.menu.leaveTitle')}
                  </Text>
                  <Text style={styles.menuItemSubtext}>{t('home.menu.leaveSub')}</Text>
                </View>
              </TouchableOpacity>
            )}

            {isSupabaseReady && (
              <TouchableOpacity
                style={styles.menuItem}
                activeOpacity={0.7}
                onPress={onDeleteAccount}
              >
                <View style={[styles.menuItemIconBox, { backgroundColor: colors.dangerBg }]}>
                  <Ionicons name="trash-outline" size={20} color={colors.dangerText} />
                </View>
                <View style={styles.menuItemTextBox}>
                  <Text style={[styles.menuItemTitle, { color: colors.dangerText }]}>
                    {t('home.menu.deleteTitle')}
                  </Text>
                  <Text style={styles.menuItemSubtext}>{t('home.menu.deleteSub')}</Text>
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          <View style={styles.drawerFooter}>
            <Text style={styles.drawerVersionText}>
              {t('app.version', { version: Constants.expoConfig?.version ?? '1.0.0' })}
            </Text>
          </View>
            </Animated.View>
          </GestureDetector>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    modalRoot: {
      flex: 1,
    },
    modalOverlay: {
      flex: 1,
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    backdropLayer: {
      backgroundColor: colors.overlayBg,
    },
    backdrop: {
      flex: 1,
    },
    menuDrawer: {
      width: '80%',
      maxWidth: 340,
      backgroundColor: colors.background,
      height: '100%',
      paddingTop: 50,
      paddingHorizontal: 18,
      paddingBottom: 28,
      justifyContent: 'space-between',
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
    },
    drawerHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    drawerTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.text,
      lineHeight: 24,
    },
    closeButton: {
      padding: 4,
    },
    drawerContent: {
      flex: 1,
    },
    drawerUserBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.card,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 14,
    },
    drawerUserText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
      flex: 1,
      lineHeight: 19,
    },
    drawerSectionDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 6,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: colors.subtleDivider,
      gap: 11,
    },
    menuItemIconBox: {
      width: 38,
      height: 38,
      borderRadius: 10,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    menuItemTextBox: {
      flex: 1,
      minWidth: 0,
    },
    menuItemTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.text,
      lineHeight: 19,
      marginBottom: 2,
    },
    menuItemSubtext: {
      fontSize: 11,
      color: colors.textMuted,
      lineHeight: 16,
    },
    menuUnansweredBadge: {
      backgroundColor: colors.warningBg,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 6,
      marginRight: 4,
      flexShrink: 0,
    },
    menuUnansweredBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: colors.warningText,
      lineHeight: 14,
    },
    drawerFooter: {
      alignItems: 'center',
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    drawerVersionText: {
      fontSize: 11,
      color: colors.textLight,
    },
  });

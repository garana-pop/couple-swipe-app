import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  useWindowDimensions,
  LayoutRectangle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  type AnimatedStyle,
  cancelAnimation,
  cubicBezier,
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
import { useTranslation } from 'react-i18next';
import { Question, SwipeDirection } from '../types';
import { ThemeColors } from '../constants/theme';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { isCompactCjkLocale, isLongTextLocale, isThaiLocale } from '../i18n/locale';
import { triggerImpactLightHaptic, triggerSelectionHaptic } from '../lib/haptics';

const VERTICAL_OVERLAP_MIN = 12;
const HORIZONTAL_OVERLAP_MIN = 20;
const OFFSCREEN_MARGIN_X = 35;
const VERTICAL_CONFIRM_RATIO = 0.5; // 上下スロットの中央を越えるまでスワイプしたら確定
const FLICK_VELOCITY_PX_PER_SEC = 450; // RNGH velocityX/Y は px/s（旧 PanResponder 0.45 px/ms 相当）

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const SLOT_TRANSITION_STYLE: AnimatedStyle<ViewStyle> = {
  transform: [{ scale: 1 }],
  transitionProperty: ['transform', 'backgroundColor'],
  transitionDuration: '140ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

function getOverlappingDirectionWorklet(
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
  upSlot: LayoutRectangle | null,
  downSlot: LayoutRectangle | null,
  leftSlot: LayoutRectangle | null,
  rightSlot: LayoutRectangle | null
): SwipeDirection | null {
  'worklet';
  const cardLeft = cardX;
  const cardRight = cardX + cardW;
  const cardTop = cardY;
  const cardBottom = cardY + cardH;

  let bestDir: SwipeDirection | null = null;
  let bestArea = 0;

  const checkSlot = (dir: SwipeDirection, slot: LayoutRectangle | null) => {
    if (!slot) return;
    const overlapX = Math.max(
      0,
      Math.min(cardRight, slot.x + slot.width) - Math.max(cardLeft, slot.x)
    );
    const overlapY = Math.max(
      0,
      Math.min(cardBottom, slot.y + slot.height) - Math.max(cardTop, slot.y)
    );
    if (overlapX <= 0 || overlapY <= 0) return;

    const meetsThreshold =
      dir === 'UP' || dir === 'DOWN'
        ? overlapY >= VERTICAL_OVERLAP_MIN
        : overlapX >= HORIZONTAL_OVERLAP_MIN;
    if (!meetsThreshold) return;

    const area = overlapX * overlapY;
    if (area > bestArea) {
      bestArea = area;
      bestDir = dir;
    }
  };

  checkSlot('UP', upSlot);
  checkSlot('DOWN', downSlot);
  checkSlot('LEFT', leftSlot);
  checkSlot('RIGHT', rightSlot);

  return bestDir;
}

function getConfirmSwipeDirectionWorklet(
  dx: number,
  dy: number,
  vx: number,
  vy: number,
  rest: LayoutRectangle,
  stage: LayoutRectangle,
  upSlot: LayoutRectangle | null,
  downSlot: LayoutRectangle | null,
  leftSlot: LayoutRectangle | null,
  rightSlot: LayoutRectangle | null
): SwipeDirection | null {
  'worklet';
  const cardLeft = rest.x + dx;
  const cardRight = cardLeft + rest.width;
  const cardTop = rest.y + dy;
  const cardBottom = cardTop + rest.height;
  const overlapDir = getOverlappingDirectionWorklet(
    cardLeft,
    cardTop,
    rest.width,
    rest.height,
    upSlot,
    downSlot,
    leftSlot,
    rightSlot
  );

  if (Math.abs(dx) >= Math.abs(dy)) {
    if (cardLeft < -OFFSCREEN_MARGIN_X) return 'LEFT';
    if (cardRight > stage.width + OFFSCREEN_MARGIN_X) return 'RIGHT';
    if (overlapDir === 'LEFT' && vx <= -FLICK_VELOCITY_PX_PER_SEC) return 'LEFT';
    if (overlapDir === 'RIGHT' && vx >= FLICK_VELOCITY_PX_PER_SEC) return 'RIGHT';
  } else {
    if (
      cardTop < 0 ||
      (upSlot && cardTop <= upSlot.y + upSlot.height * VERTICAL_CONFIRM_RATIO) ||
      (overlapDir === 'UP' && vy <= -FLICK_VELOCITY_PX_PER_SEC)
    ) {
      return 'UP';
    }

    if (
      cardBottom > stage.height ||
      (downSlot &&
        cardBottom >= downSlot.y + downSlot.height * (1 - VERTICAL_CONFIRM_RATIO)) ||
      (overlapDir === 'DOWN' && vy >= FLICK_VELOCITY_PX_PER_SEC)
    ) {
      return 'DOWN';
    }
  }

  return null;
}

interface SwipeCardProps {
  question: Question;
  onSwipe: (direction: SwipeDirection) => void;
}

export const SwipeCard: React.FC<SwipeCardProps> = ({
  question,
  onSwipe,
}) => {
  const { t, i18n } = useTranslation();
  const { colors, shadows } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { width: windowWidth } = useWindowDimensions();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isCompactCjk = isCompactCjkLocale(locale);
  const isLongText = isLongTextLocale(locale);
  const isThai = isThaiLocale(locale);

  // 言語特性に応じたカード幅・左右スロット幅の動的調整（欧文・ロシア語・タイ語の崩れ防止）
  const screenWidth = Math.min(windowWidth, 430);
  const cardWidth = isCompactCjk
    ? Math.min(screenWidth * 0.55, 222)
    : Math.min(screenWidth * 0.5, 204);
  const cardHeight = isCompactCjk ? 236 : 244;
  const sideSlotWidth = Math.max((screenWidth - cardWidth) / 2 - 10, isCompactCjk ? 64 : 78);

  const [activeState, setActiveState] = useState<{
    questionId: string;
    direction: SwipeDirection | null;
  }>({ questionId: question.id, direction: null });
  const activeDirection =
    activeState.questionId === question.id ? activeState.direction : null;

  const updateActiveDirection = useCallback(
    (direction: SwipeDirection | null) => {
      setActiveState((prev) =>
        prev.questionId === question.id && prev.direction === direction
          ? prev
          : { questionId: question.id, direction }
      );
    },
    [question.id]
  );

  const onSwipeRef = useRef(onSwipe);
  useEffect(() => {
    onSwipeRef.current = onSwipe;
  }, [onSwipe]);

  const handleSwipeComplete = useCallback((direction: SwipeDirection) => {
    onSwipeRef.current(direction);
  }, []);

  // ネイティブ UI スレッド完結アニメーション用の SharedValue 群
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const contextX = useSharedValue(0);
  const contextY = useSharedValue(0);
  const isAnimatingSV = useSharedValue(false);
  const activeDirSV = useSharedValue<SwipeDirection | null>(null);
  const screenWidthSV = useSharedValue(screenWidth);

  const slotUpSV = useSharedValue<LayoutRectangle | null>(null);
  const slotDownSV = useSharedValue<LayoutRectangle | null>(null);
  const slotLeftSV = useSharedValue<LayoutRectangle | null>(null);
  const slotRightSV = useSharedValue<LayoutRectangle | null>(null);
  const cardRestLayoutSV = useSharedValue<LayoutRectangle | null>(null);
  const stageLayoutSV = useSharedValue<LayoutRectangle | null>(null);

  const panGesture = usePanGesture({
    minDistance: 5,
    shouldCancelWhenOutside: false,
    onActivate: () => {
      'worklet';
      if (isAnimatingSV.get()) return;
      // スナップバック途中に掴み直した際、現在位置から継ぎ目なく追従させる
      cancelAnimation(translateX);
      cancelAnimation(translateY);
      contextX.set(translateX.get());
      contextY.set(translateY.get());
    },
    onUpdate: (e) => {
      'worklet';
      if (isAnimatingSV.get()) return;

      const nextX = contextX.get() + e.translationX;
      const nextY = contextY.get() + e.translationY;
      translateX.set(nextX);
      translateY.set(nextY);

      const rest = cardRestLayoutSV.get();
      if (!rest) return;

      const nextDir = getOverlappingDirectionWorklet(
        rest.x + nextX,
        rest.y + nextY,
        rest.width,
        rest.height,
        slotUpSV.get(),
        slotDownSV.get(),
        slotLeftSV.get(),
        slotRightSV.get()
      );

      if (nextDir !== activeDirSV.get()) {
        activeDirSV.set(nextDir);
        scheduleOnRN(updateActiveDirection, nextDir);
        if (nextDir !== null) {
          scheduleOnRN(triggerSelectionHaptic);
        }
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (isAnimatingSV.get()) return;

      const curX = translateX.get();
      const curY = translateY.get();

      const resetCard = (vx: number, vy: number) => {
        translateX.set(
          withSpring(0, {
            duration: 360,
            dampingRatio: 0.82,
            velocity: vx,
            reduceMotion: ReduceMotion.System,
          })
        );
        translateY.set(
          withSpring(0, {
            duration: 360,
            dampingRatio: 0.82,
            velocity: vy,
            reduceMotion: ReduceMotion.System,
          })
        );
        if (activeDirSV.get() !== null) {
          activeDirSV.set(null);
          scheduleOnRN(updateActiveDirection, null);
        }
      };

      if (e.canceled) {
        resetCard(0, 0);
        return;
      }

      const rest = cardRestLayoutSV.get();
      const stage = stageLayoutSV.get();
      const dir =
        rest && stage
          ? getConfirmSwipeDirectionWorklet(
              curX,
              curY,
              e.velocityX,
              e.velocityY,
              rest,
              stage,
              slotUpSV.get(),
              slotDownSV.get(),
              slotLeftSV.get(),
              slotRightSV.get()
            )
          : null;

      if (!dir) {
        resetCard(e.velocityX, e.velocityY);
        return;
      }

      isAnimatingSV.set(true);
      if (activeDirSV.get() !== dir) {
        activeDirSV.set(dir);
        scheduleOnRN(updateActiveDirection, dir);
      }
      scheduleOnRN(triggerImpactLightHaptic);

      const outDistance = screenWidthSV.get() * 1.6;
      const targetX = dir === 'LEFT' ? -outDistance : dir === 'RIGHT' ? outDistance : 0;
      const targetY = dir === 'UP' ? -outDistance : dir === 'DOWN' ? outDistance : 0;
      const primaryVel =
        dir === 'LEFT' || dir === 'RIGHT' ? Math.abs(e.velocityX) : Math.abs(e.velocityY);
      const exitDuration = Math.max(115, Math.min(210, Math.round(215 - primaryVel * 0.045)));
      const exitConfig = {
        duration: exitDuration,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      };

      if (dir === 'LEFT' || dir === 'RIGHT') {
        translateY.set(withTiming(targetY, exitConfig));
        translateX.set(
          withTiming(targetX, exitConfig, (finished) => {
            'worklet';
            if (finished) {
              scheduleOnRN(handleSwipeComplete, dir);
            }
          })
        );
      } else {
        translateX.set(withTiming(targetX, exitConfig));
        translateY.set(
          withTiming(targetY, exitConfig, (finished) => {
            'worklet';
            if (finished) {
              scheduleOnRN(handleSwipeComplete, dir);
            }
          })
        );
      }
    },
  });

  useEffect(() => {
    screenWidthSV.set(screenWidth);
  }, [screenWidth, screenWidthSV]);

  // 質問が切り替わった際にカード状態を安全に初期化
  useEffect(() => {
    translateX.set(0);
    translateY.set(0);
    contextX.set(0);
    contextY.set(0);
    isAnimatingSV.set(false);
    activeDirSV.set(null);
  }, [question.id, translateX, translateY, contextX, contextY, isAnimatingSV, activeDirSV]);

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const sw = screenWidthSV.get() > 0 ? screenWidthSV.get() : 360;
    const x = translateX.get();
    const rotateDeg = interpolate(x, [-sw, 0, sw], [-14, 0, 14]);
    return {
      transform: [
        { translateX: x },
        { translateY: translateY.get() },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  });

  // 手前カードの移動距離に連動して、奥のカードが滑らかにせり上がる
  const behindCardAnimatedStyle = useAnimatedStyle(() => {
    const sw = screenWidthSV.get() > 0 ? screenWidthSV.get() : 360;
    const dist = Math.hypot(translateX.get(), translateY.get());
    const progress = interpolate(dist, [0, sw * 0.45], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [
        { translateY: interpolate(progress, [0, 1], [10, 0], Extrapolation.CLAMP) },
        { scale: interpolate(progress, [0, 1], [0.94, 1], Extrapolation.CLAMP) },
      ],
      opacity: interpolate(progress, [0, 1], [0.78, 1], Extrapolation.CLAMP),
    };
  });

  const activeColor = activeDirection ? colors.directions[activeDirection].color : null;
  const cardBorderColor = activeColor ?? colors.darkCardBorder;
  const cardAccentColor = activeColor ?? colors.primary;

  const titleLen = question.title.length;
  const isVeryLongTitle = titleLen > 32;
  const isLongLeftChoice = question.choices.LEFT.length > 16;
  const isLongRightChoice = question.choices.RIGHT.length > 16;

  const horizontalSlotTextStyle = [
    styles.slotTextHorizontal,
    isLongText && styles.slotTextHorizontalLong,
    isThai && styles.slotTextHorizontalThai,
  ];
  const verticalSlotTextStyle = [
    styles.slotTextVertical,
    isLongText && styles.slotTextVerticalLong,
    isThai && styles.slotTextVerticalThai,
  ];

  return (
    <View
      style={styles.stageContainer}
      onLayout={(e) => {
        stageLayoutSV.set(e.nativeEvent.layout);
      }}
    >
      {/* 上：UP スロット */}
      <Animated.View
        onLayout={(e) => {
          slotUpSV.set(e.nativeEvent.layout);
        }}
        style={[
          styles.slotPlate,
          SLOT_TRANSITION_STYLE,
          styles.slotTop,
          activeDirection === 'UP' && {
            backgroundColor: colors.directions.UP.bg,
            transform: [{ scale: 1.04 }],
          },
        ]}
      >
        <Ionicons
          name="arrow-up"
          size={18}
          color={activeDirection === 'UP' ? colors.directions.UP.activeText : colors.directions.UP.color}
        />
        <Text
          style={[
            ...horizontalSlotTextStyle,
            activeDirection === 'UP' && {
              color: colors.directions.UP.activeText,
              fontWeight: '800',
            },
          ]}
          numberOfLines={3}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {question.choices.UP}
        </Text>
      </Animated.View>

      {/* 左：LEFT スロット */}
      <Animated.View
        onLayout={(e) => {
          slotLeftSV.set(e.nativeEvent.layout);
        }}
        style={[
          styles.slotPlate,
          SLOT_TRANSITION_STYLE,
          styles.slotLeft,
          { width: sideSlotWidth },
          activeDirection === 'LEFT' && {
            backgroundColor: colors.directions.LEFT.bg,
            transform: [{ scale: 1.04 }],
          },
        ]}
      >
        <Ionicons
          name="arrow-back"
          size={17}
          color={activeDirection === 'LEFT' ? colors.directions.LEFT.activeText : colors.directions.LEFT.color}
        />
        <Text
          style={[
            ...verticalSlotTextStyle,
            isLongLeftChoice && styles.slotTextVerticalCompact,
            activeDirection === 'LEFT' && {
              color: colors.directions.LEFT.activeText,
              fontWeight: '800',
            },
          ]}
          numberOfLines={5}
          adjustsFontSizeToFit
          minimumFontScale={0.76}
        >
          {question.choices.LEFT}
        </Text>
      </Animated.View>

      {/* 右：RIGHT スロット */}
      <Animated.View
        onLayout={(e) => {
          slotRightSV.set(e.nativeEvent.layout);
        }}
        style={[
          styles.slotPlate,
          SLOT_TRANSITION_STYLE,
          styles.slotRight,
          { width: sideSlotWidth },
          activeDirection === 'RIGHT' && {
            backgroundColor: colors.directions.RIGHT.bg,
            transform: [{ scale: 1.04 }],
          },
        ]}
      >
        <Ionicons
          name="arrow-forward"
          size={17}
          color={activeDirection === 'RIGHT' ? colors.directions.RIGHT.activeText : colors.directions.RIGHT.color}
        />
        <Text
          style={[
            ...verticalSlotTextStyle,
            isLongRightChoice && styles.slotTextVerticalCompact,
            activeDirection === 'RIGHT' && {
              color: colors.directions.RIGHT.activeText,
              fontWeight: '800',
            },
          ]}
          numberOfLines={5}
          adjustsFontSizeToFit
          minimumFontScale={0.76}
        >
          {question.choices.RIGHT}
        </Text>
      </Animated.View>

      {/* 下：DOWN スロット */}
      <Animated.View
        onLayout={(e) => {
          slotDownSV.set(e.nativeEvent.layout);
        }}
        style={[
          styles.slotPlate,
          SLOT_TRANSITION_STYLE,
          styles.slotBottom,
          activeDirection === 'DOWN' && {
            backgroundColor: colors.directions.DOWN.bg,
            transform: [{ scale: 1.04 }],
          },
        ]}
      >
        <Text
          style={[
            ...horizontalSlotTextStyle,
            activeDirection === 'DOWN' && {
              color: colors.directions.DOWN.activeText,
              fontWeight: '800',
            },
          ]}
          numberOfLines={3}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {question.choices.DOWN}
        </Text>
        <Ionicons
          name="arrow-down"
          size={18}
          color={activeDirection === 'DOWN' ? colors.directions.DOWN.activeText : colors.directions.DOWN.color}
        />
      </Animated.View>

      {/* 奥にあるカード（手前カードのドラッグ距離に連動してせり上がる） */}
      <Animated.View
        onLayout={(e) => {
          cardRestLayoutSV.set(e.nativeEvent.layout);
        }}
        style={[
          styles.card,
          styles.cardBehind,
          shadows.cardSmall,
          { width: cardWidth, height: cardHeight },
          behindCardAnimatedStyle,
        ]}
      />

      {/* 手前の操作可能カード（ネイティブ UI スレッド駆動） */}
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.card,
            styles.cardFront,
            shadows.darkCardFloating,
            {
              width: cardWidth,
              height: cardHeight,
              borderColor: cardBorderColor,
            },
            cardAnimatedStyle,
          ]}
        >
          <View style={styles.cardInner}>
            <View style={[styles.cardAccentBar, { backgroundColor: cardAccentColor }]} />

            <View style={styles.cardBody}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLeft}>
                  <View style={styles.categoryBadge}>
                    <Text
                      style={[styles.categoryText, isThai && styles.thaiCompactLine]}
                      numberOfLines={1}
                    >
                      {question.category}
                    </Text>
                  </View>
                  {question.repeatBadge && (
                    <View style={styles.repeatBadge}>
                      <Ionicons name="time-outline" size={11} color={colors.secondary} />
                      <Text
                        style={[styles.repeatBadgeText, isThai && styles.thaiCompactLine]}
                        numberOfLines={1}
                      >
                        {question.repeatBadge}
                      </Text>
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.questionBox}>
                <Text
                  style={[
                    styles.questionTitle,
                    isLongText && styles.questionTitleLong,
                    isThai && styles.questionTitleThai,
                    isVeryLongTitle && styles.questionTitleCompact,
                  ]}
                  numberOfLines={5}
                  adjustsFontSizeToFit
                  minimumFontScale={0.74}
                >
                  {question.title}
                </Text>
              </View>

              <View style={styles.cardFooter}>
                <View
                  style={[
                    styles.swipeGuidePill,
                    activeColor ? { backgroundColor: activeColor } : null,
                  ]}
                >
                  <Ionicons
                    name="move-outline"
                    size={15}
                    color={activeColor ? colors.darkCardText : colors.secondary}
                  />
                  <Text
                    style={[
                      styles.swipeGuideText,
                      isThai && styles.thaiGuideLine,
                      activeColor
                        ? { color: colors.darkCardText, fontWeight: '700' }
                        : null,
                    ]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {activeDirection
                      ? t('common.quoted', { text: question.choices[activeDirection] })
                      : t('swipeCard.guide')}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  stageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    paddingVertical: 10,
    userSelect: 'none',
  },
  slotPlate: {
    position: 'absolute',
    borderRadius: 18,
    backgroundColor: 'transparent',
    zIndex: 1,
  },
  slotTop: {
    top: 12,
    left: 16,
    right: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
  },
  slotBottom: {
    bottom: 16,
    left: 16,
    right: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
  },
  slotLeft: {
    left: 4,
    top: 94,
    bottom: 100,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  slotRight: {
    right: 4,
    top: 94,
    bottom: 100,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  slotTextHorizontal: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 20,
  },
  slotTextHorizontalLong: {
    fontSize: 13,
    lineHeight: 18,
  },
  slotTextHorizontalThai: {
    fontSize: 13.5,
    lineHeight: 22,
  },
  slotTextVertical: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 17,
    width: '100%',
  },
  slotTextVerticalLong: {
    fontSize: 11,
    lineHeight: 15,
  },
  slotTextVerticalThai: {
    fontSize: 11.5,
    lineHeight: 19,
  },
  slotTextVerticalCompact: {
    fontSize: 10.5,
    lineHeight: 15,
  },
  card: {
    borderRadius: 24,
    backgroundColor: colors.darkCard,
  },
  cardBehind: {
    position: 'absolute',
    backgroundColor: colors.darkCardBehind,
    borderWidth: 1,
    borderColor: colors.darkCardBehindBorder,
    zIndex: 5,
  },
  cardFront: {
    borderWidth: 2,
    zIndex: 10,
  },
  cardInner: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
  },
  cardAccentBar: {
    height: 5,
    width: '100%',
  },
  cardBody: {
    flex: 1,
    padding: 15,
    justifyContent: 'space-between',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  categoryBadge: {
    backgroundColor: 'rgba(242, 160, 126, 0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    maxWidth: '100%',
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
    lineHeight: 15,
  },
  repeatBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    maxWidth: '100%',
  },
  repeatBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.darkCardMuted,
    lineHeight: 14,
  },
  thaiCompactLine: {
    lineHeight: 17,
  },
  questionBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
  questionTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    color: colors.darkCardText,
    textAlign: 'center',
    lineHeight: 25,
    letterSpacing: -0.2,
  },
  questionTitleLong: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.1,
  },
  questionTitleThai: {
    fontSize: 16.5,
    lineHeight: 27,
  },
  questionTitleCompact: {
    fontSize: 14.5,
    lineHeight: 21,
  },
  cardFooter: {
    alignItems: 'center',
  },
  swipeGuidePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    maxWidth: '100%',
  },
  swipeGuideText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.darkCardMuted,
    flexShrink: 1,
    lineHeight: 16,
  },
  thaiGuideLine: {
    lineHeight: 19,
  },
  });

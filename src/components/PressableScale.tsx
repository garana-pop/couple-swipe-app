import React, { useCallback, useState } from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import Animated, {
  type AnimatedStyle,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children: React.ReactNode;
  /** 内側 Animated.View に適用するスタイル（背景・パディング・枠線など） */
  style?: StyleProp<ViewStyle>;
  /** 外側 Pressable に適用するレイアウトスタイル（flex: 1 や margin など） */
  containerStyle?: StyleProp<ViewStyle>;
  /** 押下時の縮小率（animate-expo 基準: 0.97） */
  pressedScale?: number;
}

const DEFAULT_PRESS_RETENTION = { top: 16, bottom: 16, left: 16, right: 16 };

const PRESS_TRANSITION_STYLE: AnimatedStyle<ViewStyle> = {
  transform: [{ scale: 1 }],
  opacity: 1,
  transitionProperty: ['transform', 'opacity'],
  transitionDuration: '120ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

/**
 * 押した瞬間に 120ms・scale(0.97)・strong ease-out で物理的に沈み込む共通プレス部品。
 * - Reduced Motion 有効時は縮小せず、控えめな不透明度変化へフォールバックする
 * - pressRetentionOffset により指のわずかなブレでタップがキャンセルされない
 */
export const PressableScale = React.memo(function PressableScale({
  children,
  style,
  containerStyle,
  pressedScale = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  pressRetentionOffset = DEFAULT_PRESS_RETENTION,
  ...rest
}: PressableScaleProps) {
  const [pressed, setPressed] = useState(false);
  const reducedMotion = useReducedMotion();

  const handlePressIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    (event) => {
      if (!disabled) {
        setPressed(true);
      }
      onPressIn?.(event);
    },
    [disabled, onPressIn]
  );

  const handlePressOut = useCallback<NonNullable<PressableProps['onPressOut']>>(
    (event) => {
      setPressed(false);
      onPressOut?.(event);
    },
    [onPressOut]
  );

  const isPressed = pressed && !disabled;

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={containerStyle}
      pressRetentionOffset={pressRetentionOffset}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
    >
      <Animated.View
        style={[
          PRESS_TRANSITION_STYLE,
          style,
          isPressed
            ? reducedMotion
              ? styles.pressedReduced
              : { transform: [{ scale: pressedScale }] }
            : null,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  pressedReduced: {
    opacity: 0.82,
  },
});

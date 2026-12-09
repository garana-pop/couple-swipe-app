import React, { useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { computeCoupleTreeProgress } from '../constants/coupleTree';
import { CoupleTreeIllustration } from './CoupleTreeIllustration';

interface CoupleTreeViewProps {
  totalRevealedDays: number;
  /** ペア固有シード（ペアIDなど）。木ごとのランダム樹種決定に利用する */
  pairSeed?: string | null;
}

/**
 * ホーム画面の余白に直接スクラッチアート調シルエットの木だけを配置するビュー（カード枠・背景なし）。
 * 100日ごとに少しズームアウトして横に次の木（4種からランダム選択）が生える。
 */
export const CoupleTreeView: React.FC<CoupleTreeViewProps> = ({
  totalRevealedDays,
  pairSeed,
}) => {
  const [tapBounce] = useState(() => new Animated.Value(1));

  const progress = useMemo(
    () => computeCoupleTreeProgress(totalRevealedDays),
    [totalRevealedDays]
  );

  const handlePressTree = () => {
    const useNative = Platform.OS !== 'web';
    Animated.sequence([
      Animated.spring(tapBounce, {
        toValue: 1.03,
        friction: 5,
        tension: 180,
        useNativeDriver: useNative,
      }),
      Animated.spring(tapBounce, {
        toValue: 1,
        friction: 6,
        tension: 140,
        useNativeDriver: useNative,
      }),
    ]).start();
  };

  return (
    <View style={styles.container}>
      <Pressable onPress={handlePressTree} style={styles.treePressable}>
        <Animated.View style={[styles.treeWrap, { transform: [{ scale: tapBounce }] }]}>
          <CoupleTreeIllustration progress={progress} pairSeed={pairSeed} height={186} />
        </Animated.View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 8,
    marginBottom: 8,
  },
  treePressable: {
    width: '100%',
  },
  treeWrap: {
    width: '100%',
  },
});

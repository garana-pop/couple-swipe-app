import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  computeCoupleTreeProgress,
  getTreeStageGrowthFraction,
  TreeSpeciesId,
} from '../constants/coupleTree';
import { ThemeColors } from '../constants/theme';
import { usePromoMode } from '../context/PromoModeContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { triggerImpactLightHaptic } from '../lib/haptics';
import {
  CoupleTreeIllustration,
  CoupleTreeIllustrationHandle,
} from './CoupleTreeIllustration';

interface CoupleTreeViewProps {
  totalRevealedDays: number;
  /** ペア固有シード（ペアIDなど）。木ごとのランダム樹種決定に利用する */
  pairSeed?: string | null;
}

/**
 * ホーム画面の余白に直接スクラッチアート調シルエットの木だけを配置するビュー（カード枠・背景なし）。
 * - 100日ごとに少しズームアウトして横に次の木（4種からランダム選択）が生える
 * - タッチすると木が少し揺れ、成長した木（10日以上）だと葉・花びら・雪がひらひら落ちる
 * - 木の下に次の成長段階までの進捗（例: 1/3）をさりげなく表示
 */
export const CoupleTreeView: React.FC<CoupleTreeViewProps> = ({
  totalRevealedDays,
  pairSeed,
}) => {
  const { treePalette } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { isAvailable: isPromoAvailable, state: promoState, treeLeafTriggerCount } = usePromoMode();
  const treeRef = useRef<CoupleTreeIllustrationHandle | null>(null);
  const containerWidthRef = useRef<number>(320);
  const tapCounterRef = useRef<number>(0);

  const isPromoActive = isPromoAvailable && promoState.enabled;
  const effectiveTotalDays =
    isPromoActive && typeof promoState.treeDaysOverride === 'number'
      ? promoState.treeDaysOverride
      : totalRevealedDays;

  const previewSpecies: TreeSpeciesId | undefined =
    isPromoActive && promoState.treeSpeciesOverride !== 'auto'
      ? promoState.treeSpeciesOverride
      : undefined;

  const previewSpeciesByTree = useMemo<Partial<Record<number, TreeSpeciesId>> | undefined>(() => {
    if (!isPromoActive) return undefined;
    const map: Partial<Record<number, TreeSpeciesId>> = {};
    if (promoState.treeSpeciesOverride !== 'auto') {
      map[1] = promoState.treeSpeciesOverride;
    }
    if (promoState.treeSecondSpeciesOverride !== 'auto') {
      map[2] = promoState.treeSecondSpeciesOverride;
    }
    return Object.keys(map).length > 0 ? map : undefined;
  }, [isPromoActive, promoState.treeSpeciesOverride, promoState.treeSecondSpeciesOverride]);

  const progress = useMemo(
    () => computeCoupleTreeProgress(effectiveTotalDays),
    [effectiveTotalDays]
  );

  useEffect(() => {
    if (!isPromoActive || treeLeafTriggerCount <= 0) return;
    const dir: 1 | -1 = treeLeafTriggerCount % 2 === 0 ? 1 : -1;
    treeRef.current?.triggerTap(dir, dir > 0 ? 0.35 : 0.65);
  }, [isPromoActive, treeLeafTriggerCount]);

  const growthFraction = useMemo(() => getTreeStageGrowthFraction(progress), [progress]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0) {
      containerWidthRef.current = w;
    }
  }, []);

  const handlePressTree = useCallback((event: GestureResponderEvent) => {
    const width = containerWidthRef.current || 320;
    const rawX = event.nativeEvent?.locationX;
    const tapRatioX =
      typeof rawX === 'number' && Number.isFinite(rawX)
        ? Math.max(0.05, Math.min(0.95, rawX / width))
        : 0.5;

    const nextId = tapCounterRef.current + 1;
    tapCounterRef.current = nextId;

    // 左側を触ったら右へ、右側を触ったら左へ揺れる（中央付近は交互に揺らす）
    const direction: 1 | -1 =
      Math.abs(tapRatioX - 0.5) < 0.08 ? (nextId % 2 === 0 ? 1 : -1) : tapRatioX < 0.5 ? 1 : -1;

    triggerImpactLightHaptic();
    treeRef.current?.triggerTap(direction, tapRatioX);
  }, []);

  return (
    <View style={styles.container} onLayout={handleLayout}>
      <Pressable onPress={handlePressTree} style={styles.treePressable}>
        <View style={styles.treeWrap}>
          <CoupleTreeIllustration
            ref={treeRef}
            progress={progress}
            pairSeed={pairSeed}
            previewSpecies={previewSpecies}
            previewSpeciesByTree={previewSpeciesByTree}
            palette={treePalette}
            height={186}
          />
        </View>
      </Pressable>
      <Text
        style={styles.growthFractionText}
        accessibilityLabel={growthFraction.label}
        allowFontScaling={false}
      >
        {growthFraction.label}
      </Text>
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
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
    growthFractionText: {
      marginTop: -12,
      fontSize: 10,
      fontWeight: '500',
      letterSpacing: 1.4,
      color: colors.textLight,
      opacity: isDark ? 0.42 : 0.56,
      fontVariant: ['tabular-nums'],
    },
  });

import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { encode, type QrCodeGenerateOptions } from 'uqr';
import { ThemeColors } from '../constants/theme';
import { useThemedStyles } from '../context/ThemeContext';

const QR_DEFAULT_FOREGROUND = '#2D2522';
const QR_DEFAULT_BACKGROUND = '#FFFFFF';

interface QrCodeSvgProps {
  /** QR コードに埋め込む文字列 */
  value: string;
  /** 描画サイズ（正方形 px） */
  size?: number;
  /** モジュール（黒点）の塗り色 */
  color?: string;
  /** 背景色 */
  backgroundColor?: string;
  /** 誤り訂正レベル（既定: M = 15%） */
  ecc?: QrCodeGenerateOptions['ecc'];
  /** クワイエットゾーン（周囲余白のモジュール数・ISO 標準既定: 4） */
  border?: number;
  /** アクセシビリティラベル */
  accessibilityLabel?: string;
}

/**
 * uqr + react-native-svg による軽量・高コントラスト QR コード描画コンポーネント。
 * 連続する黒モジュールを行単位で単一の SVG Path に結合するため、ノード数が極めて少なく
 * サブピクセル隙間による読み取り劣化も起きにくい。
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 200,
  color = QR_DEFAULT_FOREGROUND,
  backgroundColor = QR_DEFAULT_BACKGROUND,
  ecc = 'M',
  border = 4,
  accessibilityLabel,
}) => {
  const styles = useThemedStyles(createStyles);
  const encoded = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const qr = encode(trimmed, { ecc, border });
      const modules = qr.data;
      const moduleCount = qr.size;
      const segments: string[] = [];

      for (let y = 0; y < moduleCount; y++) {
        const row = modules[y];
        let x = 0;
        while (x < moduleCount) {
          if (!row[x]) {
            x++;
            continue;
          }
          let runEnd = x + 1;
          while (runEnd < moduleCount && row[runEnd]) {
            runEnd++;
          }
          const runWidth = runEnd - x;
          segments.push(`M${x} ${y}h${runWidth}v1h-${runWidth}Z`);
          x = runEnd;
        }
      }

      return {
        moduleCount,
        pathData: segments.join(''),
      };
    } catch {
      return null;
    }
  }, [value, ecc, border]);

  if (!encoded) {
    return null;
  }

  return (
    <View
      style={[styles.wrapper, { width: size, height: size, backgroundColor }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel ?? 'QR code'}
    >
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${encoded.moduleCount} ${encoded.moduleCount}`}
      >
        <Rect
          x={0}
          y={0}
          width={encoded.moduleCount}
          height={encoded.moduleCount}
          fill={backgroundColor}
        />
        <Path d={encoded.pathData} fill={color} />
      </Svg>
    </View>
  );
};

const createStyles = (_colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
  wrapper: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  });

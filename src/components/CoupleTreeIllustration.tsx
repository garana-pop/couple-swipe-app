import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Easing, LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  G,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import {
  CoupleTreeProgress,
  DAYS_PER_TREE,
  GROWN_TREE_LEAF_DROP_MIN_DAY,
  SILHOUETTE_TREE_PALETTE,
  SilhouetteTreePalette,
  TreeSpeciesId,
  computeCoupleTreeProgress,
  hashPairSeed,
  pickTreeSpecies,
} from '../constants/coupleTree';

export interface CoupleTreeIllustrationHandle {
  /** タッチ操作で木を揺らし、成長した木なら葉を落とす */
  triggerTap: (direction: 1 | -1, tapRatioX: number) => void;
}

export interface CoupleTreeIllustrationProps {
  /** 累計双方完了日数（progress を直接渡す場合は省略可） */
  totalDays?: number;
  /** 計算済みの進捗（指定時は totalDays より優先） */
  progress?: CoupleTreeProgress;
  /** ペア固有シード（pairId を渡すとペア2人で同じランダム樹種順列になる） */
  pairSeed?: string | number | null;
  /** プレビュー用に日数を強制指定 */
  previewDay?: number;
  /** プレビュー用に単一樹種を強制指定（省略時は pairSeed に応じたランダム） */
  previewSpecies?: TreeSpeciesId;
  /** プレビュー用に木番号（1, 2, ...）ごとの樹種を個別指定 */
  previewSpeciesByTree?: Partial<Record<number, TreeSpeciesId>>;
  /** シルエット単色＋影パレットの上書き（省略時はソリッド黒） */
  palette?: SilhouetteTreePalette;
  /** 高さ（px）。横幅は親コンテナ幅 100% にフィット */
  height?: number;
  /** そよ風・舞い散る葉/花びら/雪のアニメーションを有効にするか */
  animated?: boolean;
  /** 将来の小動物シルエットを差し込む前景 SVG スロット */
  critterSlot?: React.ReactNode;
}

const VIEW_W = 320;
const VIEW_H = 156;
const GROUND_Y = 136;

interface TreeSlotLayout {
  x: number;
  yOffset: number;
  scale: number;
}

function getZoomOutSlots(treeCount: number): TreeSlotLayout[] {
  switch (treeCount) {
    case 1:
      return [{ x: 160, yOffset: 0, scale: 1.0 }];
    case 2:
      return [
        { x: 112, yOffset: -1, scale: 0.82 },
        { x: 214, yOffset: 1, scale: 0.82 },
      ];
    case 3:
      return [
        { x: 76, yOffset: -2, scale: 0.7 },
        { x: 160, yOffset: 0, scale: 0.7 },
        { x: 244, yOffset: 1, scale: 0.7 },
      ];
    case 4:
      return [
        { x: 56, yOffset: -2, scale: 0.6 },
        { x: 125, yOffset: 0, scale: 0.6 },
        { x: 195, yOffset: -1, scale: 0.6 },
        { x: 264, yOffset: 1, scale: 0.6 },
      ];
    case 5:
      return [
        { x: 44, yOffset: -2, scale: 0.52 },
        { x: 102, yOffset: 0, scale: 0.52 },
        { x: 160, yOffset: -1, scale: 0.52 },
        { x: 218, yOffset: 0, scale: 0.52 },
        { x: 276, yOffset: 1, scale: 0.52 },
      ];
    default:
      return [
        { x: 36, yOffset: -2, scale: 0.46 },
        { x: 86, yOffset: 0, scale: 0.46 },
        { x: 136, yOffset: -1, scale: 0.46 },
        { x: 186, yOffset: 0, scale: 0.46 },
        { x: 236, yOffset: -1, scale: 0.46 },
        { x: 284, yOffset: 1, scale: 0.46 },
      ];
  }
}

function n1(v: number): string {
  return v.toFixed(1);
}

function lerp(a: number, b: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return a + (b - a) * c;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface BranchSegment {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  w0: number;
  w1: number;
  depth: number;
  angle: number;
}

export interface TreeCanopyAnchor {
  x: number;
  y: number;
}

export interface SingleSilhouetteGeometry {
  solidBodyPath: string;
  twigPaths: string;
  fineTwigPaths: string;
  groundShadowRx: number;
  minTreeY: number;
  canopyAnchors: TreeCanopyAnchor[];
}

export interface FallingParticlesGeometry {
  layerA: string;
  layerB: string;
}

function buildTaperedBranchPath(seg: BranchSegment): string {
  const { x0, y0, cx, cy, x1, y1, w0, w1 } = seg;
  const dx0 = cx - x0;
  const dy0 = cy - y0;
  const len0 = Math.hypot(dx0, dy0) || 1;
  const nx0 = -dy0 / len0;
  const ny0 = dx0 / len0;

  const dx1 = x1 - cx;
  const dy1 = y1 - cy;
  const len1 = Math.hypot(dx1, dy1) || 1;
  const nx1 = -dy1 / len1;
  const ny1 = dx1 / len1;

  const nxc = (nx0 + nx1) * 0.5;
  const nyc = (ny0 + ny1) * 0.5;
  const clen = Math.hypot(nxc, nyc) || 1;
  const mx = nxc / clen;
  const my = nyc / clen;

  const r0 = Math.max(0.42, w0 * 0.5);
  const rm = Math.max(0.32, (w0 + w1) * 0.25);
  const r1 = Math.max(0.22, w1 * 0.5);

  const lx0 = x0 + nx0 * r0;
  const ly0 = y0 + ny0 * r0;
  const lxc = cx + mx * rm;
  const lyc = cy + my * rm;
  const lx1 = x1 + nx1 * r1;
  const ly1 = y1 + ny1 * r1;

  const rx0 = x0 - nx0 * r0;
  const ry0 = y0 - ny0 * r0;
  const rxc = cx - mx * rm;
  const ryc = cy - my * rm;
  const rx1 = x1 - nx1 * r1;
  const ry1 = y1 - ny1 * r1;

  return `M${n1(lx0)} ${n1(ly0)}Q${n1(lxc)} ${n1(lyc)} ${n1(lx1)} ${n1(ly1)}L${n1(rx1)} ${n1(ry1)}Q${n1(rxc)} ${n1(ryc)} ${n1(rx0)} ${n1(ry0)}Z`;
}

/** 尖りのある自然な広葉シルエット */
function appendBroadLeaf(
  x: number,
  y: number,
  len: number,
  wid: number,
  angle: number
): string {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tipX = x + cos * len;
  const tipY = y + sin * len;
  const midX = x + cos * len * 0.46;
  const midY = y + sin * len * 0.46;
  const px = -sin * wid;
  const py = cos * wid;
  return `M${n1(x)} ${n1(y)}Q${n1(midX + px)} ${n1(midY + py)} ${n1(tipX)} ${n1(tipY)}Q${n1(midX - px)} ${n1(midY - py)} ${n1(x)} ${n1(y)}Z`;
}

/** 先端にわずかな切れ込みを持つ繊細な桜の花びらシルエット */
function appendNotchedSakuraPetal(
  x: number,
  y: number,
  len: number,
  wid: number,
  angle: number
): string {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;

  const tipLx = x + cos * len + px * (wid * 0.34);
  const tipLy = y + sin * len + py * (wid * 0.34);
  const notchX = x + cos * (len * 0.8);
  const notchY = y + sin * (len * 0.8);
  const tipRx = x + cos * len - px * (wid * 0.34);
  const tipRy = y + sin * len - py * (wid * 0.34);

  const ctrlLx = x + cos * (len * 0.55) + px * wid;
  const ctrlLy = y + sin * (len * 0.55) + py * wid;
  const ctrlRx = x + cos * (len * 0.55) - px * wid;
  const ctrlRy = y + sin * (len * 0.55) - py * wid;

  return `M${n1(x)} ${n1(y)}Q${n1(ctrlLx)} ${n1(ctrlLy)} ${n1(tipLx)} ${n1(tipLy)}L${n1(notchX)} ${n1(notchY)}L${n1(tipRx)} ${n1(tipRy)}Q${n1(ctrlRx)} ${n1(ctrlRy)} ${n1(x)} ${n1(y)}Z`;
}

/** 切り絵シルエットで一目で「桜」とわかる5弁小花 */
function appendSakuraBlossom(cx: number, cy: number, radius: number, baseAngle: number): string {
  const parts: string[] = [];
  for (let i = 0; i < 5; i++) {
    const a = baseAngle + (i * Math.PI * 2) / 5;
    const sx = cx + Math.cos(a) * (radius * 0.14);
    const sy = cy + Math.sin(a) * (radius * 0.14);
    parts.push(appendNotchedSakuraPetal(sx, sy, radius, radius * 0.42, a));
  }
  return parts.join('');
}

/** シャープな5裂もみじ葉シルエット（切り絵で一目で紅葉とわかる） */
function appendMapleLeaf(x: number, y: number, len: number, angle: number): string {
  const lobes = [
    { da: -1.15, scale: 0.56, w: 0.16 },
    { da: -0.58, scale: 0.84, w: 0.18 },
    { da: 0, scale: 1.0, w: 0.2 },
    { da: 0.58, scale: 0.84, w: 0.18 },
    { da: 1.15, scale: 0.56, w: 0.16 },
  ];
  const parts: string[] = [];
  for (const lobe of lobes) {
    const a = angle + lobe.da;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const l = len * lobe.scale;
    const w = len * lobe.w;
    const tipX = x + ca * l;
    const tipY = y + sa * l;
    const midX = x + ca * l * 0.46;
    const midY = y + sa * l * 0.46;
    const px = -sa * w;
    const py = ca * w;
    parts.push(
      `M${n1(x)} ${n1(y)}Q${n1(midX + px)} ${n1(midY + py)} ${n1(tipX)} ${n1(tipY)}Q${n1(midX - px)} ${n1(midY - py)} ${n1(x)} ${n1(y)}Z`
    );
  }
  return parts.join('');
}

/** 繊細な6芒の雪の結晶（冬木立の舞うモチーフ用・黒一色切り絵） */
function appendSnowCrystal(cx: number, cy: number, r: number, rot: number): string {
  const parts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * Math.PI) / 3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const px = -sa * (r * 0.18);
    const py = ca * (r * 0.18);
    const tx = cx + ca * r;
    const ty = cy + sa * r;
    const mx = cx + ca * (r * 0.52);
    const my = cy + sa * (r * 0.52);
    parts.push(
      `M${n1(cx)} ${n1(cy)}L${n1(mx + px)} ${n1(my + py)}L${n1(tx)} ${n1(ty)}L${n1(mx - px)} ${n1(my - py)}Z`
    );
  }
  return parts.join('');
}

function appendSmallDot(x: number, y: number, r: number): string {
  return `M${n1(x - r)} ${n1(y)}A${n1(r)} ${n1(r)} 0 1 0 ${n1(x + r)} ${n1(y)}A${n1(r)} ${n1(r)} 0 1 0 ${n1(x - r)} ${n1(y)}Z`;
}

/**
 * 1本分の黒一色シルエット木を生成（4樹種それぞれの樹形・葉・枝ぶりで明確に差別化）
 */
export function generateSilhouetteTree(
  day: number,
  species: TreeSpeciesId,
  treeSeed: number
): SingleSilhouetteGeometry {
  const growth = Math.max(0, Math.min(1, (day - 10) / 90));
  const speciesOffset =
    species === 'broadleaf' ? 17 : species === 'sakura' ? 53 : species === 'maple' ? 89 : 131;
  const rng = createRng(treeSeed * 997 + speciesOffset);

  const isWinter = species === 'winter';
  const isMaple = species === 'maple';
  const isSakura = species === 'sakura';

  // 冬木立は葉を落とす代わりに6段階の繊細な枝網まで展開し、切り絵ならではの美しさを出す
  const maxDepth = isWinter
    ? day < 18
      ? 3
      : day < 35
        ? 4
        : day < 65
          ? 5
          : 6
    : day < 18
      ? 2
      : day < 35
        ? 3
        : day < 65
          ? 4
          : 5;

  const baseLen = lerp(
    18,
    isWinter ? 28.5 : isSakura ? 31.0 : isMaple ? 29.5 : 34.5,
    growth
  );
  const baseWidth = lerp(3.8, isWinter ? 7.8 : isMaple ? 8.0 : isSakura ? 8.6 : 9.2, growth);
  const spreadFactor = isSakura ? 1.28 : isMaple ? 1.22 : isWinter ? 1.12 : 0.94;

  const segments: BranchSegment[] = [];

  const trunkLean = (rng() - 0.52) * (isMaple ? 0.24 : 0.15);
  const trunkAngle = -Math.PI / 2 + trunkLean;
  const trunkX1 = Math.cos(trunkAngle) * baseLen;
  const trunkY1 = Math.sin(trunkAngle) * baseLen;
  const trunkCx = Math.cos(trunkAngle + (isMaple ? 0.24 : 0.14)) * (baseLen * 0.52);
  const trunkCy = Math.sin(trunkAngle + (isMaple ? 0.24 : 0.14)) * (baseLen * 0.52);

  segments.push({
    x0: 0,
    y0: 1,
    cx: trunkCx,
    cy: trunkCy,
    x1: trunkX1,
    y1: trunkY1,
    w0: baseWidth,
    w1: baseWidth * 0.64,
    depth: 0,
    angle: trunkAngle,
  });

  if (day >= 22) {
    const rootScale = lerp(0.5, 1.0, (day - 22) / 78);
    segments.push({
      x0: -baseWidth * 0.18,
      y0: -5.5 * rootScale,
      cx: -baseWidth * 0.72,
      cy: 0.4,
      x1: -baseWidth * 1.45 * rootScale,
      y1: 2.0,
      w0: baseWidth * 0.44 * rootScale,
      w1: 0.6,
      depth: 0,
      angle: Math.PI * 0.85,
    });
    segments.push({
      x0: baseWidth * 0.2,
      y0: -5 * rootScale,
      cx: baseWidth * 0.76,
      cy: 0.6,
      x1: baseWidth * 1.52 * rootScale,
      y1: 2.2,
      w0: baseWidth * 0.42 * rootScale,
      w1: 0.6,
      depth: 0,
      angle: Math.PI * 0.15,
    });
  }

  const growBranch = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    width: number,
    depth: number
  ) => {
    const minLen = isWinter ? 3.2 : 4.5;
    const minWidth = isWinter ? 0.2 : 0.28;
    if (depth > maxDepth || length < minLen || width < minWidth || y0 < -120) return;

    const bendAmp = isMaple ? 0.62 : isWinter ? 0.36 : isSakura ? 0.4 : 0.28;
    const bend = (rng() - 0.5) * bendAmp;
    const endAngle = angle + bend * 0.45;

    // 樹冠の頂部付近では枝先を水平に潰さず、自然な丸みが出るよう長さを滑らかに減衰させる
    const domeFade = y0 < -82 ? Math.max(0.42, 1 - (-82 - y0) / 52) : 1;
    const effLen = length * domeFade;

    let dx = Math.cos(endAngle) * effLen;
    let dy = Math.sin(endAngle) * effLen;
    const ceilingY = -124 + Math.min(18, Math.abs(x0) * 0.14);
    if (y0 + dy < ceilingY && dy < 0) {
      const ratio = Math.max(0.18, (ceilingY - y0) / dy);
      dx *= ratio;
      dy *= ratio;
    }

    const x1 = x0 + dx;
    const y1 = y0 + dy;
    const midAngle = angle + bend;
    const midLen = Math.hypot(dx, dy) * 0.52;
    const cx = x0 + Math.cos(midAngle) * midLen;
    const cy = Math.max(ceilingY - 1, y0 + Math.sin(midAngle) * midLen);

    segments.push({
      x0,
      y0,
      cx,
      cy,
      x1,
      y1,
      w0: width,
      w1: width * 0.62,
      depth,
      angle: endAngle,
    });

    if (depth >= maxDepth) return;

    const childCount =
      depth === 1
        ? day >= 20
          ? 3
          : 2
        : depth === 2
          ? rng() > (isWinter ? 0.32 : 0.42)
            ? 3
            : 2
          : 2;

    for (let i = 0; i < childCount; i++) {
      const t = childCount === 2 ? (i === 0 ? -1 : 1) : i - 1;
      const baseSpread =
        depth === 1
          ? (0.46 + rng() * 0.2) * spreadFactor
          : (0.36 + rng() * 0.26) * spreadFactor;
      let nextAngle = endAngle + t * baseSpread + (rng() - 0.5) * 0.18;
      if (nextAngle > -0.15 && nextAngle < Math.PI * 0.5) {
        nextAngle = -0.15 - rng() * 0.18;
      }
      if (nextAngle < -Math.PI + 0.15 || nextAngle > Math.PI * 0.5) {
        nextAngle = -Math.PI + 0.15 + rng() * 0.18;
      }

      const lenRatio =
        depth === 1
          ? isWinter
            ? 0.68 + rng() * 0.12
            : 0.72 + rng() * 0.14
          : isWinter
            ? 0.65 + rng() * 0.13
            : 0.66 + rng() * 0.16;
      const startMix = childCount === 3 && i !== 1 && rng() > 0.45 ? 0.76 : 1;
      const sx = startMix < 1 ? lerp(cx, x1, startMix) : x1;
      const sy = startMix < 1 ? lerp(cy, y1, startMix) : y1;

      growBranch(
        sx,
        sy,
        nextAngle,
        effLen * lenRatio,
        width * (isWinter ? 0.64 + rng() * 0.06 : 0.6 + rng() * 0.08),
        depth + 1
      );
    }
  };

  const primaryCount = day >= 16 ? 3 : 2;
  for (let i = 0; i < primaryCount; i++) {
    const t = primaryCount === 2 ? (i === 0 ? -1 : 1) : i - 1;
    const spread = (0.48 + rng() * 0.16) * spreadFactor;
    const nextAngle = trunkAngle + t * spread + (rng() - 0.5) * 0.1;
    const startFactor = i === 1 ? 1 : 0.84 + rng() * 0.12;
    const sx = lerp(trunkCx, trunkX1, startFactor);
    const sy = lerp(trunkCy, trunkY1, startFactor);
    growBranch(
      sx,
      sy,
      nextAngle,
      baseLen * (0.76 + rng() * 0.12),
      baseWidth * 0.6,
      1
    );
  }

  const solidParts: string[] = [];
  const twigParts: string[] = [];
  const fineTwigParts: string[] = [];
  let minTreeY = -12;

  for (const seg of segments) {
    minTreeY = Math.min(minTreeY, seg.y0, seg.cy, seg.y1);
    if (seg.w0 >= 1.35) {
      solidParts.push(buildTaperedBranchPath(seg));
    } else if (seg.w0 >= 0.62) {
      twigParts.push(
        `M${n1(seg.x0)} ${n1(seg.y0)}Q${n1(seg.cx)} ${n1(seg.cy)} ${n1(seg.x1)} ${n1(seg.y1)}`
      );
    } else {
      fineTwigParts.push(
        `M${n1(seg.x0)} ${n1(seg.y0)}Q${n1(seg.cx)} ${n1(seg.cy)} ${n1(seg.x1)} ${n1(seg.y1)}`
      );
    }
  }

  const leafRng = createRng(treeSeed * 4391 + speciesOffset * 13);
  const tipBranches = segments.filter((s) => s.depth >= Math.max(2, maxDepth - 1));
  const rawAnchors: TreeCanopyAnchor[] = [];

  if (isWinter) {
    for (const seg of tipBranches) {
      rawAnchors.push({ x: seg.x1, y: seg.y1 });
    }
    // 冬木立：葉はつけず、Day 45〜100 で枝先に極小の冬芽・樹氷の粒だけを静かに添える
    if (day >= 45) {
      const budProb = lerp(0.18, 0.52, (day - 45) / 55);
      for (const seg of tipBranches) {
        if (seg.depth === maxDepth && leafRng() < budProb) {
          const budR = 0.9 + leafRng() * 0.55;
          minTreeY = Math.min(minTreeY, seg.y1 - budR);
          solidParts.push(appendSmallDot(seg.x1, seg.y1, budR));
        }
      }
    }
  } else if (isSakura) {
    // さくら：切れ込み花びら＋5弁小花のレースシルエット
    const petalsPerTip = Math.round(lerp(3, 5, growth));
    const blossomProb = day < 45 ? 0.18 : day < 60 ? 0.45 : 0.65;

    for (const seg of tipBranches) {
      const isOuterTip = seg.depth === maxDepth;
      if (isOuterTip && leafRng() < blossomProb) {
        const r = (2.8 + leafRng() * 1.4) * lerp(0.85, 1.05, growth);
        const bx = seg.x1 + (leafRng() - 0.5) * 4;
        const by = Math.max(-126, seg.y1 + (leafRng() - 0.5) * 4);
        minTreeY = Math.min(minTreeY, by - r);
        solidParts.push(appendSakuraBlossom(bx, by, r, leafRng() * Math.PI * 2));
      }

      const count = isOuterTip ? petalsPerTip : Math.max(1, Math.floor(petalsPerTip * 0.55));
      for (let i = 0; i < count; i++) {
        const along = 0.45 + leafRng() * 0.65;
        const baseX = lerp(seg.cx, seg.x1, Math.min(1, along));
        const baseY = lerp(seg.cy, seg.y1, Math.min(1, along));
        const jitterR = lerp(4.5, 12.5, growth) * (0.45 + leafRng() * 0.75);
        const jitterA = leafRng() * Math.PI * 2;
        const lx = baseX + Math.cos(jitterA) * jitterR;
        const ly = Math.min(-18, Math.max(-127, baseY + Math.sin(jitterA) * jitterR * 0.78));

        const len = (3.4 + leafRng() * 2.1) * lerp(0.85, 1.06, growth);
        minTreeY = Math.min(minTreeY, ly - len * 0.7);
        rawAnchors.push({ x: lx, y: ly });
        solidParts.push(appendNotchedSakuraPetal(lx, ly, len, len * 0.46, leafRng() * Math.PI * 2));
      }
    }
  } else if (isMaple) {
    // もみじ：5裂もみじ葉シルエットを抜け感よく散りばめ、うねる枝を見せる
    const leavesPerTip = Math.round(lerp(2, 4, growth));
    for (const seg of tipBranches) {
      const isOuterTip = seg.depth === maxDepth;
      const count = isOuterTip ? leavesPerTip : Math.max(1, Math.floor(leavesPerTip * 0.5));
      for (let i = 0; i < count; i++) {
        const along = 0.4 + leafRng() * 0.7;
        const baseX = lerp(seg.cx, seg.x1, Math.min(1, along));
        const baseY = lerp(seg.cy, seg.y1, Math.min(1, along));
        const jitterR = lerp(4, 12, growth) * (0.4 + leafRng() * 0.75);
        const jitterA = leafRng() * Math.PI * 2;
        const lx = baseX + Math.cos(jitterA) * jitterR;
        const ly = Math.min(-18, Math.max(-127, baseY + Math.sin(jitterA) * jitterR * 0.8));

        const len = (4.2 + leafRng() * 2.2) * lerp(0.84, 1.06, growth);
        minTreeY = Math.min(minTreeY, ly - len * 0.7);
        rawAnchors.push({ x: lx, y: ly });
        solidParts.push(appendMapleLeaf(lx, ly, len, leafRng() * Math.PI * 2));
      }
    }
  } else {
    // 広葉樹：端正で豊かな丸みのある樹冠に、シャープな広葉を抜け感よく配置
    const leavesPerTip = Math.round(lerp(4, 6, growth));
    for (const seg of tipBranches) {
      const isOuterTip = seg.depth === maxDepth;
      const count = isOuterTip ? leavesPerTip : Math.max(1, Math.floor(leavesPerTip * 0.55));
      for (let i = 0; i < count; i++) {
        const along = 0.4 + leafRng() * 0.7;
        const baseX = lerp(seg.cx, seg.x1, Math.min(1, along));
        const baseY = lerp(seg.cy, seg.y1, Math.min(1, along));
        const jitterR = lerp(4.5, 12.5, growth) * (0.42 + leafRng() * 0.75);
        const jitterA = leafRng() * Math.PI * 2;
        const lx = baseX + Math.cos(jitterA) * jitterR;
        const ly = Math.min(-18, Math.max(-127, baseY + Math.sin(jitterA) * jitterR * 0.82));

        const len = (4.3 + leafRng() * 2.5) * lerp(0.85, 1.08, growth);
        minTreeY = Math.min(minTreeY, ly - len * 0.7);
        rawAnchors.push({ x: lx, y: ly });
        solidParts.push(appendBroadLeaf(lx, ly, len, len * 0.45, leafRng() * Math.PI * 2));
      }
    }
  }

  // 葉が木より高く舞って見えないよう、樹冠最上端および各枝葉の実座標から内側・下側へ収めたアンカーを構築
  const safeCrownFloorY = minTreeY + Math.max(7, Math.abs(minTreeY) * 0.16);
  const maxAnchorSamples = 36;
  const sampleStep = Math.max(1, Math.floor(rawAnchors.length / maxAnchorSamples));
  const canopyAnchors: TreeCanopyAnchor[] = [];
  for (let idx = 0; idx < rawAnchors.length && canopyAnchors.length < maxAnchorSamples; idx += sampleStep) {
    const pt = rawAnchors[idx];
    canopyAnchors.push({
      x: pt.x * 0.86,
      y: Math.min(-8, Math.max(safeCrownFloorY, pt.y + 5.5)),
    });
  }
  if (canopyAnchors.length === 0) {
    canopyAnchors.push({
      x: 0,
      y: Math.min(-8, Math.max(safeCrownFloorY, minTreeY * 0.62)),
    });
  }

  return {
    solidBodyPath: solidParts.join(''),
    twigPaths: twigParts.join(''),
    fineTwigPaths: fineTwigParts.join(''),
    groundShadowRx: lerp(24, 58, growth),
    minTreeY,
    canopyAnchors,
  };
}

/** ステージ上に並ぶ各樹種ごとに、その木周辺から舞い散る黒シルエット（葉／桜／もみじ／雪結晶）を生成 */
export function generateFallingSilhouetteParticles(
  trees: {
    treeNumber: number;
    treeDay: number;
    species: TreeSpeciesId;
    slot: TreeSlotLayout;
    geom?: SingleSilhouetteGeometry | null;
  }[]
): FallingParticlesGeometry {
  const a: string[] = [];
  const b: string[] = [];

  for (const tree of trees) {
    // 小さな芽の時期は散らない（冬木立は Day 20 から、その他は Day 30 から舞い始める）
    const minDay = tree.species === 'winter' ? 20 : 30;
    if (tree.treeDay < minDay) continue;

    const rng = createRng(tree.treeNumber * 1237 + (tree.species === 'winter' ? 907 : 409));
    const t = Math.min(1, (tree.treeDay - minDay) / (100 - minDay));
    const baseMax = trees.length === 1 ? 15 : Math.max(5, Math.round(14 / Math.sqrt(trees.length)));
    const count = Math.round(lerp(Math.min(5, baseMax), baseMax, t));
    const spanX = (trees.length === 1 ? 94 : 68) * tree.slot.scale;
    const anchors = tree.geom?.canopyAnchors ?? [];
    const crownTopSvgY =
      GROUND_Y + tree.slot.yOffset + (tree.geom?.minTreeY ?? -58) * tree.slot.scale;

    for (let i = 0; i < count; i++) {
      let px: number;
      let py: number;

      if (tree.species === 'winter') {
        px = Math.max(14, Math.min(VIEW_W - 14, tree.slot.x + (rng() - 0.5) * spanX * 2));
        const snowTopY = Math.max(14, crownTopSvgY - 4 * tree.slot.scale);
        const snowSpanY = Math.max(24, GROUND_Y + tree.slot.yOffset - 16 - snowTopY);
        py = snowTopY + rng() * snowSpanY;
      } else if (anchors.length > 0) {
        // 実際の枝葉アンカーから地面方向へのみ舞い降りる軌跡に配置し、樹冠や肩より上へ浮かせない
        const anchor = anchors[Math.floor(rng() * anchors.length)];
        const fallProgress = rng();
        const anchorSvgX = tree.slot.x + anchor.x * tree.slot.scale;
        const anchorSvgY = GROUND_Y + tree.slot.yOffset + anchor.y * tree.slot.scale;
        const windSpread = (12 + fallProgress * 36) * tree.slot.scale;
        px = Math.max(14, Math.min(VIEW_W - 14, anchorSvgX + (rng() - 0.5) * windSpread * 2));
        const maxPy = Math.max(anchorSvgY + 4, GROUND_Y + tree.slot.yOffset - 18);
        py = anchorSvgY + fallProgress * (maxPy - anchorSvgY);
      } else {
        px = Math.max(14, Math.min(VIEW_W - 14, tree.slot.x + (rng() - 0.5) * spanX * 1.4));
        const safeTopY = Math.min(GROUND_Y - 22, crownTopSvgY + 10 * tree.slot.scale);
        py = safeTopY + rng() * Math.max(12, GROUND_Y - 18 - safeTopY);
      }

      let shape: string;
      if (tree.species === 'winter') {
        shape =
          i % 3 === 0
            ? appendSnowCrystal(px, py, 2.2 + rng() * 1.1, rng() * Math.PI)
            : appendSmallDot(px, py, 0.85 + rng() * 0.65);
      } else if (tree.species === 'maple') {
        shape = appendMapleLeaf(px, py, 3.8 + rng() * 1.4, rng() * Math.PI * 2);
      } else if (tree.species === 'sakura') {
        const len = 3.5 + rng() * 1.5;
        shape = appendNotchedSakuraPetal(px, py, len, len * 0.46, rng() * Math.PI * 2);
      } else {
        const len = 3.8 + rng() * 1.6;
        shape = appendBroadLeaf(px, py, len, len * 0.4, rng() * Math.PI * 2);
      }

      if (i % 2 === 0) a.push(shape);
      else b.push(shape);
    }
  }

  return { layerA: a.join(''), layerB: b.join('') };
}

/** Day 0〜9 のソリッド黒シルエット幼苗（Day 7〜9 で樹種の個性が現れ始める） */
function renderEarlyStageSilhouette(day: number, species: TreeSpeciesId, color: string) {
  if (day <= 0) {
    return (
      <G>
        <Path d="M -14 1 Q 0 -5 14 1 Z" fill={color} />
        <Ellipse cx={0} cy={-6} rx={4.5} ry={3.4} fill={color} />
      </G>
    );
  }

  if (day <= 2) {
    const h = day === 1 ? 15 : 21;
    const tipY = -2 - h;
    return (
      <G>
        <Path d="M -12 1 Q 0 -4 12 1 Z" fill={color} />
        <Path
          d={`M 0 -2 Q -1.5 ${-2 - h * 0.55} 0.5 ${tipY}`}
          stroke={color}
          strokeWidth={2.0}
          strokeLinecap="round"
          fill="none"
        />
        <Path d={appendBroadLeaf(0.5, tipY + 1, 9, 3.6, -0.45)} fill={color} />
        {day === 2 && (
          <Path d={appendBroadLeaf(-0.2, tipY + 3.5, 8.5, 3.4, -2.65)} fill={color} />
        )}
      </G>
    );
  }

  if (day <= 6) {
    const t = (day - 3) / 3;
    const h = lerp(23, 32, t);
    const s = lerp(0.95, 1.2, t);
    const topY = -2 - h;
    return (
      <G>
        <Path d="M -13 1 Q 0 -4 13 1 Z" fill={color} />
        <Path
          d={`M 0 -2 Q -1.2 ${-2 - h * 0.5} 0 ${topY}`}
          stroke={color}
          strokeWidth={2.1}
          strokeLinecap="round"
          fill="none"
        />
        <Path d={appendBroadLeaf(-0.5, topY + 2, 16 * s, 5.2 * s, -2.85)} fill={color} />
        <Path d={appendBroadLeaf(0.5, topY + 1.5, 16.5 * s, 5.2 * s, -0.3)} fill={color} />
        {day >= 5 && (
          <Path d={appendBroadLeaf(0, topY + 1, 9.5, 3.4, -Math.PI / 2)} fill={color} />
        )}
      </G>
    );
  }

  // Day 7〜9：樹種ごとの個性が少しずつ現れる
  const t = (day - 7) / 2;
  const h = lerp(34, 41, t);
  const topY = -2 - h;

  if (species === 'winter') {
    return (
      <G>
        <Path
          d={`M -1.5 1 Q -0.9 ${-h * 0.5} -0.5 ${topY + 2} L 0.6 ${topY + 2} Q 1 ${-h * 0.5} 1.5 1 Z`}
          fill={color}
        />
        <Path
          d={`M -0.4 ${topY + 18} Q -7 ${topY + 13} -13 ${topY + 7} M -8 ${topY + 12} Q -11 ${topY + 7} -10 ${topY + 3} M 0.4 ${topY + 15} Q 7 ${topY + 10} 13 ${topY + 5} M 7 ${topY + 10} Q 10 ${topY + 5} 9 ${topY + 1} M 0 ${topY + 6} Q -3 ${topY} -5 ${topY - 3} M 0 ${topY + 6} Q 3 ${topY} 5 ${topY - 3}`}
          stroke={color}
          strokeWidth={1.15}
          strokeLinecap="round"
          fill="none"
        />
      </G>
    );
  }

  return (
    <G>
      <Path
        d={`M -1.5 1 Q -0.9 ${-h * 0.5} -0.5 ${topY + 3} L 0.6 ${topY + 3} Q 1 ${-h * 0.5} 1.5 1 Z`}
        fill={color}
      />
      <Path
        d={`M -0.4 ${topY + 17} Q -7 ${topY + 13} -12 ${topY + 8}`}
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d={`M 0.4 ${topY + 15} Q 7 ${topY + 11} 12 ${topY + 6}`}
        stroke={color}
        strokeWidth={1.3}
        strokeLinecap="round"
        fill="none"
      />
      {species === 'maple' ? (
        <>
          <Path d={appendMapleLeaf(-11, topY + 8, 6.2, -2.4)} fill={color} />
          <Path d={appendMapleLeaf(11, topY + 6, 6.2, -0.7)} fill={color} />
          <Path d={appendMapleLeaf(0, topY + 1, 6.8, -Math.PI / 2)} fill={color} />
        </>
      ) : species === 'sakura' ? (
        <>
          <Path d={appendNotchedSakuraPetal(-1.5, topY + 20, 9.5, 3.8, -2.7)} fill={color} />
          <Path d={appendNotchedSakuraPetal(1.5, topY + 18, 9.5, 3.8, -0.45)} fill={color} />
          <Path d={appendNotchedSakuraPetal(-11, topY + 8, 8.5, 3.5, -2.5)} fill={color} />
          <Path d={appendNotchedSakuraPetal(11, topY + 6, 8.5, 3.5, -0.6)} fill={color} />
          <Path d={appendSakuraBlossom(0, topY + 1, 4.2, 0.2)} fill={color} />
        </>
      ) : (
        <>
          <Path d={appendBroadLeaf(-1.5, topY + 20, 9.5, 3.6, -2.7)} fill={color} />
          <Path d={appendBroadLeaf(1.5, topY + 18, 9.5, 3.6, -0.45)} fill={color} />
          <Path d={appendBroadLeaf(-11, topY + 8, 9.0, 3.4, -2.45)} fill={color} />
          <Path d={appendBroadLeaf(11, topY + 6, 9.0, 3.4, -0.65)} fill={color} />
          <Path d={appendBroadLeaf(0, topY + 2, 10.0, 3.8, -Math.PI / 2)} fill={color} />
        </>
      )}
    </G>
  );
}

const TAP_LEAF_VIEWBOX_HALF = 10;

interface TapLeafItem {
  id: string;
  centeredPathD: string;
  svgX: number;
  svgY: number;
  anim: Animated.Value;
  fallSvgY: number;
  driftSvgX1: number;
  driftSvgX2: number;
  driftSvgX3: number;
  rotStart: string;
  rotMid: string;
  rotEnd: string;
}

/**
 * 葉自身の中心 (0, 0) を回転軸にするため、重心を中心に合わせたローカルパスを生成する。
 * （全画面 Animated.View を回転させると画面端の葉が円運動で樹冠より上へ跳ね上がるのを防ぐ）
 */
export function buildCenteredTapFallingLeafPath(
  species: TreeSpeciesId,
  scale: number,
  angle: number
): string {
  if (species === 'winter') {
    return appendSnowCrystal(0, 0, 2.8 * scale, angle);
  }
  if (species === 'sakura') {
    const len = 5.4 * scale;
    const ox = -Math.cos(angle) * len * 0.5;
    const oy = -Math.sin(angle) * len * 0.5;
    return appendNotchedSakuraPetal(ox, oy, len, 2.2 * scale, angle);
  }
  if (species === 'maple') {
    const len = 4.4 * scale;
    const ox = -Math.cos(angle) * len * 0.45;
    const oy = -Math.sin(angle) * len * 0.45;
    return appendMapleLeaf(ox, oy, len, angle);
  }
  const len = 5.8 * scale;
  const ox = -Math.cos(angle) * len * 0.5;
  const oy = -Math.sin(angle) * len * 0.5;
  return appendBroadLeaf(ox, oy, len, 2.1 * scale, angle);
}

export const CoupleTreeIllustration = forwardRef<
  CoupleTreeIllustrationHandle,
  CoupleTreeIllustrationProps
>(function CoupleTreeIllustration(
  {
    totalDays = 0,
    progress: progressProp,
    pairSeed,
    previewDay,
    previewSpecies,
    previewSpeciesByTree,
    palette = SILHOUETTE_TREE_PALETTE,
    height = 186,
    animated = true,
    critterSlot,
  },
  ref
) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const shadowGradId = `sil-shd-${uid}`;
  const castShadowGradId = `sil-cast-${uid}`;

  const resolvedPairSeed = useMemo(() => hashPairSeed(pairSeed), [pairSeed]);

  const effectiveProgress = useMemo(() => {
    if (typeof previewDay === 'number') {
      return computeCoupleTreeProgress(previewDay);
    }
    return progressProp ?? computeCoupleTreeProgress(totalDays);
  }, [previewDay, progressProp, totalDays]);

  const treesToRender = useMemo(() => {
    const totalCount = effectiveProgress.currentTreeNumber;
    const visibleCount = Math.min(6, Math.max(1, totalCount));
    const firstNumber = totalCount - visibleCount + 1;
    const slots = getZoomOutSlots(visibleCount);

    return slots.map((slot, idx) => {
      const treeNumber = firstNumber + idx;
      const isLatest = treeNumber === totalCount;
      const treeDay = isLatest ? effectiveProgress.daysInCurrentTree : DAYS_PER_TREE;
      const species =
        previewSpeciesByTree?.[treeNumber] ??
        previewSpecies ??
        pickTreeSpecies(resolvedPairSeed, treeNumber);
      const geom =
        treeDay >= 10
          ? generateSilhouetteTree(treeDay, species, treeNumber + (resolvedPairSeed % 97))
          : null;
      return {
        treeNumber,
        treeDay,
        species,
        slot,
        geom,
      };
    });
  }, [
    effectiveProgress.currentTreeNumber,
    effectiveProgress.daysInCurrentTree,
    previewSpecies,
    previewSpeciesByTree,
    resolvedPairSeed,
  ]);

  const maxDayOnStage = useMemo(
    () => treesToRender.reduce((acc, item) => Math.max(acc, item.treeDay), 0),
    [treesToRender]
  );

  const fallingParticles = useMemo(
    () => generateFallingSilhouetteParticles(treesToRender),
    [treesToRender]
  );

  const [swayAnim] = useState(() => new Animated.Value(0));
  const [touchSwayAnim] = useState(() => new Animated.Value(0));
  const [driftAnimA] = useState(() => new Animated.Value(0));
  const [driftAnimB] = useState(() => new Animated.Value(0));
  const [tapLeaves, setTapLeaves] = useState<TapLeafItem[]>([]);
  const [wrapSize, setWrapSize] = useState<{ width: number; height: number }>(() => ({
    width: (VIEW_W / VIEW_H) * height,
    height,
  }));
  const tapCounterRef = useRef<number>(0);
  const mountedRef = useRef(true);

  const handleWrapLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    if (w > 0 && h > 0) {
      setWrapSize((prev) =>
        Math.abs(prev.width - w) < 0.5 && Math.abs(prev.height - h) < 0.5
          ? prev
          : { width: w, height: h }
      );
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // タッチ時の自然な減衰揺れ＆成長した木の落葉アニメーション
  const triggerTap = useCallback(
    (dir: 1 | -1, tapRatioX: number) => {
      const tapId = tapCounterRef.current + 1;
      tapCounterRef.current = tapId;

      const useNative = Platform.OS !== 'web';
      const strength =
        maxDayOnStage <= 0 ? 0.35 : maxDayOnStage < GROWN_TREE_LEAF_DROP_MIN_DAY ? 0.72 : 1;

      touchSwayAnim.stopAnimation();
      touchSwayAnim.setValue(0);
      Animated.sequence([
        Animated.timing(touchSwayAnim, {
          toValue: dir * strength,
          duration: 130,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(touchSwayAnim, {
          toValue: -dir * strength * 0.68,
          duration: 190,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(touchSwayAnim, {
          toValue: dir * strength * 0.36,
          duration: 200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(touchSwayAnim, {
          toValue: -dir * strength * 0.14,
          duration: 180,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(touchSwayAnim, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: useNative,
        }),
      ]).start();

      // 成長した木（10日以上）がステージにある場合のみ、枝葉から数枚の葉（花びら・もみじ・雪）を落とす
      const grownTrees = treesToRender.filter(
        (item) => item.treeDay >= GROWN_TREE_LEAF_DROP_MIN_DAY
      );
      if (grownTrees.length === 0) return;

      const tapSvgX = tapRatioX * VIEW_W;
      let targetTree = grownTrees[grownTrees.length - 1];
      let bestDist = Infinity;
      for (const candidate of grownTrees) {
        const dist = Math.abs(candidate.slot.x - tapSvgX);
        if (dist < bestDist) {
          bestDist = dist;
          targetTree = candidate;
        }
      }

      const leafCount = targetTree.treeDay >= 50 ? 5 : targetTree.treeDay >= 25 ? 4 : 3;
      const rng = createRng((tapId * 2654435761 + targetTree.treeNumber * 97) >>> 0);
      const anchors = targetTree.geom?.canopyAnchors ?? [{ x: 0, y: -22 }];
      const baseAnchorIdx = Math.floor(rng() * anchors.length);
      const anchorStride = Math.max(1, Math.floor(anchors.length / leafCount));
      const groundSvgY = GROUND_Y + targetTree.slot.yOffset + 2;

      const created: TapLeafItem[] = [];
      for (let i = 0; i < leafCount; i++) {
        const anchor = anchors[(baseAnchorIdx + i * anchorStride) % anchors.length];
        // 実在する枝葉アンカーから下方向（jitterY >= 0）にのみスポーンさせ、木より高い位置に出ないことを保証
        const jitterLocalX = (rng() - 0.5) * 4;
        const jitterLocalY = rng() * 4.5;
        const startSvgX = targetTree.slot.x + (anchor.x + jitterLocalX) * targetTree.slot.scale;
        const startSvgY =
          GROUND_Y +
          targetTree.slot.yOffset +
          Math.min(-6, anchor.y + jitterLocalY) * targetTree.slot.scale;
        const leafScale = Math.max(0.75, targetTree.slot.scale * (0.85 + rng() * 0.3));
        const initialAngle = rng() * Math.PI * 2;
        const centeredPathD = buildCenteredTapFallingLeafPath(
          targetTree.species,
          leafScale,
          initialAngle
        );
        const swaySign = rng() > 0.5 ? 1 : -1;
        const distToGround = Math.max(14, groundSvgY - startSvgY);
        const startDeg = Math.round((rng() - 0.5) * 18);
        const endDeg = Math.round(swaySign * (24 + rng() * 28));
        const item: TapLeafItem = {
          id: `tap-leaf-${tapId}-${i}`,
          centeredPathD,
          svgX: startSvgX,
          svgY: startSvgY,
          anim: new Animated.Value(0),
          fallSvgY: distToGround * (0.74 + rng() * 0.26),
          driftSvgX1: dir * (3.5 + rng() * 6) + swaySign * 2.5,
          driftSvgX2: -swaySign * (5 + rng() * 7),
          driftSvgX3: swaySign * (4.5 + rng() * 7) + dir * 2.5,
          rotStart: `${startDeg}deg`,
          rotMid: `${Math.round((startDeg + endDeg) * 0.45 - swaySign * 8)}deg`,
          rotEnd: `${endDeg}deg`,
        };
        created.push(item);

        const delay = i * 85 + Math.floor(rng() * 60);
        const duration = 1450 + Math.floor(rng() * 550);
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(item.anim, {
            toValue: 1,
            duration,
            easing: Easing.linear,
            useNativeDriver: useNative,
          }),
        ]).start(({ finished }) => {
          if (finished && mountedRef.current) {
            setTapLeaves((prev) => prev.filter((leaf) => leaf.id !== item.id));
          }
        });
      }

      setTapLeaves((prev) => [...prev.slice(-12), ...created]);
    },
    [maxDayOnStage, treesToRender, touchSwayAnim]
  );

  useImperativeHandle(ref, () => ({ triggerTap }), [triggerTap]);

  useEffect(() => {
    if (!animated || maxDayOnStage <= 0) {
      swayAnim.setValue(0);
      driftAnimA.setValue(0);
      driftAnimB.setValue(0);
      return;
    }
    const useNative = Platform.OS !== 'web';

    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(swayAnim, {
          toValue: 1,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(swayAnim, {
          toValue: -1,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(swayAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ])
    );

    const driftLoopA = Animated.loop(
      Animated.timing(driftAnimA, {
        toValue: 1,
        duration: 6000,
        easing: Easing.linear,
        useNativeDriver: useNative,
      })
    );

    const driftLoopB = Animated.loop(
      Animated.sequence([
        Animated.delay(2800),
        Animated.timing(driftAnimB, {
          toValue: 1,
          duration: 6400,
          easing: Easing.linear,
          useNativeDriver: useNative,
        }),
      ])
    );

    swayLoop.start();
    driftLoopA.start();
    driftLoopB.start();

    return () => {
      swayLoop.stop();
      driftLoopA.stop();
      driftLoopB.stop();
    };
  }, [animated, maxDayOnStage, swayAnim, driftAnimA, driftAnimB]);

  const swayRotate = swayAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-0.55deg', '0.55deg'],
  });
  const swayTranslateX = swayAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: [-0.8, 0.8],
  });

  const touchRotate = touchSwayAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-2.5deg', '2.5deg'],
  });
  const touchTranslateX = touchSwayAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: [-2.4, 2.4],
  });

  const driftAY = driftAnimA.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 24],
  });
  const driftAX = driftAnimA.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [-3, 5, -2],
  });
  const driftAOpacity = driftAnimA.interpolate({
    inputRange: [0, 0.16, 0.78, 1],
    outputRange: [0, 0.95, 0.9, 0],
  });

  const driftBY = driftAnimB.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 26],
  });
  const driftBX = driftAnimB.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [4, -5, 3],
  });
  const driftBOpacity = driftAnimB.interpolate({
    inputRange: [0, 0.16, 0.78, 1],
    outputRange: [0, 0.9, 0.85, 0],
  });

  const hasParticles = Boolean(fallingParticles.layerA || fallingParticles.layerB);
  const svgScale = Math.min(wrapSize.width / VIEW_W, wrapSize.height / VIEW_H);
  const svgOffsetX = (wrapSize.width - VIEW_W * svgScale) * 0.5;
  const svgOffsetY = (wrapSize.height - VIEW_H * svgScale) * 0.5;
  const tapLeafHalfBoxPx = TAP_LEAF_VIEWBOX_HALF * svgScale;
  const tapLeafBoxPx = tapLeafHalfBoxPx * 2;

  return (
    <View style={[styles.wrap, { height }]} onLayout={handleWrapLayout}>
      {/* レイヤー1: 地面の柔らかな影（落ち影＋接地影）のみ */}
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={palette.groundShadowColor} stopOpacity={0.28} />
            <Stop offset="55%" stopColor={palette.groundShadowColor} stopOpacity={0.12} />
            <Stop offset="100%" stopColor={palette.groundShadowColor} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={castShadowGradId} cx="45%" cy="50%" r="52%">
            <Stop offset="0%" stopColor={palette.groundShadowColor} stopOpacity={0.18} />
            <Stop offset="65%" stopColor={palette.groundShadowColor} stopOpacity={0.07} />
            <Stop offset="100%" stopColor={palette.groundShadowColor} stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {treesToRender.map(({ treeNumber, slot, geom }) => {
          const baseRx = (geom?.groundShadowRx ?? 18) * slot.scale;
          const baseRy = Math.max(4.0, 8.2 * slot.scale);
          return (
            <G key={`shd-${treeNumber}`}>
              <Ellipse
                cx={slot.x + 8 * slot.scale}
                cy={GROUND_Y + slot.yOffset + 3.2}
                rx={baseRx * 1.32}
                ry={baseRy * 1.1}
                fill={`url(#${castShadowGradId})`}
              />
              <Ellipse
                cx={slot.x}
                cy={GROUND_Y + slot.yOffset + 2.2}
                rx={baseRx * 0.65}
                ry={baseRy * 0.65}
                fill={`url(#${shadowGradId})`}
              />
            </G>
          );
        })}
      </Svg>

      {/* レイヤー2: スクラッチアート／切り絵調シルエットの4樹種ランダム木 */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: swayTranslateX },
              { translateX: touchTranslateX },
              { rotate: swayRotate },
              { rotate: touchRotate },
            ],
          },
        ]}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          preserveAspectRatio="xMidYMid meet"
        >
          {treesToRender.map(({ treeNumber, treeDay, species, slot, geom }) => (
            <G
              key={`tree-${treeNumber}`}
              transform={`translate(${n1(slot.x)}, ${n1(GROUND_Y + slot.yOffset)}) scale(${slot.scale.toFixed(3)})`}
            >
              {treeDay < 10 ? (
                renderEarlyStageSilhouette(treeDay, species, palette.silhouetteColor)
              ) : geom ? (
                <G>
                  <Path d={geom.solidBodyPath} fill={palette.silhouetteColor} />
                  {geom.twigPaths ? (
                    <Path
                      d={geom.twigPaths}
                      stroke={palette.silhouetteColor}
                      strokeWidth={0.95}
                      strokeLinecap="round"
                      fill="none"
                    />
                  ) : null}
                  {geom.fineTwigPaths ? (
                    <Path
                      d={geom.fineTwigPaths}
                      stroke={palette.silhouetteColor}
                      strokeWidth={0.55}
                      strokeLinecap="round"
                      fill="none"
                    />
                  ) : null}
                </G>
              ) : null}
            </G>
          ))}

          {/* 将来の小動物シルエット描画スロット */}
          {critterSlot}
        </Svg>
      </Animated.View>

      {/* レイヤー3: 各樹種に応じた舞い散る黒シルエット（葉／桜／もみじ／雪結晶） */}
      {hasParticles && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              animated
                ? {
                    opacity: driftAOpacity,
                    transform: [{ translateX: driftAX }, { translateY: driftAY }],
                  }
                : { opacity: 1 },
            ]}
          >
            <Svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {fallingParticles.layerA ? (
                <Path d={fallingParticles.layerA} fill={palette.silhouetteColor} />
              ) : null}
            </Svg>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              animated
                ? {
                    opacity: driftBOpacity,
                    transform: [{ translateX: driftBX }, { translateY: driftBY }],
                  }
                : { opacity: 1 },
            ]}
          >
            <Svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              preserveAspectRatio="xMidYMid meet"
            >
              {fallingParticles.layerB ? (
                <Path d={fallingParticles.layerB} fill={palette.silhouetteColor} />
              ) : null}
            </Svg>
          </Animated.View>
        </>
      )}
      {/* レイヤー4: タッチ時に成長した木からひらひら落ちる葉／花びら／もみじ／雪 */}
      {tapLeaves.map((leaf) => {
        const fallPx = leaf.fallSvgY * svgScale;
        const translateY = leaf.anim.interpolate({
          inputRange: [0, 0.16, 1],
          outputRange: [0, fallPx * 0.1, fallPx],
        });
        const translateX = leaf.anim.interpolate({
          inputRange: [0, 0.35, 0.7, 1],
          outputRange: [
            0,
            leaf.driftSvgX1 * svgScale,
            leaf.driftSvgX2 * svgScale,
            leaf.driftSvgX3 * svgScale,
          ],
        });
        const opacity = leaf.anim.interpolate({
          inputRange: [0, 0.12, 0.75, 1],
          outputRange: [0, 0.92, 0.82, 0],
        });
        const rotate = leaf.anim.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [leaf.rotStart, leaf.rotMid, leaf.rotEnd],
        });
        return (
          <Animated.View
            key={leaf.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: svgOffsetX + leaf.svgX * svgScale - tapLeafHalfBoxPx,
              top: svgOffsetY + leaf.svgY * svgScale - tapLeafHalfBoxPx,
              width: tapLeafBoxPx,
              height: tapLeafBoxPx,
              opacity,
              transform: [{ translateX }, { translateY }, { rotate }],
            }}
          >
            <Svg
              width="100%"
              height="100%"
              viewBox={`-${TAP_LEAF_VIEWBOX_HALF} -${TAP_LEAF_VIEWBOX_HALF} ${TAP_LEAF_VIEWBOX_HALF * 2} ${TAP_LEAF_VIEWBOX_HALF * 2}`}
            >
              <Path d={leaf.centeredPathD} fill={palette.silhouetteColor} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    overflow: 'visible',
    position: 'relative',
  },
});

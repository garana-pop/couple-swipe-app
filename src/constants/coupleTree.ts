export const DAYS_PER_TREE = 100;

export type TreeSpeciesId = 'broadleaf' | 'sakura' | 'maple' | 'winter';

export const TREE_SPECIES_IDS: readonly TreeSpeciesId[] = [
  'broadleaf',
  'sakura',
  'maple',
  'winter',
] as const;

export type TreeStageId =
  | 'seed'
  | 'sprout'
  | 'cotyledon'
  | 'seedling'
  | 'sapling'
  | 'young'
  | 'shade'
  | 'buds'
  | 'blossom'
  | 'blooming'
  | 'greenFruit'
  | 'ripening'
  | 'radiant'
  | 'fullTree';

export interface TreeStageDefinition {
  id: TreeStageId;
  minDay: number;
  maxDay: number;
}

export const TREE_STAGES: readonly TreeStageDefinition[] = [
  { id: 'seed', minDay: 0, maxDay: 0 },
  { id: 'sprout', minDay: 1, maxDay: 2 },
  { id: 'cotyledon', minDay: 3, maxDay: 6 },
  { id: 'seedling', minDay: 7, maxDay: 9 },
  { id: 'sapling', minDay: 10, maxDay: 19 },
  { id: 'young', minDay: 20, maxDay: 29 },
  { id: 'shade', minDay: 30, maxDay: 39 },
  { id: 'buds', minDay: 40, maxDay: 49 },
  { id: 'blossom', minDay: 50, maxDay: 59 },
  { id: 'blooming', minDay: 60, maxDay: 69 },
  { id: 'greenFruit', minDay: 70, maxDay: 79 },
  { id: 'ripening', minDay: 80, maxDay: 89 },
  { id: 'radiant', minDay: 90, maxDay: 99 },
  { id: 'fullTree', minDay: 100, maxDay: 100 },
] as const;

export interface SilhouetteTreePalette {
  /** 木・枝・葉・花・舞うモチーフすべてを塗りつぶす単色 */
  silhouetteColor: string;
  /** 地面の影の色 */
  groundShadowColor: string;
}

/**
 * スクラッチアート／切り絵調のソリッド黒シルエット＋地面影パレット。
 * 将来単色カラーへ変更する際も、この2色だけで統一変更できます。
 */
export const SILHOUETTE_TREE_PALETTE: SilhouetteTreePalette = {
  silhouetteColor: '#141414',
  groundShadowColor: '#1A1715',
};

/** ダークモード時の温かみのある象牙・月明かりシルエットパレット */
export const DARK_SILHOUETTE_TREE_PALETTE: SilhouetteTreePalette = {
  silhouetteColor: '#E5DBD0',
  groundShadowColor: '#090706',
};

/**
 * 将来、木が育ったときに小動物（小鳥・蝶・リス等）を配置するための SVG 座標アンカー（viewBox 320x156 基準）
 */
export const TREE_CRITTER_ANCHORS = {
  skyLeft: { x: 92, y: 34 },
  skyRight: { x: 228, y: 32 },
  branchLeft: { x: 118, y: 68 },
  branchRight: { x: 202, y: 66 },
  groundLeft: { x: 110, y: 132 },
  groundRight: { x: 212, y: 132 },
} as const;

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ペアID等の文字列から決定論的 32-bit シードを生成 */
export function hashPairSeed(pairSeed?: string | number | null): number {
  if (typeof pairSeed === 'number' && Number.isFinite(pairSeed)) {
    return (Math.floor(pairSeed) >>> 0) || 104729;
  }
  const str = typeof pairSeed === 'string' && pairSeed.trim().length > 0 ? pairSeed.trim() : 'kotaeai-default-pair';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 104729;
}

/**
 * ペアシードと木番号（1, 2, 3...）からランダムかつ一貫した樹種を決定する。
 * - 同じペアの2端末で完全に同じ樹種が育つ（DB追加通信不要）
 * - 4本ごとに全4種が偏りなく出現し、隣り合う木が同じ樹種にならない
 */
export function pickTreeSpecies(
  pairSeed: string | number | null | undefined,
  treeNumber: number
): TreeSpeciesId {
  const baseSeed = hashPairSeed(pairSeed);
  const safeNum = Math.max(1, Math.floor(treeNumber));
  const len = TREE_SPECIES_IDS.length;
  const blockIndex = Math.floor((safeNum - 1) / len);
  const offsetInBlock = (safeNum - 1) % len;

  const buildShuffledBlock = (block: number, avoidFirst?: TreeSpeciesId): TreeSpeciesId[] => {
    const arr: TreeSpeciesId[] = [...TREE_SPECIES_IDS];
    const rng = mulberry32((baseSeed ^ Math.imul(block + 1, 2654435761)) >>> 0);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    if (avoidFirst && arr[0] === avoidFirst) {
      const swapIdx = 1 + Math.floor(rng() * (arr.length - 1));
      const tmp = arr[0];
      arr[0] = arr[swapIdx];
      arr[swapIdx] = tmp;
    }
    return arr;
  };

  let prevLast: TreeSpeciesId | undefined;
  let currentBlock: TreeSpeciesId[] = [];
  for (let b = 0; b <= blockIndex; b++) {
    currentBlock = buildShuffledBlock(b, prevLast);
    prevLast = currentBlock[currentBlock.length - 1];
  }

  return currentBlock[offsetInBlock];
}

export interface CoupleTreeProgress {
  /** 累計双方完了日数 */
  totalDays: number;
  /** 完成済みの木の本数（100日ごとに+1） */
  completedTreesCount: number;
  /** いま表示している木が何本目か（1, 2, 3...） */
  currentTreeNumber: number;
  /** 現在の木に注いだ日数（0〜100） */
  daysInCurrentTree: number;
  /** 100日ちょうど達成し完成状態か */
  isCurrentTreeCompleted: boolean;
  /** 現在の成長ステージ定義 */
  stage: TreeStageDefinition;
  /** 現在のステージインデックス（0〜13） */
  stageIndex: number;
}

export function computeCoupleTreeProgress(totalRevealedDays: number): CoupleTreeProgress {
  const safeTotal = Math.max(
    0,
    Math.floor(Number.isFinite(totalRevealedDays) ? totalRevealedDays : 0)
  );

  let completedTreesCount = Math.floor(safeTotal / DAYS_PER_TREE);
  let currentTreeNumber = 1;
  let daysInCurrentTree = 0;
  let isCurrentTreeCompleted = false;

  if (safeTotal === 0) {
    completedTreesCount = 0;
    currentTreeNumber = 1;
    daysInCurrentTree = 0;
    isCurrentTreeCompleted = false;
  } else if (safeTotal % DAYS_PER_TREE === 0) {
    completedTreesCount = safeTotal / DAYS_PER_TREE;
    currentTreeNumber = completedTreesCount;
    daysInCurrentTree = DAYS_PER_TREE;
    isCurrentTreeCompleted = true;
  } else {
    completedTreesCount = Math.floor(safeTotal / DAYS_PER_TREE);
    currentTreeNumber = completedTreesCount + 1;
    daysInCurrentTree = safeTotal % DAYS_PER_TREE;
    isCurrentTreeCompleted = false;
  }

  let stageIndex = 0;
  for (let i = TREE_STAGES.length - 1; i >= 0; i--) {
    if (daysInCurrentTree >= TREE_STAGES[i].minDay) {
      stageIndex = i;
      break;
    }
  }

  return {
    totalDays: safeTotal,
    completedTreesCount,
    currentTreeNumber,
    daysInCurrentTree,
    isCurrentTreeCompleted,
    stage: TREE_STAGES[stageIndex],
    stageIndex,
  };
}

export interface TreeStageGrowthFraction {
  /** 現在の木での累計日数（0〜100） */
  current: number;
  /** 次の成長段階到達に必要な日数（最大ステージ時は 100） */
  target: number;
  /** さりげない分数表示用文字列（例: "0/1", "1/3", "2/3", "3/7", "100/100"） */
  label: string;
}

/**
 * 次の成長段階までの進捗を「1/3」のような簡潔な分数で返す。
 */
export function getTreeStageGrowthFraction(
  progress: CoupleTreeProgress
): TreeStageGrowthFraction {
  const nextStage = TREE_STAGES[progress.stageIndex + 1];
  const current = progress.daysInCurrentTree;
  const target = nextStage ? nextStage.minDay : DAYS_PER_TREE;
  return {
    current,
    target,
    label: `${current}/${target}`,
  };
}

/** タッチ時に葉・花びら・雪が落ちる「成長した木」とみなす最小日数 */
export const GROWN_TREE_LEAF_DROP_MIN_DAY = 10;

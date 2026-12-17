import {
  buildCenteredTapFallingLeafPath,
  generateFallingSilhouetteParticles,
  generateSilhouetteTree,
} from '../components/CoupleTreeIllustration';
import { TREE_SPECIES_IDS, TreeSpeciesId } from '../constants/coupleTree';

const GROUND_Y = 136;

/** SVG パス文字列から (x, y) 数値ペアを抽出する簡易パーサー */
function extractPathPoints(pathD: string): { x: number; y: number }[] {
  const nums = pathD.match(/-?\d+(?:\.\d+)?/g);
  if (!nums) return [];
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: Number(nums[i]), y: Number(nums[i + 1]) });
  }
  return pts;
}

describe('CoupleTreeIllustration falling leaf bounds (T-070)', () => {
  const days = [10, 15, 22, 30, 45, 65, 85, 100];

  it('keeps all tap-leaf canopy anchors strictly below the tree crown peak across all species and days', () => {
    for (const species of TREE_SPECIES_IDS) {
      for (const day of days) {
        const geom = generateSilhouetteTree(day, species, 42);
        expect(geom.canopyAnchors.length).toBeGreaterThan(0);
        for (const anchor of geom.canopyAnchors) {
          // 樹冠最上端(minTreeY)より必ず下（数値として大きい）かつ地面(0)より上であること
          expect(anchor.y).toBeGreaterThanOrEqual(geom.minTreeY + 7 - 1e-6);
          expect(anchor.y).toBeLessThanOrEqual(-8);
        }
      }
    }
  });

  it('centers local tap-leaf SVG paths around (0, 0) within the [-10, 10] viewBox across rotations', () => {
    const angles = [0, 0.7, 1.57, 2.4, 3.14, 4.71, 5.8];
    for (const species of TREE_SPECIES_IDS) {
      for (const angle of angles) {
        const pathD = buildCenteredTapFallingLeafPath(species, 1.15, angle);
        const pts = extractPathPoints(pathD);
        expect(pts.length).toBeGreaterThan(0);
        for (const pt of pts) {
          expect(Math.abs(pt.x)).toBeLessThanOrEqual(10);
          expect(Math.abs(pt.y)).toBeLessThanOrEqual(10);
        }
      }
    }
  });

  it('never places ambient falling leaves higher than the tree crown for broadleaf, sakura, and maple', () => {
    const leafSpecies: TreeSpeciesId[] = ['broadleaf', 'sakura', 'maple'];
    const scales = [1.0, 0.82, 0.7, 0.52];

    for (const species of leafSpecies) {
      for (const day of [30, 45, 70, 100]) {
        for (const scale of scales) {
          const geom = generateSilhouetteTree(day, species, 19);
          const slot = { x: 160, yOffset: 0, scale };
          const crownTopSvgY = GROUND_Y + slot.yOffset + geom.minTreeY * slot.scale;
          const particles = generateFallingSilhouetteParticles([
            {
              treeNumber: 1,
              treeDay: day,
              species,
              slot,
              geom,
            },
          ]);

          const allPts = [
            ...extractPathPoints(particles.layerA),
            ...extractPathPoints(particles.layerB),
          ];
          expect(allPts.length).toBeGreaterThan(0);
          for (const pt of allPts) {
            expect(pt.y).toBeGreaterThan(crownTopSvgY);
          }
        }
      }
    }
  });
});

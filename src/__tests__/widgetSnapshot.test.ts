import {
  computeCoupleTreeProgress,
  pickTreeSpecies,
} from '../constants/coupleTree';
import {
  buildKotaeaiWidgetSnapshot,
  getWidgetTreeEmoji,
  type WidgetSnapshotInput,
} from '../lib/widgetSnapshot';

const MOCK_TRANSLATIONS: Record<string, string> = {
  'widget.brand': 'Kotaeai',
  'widget.treeLabel': 'ふたりの木',
  'widget.status.lockedTitle': 'ロック保護中',
  'widget.status.lockedSub': 'タップしてロックを解除',
  'widget.status.unpairedTitle': 'パートナーと連携しよう',
  'widget.status.unpairedSub': 'ペアを組んで今日の質問へ',
  'widget.status.partnerAnsweredTitle': 'パートナーが回答済み',
  'widget.status.partnerAnsweredSub': 'あなたの回答で結果が開きます',
  'widget.status.todayReadyTitle': '今日の質問が届いています',
  'widget.status.todayReadySub': 'タップしてスワイプ回答',
  'widget.status.waitingPartnerTitle': 'パートナーの回答待ち',
  'widget.status.waitingPartnerSub': 'ふたり揃うと結果が開きます',
  'widget.status.bothCompletedTitle': 'ふたりの結果が見られます',
  'widget.status.bothCompletedSub': 'タップして答え合わせ',
};

function mockT(key: string, options?: Record<string, unknown>): string {
  if (key === 'widget.streak') {
    return `🔥 ${options?.count ?? 0}日連続`;
  }
  return MOCK_TRANSLATIONS[key] ?? key;
}

function makeInput(overrides: Partial<WidgetSnapshotInput> = {}): WidgetSnapshotInput {
  return {
    hasPair: true,
    pairId: 'pair-123',
    isMyCompleted: false,
    isPartnerCompleted: false,
    currentStreak: 5,
    totalRevealedDays: 2,
    isAppLockEnabled: false,
    t: mockT,
    ...overrides,
  };
}

describe('buildKotaeaiWidgetSnapshot', () => {
  it('masks status, streak, and tree progress when App Lock is enabled', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        isAppLockEnabled: true,
        isPartnerCompleted: true,
        currentStreak: 42,
        totalRevealedDays: 55,
      })
    );

    expect(snapshot.statusKind).toBe('locked');
    expect(snapshot.isPrivacyMasked).toBe(true);
    expect(snapshot.headline).toBe('ロック保護中');
    expect(snapshot.subtext).toBe('タップしてロックを解除');
    expect(snapshot.streakText).toBe('');
    expect(snapshot.treeLabel).toBe('');
    expect(snapshot.treeFractionText).toBe('');
    expect(snapshot.treeProgress).toBe(0);
    expect(snapshot.treeEmoji).toBe('🔒');
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://');
  });

  it('shows unpaired onboarding prompt when no pair is connected', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        hasPair: false,
        pairId: null,
        currentStreak: 0,
        totalRevealedDays: 0,
      })
    );

    expect(snapshot.statusKind).toBe('unpaired');
    expect(snapshot.isPrivacyMasked).toBe(false);
    expect(snapshot.headline).toBe('パートナーと連携しよう');
    expect(snapshot.streakText).toBe('');
    expect(snapshot.treeFractionText).toBe('0/1');
    expect(snapshot.treeProgress).toBe(0);
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://');
  });

  it('shows partner_answered status with quiz deep link when partner already finished', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        isMyCompleted: false,
        isPartnerCompleted: true,
        currentStreak: 7,
        totalRevealedDays: 2,
      })
    );

    expect(snapshot.statusKind).toBe('partner_answered');
    expect(snapshot.headline).toBe('パートナーが回答済み');
    expect(snapshot.streakText).toBe('🔥 7日連続');
    expect(snapshot.treeFractionText).toBe('2/3');
    expect(snapshot.treeProgress).toBeCloseTo(2 / 3, 4);
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://quiz');
  });

  it('shows today_ready status when neither partner has answered yet', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        isMyCompleted: false,
        isPartnerCompleted: false,
        currentStreak: 0,
        totalRevealedDays: 0,
      })
    );

    expect(snapshot.statusKind).toBe('today_ready');
    expect(snapshot.headline).toBe('今日の質問が届いています');
    expect(snapshot.streakText).toBe('');
    expect(snapshot.treeFractionText).toBe('0/1');
    expect(snapshot.treeProgress).toBe(0);
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://quiz');
  });

  it('shows waiting_partner status with waiting deep link when only me completed', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        isMyCompleted: true,
        isPartnerCompleted: false,
        currentStreak: 3,
        totalRevealedDays: 12,
      })
    );

    expect(snapshot.statusKind).toBe('waiting_partner');
    expect(snapshot.headline).toBe('パートナーの回答待ち');
    expect(snapshot.streakText).toBe('🔥 3日連続');
    expect(snapshot.treeFractionText).toBe('12/20');
    expect(snapshot.treeProgress).toBeCloseTo(12 / 20, 4);
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://waiting');
  });

  it('shows both_completed status with result deep link and full tree progress at 100 days', () => {
    const snapshot = buildKotaeaiWidgetSnapshot(
      makeInput({
        isMyCompleted: true,
        isPartnerCompleted: true,
        currentStreak: 100,
        totalRevealedDays: 100,
      })
    );

    expect(snapshot.statusKind).toBe('both_completed');
    expect(snapshot.headline).toBe('ふたりの結果が見られます');
    expect(snapshot.streakText).toBe('🔥 100日連続');
    expect(snapshot.treeFractionText).toBe('100/100');
    expect(snapshot.treeProgress).toBe(1);
    expect(snapshot.deepLinkUrl).toBe('couple-swipe-app://result');
  });
});

describe('getWidgetTreeEmoji', () => {
  it('evolves emoji from sprout to sapling to species-specific mature tree', () => {
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(0), 'sakura')).toBe('🌱');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(5), 'sakura')).toBe('🌿');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(20), 'sakura')).toBe('🌳');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(50), 'sakura')).toBe('🌸');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(50), 'maple')).toBe('🍁');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(50), 'winter')).toBe('❄️');
    expect(getWidgetTreeEmoji(computeCoupleTreeProgress(50), 'broadleaf')).toBe('🌳');

    const species = pickTreeSpecies('pair-abc', 1);
    expect(['broadleaf', 'sakura', 'maple', 'winter']).toContain(species);
  });
});

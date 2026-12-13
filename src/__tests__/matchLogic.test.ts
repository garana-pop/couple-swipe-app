import { evaluateMatch } from '../lib/matchLogic';
import { computeMatchSummary } from '../lib/pairStats';
import type { Question, SwipeDirection } from '../types';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1',
    categoryKey: 'lifestyle',
    category: '暮らし',
    title: 'テスト質問',
    choices: { UP: '上', DOWN: '下', LEFT: '左', RIGHT: '右' },
    matchRule: 'exact',
    ...overrides,
  };
}

describe('evaluateMatch', () => {
  it('returns false when either answer is missing', () => {
    const q = makeQuestion({ matchRule: 'exact' });
    expect(evaluateMatch(q, undefined, 'UP')).toBe(false);
    expect(evaluateMatch(q, 'UP', undefined)).toBe(false);
    expect(evaluateMatch(q, undefined, undefined)).toBe(false);
  });

  it('matches only identical directions for exact rule (and default omitted rule)', () => {
    const exactQ = makeQuestion({ matchRule: 'exact' });
    const defaultQ = makeQuestion({ matchRule: undefined });
    const dirs: SwipeDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

    for (const a of dirs) {
      for (const b of dirs) {
        expect(evaluateMatch(exactQ, a, b)).toBe(a === b);
        expect(evaluateMatch(defaultQ, a, b)).toBe(a === b);
      }
    }
  });

  it('treats UP/DOWN pairs as mutually matched for mirror_up_down rule', () => {
    const mirrorQ = makeQuestion({ matchRule: 'mirror_up_down' });
    expect(evaluateMatch(mirrorQ, 'UP', 'DOWN')).toBe(true);
    expect(evaluateMatch(mirrorQ, 'DOWN', 'UP')).toBe(true);
    // Same direction also matches (e.g. both chose LEFT/RIGHT or same)
    expect(evaluateMatch(mirrorQ, 'UP', 'UP')).toBe(true);
    expect(evaluateMatch(mirrorQ, 'DOWN', 'DOWN')).toBe(true);
    expect(evaluateMatch(mirrorQ, 'LEFT', 'LEFT')).toBe(true);
    expect(evaluateMatch(mirrorQ, 'RIGHT', 'RIGHT')).toBe(true);
    // Cross combinations that are not UP/DOWN do not match
    expect(evaluateMatch(mirrorQ, 'LEFT', 'RIGHT')).toBe(false);
    expect(evaluateMatch(mirrorQ, 'RIGHT', 'LEFT')).toBe(false);
    expect(evaluateMatch(mirrorQ, 'UP', 'LEFT')).toBe(false);
    expect(evaluateMatch(mirrorQ, 'DOWN', 'RIGHT')).toBe(false);
  });
});

describe('computeMatchSummary', () => {
  it('calculates matchedCount and rounded percentage across exact and mirror_up_down questions', () => {
    const questions: Question[] = [
      makeQuestion({ id: 'q1', matchRule: 'mirror_up_down' }),
      makeQuestion({ id: 'q2', matchRule: 'exact' }),
      makeQuestion({ id: 'q3', matchRule: 'exact' }),
    ];

    const summary = computeMatchSummary(
      questions,
      { q1: 'UP', q2: 'LEFT', q3: 'RIGHT' },
      { q1: 'DOWN', q2: 'LEFT', q3: 'UP' }
    );

    expect(summary.total).toBe(3);
    expect(summary.matchedCount).toBe(2);
    expect(summary.percentage).toBe(67);
    expect(summary.details.map((d) => d.isMatched)).toEqual([true, true, false]);
  });

  it('handles empty question list safely', () => {
    const summary = computeMatchSummary([], {}, {});
    expect(summary).toEqual({
      total: 0,
      matchedCount: 0,
      percentage: 0,
      details: [],
    });
  });
});

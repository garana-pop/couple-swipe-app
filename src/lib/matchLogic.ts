import type { Question, SwipeDirection } from '../types';

export type MatchableQuestion = Partial<Question> & Pick<Question, 'matchRule'>;

/**
 * 質問スキーマの matchRule に基づいて一致判定を行う。
 * - exact (デフォルト): 自分と相手が同じ方向を選んだ場合のみ一致
 * - mirror_up_down: 同じ方向に加えて UP(自分) と DOWN(相手) の組み合わせも相互認識一致とみなす
 */
export function evaluateMatch(
  question: MatchableQuestion,
  my?: SwipeDirection,
  partner?: SwipeDirection
): boolean {
  if (!my || !partner) return false;
  if (my === partner) return true;
  if (question.matchRule === 'mirror_up_down') {
    return (my === 'UP' && partner === 'DOWN') || (my === 'DOWN' && partner === 'UP');
  }
  return false;
}

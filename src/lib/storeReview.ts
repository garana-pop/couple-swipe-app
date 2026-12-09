import { Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { getPromptedReviewMilestones, markReviewMilestonesPrompted } from './storage';
import { runWithAppLockBypass } from './appLock';

export const REVIEW_STREAK_MILESTONES = [5, 30, 100] as const;

let isRequestingReview = false;

export function findEligibleReviewMilestone(
  currentStreak: number,
  promptedMilestones: number[]
): number | null {
  if (!Number.isFinite(currentStreak) || currentStreak < REVIEW_STREAK_MILESTONES[0]) {
    return null;
  }

  let highestReached: number | null = null;
  for (const milestone of REVIEW_STREAK_MILESTONES) {
    if (currentStreak >= milestone) {
      highestReached = milestone;
    }
  }

  if (highestReached === null) {
    return null;
  }

  const alreadyPromptedAtOrAbove = promptedMilestones.some((m) => m >= highestReached!);
  if (alreadyPromptedAtOrAbove) {
    return null;
  }

  return highestReached;
}

export async function maybeRequestMilestoneStoreReview(currentStreak: number): Promise<boolean> {
  if (Platform.OS === 'web' || isRequestingReview) return false;

  isRequestingReview = true;
  try {
    const prompted = await getPromptedReviewMilestones();
    const eligibleMilestone = findEligibleReviewMilestone(currentStreak, prompted);
    if (eligibleMilestone === null) {
      return false;
    }

    const available = await StoreReview.isAvailableAsync();
    if (!available) return false;

    const hasAction = await StoreReview.hasAction();
    if (!hasAction) return false;

    const toMark = REVIEW_STREAK_MILESTONES.filter((m) => m <= eligibleMilestone);
    await markReviewMilestonesPrompted(toMark);
    await runWithAppLockBypass(() => StoreReview.requestReview(), { maxDurationMs: 30_000 });
    return true;
  } catch {
    return false;
  } finally {
    isRequestingReview = false;
  }
}

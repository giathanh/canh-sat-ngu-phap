import type { SavedWord } from './vocabulary';

/** Days until the next review after 1, 2, 3... correct answers in a row; the last one repeats. */
export const REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30, 60, 120] as const;

/** Words per round, so that a long list does not turn into an endless one. */
export const REVIEW_ROUND_SIZE = 20;

export interface ReviewState {
  /** Correct answers in a row. */
  streak: number;
  dueAt: number;
}

/** Drops malformed stored data, which makes the word new again. */
export function parseReviewState(raw: unknown): ReviewState | undefined {
  const { streak, dueAt } = (raw ?? {}) as Partial<ReviewState>;
  return Number.isInteger(streak) && streak! >= 0 && Number.isFinite(dueAt)
    ? { streak: streak!, dueAt: dueAt! }
    : undefined;
}

/** Days until the word would come back if it were remembered now. */
export function nextIntervalDays(state: ReviewState | undefined): number {
  const index = Math.min(state?.streak ?? 0, REVIEW_INTERVALS_DAYS.length - 1);
  return REVIEW_INTERVALS_DAYS[index]!;
}

/** Due from the start of the local day, so the time of day of a review does not matter. */
function startOfDayAfter(now: number, days: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

/** A forgotten word stays due until it is remembered, then starts again from one day. */
export function scheduleReview(
  state: ReviewState | undefined,
  remembered: boolean,
  now: number,
): ReviewState {
  if (!remembered) return { streak: 0, dueAt: now };
  return {
    streak: (state?.streak ?? 0) + 1,
    dueAt: startOfDayAfter(now, nextIntervalDays(state)),
  };
}

export function recordReview(
  words: SavedWord[],
  word: string,
  remembered: boolean,
  now: number,
): SavedWord[] {
  return words.map((item) =>
    item.word === word ? { ...item, review: scheduleReview(item.review, remembered, now) } : item,
  );
}

/** Words to review now: the most overdue first, then words never reviewed, oldest first. */
export function getDueWords(words: SavedWord[], now: number): SavedWord[] {
  return words
    .filter((item) => !item.review || item.review.dueAt <= now)
    .sort((a, b) => {
      if (a.review && b.review) return a.review.dueAt - b.review.dueAt;
      if (a.review || b.review) return a.review ? -1 : 1;
      return a.savedAt - b.savedAt;
    });
}

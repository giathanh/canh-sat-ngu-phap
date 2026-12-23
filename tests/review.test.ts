import { describe, expect, it } from 'vitest';
import { getDueWords, nextIntervalDays, recordReview, scheduleReview } from '../src/shared/review';
import type { SavedWord } from '../src/shared/vocabulary';

const NOW = new Date(2026, 11, 23, 22, 30).getTime();
const day = (date: number) => new Date(2026, 11, date).getTime();
const saved = (word: string, extra: Partial<SavedWord> = {}): SavedWord => ({
  word,
  pos: 'Danh từ',
  meaning: 'nghĩa',
  savedAt: 1,
  ...extra,
});

describe('review schedule', () => {
  it('comes back from the start of the due day, at growing intervals', () => {
    const first = scheduleReview(undefined, true, NOW);
    expect(first).toEqual({ streak: 1, dueAt: day(24) });
    expect(scheduleReview(first, true, NOW)).toEqual({ streak: 2, dueAt: day(26) });
    expect(nextIntervalDays({ streak: 99, dueAt: 0 })).toBe(120);
  });

  it('keeps a forgotten word due, then restarts from one day', () => {
    const forgotten = scheduleReview({ streak: 5, dueAt: 0 }, false, NOW);
    expect(forgotten).toEqual({ streak: 0, dueAt: NOW });
    expect(getDueWords([saved('a', { review: forgotten })], NOW)).toHaveLength(1);
    expect(scheduleReview(forgotten, true, NOW)).toEqual({ streak: 1, dueAt: day(24) });
  });

  it('records the answer on the reviewed word only', () => {
    const words = [saved('a'), saved('b')];
    const next = recordReview(words, 'b', true, NOW);
    expect(next[0]).toBe(words[0]);
    expect(next[1]?.review?.streak).toBe(1);
  });

  it('lists overdue words first, then new words from the oldest', () => {
    const words = [
      saved('new', { savedAt: 9 }),
      saved('older', { savedAt: 2 }),
      saved('later', { review: { streak: 1, dueAt: NOW + 1 } }),
      saved('due', { review: { streak: 1, dueAt: NOW } }),
      saved('overdue', { review: { streak: 1, dueAt: day(1) } }),
    ];
    expect(getDueWords(words, NOW).map((w) => w.word)).toEqual(['overdue', 'due', 'older', 'new']);
  });
});

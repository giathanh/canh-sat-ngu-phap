import { describe, expect, it } from 'vitest';
import type { SavedWord } from '../src/shared/vocabulary';
import {
  createBackup,
  getBackupFileName,
  mergeSavedWords,
  parseBackup,
} from '../src/shared/vocabulary-backup';

const NOW = new Date(2026, 0, 5, 23, 30).getTime();
const saved = (word: string, extra: Partial<SavedWord> = {}): SavedWord => ({
  word,
  pos: 'Danh từ',
  meaning: 'nghĩa',
  savedAt: 1,
  ...extra,
});
const full = saved('run', {
  ipa: 'rʌn',
  source: { text: 'She is running late.', term: 'running' },
  review: { streak: 2, dueAt: 5 },
});
const file = (words: unknown, extra: object = {}) =>
  JSON.stringify({ app: 'canh-sat-ngu-phap', version: 1, words, ...extra });

describe('vocabulary backup', () => {
  it('restores everything it exported', () => {
    const words = [full, saved('plan')];
    expect(parseBackup(createBackup(words, NOW))).toEqual({ ok: true, words });
    expect(parseBackup(`\uFEFF${createBackup(words, NOW)}`)).toEqual({ ok: true, words });
  });

  it('names the file after the local day', () => {
    expect(getBackupFileName(NOW)).toBe('tu-vung-canh-sat-ngu-phap-2026-01-05.json');
  });

  it.each([
    ['not JSON', 'word,meaning'],
    ['null', 'null'],
    ['another JSON file', '{"words":[]}'],
    ['a missing list', file(undefined)],
    ['a list with nothing readable', file([{ word: 'a' }, 1])],
  ])('refuses %s', (_name, text) => {
    expect(parseBackup(text)).toEqual({ ok: false, error: 'invalid' });
  });

  it('refuses a file from a newer format', () => {
    expect(parseBackup(file([full], { version: 2 }))).toEqual({
      ok: false,
      error: 'newer-version',
    });
  });

  it('keeps only valid, known and distinct data', () => {
    const words = [{ ...saved('a'), ipa: {}, extra: 1 }, saved(' '), saved(' a '), { word: 'b' }];
    expect(parseBackup(file(words))).toEqual({ ok: true, words: [saved('a')] });
  });
});

describe('mergeSavedWords', () => {
  it('adds new words by date and never removes current ones', () => {
    const current = [saved('new', { savedAt: 9 }), saved('old', { savedAt: 1 })];
    const merged = mergeSavedWords(current, [saved('middle', { savedAt: 5 })]);
    expect(merged.map((w) => w.word)).toEqual(['new', 'middle', 'old']);
  });

  it('keeps current data and only fills in what is missing', () => {
    const current = saved('run', { meaning: 'mới', savedAt: 7, review: { streak: 4, dueAt: 9 } });
    expect(mergeSavedWords([current], [full])).toEqual([{ ...current, source: full.source }]);
    expect(mergeSavedWords([full], [saved('run')])).toEqual([full]);
  });
});

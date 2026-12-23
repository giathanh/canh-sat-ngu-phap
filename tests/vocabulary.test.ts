import { describe, expect, it } from 'vitest';
import {
  addSavedWord,
  filterSavedWords,
  groupSavedWords,
  parseSavedWords,
  removeSavedWord,
  sortSavedWords,
  toSavedWord,
  type SavedWord,
} from '../src/shared/vocabulary';

const saved = (word: string, meaning = 'nghĩa'): SavedWord => ({
  word,
  pos: 'Danh từ',
  meaning,
  savedAt: 1,
});

describe('vocabulary', () => {
  it('summarizes an entry', () => {
    expect(
      toSavedWord(
        {
          word: 'book',
          ipaUk: 'bʊk',
          meanings: [{ pos: 'Danh từ', senses: ['Sách', 'Sổ sách'] }],
          examples: [],
        },
        42,
      ),
    ).toEqual({ word: 'book', ipa: 'bʊk', pos: 'Danh từ', meaning: 'Sách', savedAt: 42 });
  });

  it('adds new words first and ignores duplicates', () => {
    const one = addSavedWord([], saved('one'));
    const two = addSavedWord(one, saved('two'));
    expect(two.map((w) => w.word)).toEqual(['two', 'one']);
    expect(addSavedWord(two, saved('one'))).toBe(two);
    expect(removeSavedWord(two, 'two')).toEqual(one);
  });

  it('sorts without changing the stored order', () => {
    const words = [
      { ...saved('pear'), savedAt: 1 },
      { ...saved('Apple'), savedAt: 3 },
      { ...saved('fig'), savedAt: 0 },
    ];
    const names = (list: SavedWord[]) => list.map((w) => w.word);
    expect(names(sortSavedWords(words, 'newest'))).toEqual(['Apple', 'pear', 'fig']);
    expect(names(sortSavedWords(words, 'alphabetical'))).toEqual(['Apple', 'fig', 'pear']);
    expect(names(words)).toEqual(['pear', 'Apple', 'fig']);
  });

  it('groups by first letter or by day', () => {
    const day = new Date(2026, 11, 20, 9).getTime();
    const words = [
      { ...saved('Apple'), savedAt: day },
      { ...saved('author'), savedAt: day + 3_600_000 },
      { ...saved('book'), savedAt: day + 86_400_000 },
    ];
    const shape = (order: 'alphabetical' | 'newest') =>
      groupSavedWords(words, order).map((g) => [g.label, g.words.length]);
    expect(shape('alphabetical')).toEqual([['A', 2], ['B', 1]]);
    expect(shape('newest')).toEqual([['20/12/2026', 2], ['21/12/2026', 1]]);
  });

  it('drops malformed stored data', () => {
    expect(parseSavedWords(undefined)).toEqual([]);
    expect(parseSavedWords([null, 'x', { word: 'a' }, saved('ok')])).toEqual([saved('ok')]);
  });

  it('keeps a word whose sentence or schedule is malformed', () => {
    const broken = { ...saved('ok'), source: { text: 'no match', term: 'ok' }, review: { streak: -1 } };
    expect(parseSavedWords([broken])).toEqual([saved('ok')]);
    const full = {
      ...saved('ok'),
      source: { text: 'It is ok.', term: 'ok' },
      review: { streak: 2, dueAt: 5 },
    };
    expect(parseSavedWords([full])).toEqual([full]);
  });

  it('searches English and unaccented Vietnamese', () => {
    const words = [saved('deadline', 'Hạn cuối cùng'), saved('road', 'Đường')];
    expect(filterSavedWords(words, 'DEAD')).toEqual([words[0]]);
    expect(filterSavedWords(words, 'duong')).toEqual([words[1]]);
    expect(filterSavedWords(words, '  ')).toBe(words);
  });
});

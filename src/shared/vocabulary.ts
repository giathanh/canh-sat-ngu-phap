import type { DictionaryEntry } from './dictionary';
import { parseReviewState, type ReviewState } from './review';
import { parseSourceSentence, type SourceSentence } from './source-sentence';

/** chrome.storage.local key of the saved word list. */
export const VOCABULARY_KEY = 'gc_vocabulary';

/** Opens the vocabulary page on its flashcards. */
export const REVIEW_HASH = '#review';

export type SavedWordOrder = 'newest' | 'alphabetical';

/** A saved word keeps just enough to list it; the full entry is looked up again when opened. */
export interface SavedWord {
  word: string;
  ipa?: string;
  pos: string;
  /** First Vietnamese sense. */
  meaning: string;
  savedAt: number;
  /** Where the user met the word; missing for words saved from a text field or by older versions. */
  source?: SourceSentence;
  /** Missing until the first flashcard review. */
  review?: ReviewState;
}

export function toSavedWord(
  entry: DictionaryEntry,
  savedAt: number,
  source?: SourceSentence,
): SavedWord {
  const [first] = entry.meanings;
  return {
    word: entry.word,
    ipa: entry.ipaUs ?? entry.ipaUk,
    pos: first?.pos ?? '',
    meaning: first?.senses[0] ?? '',
    savedAt,
    ...(source && { source }),
  };
}

/** Reads the stored list, dropping anything that is not a saved word. */
export function parseSavedWords(raw: unknown): SavedWord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is SavedWord =>
        typeof item?.word === 'string' &&
        typeof item.pos === 'string' &&
        typeof item.meaning === 'string' &&
        typeof item.savedAt === 'number',
    )
    .map(({ source: rawSource, review: rawReview, ...item }) => {
      const source = parseSourceSentence(rawSource);
      const review = parseReviewState(rawReview);
      return { ...item, ...(source && { source }), ...(review && { review }) };
    });
}

export function isWordSaved(words: SavedWord[], word: string): boolean {
  return words.some((item) => item.word === word);
}

/** Newest first. Saving a word again keeps its original place. */
export function addSavedWord(words: SavedWord[], added: SavedWord): SavedWord[] {
  return isWordSaved(words, added.word) ? words : [added, ...words];
}

export function removeSavedWord(words: SavedWord[], word: string): SavedWord[] {
  return words.filter((item) => item.word !== word);
}

export function sortSavedWords(words: SavedWord[], order: SavedWordOrder): SavedWord[] {
  return [...words].sort((a, b) =>
    order === 'newest' ? b.savedAt - a.savedAt : a.word.localeCompare(b.word, 'en'),
  );
}

export interface SavedWordGroup {
  /** "A" when alphabetical, a date such as "20/12/2026" when ordered by time. */
  label: string;
  words: SavedWord[];
}

/** Splits an already sorted list into its first letters or the days the words were saved. */
export function groupSavedWords(words: SavedWord[], order: SavedWordOrder): SavedWordGroup[] {
  const groups: SavedWordGroup[] = [];
  for (const item of words) {
    const label =
      order === 'alphabetical'
        ? item.word.charAt(0).toUpperCase()
        : new Date(item.savedAt).toLocaleDateString('vi-VN');
    const last = groups.at(-1);
    if (last?.label === label) last.words.push(item);
    else groups.push({ label, words: [item] });
  }
  return groups;
}

/** Matches the English word or, ignoring diacritics, its Vietnamese meaning. */
export function filterSavedWords(words: SavedWord[], query: string): SavedWord[] {
  const fold = (text: string) =>
    text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  const needle = fold(query.trim());
  if (!needle) return words;
  return words.filter(
    (item) => fold(item.word).includes(needle) || fold(item.meaning).includes(needle),
  );
}

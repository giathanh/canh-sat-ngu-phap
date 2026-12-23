import { getSentenceContext } from './language';

/** The sentence in which a word was found, kept as a memory aid. */
export interface SourceSentence {
  text: string;
  /** The word as written in the sentence, e.g. "running" for the saved word "run". */
  term: string;
}

export const MAX_SENTENCE_LENGTH = 300;

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Position of the term as a whole word, or -1: "art" is not in "start". */
function findTerm(text: string, term: string): number {
  if (!term) return -1;
  const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
  let index = text.indexOf(term);
  while (index >= 0 && (isWordChar(text[index - 1]) || isWordChar(text[index + term.length]))) {
    index = text.indexOf(term, index + 1);
  }
  return index;
}

/** Cuts a very long sentence down to the words around the term. */
function shorten(text: string, term: string): string {
  if (text.length <= MAX_SENTENCE_LENGTH) return text;
  const room = Math.floor((MAX_SENTENCE_LENGTH - term.length - 4) / 2);
  const index = findTerm(text, term);
  let start = Math.max(0, index - room);
  let end = Math.min(text.length, index + term.length + room);
  // Cut between words
  if (start > 0) start = Math.min(index, text.indexOf(' ', start) + 1 || index);
  if (end < text.length) end = Math.max(index + term.length, text.lastIndexOf(' ', end));
  return `${start > 0 ? '… ' : ''}${text.slice(start, end)}${end < text.length ? ' …' : ''}`;
}

/** The sentence around text[from, to), or undefined when it adds nothing to the word itself. */
export function getSourceSentence(
  text: string,
  from: number,
  to: number,
): SourceSentence | undefined {
  // The selection may include the punctuation around the word
  const term = collapse(text.slice(from, to)).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  // Line breaks in HTML are plain spaces, but the segmenter would end the sentence there
  const singleLine = text.replace(/\s/g, ' ');
  const sentence = collapse(getSentenceContext(singleLine, from, to - from));
  if (findTerm(sentence, term) < 0) return undefined;
  const rest = sentence.replace(term, '');
  return /\p{L}/u.test(rest) ? { text: shorten(sentence, term), term } : undefined;
}

/** Checks data from storage or from a page's content script. */
export function parseSourceSentence(raw: unknown): SourceSentence | undefined {
  const { text, term } = (raw ?? {}) as Partial<SourceSentence>;
  return typeof text === 'string' &&
    typeof term === 'string' &&
    text.length <= MAX_SENTENCE_LENGTH &&
    findTerm(text, term) >= 0
    ? { text, term }
    : undefined;
}

/** Splits the sentence so that the term can be highlighted. */
export function splitAtTerm({ text, term }: SourceSentence): [string, string, string] {
  const index = findTerm(text, term);
  if (index < 0) return [text, '', ''];
  return [text.slice(0, index), term, text.slice(index + term.length)];
}

import { describe, expect, it } from 'vitest';
import {
  getSourceSentence,
  MAX_SENTENCE_LENGTH,
  parseSourceSentence,
  splitAtTerm,
} from '../src/shared/source-sentence';

const source = (text: string, selected: string) => {
  const from = text.indexOf(selected);
  return getSourceSentence(text, from, from + selected.length);
};

describe('source sentence', () => {
  it('keeps only the sentence around the word, on one line', () => {
    expect(source('First. She was\n  running late. Last.', 'running')).toEqual({
      text: 'She was running late.',
      term: 'running',
    });
    expect(source('He said “hurry up!” again.', '“hurry up!”')?.term).toBe('hurry up');
  });

  it('is left out when there is nothing but the word', () => {
    expect(source('Deadline.', 'Deadline')).toBeUndefined();
  });

  it('shortens long sentences around the word without cutting words', () => {
    const long = `${'before '.repeat(80)}target ${'after '.repeat(80)}`.trim();
    const { text } = source(long, 'target')!;
    expect(text.length).toBeLessThanOrEqual(MAX_SENTENCE_LENGTH);
    expect(text).toMatch(/^… (before )+target (after )+…$/);
  });

  it('highlights the whole word only', () => {
    expect(splitAtTerm({ text: 'Start the art class', term: 'art' })).toEqual([
      'Start the ',
      'art',
      ' class',
    ]);
  });

  it('rejects malformed data', () => {
    expect(parseSourceSentence(undefined)).toBeUndefined();
    expect(parseSourceSentence({ text: 'Start', term: 'art' })).toBeUndefined();
    expect(parseSourceSentence({ text: `ok ${'x'.repeat(400)}`, term: 'ok' })).toBeUndefined();
  });
});

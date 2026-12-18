import { describe, expect, it } from 'vitest';
import { explainInVietnamese } from '../src/shared/vi-explainer';

describe('explainInVietnamese', () => {
  it('translates spelling lints with suggestion', () => {
    const res = explainInVietnamese(
      'Spelling',
      'Did you mean to spell `speling` this way?',
      'speling',
      [{ kind: 'replace', replacementText: 'spelling', label: 'spelling' }],
    );

    expect(res.category).toBe('spelling');
    expect(res.categoryLabelVi).toBe('Chính tả');
    expect(res.messageVi).toContain('speling');
    expect(res.messageVi).toContain('spelling');
  });

  it('classifies indefinite article errors as grammar', () => {
    const res = explainInVietnamese(
      'Miscellaneous',
      'Incorrect indefinite article.',
      'an',
      [{ kind: 'replace', replacementText: 'a', label: 'a' }],
    );

    expect(res.category).toBe('grammar');
    expect(res.categoryLabelVi).toBe('Mạo từ (a / an)');
    expect(res.messageVi).toContain('"an"');
    expect(res.messageVi).toContain('"a"');
  });

  it('translates first-person pronoun capitalization rule', () => {
    const res = explainInVietnamese(
      'Capitalization',
      'The first-person singular subject pronoun must be capitalized.',
      'i',
      [{ kind: 'replace', replacementText: 'I', label: 'I' }],
    );

    expect(res.category).toBe('grammar');
    expect(res.categoryLabelVi).toBe('Viết hoa');
    expect(res.messageVi).toContain('"I"');
  });

  it('uses combined label for insert_after suggestions', () => {
    const res = explainInVietnamese(
      'Punctuation',
      'Missing comma after introductory word.',
      'Also',
      [{ kind: 'insert_after', replacementText: ',', label: 'Also,' }],
    );

    expect(res.category).toBe('punctuation');
    expect(res.messageVi).toContain('"Also,"');
  });

  it('falls back cleanly on unknown lint kinds', () => {
    const res = explainInVietnamese(
      'CustomUnknown',
      'Some unseen diagnostic.',
      'foo',
      [{ kind: 'replace', replacementText: 'bar', label: 'bar' }],
    );

    expect(res.category).toBe('grammar');
    expect(res.messageVi).toContain('bar');
    expect(res.messageVi).toContain('Some unseen diagnostic.');
  });
});

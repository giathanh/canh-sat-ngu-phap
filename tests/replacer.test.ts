import { describe, expect, it } from 'vitest';
import { applyIssueSuggestion } from '../src/entrypoints/content/replacer';
import type { GrammarIssue } from '../src/shared/types';

function makeIssue(partial: Partial<GrammarIssue>): GrammarIssue {
  return {
    id: 'test-1',
    offset: 0,
    length: 0,
    problemText: '',
    category: 'grammar',
    lintKind: 'Grammar',
    categoryLabelVi: 'Ngữ pháp',
    messageEn: '',
    messageVi: '',
    suggestions: [],
    ...partial,
  };
}

describe('applyIssueSuggestion', () => {
  it('replaces text inside textarea and fires input event', () => {
    const ta = document.createElement('textarea');
    ta.value = 'This is an test.';
    document.body.appendChild(ta);

    let fired = false;
    ta.addEventListener('input', () => {
      fired = true;
    });

    const ok = applyIssueSuggestion(
      ta,
      makeIssue({ offset: 8, length: 2, problemText: 'an' }),
      { kind: 'replace', replacementText: 'a', label: 'a' },
    );

    expect(ok).toBe(true);
    expect(ta.value).toBe('This is a test.');
    expect(fired).toBe(true);
    ta.remove();
  });

  it('supports insert_after inside textarea', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Also I like it.';
    document.body.appendChild(ta);

    const ok = applyIssueSuggestion(
      ta,
      makeIssue({ offset: 0, length: 4, problemText: 'Also' }),
      { kind: 'insert_after', replacementText: ',', label: 'Also,' },
    );

    expect(ok).toBe(true);
    expect(ta.value).toBe('Also, I like it.');
    ta.remove();
  });

  it('supports remove inside contenteditable', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.textContent = 'Very very good.';
    document.body.appendChild(div);

    const ok = applyIssueSuggestion(
      div,
      makeIssue({ offset: 5, length: 5, problemText: 'very ' }),
      { kind: 'remove', replacementText: '', label: 'Xóa "very "' },
    );

    expect(ok).toBe(true);
    expect(div.textContent).toBe('Very good.');
    div.remove();
  });

  it('supports insert_after inside contenteditable', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.textContent = 'Also I like it.';
    document.body.appendChild(div);

    const ok = applyIssueSuggestion(
      div,
      makeIssue({ offset: 0, length: 4, problemText: 'Also' }),
      { kind: 'insert_after', replacementText: ',', label: 'Also,' },
    );

    expect(ok).toBe(true);
    expect(div.textContent).toBe('Also, I like it.');
    div.remove();
  });

  it('aborts if text changed and no longer matches problemText', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Changed text.';
    document.body.appendChild(ta);

    const ok = applyIssueSuggestion(
      ta,
      makeIssue({ offset: 0, length: 4, problemText: 'Also' }),
      { kind: 'replace', replacementText: 'Thus', label: 'Thus' },
    );

    expect(ok).toBe(false);
    expect(ta.value).toBe('Changed text.');
    ta.remove();
  });
});

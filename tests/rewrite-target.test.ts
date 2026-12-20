import { afterEach, describe, expect, it } from 'vitest';
import {
  getSelectionOffsets,
  pickRewriteTarget,
} from '../src/entrypoints/content/rewrite-target';
import { extractDocument } from '../src/entrypoints/content/text-mapper';

const at = (pos: number) => ({ start: pos, end: pos });

describe('pickRewriteTarget', () => {
  const text = 'Hi Anna.  I want the file now! Thanks\nSecond line here.';

  it('uses the sentence at the caret without surrounding spaces', () => {
    const result = pickRewriteTarget(text, at(15));
    expect(result).toEqual({
      ok: true,
      target: { offset: 10, length: 20, text: 'I want the file now!' },
    });
  });

  it('stays on the caret line at a line end', () => {
    const result = pickRewriteTarget(text, at(text.indexOf('\n')));
    expect(result.ok && result.target.text).toBe('Thanks');
  });

  it('falls back to the last sentence when the caret is unknown', () => {
    const result = pickRewriteTarget(text, null);
    expect(result.ok && result.target.text).toBe('Second line here.');
  });

  it('uses the trimmed selection', () => {
    expect(pickRewriteTarget(text, { start: 9, end: 17 })).toEqual({
      ok: true,
      target: { offset: 10, length: 6, text: 'I want' },
    });
  });

  it('rejects empty, multi-paragraph and overlong targets', () => {
    expect(pickRewriteTarget('', at(0))).toEqual({ ok: false, reason: 'empty' });
    expect(pickRewriteTarget(text, { start: 0, end: text.length })).toEqual({
      ok: false,
      reason: 'multi_paragraph',
    });
    expect(pickRewriteTarget('a'.repeat(1001), at(3))).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });
});

describe('getSelectionOffsets', () => {
  afterEach(() => document.body.replaceChildren());

  it('maps a rich text selection to extracted offsets', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>One <b>two</b></p><p>three</p>';
    document.body.appendChild(el);
    const { text, segments } = extractDocument(el);

    const select = (a: Node, ao: number, b: Node, bo: number) => {
      const range = document.createRange();
      range.setStart(a, ao);
      range.setEnd(b, bo);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      const sel = getSelectionOffsets(el, segments);
      return sel && text.slice(sel.start, sel.end);
    };

    const bold = el.querySelector('b')!;
    expect(select(bold.firstChild!, 0, bold.firstChild!, 3)).toBe('two');
    // Element-level boundaries, as produced by triple-click or select-all
    expect(select(el, 1, el, 2)).toBe('three');
    // Caret at end of first paragraph should stay on the first paragraph, not jump over '\n'
    const firstP = el.querySelector('p')!;
    expect(select(firstP, firstP.childNodes.length, firstP, firstP.childNodes.length)).toBe('');
  });
});

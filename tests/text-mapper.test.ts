import { describe, expect, it } from 'vitest';
import { extractDocument, offsetToRange } from '../src/entrypoints/content/text-mapper';

describe('text-mapper', () => {
  it('extracts plain text from textarea directly', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Hello an world';
    const doc = extractDocument(ta);
    expect(doc.text).toBe('Hello an world');
    expect(doc.segments).toHaveLength(0);
  });

  it('extracts multi-paragraph contenteditable and maps offsets back to DOM ranges', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.innerHTML = '<p>First <b>speling</b> line.</p><p>Second i line.</p>';
    document.body.appendChild(div);

    const extracted = extractDocument(div);
    expect(extracted.text).toBe('First speling line.\nSecond i line.');

    const spellingOffset = extracted.text.indexOf('speling');
    const range1 = offsetToRange(extracted.segments, spellingOffset, 'speling'.length);
    expect(range1?.toString()).toBe('speling');

    const iOffset = extracted.text.indexOf(' i ') + 1;
    const range2 = offsetToRange(extracted.segments, iOffset, 1);
    expect(range2?.toString()).toBe('i');

    div.remove();
  });

  it('ignores collapsible HTML indentation whitespace between blocks', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.innerHTML = '\n  <p>First line.</p>\n  <p>Second line.</p>\n';
    document.body.appendChild(div);

    const extracted = extractDocument(div);
    expect(extracted.text).toBe('First line.\nSecond line.');

    div.remove();
  });

  it('handles emoji UTF-16 offsets accurately', () => {
    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.textContent = '😀 This is an test.';
    document.body.appendChild(div);

    const extracted = extractDocument(div);
    const offset = extracted.text.indexOf('an');
    const range = offsetToRange(extracted.segments, offset, 2);
    expect(range?.toString()).toBe('an');

    div.remove();
  });
});

import type { TextSegment } from './text-mapper';
import { isTextInputElement, type EditableElement } from './tracker';

export const MAX_REWRITE_LENGTH = 1000;

export interface RewriteTarget {
  offset: number;
  length: number;
  text: string;
}

export type RewriteSelection =
  | { ok: true; target: RewriteTarget }
  | { ok: false; reason: 'empty' | 'multi_paragraph' | 'too_long' };

function pointToOffset(segments: TextSegment[], node: Node, offset: number): number {
  const point = document.createRange();
  point.setStart(node, offset);
  let end = 0;
  for (const seg of segments) {
    if (seg.kind !== 'text') continue;
    if (seg.node === node) return seg.start + Math.min(offset, seg.end - seg.start);
    if (point.comparePoint(seg.node, 0) > 0) return seg.start;
    end = seg.end;
  }
  return end;
}

/** Selection inside the field as offsets in its extracted text; null when there is none. */
export function getSelectionOffsets(
  el: EditableElement,
  segments: TextSegment[],
): { start: number; end: number } | null {
  if (isTextInputElement(el)) {
    if (el.selectionStart === null || el.selectionEnd === null) return null;
    return { start: el.selectionStart, end: el.selectionEnd };
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null;
  return {
    start: pointToOffset(segments, range.startContainer, range.startOffset),
    end: pointToOffset(segments, range.endContainer, range.endOffset),
  };
}

/** The selected text, or the sentence at the caret when nothing is selected. */
export function pickRewriteTarget(
  text: string,
  selection: { start: number; end: number } | null,
): RewriteSelection {
  let start = selection?.start ?? text.length;
  let end = selection?.end ?? text.length;

  if (start === end) {
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const nextBreak = text.indexOf('\n', start);
    const line = text.slice(lineStart, nextBreak === -1 ? text.length : nextBreak);
    const caret = start - lineStart;
    const sentences = [
      ...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(line),
    ];
    const sentence =
      sentences.find((s) => caret < s.index + s.segment.length) ?? sentences.at(-1);
    if (!sentence) return { ok: false, reason: 'empty' };
    start = lineStart + sentence.index;
    end = start + sentence.segment.length;
  }

  const raw = text.slice(start, end);
  const trimmed = raw.trim();
  if (!/\p{L}/u.test(trimmed)) return { ok: false, reason: 'empty' };
  // Replacing across paragraphs would merge blocks in rich text editors
  if (trimmed.includes('\n')) return { ok: false, reason: 'multi_paragraph' };
  if (trimmed.length > MAX_REWRITE_LENGTH) return { ok: false, reason: 'too_long' };
  return {
    ok: true,
    target: {
      offset: start + raw.indexOf(trimmed),
      length: trimmed.length,
      text: trimmed,
    },
  };
}

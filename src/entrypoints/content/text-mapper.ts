import type { EditableElement } from './tracker';
import { isTextInputElement } from './tracker';

export type TextSegment =
  | {
      kind: 'text';
      node: Text;
      start: number;
      end: number;
    }
  | {
      kind: 'break';
      start: number;
      end: number;
    };

export interface ExtractedDocument {
  text: string;
  segments: TextSegment[];
}

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
]);

export function extractDocument(el: EditableElement): ExtractedDocument {
  if (isTextInputElement(el)) {
    return {
      text: el.value,
      segments: [],
    };
  }

  const segments: TextSegment[] = [];
  const parts: string[] = [];
  let cursor = 0;

  const pushBreakIfNeeded = (explicitBr = false) => {
    if (cursor === 0 && !explicitBr) return;
    const prev = parts[parts.length - 1];
    if (!explicitBr && prev && prev.endsWith('\n')) return;
    parts.push('\n');
    segments.push({ kind: 'break', start: cursor, end: cursor + 1 });
    cursor += 1;
  };

  let trailingBlockBreakCount = 0;
  const whiteSpaceCache = new Map<HTMLElement, string>();

  const isCollapsibleHtmlWhitespace = (textNode: Text, val: string): boolean => {
    if (!/^[\s]+$/.test(val)) return false;
    const parent = textNode.parentElement;
    if (!parent) return false;
    let ws = whiteSpaceCache.get(parent);
    if (ws === undefined) {
      ws =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(parent).whiteSpace
          : 'normal';
      whiteSpaceCache.set(parent, ws);
    }
    if (ws.startsWith('pre')) return false;
    if (val.includes('\n')) return true;
    const prev = textNode.previousSibling;
    const next = textNode.nextSibling;
    const prevIsBlock =
      prev instanceof HTMLElement && BLOCK_TAGS.has(prev.tagName);
    const nextIsBlock =
      next instanceof HTMLElement && BLOCK_TAGS.has(next.tagName);
    return prevIsBlock || nextIsBlock || (!prev && !next && parent === el);
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text;
      const val = textNode.nodeValue ?? '';
      if (val.length > 0 && !isCollapsibleHtmlWhitespace(textNode, val)) {
        trailingBlockBreakCount = 0;
        parts.push(val);
        segments.push({
          kind: 'text',
          node: textNode,
          start: cursor,
          end: cursor + val.length,
        });
        cursor += val.length;
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as HTMLElement;

    // Ignore non-rendered or extension nodes
    if (elem.dataset.gcUi !== undefined || elem.dataset.gcMirror !== undefined) {
      return;
    }
    const tag = elem.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE') return;

    if (tag === 'BR') {
      trailingBlockBreakCount = 0;
      pushBreakIfNeeded(true);
      return;
    }

    const isBlock = elem !== el && BLOCK_TAGS.has(tag);
    if (isBlock) {
      const before = parts.length;
      pushBreakIfNeeded(false);
      if (parts.length > before) {
        trailingBlockBreakCount += 1;
      }
    }

    for (let child = elem.firstChild; child; child = child.nextSibling) {
      walk(child);
    }

    if (isBlock) {
      const before = parts.length;
      pushBreakIfNeeded(false);
      if (parts.length > before) {
        trailingBlockBreakCount += 1;
      }
    }
  };

  walk(el);

  while (trailingBlockBreakCount > 0) {
    parts.pop();
    segments.pop();
    trailingBlockBreakCount -= 1;
  }

  return {
    text: parts.join(''),
    segments,
  };
}

export function offsetToRange(
  segments: TextSegment[],
  offset: number,
  length: number,
  doc: Document = document,
): Range | null {
  if (length <= 0 || segments.length === 0) return null;

  const targetStart = offset;
  const targetEnd = offset + length;

  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const seg of segments) {
    if (seg.kind !== 'text') continue;

    if (!startNode && targetStart >= seg.start && targetStart < seg.end) {
      startNode = seg.node;
      startOffset = targetStart - seg.start;
    } else if (!startNode && targetStart < seg.start && targetEnd > seg.start) {
      startNode = seg.node;
      startOffset = 0;
    }

    if (targetEnd > seg.start && targetEnd <= seg.end) {
      endNode = seg.node;
      endOffset = targetEnd - seg.start;
      break;
    } else if (targetEnd > seg.end) {
      endNode = seg.node;
      endOffset = seg.end - seg.start;
    }
  }

  if (!startNode || !endNode) return null;

  try {
    const range = doc.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
  } catch {
    return null;
  }
}

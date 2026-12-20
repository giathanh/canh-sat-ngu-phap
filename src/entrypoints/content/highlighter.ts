import type { GrammarIssue, IssueCategory } from '../../shared/types';
import type { TextSegment } from './text-mapper';
import { offsetToRange } from './text-mapper';
import type { EditableElement } from './tracker';
import { isTextInputElement } from './tracker';

const HIGHLIGHT_STYLE_ID = 'gc-highlight-styles';

const HIGHLIGHT_NAMES: Record<IssueCategory, string> = {
  spelling: 'gc-spelling',
  grammar: 'gc-grammar',
  punctuation: 'gc-punctuation',
  style: 'gc-style',
};

const UNDERLINE_COLORS: Record<IssueCategory, string> = {
  spelling: '#ef4444',
  grammar: '#f59e0b',
  punctuation: '#8b5cf6',
  style: '#3b82f6',
};

const MIRROR_STYLE_PROPS = [
  'boxSizing',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontWeight',
  'fontVariant',
  'letterSpacing',
  'wordSpacing',
  'lineHeight',
  'textAlign',
  'textIndent',
  'textTransform',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'tabSize',
] as const;

export interface RenderedIssueRect {
  issue: GrammarIssue;
  rects: DOMRect[];
}

export class HighlightRenderer {
  private mirrorHost: HTMLDivElement | null = null;
  private mirrorContent: HTMLDivElement | null = null;
  private renderedRects: RenderedIssueRect[] = [];
  private activeEditableIssues: Array<{ issue: GrammarIssue; range: Range }> = [];

  constructor() {
    this.ensureHighlightStyles();
  }

  private ensureHighlightStyles(): void {
    if (document.getElementById(HIGHLIGHT_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = HIGHLIGHT_STYLE_ID;
    style.textContent = `
      ::highlight(gc-spelling) {
        text-decoration: underline wavy #ef4444;
        text-underline-offset: 2px;
        background-color: rgba(239, 68, 68, 0.08);
      }
      ::highlight(gc-grammar) {
        text-decoration: underline wavy #f59e0b;
        text-underline-offset: 2px;
        background-color: rgba(245, 158, 11, 0.09);
      }
      ::highlight(gc-punctuation) {
        text-decoration: underline wavy #8b5cf6;
        text-underline-offset: 2px;
        background-color: rgba(139, 92, 246, 0.08);
      }
      ::highlight(gc-style) {
        text-decoration: underline wavy #3b82f6;
        text-underline-offset: 2px;
        background-color: rgba(59, 130, 246, 0.08);
      }
    `;
    (document.head ?? document.documentElement).appendChild(style);
  }

  render(
    el: EditableElement,
    text: string,
    segments: TextSegment[],
    issues: GrammarIssue[],
  ): void {
    this.renderedRects = [];
    this.activeEditableIssues = [];

    if (isTextInputElement(el)) {
      this.clearCssHighlights();
      this.renderMirrorOverlay(el, text, issues);
    } else {
      this.removeMirror();
      this.renderContentEditableHighlights(el, segments, issues);
    }
  }

  syncScroll(el: EditableElement): void {
    if (!isTextInputElement(el)) {
      if (this.activeEditableIssues.length === 0) return;
      const elRect = el.getBoundingClientRect();
      this.renderedRects = [];
      for (const entry of this.activeEditableIssues) {
        const rects = Array.from(entry.range.getClientRects()).filter(
          (r) =>
            r.width > 0 &&
            r.height > 0 &&
            r.bottom >= elRect.top &&
            r.top <= elRect.bottom &&
            r.right >= elRect.left &&
            r.left <= elRect.right,
        );
        if (rects.length > 0) {
          this.renderedRects.push({ issue: entry.issue, rects });
        }
      }
      return;
    }

    if (!this.mirrorHost || !this.mirrorContent) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);
    this.applyMirrorGeometry(el, rect, computed);
    this.mirrorContent.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    this.refreshMirrorRects();
  }

  getIssueAtPoint(clientX: number, clientY: number): RenderedIssueRect | null {
    for (const entry of this.renderedRects) {
      for (const rect of entry.rects) {
        // Expand vertical hit box slightly so wavy underline is easy to hover/click
        if (
          clientX >= rect.left - 2 &&
          clientX <= rect.right + 2 &&
          clientY >= rect.top - 2 &&
          clientY <= rect.bottom + 5
        ) {
          return entry;
        }
      }
    }
    return null;
  }

  getAnchorRectForIssue(issueId: string): DOMRect | null {
    const found = this.renderedRects.find((r) => r.issue.id === issueId);
    if (!found || found.rects.length === 0) return null;
    return found.rects[0] ?? null;
  }

  scrollIssueIntoView(el: EditableElement, issueId: string): boolean {
    if (isTextInputElement(el)) {
      if (!this.mirrorContent) return false;
      const marks = this.mirrorContent.querySelectorAll<HTMLSpanElement>('[data-gc-issue-id]');
      for (const mark of marks) {
        if (mark.dataset.gcIssueId === issueId) {
          if (el instanceof HTMLTextAreaElement) {
            el.scrollTop = Math.max(0, mark.offsetTop - el.clientHeight / 2);
          } else {
            el.scrollLeft = Math.max(0, mark.offsetLeft - el.clientWidth / 2);
          }
          this.syncScroll(el);
          return this.getAnchorRectForIssue(issueId) !== null;
        }
      }
      return false;
    }

    const entry = this.activeEditableIssues.find((item) => item.issue.id === issueId);
    if (!entry) return false;
    const node = entry.range.startContainer;
    const targetEl = node instanceof Element ? node : node.parentElement;
    targetEl?.scrollIntoView({ block: 'center', inline: 'nearest' });
    this.syncScroll(el);
    return this.getAnchorRectForIssue(issueId) !== null;
  }

  clear(): void {
    this.renderedRects = [];
    this.activeEditableIssues = [];
    this.clearCssHighlights();
    this.removeMirror();
  }

  destroy(): void {
    this.clear();
    document.getElementById(HIGHLIGHT_STYLE_ID)?.remove();
  }

  private clearCssHighlights(): void {
    if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
    for (const name of Object.values(HIGHLIGHT_NAMES)) {
      CSS.highlights.delete(name);
    }
  }

  private renderContentEditableHighlights(
    el: EditableElement,
    segments: TextSegment[],
    issues: GrammarIssue[],
  ): void {
    this.clearCssHighlights();
    if (issues.length === 0) return;

    const elRect = el.getBoundingClientRect();
    const buckets: Record<IssueCategory, Range[]> = {
      spelling: [],
      grammar: [],
      punctuation: [],
      style: [],
    };

    for (const issue of issues) {
      const range = offsetToRange(segments, issue.offset, issue.length);
      if (!range) continue;

      this.activeEditableIssues.push({ issue, range });
      const rects = Array.from(range.getClientRects()).filter(
        (r) =>
          r.width > 0 &&
          r.height > 0 &&
          r.bottom >= elRect.top &&
          r.top <= elRect.bottom &&
          r.right >= elRect.left &&
          r.left <= elRect.right,
      );
      if (rects.length > 0) {
        this.renderedRects.push({ issue, rects });
      }
      buckets[issue.category].push(range);
    }

    if (typeof CSS !== 'undefined' && 'highlights' in CSS) {
      for (const [category, ranges] of Object.entries(buckets) as [
        IssueCategory,
        Range[],
      ][]) {
        if (ranges.length === 0) continue;
        const hl = new Highlight(...ranges);
        CSS.highlights.set(HIGHLIGHT_NAMES[category], hl);
      }
    }
  }

  private ensureMirror(): { host: HTMLDivElement; content: HTMLDivElement } {
    if (this.mirrorHost && this.mirrorContent && this.mirrorHost.isConnected) {
      return { host: this.mirrorHost, content: this.mirrorContent };
    }

    const host = document.createElement('div');
    host.dataset.gcMirror = 'true';
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.pointerEvents = 'none';
    host.style.overflow = 'hidden';
    host.style.background = 'transparent';
    host.style.borderStyle = 'solid';
    host.style.borderColor = 'transparent';
    host.style.color = 'transparent';
    host.style.zIndex = '2147483640';
    host.style.margin = '0';

    const content = document.createElement('div');
    content.style.position = 'relative';
    content.style.width = '100%';
    content.style.minHeight = '100%';
    content.style.pointerEvents = 'none';
    content.style.color = 'transparent';
    content.style.background = 'transparent';

    host.appendChild(content);
    document.body.appendChild(host);

    this.mirrorHost = host;
    this.mirrorContent = content;
    return { host, content };
  }

  private removeMirror(): void {
    this.mirrorHost?.remove();
    this.mirrorHost = null;
    this.mirrorContent = null;
  }

  private applyMirrorGeometry(
    el: HTMLTextAreaElement | HTMLInputElement,
    rect: DOMRect,
    computed: CSSStyleDeclaration,
  ): void {
    if (!this.mirrorHost) return;
    let top = rect.top;
    let left = rect.left;
    let right = rect.right;
    let bottom = rect.bottom;

    // Clip to overflow-hidden/scroll ancestors so underlines don't float above sticky headers
    let parent = el.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const pStyle = window.getComputedStyle(parent);
      const clipsX = /(auto|scroll|hidden|clip)/.test(pStyle.overflowX);
      const clipsY = /(auto|scroll|hidden|clip)/.test(pStyle.overflowY);
      if (clipsX || clipsY) {
        const pRect = parent.getBoundingClientRect();
        if (clipsX) {
          left = Math.max(left, pRect.left);
          right = Math.min(right, pRect.right);
        }
        if (clipsY) {
          top = Math.max(top, pRect.top);
          bottom = Math.min(bottom, pRect.bottom);
        }
      }
      parent = parent.parentElement;
    }

    const borderL = parseFloat(computed.borderLeftWidth) || 0;
    const borderR = parseFloat(computed.borderRightWidth) || 0;
    const borderT = parseFloat(computed.borderTopWidth) || 0;
    const borderB = parseFloat(computed.borderBottomWidth) || 0;
    const paddingR = parseFloat(computed.paddingRight) || 0;
    const paddingB = parseFloat(computed.paddingBottom) || 0;
    const scrollbarW = Math.max(0, el.offsetWidth - el.clientWidth - borderL - borderR);
    const scrollbarH = Math.max(0, el.offsetHeight - el.clientHeight - borderT - borderB);

    this.mirrorHost.style.top = `${rect.top}px`;
    this.mirrorHost.style.left = `${rect.left}px`;
    this.mirrorHost.style.width = `${rect.width}px`;
    this.mirrorHost.style.height = `${rect.height}px`;
    this.mirrorHost.style.paddingRight = `${paddingR + scrollbarW}px`;
    this.mirrorHost.style.paddingBottom = `${paddingB + scrollbarH}px`;

    const clipTop = Math.max(0, top - rect.top);
    const clipRight = Math.max(0, rect.right - right);
    const clipBottom = Math.max(0, rect.bottom - bottom);
    const clipLeft = Math.max(0, left - rect.left);
    this.mirrorHost.style.clipPath =
      clipTop > 0 || clipRight > 0 || clipBottom > 0 || clipLeft > 0
        ? `inset(${clipTop}px ${clipRight}px ${clipBottom}px ${clipLeft}px)`
        : 'none';
  }

  private renderMirrorOverlay(
    el: HTMLTextAreaElement | HTMLInputElement,
    text: string,
    issues: GrammarIssue[],
  ): void {
    if (issues.length === 0) {
      this.removeMirror();
      return;
    }

    const { host, content } = this.ensureMirror();
    const computed = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    for (const prop of MIRROR_STYLE_PROPS) {
      host.style[prop] = computed[prop];
    }
    this.applyMirrorGeometry(el, rect, computed);

    const isSingleLineInput = el instanceof HTMLInputElement;
    if (isSingleLineInput) {
      content.style.whiteSpace = 'pre';
      content.style.overflowWrap = 'normal';
      content.style.wordBreak = 'normal';
      // Align single-line input text vertically
      content.style.display = 'flex';
      content.style.alignItems = 'center';
      content.style.height = '100%';
    } else {
      content.style.display = 'block';
      content.style.height = 'auto';
      content.style.whiteSpace = 'pre-wrap';
      content.style.overflowWrap = computed.overflowWrap || 'break-word';
      content.style.wordBreak = computed.wordBreak || 'normal';
    }

    content.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;

    // Build mirror fragments sorted by offset, avoiding overlapping spans
    const sorted = [...issues].sort((a, b) => a.offset - b.offset);
    const frag = document.createDocumentFragment();
    let cursor = 0;

    for (const issue of sorted) {
      const start = Math.max(cursor, issue.offset);
      const end = Math.min(text.length, issue.offset + issue.length);
      if (start >= end) continue;

      if (start > cursor) {
        frag.append(document.createTextNode(text.slice(cursor, start)));
      }

      const mark = document.createElement('span');
      mark.dataset.gcIssueId = issue.id;
      const color = UNDERLINE_COLORS[issue.category];
      mark.style.color = 'transparent';
      mark.style.textDecorationLine = 'underline';
      mark.style.textDecorationStyle = 'wavy';
      mark.style.textDecorationColor = color;
      mark.style.textDecorationThickness = '1.5px';
      mark.style.textUnderlineOffset = '2px';
      mark.style.backgroundColor = `${color}14`;
      mark.style.borderRadius = '2px';
      mark.textContent = text.slice(start, end);
      frag.append(mark);

      cursor = end;
    }

    if (cursor < text.length) {
      frag.append(document.createTextNode(text.slice(cursor)));
    }
    // Preserve trailing newline height inside textarea
    if (!isSingleLineInput && text.endsWith('\n')) {
      frag.append(document.createTextNode('\u200b'));
    }

    content.replaceChildren(frag);

    // Store issue lookup on content for refreshMirrorRects
    this.issueLookup.clear();
    for (const issue of sorted) {
      this.issueLookup.set(issue.id, issue);
    }
    this.refreshMirrorRects();
  }

  private issueLookup = new Map<string, GrammarIssue>();

  private refreshMirrorRects(): void {
    this.renderedRects = [];
    if (!this.mirrorContent || !this.mirrorHost) return;

    const hostRect = this.mirrorHost.getBoundingClientRect();
    const marks = this.mirrorContent.querySelectorAll<HTMLSpanElement>('[data-gc-issue-id]');

    for (const mark of marks) {
      const id = mark.dataset.gcIssueId;
      if (!id) continue;
      const issue = this.issueLookup.get(id);
      if (!issue) continue;

      const rects = Array.from(mark.getClientRects()).filter(
        (r) =>
          r.width > 0 &&
          r.height > 0 &&
          r.bottom >= hostRect.top &&
          r.top <= hostRect.bottom &&
          r.right >= hostRect.left &&
          r.left <= hostRect.right,
      );
      if (rects.length > 0) {
        this.renderedRects.push({ issue, rects });
      }
    }
  }
}

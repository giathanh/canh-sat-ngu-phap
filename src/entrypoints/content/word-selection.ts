import { isPhrase, normalizeTerm } from '../../shared/dictionary';
import {
  getSentenceContext,
  isVietnameseSentence,
  looksLikeVietnameseSyllable,
} from '../../shared/language';
import { getSourceSentence, type SourceSentence } from '../../shared/source-sentence';
import { CODE_EDITOR_SELECTOR, isTextInputElement, resolveEditableTarget } from './tracker';

/** Where the mouse was released after selecting text. */
export interface SelectionPoint {
  target: EventTarget | null;
  clientX: number;
  clientY: number;
}

export interface SelectedWord {
  word: string;
  /** Only for text being read: what the user types themselves is not kept. */
  source?: SourceSentence;
  anchorRect: DOMRect;
  /** Where the selected text is now; null once it is gone or scrolled out of view. */
  getAnchorRect: () => DOMRect | null;
}

const BLOCK_SELECTOR =
  'p,li,td,th,dt,dd,h1,h2,h3,h4,h5,h6,blockquote,figcaption,label,div,section,article,main,body';
const MAX_CONTEXT_LENGTH = 20_000;

/**
 * The English word or short phrase covered by text[start, end), widened to whole words so that a
 * slightly short drag over "languag" still finds "language".
 */
export function pickWord(text: string, start: number, end: number): string | null {
  return pickWordRange(text, start, end)?.word ?? null;
}

/** Same as pickWord, with the place of the word in the text. */
function pickWordRange(
  text: string,
  start: number,
  end: number,
): { word: string; from: number; to: number } | null {
  const selected = text.slice(start, end);
  const trimmed = selected.trim();
  if (!trimmed) return null;

  let from = start + selected.indexOf(trimmed);
  let to = from + trimmed.length;
  const isWordChar = (char: string | undefined) => char !== undefined && /[\p{L}\p{M}\p{N}]/u.test(char);
  if (isWordChar(text[from])) while (isWordChar(text[from - 1])) from--;
  if (isWordChar(text[to - 1])) while (isWordChar(text[to])) to++;

  const word = normalizeTerm(text.slice(from, to));
  if (!word) return null;

  const inVietnameseText = isVietnameseSentence(getSentenceContext(text, from, to - from));
  // "con" or "hai" in a Vietnamese sentence is Vietnamese; "deadline" is worth looking up
  // ("set up" is spelled like two syllables too, but Vietnamese phrases are not in the dictionary)
  if (inVietnameseText && !isPhrase(word) && looksLikeVietnameseSyllable(word)) return null;
  return { word, from, to };
}

function getSelectionIn(node: Node): Selection | null {
  // Chrome keeps the selection of a shadow tree on its root
  const root = node.getRootNode() as Node & { getSelection?: () => Selection | null };
  return typeof root.getSelection === 'function' ? root.getSelection() : window.getSelection();
}

function getRangeContext(range: Range): { text: string; start: number } {
  const { startContainer, startOffset } = range;
  const element =
    startContainer instanceof Element ? startContainer : startContainer.parentElement;
  const block = element?.closest(BLOCK_SELECTOR);
  const text = block?.textContent ?? '';
  if (!block || text.length > MAX_CONTEXT_LENGTH) {
    const selected = range.toString();
    return startContainer instanceof Text && startContainer === range.endContainer
      ? { text: startContainer.data, start: startOffset }
      : { text: selected, start: 0 };
  }
  const before = document.createRange();
  before.setStart(block, 0);
  before.setEnd(startContainer, startOffset);
  const start = before.toString().length;
  // A selection may run past its block ("word\n" when double-clicking the last word)
  const overflow = range.toString().slice(text.length - start);
  return { text: text + overflow, start };
}

/**
 * Follows a point in a field, which does not expose where its text is: the point moves with the
 * field and with the text scrolled inside it.
 */
function trackPointInField(
  field: HTMLInputElement | HTMLTextAreaElement,
  point: SelectionPoint,
): () => DOMRect | null {
  const start = field.getBoundingClientRect();
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);
  // A drag may end just outside the field
  const dx = clamp(point.clientX - start.left, start.width) + field.scrollLeft;
  const dy = clamp(point.clientY - start.top, start.height) + field.scrollTop;
  return () => {
    if (!field.isConnected) return null;
    const box = field.getBoundingClientRect();
    const left = box.left + dx - field.scrollLeft;
    // About one line of text around the point
    const top = box.top + dy - field.scrollTop - 10;
    const bottom = top + 20;
    const isVisible =
      left > box.left - 1 &&
      left < box.right + 1 &&
      bottom > Math.max(box.top, 0) &&
      top < Math.min(box.bottom, window.innerHeight);
    return isVisible ? new DOMRect(left, top, 1, 20) : null;
  };
}

function trackRange(range: Range): () => DOMRect | null {
  return () => {
    const rect = range.getBoundingClientRect();
    const isVisible = rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
    return isVisible ? rect : null;
  };
}

/** A mouse release, followed while the page and its fields scroll. */
export interface TrackedPointer {
  target: EventTarget | null;
  getRect: () => DOMRect | null;
}

export function trackPointer(point: SelectionPoint): TrackedPointer {
  const { target } = point;
  const isField = target instanceof HTMLElement && isTextInputElement(target);
  return { target, getRect: isField ? trackPointInField(target, point) : () => null };
}

function getFocusedElement(): Element | null {
  let focused = document.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
  return focused;
}

function getWordInField(
  field: HTMLInputElement | HTMLTextAreaElement,
  pointer: TrackedPointer | null,
): SelectedWord | null {
  // Also rules out password, card number and code fields
  if (!resolveEditableTarget(field)) return null;
  const { selectionStart, selectionEnd, value } = field;
  if (selectionStart === null || selectionEnd === null) return null;
  const word = pickWord(value, selectionStart, selectionEnd);
  if (!word) return null;

  const pointerRect = pointer?.target === field ? pointer.getRect() : null;
  if (pointer && pointerRect) return { word, anchorRect: pointerRect, getAnchorRect: pointer.getRect };
  // Selected with the keyboard, or the mouse position is scrolled away: use the field itself
  const getAnchorRect = () => {
    const box = field.getBoundingClientRect();
    const isVisible = box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
    return field.isConnected && isVisible ? box : null;
  };
  const anchorRect = getAnchorRect();
  return anchorRect && { word, anchorRect, getAnchorRect };
}

function getWordInPage(node: Node): SelectedWord | null {
  const selection = getSelectionIn(node);
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const container =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  if (!container || container.closest(CODE_EDITOR_SELECTOR)) return null;

  const selected = range.toString();
  if (selected.length > 100) return null;
  const { text, start } = getRangeContext(range);
  const picked = pickWordRange(text, start, start + selected.length);
  if (!picked) return null;
  const isEditable = container instanceof HTMLElement && container.isContentEditable;
  const source = isEditable ? undefined : getSourceSentence(text, picked.from, picked.to);
  const getAnchorRect = trackRange(range);
  const anchorRect = getAnchorRect();
  return anchorRect && { word: picked.word, source, anchorRect, getAnchorRect };
}

/**
 * The English word or phrase selected right now, or null when there is nothing to look up.
 * `pointer` is the last mouse release: it places the card in fields and finds the shadow tree
 * that holds the selection.
 */
export function findSelectedWord(pointer: TrackedPointer | null): SelectedWord | null {
  const focused = getFocusedElement();
  if (focused instanceof HTMLElement && isTextInputElement(focused)) {
    return getWordInField(focused, pointer);
  }
  const target = pointer?.target;
  const nodes = [focused, target instanceof Node && target.isConnected ? target : null, document];
  for (const node of nodes) {
    const found = node && getWordInPage(node);
    if (found) return found;
  }
  return null;
}

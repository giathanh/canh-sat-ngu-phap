import type { GrammarIssue, IssueSuggestion } from '../../shared/types';
import { extractDocument, offsetToRange } from './text-mapper';
import type { EditableElement } from './tracker';
import { isTextInputElement } from './tracker';

/**
 * Safely applies a GrammarIssue suggestion while preserving browser Undo history
 * and triggering native input events for controlled frameworks (React/Vue/Lexical/ProseMirror).
 */
export function applyIssueSuggestion(
  el: EditableElement,
  issue: Pick<GrammarIssue, 'offset' | 'length' | 'problemText'>,
  suggestion: IssueSuggestion,
): boolean {
  const { text, segments } = extractDocument(el);

  const actualSlice = text.slice(issue.offset, issue.offset + issue.length);
  if (actualSlice !== issue.problemText) {
    return false;
  }

  const start =
    suggestion.kind === 'insert_after' ? issue.offset + issue.length : issue.offset;
  const end = issue.offset + issue.length;
  const replacement = suggestion.replacementText;

  if (isTextInputElement(el)) {
    el.focus({ preventScroll: true });
    el.setSelectionRange(start, end);

    const before = el.value;
    let execOk = false;
    try {
      execOk = document.execCommand('insertText', false, replacement);
    } catch {
      execOk = false;
    }

    if (!execOk || el.value === before) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const valueSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      const nextValue =
        before.slice(0, start) + replacement + before.slice(end);
      if (valueSetter) {
        valueSetter.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
      el.setSelectionRange(
        start + replacement.length,
        start + replacement.length,
      );
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType: suggestion.kind === 'remove' ? 'deleteContentBackward' : 'insertText',
          data: replacement,
        }),
      );
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    return true;
  }

  // ContentEditable
  let range: Range | null = null;
  if (suggestion.kind === 'insert_after') {
    range = offsetToRange(segments, issue.offset, issue.length);
    if (range) {
      range.collapse(false);
    }
  } else {
    range = offsetToRange(segments, start, end - start);
  }
  if (!range) return false;

  el.focus({ preventScroll: true });
  const selection = window.getSelection();
  if (!selection) return false;

  selection.removeAllRanges();
  selection.addRange(range);

  let applied = false;
  try {
    applied =
      suggestion.kind === 'remove'
        ? document.execCommand('delete', false)
        : document.execCommand('insertText', false, replacement);
  } catch {
    applied = false;
  }

  const unchanged =
    replacement !== actualSlice && extractDocument(el).text === text;

  if (!applied || unchanged) {
    range.deleteContents();
    if (replacement.length > 0) {
      const textNode = document.createTextNode(replacement);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
    }
    selection.removeAllRanges();
    selection.addRange(range);
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: suggestion.kind === 'remove' ? 'deleteContentBackward' : 'insertText',
        data: replacement,
      }),
    );
  }

  return true;
}

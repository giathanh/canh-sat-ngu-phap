export type EditableElement =
  | HTMLTextAreaElement
  | HTMLInputElement
  | HTMLElement;

const ALLOWED_INPUT_TYPES = new Set(['', 'text']);

const SENSITIVE_AUTOCOMPLETE = new Set([
  'cc-number',
  'cc-csc',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'new-password',
  'current-password',
  'one-time-code',
]);

export const CODE_EDITOR_SELECTOR = [
  '.monaco-editor',
  '.CodeMirror',
  '.cm-editor',
  '.ace_editor',
  'pre',
  'code',
  '[data-gramm="false"]',
  '[data-enable-grammarly="false"]',
].join(',');

export function resolveEditableTarget(node: EventTarget | null): EditableElement | null {
  if (!(node instanceof HTMLElement)) return null;

  // Ignore our own extension UI
  if (node.closest('[data-gc-ui], [data-gc-mirror]')) {
    return null;
  }

  if (node instanceof HTMLTextAreaElement) {
    if (node.disabled || node.readOnly) return null;
    if (node.getAttribute('spellcheck') === 'false') return null;
    if (node.closest(CODE_EDITOR_SELECTOR)) return null;
    return isVisibleEnough(node) ? node : null;
  }

  if (node instanceof HTMLInputElement) {
    const type = (node.getAttribute('type') ?? '').toLowerCase();
    if (!ALLOWED_INPUT_TYPES.has(type)) return null;
    if (node.disabled || node.readOnly) return null;
    if (node.getAttribute('spellcheck') === 'false') return null;

    const ac = (node.getAttribute('autocomplete') ?? '').toLowerCase();
    const acTokens = ac.split(/\s+/).filter(Boolean);
    if (acTokens.some((token) => SENSITIVE_AUTOCOMPLETE.has(token))) return null;
    if (node.getAttribute('inputmode') === 'numeric') return null;
    if (node.closest(CODE_EDITOR_SELECTOR)) return null;

    return isVisibleEnough(node) ? node : null;
  }

  if (node.isContentEditable) {
    // Walk up to the outermost contentEditable root
    let root: HTMLElement = node;
    while (root.parentElement && root.parentElement.isContentEditable) {
      root = root.parentElement;
    }
    if (root.getAttribute('spellcheck') === 'false' && !isEditorFrameBody(root)) return null;
    if (root.closest(CODE_EDITOR_SELECTOR)) return null;
    return isVisibleEnough(root) ? root : null;
  }

  return null;
}

/**
 * TinyMCE and CKEditor 4 set spellcheck="false" on the body of their frame by default, to turn off
 * the browser's own checker. It does not mean that the text should not be checked.
 */
function isEditorFrameBody(el: HTMLElement): boolean {
  return el === document.body && window.top !== window.self;
}

function isVisibleEnough(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width >= 60 && rect.height >= 18;
}

export function isTextInputElement(
  el: EditableElement,
): el is HTMLTextAreaElement | HTMLInputElement {
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
}

import { resolveEditableTarget, type EditableElement } from './tracker';

export function isChildFrame(): boolean {
  return window.top !== window.self;
}

/** The focused element, also inside open shadow trees. */
export function getFocusedElement(): Element | null {
  let focused = document.activeElement;
  while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
  return focused;
}

/** The editable field the user is in, if any. */
export function getFocusedField(): EditableElement | null {
  // The body counts as the active element even when the focus is in another frame
  return document.hasFocus() ? resolveEditableTarget(getFocusedElement()) : null;
}

/** Whether the user is in a frame of this page rather than in the page itself. */
export function isFocusInsideFrame(): boolean {
  const focused = getFocusedElement();
  return focused instanceof HTMLIFrameElement || focused instanceof HTMLFrameElement;
}

/**
 * Hosts on which turning the extension off also covers this frame: the page in the address bar,
 * which is the one the popup shows, and the frame's own. An editor frame often has no host
 * (about:blank) or that of another service.
 */
export function getSiteHosts(
  location: Pick<Location, 'hostname'> & { ancestorOrigins?: ArrayLike<string> },
): string[] {
  const hosts = [location.hostname];
  const { ancestorOrigins } = location;
  const topOrigin = ancestorOrigins?.[ancestorOrigins.length - 1];
  if (topOrigin) {
    try {
      hosts.unshift(new URL(topOrigin).hostname);
    } catch {
      // "null" for a page without an origin, e.g. a sandboxed one
    }
  }
  return [...new Set(hosts.filter(Boolean))];
}

/**
 * Resolves when the user first does something in this frame. Pages can hold dozens of ad and
 * widget frames, so a frame costs nothing more than these listeners until then.
 */
export function waitForFrameUse(signal: AbortSignal): Promise<void> {
  if (getFocusedField()) return Promise.resolve();
  return new Promise((resolve) => {
    const used = new AbortController();
    const options = { capture: true, signal: AbortSignal.any([used.signal, signal]) };
    const listen = () => {
      document.addEventListener('focusin', onUse, options);
      document.addEventListener('mousedown', onUse, options);
    };
    // Simple editors fill their frame with document.open(), which drops every listener on it.
    // Listening again is harmless when they are still there.
    const observer = new MutationObserver(listen);
    const onUse = () => {
      observer.disconnect();
      used.abort();
      resolve();
    };
    signal.addEventListener('abort', () => observer.disconnect(), { signal: used.signal });
    observer.observe(document, { childList: true });
    listen();
  });
}

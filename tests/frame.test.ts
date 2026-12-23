// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getFocusedField,
  getSiteHosts,
  isFocusInsideFrame,
  waitForFrameUse,
} from '../src/entrypoints/content/frame';
import { resolveEditableTarget } from '../src/entrypoints/content/tracker';

beforeEach(() => {
  document.body.innerHTML = '<textarea></textarea><iframe></iframe><p>text</p>';
  // jsdom has no layout
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 100));
});

afterEach(() => vi.restoreAllMocks());

describe('getSiteHosts', () => {
  it('uses the page itself when it is not in a frame', () => {
    expect(getSiteHosts({ hostname: 'a.com', ancestorOrigins: [] })).toEqual(['a.com']);
    expect(getSiteHosts({ hostname: 'a.com' })).toEqual(['a.com']);
  });

  it('puts the page in the address bar first', () => {
    const ancestorOrigins = ['https://middle.com', 'https://top.com:8080'];
    expect(getSiteHosts({ hostname: 'editor.com', ancestorOrigins })).toEqual([
      'top.com',
      'editor.com',
    ]);
    expect(getSiteHosts({ hostname: '', ancestorOrigins })).toEqual(['top.com']);
    expect(getSiteHosts({ hostname: 'top.com', ancestorOrigins })).toEqual(['top.com']);
  });

  it('ignores a page without an origin', () => {
    expect(getSiteHosts({ hostname: 'a.com', ancestorOrigins: ['null'] })).toEqual(['a.com']);
  });
});

describe('focus', () => {
  it('finds the focused field only while the frame has the focus', () => {
    const field = document.querySelector('textarea')!;
    field.focus();
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    expect(getFocusedField()).toBe(field);
    expect(isFocusInsideFrame()).toBe(false);
    hasFocus.mockReturnValue(false);
    expect(getFocusedField()).toBeNull();
  });

  it('knows when the user is in a frame of the page', () => {
    document.querySelector('iframe')!.focus();
    expect(isFocusInsideFrame()).toBe(true);
  });
});

describe('waitForFrameUse', () => {
  const start = (signal = new AbortController().signal) => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const onUse = vi.fn();
    void waitForFrameUse(signal).then(onUse);
    return onUse;
  };
  const press = () => document.querySelector('p')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('waits for the first click or focus', async () => {
    const onUse = start();
    await settle();
    expect(onUse).not.toHaveBeenCalled();
    press();
    await settle();
    expect(onUse).toHaveBeenCalledOnce();
  });

  it('starts at once when a field already has the focus', async () => {
    document.querySelector('textarea')!.focus();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    await expect(waitForFrameUse(new AbortController().signal)).resolves.toBeUndefined();
  });

  it('listens again when the root element is replaced', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    start();
    const before = add.mock.calls.length;
    document.replaceChild(document.documentElement.cloneNode(true), document.documentElement);
    await settle();
    expect(add.mock.calls.length).toBe(before * 2);
  });

  it('stops when the extension is reloaded', async () => {
    const controller = new AbortController();
    const onUse = start(controller.signal);
    controller.abort();
    press();
    await settle();
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe('body with spellcheck="false"', () => {
  beforeEach(() => {
    document.body.setAttribute('spellcheck', 'false');
    // jsdom does not implement isContentEditable
    Object.defineProperty(document.body, 'isContentEditable', { value: true, configurable: true });
  });
  afterEach(() => {
    document.body.removeAttribute('spellcheck');
    delete (document.body as { isContentEditable?: boolean }).isContentEditable;
    vi.unstubAllGlobals();
  });

  it('is checked in an editor frame but respected on a page', () => {
    expect(resolveEditableTarget(document.body)).toBeNull();
    vi.stubGlobal('top', {});
    expect(resolveEditableTarget(document.body)).toBe(document.body);
  });
});

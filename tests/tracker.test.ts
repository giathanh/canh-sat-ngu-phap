import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveEditableTarget } from '../src/entrypoints/content/tracker';

function mockVisibleRect(el: HTMLElement, width = 300, height = 40) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: height,
    right: width,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect);
}

describe('resolveEditableTarget', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('accepts visible text input and textarea', () => {
    const input = document.createElement('input');
    input.type = 'text';
    mockVisibleRect(input);

    const ta = document.createElement('textarea');
    mockVisibleRect(ta, 300, 100);

    document.body.append(input, ta);
    expect(resolveEditableTarget(input)).toBe(input);
    expect(resolveEditableTarget(ta)).toBe(ta);
  });

  it('rejects password, email, url, and search inputs', () => {
    for (const type of ['password', 'email', 'url', 'search']) {
      const input = document.createElement('input');
      input.type = type;
      mockVisibleRect(input);
      document.body.appendChild(input);
      expect(resolveEditableTarget(input)).toBeNull();
    }
  });

  it('rejects multi-token sensitive autocomplete attributes', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.setAttribute('autocomplete', 'section-billing cc-number');
    mockVisibleRect(input);
    document.body.appendChild(input);
    expect(resolveEditableTarget(input)).toBeNull();
  });

  it('rejects code editors', () => {
    const wrapper = document.createElement('div');
    wrapper.className = 'monaco-editor';
    const ta = document.createElement('textarea');
    mockVisibleRect(ta);
    wrapper.appendChild(ta);
    document.body.appendChild(wrapper);
    expect(resolveEditableTarget(ta)).toBeNull();
  });

  it('rejects elements with spellcheck="false"', () => {
    const ta = document.createElement('textarea');
    ta.setAttribute('spellcheck', 'false');
    mockVisibleRect(ta);
    document.body.appendChild(ta);
    expect(resolveEditableTarget(ta)).toBeNull();
  });

  it('walks up to the outermost contentEditable root', () => {
    const root = document.createElement('div');
    root.contentEditable = 'true';
    const child = document.createElement('p');
    child.contentEditable = 'true';
    mockVisibleRect(root, 400, 120);
    mockVisibleRect(child, 400, 30);

    // jsdom does not implement isContentEditable automatically from attribute
    Object.defineProperty(root, 'isContentEditable', { value: true });
    Object.defineProperty(child, 'isContentEditable', { value: true });

    root.appendChild(child);
    document.body.appendChild(root);

    expect(resolveEditableTarget(child)).toBe(root);
  });
});

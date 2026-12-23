import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findSelectedWord, pickWord, trackPointer } from '../src/entrypoints/content/word-selection';

const pick = (text: string, selected: string) => {
  const start = text.indexOf(selected);
  return pickWord(text, start, start + selected.length);
};

describe('pickWord', () => {
  it.each([
    ['She met the deadline.', 'deadline', 'deadline'],
    ['She met the deadline.', ' deadline', 'deadline'],
    ['She met the deadline.', 'eadlin', 'deadline'],
    ['A well-known song', 'well-known', 'well-known'],
    ['She met the deadline.', 'the deadline', 'the deadline'],
    ['They kick off today.', 'ick of', 'kick off'],
    ['They kick\n  off today.', 'kick\n  off', 'kick off'],
    ['Bring food, water and salt', 'food, water', null],
    ['One two three four five six', 'One two three four five six', null],
    ['She met the deadline.', ' ', null],
    ['Set sha256 here', 'sha', null],
  ])('in %j, %j gives %j', (text, selected, expected) => {
    expect(pick(text, selected)).toBe(expected);
  });

  it('skips Vietnamese words but keeps English ones in Vietnamese sentences', () => {
    const text = 'Tôi cần nộp báo cáo trước deadline vì con tôi đang ốm.';
    expect(pick(text, 'con')).toBeNull();
    expect(pick(text, 'báo')).toBeNull();
    expect(pick(text, 'báo cáo')).toBeNull();
    expect(pick('Tuần sau chúng tôi sẽ set up hệ thống mới.', 'set up')).toBe('set up');
    expect(pick(text, 'deadline')).toBe('deadline');
  });

  it('keeps syllable-like English words in English sentences', () => {
    expect(pick('The pros and con of it', 'con')).toBe('con');
  });
});

describe('findSelectedWord', () => {
  beforeAll(() => {
    // jsdom has no layout
    Range.prototype.getBoundingClientRect = () => new DOMRect(10, 20, 30, 10);
    Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 200, 40);
    globalThis.DOMRect ??= class {
      constructor(
        public x = 0,
        public y = 0,
        public width = 0,
        public height = 0,
      ) {}
    } as unknown as typeof DOMRect;
  });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  const selectText = (node: Text, word: string) => {
    const start = node.data.indexOf(word);
    window.getSelection()?.setBaseAndExtent(node, start, node, start + word.length);
    return findSelectedWord(trackPointer({ target: node.parentElement, clientX: 5, clientY: 50 }));
  };

  it('reads a word split across inline elements', () => {
    document.body.innerHTML = '<p>An <b>amb</b>itious plan</p>';
    const bold = document.querySelector('b')?.firstChild as Text;
    const rest = document.querySelector('p')?.lastChild as Text;
    window.getSelection()?.setBaseAndExtent(bold, 0, rest, 'itious'.length);
    const result = findSelectedWord(trackPointer({ target: rest.parentElement, clientX: 0, clientY: 0 }));
    expect(result?.word).toBe('ambitious');
    expect(result?.getAnchorRect()).toMatchObject({ x: 10, y: 20 });
  });

  it('keeps the sentence of the page around the word, but not text being typed', () => {
    document.body.innerHTML =
      '<p>Hello there. We need\n  an <b>ambitious</b> plan. Bye.</p><textarea>an ambitious plan</textarea>';
    const bold = document.querySelector('b')?.firstChild as Text;
    expect(selectText(bold, 'ambitious')?.source).toEqual({
      text: 'We need an ambitious plan.',
      term: 'ambitious',
    });

    const editable = document.querySelector('p')!;
    Object.defineProperty(document.querySelector('b'), 'isContentEditable', { value: true });
    editable.contentEditable = 'true';
    expect(selectText(bold, 'ambitious')).toMatchObject({ word: 'ambitious', source: undefined });

    const textarea = document.querySelector('textarea')!;
    textarea.focus();
    textarea.setSelectionRange(3, 12);
    expect(findSelectedWord(null)).toMatchObject({ word: 'ambitious' });
    expect(findSelectedWord(null)?.source).toBeUndefined();
  });

  it('ignores code blocks', () => {
    document.body.innerHTML = '<pre>const schedule = 1</pre><p>const schedule = 1</p>';
    const [code, text] = [...document.body.children].map((el) => el.firstChild as Text);
    expect(selectText(code!, 'schedule')).toBeNull();
    expect(selectText(text!, 'schedule')?.word).toBe('schedule');
  });

  it('reads textareas but never password fields', () => {
    document.body.innerHTML =
      '<textarea>an ambitious plan</textarea><input type="password" value="ambitious">';
    const textarea = document.querySelector('textarea')!;
    textarea.focus();
    textarea.setSelectionRange(3, 12);
    const result = findSelectedWord(trackPointer({ target: textarea, clientX: 5, clientY: 50 }));
    expect(result?.word).toBe('ambitious');
    expect(result?.anchorRect).toMatchObject({ x: 5, y: 30 });
    const password = document.querySelector('input')!;
    password.focus();
    password.setSelectionRange(0, 9);
    expect(findSelectedWord(trackPointer({ target: password, clientX: 5, clientY: 50 }))).toBeNull();
  });

  it('finds text selected with the keyboard, without a mouse position', () => {
    document.body.innerHTML = '<p>an ambitious plan</p><textarea>a strict deadline</textarea>';
    const text = document.querySelector('p')?.firstChild as Text;
    window.getSelection()?.setBaseAndExtent(text, 3, text, 12);
    expect(findSelectedWord(null)?.word).toBe('ambitious');
    const textarea = document.querySelector('textarea')!;
    textarea.focus();
    textarea.setSelectionRange(9, 17);
    const result = findSelectedWord(null);
    expect(result?.word).toBe('deadline');
    expect(result?.anchorRect).toMatchObject({ x: 0, y: 0, width: 200, height: 40 });
  });

  it('ignores a selection left in a field that lost focus', () => {
    document.body.innerHTML = '<textarea>an ambitious plan</textarea>';
    const textarea = document.querySelector('textarea')!;
    textarea.focus();
    textarea.setSelectionRange(3, 12);
    const pointer = trackPointer({ target: textarea, clientX: 5, clientY: 20 });
    textarea.blur();
    window.getSelection()?.removeAllRanges();
    expect(findSelectedWord(pointer)).toBeNull();
  });

  describe('anchor inside a textarea', () => {
    const select = () => {
      document.body.innerHTML = '<textarea>an ambitious plan</textarea>';
      const textarea = document.querySelector('textarea')!;
      let box = new DOMRect(100, 200, 300, 80);
      textarea.getBoundingClientRect = () => box;
      textarea.focus();
    textarea.setSelectionRange(3, 12);
      const selected = findSelectedWord(trackPointer({ target: textarea, clientX: 150, clientY: 240 }))!;
      return { textarea, selected, moveTo: (next: DOMRect) => (box = next) };
    };

    it('stays put when the field grows', () => {
      const { selected, moveTo } = select();
      moveTo(new DOMRect(100, 200, 300, 160));
      expect(selected.getAnchorRect()).toMatchObject({ x: 150, y: 230 });
    });

    it('follows the page and the text scrolled in the field', () => {
      const { textarea, selected, moveTo } = select();
      moveTo(new DOMRect(100, 150, 300, 80));
      expect(selected.getAnchorRect()).toMatchObject({ x: 150, y: 180 });
      textarea.scrollTop = 15;
      expect(selected.getAnchorRect()).toMatchObject({ x: 150, y: 165 });
    });

    it('is gone once the text is out of view or the field is removed', () => {
      const { textarea, selected, moveTo } = select();
      textarea.scrollTop = 60;
      expect(selected.getAnchorRect()).toBeNull();
      textarea.scrollTop = 0;
      moveTo(new DOMRect(100, -100, 300, 80));
      expect(selected.getAnchorRect()).toBeNull();
      moveTo(new DOMRect(100, 200, 300, 80));
      expect(selected.getAnchorRect()).not.toBeNull();
      textarea.remove();
      expect(selected.getAnchorRect()).toBeNull();
    });
  });
});

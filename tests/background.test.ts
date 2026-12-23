import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  LookupWordResponse,
  RuntimeMessage,
  SavedWordsResponse,
  TranslateSentencesResponse,
} from '../src/shared/types';
import { VOCABULARY_KEY, type SavedWord } from '../src/shared/vocabulary';

const noun = (sense: string) => ({ m: [['Danh từ', [sense]]] });
const DICTIONARY: Record<string, unknown> = {
  k: { 'kick off': noun('Bắt đầu') },
  m: { Monday: noun('Thứ hai') },
  p: { plan: noun('Kế hoạch') },
};

type Reply = (res: unknown) => void;
let onMessage: (message: RuntimeMessage, sender: unknown, reply: Reply) => boolean;
let onInstalled: () => void;
let onCommand: (command: string, tab?: { id?: number }) => void;
const sendToTab = vi.fn(async () => {});
let storage: Record<string, unknown>;
let hasOffscreen: boolean;
const createDocument = vi.fn(async () => {
  hasOffscreen = true;
});
/** Stands in for the offscreen document. */
const offscreen = vi.fn();

beforeEach(async () => {
  vi.unstubAllGlobals();
  storage = {};
  hasOffscreen = false;
  createDocument.mockClear();
  offscreen.mockReset();
  sendToTab.mockClear();
  vi.stubGlobal('defineBackground', (main: () => void) => main);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => DICTIONARY[/(\w)\.json$/.exec(url)?.[1] ?? ''] ?? {},
    })),
  );
  vi.stubGlobal('chrome', {
    runtime: {
      ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
      getURL: (path: string) => `chrome-extension://id${path}`,
      getContexts: async () => (hasOffscreen ? [{}] : []),
      sendMessage: async (message: RuntimeMessage) => offscreen(message),
      onInstalled: { addListener: (fn: typeof onInstalled) => (onInstalled = fn) },
      onMessage: { addListener: (fn: typeof onMessage) => (onMessage = fn) },
    },
    commands: { onCommand: { addListener: (fn: typeof onCommand) => (onCommand = fn) } },
    tabs: { sendMessage: sendToTab },
    offscreen: { Reason: { DOM_PARSER: 'DOM_PARSER' }, createDocument },
    storage: {
      local: {
        get: async (key: string) => structuredClone(key in storage ? { [key]: storage[key] } : {}),
        set: async (items: Record<string, unknown>) =>
          void Object.assign(storage, structuredClone(items)),
      },
    },
  });
  // Every test starts with a fresh service worker
  vi.resetModules();
  const { default: main } = await import('../src/entrypoints/background');
  (main as unknown as () => void)();
});

const send = <T>(message: RuntimeMessage, sender: object = { documentId: 'page' }) =>
  new Promise<T>((resolve) => {
    onMessage(message, sender, resolve as Reply);
  });
const translate = (...sentences: string[]) =>
  send<TranslateSentencesResponse>({ type: 'TRANSLATE_SENTENCES', sentences });
const savedWords = () => storage[VOCABULARY_KEY] as SavedWord[];

describe('lookup shortcut', () => {
  it('asks the current tab to look up its selection', () => {
    onCommand('lookup-selection', { id: 7 });
    expect(sendToTab).toHaveBeenCalledExactlyOnceWith(7, { type: 'LOOKUP_SELECTION' });
  });

  it('ignores other commands and windows without a tab', () => {
    onCommand('something-else', { id: 7 });
    onCommand('lookup-selection');
    expect(sendToTab).not.toHaveBeenCalled();
  });
});

describe('TRANSLATE_SENTENCES', () => {
  const answer = (status = 'available') =>
    offscreen.mockImplementation((message: { sentences: string[] }) => ({
      ok: true,
      status,
      translations: message.sentences.map((s) => (status === 'available' ? `vi:${s}` : null)),
    }));

  it('translates a phrase the dictionary does not have', async () => {
    answer();
    const word = 'quarterly report';
    expect(await send<LookupWordResponse>({ type: 'LOOKUP_WORD', word })).toEqual({
      ok: true,
      result: null,
      saved: false,
    });
    expect(createDocument).not.toHaveBeenCalled();

    expect(await translate(word)).toEqual({
      ok: true,
      translations: ['vi:quarterly report'],
      canDownloadTranslator: false,
    });
    expect(offscreen).toHaveBeenCalledWith({
      type: 'OFFSCREEN_TRANSLATE',
      sentences: [word],
      client: 'page',
    });
  });

  it('only sends sentences it has not translated yet', async () => {
    answer();
    await translate('one', 'two');
    expect((await translate('two', 'three', 'one')).translations).toEqual([
      'vi:two',
      'vi:three',
      'vi:one',
    ]);
    expect(offscreen.mock.lastCall?.[0]).toMatchObject({ sentences: ['three'] });
    await translate('one');
    expect(offscreen).toHaveBeenCalledTimes(2);
  });

  it('asks again for sentences that failed', async () => {
    offscreen.mockReturnValue({ ok: true, status: 'available', translations: ['vi:one', null] });
    expect((await translate('one', 'two')).translations).toEqual(['vi:one', null]);
    answer();
    expect((await translate('one', 'two')).translations).toEqual(['vi:one', 'vi:two']);
  });

  it.each([
    ['downloadable', true],
    ['downloading', false],
    ['unavailable', false],
  ])('leaves the offscreen document closed when the pack is %s', async (status, canDownload) => {
    vi.stubGlobal('Translator', { availability: async () => status });
    expect(await translate('one')).toEqual({
      ok: true,
      translations: [null],
      canDownloadTranslator: canDownload,
    });
    expect(createDocument).not.toHaveBeenCalled();
  });

  it('translates when the service worker sees the pack', async () => {
    vi.stubGlobal('Translator', { availability: async () => 'available' });
    answer();
    expect((await translate('one')).translations).toEqual(['vi:one']);
  });

  it('asks the offscreen document when the service worker has no Translator', async () => {
    answer('downloadable');
    expect(await translate('one')).toMatchObject({ ok: true, canDownloadTranslator: true });
    expect(offscreen).toHaveBeenCalledOnce();
  });

  it('does not suggest a download when a ready translator fails', async () => {
    offscreen.mockReturnValue({ ok: true, status: 'available', translations: [null] });
    expect((await translate('one')).canDownloadTranslator).toBe(false);
  });
});

describe('saved words', () => {
  const save = (word: string) => send<SavedWordsResponse>({ type: 'SAVE_WORD', word });

  it('saves the base word, reports it on lookup and removes it', async () => {
    const res = await save('Mondays');
    expect(res.words).toMatchObject([{ word: 'Monday', pos: 'Danh từ', meaning: 'Thứ hai' }]);
    const lookup = await send<LookupWordResponse>({ type: 'LOOKUP_WORD', word: 'monday' });
    expect(lookup.saved).toBe(true);
    await send({ type: 'REMOVE_SAVED_WORD', word: 'Monday' });
    expect(savedWords()).toEqual([]);
  });

  it('keeps every word when several tabs save at once', async () => {
    await Promise.all([save('plan'), save('kicked off'), save('Monday')]);
    expect(savedWords().map((w) => w.word).sort()).toEqual(['Monday', 'kick off', 'plan']);
  });

  it('stores the source sentence and the review schedule, and keeps both on update', async () => {
    const source = { text: 'See you on Mondays.', term: 'Mondays' };
    await send({ type: 'SAVE_WORD', word: 'Mondays', source });
    const res = await send<SavedWordsResponse>({
      type: 'REVIEW_WORD',
      word: 'Monday',
      remembered: true,
    });
    expect(res.words).toMatchObject([{ word: 'Monday', source, review: { streak: 1 } }]);
    const before = savedWords()[0]!;
    savedWords()[0]!.meaning = 'Nghĩa cũ';
    onInstalled();
    await vi.waitFor(() => expect(savedWords()[0]?.meaning).toBe('Thứ hai'));
    expect(savedWords()).toEqual([{ ...before, meaning: 'Thứ hai' }]);
  });

  it('refuses unknown words', async () => {
    expect(await save('zzz')).toEqual({ ok: false });
    expect(savedWords()).toBeUndefined();
  });

  it('refreshes meanings after an update but keeps the date, order and unknown words', async () => {
    const old = (word: string, savedAt: number): SavedWord => ({
      word,
      pos: 'Cũ',
      meaning: 'Nghĩa cũ',
      savedAt,
    });
    storage[VOCABULARY_KEY] = [old('plan', 3), old('gone', 2), old('Monday', 1)];
    onInstalled();
    await vi.waitFor(() => expect(savedWords()[0]?.meaning).toBe('Kế hoạch'));
    expect(savedWords()).toEqual([
      { word: 'plan', pos: 'Danh từ', meaning: 'Kế hoạch', savedAt: 3 },
      old('gone', 2),
      { word: 'Monday', pos: 'Danh từ', meaning: 'Thứ hai', savedAt: 1 },
    ]);
  });

  describe('import', () => {
    const page = { url: 'chrome-extension://id/vocabulary.html' };
    const word = (name: string, extra: Partial<SavedWord> = {}): SavedWord => ({
      word: name,
      pos: 'Danh từ',
      meaning: 'nghĩa',
      savedAt: 1,
      ...extra,
    });

    it('adds the words of a file to the list', async () => {
      await save('plan');
      const words = [word('Monday'), word('plan', { meaning: 'từ file' })];
      const res = await send<SavedWordsResponse>({ type: 'IMPORT_SAVED_WORDS', words }, page);
      expect(res.words?.map((w) => [w.word, w.meaning])).toEqual([
        ['plan', 'Kế hoạch'],
        ['Monday', 'nghĩa'],
      ]);
      expect(savedWords()).toEqual(res.words);
    });

    it('refuses words sent from a web page', async () => {
      const message = { type: 'IMPORT_SAVED_WORDS', words: [word('Monday')] } as const;
      expect(await send(message as unknown as RuntimeMessage, { url: 'https://example.com/' })).toEqual({
        ok: false,
      });
      expect(savedWords()).toBeUndefined();
    });
  });
});

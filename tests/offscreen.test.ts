import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeMessage } from '../src/shared/types';

vi.mock('harper.js', () => ({ Dialect: {}, SuggestionKind: {}, LocalLinter: class {} }));
vi.mock('harper.js/slimBinary', () => ({ slimBinary: {} }));

type Listener = (message: RuntimeMessage, sender: unknown, reply: (res: unknown) => void) => boolean;
let listener: Listener;
const g = globalThis as Record<string, unknown>;

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    runtime: { onMessage: { addListener: (fn: Listener) => (listener = fn) } },
  });
  await import('../src/entrypoints/offscreen/main');
});

const send = (message: RuntimeMessage) =>
  new Promise<unknown>((resolve) => {
    listener(message, {}, resolve);
  });
const translate = (sentences: string[], client = 'page') =>
  send({ type: 'OFFSCREEN_TRANSLATE', sentences, client });

describe('OFFSCREEN_TRANSLATE', () => {
  /** Sentences being translated, each waiting to be finished by the test. */
  let running: { text: string; finish: () => void }[];
  let create: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    running = [];
    create = vi.fn(async () => ({
      translate: (text: string) =>
        new Promise<string>((resolve) => {
          running.push({ text, finish: () => resolve(`vi:${text}`) });
        }),
      destroy: vi.fn(),
    }));
    g.Translator = { availability: vi.fn().mockResolvedValue('available'), create };
  });
  afterEach(() => {
    delete g.Translator;
    delete g.LanguageModel;
  });

  const finish = async (text: string) => {
    await vi.waitFor(() => expect(running.map((r) => r.text)).toContain(text));
    running.find((r) => r.text === text)?.finish();
  };

  it('translates a batch with one translator', async () => {
    const reply = translate(['one', 'two']);
    await finish('one');
    await finish('two');
    expect(await reply).toEqual({
      ok: true,
      status: 'available',
      translations: ['vi:one', 'vi:two'],
    });
    expect(create).toHaveBeenCalledOnce();
  });

  it('drops the rest of a request once the same page asks for another word', async () => {
    const old = translate(['old 1', 'old 2']);
    await vi.waitFor(() => expect(running).toHaveLength(1));
    const next = translate(['new']);
    await finish('old 1');
    await finish('new');
    expect(await old).toMatchObject({ translations: ['vi:old 1', null] });
    expect(await next).toMatchObject({ translations: ['vi:new'] });
    expect(running.map((r) => r.text)).toEqual(['old 1', 'new']);
  });

  it('keeps the requests of other pages', async () => {
    const first = translate(['a 1', 'a 2'], 'tab A');
    const second = translate(['b'], 'tab B');
    await finish('a 1');
    await finish('a 2');
    await finish('b');
    expect(await first).toMatchObject({ translations: ['vi:a 1', 'vi:a 2'] });
    expect(await second).toMatchObject({ translations: ['vi:b'] });
  });

  it('does not wait for a slow Gemini Nano answer', async () => {
    g.LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({ prompt: () => new Promise(() => {}) }),
    };
    void send({ type: 'OFFSCREEN_AI_REWRITE', text: 'send me file', tone: 'formal' });
    const reply = translate(['one']);
    await finish('one');
    expect(await reply).toMatchObject({ translations: ['vi:one'] });
  });

  it('reports a missing pack without creating a translator', async () => {
    g.Translator = { availability: vi.fn().mockResolvedValue('downloadable'), create };
    expect(await translate(['one'])).toEqual({
      ok: true,
      status: 'downloadable',
      translations: [null],
    });
    expect(create).not.toHaveBeenCalled();
  });
});

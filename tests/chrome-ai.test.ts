import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadChromeAiModel,
  explainGrammarWithChromeAi,
  getChromeAiAvailability,
  rewriteWithChromeAi,
  translateAllToVietnamese,
  translateToVietnamese,
} from '../src/shared/chrome-ai';

describe('chrome-ai', () => {
  const g = globalThis as Record<string, unknown>;
  const origLanguageModel = g.LanguageModel;
  const origAi = g.ai;
  const origTranslator = g.Translator;

  afterEach(() => {
    if (origLanguageModel === undefined) delete g.LanguageModel;
    else g.LanguageModel = origLanguageModel;

    if (origTranslator === undefined) delete g.Translator;
    else g.Translator = origTranslator;

    if (origAi === undefined) delete g.ai;
    else g.ai = origAi;
  });

  it('returns unavailable when no LanguageModel API is present', async () => {
    delete g.LanguageModel;
    delete g.ai;
    expect(await getChromeAiAvailability()).toBe('unavailable');
  });

  it('passes expectedInputs and expectedOutputs to modern LanguageModel.availability and create', async () => {
    const destroy = vi.fn();
    const prompt = vi.fn().mockResolvedValue(
      JSON.stringify({ correction: '"a"', explanation: 'Use **a** before `test`.' }),
    );
    const availability = vi.fn().mockResolvedValue('available');
    const create = vi.fn().mockResolvedValue({ prompt, destroy });

    g.LanguageModel = { availability, create };

    const status = await getChromeAiAvailability();
    expect(status).toBe('available');
    expect(availability).toHaveBeenCalledWith({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });

    const explanation = await explainGrammarWithChromeAi({
      sentenceContext: 'This is an test.',
      problemText: 'an',
      suggestions: ['a'],
      englishHint: 'Incorrect indefinite article.',
    });

    // No Translator in this environment, so only the cleaned-up English is returned
    expect(explanation).toEqual({
      correction: 'a',
      en: 'Use a before "test".',
      vi: null,
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        initialPrompts: expect.any(Array),
      }),
    );
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('distinguishes an in-progress download from one not started', async () => {
    g.LanguageModel = { availability: vi.fn().mockResolvedValue('downloading') };
    expect(await getChromeAiAvailability()).toBe('downloading');
    g.LanguageModel = { availability: vi.fn().mockResolvedValue('downloadable') };
    expect(await getChromeAiAvailability()).toBe('downloadable');
  });

  it('starts the model download synchronously and reports progress', async () => {
    const destroy = vi.fn();
    const availability = vi.fn();
    const create = vi.fn(async (opts: { monitor: (m: EventTarget) => void }) => {
      const target = new EventTarget();
      opts.monitor(target);
      target.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.5 }));
      return { prompt: vi.fn(), destroy };
    });
    g.LanguageModel = { availability, create };

    const onProgress = vi.fn();
    const pending = downloadChromeAiModel(onProgress);
    // Awaiting anything first would lose the click's user activation
    expect(create).toHaveBeenCalledOnce();
    await pending;

    expect(onProgress).toHaveBeenCalledWith(0.5);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('surfaces the download error from Chrome', async () => {
    g.LanguageModel = { create: vi.fn().mockRejectedValue(new Error('not enough space')) };
    await expect(downloadChromeAiModel(() => {})).rejects.toThrow('not enough space');
  });

  describe('translateToVietnamese', () => {
    const stubTranslator = (
      translate: (text: string) => string,
      status = 'available',
    ) => {
      const create = vi.fn().mockResolvedValue({
        translate: vi.fn(async (text: string) => translate(text)),
        destroy: vi.fn(),
      });
      g.Translator = { availability: vi.fn().mockResolvedValue(status), create };
      return create;
    };

    it('keeps quoted English out of the translation and restores it', async () => {
      let sent = '';
      stubTranslator((text) => {
        sent = text;
        return 'Dùng “Q2”, không phải "Q1". Sau "Q3" cần "Q2".';
      });
      const result = await translateToVietnamese(
        'Not "go" but "goes". After "She" you need "goes".',
      );
      expect(sent).toBe('Not "Q1" but "Q2". After "Q3" you need "Q2".');
      expect(result).toBe('Dùng "goes", không phải "go". Sau "She" cần "goes".');
    });

    it('rejects a translation that lost a placeholder', async () => {
      stubTranslator(() => 'Dùng "Q1".');
      expect(await translateToVietnamese('Use "a", not "an".')).toBeNull();
    });

    it('uses one translator for a whole batch and skips the failures', async () => {
      const create = stubTranslator((text) => {
        if (text === 'bad') throw new Error('failed');
        return `vi:${text}`;
      });
      expect(await translateAllToVietnamese(['one', 'bad', 'two'])).toEqual({
        status: 'available',
        translations: ['vi:one', null, 'vi:two'],
      });
      expect(create).toHaveBeenCalledOnce();
      const session = await create.mock.results[0]?.value;
      expect(session.destroy).toHaveBeenCalledOnce();
    });

    it('does not create a translator before the pack is downloaded', async () => {
      const create = stubTranslator((text) => text, 'downloadable');
      expect(await translateToVietnamese('Use "a".')).toBeNull();
      expect(create).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['everybody', 'everybody'],
    ['everybody,', 'everybody'],
    ['Hello everybody, this is my calendar', null],
    ['verybody', null],
    ['', null],
  ])('turns the model correction %j into %j', async (correction, expected) => {
    g.LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({
        prompt: vi
          .fn()
          .mockResolvedValue(JSON.stringify({ correction, explanation: 'Typo.' })),
      }),
    };
    const result = await explainGrammarWithChromeAi({
      sentenceContext: 'hello verybody, this is my calendar',
      problemText: 'verybody',
      suggestions: ['very body'],
      englishHint: '',
    });
    expect(result).toEqual({ correction: expected, en: 'Typo.', vi: null });
  });

  it.each([
    ['Could you send me the file?', 'Could you send me the file?'],
    ['"Could you send\nme the file?"', 'Could you send me the file?'],
    ['  ', null],
  ])('cleans the rewrite %j', async (rewritten, expected) => {
    const prompt = vi.fn().mockResolvedValue(JSON.stringify({ rewritten }));
    g.LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({ prompt }),
    };
    const result = await rewriteWithChromeAi({ text: 'send me file', tone: 'formal' });
    expect(result?.text ?? null).toBe(expected);
    expect(prompt.mock.calls[0]?.[0]).toContain('formal and professional');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadChromeAiModel,
  explainGrammarWithChromeAi,
  getChromeAiAvailability,
} from '../src/shared/chrome-ai';

describe('chrome-ai', () => {
  const g = globalThis as Record<string, unknown>;
  const origLanguageModel = g.LanguageModel;
  const origAi = g.ai;

  afterEach(() => {
    if (origLanguageModel === undefined) delete g.LanguageModel;
    else g.LanguageModel = origLanguageModel;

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
    const prompt = vi.fn().mockResolvedValue('Giải thích ngắn gọn.');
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

    expect(explanation).toBe('Giải thích ngắn gọn.');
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
});

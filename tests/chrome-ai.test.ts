import { afterEach, describe, expect, it, vi } from 'vitest';
import {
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
});

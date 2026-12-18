/**
 * Optional local AI integration via Chrome Built-in AI (Gemini Nano / Prompt API).
 * Gracefully degrades to 'unavailable' on browsers where Built-in AI is not enabled.
 */

export type ChromeAiAvailability = 'available' | 'downloadable' | 'unavailable';

interface LanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy?: () => void;
}

interface LanguageModelStatic {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  create?: (options?: Record<string, unknown>) => Promise<LanguageModelSession>;
}

const SYSTEM_PROMPT =
  'Bạn là trợ lý dạy ngữ pháp tiếng Anh. Giải thích ngắn gọn, dễ hiểu bằng tiếng Việt (tối đa 2-3 câu) vì sao đoạn được đánh dấu bị sai và cách sửa đúng.';

// Chrome's LanguageModel API requires explicit expectedInputs/expectedOutputs
// with a supported language code ([de, en, es, fr, ja]); 'vi' is not yet listed.
const LANGUAGE_MODEL_OPTIONS = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

function getLanguageModelApi(): {
  api: LanguageModelStatic;
  isModern: boolean;
} | null {
  const g = globalThis as unknown as {
    LanguageModel?: LanguageModelStatic;
    ai?: { languageModel?: LanguageModelStatic };
  };
  if (g.LanguageModel) return { api: g.LanguageModel, isModern: true };
  if (g.ai?.languageModel) return { api: g.ai.languageModel, isModern: false };
  return null;
}

export async function getChromeAiAvailability(): Promise<ChromeAiAvailability> {
  const found = getLanguageModelApi();
  if (!found?.api.availability) return 'unavailable';

  try {
    const status = await found.api.availability(
      found.isModern ? LANGUAGE_MODEL_OPTIONS : undefined,
    );
    if (status === 'available' || status === 'readily') return 'available';
    if (status === 'downloadable' || status === 'downloading' || status === 'after-download') {
      return 'downloadable';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function explainGrammarWithChromeAi(params: {
  sentenceContext: string;
  problemText: string;
  suggestions: string[];
  englishHint: string;
}): Promise<string | null> {
  const found = getLanguageModelApi();
  if (!found?.api.create) return null;

  const avail = await getChromeAiAvailability();
  if (avail !== 'available') return null;

  let session: LanguageModelSession | null = null;
  try {
    session = await found.api.create(
      found.isModern
        ? {
            ...LANGUAGE_MODEL_OPTIONS,
            initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
          }
        : {
            systemPrompt: SYSTEM_PROMPT,
          },
    );

    const suggestionList =
      params.suggestions.length > 0 ? params.suggestions.join(', ') : '(không có)';
    const prompt = [
      `Câu gốc: "${params.sentenceContext}"`,
      `Đoạn lỗi: "${params.problemText}"`,
      `Gợi ý sửa: ${suggestionList}`,
      `Ghi chú kỹ thuật: ${params.englishHint}`,
      'Hãy giải thích ngắn gọn bằng tiếng Việt lý do lỗi và cách sửa đúng.',
    ].join('\n');

    const response = await session.prompt(prompt);
    return response.trim() || null;
  } catch {
    return null;
  } finally {
    session?.destroy?.();
  }
}

import { Dialect, LocalLinter, SuggestionKind, type Lint } from 'harper.js';
import { slimBinary } from 'harper.js/slimBinary';
import {
  explainGrammarWithChromeAi,
  getChromeAiAvailability,
  rewriteWithChromeAi,
  translateAllToVietnamese,
  type TranslationBatch,
} from '../../shared/chrome-ai';
import type {
  DialectKey,
  GrammarIssue,
  IssueSuggestion,
  RuntimeMessage,
} from '../../shared/types';
import { isOneEditApart } from '../../shared/edit-distance';
import { explainInVietnamese } from '../../shared/vi-explainer';

let linter: LocalLinter | null = null;
let currentDialect: DialectKey = 'american';
let currentDictSignature = '';
let currentIgnoredSignature = '';
let initPromise: Promise<LocalLinter> | null = null;
let lastInitError: string | undefined;

// Sequential mutex so concurrent lint/ping calls never interleave clearWords/setDialect
let taskQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = taskQueue.then(fn, fn);
  taskQueue = run.catch(() => {});
  return run;
}

// Separate queue for on-device AI so Gemini Nano sessions never overlap
let aiQueue: Promise<unknown> = Promise.resolve();
let latestRewriteSeq = 0;

function enqueueAi<T>(fn: () => Promise<T>): Promise<T> {
  const run = aiQueue.then(fn, fn);
  aiQueue = run.catch(() => {});
  return run;
}

// Translations do not need Gemini Nano, so they never wait behind a slow AI answer
let translateQueue: Promise<unknown> = Promise.resolve();
const latestTranslateSeq = new Map<string, number>();
let translateSeq = 0;

/** Each page only shows its latest word, so a new request drops what is left of its old one. */
function translateFor(client: string, sentences: string[]): Promise<TranslationBatch> {
  const seq = ++translateSeq;
  latestTranslateSeq.set(client, seq);
  const isStale = () => latestTranslateSeq.get(client) !== seq;
  const run = translateQueue
    .then(() => translateAllToVietnamese(sentences, isStale))
    .finally(() => {
      if (!isStale()) latestTranslateSeq.delete(client);
    });
  translateQueue = run.catch(() => {});
  return run;
}

function toHarperDialect(dialect: DialectKey): Dialect {
  switch (dialect) {
    case 'british':
      return Dialect.British;
    case 'australian':
      return Dialect.Australian;
    case 'canadian':
      return Dialect.Canadian;
    case 'indian':
      return Dialect.Indian;
    case 'american':
    default:
      return Dialect.American;
  }
}

async function getLinter(dialect: DialectKey): Promise<LocalLinter> {
  if (!linter) {
    if (!initPromise) {
      initPromise = (async () => {
        try {
          const instance = new LocalLinter({
            binary: slimBinary,
            dialect: toHarperDialect(dialect),
          });
          await instance.setup();
          linter = instance;
          currentDialect = dialect;
          lastInitError = undefined;
          return instance;
        } catch (err) {
          lastInitError = err instanceof Error ? err.message : String(err);
          throw err;
        } finally {
          initPromise = null;
        }
      })();
    }
    await initPromise;
  }

  if (linter && currentDialect !== dialect) {
    await linter.setDialect(toHarperDialect(dialect));
    currentDialect = dialect;
    currentDictSignature = '';
    currentIgnoredSignature = '';
  }

  if (!linter) {
    throw new Error(lastInitError ?? 'Failed to initialize Harper linter');
  }

  return linter;
}

async function syncLinterState(
  instance: LocalLinter,
  userDictionary: string[],
  ignoredHashes: string[],
): Promise<void> {
  const dictSig = userDictionary.join('\u0000');
  if (dictSig !== currentDictSignature) {
    await instance.clearWords();
    if (userDictionary.length > 0) {
      await instance.importWords(userDictionary);
    }
    currentDictSignature = dictSig;
  }

  const ignoredSig = ignoredHashes.join('\u0000');
  if (ignoredSig !== currentIgnoredSignature) {
    await instance.clearIgnoredLints();
    for (const hash of ignoredHashes) {
      try {
        await instance.ignoreLintHash(BigInt(hash));
      } catch {
        // Ignore malformed persisted hashes
      }
    }
    currentIgnoredSignature = ignoredSig;
  }
}

function mapSuggestion(
  kind: SuggestionKind,
  replacementText: string,
  problemText: string,
): IssueSuggestion {
  if (kind === SuggestionKind.Remove) {
    return {
      kind: 'remove',
      replacementText: '',
      label: `Xóa "${problemText}"`,
    };
  }
  if (kind === SuggestionKind.InsertAfter) {
    return {
      kind: 'insert_after',
      replacementText,
      label: `${problemText}${replacementText}`,
    };
  }
  return {
    kind: 'replace',
    replacementText,
    label: replacementText,
  };
}

interface SpellingFix {
  replacement: string;
  messageEn: string;
}

/**
 * Harper's dedup keeps "verybody -> very body" and drops the better "everybody".
 * Recover the spelling fix when Harper has exactly one candidate, one edit away;
 * otherwise splitting the word ("nextweek -> next week") is the more likely fix.
 */
async function findHiddenSpellingFixes(
  instance: LocalLinter,
  text: string,
  lints: Array<Lint | undefined>,
): Promise<Map<string, SpellingFix>> {
  const fixes = new Map<string, SpellingFix>();
  const hasGluedWord = lints.some(
    (lint) => lint?.lint_kind() === 'Typo' && !/\s/.test(lint.get_problem_text()),
  );
  if (!hasGluedWord) return fixes;

  const all: Array<Lint | undefined> = await instance.lint(text, {
    language: 'plaintext',
    dedup: false,
  });
  try {
    for (let i = 0; i < all.length; i++) {
      const lint = all[i];
      if (!lint) continue;
      try {
        if (lint.lint_kind() === 'Spelling') {
          const span = lint.span();
          const suggestions = lint.suggestions();
          try {
            const replacement = suggestions[0]?.get_replacement_text();
            if (
              suggestions.length === 1 &&
              replacement &&
              isOneEditApart(lint.get_problem_text(), replacement)
            ) {
              fixes.set(`${span.start}:${span.end}`, {
                replacement,
                messageEn: lint.message(),
              });
            }
          } finally {
            for (const sug of suggestions) sug.free();
            span.free();
          }
        }
      } finally {
        lint.free();
        all[i] = undefined;
      }
    }
  } finally {
    for (let i = 0; i < all.length; i++) {
      const remaining = all[i];
      if (remaining) {
        try {
          remaining.free();
        } catch {
          // Ignore cleanup errors
        }
        all[i] = undefined;
      }
    }
  }
  return fixes;
}

async function lintText(
  text: string,
  dialect: DialectKey,
  userDictionary: string[],
  ignoredHashes: string[],
): Promise<{ issues: GrammarIssue[]; durationMs: number }> {
  const t0 = performance.now();
  const instance = await getLinter(dialect);
  await syncLinterState(instance, userDictionary, ignoredHashes);

  const lints: Array<Lint | undefined> = await instance.lint(text, {
    language: 'plaintext',
    dedup: true,
  });

  const issues: GrammarIssue[] = [];
  const ignoredSet = new Set(ignoredHashes);

  try {
    const spellingFixes = await findHiddenSpellingFixes(instance, text, lints);

    for (let i = 0; i < lints.length; i++) {
      const lint = lints[i];
      if (!lint) continue;

      const span = lint.span();
      const rawSuggestions = lint.suggestions();

      try {
        const start = span.start;
        const end = span.end;
        const length = end - start;
        if (start < 0 || length <= 0 || end > text.length) {
          continue;
        }

        const contextHash = (await instance.contextHash(text, lint)).toString();
        if (ignoredSet.has(contextHash)) {
          continue;
        }

        const problemText = lint.get_problem_text();
        const spellingFix =
          lint.lint_kind() === 'Typo' ? spellingFixes.get(`${start}:${end}`) : undefined;
        const lintKind = spellingFix ? 'Spelling' : lint.lint_kind();
        const messageEn = spellingFix?.messageEn ?? lint.message();

        const suggestions: IssueSuggestion[] = [];
        const seenReplacements = new Set<string>();
        if (spellingFix) {
          const mapped = mapSuggestion(
            SuggestionKind.Replace,
            spellingFix.replacement,
            problemText,
          );
          suggestions.push(mapped);
          seenReplacements.add(`${mapped.kind}:${mapped.replacementText}`);
        }
        for (const sug of rawSuggestions) {
          if (suggestions.length >= 5) break;
          const mapped = mapSuggestion(
            sug.kind(),
            sug.get_replacement_text(),
            problemText,
          );
          const key = `${mapped.kind}:${mapped.replacementText}`;
          if (!seenReplacements.has(key)) {
            suggestions.push(mapped);
            seenReplacements.add(key);
          }
        }

        const vi = explainInVietnamese(lintKind, messageEn, problemText, suggestions);

        issues.push({
          id: `${start}:${end}:${lintKind}:${i}`,
          offset: start,
          length,
          problemText,
          category: vi.category,
          lintKind,
          categoryLabelVi: vi.categoryLabelVi,
          messageEn,
          messageVi: vi.messageVi,
          suggestions,
          contextHash,
        });
      } finally {
        for (const sug of rawSuggestions) {
          sug.free();
        }
        span.free();
        lint.free();
        lints[i] = undefined;
      }
    }
  } finally {
    // Free any remaining unvisited lints if an unexpected error occurred mid-loop
    for (let i = 0; i < lints.length; i++) {
      const remaining = lints[i];
      if (remaining) {
        try {
          remaining.free();
        } catch {
          // Ignore cleanup errors
        }
        lints[i] = undefined;
      }
    }
  }

  return {
    issues,
    durationMs: Math.round(performance.now() - t0),
  };
}

chrome.runtime.onMessage.addListener(
  (message: RuntimeMessage, _sender, sendResponse) => {
    if (message.type === 'OFFSCREEN_PING') {
      const targetDialect = message.dialect ?? currentDialect;
      const harperPromise = enqueue(() => getLinter(targetDialect));
      const aiPromise = getChromeAiAvailability();

      harperPromise
        .then(async () => {
          const chromeAiStatus = await aiPromise;
          sendResponse({ ok: true, harperReady: true, chromeAiStatus });
        })
        .catch(async (err) => {
          const chromeAiStatus = await aiPromise;
          sendResponse({
            ok: false,
            harperReady: false,
            chromeAiStatus,
            error: lastInitError ?? (err instanceof Error ? err.message : String(err)),
          });
        });
      return true;
    }

    if (message.type === 'OFFSCREEN_LINT') {
      enqueue(() =>
        lintText(
          message.text,
          message.dialect,
          message.userDictionary,
          message.ignoredHashes,
        ),
      )
        .then((res) => {
          sendResponse({ ok: true, ...res });
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            issues: [],
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return true;
    }

    if (message.type === 'OFFSCREEN_AI_REWRITE') {
      const seq = ++latestRewriteSeq;
      enqueueAi(async () => {
        if (seq !== latestRewriteSeq) return null;
        return rewriteWithChromeAi({ text: message.text, tone: message.tone });
      })
        .then((rewrite) => sendResponse({ ok: Boolean(rewrite), rewrite }))
        .catch(() => sendResponse({ ok: false, rewrite: null }));
      return true;
    }

    if (message.type === 'OFFSCREEN_TRANSLATE') {
      translateFor(message.client, message.sentences)
        .then((batch) => sendResponse({ ok: true, ...batch }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (message.type === 'OFFSCREEN_AI_EXPLAIN') {
      enqueueAi(() =>
        explainGrammarWithChromeAi({
          sentenceContext: message.sentenceContext,
          problemText: message.problemText,
          suggestions: message.suggestions,
          englishHint: message.englishHint,
        }),
      )
        .then((explanation) => {
          sendResponse({ ok: Boolean(explanation), explanation });
        })
        .catch(() => {
          sendResponse({ ok: false, explanation: null });
        });
      return true;
    }

    return false;
  },
);

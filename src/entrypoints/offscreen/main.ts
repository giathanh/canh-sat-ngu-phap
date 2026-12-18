import { Dialect, LocalLinter, SuggestionKind } from 'harper.js';
import { slimBinary } from 'harper.js/slimBinary';
import type {
  DialectKey,
  GrammarIssue,
  IssueSuggestion,
  RuntimeMessage,
} from '../../shared/types';
import { explainInVietnamese } from '../../shared/vi-explainer';

let linter: LocalLinter | null = null;
let currentDialect: DialectKey = 'american';
let currentDictSignature = '';
let currentIgnoredSignature = '';
let initPromise: Promise<LocalLinter> | null = null;
let lastInitError: string | undefined;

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
  if (linter) {
    if (currentDialect !== dialect) {
      await linter.setDialect(toHarperDialect(dialect));
      currentDialect = dialect;
      currentDictSignature = '';
      currentIgnoredSignature = '';
    }
    return linter;
  }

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
        initPromise = null;
        throw err;
      }
    })();
  }

  return initPromise;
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

async function lintText(
  text: string,
  dialect: DialectKey,
  userDictionary: string[],
  ignoredHashes: string[],
): Promise<{ issues: GrammarIssue[]; durationMs: number }> {
  const t0 = performance.now();
  const instance = await getLinter(dialect);
  await syncLinterState(instance, userDictionary, ignoredHashes);

  const lints = await instance.lint(text, {
    language: 'plaintext',
    dedup: true,
  });

  const issues: GrammarIssue[] = [];
  const ignoredSet = new Set(ignoredHashes);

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
      const lintKind = lint.lint_kind();
      const messageEn = lint.message();

      const suggestions: IssueSuggestion[] = [];
      for (const sug of rawSuggestions.slice(0, 5)) {
        suggestions.push(
          mapSuggestion(sug.kind(), sug.get_replacement_text(), problemText),
        );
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
      getLinter(currentDialect)
        .then(() => {
          sendResponse({ ok: true, harperReady: true });
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            harperReady: false,
            error: lastInitError ?? (err instanceof Error ? err.message : String(err)),
          });
        });
      return true;
    }

    if (message.type === 'OFFSCREEN_LINT') {
      lintText(
        message.text,
        message.dialect,
        message.userDictionary,
        message.ignoredHashes,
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

    return false;
  },
);

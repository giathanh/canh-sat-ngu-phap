import { LruCache } from '../shared/cache';
import {
  getChromeAiAvailability,
  getTranslatorAvailability,
  hasTranslatorApi,
  type AiExplanation,
  type TranslationBatch,
} from '../shared/chrome-ai';
import { lookupWord, type DictionaryShard } from '../shared/dictionary';
import {
  findCheckableSentences,
  keepEnglishIssues,
  type TextRange,
} from '../shared/language';
import {
  DEFAULT_SETTINGS,
  LOOKUP_COMMAND,
  type CheckTextResponse,
  type EngineStatus,
  type ExtensionSettings,
  type GrammarIssue,
  type LookupWordResponse,
  type RuntimeMessage,
  type TranslateSentencesResponse,
} from '../shared/types';
import { recordReview } from '../shared/review';
import { parseSourceSentence } from '../shared/source-sentence';
import {
  addSavedWord,
  isWordSaved,
  parseSavedWords,
  removeSavedWord,
  toSavedWord,
  VOCABULARY_KEY,
  type SavedWord,
} from '../shared/vocabulary';
import { mergeSavedWords, sanitizeImportedWords } from '../shared/vocabulary-backup';

const SETTINGS_KEY = 'gc_settings';
const OFFSCREEN_PATH = '/offscreen.html';
const lintCache = new LruCache<string, GrammarIssue[]>(400);
const aiExplainCache = new LruCache<string, AiExplanation>(100);
const translationCache = new LruCache<string, string>(300);
// Up to ~2 MB of JSON each, so only a few letters stay in memory
const dictionaryShards = new LruCache<string, Promise<DictionaryShard>>(4);

let creatingOffscreen: Promise<void> | null = null;
let settingsQueue: Promise<unknown> = Promise.resolve();

function mutateSettings(
  updater: (current: ExtensionSettings) => ExtensionSettings,
  options: { broadcast?: boolean } = {},
): Promise<ExtensionSettings> {
  const run = settingsQueue.then(async () => {
    const current = await getSettings();
    const next = updater(current);
    return saveSettings(next, options);
  });
  settingsQueue = run.catch(() => {});
  return run;
}

async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const raw = stored[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    disabledDomains: Array.isArray(raw?.disabledDomains) ? raw.disabledDomains : [],
    userDictionary: Array.isArray(raw?.userDictionary) ? raw.userDictionary : [],
    ignoredHashes: Array.isArray(raw?.ignoredHashes) ? raw.ignoredHashes : [],
  };
}

async function saveSettings(
  next: ExtensionSettings,
  options: { broadcast?: boolean } = {},
): Promise<ExtensionSettings> {
  const { broadcast = true } = options;
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  lintCache.clear();

  if (broadcast) {
    // Notify active tabs so content scripts react immediately
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        if (tab.id !== undefined) {
          chrome.tabs
            .sendMessage(tab.id, { type: 'SETTINGS_UPDATED', settings: next })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore tab query errors
    }
  }

  return next;
}

function loadDictionaryShard(letter: string): Promise<DictionaryShard> {
  const cached = dictionaryShards.get(letter);
  if (cached) return cached;
  const shard = fetch(chrome.runtime.getURL(`/dict/${letter}.json`)).then((res) => {
    if (!res.ok) throw new Error(`Dictionary ${letter}: HTTP ${res.status}`);
    return res.json() as Promise<DictionaryShard>;
  });
  dictionaryShards.set(letter, shard);
  shard.catch(() => dictionaryShards.delete(letter));
  return shard;
}

let vocabularyQueue: Promise<unknown> = Promise.resolve();

async function getSavedWords(): Promise<SavedWord[]> {
  const stored = await chrome.storage.local.get(VOCABULARY_KEY);
  return parseSavedWords(stored[VOCABULARY_KEY]);
}

/** Queued so that saving from two tabs at once cannot lose a word. */
function mutateSavedWords(
  updater: (current: SavedWord[]) => SavedWord[],
): Promise<SavedWord[]> {
  const run = vocabularyQueue.then(async () => {
    const next = updater(await getSavedWords());
    await chrome.storage.local.set({ [VOCABULARY_KEY]: next });
    return next;
  });
  vocabularyQueue = run.catch(() => {});
  return run;
}

/** Saved words keep a copy of their first meaning; the dictionary may have changed with an update. */
async function refreshSavedWords(): Promise<void> {
  const refreshed = new Map<string, SavedWord>();
  // Alphabetical, so each dictionary file is loaded once
  const words = (await getSavedWords()).map((item) => item.word).sort();
  for (const word of words) {
    const result = await lookupWord(word, loadDictionaryShard);
    if (result?.entry.word === word) refreshed.set(word, toSavedWord(result.entry, 0));
  }
  if (refreshed.size === 0) return;
  await mutateSavedWords((current) =>
    current.map((item) => ({ ...item, ...refreshed.get(item.word), savedAt: item.savedAt })),
  );
}

async function handleLookupWord(word: string): Promise<LookupWordResponse> {
  const [result, savedWords] = await Promise.all([
    lookupWord(word, loadDictionaryShard),
    getSavedWords(),
  ]);
  return {
    ok: true,
    result,
    saved: result !== null && isWordSaved(savedWords, result.entry.word),
  };
}

async function handleSaveWord(word: string, source: unknown): Promise<SavedWord[]> {
  const result = await lookupWord(word, loadDictionaryShard);
  if (!result) throw new Error(`Unknown word: ${word}`);
  return mutateSavedWords((current) =>
    addSavedWord(current, toSavedWord(result.entry, Date.now(), parseSourceSentence(source))),
  );
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_PATH);

  if (typeof chrome.runtime.getContexts === 'function') {
    const existing = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [offscreenUrl],
    });
    if (existing.length > 0) return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      reasons: [chrome.offscreen.Reason.DOM_PARSER],
      justification: 'Run offline Harper WASM grammar linter without page CSP conflicts.',
    })
    .catch((err) => {
      // Ignore if already created concurrently
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('Only a single offscreen document')) {
        throw err;
      }
    })
    .finally(() => {
      creatingOffscreen = null;
    });

  await creatingOffscreen;
}

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  const baseUrl = chrome.runtime.getURL('');
  return Boolean(sender.url && sender.url.startsWith(baseUrl));
}

async function sendToOffscreen<T>(message: RuntimeMessage): Promise<T> {
  await ensureOffscreenDocument();
  try {
    return (await chrome.runtime.sendMessage(message)) as T;
  } catch (err) {
    // Retry once in case Chrome closed the offscreen document between getContexts and sendMessage
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('Receiving end does not exist') && !msg.includes('message port closed')) {
      throw err;
    }
    await ensureOffscreenDocument();
    return (await chrome.runtime.sendMessage(message)) as T;
  }
}

async function handleTranslate(
  sentences: string[],
  client: string,
): Promise<TranslateSentencesResponse> {
  const found = new Map<string, string>();
  for (const sentence of sentences) {
    const cached = translationCache.get(sentence);
    if (cached !== undefined) found.set(sentence, cached);
  }
  const missing = sentences.filter((sentence) => !found.has(sentence));

  // Reading pages without the pack must not start the offscreen document for nothing
  let status = hasTranslatorApi() ? await getTranslatorAvailability() : null;
  if (missing.length > 0 && (status === 'available' || status === null)) {
    const batch = await sendToOffscreen<({ ok: boolean } & Partial<TranslationBatch>) | undefined>({
      type: 'OFFSCREEN_TRANSLATE',
      sentences: missing,
      client,
    });
    if (!batch?.ok) return { ok: false };
    batch.translations?.forEach((vi, i) => {
      const en = missing[i];
      if (!vi || en === undefined) return;
      translationCache.set(en, vi);
      found.set(en, vi);
    });
    status = batch.status ?? status;
  }

  return {
    ok: true,
    translations: sentences.map((sentence) => found.get(sentence) ?? null),
    canDownloadTranslator: status === 'downloadable',
  };
}

function maskNonCheckableText(text: string, checkable: TextRange[]): string {
  if (checkable.length === 0) return '';
  let result = '';
  let cursor = 0;
  for (const range of checkable) {
    if (range.start > cursor) {
      result += text.slice(cursor, range.start).replace(/[^\n]/g, ' ');
    }
    result += text.slice(range.start, range.end);
    cursor = range.end;
  }
  if (cursor < text.length) {
    result += text.slice(cursor).replace(/[^\n]/g, ' ');
  }
  return result;
}

function makeCacheKey(text: string, settings: ExtensionSettings): string {
  return `${settings.dialect}\u0001${text}`;
}

async function handleCheckText(
  text: string,
  hostname?: string,
): Promise<CheckTextResponse> {
  const settings = await getSettings();

  if (!settings.enabled) {
    return { ok: true, disabled: true, issues: [] };
  }
  if (hostname && settings.disabledDomains.includes(hostname)) {
    return { ok: true, disabled: true, issues: [] };
  }

  const trimmed = text.trim();
  if (trimmed.length < 3 || trimmed.length > 25000) {
    return { ok: true, issues: [] };
  }

  const cacheKey = makeCacheKey(text, settings);
  const cached = lintCache.get(cacheKey);
  if (cached) {
    return { ok: true, issues: cached, durationMs: 0 };
  }

  const checkable = findCheckableSentences(text);
  if (checkable.length === 0) {
    return { ok: true, skipped: true, issues: [] };
  }

  const lintInput = maskNonCheckableText(text, checkable);
  const response = await sendToOffscreen<{
    ok: boolean;
    issues: GrammarIssue[];
    durationMs?: number;
    error?: string;
  }>({
    type: 'OFFSCREEN_LINT',
    text: lintInput,
    dialect: settings.dialect,
    userDictionary: settings.userDictionary,
    ignoredHashes: settings.ignoredHashes,
  } satisfies RuntimeMessage);

  if (response?.ok) {
    const issues = keepEnglishIssues(response.issues, checkable);
    lintCache.set(cacheKey, issues);
    return {
      ok: true,
      issues,
      durationMs: response.durationMs,
    };
  }

  return {
    ok: false,
    issues: [],
    error: response?.error ?? 'Offscreen lint failed',
  };
}

async function getEngineStatus(): Promise<EngineStatus> {
  let harperReady = false;
  let harperError: string | undefined;
  let chromeAiStatus: EngineStatus['chromeAiStatus'] = 'unavailable';

  try {
    const settings = await getSettings();
    await ensureOffscreenDocument();
    const ping = (await chrome.runtime.sendMessage({
      type: 'OFFSCREEN_PING',
      dialect: settings.dialect,
    } satisfies RuntimeMessage)) as {
      ok: boolean;
      harperReady?: boolean;
      chromeAiStatus?: EngineStatus['chromeAiStatus'];
      error?: string;
    };
    harperReady = Boolean(ping?.harperReady);
    harperError = ping?.error;
    chromeAiStatus = ping?.chromeAiStatus ?? (await getChromeAiAvailability());
  } catch (err) {
    harperError = err instanceof Error ? err.message : String(err);
    chromeAiStatus = await getChromeAiAvailability();
  }

  return { harperReady, harperError, chromeAiStatus };
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    refreshSavedWords().catch(() => {});
  });

  chrome.commands.onCommand.addListener((command, tab) => {
    if (command !== LOOKUP_COMMAND || tab?.id === undefined) return;
    chrome.tabs
      .sendMessage(tab.id, { type: 'LOOKUP_SELECTION' } satisfies RuntimeMessage)
      // Pages like chrome:// have no content script
      .catch(() => {});
  });

  chrome.runtime.onMessage.addListener(
    (message: RuntimeMessage, sender, sendResponse) => {
      // Messages meant for the offscreen document must not be handled here
      if (
        message.type === 'OFFSCREEN_LINT' ||
        message.type === 'OFFSCREEN_PING' ||
        message.type === 'OFFSCREEN_AI_EXPLAIN' ||
        message.type === 'OFFSCREEN_AI_REWRITE' ||
        message.type === 'OFFSCREEN_TRANSLATE'
      ) {
        return false;
      }

      if (message.type === 'EXPLAIN_WITH_AI') {
        const aiKey = [
          message.sentenceContext,
          message.problemText,
          message.suggestions.join('\u0000'),
          message.englishHint,
        ].join('\u0001');
        const cached = aiExplainCache.get(aiKey);
        if (cached) {
          sendResponse({ ok: true, explanation: cached });
          return false;
        }
        sendToOffscreen<{ ok?: boolean; explanation?: AiExplanation | null }>({
          type: 'OFFSCREEN_AI_EXPLAIN',
          sentenceContext: message.sentenceContext,
          problemText: message.problemText,
          suggestions: message.suggestions,
          englishHint: message.englishHint,
        } satisfies RuntimeMessage)
          .then((res) => {
            if (res?.explanation && res.explanation.vi !== null) {
              aiExplainCache.set(aiKey, res.explanation);
            }
            sendResponse(res);
          })
          .catch(() => sendResponse({ ok: false, explanation: null }));
        return true;
      }

      if (message.type === 'REWRITE_WITH_AI') {
        sendToOffscreen({
          type: 'OFFSCREEN_AI_REWRITE',
          text: message.text,
          tone: message.tone,
        } satisfies RuntimeMessage)
          .then(sendResponse)
          .catch(() => sendResponse({ ok: false, rewrite: null }));
        return true;
      }

      if (message.type === 'LOOKUP_WORD') {
        handleLookupWord(message.word)
          .then(sendResponse)
          .catch(() => sendResponse({ ok: false } satisfies LookupWordResponse));
        return true;
      }

      if (message.type === 'TRANSLATE_SENTENCES') {
        handleTranslate(message.sentences, sender.documentId ?? sender.url ?? '')
          .then(sendResponse)
          .catch(() => sendResponse({ ok: false } satisfies TranslateSentencesResponse));
        return true;
      }

      if (
        message.type === 'GET_SAVED_WORDS' ||
        message.type === 'SAVE_WORD' ||
        message.type === 'REVIEW_WORD' ||
        message.type === 'REMOVE_SAVED_WORD'
      ) {
        const words =
          message.type === 'GET_SAVED_WORDS'
            ? getSavedWords()
            : message.type === 'SAVE_WORD'
              ? handleSaveWord(message.word, message.source)
              : message.type === 'REVIEW_WORD'
                ? mutateSavedWords((current) =>
                    recordReview(current, message.word, message.remembered, Date.now()),
                  )
                : mutateSavedWords((current) => removeSavedWord(current, message.word));
        words
          .then((saved) => sendResponse({ ok: true, words: saved }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      if (message.type === 'IMPORT_SAVED_WORDS') {
        if (!isExtensionPageSender(sender)) {
          sendResponse({ ok: false });
          return false;
        }
        const imported = sanitizeImportedWords(message.words);
        mutateSavedWords((current) => mergeSavedWords(current, imported))
          .then((words) => sendResponse({ ok: true, words }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      if (message.type === 'CHECK_TEXT') {
        handleCheckText(message.text, message.hostname)
          .then(sendResponse)
          .catch((err) => {
            sendResponse({
              ok: false,
              issues: [],
              error: err instanceof Error ? err.message : String(err),
            } satisfies CheckTextResponse);
          });
        return true;
      }

      if (message.type === 'GET_SETTINGS') {
        getSettings()
          .then((settings) => sendResponse({ ok: true, settings }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      if (message.type === 'UPDATE_SETTINGS') {
        if (!isExtensionPageSender(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized sender' });
          return false;
        }
        mutateSettings((current) => ({ ...current, ...message.patch }))
          .then((settings) => sendResponse({ ok: true, settings }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      if (message.type === 'ADD_DICTIONARY_WORD') {
        const clean = message.word.trim();
        if (!clean) {
          sendResponse({ ok: false });
          return false;
        }
        mutateSettings((current) => {
          const set = new Set(current.userDictionary);
          set.add(clean);
          return {
            ...current,
            userDictionary: Array.from(set),
          };
        })
          .then((settings) => sendResponse({ ok: true, settings }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      if (message.type === 'REMOVE_DICTIONARY_WORD') {
        if (!isExtensionPageSender(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized sender' });
          return false;
        }
        mutateSettings((current) => ({
          ...current,
          userDictionary: current.userDictionary.filter(
            (w) => w !== message.word,
          ),
        }))
          .then((settings) => sendResponse({ ok: true, settings }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      if (message.type === 'IGNORE_ISSUE') {
        mutateSettings(
          (current) => {
            const set = new Set(current.ignoredHashes);
            set.add(message.contextHash);
            return {
              ...current,
              ignoredHashes: Array.from(set).slice(-500),
            };
          },
          { broadcast: false },
        )
          .then((settings) => sendResponse({ ok: true, settings }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      if (message.type === 'GET_ENGINE_STATUS') {
        getEngineStatus()
          .then((status) => sendResponse({ ok: true, status }))
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }

      return false;
    },
  );
});

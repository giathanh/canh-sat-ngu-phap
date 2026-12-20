import { LruCache } from '../shared/cache';
import { getChromeAiAvailability, type AiExplanation } from '../shared/chrome-ai';
import {
  findCheckableSentences,
  keepEnglishIssues,
  type TextRange,
} from '../shared/language';
import {
  DEFAULT_SETTINGS,
  type CheckTextResponse,
  type EngineStatus,
  type ExtensionSettings,
  type GrammarIssue,
  type RuntimeMessage,
} from '../shared/types';

const SETTINGS_KEY = 'gc_settings';
const OFFSCREEN_PATH = '/offscreen.html';
const lintCache = new LruCache<string, GrammarIssue[]>(400);
const aiExplainCache = new LruCache<string, AiExplanation>(100);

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
  chrome.runtime.onMessage.addListener(
    (message: RuntimeMessage, sender, sendResponse) => {
      // Messages meant for the offscreen document must not be handled here
      if (
        message.type === 'OFFSCREEN_LINT' ||
        message.type === 'OFFSCREEN_PING' ||
        message.type === 'OFFSCREEN_AI_EXPLAIN' ||
        message.type === 'OFFSCREEN_AI_REWRITE'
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

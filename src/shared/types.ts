import type { ChromeAiAvailability, RewriteTone } from './chrome-ai';
import type { DictionaryResult } from './dictionary';
import type { SourceSentence } from './source-sentence';
import type { SavedWord } from './vocabulary';

export type IssueCategory = 'spelling' | 'grammar' | 'punctuation' | 'style';

export type DialectKey =
  | 'american'
  | 'british'
  | 'australian'
  | 'canadian'
  | 'indian';

export interface IssueSuggestion {
  kind: 'replace' | 'remove' | 'insert_after';
  /** Raw replacement text from Harper (empty string for remove). */
  replacementText: string;
  /** Display label on the suggestion button. */
  label: string;
}

export interface GrammarIssue {
  id: string;
  /** Start UTF-16 code-unit offset in the extracted plain text. */
  offset: number;
  /** Length in UTF-16 code units in the extracted plain text. */
  length: number;
  /** Original substring from source text. */
  problemText: string;
  category: IssueCategory;
  lintKind: string;
  /** Vietnamese label for the issue category. */
  categoryLabelVi: string;
  /** Original English message from Harper. */
  messageEn: string;
  /** Vietnamese explanation generated offline. */
  messageVi: string;
  suggestions: IssueSuggestion[];
  /** Optional context hash from Harper for persistent ignore. */
  contextHash?: string;
}

export interface ExtensionSettings {
  enabled: boolean;
  disabledDomains: string[];
  dialect: DialectKey;
  vietnameseExplanation: boolean;
  /** Let the keyboard shortcut show the dictionary card for the word selected on a page. */
  lookupOnSelect: boolean;
  userDictionary: string[];
  ignoredHashes: string[];
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  disabledDomains: [],
  dialect: 'american',
  vietnameseExplanation: true,
  lookupOnSelect: true,
  userDictionary: [],
  ignoredHashes: [],
};

/** Name of the manifest command whose shortcut looks up the selected word. */
export const LOOKUP_COMMAND = 'lookup-selection';

export interface EngineStatus {
  harperReady: boolean;
  harperError?: string;
  chromeAiStatus: ChromeAiAvailability;
}

export type RuntimeMessage =
  | {
      type: 'CHECK_TEXT';
      text: string;
      hostname?: string;
    }
  | {
      type: 'OFFSCREEN_LINT';
      text: string;
      dialect: DialectKey;
      userDictionary: string[];
      ignoredHashes: string[];
    }
  | {
      type: 'OFFSCREEN_PING';
      dialect?: DialectKey;
    }
  | {
      type: 'OFFSCREEN_AI_EXPLAIN';
      sentenceContext: string;
      problemText: string;
      suggestions: string[];
      englishHint: string;
    }
  | {
      type: 'EXPLAIN_WITH_AI';
      sentenceContext: string;
      problemText: string;
      suggestions: string[];
      englishHint: string;
    }
  | {
      type: 'REWRITE_WITH_AI';
      text: string;
      tone: RewriteTone;
    }
  | {
      type: 'OFFSCREEN_AI_REWRITE';
      text: string;
      tone: RewriteTone;
    }
  | {
      type: 'LOOKUP_WORD';
      word: string;
    }
  | {
      /** Sent to the page when the user presses the lookup shortcut. */
      type: 'LOOKUP_SELECTION';
    }
  | {
      type: 'TRANSLATE_SENTENCES';
      sentences: string[];
    }
  | {
      type: 'OFFSCREEN_TRANSLATE';
      sentences: string[];
      /** The page asking; its new request replaces the one still running. */
      client: string;
    }
  | {
      type: 'GET_SAVED_WORDS';
    }
  | {
      type: 'SAVE_WORD';
      word: string;
      source?: SourceSentence;
    }
  | {
      /** Answer to a flashcard. */
      type: 'REVIEW_WORD';
      word: string;
      remembered: boolean;
    }
  | {
      /** Words read from an exported file; only accepted from the extension's own pages. */
      type: 'IMPORT_SAVED_WORDS';
      words: SavedWord[];
    }
  | {
      type: 'REMOVE_SAVED_WORD';
      word: string;
    }
  | {
      type: 'ADD_DICTIONARY_WORD';
      word: string;
    }
  | {
      type: 'REMOVE_DICTIONARY_WORD';
      word: string;
    }
  | {
      type: 'IGNORE_ISSUE';
      contextHash: string;
    }
  | {
      type: 'GET_SETTINGS';
    }
  | {
      type: 'UPDATE_SETTINGS';
      patch: Partial<ExtensionSettings>;
    }
  | {
      type: 'GET_ENGINE_STATUS';
    }
  | {
      type: 'SETTINGS_UPDATED';
      settings: ExtensionSettings;
    };

export interface CheckTextResponse {
  ok: boolean;
  disabled?: boolean;
  skipped?: boolean;
  issues: GrammarIssue[];
  durationMs?: number;
  error?: string;
}

export interface LookupWordResponse {
  ok: boolean;
  /** null when the dictionary does not have the word. */
  result?: DictionaryResult | null;
  saved?: boolean;
}

export interface SavedWordsResponse {
  ok: boolean;
  words?: SavedWord[];
}

export interface TranslateSentencesResponse {
  ok: boolean;
  /** Same order as the request; null when a sentence could not be translated. */
  translations?: (string | null)[];
  /** The popup has a button to download the missing translation pack. */
  canDownloadTranslator?: boolean;
}

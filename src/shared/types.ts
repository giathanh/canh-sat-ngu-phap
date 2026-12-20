import type { ChromeAiAvailability, RewriteTone } from './chrome-ai';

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
  userDictionary: string[];
  ignoredHashes: string[];
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  disabledDomains: [],
  dialect: 'american',
  vietnameseExplanation: true,
  userDictionary: [],
  ignoredHashes: [],
};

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

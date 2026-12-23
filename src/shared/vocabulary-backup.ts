import { parseSavedWords, sortSavedWords, type SavedWord } from './vocabulary';

const BACKUP_APP = 'canh-sat-ngu-phap';
/** Raise only when an older extension could no longer read the file correctly. */
const BACKUP_VERSION = 1;

/** chrome.storage.local holds about 10 MB, so a larger file could not be saved anyway. */
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

export type BackupError = 'invalid' | 'newer-version';

export type BackupResult = { ok: true; words: SavedWord[] } | { ok: false; error: BackupError };

export function createBackup(words: SavedWord[], now: number): string {
  return JSON.stringify(
    {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date(now).toISOString(),
      words,
    },
    null,
    2,
  );
}

/** "tu-vung-canh-sat-ngu-phap-2026-12-23.json", with the user's local date. */
export function getBackupFileName(now: number): string {
  const date = new Date(now);
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  return `tu-vung-canh-sat-ngu-phap-${day}.json`;
}

/** Checks words from outside the extension: known fields only, no blank or repeated word. */
export function sanitizeImportedWords(raw: unknown): SavedWord[] {
  const byWord = new Map<string, SavedWord>();
  for (const { word: rawWord, ipa, pos, meaning, savedAt, source, review } of parseSavedWords(raw)) {
    const word = rawWord.trim();
    if (!word || byWord.has(word) || !Number.isFinite(savedAt)) continue;
    byWord.set(word, {
      word,
      ...(typeof ipa === 'string' && { ipa }),
      pos,
      meaning,
      savedAt,
      ...(source && { source }),
      ...(review && { review }),
    });
  }
  return [...byWord.values()];
}

export function parseBackup(text: string): BackupResult {
  let data: { app?: unknown; version?: unknown; words?: unknown } | null;
  try {
    // Editors on Windows may add a byte order mark, which JSON.parse rejects
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'invalid' };
  }
  if (data?.app !== BACKUP_APP || typeof data.version !== 'number' || !Array.isArray(data.words)) {
    return { ok: false, error: 'invalid' };
  }
  if (data.version > BACKUP_VERSION) return { ok: false, error: 'newer-version' };

  const words = sanitizeImportedWords(data.words);
  // An empty list is a valid backup, but a list with nothing readable is a damaged file
  if (data.words.length > 0 && words.length === 0) return { ok: false, error: 'invalid' };
  return { ok: true, words };
}

/**
 * Adds the imported words without losing anything: a word saved in both places keeps its current
 * data and only takes the sentence or review schedule it does not have yet.
 */
export function mergeSavedWords(current: SavedWord[], imported: SavedWord[]): SavedWord[] {
  const merged = new Map(imported.map((item) => [item.word, item]));
  for (const item of current) {
    const { source, review } = merged.get(item.word) ?? {};
    merged.set(item.word, { ...(source && { source }), ...(review && { review }), ...item });
  }
  // The stored list is newest first; the popup shows its first words as the latest
  return sortSavedWords([...merged.values()], 'newest');
}

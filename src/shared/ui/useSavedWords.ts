import { useCallback, useEffect, useState } from 'react';
import type { RuntimeMessage, SavedWordsResponse } from '../types';
import { VOCABULARY_KEY, type SavedWord } from '../vocabulary';

/** The saved word list, kept in sync with words saved or removed elsewhere. */
export function useSavedWords() {
  /** null while loading. */
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Resolves to false, after showing the failure, when the list could not be read or changed. */
  const send = useCallback(async (message: RuntimeMessage, failure: string): Promise<boolean> => {
    try {
      const res = (await chrome.runtime.sendMessage(message)) as SavedWordsResponse | undefined;
      if (res?.ok && res.words) {
        setWords(res.words);
        setError(null);
        return true;
      }
      setError(failure);
    } catch {
      setError('Không thể kết nối tới extension.');
    }
    return false;
  }, []);

  useEffect(() => {
    const load = () =>
      void send({ type: 'GET_SAVED_WORDS' }, 'Không đọc được danh sách từ đã lưu.');
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === 'local' && changes[VOCABULARY_KEY]) load();
    };
    // A tab left open overnight has new words due the next day
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') load();
    };
    load();
    chrome.storage.onChanged.addListener(onChanged);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      chrome.storage.onChanged.removeListener(onChanged);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [send]);

  const removeWord = useCallback(
    (word: string) => send({ type: 'REMOVE_SAVED_WORD', word }, 'Không thể xóa từ đã lưu.'),
    [send],
  );

  const reviewWord = useCallback(
    (word: string, remembered: boolean) =>
      send(
        { type: 'REVIEW_WORD', word, remembered },
        'Không lưu được kết quả ôn. Hãy thử lại.',
      ),
    [send],
  );

  const importWords = useCallback(
    (imported: SavedWord[]) =>
      send(
        { type: 'IMPORT_SAVED_WORDS', words: imported },
        'Không lưu được các từ trong file. Hãy thử lại.',
      ),
    [send],
  );

  return { words, error, removeWord, reviewWord, importWords };
}

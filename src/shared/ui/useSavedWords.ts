import { useCallback, useEffect, useState } from 'react';
import type { RuntimeMessage, SavedWordsResponse } from '../types';
import { VOCABULARY_KEY, type SavedWord } from '../vocabulary';

/** The saved word list, kept in sync with words saved or removed elsewhere. */
export function useSavedWords() {
  /** null while loading. */
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(async (message: RuntimeMessage, failure: string) => {
    try {
      const res = (await chrome.runtime.sendMessage(message)) as SavedWordsResponse | undefined;
      if (res?.ok && res.words) {
        setWords(res.words);
        setError(null);
      } else {
        setError(failure);
      }
    } catch {
      setError('Không thể kết nối tới extension.');
    }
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
    load();
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [send]);

  const removeWord = useCallback(
    (word: string) => send({ type: 'REMOVE_SAVED_WORD', word }, 'Không thể xóa từ đã lưu.'),
    [send],
  );

  return { words, error, removeWord };
}

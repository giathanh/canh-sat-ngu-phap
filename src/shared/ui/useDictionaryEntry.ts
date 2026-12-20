import { useEffect, useState } from 'react';
import type { DictionaryResult } from '../dictionary';
import type { LookupWordResponse, RuntimeMessage } from '../types';

/** Looks up a word in the bundled dictionary. Pass null to look up nothing. */
export function useDictionaryEntry(word: string | null) {
  const [state, setState] = useState<{
    word: string | null;
    result: DictionaryResult | null;
    failed: boolean;
  }>({ word: null, result: null, failed: false });

  useEffect(() => {
    if (word === null) return;
    let cancelled = false;
    const finish = (result: DictionaryResult | null) => {
      if (!cancelled) setState({ word, result, failed: result === null });
    };
    chrome.runtime
      .sendMessage({ type: 'LOOKUP_WORD', word } satisfies RuntimeMessage)
      .then((res: LookupWordResponse | undefined) => finish(res?.result ?? null))
      .catch(() => finish(null));
    return () => {
      cancelled = true;
    };
  }, [word]);

  // Never show the previous word's entry under a new one
  const isCurrent = state.word === word;
  return { result: isCurrent ? state.result : null, failed: isCurrent && state.failed };
}

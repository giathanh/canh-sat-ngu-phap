import React from 'react';
import { useDictionaryEntry } from '../../shared/ui/useDictionaryEntry';
import { WordDetails } from '../../shared/ui/WordDetails';

/** The dictionary entry of a saved word. */
export function WordEntry({ word, hideTitle }: { word: string; hideTitle?: boolean }) {
  const { result, failed } = useDictionaryEntry(word);
  if (failed) return <p className="text-sm text-rose-700">Không mở được từ này. Hãy thử lại.</p>;
  return result && <WordDetails key={word} result={result} hideTitle={hideTitle} />;
}

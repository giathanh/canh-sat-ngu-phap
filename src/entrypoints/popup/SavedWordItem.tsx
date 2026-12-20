import React from 'react';
import { useDictionaryEntry } from '../../shared/ui/useDictionaryEntry';
import { WordDetails } from '../../shared/ui/WordDetails';
import type { SavedWord } from '../../shared/vocabulary';

interface SavedWordItemProps {
  item: SavedWord;
  isOpen: boolean;
  onToggle: () => void;
  onRemove: () => void;
}

/** One saved word that expands to its full dictionary entry. */
export const SavedWordItem: React.FC<SavedWordItemProps> = ({
  item,
  isOpen,
  onToggle,
  onRemove,
}) => {
  const { result, failed } = useDictionaryEntry(isOpen ? item.word : null);

  return (
    <li className="py-1.5">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex-1 min-w-0 text-left cursor-pointer"
        >
          <span className="text-xs font-semibold text-slate-900" lang="en">
            {item.word}
          </span>
          {!isOpen && item.ipa && (
            <span className="text-[11px] text-slate-500"> /{item.ipa}/</span>
          )}
          {!isOpen && (
            <span className="block truncate text-[11px] text-slate-600">
              {item.pos}: {item.meaning}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Xóa ${item.word}`}
          title="Xóa khỏi danh sách"
          className="shrink-0 px-1 text-slate-400 hover:text-rose-600 cursor-pointer"
        >
          ×
        </button>
      </div>
      {isOpen && result && (
        <div className="pt-2">
          <WordDetails result={result} hideTitle />
        </div>
      )}
      {isOpen && failed && (
        <p className="pt-1 text-xs text-rose-600">Không mở được từ này. Hãy thử lại.</p>
      )}
    </li>
  );
};

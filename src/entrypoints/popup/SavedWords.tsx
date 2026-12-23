import React, { useState } from 'react';
import { getDueWords } from '../../shared/review';
import { useSavedWords } from '../../shared/ui/useSavedWords';
import { REVIEW_HASH } from '../../shared/vocabulary';
import { SavedWordItem } from './SavedWordItem';

/** The popup is small, so it lists only the latest words; the full list has its own page. */
const RECENT_COUNT = 5;

async function openVocabularyPage(hash = '') {
  const pageUrl = chrome.runtime.getURL('/vocabulary.html');
  const url = pageUrl + hash;
  const tabs = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.TAB],
  });
  const existing = tabs.find((tab) => tab.documentUrl?.split('#')[0] === pageUrl);
  if (existing) {
    const { url: currentUrl } = await chrome.tabs.get(existing.tabId);
    // Setting the same address would reload the page and lose the search or the round
    await chrome.tabs.update(existing.tabId, currentUrl === url ? { active: true } : { active: true, url });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
  window.close();
}

export function SavedWords() {
  const { words, error, removeWord } = useSavedWords();
  const [show, setShow] = useState(false);
  const [openWord, setOpenWord] = useState<string | null>(null);
  const count = words?.length ?? 0;
  const dueCount = getDueWords(words ?? [], Date.now()).length;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-expanded={show}
        className="w-full flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer"
      >
        <span>Từ vựng đã lưu ({count})</span>
        <span className="text-slate-400">{show ? '▲' : '▼'}</span>
      </button>

      {error && <p className="text-[11px] text-rose-600">{error}</p>}

      {show && words && count === 0 && (
        <div className="space-y-1.5 text-[11px] text-slate-500">
          <p>
            Chưa có từ nào. Hãy bôi đen một từ tiếng Anh trên trang web, nhấn phím tắt tra từ rồi bấm “Lưu từ”.
          </p>
          <button
            type="button"
            onClick={() => void openVocabularyPage()}
            className="font-medium text-emerald-700 hover:underline cursor-pointer"
          >
            Nhập từ file đã xuất
          </button>
        </div>
      )}

      {show && words && count > 0 && (
        <>
          {count > RECENT_COUNT && (
            <p className="text-[11px] text-slate-500">{RECENT_COUNT} từ lưu gần đây nhất</p>
          )}
          <ul className="divide-y divide-slate-100">
            {words.slice(0, RECENT_COUNT).map((item) => (
              <SavedWordItem
                key={item.word}
                item={item}
                isOpen={openWord === item.word}
                onToggle={() => setOpenWord(openWord === item.word ? null : item.word)}
                onRemove={() => void removeWord(item.word)}
              />
            ))}
          </ul>
        </>
      )}

      {dueCount > 0 && (
        <button
          type="button"
          onClick={() => void openVocabularyPage(REVIEW_HASH)}
          className="w-full px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
        >
          Ôn {dueCount} từ bằng flashcard
        </button>
      )}

      {count > 0 && (
        <button
          type="button"
          onClick={() => void openVocabularyPage()}
          className="w-full px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
        >
          Xem tất cả ở trang riêng
        </button>
      )}
    </div>
  );
}

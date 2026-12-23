import React, { useEffect, useRef, useState } from 'react';
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { isPhrase, type DictionaryResult } from '../../../shared/dictionary';
import type { SourceSentence } from '../../../shared/source-sentence';
import type { RuntimeMessage, SavedWordsResponse } from '../../../shared/types';
import { WordDetails } from '../../../shared/ui/WordDetails';

interface WordCardProps {
  word: string;
  /** Sentence around the word, saved along with it. */
  source?: SourceSentence;
  /** null when the dictionary does not have the word. */
  result: DictionaryResult | null;
  /** On-device machine translation of a phrase the dictionary does not have. */
  translation: string | null;
  /** The popup offers the translation pack that could translate this phrase. */
  canDownloadTranslator: boolean;
  initiallySaved: boolean;
  anchorRect: DOMRect;
  onClose: () => void;
}

export const WordCard: React.FC<WordCardProps> = ({
  word,
  source,
  result,
  translation,
  canDownloadTranslator,
  initiallySaved,
  anchorRect,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: anchorRect.left, y: anchorRect.bottom + 8 });
  const [saved, setSaved] = useState(initiallySaved);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;
    const reposition = () => {
      computePosition({ getBoundingClientRect: () => anchorRect }, cardEl, {
        strategy: 'fixed',
        placement: 'bottom-start',
        middleware: [offset(8), flip(), shift({ padding: 12, crossAxis: true })],
      }).then(({ x, y }) => setPos({ x, y }));
    };
    // Also runs once on observe, then whenever "more senses" or a translation changes the height
    const observer = new ResizeObserver(reposition);
    observer.observe(cardEl);
    return () => observer.disconnect();
  }, [anchorRect]);

  const toggleSaved = async () => {
    if (!result) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const { word: baseWord } = result.entry;
      const message: RuntimeMessage = saved
        ? { type: 'REMOVE_SAVED_WORD', word: baseWord }
        : { type: 'SAVE_WORD', word: baseWord, source };
      const res = (await chrome.runtime.sendMessage(message)) as SavedWordsResponse | undefined;
      if (res?.ok) setSaved(!saved);
      else setSaveFailed(true);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const kind = isPhrase(word) ? 'cụm từ' : 'từ';

  return (
    <div
      ref={cardRef}
      className="gc-card"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      role="dialog"
      aria-label={`Nghĩa của ${kind} ${word}`}
      // Keeps the page's selection while the card is used
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="gc-card-header">
        <span className="gc-cat-pill">
          <img
            src={chrome.runtime.getURL('/icons/icon-48.png')}
            alt=""
            className="gc-mascot-avatar"
          />
          Tra từ
        </span>
        <button type="button" className="gc-close-btn" aria-label="Đóng" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="gc-card-body gc-word-body">
        {result ? (
          <WordDetails result={result} />
        ) : translation ? (
          <div className="gc-word">
            <p className="gc-word-title" lang="en">
              {word}
            </p>
            <p className="gc-explanation-vi">{translation}</p>
            <p className="gc-word-note">Chrome dịch tự động trên máy, có thể chưa chuẩn.</p>
          </div>
        ) : (
          <>
            <p className="gc-explanation-vi">
              Từ điển chưa có {kind} “<span lang="en">{word}</span>”.
            </p>
            {canDownloadTranslator && (
              <p className="gc-word-note">
                Tải gói dịch Anh → Việt trong popup của extension để dịch được các cụm từ này.
              </p>
            )}
          </>
        )}
      </div>

      {result && (
        <div className="gc-card-footer">
          <button
            type="button"
            className={saved ? 'gc-ghost-btn' : 'gc-sug-btn'}
            disabled={saving}
            onClick={toggleSaved}
          >
            {saved ? '★ Đã lưu (bấm để bỏ)' : '☆ Lưu từ'}
          </button>
          <span className="gc-explanation-en" role="status">
            {saveFailed ? 'Không lưu được. Hãy thử lại.' : saved ? 'Ôn lại bằng flashcard trong popup' : ''}
          </span>
        </div>
      )}
    </div>
  );
};

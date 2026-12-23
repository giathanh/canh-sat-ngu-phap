import React, { useEffect, useRef, useState } from 'react';
import pandaUrl from '../../assets/panda.webp';
import { getDueWords, nextIntervalDays, REVIEW_ROUND_SIZE } from '../../shared/review';
import { SourceSentenceQuote } from '../../shared/ui/SourceSentenceQuote';
import type { SavedWord } from '../../shared/vocabulary';
import { WordEntry } from './WordEntry';

interface ReviewSessionProps {
  words: SavedWord[];
  /** Resolves to false when the answer could not be stored. */
  onAnswer: (word: string, remembered: boolean) => Promise<boolean>;
  onExit: () => void;
}

interface Round {
  /** Words still to answer; a forgotten word goes back to the end. */
  queue: string[];
  done: number;
  forgotten: Set<string>;
}

const startRound = (words: SavedWord[]): Round => ({
  queue: getDueWords(words, Date.now())
    .slice(0, REVIEW_ROUND_SIZE)
    .map((item) => item.word),
  done: 0,
  forgotten: new Set(),
});

/** One round of flashcards over the words that are due. */
export function ReviewSession({ words, onAnswer, onExit }: ReviewSessionProps) {
  const [round, setRound] = useState(() => startRound(words));
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const answerRef = useRef<HTMLDivElement | null>(null);

  // Words may be removed in another tab during the round
  const saved = new Map(words.map((item) => [item.word, item]));
  const queue = round.queue.filter((word) => saved.has(word));
  const current = saved.get(queue[0] ?? '');

  useEffect(() => {
    if (revealed) answerRef.current?.focus();
  }, [revealed]);

  const answer = async (remembered: boolean) => {
    if (!current || saving) return;
    const { word } = current;
    setSaving(true);
    const ok = await onAnswer(word, remembered);
    setSaving(false);
    if (!ok) return;
    setRevealed(false);
    setRound(({ queue: before, done, forgotten }) => {
      const rest = before.filter((item) => item !== word);
      return remembered
        ? { queue: rest, done: done + 1, forgotten }
        : { queue: [...rest, word], done, forgotten: new Set(forgotten).add(word) };
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !current) return;
      if (!revealed && e.key === ' ') {
        // A focused button already reacts to Space
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && (e.key === '1' || e.key === '2')) {
        void answer(e.key === '2');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!current) {
    const remaining = getDueWords(words, Date.now()).length;
    const { done, forgotten } = round;
    return (
      <div className="empty">
        <img src={pandaUrl} alt="" width={180} height={181} />
        <div className="empty-card" role="status">
          <h2>{done > 0 ? 'Xong lượt ôn' : 'Chưa có từ nào đến hạn'}</h2>
          <p>
            {done === 0
              ? 'Các từ đã lưu sẽ quay lại đúng ngày cần ôn.'
              : forgotten.size === 0
                ? `Bạn nhớ cả ${done} từ.`
                : `Bạn đã ôn ${done} từ, trong đó ${forgotten.size} từ phải xem lại và sẽ quay lại vào ngày mai.`}
          </p>
          <div className="review-actions">
            {remaining > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setRound(startRound(words))}
              >
                Ôn tiếp {Math.min(remaining, REVIEW_ROUND_SIZE)} từ
              </button>
            )}
            <button type="button" className="btn" onClick={onExit}>
              Về danh sách
            </button>
          </div>
        </div>
      </div>
    );
  }

  const total = round.done + queue.length;
  return (
    <section className="review" aria-label="Ôn từ bằng flashcard">
      <div className="review-progress">
        <progress value={round.done} max={total} aria-label="Tiến độ lượt ôn" />
        <span>
          {round.done}/{total}
        </span>
      </div>

      <article className="review-card" key={current.word}>
        <h2 className="review-word" lang="en">
          {current.word}
        </h2>
        {current.source && <SourceSentenceQuote sentence={current.source} />}
        {revealed && (
          <div className="review-answer" ref={answerRef} tabIndex={-1} aria-label="Nghĩa của từ">
            <WordEntry word={current.word} hideTitle />
          </div>
        )}
      </article>

      <div className="review-actions">
        {revealed ? (
          <>
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => void answer(false)}
            >
              Chưa nhớ <kbd>1</kbd>
              <small>Gặp lại cuối lượt</small>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void answer(true)}
            >
              Đã nhớ <kbd>2</kbd>
              <small>Ôn lại sau {nextIntervalDays(current.review)} ngày</small>
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => setRevealed(true)}>
            Xem nghĩa <kbd>Space</kbd>
          </button>
        )}
      </div>
    </section>
  );
}

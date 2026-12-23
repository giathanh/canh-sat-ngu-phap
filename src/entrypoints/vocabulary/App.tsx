import React, { useEffect, useMemo, useRef, useState } from 'react';
import pandaUrl from '../../assets/panda.webp';
import { getDueWords } from '../../shared/review';
import { SourceSentenceQuote } from '../../shared/ui/SourceSentenceQuote';
import { useSavedWords } from '../../shared/ui/useSavedWords';
import {
  filterSavedWords,
  groupSavedWords,
  REVIEW_HASH,
  sortSavedWords,
  type SavedWordOrder,
} from '../../shared/vocabulary';
import { BackupControls } from './BackupControls';
import { BambooForest } from './BambooForest';
import { BambooIndex } from './BambooIndex';
import { ReviewSession } from './ReviewSession';
import { WordEntry } from './WordEntry';

/** From this width the entry opens beside the list instead of under its word. */
const WIDE_QUERY = '(min-width: 900px)';

function useIsWide(): boolean {
  const [isWide, setIsWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const onChange = () => setIsWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return isWide;
}

const groupId = (label: string) => `group-${label}`;

/** The address keeps the mode, so the popup can open a review directly. */
function useReviewMode(): [boolean, (isReviewing: boolean) => void] {
  const [isReviewing, setIsReviewing] = useState(() => location.hash === REVIEW_HASH);
  useEffect(() => {
    const onHashChange = () => setIsReviewing(location.hash === REVIEW_HASH);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const change = (next: boolean) => {
    history.replaceState(null, '', next ? REVIEW_HASH : location.pathname);
    setIsReviewing(next);
  };
  return [isReviewing, change];
}

export default function App() {
  const { words, error, removeWord, reviewWord, importWords } = useSavedWords();
  const [isReviewing, setIsReviewing] = useReviewMode();
  const isWide = useIsWide();
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<SavedWordOrder>('alphabetical');
  const [selected, setSelected] = useState<string | null>(null);
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const visible = useMemo(
    () => sortSavedWords(filterSavedWords(words ?? [], query), order),
    [words, query, order],
  );
  const groups = useMemo(() => groupSavedWords(visible, order), [visible, order]);
  const letters = useMemo(() => new Set(groups.map((g) => g.label)), [groups]);

  // Beside the list there is always an entry to show; inline, only the one the user opened
  const isSelectedVisible = visible.some((item) => item.word === selected);
  const openWord = isSelectedVisible ? selected : isWide ? (visible[0]?.word ?? null) : null;
  const openSource = words?.find((item) => item.word === openWord)?.source;
  const dueCount = getDueWords(words ?? [], Date.now()).length;
  const showIndex = isWide && order === 'alphabetical' && visible.length > 0;

  useEffect(() => {
    if (!showIndex || !listRef.current) return;
    // A letter is current while its group crosses a line near the top of the list
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((entry) => entry.isIntersecting);
        if (current) setActiveLetter((current.target as HTMLElement).dataset.label ?? null);
      },
      { root: listRef.current, rootMargin: '-12px 0px -85% 0px' },
    );
    for (const section of listRef.current.querySelectorAll('section')) observer.observe(section);
    return () => observer.disconnect();
  }, [groups, showIndex]);

  const handleRemove = (word: string) => {
    // Move on to the neighbour instead of jumping back to the top of the list
    if (word === openWord && isWide) {
      const index = visible.findIndex((item) => item.word === word);
      setSelected((visible[index + 1] ?? visible[index - 1])?.word ?? null);
    }
    void removeWord(word);
  };

  const countText =
    words === null
      ? 'Đang tải...'
      : words.length === 0
        ? ''
        : query.trim()
          ? `${visible.length} trên ${words.length} từ khớp`
          : `${words.length} từ bạn đã lưu khi đọc`;

  if (isReviewing && words && words.length > 0) {
    return (
      <>
        <BambooForest />
        <main className="page page-review">
          <header className="page-header">
            <h1>Ôn từ đã lưu</h1>
            <button type="button" className="link" onClick={() => setIsReviewing(false)}>
              ← Về danh sách
            </button>
          </header>
          {error && (
            <p className="page-error" role="alert">
              {error}
            </p>
          )}
          <ReviewSession
            words={words}
            onAnswer={reviewWord}
            onExit={() => setIsReviewing(false)}
          />
        </main>
      </>
    );
  }

  return (
    <>
      <BambooForest />
      <main className="page">
        <header className="page-header">
          <h1>Từ vựng đã lưu</h1>
          <p role="status">{countText}</p>
          {words && <BackupControls words={words} onImport={importWords} />}
        </header>

        {error && <p className="page-error">{error}</p>}

        {words?.length === 0 && (
          <div className="empty">
            <img src={pandaUrl} alt="" width={180} height={181} />
            <div className="empty-card">
              <h2>Rừng trúc còn trống</h2>
              <p>Bôi đen một từ tiếng Anh trên trang web bất kỳ, nhấn phím tắt tra từ rồi bấm “Lưu từ”.</p>
              <p>Đã từng xuất từ vựng ra file? Bấm “Nhập từ file” ở trên để lấy lại.</p>
            </div>
          </div>
        )}

        {words && words.length > 0 && (
          <>
            <div className="toolbar">
              {!isWide && (
                <img className="toolbar-panda" src={pandaUrl} alt="" width={104} height={105} />
              )}
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Tìm trong từ đã lưu"
                placeholder="Tìm từ tiếng Anh hoặc nghĩa tiếng Việt"
              />
              <select
                value={order}
                onChange={(e) => setOrder(e.target.value as SavedWordOrder)}
                aria-label="Sắp xếp"
              >
                <option value="alphabetical">A → Z</option>
                <option value="newest">Mới lưu nhất</option>
              </select>
              <button
                type="button"
                className="btn btn-primary"
                disabled={dueCount === 0}
                title={dueCount === 0 ? 'Hôm nay không còn từ nào đến hạn ôn' : undefined}
                onClick={() => setIsReviewing(true)}
              >
                {dueCount === 0 ? 'Đã ôn hết' : `Ôn ${dueCount} từ`}
              </button>
            </div>

            {visible.length === 0 ? (
              <div className="empty">
                {isWide && <img src={pandaUrl} alt="" width={180} height={181} />}
                <div className="empty-card">
                  <h2>Không có từ nào khớp</h2>
                  <p>Thử từ khác hoặc xóa “{query.trim()}” khỏi ô tìm kiếm.</p>
                </div>
              </div>
            ) : (
              <div className={`columns ${showIndex ? 'columns-indexed' : ''}`}>
                {showIndex && (
                  <BambooIndex
                    available={letters}
                    active={activeLetter}
                    onSelect={(letter) => {
                      document.getElementById(groupId(letter))?.scrollIntoView();
                      setActiveLetter(letter);
                    }}
                  />
                )}

                <div className="word-list" ref={listRef}>
                  {groups.map((group) => (
                    <section key={group.label} id={groupId(group.label)} data-label={group.label}>
                      <h2>{group.label}</h2>
                      <ul>
                        {group.words.map((item) => {
                          const isOpen = item.word === openWord;
                          return (
                            <li key={item.word} className={isOpen ? 'word is-open' : 'word'}>
                              <div className="word-row">
                                <button
                                  type="button"
                                  className="word-open"
                                  aria-expanded={isWide ? undefined : isOpen}
                                  aria-current={isWide && isOpen ? 'true' : undefined}
                                  onClick={() =>
                                    setSelected(!isWide && isOpen ? null : item.word)
                                  }
                                >
                                  <span className="word-name" lang="en">
                                    {item.word}
                                  </span>
                                  {item.ipa && <span className="word-ipa">/{item.ipa}/</span>}
                                  <span className="word-meaning">{item.meaning}</span>
                                </button>
                                <button
                                  type="button"
                                  className="word-remove"
                                  aria-label={`Xóa ${item.word}`}
                                  title="Xóa khỏi danh sách"
                                  onClick={() => handleRemove(item.word)}
                                >
                                  ×
                                </button>
                              </div>
                              {!isWide && isOpen && (
                                <div className="word-inline">
                                  {item.source && <SourceSentenceQuote sentence={item.source} />}
                                  <WordEntry word={item.word} hideTitle />
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>

                {isWide && (
                  <aside className="entry" aria-label="Nghĩa của từ đang chọn">
                    <img className="entry-panda" src={pandaUrl} alt="" width={168} height={169} />
                    <div className="entry-card">
                      {openWord && <WordEntry word={openWord} />}
                      {openSource && (
                        <div className="entry-source">
                          <p>Câu bạn đã gặp</p>
                          <SourceSentenceQuote sentence={openSource} />
                        </div>
                      )}
                    </div>
                  </aside>
                )}
              </div>
            )}
          </>
        )}

        <footer>
          Dữ liệu từ điển: Wiktionary tiếng Việt (CC BY-SA 4.0), Tatoeba (CC BY 2.0 FR),
          ipa-dict (MIT).
        </footer>
      </main>
    </>
  );
}

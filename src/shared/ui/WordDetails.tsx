import React, { useEffect, useState } from 'react';
import type { DictionaryResult } from '../dictionary';
import { speakEnglish, type EnglishAccent } from '../speech';
import type { RuntimeMessage, TranslateSentencesResponse } from '../types';

const COLLAPSED_SENSES = 3;

interface WordDetailsProps {
  result: DictionaryResult;
  /** For lists that already show the word. */
  hideTitle?: boolean;
}

/** Pronunciation, meanings and examples of one word. Styles: word-details.css. */
export const WordDetails: React.FC<WordDetailsProps> = ({ result, hideTitle = false }) => {
  const { entry, inflectedFrom } = result;
  const [showAll, setShowAll] = useState(false);
  const [voiceMissing, setVoiceMissing] = useState(false);
  const [translations, setTranslations] = useState<Record<string, string>>({});

  // Some examples have no human translation; Chrome's on-device translator fills in if it is ready
  useEffect(() => {
    const sentences = entry.examples.filter((x) => !x.vi).map((x) => x.en);
    if (sentences.length === 0) return;
    let cancelled = false;
    chrome.runtime
      .sendMessage({ type: 'TRANSLATE_SENTENCES', sentences } satisfies RuntimeMessage)
      .then((res: TranslateSentencesResponse | undefined) => {
        if (cancelled || !res?.translations) return;
        const next: Record<string, string> = {};
        res.translations.forEach((vi, i) => {
          const en = sentences[i];
          if (vi && en) next[en] = vi;
        });
        setTranslations(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [entry]);

  const speak = async (accent: EnglishAccent) => {
    setVoiceMissing(!(await speakEnglish(entry.word, accent)));
  };

  const pronunciations: { accent: EnglishAccent; label: string; ipa?: string }[] = [
    { accent: 'en-US', label: 'Mỹ', ipa: entry.ipaUs },
    // Few entries have a UK transcription, but the device voice can read any word
    { accent: 'en-GB', label: 'Anh', ipa: entry.ipaUk },
  ];

  const hiddenSenses = entry.meanings.reduce(
    (sum, m) => sum + Math.max(0, m.senses.length - COLLAPSED_SENSES),
    0,
  );

  return (
    <div className="gc-word">
      <div>
        {!hideTitle && (
          <p className="gc-word-title" lang="en">
            {entry.word}
          </p>
        )}
        {inflectedFrom && (
          <p className="gc-word-note">
            “<span lang="en">{inflectedFrom}</span>” là một dạng của từ này
          </p>
        )}
        <div className="gc-word-ipa-row">
          {pronunciations.map(({ accent, label, ipa }) => (
            <button
              key={accent}
              type="button"
              className="gc-word-ipa"
              aria-label={`Nghe phát âm giọng ${label}`}
              title={`Nghe phát âm giọng ${label}`}
              onClick={() => speak(accent)}
            >
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path
                  d="M2 6v4h2.5L8 13V3L4.5 6H2zm8-.8a3.5 3.5 0 0 1 0 5.6M11.8 3a6.2 6.2 0 0 1 0 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {label}
              {ipa && <span className="gc-word-ipa-text">/{ipa}/</span>}
            </button>
          ))}
        </div>
        {voiceMissing && (
          <p className="gc-word-note" role="status">
            Máy chưa cài giọng đọc tiếng Anh.
          </p>
        )}
      </div>

      {entry.meanings.map(({ pos, senses }) => (
        <section key={pos}>
          <p className="gc-word-pos">{pos}</p>
          <ol className="gc-word-senses">
            {(showAll ? senses : senses.slice(0, COLLAPSED_SENSES)).map((sense) => (
              <li key={sense}>{sense}</li>
            ))}
          </ol>
        </section>
      ))}
      {hiddenSenses > 0 && (
        <button
          type="button"
          className="gc-word-more"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? 'Thu gọn' : `Xem thêm ${hiddenSenses} nghĩa`}
        </button>
      )}

      {entry.examples.length > 0 && (
        <section>
          <p className="gc-word-pos">Ví dụ</p>
          <ul className="gc-word-examples">
            {entry.examples.map(({ en, vi }) => {
              const translation = vi ?? translations[en];
              return (
                <li key={en}>
                  <span lang="en">{en}</span>
                  {translation && <span className="gc-word-example-vi">{translation}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};

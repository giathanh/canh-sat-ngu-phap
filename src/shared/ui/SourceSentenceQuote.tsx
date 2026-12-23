import React from 'react';
import { splitAtTerm, type SourceSentence } from '../source-sentence';

/** The sentence where the user found a word, with the word highlighted. */
export const SourceSentenceQuote: React.FC<{ sentence: SourceSentence }> = ({ sentence }) => {
  const [before, term, after] = splitAtTerm(sentence);
  return (
    <blockquote className="source-sentence" lang="en">
      {before}
      <mark>{term}</mark>
      {after}
    </blockquote>
  );
};

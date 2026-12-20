import type { GrammarIssue } from './types';

// One Vietnamese syllable without diacritics. Keeps loanwords such as "café" or "résumé" out.
const SYLLABLE =
  /^(?:ngh|ng|nh|gh|gi|kh|ch|ph|th|tr|qu|[bcdghklmnpqrstvx])?[aeiouy]{1,3}(?:ng|nh|ch|[cmnpt])?$/;

// Frequent Vietnamese words typed without diacritics; real English words are left out.
const VIETNAMESE_WORDS = new Set(
  `toi khong nguoi duoc nhung cua mot hom voi roi nhe biet lam gi vay neu thi da dang se minh
  cac nay dau gio viec chua cung rat nhieu nhu trong ngay anh chi em vui giup xin chao hoc muon
  phai cho khi tai sao ngon nha qua moi ngoai truoc mai hieu thich nghi deu luon chung
  nho gui xem tra loi mua tien duong troi dep tot viet tieng bao nao chut nua khac vao`.split(/\s+/),
);

// Function words that are not also Vietnamese syllables or abbreviations (unlike "to", "in", "an", "do", "so", "can", "a").
const ENGLISH_WORDS = new Set(
  `i i'm i've i'll the is are was were be been am of and for with that this these those it it's
  its you your we our they their he she his her have has had will would should could not don't
  doesn't didn't isn't but from at my if or as by there what which when where who how why about
  please just very all some any than then because after before into`.split(/\s+/),
);

const WORD = /[\p{L}\p{M}]+(?:['’]\p{L}+)*/gu;

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });

function foldDiacritics(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/’/g, "'");
}

/** True for words spelled like a Vietnamese syllable, with or without diacritics ("con", "hai"). */
export function looksLikeVietnameseSyllable(word: string): boolean {
  return SYLLABLE.test(foldDiacritics(word));
}

function isAccentedVietnamese(word: string): boolean {
  const folded = foldDiacritics(word);
  return folded !== word.toLowerCase().replace(/’/g, "'") && SYLLABLE.test(folded);
}

/** True when a sentence is mostly Vietnamese, even if it borrows some English words. */
export function isVietnameseSentence(sentence: string): boolean {
  const words = sentence.match(WORD) ?? [];
  if (words.length === 0) return false;
  const allCaps = sentence === sentence.toUpperCase();

  let accented = 0;
  let accentedNames = 0;
  let unaccented = 0;
  let english = 0;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (!word) continue;
    if (isAccentedVietnamese(word)) {
      // "I met Nguyễn Văn An in Hà Nội" is English: names say little about the sentence.
      // Sentence-initial words are always capitalized, so don't treat them as names.
      if (!allCaps && i > 0 && /^\p{Lu}/u.test(word)) accentedNames++;
      else accented++;
      continue;
    }
    const folded = foldDiacritics(word);
    if (ENGLISH_WORDS.has(folded)) english++;
    else if (VIETNAMESE_WORDS.has(folded)) unaccented++;
  }

  if (english === 0) accented += accentedNames;
  // A lone unaccented match is weak evidence ("ROI increased")
  if (accented === 0 && unaccented < 2) return false;

  const vietnamese = accented + unaccented;
  return vietnamese > english * 2 && vietnamese / words.length >= 0.3;
}

export interface TextRange {
  start: number;
  end: number;
}

/** The sentence around a span of text. */
export function getSentenceContext(text: string, offset: number, length: number): string {
  const end = offset + length;
  for (const { segment, index } of sentenceSegmenter.segment(text)) {
    const segEnd = index + segment.length;
    if (offset >= index && offset < segEnd) {
      if (end <= segEnd) return segment.trim();
      return text.slice(index, Math.max(segEnd, end)).trim();
    }
  }
  return text.slice(Math.max(0, offset - 40), Math.min(text.length, end + 40)).trim();
}

/** Sentences worth sending to the English checker. */
export function findCheckableSentences(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  for (const { segment, index } of sentenceSegmenter.segment(text)) {
    if (/\p{L}/u.test(segment) && !isVietnameseSentence(segment)) {
      ranges.push({ start: index, end: index + segment.length });
    }
  }
  return ranges;
}

/** Drops issues in Vietnamese sentences and on Vietnamese words inside English ones. */
export function keepEnglishIssues(
  issues: GrammarIssue[],
  checkable: TextRange[],
): GrammarIssue[] {
  return issues.filter(
    (issue) =>
      checkable.some(
        (r) => issue.offset >= r.start && issue.offset + issue.length <= r.end,
      ) && !(issue.problemText.match(WORD) ?? []).some(isAccentedVietnamese),
  );
}

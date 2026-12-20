import { describe, expect, it } from 'vitest';
import {
  findCheckableSentences,
  isVietnameseSentence,
  keepEnglishIssues,
} from '../src/shared/language';
import type { GrammarIssue } from '../src/shared/types';

const issueAt = (text: string, problemText: string) =>
  ({ offset: text.indexOf(problemText), length: problemText.length, problemText }) as GrammarIssue;

describe('isVietnameseSentence', () => {
  it.each([
    'Hôm nay trời đẹp quá, mình đi chơi nhé.',
    'Hôm nay trời đẹp quá'.normalize('NFD'),
    'Mình sẽ review pull request này sau meeting nhé',
    'Xin chào',
    'Cảm ơn bạn',
    'THÔNG BÁO NGHỈ LỄ TRONG THÁNG',
    'Hà Nội, Việt Nam',
    'hom nay toi khong di hoc duoc',
    'Ban co biet lam viec nay khong',
    'Chào a, em gửi file',
    'Đợi a chút nhé',
    'Nhờ a check giúp',
    'Cảm ơn a nhiều',
    'Gửi all team xem giúp',
    'Để a xem lại',
  ])('detects Vietnamese: %s', (sentence) => {
    expect(isVietnameseSentence(sentence)).toBe(true);
  });

  it.each([
    'This is an test sentence with a speling eror.',
    'I met Nguyễn Văn An in Hà Nội yesterday.',
    'I love phở and bún chả.',
    'Nice café',
    'Please send me your résumé',
    'ROI increased sharply',
    'the man can go to him',
    'speling eror',
    'She go to school yesterday',
    '12345 !!!',
  ])('does not flag as Vietnamese: %s', (sentence) => {
    expect(isVietnameseSentence(sentence)).toBe(false);
  });
});

describe('mixed text', () => {
  const text =
    'Chào bạn, mình gửi file nhé. This is an test from Nguyễn.\nCòn đây là câu tiếng Việt.';

  it('only keeps the English sentence', () => {
    const ranges = findCheckableSentences(text);
    expect(ranges.map((r) => text.slice(r.start, r.end).trim())).toEqual([
      'This is an test from Nguyễn.',
    ]);
  });

  it('drops issues outside English sentences and on Vietnamese words', () => {
    const kept = keepEnglishIssues(
      ['bạn', 'file', 'an', 'Nguyễn', 'Việt'].map((word) =>
        word === 'an' ? { ...issueAt(text, 'an test'), problemText: 'an' } : issueAt(text, word),
      ),
      findCheckableSentences(text),
    );
    expect(kept.map((i) => i.problemText)).toEqual(['an']);
  });

  it('drops issues that cross sentence boundaries', () => {
    const kept = keepEnglishIssues(
      [{ offset: text.indexOf('This') - 1, length: 5, problemText: ' This' } as GrammarIssue],
      findCheckableSentences(text),
    );
    expect(kept).toEqual([]);
  });

  it('returns nothing to check for pure Vietnamese text', () => {
    expect(findCheckableSentences('Tôi là sinh viên. Tôi học ở Hà Nội.\n')).toEqual([]);
  });
});

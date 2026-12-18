import type { IssueCategory, IssueSuggestion } from './types';

interface KindMapping {
  category: IssueCategory;
  labelVi: string;
}

const KIND_MAP: Record<string, KindMapping> = {
  Spelling: { category: 'spelling', labelVi: 'Chính tả' },
  Typo: { category: 'spelling', labelVi: 'Lỗi đánh máy' },
  Grammar: { category: 'grammar', labelVi: 'Ngữ pháp' },
  Agreement: { category: 'grammar', labelVi: 'Hòa hợp từ' },
  BoundaryError: { category: 'grammar', labelVi: 'Ngắt từ / Ranh giới' },
  Capitalization: { category: 'grammar', labelVi: 'Viết hoa' },
  WordOrder: { category: 'grammar', labelVi: 'Trật tự từ' },
  Usage: { category: 'grammar', labelVi: 'Cách dùng từ' },
  Nonstandard: { category: 'grammar', labelVi: 'Từ không chuẩn' },
  Punctuation: { category: 'punctuation', labelVi: 'Dấu câu' },
  Formatting: { category: 'punctuation', labelVi: 'Định dạng' },
  Repetition: { category: 'style', labelVi: 'Lặp từ' },
  Redundancy: { category: 'style', labelVi: 'Dư thừa từ' },
  Readability: { category: 'style', labelVi: 'Độ rõ ràng' },
  WordChoice: { category: 'style', labelVi: 'Chọn từ' },
  Enhancement: { category: 'style', labelVi: 'Cải thiện câu' },
  Style: { category: 'style', labelVi: 'Văn phong' },
  Eggcorn: { category: 'style', labelVi: 'Nhầm cụm từ' },
  Malapropism: { category: 'style', labelVi: 'Nhầm từ đồng âm' },
  Regionalism: { category: 'style', labelVi: 'Từ địa phương' },
  Miscellaneous: { category: 'grammar', labelVi: 'Ngữ pháp & Dùng từ' },
};

export interface VietnameseExplanation {
  category: IssueCategory;
  categoryLabelVi: string;
  messageVi: string;
}

interface PatternRule {
  test: RegExp;
  overrideKind?: KindMapping;
  format: (
    match: RegExpMatchArray,
    problemText: string,
    suggestions: IssueSuggestion[],
  ) => string;
}

function firstSuggestionText(suggestions: IssueSuggestion[]): string | null {
  const first = suggestions[0];
  if (!first) return null;
  if (first.kind === 'remove') return null;
  if (first.kind === 'insert_after') return first.label;
  return first.replacementText;
}

const PATTERN_RULES: PatternRule[] = [
  {
    test: /^Did you mean to spell\s+[`'"‘“]?([^`'"’”]+)[`'"’”]?\s+this way\??$/i,
    overrideKind: { category: 'spelling', labelVi: 'Chính tả' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Từ "${problemText}" có thể bị sai chính tả. Gợi ý đúng là "${top}".`
        : `Từ "${problemText}" có vẻ sai chính tả hoặc không có trong từ điển chuẩn.`;
    },
  },
  {
    test: /incorrect indefinite article/i,
    overrideKind: { category: 'grammar', labelVi: 'Mạo từ (a / an)' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Dùng sai mạo từ "${problemText}". Hãy đổi thành "${top}" để khớp âm đầu (nguyên âm/phụ âm) của từ đứng sau.`
        : `Dùng sai mạo từ bất định ("a" đi trước phụ âm, "an" đi trước âm nguyên âm).`;
    },
  },
  {
    test: /first-person singular subject pronoun must be capitalized/i,
    overrideKind: { category: 'grammar', labelVi: 'Viết hoa' },
    format: () =>
      `Đại từ ngôi thứ nhất "I" (tôi) luôn phải viết hoa trong tiếng Anh ở mọi vị trí trong câu.`,
  },
  {
    test: /must be capitalized|should be capitalized|capitalize/i,
    overrideKind: { category: 'grammar', labelVi: 'Viết hoa' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Từ "${problemText}" cần được viết hoa (ví dụ đầu câu hoặc danh từ riêng) → "${top}".`
        : `Từ "${problemText}" cần được viết hoa đúng quy tắc (đầu câu hoặc tên riêng).`;
    },
  },
  {
    test: /repeated|duplicate|word is repeated/i,
    overrideKind: { category: 'style', labelVi: 'Lặp từ' },
    format: (_m, problemText) =>
      `Cụm "${problemText}" bị lặp từ liên tiếp. Bạn nên xóa bớt từ bị lặp để câu tự nhiên hơn.`,
  },
  {
    test: /apostrophe|contraction|missing apostrophe/i,
    overrideKind: { category: 'punctuation', labelVi: 'Dấu nháy đơn' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Thiếu hoặc đặt sai dấu nháy đơn (') trong "${problemText}". Gợi ý sửa thành "${top}".`
        : `Kiểm tra lại dấu nháy đơn (') cho dạng rút gọn hoặc sở hữu cách.`;
    },
  },
  {
    test: /plural|singular|subject-verb|agreement/i,
    overrideKind: { category: 'grammar', labelVi: 'Hòa hợp số ít/nhiều' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Chưa hòa hợp số ít / số nhiều tại "${problemText}". Gợi ý thay bằng "${top}".`
        : `Kiểm tra lại sự hòa hợp số ít / số nhiều giữa chủ ngữ, mạo từ hoặc động từ.`;
    },
  },
  {
    test: /unnecessary|redundant|wordy/i,
    overrideKind: { category: 'style', labelVi: 'Dư thừa từ' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Cụm "${problemText}" hơi dài dòng hoặc dư thừa ý. Có thể rút gọn thành "${top}".`
        : `Cụm "${problemText}" bị dư thừa từ, có thể lược bỏ cho câu gọn gàng hơn.`;
    },
  },
  {
    test: /space|whitespace|spacing/i,
    overrideKind: { category: 'punctuation', labelVi: 'Khoảng trắng' },
    format: () =>
      `Thừa hoặc thiếu khoảng trắng xung quanh từ / dấu câu. Hãy chuẩn hóa lại khoảng trắng.`,
  },
  {
    test: /comma|period|punctuation|semicolon|hyphen|dash/i,
    overrideKind: { category: 'punctuation', labelVi: 'Dấu câu' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Dấu câu ở "${problemText}" chưa chuẩn. Gợi ý thay bằng "${top}".`
        : `Kiểm tra lại dấu câu tại "${problemText}" cho đúng chuẩn văn bản tiếng Anh.`;
    },
  },
  {
    test: /compound|closed compound|one word|two words/i,
    overrideKind: { category: 'spelling', labelVi: 'Ghép / Tách từ' },
    format: (_m, problemText, suggestions) => {
      const top = firstSuggestionText(suggestions);
      return top
        ? `Cụm "${problemText}" nên được viết liền hoặc tách đúng quy chuẩn thành "${top}".`
        : `Kiểm tra lại cách viết liền hoặc tách rời của cụm "${problemText}".`;
    },
  },
];

const DEFAULT_FALLBACK_DESC: Record<IssueCategory, string> = {
  spelling: 'Từ này có thể viết sai chính tả hoặc không phổ biến.',
  grammar: 'Cấu trúc ngữ pháp hoặc cách dùng từ ở đây chưa chuẩn.',
  punctuation: 'Dấu câu hoặc định dạng khoảng trắng chưa hợp chuẩn.',
  style: 'Có thể diễn đạt lại tự nhiên, ngắn gọn và rõ nghĩa hơn.',
};

export function explainInVietnamese(
  lintKind: string,
  messageEn: string,
  problemText: string,
  suggestions: IssueSuggestion[],
): VietnameseExplanation {
  const baseMapping = KIND_MAP[lintKind] ?? {
    category: 'grammar' as IssueCategory,
    labelVi: 'Ngữ pháp',
  };

  for (const rule of PATTERN_RULES) {
    const match = messageEn.match(rule.test);
    if (match) {
      const resolved = rule.overrideKind ?? baseMapping;
      return {
        category: resolved.category,
        categoryLabelVi: resolved.labelVi,
        messageVi: rule.format(match, problemText, suggestions),
      };
    }
  }

  const top = firstSuggestionText(suggestions);
  const suggestionHint = top ? ` Gợi ý: "${top}".` : '';
  const enHint = messageEn ? ` (${messageEn})` : '';

  return {
    category: baseMapping.category,
    categoryLabelVi: baseMapping.labelVi,
    messageVi: `${DEFAULT_FALLBACK_DESC[baseMapping.category]}${suggestionHint}${enHint}`,
  };
}

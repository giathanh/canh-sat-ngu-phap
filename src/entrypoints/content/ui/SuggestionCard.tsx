import React, { useEffect, useRef, useState } from 'react';
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import type {
  GrammarIssue,
  IssueCategory,
  IssueSuggestion,
  RuntimeMessage,
} from '../../../shared/types';
import type { AiExplanation, ChromeAiAvailability } from '../../../shared/chrome-ai';

const CATEGORY_COLORS: Record<IssueCategory, string> = {
  spelling: '#ef4444',
  grammar: '#f59e0b',
  punctuation: '#8b5cf6',
  style: '#3b82f6',
};

interface SuggestionCardProps {
  issue: GrammarIssue;
  anchorRect: DOMRect;
  sentenceContext: string;
  showVietnamese: boolean;
  chromeAiStatus: ChromeAiAvailability;
  onApply: (issue: GrammarIssue, suggestion: IssueSuggestion) => void;
  onIgnore: (issue: GrammarIssue) => void;
  onAddDictionary: (word: string) => void;
  onClose: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export const SuggestionCard: React.FC<SuggestionCardProps> = ({
  issue,
  anchorRect,
  sentenceContext,
  showVietnamese,
  chromeAiStatus,
  onApply,
  onIgnore,
  onAddDictionary,
  onClose,
  onMouseEnter,
  onMouseLeave,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>({
    x: anchorRect.left,
    y: anchorRect.bottom + 8,
  });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<AiExplanation | null>(null);
  const [aiFailed, setAiFailed] = useState(false);
  const currentIssueIdRef = useRef(issue.id);

  useEffect(() => {
    currentIssueIdRef.current = issue.id;
    setAiExplanation(null);
    setAiFailed(false);
    setAiLoading(false);
  }, [issue.id]);

  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;

    const virtualEl = {
      getBoundingClientRect: () => anchorRect,
    };

    computePosition(virtualEl, cardEl, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [offset(8), flip(), shift({ padding: 12, crossAxis: true })],
    }).then(({ x, y }) => {
      setPos({ x, y });
    });
  }, [anchorRect, issue.id, aiExplanation, aiFailed]);

  const aiCorrection = aiExplanation?.correction;
  const canAddDictionary =
    (issue.category === 'spelling' || issue.lintKind === 'Spelling' || issue.lintKind === 'Typo') &&
    !/\s/.test(issue.problemText.trim());

  const handleDeepAiExplain = async () => {
    const requestedIssueId = issue.id;
    setAiLoading(true);
    setAiFailed(false);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'EXPLAIN_WITH_AI',
        sentenceContext,
        problemText: issue.problemText,
        suggestions: issue.suggestions.map((s) =>
          s.kind === 'remove' ? `(delete "${issue.problemText}")` : s.label,
        ),
        englishHint: issue.messageEn,
      } satisfies RuntimeMessage)) as { ok?: boolean; explanation?: AiExplanation | null };

      if (currentIssueIdRef.current !== requestedIssueId) return;
      if (res?.explanation) setAiExplanation(res.explanation);
      else setAiFailed(true);
    } catch {
      if (currentIssueIdRef.current !== requestedIssueId) return;
      setAiFailed(true);
    } finally {
      if (currentIssueIdRef.current === requestedIssueId) {
        setAiLoading(false);
      }
    }
  };

  return (
    <div
      ref={cardRef}
      className="gc-card"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      role="dialog"
      aria-label="Gợi ý sửa lỗi ngữ pháp"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="gc-card-header">
        <span className="gc-cat-pill">
          <img
            src={chrome.runtime.getURL('/icons/icon-48.png')}
            alt="Cảnh Sát Ngữ Pháp"
            className="gc-mascot-avatar"
          />
          <span
            className="gc-cat-dot"
            style={{ backgroundColor: CATEGORY_COLORS[issue.category] }}
          />
          {showVietnamese ? issue.categoryLabelVi : issue.lintKind}
        </span>
        <button
          type="button"
          className="gc-close-btn"
          aria-label="Đóng"
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <div className="gc-card-body">
        <div className="gc-diff-row">
          <span className="gc-problem-word">{issue.problemText}</span>
          {issue.suggestions.length > 0 && <span className="gc-arrow">→</span>}
          {issue.suggestions.map((sug, idx) => (
            <button
              key={`${sug.kind}-${idx}`}
              type="button"
              className="gc-sug-btn"
              onClick={() => onApply(issue, sug)}
            >
              {sug.label}
            </button>
          ))}
        </div>

        <p className="gc-explanation-vi">
          {showVietnamese ? issue.messageVi : issue.messageEn}
        </p>

        {showVietnamese && issue.messageEn && (
          <p className="gc-explanation-en">EN: {issue.messageEn}</p>
        )}

        {aiFailed && (
          <div className="gc-ai-box">
            Không thể tạo giải thích AI lúc này. Hãy thử lại sau.
          </div>
        )}
        {aiExplanation && (
          <div className="gc-ai-box">
            {aiCorrection && (
              <div className="gc-ai-fix">
                <span>AI gợi ý sửa:</span>
                <button
                  type="button"
                  className="gc-sug-btn"
                  onClick={() =>
                    onApply(issue, {
                      kind: 'replace',
                      replacementText: aiCorrection,
                      label: aiCorrection,
                    })
                  }
                >
                  {aiCorrection}
                </button>
              </div>
            )}
            {(showVietnamese && aiExplanation.vi) || aiExplanation.en}
          </div>
        )}
        {aiExplanation && showVietnamese && (
          <p className="gc-explanation-en">
            {aiExplanation.vi
              ? `EN: ${aiExplanation.en}`
              : 'Chưa dịch được sang tiếng Việt. Hãy kiểm tra gói dịch trong popup của extension.'}
          </p>
        )}
      </div>

      <div className="gc-card-footer">
        <div className="gc-footer-left">
          <button
            type="button"
            className="gc-ghost-btn"
            onClick={() => onIgnore(issue)}
          >
            Bỏ qua
          </button>
          {canAddDictionary && (
            <button
              type="button"
              className="gc-ghost-btn"
              onClick={() => onAddDictionary(issue.problemText.trim())}
            >
              + Từ điển
            </button>
          )}
        </div>

        {chromeAiStatus === 'available' && !aiExplanation && (
          <button
            type="button"
            className="gc-ai-btn"
            disabled={aiLoading}
            onClick={handleDeepAiExplain}
          >
            {aiLoading ? 'Đang phân tích...' : 'AI giải thích sâu'}
          </button>
        )}
      </div>
    </div>
  );
};

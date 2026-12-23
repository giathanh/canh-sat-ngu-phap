import React, { useEffect, useRef, useState } from 'react';
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { AiRewrite, RewriteTone } from '../../../shared/chrome-ai';
import type { RuntimeMessage } from '../../../shared/types';
import type { RewriteSelection, RewriteTarget } from '../rewrite-target';

const TONES: { value: RewriteTone; label: string }[] = [
  { value: 'natural', label: 'Tự nhiên' },
  { value: 'formal', label: 'Trang trọng' },
  { value: 'friendly', label: 'Thân mật' },
];

const REASON_MESSAGES = {
  empty: 'Hãy đặt con trỏ vào câu cần viết lại hoặc bôi đen một đoạn.',
  multi_paragraph: 'Hãy bôi đen trong phạm vi một đoạn văn.',
  too_long: 'Đoạn này quá dài. Hãy bôi đen ngắn hơn (tối đa 1000 ký tự).',
};

interface RewriteCardProps {
  selection: RewriteSelection;
  anchorRect: DOMRect;
  showVietnamese: boolean;
  /** Returns false when the text changed and could not be replaced. */
  onReplace: (target: RewriteTarget, replacement: string) => boolean;
  onClose: () => void;
}

export const RewriteCard: React.FC<RewriteCardProps> = ({
  selection,
  anchorRect,
  showVietnamese,
  onReplace,
  onClose,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef(0);
  const [pos, setPos] = useState({ x: anchorRect.left, y: anchorRect.bottom + 8 });
  const [tone, setTone] = useState<RewriteTone | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiRewrite | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cardEl = cardRef.current;
    if (!cardEl) return;
    computePosition({ getBoundingClientRect: () => anchorRect }, cardEl, {
      strategy: 'fixed',
      placement: 'bottom-end',
      middleware: [offset(8), flip(), shift({ padding: 12, crossAxis: true })],
    }).then(({ x, y }) => setPos({ x, y }));
  }, [anchorRect, result, error, loading]);

  const handleRewrite = async (target: RewriteTarget, nextTone: RewriteTone) => {
    const request = ++requestRef.current;
    setTone(nextTone);
    setLoading(true);
    setResult(null);
    setError(null);
    let rewrite: AiRewrite | null = null;
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'REWRITE_WITH_AI',
        text: target.text,
        tone: nextTone,
      } satisfies RuntimeMessage)) as { rewrite?: AiRewrite | null } | undefined;
      rewrite = res?.rewrite ?? null;
    } catch {
      // Reported below as a failed rewrite
    }
    // A later tone click supersedes this one
    if (request !== requestRef.current) return;
    setLoading(false);
    if (rewrite) setResult(rewrite);
    else setError('Không thể viết lại lúc này. Hãy thử lại sau.');
  };

  const unchanged = selection.ok && result?.text === selection.target.text;

  return (
    <div
      ref={cardRef}
      className="gc-card"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      role="dialog"
      aria-label="Viết lại câu"
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="gc-card-header">
        <span className="gc-cat-pill">
          <img
            src={chrome.runtime.getURL('/icons/icon-48.png')}
            alt=""
            className="gc-mascot-avatar"
          />
          Viết lại câu
        </span>
        <button type="button" className="gc-close-btn" aria-label="Đóng" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="gc-card-body">
        {!selection.ok ? (
          <p className="gc-explanation-vi">{REASON_MESSAGES[selection.reason]}</p>
        ) : (
          <>
            <p className="gc-rewrite-source">{selection.target.text}</p>
            <div className="gc-tone-row" role="group" aria-label="Chọn giọng văn">
              {TONES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className="gc-ai-btn"
                  aria-pressed={tone === value}
                  onClick={() => handleRewrite(selection.target, value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div aria-live="polite">
              {loading && <p className="gc-explanation-en">Đang viết lại...</p>}
              {error && <p className="gc-explanation-vi">{error}</p>}
              {result && (
                <div className="gc-ai-box">
                  {unchanged ? 'Câu này đã phù hợp với giọng bạn chọn.' : result.text}
                </div>
              )}
            </div>
            {result && !unchanged && showVietnamese && result.vi && (
              <p className="gc-explanation-en">Nghĩa: {result.vi}</p>
            )}
          </>
        )}
      </div>

      {selection.ok && result && !unchanged && (
        <div className="gc-card-footer">
          <button
            type="button"
            className="gc-sug-btn"
            onClick={() => {
              if (!onReplace(selection.target, result.text)) {
                setResult(null);
                setError('Nội dung đã thay đổi nên không thể thay thế. Hãy mở lại.');
              }
            }}
          >
            Thay thế
          </button>
        </div>
      )}
    </div>
  );
};

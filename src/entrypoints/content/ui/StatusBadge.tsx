import React from 'react';

interface StatusBadgeProps {
  rect: DOMRect | null;
  issueCount: number;
  loading: boolean;
  skipped?: boolean;
  onClick: () => void;
  /** Omitted when the on-device model is not ready. */
  onRewriteClick?: (anchorRect: DOMRect) => void;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  rect,
  issueCount,
  loading,
  skipped = false,
  onClick,
  onRewriteClick,
}) => {
  if (!rect || rect.width < 60 || rect.height < 18) return null;

  const top = Math.min(window.innerHeight - 30, Math.max(6, rect.bottom - 28));
  const left = Math.min(window.innerWidth - 36, Math.max(6, rect.right - 32));

  let variantClass = 'gc-badge--clean';
  let title = 'Cảnh Sát Ngữ Pháp: Không phát hiện lỗi';
  if (loading) {
    variantClass = 'gc-badge--loading';
    title = 'Cảnh Sát Ngữ Pháp đang soi lỗi...';
  } else if (skipped) {
    variantClass = 'gc-badge--skipped';
    title = 'Cảnh Sát Ngữ Pháp: Đã bỏ qua (nội dung không phải tiếng Anh)';
  } else if (issueCount > 0) {
    variantClass = 'gc-badge--issues';
    title = `Cảnh Sát Ngữ Pháp phát hiện ${issueCount} lỗi — bấm để xem lỗi đầu tiên`;
  }

  return (
    <>
      {onRewriteClick && !skipped && (
        <button
          type="button"
          className="gc-badge gc-badge--rewrite"
          style={{ top: `${top}px`, left: `${Math.max(6, left - 30)}px` }}
          title="Viết lại câu bằng AI"
          aria-label="Viết lại câu bằng AI"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => onRewriteClick(e.currentTarget.getBoundingClientRect())}
        >
          ✨
        </button>
      )}
      <button
        type="button"
        className={`gc-badge ${variantClass}`}
        style={{ top: `${top}px`, left: `${left}px` }}
        title={title}
        aria-label={title}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
      >
        {loading ? (
          <span className="gc-spinner" />
        ) : skipped ? (
          <span>VI</span>
        ) : issueCount > 0 ? (
          <span>{issueCount}</span>
        ) : (
          <span>✓</span>
        )}
      </button>
    </>
  );
};

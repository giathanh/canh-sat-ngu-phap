import React from 'react';

interface StatusBadgeProps {
  rect: DOMRect | null;
  issueCount: number;
  loading: boolean;
  onClick: () => void;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  rect,
  issueCount,
  loading,
  onClick,
}) => {
  if (!rect || rect.width < 60 || rect.height < 18) return null;

  const top = Math.min(window.innerHeight - 30, Math.max(6, rect.bottom - 28));
  const left = Math.min(window.innerWidth - 36, Math.max(6, rect.right - 32));

  let variantClass = 'gc-badge--clean';
  let title = 'Cảnh Sát Ngữ Pháp: Không phát hiện lỗi';
  if (loading) {
    variantClass = 'gc-badge--loading';
    title = 'Cảnh Sát Ngữ Pháp đang soi lỗi...';
  } else if (issueCount > 0) {
    variantClass = 'gc-badge--issues';
    title = `Cảnh Sát Ngữ Pháp phát hiện ${issueCount} lỗi — bấm để xem lỗi đầu tiên`;
  }

  return (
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
      ) : issueCount > 0 ? (
        <span>{issueCount}</span>
      ) : (
        <span>✓</span>
      )}
    </button>
  );
};

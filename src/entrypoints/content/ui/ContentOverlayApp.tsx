import React from 'react';
import type { GrammarIssue, IssueSuggestion } from '../../../shared/types';
import type { ChromeAiAvailability } from '../../../shared/chrome-ai';
import type { RewriteSelection, RewriteTarget } from '../rewrite-target';
import { RewriteCard } from './RewriteCard';
import { StatusBadge } from './StatusBadge';
import { SuggestionCard } from './SuggestionCard';

export interface OverlayState {
  activeRect: DOMRect | null;
  issues: GrammarIssue[];
  loading: boolean;
  skipped: boolean;
  showBadge: boolean;
  activeIssue: GrammarIssue | null;
  anchorRect: DOMRect | null;
  sentenceContext: string;
  showVietnamese: boolean;
  chromeAiStatus: ChromeAiAvailability;
  rewrite: { selection: RewriteSelection; anchorRect: DOMRect } | null;
}

interface ContentOverlayAppProps {
  state: OverlayState;
  onBadgeClick: () => void;
  onRewriteClick: (anchorRect: DOMRect) => void;
  onRewriteReplace: (target: RewriteTarget, replacement: string) => boolean;
  onApply: (issue: GrammarIssue, suggestion: IssueSuggestion) => void;
  onIgnore: (issue: GrammarIssue) => void;
  onAddDictionary: (word: string) => void;
  onCloseCard: () => void;
  onCardMouseEnter: () => void;
  onCardMouseLeave: () => void;
}

export const ContentOverlayApp: React.FC<ContentOverlayAppProps> = ({
  state,
  onBadgeClick,
  onRewriteClick,
  onRewriteReplace,
  onApply,
  onIgnore,
  onAddDictionary,
  onCloseCard,
  onCardMouseEnter,
  onCardMouseLeave,
}) => {
  return (
    <div className="gc-root" data-gc-ui="true">
      {state.showBadge && (
        <StatusBadge
          rect={state.activeRect}
          issueCount={state.issues.length}
          loading={state.loading}
          skipped={state.skipped}
          onClick={onBadgeClick}
          onRewriteClick={
            state.chromeAiStatus === 'available' ? onRewriteClick : undefined
          }
        />
      )}

      {state.rewrite && (
        <RewriteCard
          selection={state.rewrite.selection}
          anchorRect={state.rewrite.anchorRect}
          showVietnamese={state.showVietnamese}
          onReplace={onRewriteReplace}
          onClose={onCloseCard}
        />
      )}

      {state.activeIssue && state.anchorRect && (
        <SuggestionCard
          issue={state.activeIssue}
          anchorRect={state.anchorRect}
          sentenceContext={state.sentenceContext}
          showVietnamese={state.showVietnamese}
          chromeAiStatus={state.chromeAiStatus}
          onApply={onApply}
          onIgnore={onIgnore}
          onAddDictionary={onAddDictionary}
          onClose={onCloseCard}
          onMouseEnter={onCardMouseEnter}
          onMouseLeave={onCardMouseLeave}
        />
      )}
    </div>
  );
};

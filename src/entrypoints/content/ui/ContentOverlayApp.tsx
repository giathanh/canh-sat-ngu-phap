import React from 'react';
import type { GrammarIssue, IssueSuggestion } from '../../../shared/types';
import type { ChromeAiAvailability } from '../../../shared/chrome-ai';
import { StatusBadge } from './StatusBadge';
import { SuggestionCard } from './SuggestionCard';

export interface OverlayState {
  activeRect: DOMRect | null;
  issues: GrammarIssue[];
  loading: boolean;
  showBadge: boolean;
  activeIssue: GrammarIssue | null;
  anchorRect: DOMRect | null;
  sentenceContext: string;
  showVietnamese: boolean;
  chromeAiStatus: ChromeAiAvailability;
}

interface ContentOverlayAppProps {
  state: OverlayState;
  onBadgeClick: () => void;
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
          onClick={onBadgeClick}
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

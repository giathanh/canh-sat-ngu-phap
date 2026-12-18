import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { getChromeAiAvailability, type ChromeAiAvailability } from '../../shared/chrome-ai';
import {
  DEFAULT_SETTINGS,
  type CheckTextResponse,
  type ExtensionSettings,
  type GrammarIssue,
  type IssueSuggestion,
  type RuntimeMessage,
} from '../../shared/types';
import { HighlightRenderer } from './highlighter';
import { applyIssueSuggestion } from './replacer';
import { extractDocument, type TextSegment } from './text-mapper';
import { resolveEditableTarget, type EditableElement } from './tracker';
import { ContentOverlayApp, type OverlayState } from './ui/ContentOverlayApp';
import './style.css';

function getSentenceContext(text: string, offset: number, length: number): string {
  const startBound = Math.max(
    0,
    text.lastIndexOf('.', offset),
    text.lastIndexOf('\n', offset),
  );
  const nextDot = text.indexOf('.', offset + length);
  const nextNewline = text.indexOf('\n', offset + length);
  const candidates = [nextDot, nextNewline].filter((idx) => idx !== -1);
  const endBound =
    candidates.length > 0 ? Math.min(...candidates) + 1 : text.length;

  const start = startBound === 0 ? 0 : startBound + 1;
  return text.slice(start, endBound).trim();
}

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    const highlighter = new HighlightRenderer();
    let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
    let chromeAiStatus: ChromeAiAvailability = 'unavailable';

    let activeEl: EditableElement | null = null;
    let currentText = '';
    let currentSegments: TextSegment[] = [];
    let currentIssues: GrammarIssue[] = [];
    let activeIssue: GrammarIssue | null = null;
    let anchorRect: DOMRect | null = null;
    let isLoading = false;
    let isCardPinned = false;
    let isMouseInCard = false;

    let checkTimer: number | null = null;
    let hoverOpenTimer: number | null = null;
    let hoverCloseTimer: number | null = null;
    let rafLayoutId: number | null = null;
    let requestSeq = 0;

    const sessionIgnoredKeys = new Set<string>();
    let reactRoot: Root | null = null;

    const isEnabledForSite = (): boolean => {
      if (!settings.enabled) return false;
      const host = window.location.hostname;
      if (host && settings.disabledDomains.includes(host)) return false;
      return true;
    };

    const renderUi = () => {
      if (!reactRoot) return;

      const enabled = isEnabledForSite();
      const activeRect =
        enabled && activeEl && activeEl.isConnected
          ? activeEl.getBoundingClientRect()
          : null;

      const showBadge =
        enabled &&
        activeEl !== null &&
        activeRect !== null &&
        (isLoading || currentText.trim().length >= 3);

      const sentenceContext = activeIssue
        ? getSentenceContext(currentText, activeIssue.offset, activeIssue.length)
        : '';

      const state: OverlayState = {
        activeRect,
        issues: currentIssues,
        loading: isLoading,
        showBadge,
        activeIssue: enabled ? activeIssue : null,
        anchorRect: enabled ? anchorRect : null,
        sentenceContext,
        showVietnamese: settings.vietnameseExplanation,
        chromeAiStatus,
      };

      reactRoot.render(
        React.createElement(ContentOverlayApp, {
          state,
          onBadgeClick: handleBadgeClick,
          onApply: handleApplySuggestion,
          onIgnore: handleIgnoreIssue,
          onAddDictionary: handleAddDictionary,
          onCloseCard: closeCard,
          onCardMouseEnter: () => {
            isMouseInCard = true;
            if (hoverCloseTimer !== null) {
              window.clearTimeout(hoverCloseTimer);
              hoverCloseTimer = null;
            }
          },
          onCardMouseLeave: () => {
            isMouseInCard = false;
            if (!isCardPinned) {
              scheduleCloseCard();
            }
          },
        }),
      );
    };

    const closeCard = () => {
      activeIssue = null;
      anchorRect = null;
      isCardPinned = false;
      renderUi();
    };

    const scheduleCloseCard = () => {
      if (hoverCloseTimer !== null) window.clearTimeout(hoverCloseTimer);
      hoverCloseTimer = window.setTimeout(() => {
        if (!isMouseInCard && !isCardPinned) {
          closeCard();
        }
      }, 220);
    };

    const openCardForIssue = (
      issue: GrammarIssue,
      rect: DOMRect | null,
      pin: boolean,
    ) => {
      if (hoverCloseTimer !== null) {
        window.clearTimeout(hoverCloseTimer);
        hoverCloseTimer = null;
      }
      const resolvedRect =
        rect ?? highlighter.getAnchorRectForIssue(issue.id);
      if (!resolvedRect) return;

      activeIssue = issue;
      anchorRect = resolvedRect;
      isCardPinned = pin;
      renderUi();
    };

    const handleBadgeClick = () => {
      const first = currentIssues[0];
      if (!first) return;
      const rect = highlighter.getAnchorRectForIssue(first.id);
      openCardForIssue(first, rect, true);
    };

    const handleApplySuggestion = (
      issue: GrammarIssue,
      suggestion: IssueSuggestion,
    ) => {
      if (!activeEl) return;
      const applied = applyIssueSuggestion(activeEl, issue, suggestion);
      closeCard();
      if (applied) {
        runLintCheck(activeEl, true);
      }
    };

    const handleIgnoreIssue = (issue: GrammarIssue) => {
      const key = `${issue.offset}:${issue.problemText}:${issue.lintKind}`;
      sessionIgnoredKeys.add(key);

      if (issue.contextHash) {
        chrome.runtime
          .sendMessage({
            type: 'IGNORE_ISSUE',
            contextHash: issue.contextHash,
          } satisfies RuntimeMessage)
          .catch(() => {});
      }

      currentIssues = currentIssues.filter((item) => item.id !== issue.id);
      if (activeEl) {
        highlighter.render(activeEl, currentText, currentSegments, currentIssues);
      }
      closeCard();
    };

    const handleAddDictionary = (word: string) => {
      chrome.runtime
        .sendMessage({
          type: 'ADD_DICTIONARY_WORD',
          word,
        } satisfies RuntimeMessage)
        .then(() => {
          if (activeEl) runLintCheck(activeEl, true);
        })
        .catch(() => {});
      closeCard();
    };

    const clearActiveField = () => {
      activeEl = null;
      currentText = '';
      currentSegments = [];
      currentIssues = [];
      isLoading = false;
      highlighter.clear();
      closeCard();
    };

    const runLintCheck = async (el: EditableElement, immediate = false) => {
      if (!isEnabledForSite()) {
        highlighter.clear();
        currentIssues = [];
        isLoading = false;
        closeCard();
        return;
      }

      const extracted = extractDocument(el);
      currentText = extracted.text;
      currentSegments = extracted.segments;

      if (currentText.trim().length < 3) {
        currentIssues = [];
        isLoading = false;
        highlighter.clear();
        closeCard();
        return;
      }

      const seq = ++requestSeq;
      if (immediate) {
        isLoading = true;
        renderUi();
      }

      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'CHECK_TEXT',
          text: currentText,
          hostname: window.location.hostname,
        } satisfies RuntimeMessage)) as CheckTextResponse | undefined;

        if (seq !== requestSeq || activeEl !== el) return;

        isLoading = false;
        if (!res || !res.ok || res.disabled) {
          currentIssues = [];
          highlighter.clear();
          renderUi();
          return;
        }

        currentIssues = res.issues.filter((issue) => {
          const key = `${issue.offset}:${issue.problemText}:${issue.lintKind}`;
          return !sessionIgnoredKeys.has(key);
        });

        highlighter.render(el, currentText, currentSegments, currentIssues);

        if (activeIssue) {
          const stillExists = currentIssues.find(
            (i) =>
              i.problemText === activeIssue?.problemText &&
              i.offset === activeIssue?.offset,
          );
          if (!stillExists) {
            activeIssue = null;
            anchorRect = null;
            isCardPinned = false;
          } else {
            activeIssue = stillExists;
            anchorRect = highlighter.getAnchorRectForIssue(stillExists.id);
          }
        }

        renderUi();
      } catch {
        if (seq === requestSeq) {
          isLoading = false;
          renderUi();
        }
      }
    };

    const scheduleLintCheck = (el: EditableElement, delayMs = 320) => {
      if (checkTimer !== null) {
        window.clearTimeout(checkTimer);
      }
      isLoading = true;
      renderUi();
      checkTimer = window.setTimeout(() => {
        checkTimer = null;
        runLintCheck(el, false);
      }, delayMs);
    };

    const scheduleLayoutSync = () => {
      if (!activeEl) return;
      if (rafLayoutId !== null) return;
      rafLayoutId = window.requestAnimationFrame(() => {
        rafLayoutId = null;
        if (!activeEl || !activeEl.isConnected) {
          clearActiveField();
          return;
        }
        highlighter.syncScroll(activeEl);
        if (activeIssue) {
          anchorRect = highlighter.getAnchorRectForIssue(activeIssue.id);
        }
        renderUi();
      });
    };

    // Mount isolated Shadow DOM UI
    const ui = await createShadowRootUi(ctx, {
      name: 'grammarcheck-vn-ui',
      position: 'inline',
      anchor: 'body',
      onMount(container) {
        const wrapper = document.createElement('div');
        container.appendChild(wrapper);
        reactRoot = createRoot(wrapper);
        renderUi();
        return reactRoot;
      },
      onRemove(root) {
        root?.unmount();
        reactRoot = null;
      },
    });
    ui.mount();

    // Load initial settings & Chrome AI availability
    try {
      const [settingsRes, aiStatus] = await Promise.all([
        chrome.runtime.sendMessage({
          type: 'GET_SETTINGS',
        } satisfies RuntimeMessage) as Promise<{
          ok: boolean;
          settings?: ExtensionSettings;
        }>,
        getChromeAiAvailability(),
      ]);
      if (settingsRes?.ok && settingsRes.settings) {
        settings = settingsRes.settings;
      }
      chromeAiStatus = aiStatus;
    } catch {
      // Ignore startup errors
    }

    // Listen to settings updates from popup/background
    chrome.runtime.onMessage.addListener((msg: RuntimeMessage) => {
      if (msg.type === 'SETTINGS_UPDATED') {
        settings = msg.settings;
        if (!isEnabledForSite()) {
          highlighter.clear();
          currentIssues = [];
          closeCard();
        } else if (activeEl) {
          runLintCheck(activeEl, true);
        }
      }
    });

    // Track focusin across all inputs/textareas/contenteditable
    document.addEventListener(
      'focusin',
      (e) => {
        const target = resolveEditableTarget(e.target);
        if (!target) {
          // Do not clear if user focused inside our own shadow UI
          const path = e.composedPath();
          const insideOurUi = path.some(
            (n) => n instanceof HTMLElement && n.tagName === 'GRAMMARCHECK-VN-UI',
          );
          if (!insideOurUi && activeEl) {
            clearActiveField();
          }
          return;
        }

        if (activeEl !== target) {
          activeEl = target;
          currentIssues = [];
          closeCard();
        }
        runLintCheck(target, true);
      },
      true,
    );

    document.addEventListener(
      'input',
      (e) => {
        const target = resolveEditableTarget(e.target) ?? activeEl;
        if (!target) return;
        if (activeEl !== target) {
          activeEl = target;
        }
        const extracted = extractDocument(target);
        currentText = extracted.text;
        currentSegments = extracted.segments;
        // Clear stale highlights immediately while typing
        if (currentIssues.length > 0) {
          currentIssues = [];
          highlighter.clear();
          closeCard();
        }
        scheduleLintCheck(target, 320);
      },
      true,
    );

    // Hit-test hover over highlighted error ranges
    let lastMoveCheck = 0;
    document.addEventListener(
      'mousemove',
      (e) => {
        if (!activeEl || currentIssues.length === 0 || isMouseInCard || isCardPinned) {
          return;
        }
        const now = performance.now();
        if (now - lastMoveCheck < 40) return;
        lastMoveCheck = now;

        const hit = highlighter.getIssueAtPoint(e.clientX, e.clientY);
        if (hit) {
          if (activeIssue?.id === hit.issue.id) {
            if (hoverCloseTimer !== null) {
              window.clearTimeout(hoverCloseTimer);
              hoverCloseTimer = null;
            }
            return;
          }
          if (hoverOpenTimer !== null) window.clearTimeout(hoverOpenTimer);
          hoverOpenTimer = window.setTimeout(() => {
            openCardForIssue(hit.issue, hit.rects[0] ?? null, false);
          }, 120);
        } else {
          if (hoverOpenTimer !== null) {
            window.clearTimeout(hoverOpenTimer);
            hoverOpenTimer = null;
          }
          if (activeIssue && !isCardPinned) {
            scheduleCloseCard();
          }
        }
      },
      { passive: true },
    );

    document.addEventListener(
      'click',
      (e) => {
        if (!activeEl || currentIssues.length === 0) return;

        const path = e.composedPath();
        const insideOurUi = path.some(
          (n) => n instanceof HTMLElement && n.tagName === 'GRAMMARCHECK-VN-UI',
        );
        if (insideOurUi) return;

        const hit = highlighter.getIssueAtPoint(e.clientX, e.clientY);
        if (hit) {
          openCardForIssue(hit.issue, hit.rects[0] ?? null, true);
        } else if (activeIssue) {
          closeCard();
        }
      },
      true,
    );

    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && activeIssue) {
          closeCard();
        }
      },
      true,
    );

    // Sync mirror overlay & badge on scroll / resize
    window.addEventListener('scroll', scheduleLayoutSync, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', scheduleLayoutSync, { passive: true });

    ctx.onInvalidated(() => {
      if (checkTimer !== null) window.clearTimeout(checkTimer);
      if (hoverOpenTimer !== null) window.clearTimeout(hoverOpenTimer);
      if (hoverCloseTimer !== null) window.clearTimeout(hoverCloseTimer);
      if (rafLayoutId !== null) window.cancelAnimationFrame(rafLayoutId);
      highlighter.clear();
    });
  },
});

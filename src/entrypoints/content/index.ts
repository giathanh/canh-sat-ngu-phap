import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import type { ChromeAiAvailability } from '../../shared/chrome-ai';
import { isPhrase } from '../../shared/dictionary';
import { getSentenceContext } from '../../shared/language';
import {
  DEFAULT_SETTINGS,
  type CheckTextResponse,
  type EngineStatus,
  type ExtensionSettings,
  type GrammarIssue,
  type IssueSuggestion,
  type LookupWordResponse,
  type RuntimeMessage,
  type TranslateSentencesResponse,
} from '../../shared/types';
import {
  getFocusedField,
  getSiteHosts,
  isChildFrame,
  isFocusInsideFrame,
  waitForFrameUse,
} from './frame';
import { HighlightRenderer } from './highlighter';
import { applyIssueSuggestion } from './replacer';
import {
  getSelectionOffsets,
  pickRewriteTarget,
  type RewriteTarget,
} from './rewrite-target';
import { extractDocument, type TextSegment } from './text-mapper';
import { resolveEditableTarget, type EditableElement } from './tracker';
import { ContentOverlayApp, type OverlayState } from './ui/ContentOverlayApp';
import { findSelectedWord, trackPointer, type TrackedPointer } from './word-selection';
import './style.css';

const UI_HOST_TAG = 'canh-sat-ngu-phap-ui';
const UI_HOST_TAG_UPPER = 'CANH-SAT-NGU-PHAP-UI';

function getIgnoreKey(issue: GrammarIssue): string {
  return issue.contextHash ?? `${issue.offset}:${issue.problemText}:${issue.lintKind}`;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  // Editors such as TinyMCE and CKEditor 4 keep their text in an about:blank or srcdoc frame
  allFrames: true,
  matchOriginAsFallback: true,
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    const isFrame = isChildFrame();
    if (isFrame) {
      await waitForFrameUse(ctx.signal);
      if (ctx.isInvalid) return;
    }

    const siteHosts = getSiteHosts(window.location);
    const highlighter = new HighlightRenderer();
    let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
    let chromeAiStatus: ChromeAiAvailability = 'unavailable';

    let activeEl: EditableElement | null = null;
    let currentText = '';
    let currentSegments: TextSegment[] = [];
    let currentIssues: GrammarIssue[] = [];
    let activeIssue: GrammarIssue | null = null;
    let anchorRect: DOMRect | null = null;
    let rewrite: OverlayState['rewrite'] = null;
    let lookup: OverlayState['lookup'] = null;
    /** Where the looked-up text is now; null when it can no longer be seen. */
    let getLookupAnchor: (() => DOMRect | null) | null = null;
    let lookupSeq = 0;
    /** Where the mouse was last released, which is usually where the selected text is. */
    let lastPointer: TrackedPointer | null = null;
    let isLoading = false;
    let isSkipped = false;
    let isCardPinned = false;
    let isMouseInCard = false;

    let checkTimer: number | null = null;
    let hoverOpenTimer: number | null = null;
    let hoverCloseTimer: number | null = null;
    let rafLayoutId: number | null = null;
    let requestSeq = 0;

    const sessionIgnoredKeys = new Set<string>();
    let reactRoot: Root | null = null;
    let aiStatusChecking = false;
    let lastAiStatusCheckAt = 0;
    const AI_STATUS_REFRESH_MS = 30_000;

    const ensureChromeAiStatus = () => {
      if (chromeAiStatus === 'available' || aiStatusChecking) return;
      const now = Date.now();
      if (now - lastAiStatusCheckAt < AI_STATUS_REFRESH_MS) return;

      aiStatusChecking = true;
      lastAiStatusCheckAt = now;
      chrome.runtime
        .sendMessage({ type: 'GET_ENGINE_STATUS' } satisfies RuntimeMessage)
        .then((statusRes: { ok?: boolean; status?: EngineStatus } | undefined) => {
          if (statusRes?.ok && statusRes.status) {
            chromeAiStatus = statusRes.status.chromeAiStatus;
            renderUi();
          }
        })
        .catch(() => {
          lastAiStatusCheckAt = 0;
        })
        .finally(() => {
          aiStatusChecking = false;
        });
    };

    const isEnabledForSite = (): boolean => {
      if (!settings.enabled) return false;
      return !siteHosts.some((host) => settings.disabledDomains.includes(host));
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
        skipped: isSkipped,
        showBadge,
        activeIssue: enabled ? activeIssue : null,
        anchorRect: enabled ? anchorRect : null,
        sentenceContext,
        showVietnamese: settings.vietnameseExplanation,
        chromeAiStatus,
        rewrite: enabled ? rewrite : null,
        lookup: enabled ? lookup : null,
      };

      reactRoot.render(
        React.createElement(ContentOverlayApp, {
          state,
          onBadgeClick: handleBadgeClick,
          onRewriteClick: handleRewriteClick,
          onRewriteReplace: handleRewriteReplace,
          onApply: handleApplySuggestion,
          onIgnore: handleIgnoreIssue,
          onAddDictionary: handleAddDictionary,
          onCloseCard: closeCard,
          onCloseLookup: closeLookup,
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

    const clearLookup = () => {
      lookupSeq++;
      lookup = null;
      getLookupAnchor = null;
    };

    const closeLookup = () => {
      const wasOpen = lookup !== null;
      clearLookup();
      if (wasOpen) renderUi();
    };

    const translatePhrase = async (
      phrase: string,
    ): Promise<{ translation: string | null; canDownloadTranslator: boolean }> => {
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'TRANSLATE_SENTENCES',
          sentences: [phrase],
        } satisfies RuntimeMessage)) as TranslateSentencesResponse | undefined;
        return {
          translation: res?.translations?.[0] ?? null,
          canDownloadTranslator: Boolean(res?.canDownloadTranslator),
        };
      } catch {
        return { translation: null, canDownloadTranslator: false };
      }
    };

    const openLookup = async () => {
      if (!settings.lookupOnSelect || !isEnabledForSite()) return;
      const selected = findSelectedWord(lastPointer);
      if (!selected) return;

      // Selecting a misspelled word opens its grammar card, but the shortcut asks for the meaning
      if (hoverOpenTimer !== null) {
        window.clearTimeout(hoverOpenTimer);
        hoverOpenTimer = null;
      }
      closeCard();
      const seq = ++lookupSeq;
      let res: LookupWordResponse | undefined;
      try {
        res = (await chrome.runtime.sendMessage({
          type: 'LOOKUP_WORD',
          word: selected.word,
        } satisfies RuntimeMessage)) as LookupWordResponse | undefined;
      } catch {
        // Service worker unreachable, e.g. right after an extension update
      }
      if (seq !== lookupSeq || activeIssue || rewrite || !res?.ok) return;

      let translation: string | null = null;
      let canDownloadTranslator = false;
      if (!res.result && isPhrase(selected.word)) {
        ({ translation, canDownloadTranslator } = await translatePhrase(selected.word));
        if (seq !== lookupSeq || activeIssue || rewrite) return;
      }

      getLookupAnchor = selected.getAnchorRect;
      lookup = {
        word: selected.word,
        source: selected.source,
        result: res.result ?? null,
        translation,
        canDownloadTranslator,
        saved: Boolean(res.saved),
        anchorRect: selected.anchorRect,
      };
      renderUi();
    };

    const closeCard = () => {
      clearLookup();
      rewrite = null;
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

      clearLookup();
      rewrite = null;
      activeIssue = issue;
      anchorRect = resolvedRect;
      isCardPinned = pin;
      renderUi();
    };

    const handleBadgeClick = () => {
      const first = currentIssues[0];
      if (!first || !activeEl) return;

      for (const issue of currentIssues) {
        const rect = highlighter.getAnchorRectForIssue(issue.id);
        if (rect) {
          openCardForIssue(issue, rect, true);
          return;
        }
      }

      if (highlighter.scrollIssueIntoView(activeEl, first.id)) {
        const rect = highlighter.getAnchorRectForIssue(first.id);
        openCardForIssue(first, rect, true);
      }
    };

    const handleRewriteClick = (buttonRect: DOMRect) => {
      if (!activeEl) return;
      const wasOpen = rewrite !== null;
      closeCard();
      if (wasOpen) return;

      const { text, segments } = extractDocument(activeEl);
      rewrite = {
        selection: pickRewriteTarget(text, getSelectionOffsets(activeEl, segments)),
        anchorRect: buttonRect,
      };
      renderUi();
    };

    const handleRewriteReplace = (
      target: RewriteTarget,
      replacement: string,
    ): boolean => {
      if (!activeEl) return false;
      const applied = applyIssueSuggestion(
        activeEl,
        { offset: target.offset, length: target.length, problemText: target.text },
        { kind: 'replace', replacementText: replacement, label: replacement },
      );
      if (applied) {
        closeCard();
        runLintCheck(activeEl, true);
      }
      return applied;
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
      sessionIgnoredKeys.add(getIgnoreKey(issue));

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

    const cancelScheduledLint = () => {
      if (checkTimer !== null) {
        window.clearTimeout(checkTimer);
        checkTimer = null;
      }
    };

    const clearActiveField = () => {
      cancelScheduledLint();
      resizeObserver?.disconnect();
      activeEl = null;
      currentText = '';
      currentSegments = [];
      currentIssues = [];
      isLoading = false;
      isSkipped = false;
      highlighter.clear();
      closeCard();
    };

    const runLintCheck = async (el: EditableElement, immediate = false) => {
      if (immediate) {
        cancelScheduledLint();
      }
      if (!isEnabledForSite()) {
        highlighter.clear();
        currentIssues = [];
        isLoading = false;
        isSkipped = false;
        closeCard();
        return;
      }

      const extracted = extractDocument(el);
      currentText = extracted.text;
      currentSegments = extracted.segments;

      if (currentText.trim().length < 3) {
        currentIssues = [];
        isLoading = false;
        isSkipped = false;
        highlighter.clear();
        closeCard();
        return;
      }

      ensureChromeAiStatus();

      const seq = ++requestSeq;
      if (immediate) {
        isLoading = true;
        renderUi();
      }

      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'CHECK_TEXT',
          text: currentText,
          hostname: siteHosts[0],
        } satisfies RuntimeMessage)) as CheckTextResponse | undefined;

        if (seq !== requestSeq || activeEl !== el) return;

        isLoading = false;
        if (!res || !res.ok || res.disabled) {
          currentIssues = [];
          isSkipped = false;
          highlighter.clear();
          renderUi();
          return;
        }

        isSkipped = Boolean(res.skipped);
        if (isSkipped) {
          currentIssues = [];
          highlighter.clear();
          renderUi();
          return;
        }

        currentIssues = res.issues.filter(
          (issue) => !sessionIgnoredKeys.has(getIgnoreKey(issue)),
        );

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
            const nextAnchor = highlighter.getAnchorRectForIssue(stillExists.id);
            if (!nextAnchor) {
              activeIssue = null;
              anchorRect = null;
              isCardPinned = false;
            } else {
              activeIssue = stillExists;
              anchorRect = nextAnchor;
            }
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
      if (currentText.trim().length >= 3) {
        isLoading = true;
        renderUi();
      } else {
        isLoading = false;
        isSkipped = false;
        renderUi();
      }
      checkTimer = window.setTimeout(() => {
        checkTimer = null;
        runLintCheck(el, false);
      }, delayMs);
    };

    const scheduleLayoutSync = () => {
      if (!activeEl && !lookup) return;
      if (rafLayoutId !== null) return;
      rafLayoutId = window.requestAnimationFrame(() => {
        rafLayoutId = null;
        if (lookup) {
          const rect = getLookupAnchor?.();
          if (rect) lookup = { ...lookup, anchorRect: rect };
          else clearLookup();
        }
        if (!activeEl) {
          renderUi();
          return;
        }
        if (!activeEl.isConnected) {
          clearActiveField();
          return;
        }
        highlighter.syncScroll(activeEl);
        if (rewrite) {
          const rect = activeEl.getBoundingClientRect();
          const top = Math.min(window.innerHeight - 30, Math.max(6, rect.bottom - 28));
          const left = Math.min(window.innerWidth - 36, Math.max(6, rect.right - 32));
          rewrite = {
            ...rewrite,
            anchorRect: new DOMRect(Math.max(6, left - 30), top, 24, 24),
          };
        }
        if (activeIssue) {
          const nextAnchor = highlighter.getAnchorRectForIssue(activeIssue.id);
          if (!nextAnchor) {
            activeIssue = null;
            anchorRect = null;
            isCardPinned = false;
          } else {
            anchorRect = nextAnchor;
          }
        }
        renderUi();
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleLayoutSync())
        : null;

    // Mount isolated Shadow DOM UI
    const ui = await createShadowRootUi(ctx, {
      name: UI_HOST_TAG,
      position: 'inline',
      // The body of an editor frame is the user's document, so nothing may be added to it
      anchor: isFrame ? 'html' : 'body',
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

    // Load initial settings only; keep Offscreen/WASM lazy until user focuses an input
    try {
      const settingsRes = (await chrome.runtime.sendMessage({
        type: 'GET_SETTINGS',
      } satisfies RuntimeMessage)) as {
        ok: boolean;
        settings?: ExtensionSettings;
      };
      if (settingsRes?.ok && settingsRes.settings) {
        settings = settingsRes.settings;
      }
    } catch {
      // Ignore startup errors
    }

    // Listen to settings updates from popup/background
    const onRuntimeMessage = (msg: RuntimeMessage) => {
      if (msg.type === 'SETTINGS_UPDATED') {
        settings = msg.settings;
        if (!isEnabledForSite()) {
          highlighter.clear();
          currentIssues = [];
          closeCard();
          return;
        }
        if (!settings.lookupOnSelect) closeLookup();
        if (activeEl) runLintCheck(activeEl, true);
      } else if (msg.type === 'LOOKUP_SELECTION') {
        // Every frame gets the shortcut, but only the one in use may answer
        if (isFrame ? document.hasFocus() : !isFocusInsideFrame()) void openLookup();
      }
    };
    chrome.runtime.onMessage.addListener(onRuntimeMessage);

    const activateField = (target: EditableElement) => {
      if (activeEl !== target) {
        resizeObserver?.disconnect();
        activeEl = target;
        resizeObserver?.observe(target);
        currentIssues = [];
        isSkipped = false;
        closeCard();
      }
      runLintCheck(target, true);
    };

    // Track focusin across all inputs/textareas/contenteditable (including open Shadow DOM)
    ctx.addEventListener(
      document,
      'focusin',
      (e) => {
        const path = e.composedPath();
        const rawTarget = path[0] ?? e.target;
        const target = resolveEditableTarget(rawTarget);
        if (!target) {
          // Do not clear if user focused inside our own shadow UI
          const insideOurUi = path.some(
            (n) => n instanceof HTMLElement && n.tagName === UI_HOST_TAG_UPPER,
          );
          if (!insideOurUi && activeEl) {
            clearActiveField();
          }
          return;
        }

        activateField(target);
      },
      { capture: true },
    );

    const handleFieldEdit = (e: Event) => {
      if (!isEnabledForSite()) return;
      const rawTarget = e.composedPath()[0] ?? e.target;
      const resolved = resolveEditableTarget(rawTarget);
      const target =
        resolved ??
        (rawTarget instanceof Node && activeEl && activeEl.contains(rawTarget)
          ? activeEl
          : null);
      if (!target) return;
      if (activeEl !== target) {
        resizeObserver?.disconnect();
        activeEl = target;
        resizeObserver?.observe(target);
      }
      const extracted = extractDocument(target);
      currentText = extracted.text;
      currentSegments = extracted.segments;
      // Clear stale highlights immediately while typing
      if (currentIssues.length > 0) {
        currentIssues = [];
        highlighter.clear();
        closeCard();
      } else if (rewrite || lookup) {
        closeCard();
      }
      scheduleLintCheck(target, 320);
    };

    ctx.addEventListener(
      document,
      'input',
      (e) => {
        if ((e as InputEvent).isComposing) return;
        handleFieldEdit(e);
      },
      { capture: true },
    );

    ctx.addEventListener(document, 'compositionend', handleFieldEdit, {
      capture: true,
    });

    // Moving to another frame sends no focusin or click here
    ctx.addEventListener(window, 'blur', () => {
      if (isFrame) {
        // Coming back focuses the field again. It could also be a switch to another tab, so a
        // rewrite the user waited for stays.
        if (!rewrite) clearActiveField();
      } else if (isFocusInsideFrame()) {
        clearActiveField();
      }
    });

    // Leaving the frame sends no further mousemove, so a card opened by hovering would stay
    ctx.addEventListener(
      document,
      'mouseout',
      (e) => {
        if (!(e instanceof MouseEvent) || e.relatedTarget !== null) return;
        if (hoverOpenTimer !== null) {
          window.clearTimeout(hoverOpenTimer);
          hoverOpenTimer = null;
        }
        if (activeIssue && !isCardPinned) scheduleCloseCard();
      },
      { passive: true },
    );

    // Hit-test hover over highlighted error ranges
    let lastMoveCheck = 0;
    ctx.addEventListener(
      document,
      'mousemove',
      (e) => {
        if (!activeEl || currentIssues.length === 0 || isMouseInCard || isCardPinned || rewrite || lookup) {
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

    ctx.addEventListener(
      document,
      'click',
      (e) => {
        if (!(e instanceof MouseEvent)) return;
        if (!activeEl || (currentIssues.length === 0 && !rewrite)) return;

        const path = e.composedPath();
        const insideOurUi = path.some(
          (n) => n instanceof HTMLElement && n.tagName === UI_HOST_TAG_UPPER,
        );
        if (insideOurUi) return;

        const hit = highlighter.getIssueAtPoint(e.clientX, e.clientY);
        if (hit) {
          openCardForIssue(hit.issue, hit.rects[0] ?? null, true);
        } else if (activeIssue || rewrite) {
          closeCard();
        }
      },
      { capture: true },
    );

    // The dictionary card opens with the shortcut (LOOKUP_SELECTION); the mouse only places it
    const isInsideOurUi = (e: Event) =>
      e.composedPath().some((n) => n instanceof HTMLElement && n.tagName === UI_HOST_TAG_UPPER);

    ctx.addEventListener(
      document,
      'mousedown',
      (e) => {
        if (isInsideOurUi(e)) return;
        closeLookup();
      },
      { capture: true },
    );

    ctx.addEventListener(
      document,
      'mouseup',
      (e) => {
        if (!(e instanceof MouseEvent) || e.button !== 0 || isInsideOurUi(e)) return;
        // The event path is gone once dispatch ends, so keep the innermost target
        const target = e.composedPath()[0] ?? null;
        lastPointer = trackPointer({ target, clientX: e.clientX, clientY: e.clientY });
      },
      { capture: true },
    );

    ctx.addEventListener(
      document,
      'keydown',
      (e) => {
        if (e instanceof KeyboardEvent && e.key === 'Escape' && (activeIssue || rewrite || lookup)) {
          closeCard();
        }
      },
      { capture: true },
    );

    // Sync mirror overlay & badge on scroll / resize
    ctx.addEventListener(window, 'scroll', scheduleLayoutSync, {
      capture: true,
      passive: true,
    });
    ctx.addEventListener(window, 'resize', scheduleLayoutSync, { passive: true });

    // The focus that started this frame came before the listeners above
    const focusedField = isFrame ? getFocusedField() : null;
    if (focusedField) activateField(focusedField);

    ctx.onInvalidated(() => {
      if (checkTimer !== null) window.clearTimeout(checkTimer);
      if (hoverOpenTimer !== null) window.clearTimeout(hoverOpenTimer);
      if (hoverCloseTimer !== null) window.clearTimeout(hoverCloseTimer);
      if (rafLayoutId !== null) window.cancelAnimationFrame(rafLayoutId);
      resizeObserver?.disconnect();
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      highlighter.destroy();
    });
  },
});

import React, { useEffect, useState } from 'react';
import {
  downloadChromeAiModel,
  getChromeAiAvailability,
  type ChromeAiAvailability,
} from '../../shared/chrome-ai';
import {
  DEFAULT_SETTINGS,
  type DialectKey,
  type EngineStatus,
  type ExtensionSettings,
  type RuntimeMessage,
} from '../../shared/types';

const DIALECT_LABELS: { value: DialectKey; label: string }[] = [
  { value: 'american', label: 'English (US)' },
  { value: 'british', label: 'English (UK)' },
  { value: 'australian', label: 'English (AU)' },
  { value: 'canadian', label: 'English (CA)' },
  { value: 'indian', label: 'English (IN)' },
];

export default function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [hostname, setHostname] = useState<string>('');
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [newWord, setNewWord] = useState('');
  const [showDict, setShowDict] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modelRequested, setModelRequested] = useState(false);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);

  const aiStatus = engineStatus?.chromeAiStatus;
  const setAiStatus = (chromeAiStatus: ChromeAiAvailability) =>
    setEngineStatus((prev) => (prev ? { ...prev, chromeAiStatus } : prev));

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const rawUrl = tabs[0]?.url;
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          setHostname(parsed.hostname);
        }
      } catch {
        // Ignore special chrome:// URLs
      }
    });

    chrome.runtime
      .sendMessage({ type: 'GET_SETTINGS' } satisfies RuntimeMessage)
      .then((res: { ok?: boolean; settings?: ExtensionSettings }) => {
        if (res?.ok && res.settings) setSettings(res.settings);
      })
      .catch(() => {});

    chrome.runtime
      .sendMessage({ type: 'GET_ENGINE_STATUS' } satisfies RuntimeMessage)
      .then((res: { ok?: boolean; status?: EngineStatus }) => {
        if (res?.ok && res.status) setEngineStatus(res.status);
      })
      .catch(() => {});
  }, []);

  // A download started earlier keeps running after the popup closes, so poll for completion
  useEffect(() => {
    if (aiStatus !== 'downloading') return;
    const timer = setInterval(() => {
      getChromeAiAvailability().then(setAiStatus);
    }, 3000);
    return () => clearInterval(timer);
  }, [aiStatus]);

  const handleDownloadModel = async () => {
    setModelError(null);
    setModelProgress(null);
    setModelRequested(true);
    try {
      // Must stay the first await: create() needs the click's user activation
      await downloadChromeAiModel(setModelProgress);
      setAiStatus('available');
    } catch (err) {
      setModelError(err instanceof Error ? err.message : String(err));
      setAiStatus(await getChromeAiAvailability());
    } finally {
      setModelRequested(false);
    }
  };

  const updateSettings = async (patch: Partial<ExtensionSettings>) => {
    setErrorMsg(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'UPDATE_SETTINGS',
        patch,
      } satisfies RuntimeMessage)) as {
        ok?: boolean;
        settings?: ExtensionSettings;
      };
      if (res?.ok && res.settings) {
        setSettings(res.settings);
      } else {
        setErrorMsg('Không thể lưu cài đặt. Hãy thử lại.');
      }
    } catch {
      setErrorMsg('Mất kết nối với service worker. Hãy thử lại.');
    }
  };

  const isSiteDisabled = Boolean(
    hostname && settings.disabledDomains.includes(hostname),
  );

  const toggleCurrentSite = () => {
    if (!hostname) return;
    const next = isSiteDisabled
      ? settings.disabledDomains.filter((d) => d !== hostname)
      : [...settings.disabledDomains, hostname];
    updateSettings({ disabledDomains: next });
  };

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newWord.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'ADD_DICTIONARY_WORD',
        word: clean,
      } satisfies RuntimeMessage)) as {
        ok?: boolean;
        settings?: ExtensionSettings;
      };
      if (res?.ok && res.settings) {
        setSettings(res.settings);
        setNewWord('');
      } else {
        setErrorMsg('Không thể thêm từ vào từ điển.');
      }
    } catch {
      setErrorMsg('Không thể kết nối tới extension.');
    }
  };

  const handleRemoveWord = async (word: string) => {
    setErrorMsg(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'REMOVE_DICTIONARY_WORD',
        word,
      } satisfies RuntimeMessage)) as {
        ok?: boolean;
        settings?: ExtensionSettings;
      };
      if (res?.ok && res.settings) {
        setSettings(res.settings);
      } else {
        setErrorMsg('Không thể xóa từ khỏi từ điển.');
      }
    } catch {
      setErrorMsg('Không thể kết nối tới extension.');
    }
  };

  return (
    <div className="p-4 space-y-3">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/icons/icon-48.png"
            alt="Cảnh Sát Ngữ Pháp"
            className="w-9 h-9 rounded-xl shadow-sm border border-emerald-200 bg-white object-cover"
          />
          <div>
            <h1 className="text-sm font-bold text-slate-900">
              Cảnh Sát Ngữ Pháp
            </h1>
            <p className="text-[11px] text-slate-500">
              Gấu trúc soi lỗi tiếng Anh 100% Offline
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => updateSettings({ enabled: !settings.enabled })}
          className={`px-2.5 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
            settings.enabled
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-200 text-slate-600'
          }`}
        >
          {settings.enabled ? 'Đang bật' : 'Đã tắt'}
        </button>
      </header>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </div>
      )}

      {hostname && (
        <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center justify-between">
          <div className="min-w-0 pr-2">
            <p className="text-[11px] text-slate-500">Trang hiện tại</p>
            <p className="text-xs font-medium text-slate-800 truncate">
              {hostname}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleCurrentSite}
            className={`shrink-0 px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
              isSiteDisabled
                ? 'bg-slate-100 text-slate-600 border-slate-300'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {isSiteDisabled ? 'Đã tắt ở đây' : 'Đang kiểm tra'}
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="dialect-select"
            className="text-xs font-medium text-slate-700"
          >
            Phương ngữ
          </label>
          <select
            id="dialect-select"
            value={settings.dialect}
            onChange={(e) =>
              updateSettings({ dialect: e.target.value as DialectKey })
            }
            className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-slate-50 text-slate-800"
          >
            {DIALECT_LABELS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between cursor-pointer">
          <span className="text-xs font-medium text-slate-700">
            Giải thích lỗi bằng tiếng Việt
          </span>
          <input
            type="checkbox"
            checked={settings.vietnameseExplanation}
            onChange={(e) =>
              updateSettings({ vietnameseExplanation: e.target.checked })
            }
            className="h-4 w-4 accent-emerald-600 rounded"
          />
        </label>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Trạng thái Engine
        </p>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-700">Harper WASM (Offline)</span>
          {engineStatus === null ? (
            <span className="text-slate-400">Đang kiểm tra...</span>
          ) : engineStatus.harperReady ? (
            <span className="text-emerald-600 font-semibold">Sẵn sàng</span>
          ) : (
            <span className="text-rose-600 font-medium" title={engineStatus.harperError}>
              Lỗi khởi tạo
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-700">Chrome Built-in AI</span>
          {engineStatus === null ? (
            <span className="text-slate-400">...</span>
          ) : engineStatus.chromeAiStatus === 'available' ? (
            <span className="text-violet-600 font-semibold">Sẵn sàng</span>
          ) : modelRequested || engineStatus.chromeAiStatus === 'downloading' ? (
            <span className="text-amber-600 font-medium">Đang tải model</span>
          ) : engineStatus.chromeAiStatus === 'downloadable' ? (
            <span className="text-amber-600 font-medium">Cần tải model</span>
          ) : (
            <span className="text-slate-400">Chưa bật</span>
          )}
        </div>

        {(aiStatus === 'downloadable' || aiStatus === 'downloading') && (
          <div className="space-y-1.5 pt-0.5">
            <p className="text-[11px] text-amber-600 leading-snug">
              {modelRequested || aiStatus === 'downloading'
                ? 'Chrome đang tải Gemini Nano. Bạn có thể đóng popup này, Chrome vẫn tải tiếp.'
                : 'Cần tải Gemini Nano một lần (vài GB) để dùng AI giải thích sâu. Ổ đĩa cần trống ít nhất 22 GB và mạng không giới hạn dung lượng.'}
            </p>
            {modelRequested ? (
              <div className="flex items-center gap-2">
                <progress
                  className="flex-1 h-1.5 accent-violet-600"
                  aria-label="Tiến độ tải Gemini Nano"
                  max={1}
                  value={modelProgress ?? undefined}
                />
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {modelProgress === null
                    ? 'Đang chờ...'
                    : modelProgress >= 1
                      ? 'Đang cài...'
                      : `${Math.floor(modelProgress * 100)}%`}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleDownloadModel}
                className="w-full px-2.5 py-1.5 rounded-md text-xs font-medium bg-violet-600 text-white cursor-pointer"
              >
                {aiStatus === 'downloading' ? 'Xem tiến độ' : 'Tải Gemini Nano'}
              </button>
            )}
          </div>
        )}

        {modelError && (
          <p className="text-[11px] text-rose-600 leading-snug pt-0.5 break-words">
            Không tải được model: {modelError} Xem chi tiết tại{' '}
            <code className="text-[10px] bg-slate-100 px-1 rounded">
              chrome://on-device-internals
            </code>
            .
          </p>
        )}

        {engineStatus && engineStatus.chromeAiStatus === 'unavailable' && (
          <p className="text-[11px] text-slate-400 leading-snug pt-0.5">
            Tùy chọn: bật{' '}
            <code className="text-[10px] bg-slate-100 px-1 rounded">
              #prompt-api-for-gemini-nano
            </code>{' '}
            &amp;{' '}
            <code className="text-[10px] bg-slate-100 px-1 rounded">
              #optimization-guide-on-device-model
            </code>{' '}
            trong <code className="text-[10px]">chrome://flags</code> để dùng AI
            giải thích sâu.
          </p>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
        <button
          type="button"
          onClick={() => setShowDict((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer"
        >
          <span>Từ điển cá nhân ({settings.userDictionary.length})</span>
          <span className="text-slate-400">{showDict ? '▲' : '▼'}</span>
        </button>

        {showDict && (
          <div className="space-y-2 pt-1">
            <form onSubmit={handleAddWord} className="flex gap-1.5">
              <input
                type="text"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                placeholder="Thêm từ (VD: Lerd)..."
                className="flex-1 text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="px-2.5 py-1 bg-slate-900 text-white text-xs rounded-md font-medium cursor-pointer"
              >
                Thêm
              </button>
            </form>

            {settings.userDictionary.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                Chưa có từ nào trong từ điển cá nhân.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {settings.userDictionary.map((word) => (
                  <span
                    key={word}
                    className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded-full"
                  >
                    {word}
                    <button
                      type="button"
                      onClick={() => handleRemoveWord(word)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Xóa ${word}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

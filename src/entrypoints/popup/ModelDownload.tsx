import React, { useEffect, useRef, useState } from 'react';
import type { ChromeAiAvailability } from '../../shared/chrome-ai';

interface ModelDownloadProps {
  label: string;
  /** Name used in sentences and on the button, e.g. "Gemini Nano". */
  modelName: string;
  description: string;
  unavailableLabel: string;
  status: ChromeAiAvailability | null;
  onStatusChange: (status: ChromeAiAvailability) => void;
  checkStatus: () => Promise<ChromeAiAvailability>;
  download: (onProgress: (fraction: number) => void) => Promise<void>;
}

export function ModelDownload({
  label,
  modelName,
  description,
  unavailableLabel,
  status,
  onStatusChange,
  checkStatus,
  download,
}: ModelDownloadProps) {
  const [requested, setRequested] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checkStatusRef = useRef(checkStatus);
  const onStatusChangeRef = useRef(onStatusChange);

  useEffect(() => {
    checkStatusRef.current = checkStatus;
    onStatusChangeRef.current = onStatusChange;
  });

  // A download started earlier keeps running after the popup closes, so poll for completion
  useEffect(() => {
    if (status !== 'downloading') return;
    const timer = setInterval(() => {
      checkStatusRef
        .current()
        .then((next) => onStatusChangeRef.current(next))
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [status]);

  const handleDownload = async () => {
    setError(null);
    setProgress(null);
    setRequested(true);
    try {
      // Must stay the first await: create() needs the click's user activation
      await download(setProgress);
      onStatusChange('available');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      onStatusChange(await checkStatus());
    } finally {
      setRequested(false);
    }
  };

  const isDownloading = requested || status === 'downloading';

  return (
    <>
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-700">{label}</span>
        {status === null ? (
          <span className="text-slate-400">...</span>
        ) : status === 'available' ? (
          <span className="text-violet-600 font-semibold">Sẵn sàng</span>
        ) : isDownloading ? (
          <span className="text-amber-600 font-medium">Đang tải</span>
        ) : status === 'downloadable' ? (
          <span className="text-amber-600 font-medium">Cần tải</span>
        ) : (
          <span className="text-slate-400">{unavailableLabel}</span>
        )}
      </div>

      {(status === 'downloadable' || status === 'downloading') && (
        <div className="space-y-1.5 pt-0.5">
          <p className="text-[11px] text-amber-600 leading-snug">
            {isDownloading
              ? `Chrome đang tải ${modelName}. Bạn có thể đóng popup này, Chrome vẫn tải tiếp.`
              : description}
          </p>
          {requested ? (
            <div className="flex items-center gap-2">
              <progress
                className="flex-1 h-1.5 accent-violet-600"
                aria-label={`Tiến độ tải ${modelName}`}
                max={1}
                value={progress ?? undefined}
              />
              <span className="text-[11px] text-slate-500 tabular-nums">
                {progress === null
                  ? 'Đang chờ...'
                  : progress >= 1
                    ? 'Đang cài...'
                    : `${Math.floor(progress * 100)}%`}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleDownload}
              className="w-full px-2.5 py-1.5 rounded-md text-xs font-medium bg-violet-600 text-white cursor-pointer"
            >
              {status === 'downloading' ? 'Xem tiến độ' : `Tải ${modelName}`}
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="text-[11px] text-rose-600 leading-snug pt-0.5 break-words">
          Không tải được {modelName}: {error}
        </p>
      )}
    </>
  );
}

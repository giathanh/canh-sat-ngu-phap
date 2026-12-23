import React, { useRef, useState } from 'react';
import type { SavedWord } from '../../shared/vocabulary';
import {
  createBackup,
  getBackupFileName,
  MAX_BACKUP_BYTES,
  parseBackup,
  type BackupError,
} from '../../shared/vocabulary-backup';

const ERROR_TEXT: Record<BackupError, string> = {
  invalid: 'Không đọc được file này. Hãy chọn file .json đã xuất từ trang này.',
  'newer-version': 'File này được xuất từ bản extension mới hơn. Hãy cập nhật extension rồi nhập lại.',
};

function downloadBackup(words: SavedWord[]) {
  const now = Date.now();
  const url = URL.createObjectURL(
    new Blob([createBackup(words, now)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = getBackupFileName(now);
  link.click();
  // The download still reads the URL right after the click
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

interface BackupControlsProps {
  words: SavedWord[];
  /** Resolves to false when the words could not be saved. */
  onImport: (words: SavedWord[]) => Promise<boolean>;
}

/** Saves the word list to a file and reads it back, e.g. after reinstalling the extension. */
export function BackupControls({ words, onImport }: BackupControlsProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const importFile = async (file: File) => {
    const fail = (error: BackupError) => setMessage({ text: ERROR_TEXT[error], isError: true });
    setMessage(null);
    if (file.size > MAX_BACKUP_BYTES) return fail('invalid');
    let text: string;
    try {
      text = await file.text();
    } catch {
      return fail('invalid');
    }
    const backup = parseBackup(text);
    if (!backup.ok) return fail(backup.error);
    if (backup.words.length === 0) {
      setMessage({ text: 'File này không có từ nào.', isError: false });
      return;
    }

    const known = new Set(words.map((item) => item.word));
    const added = backup.words.filter((item) => !known.has(item.word)).length;
    const existing = backup.words.length - added;
    // The page shows the reason when saving fails
    if (!(await onImport(backup.words))) return;
    setMessage({
      text: `Đã thêm ${added} từ.${existing > 0 ? ` ${existing} từ đã có sẵn trong danh sách.` : ''}`,
      isError: false,
    });
  };

  return (
    <div className="backup">
      {words.length > 0 && (
        <button
          type="button"
          className="link"
          title="Lưu danh sách từ và lịch ôn ra file, vì gỡ extension sẽ xóa hết"
          onClick={() => downloadBackup(words)}
        >
          Xuất ra file
        </button>
      )}
      <button
        type="button"
        className="link"
        title="Thêm từ trong file đã xuất vào danh sách, không xóa từ đang có"
        disabled={isImporting}
        onClick={() => inputRef.current?.click()}
      >
        Nhập từ file
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Chọn file từ vựng đã xuất"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Lets the user pick the same file again
          e.target.value = '';
          if (!file) return;
          setIsImporting(true);
          void importFile(file).finally(() => setIsImporting(false));
        }}
      />
      <span role={message?.isError ? 'alert' : 'status'} className={message?.isError ? 'backup-error' : ''}>
        {message?.text}
      </span>
    </div>
  );
}

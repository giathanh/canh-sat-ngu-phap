# Privacy Policy — Cảnh Sát Ngữ Pháp

_Last updated: 2026-12-23_

## Overview

**Cảnh Sát Ngữ Pháp** is an offline-first Chrome extension that checks English spelling and grammar inside editable fields on web pages and explains issues in Vietnamese. It also shows the Vietnamese meaning of an English word you select on a page.

## Data Collection & Processing

- **No remote servers / No data transmission:** All text analysis runs 100% locally inside your browser using the bundled `harper.js` WebAssembly engine (in an offscreen document) and, optionally, Chrome's built-in on-device AI (Gemini Nano and the Translator API) when enabled by you. The extension does not send, upload, or share any text you type to external servers.
- **Word lookup:** When you select a word and press the lookup shortcut, it is looked up in a dictionary bundled with the extension. Pronunciation uses only voices installed on your device. Neither the word nor the surrounding text leaves your browser.
- **No tracking or analytics:** The extension does not collect browsing history, personal information, telemetry, or analytics.
- **Local settings storage:** User preferences (extension enabled/disabled state, disabled domains, preferred English dialect, Vietnamese explanation toggle, word lookup toggle, personal dictionary words, and ignored issue hashes) and the words you choose to save for review, with their review schedule and the sentence of the page around each word, are stored locally in your browser via `chrome.storage.local` and never leave your device. The sentence is kept only when you press the save button, never for text you type in a field, and is deleted together with the word.
- **Export and import:** When you press the export button, your saved words, with their sentences and review schedule, are written to a file on your device. The extension does not send that file anywhere, and reads a file only when you choose one to import.

## Permissions Used

- `storage`: Stores your extension settings, personal dictionary, saved words, and ignored lint hashes locally in `chrome.storage.local`.
- `offscreen`: Runs the bundled `harper.js` WebAssembly grammar linter in an isolated offscreen document.
- `activeTab`: Reads the hostname of the currently active tab when you open the extension popup so you can enable or disable checking for that site.
- Host access (`<all_urls>`): Injects the content script so the extension can detect editable inputs (`input`, `textarea`, `contenteditable`), underline spelling/grammar issues, apply your chosen corrections, and show the meaning of a word you select, all locally.

## Contact

If you have questions about this Privacy Policy, please open an issue in the project repository.

---

# Chính sách Quyền riêng tư — Cảnh Sát Ngữ Pháp

- **Xử lý 100% cục bộ (Offline):** Toàn bộ quá trình kiểm tra chính tả và ngữ pháp chạy trực tiếp trên trình duyệt thông qua WebAssembly (`harper.js`) và tùy chọn AI tích hợp sẵn trên thiết bị (Chrome Built-in AI gồm Gemini Nano và Translator API). Extension **không gửi** nội dung bạn gõ ra bất kỳ máy chủ bên ngoài nào.
- **Tra từ:** Khi bạn bôi đen từ hoặc cụm từ rồi nhấn phím tắt tra từ, nó được tra trong từ điển đóng gói sẵn, cụm từ chưa có thì được dịch bằng Translator API chạy trên máy; phát âm chỉ dùng giọng đọc cài trên máy. Từ đó và đoạn văn xung quanh không rời khỏi trình duyệt.
- **Không thu thập dữ liệu:** Không theo dõi lịch sử duyệt web, không thu thập dữ liệu cá nhân hay phân tích hành vi.
- **Lưu trữ cục bộ:** Cài đặt, từ điển cá nhân, từ vựng đã lưu (kèm lịch ôn và câu trên trang web chứa từ đó) và danh sách lỗi đã bỏ qua chỉ được lưu trên máy của bạn qua `chrome.storage.local`. Câu gốc chỉ được lưu khi bạn bấm “Lưu từ”, không lưu từ nội dung bạn gõ trong ô nhập, và bị xóa cùng với từ.
- **Xuất và nhập file:** Khi bạn bấm “Xuất ra file”, từ đã lưu cùng câu gốc và lịch ôn được ghi vào một file trên máy của bạn. Extension không gửi file này đi đâu và chỉ đọc file mà bạn chọn để nhập.

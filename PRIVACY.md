# Privacy Policy — Cảnh Sát Ngữ Pháp

_Last updated: 2026-12-18_

## Overview

**Cảnh Sát Ngữ Pháp** is an offline-first Chrome extension that checks English spelling and grammar inside editable fields on web pages and explains issues in Vietnamese.

## Data Collection & Processing

- **No remote servers / No data transmission:** All text analysis runs 100% locally inside your browser using the bundled `harper.js` WebAssembly engine (in an offscreen document) and, optionally, Chrome's built-in on-device AI (Gemini Nano and the Translator API) when enabled by you. The extension does not send, upload, or share any text you type to external servers.
- **No tracking or analytics:** The extension does not collect browsing history, personal information, telemetry, or analytics.
- **Local settings storage:** User preferences (extension enabled/disabled state, disabled domains, preferred English dialect, Vietnamese explanation toggle, personal dictionary words, and ignored issue hashes) are stored locally in your browser via `chrome.storage.local` and never leave your device.

## Permissions Used

- `storage`: Stores your extension settings, personal dictionary, and ignored lint hashes locally in `chrome.storage.local`.
- `offscreen`: Runs the bundled `harper.js` WebAssembly grammar linter in an isolated offscreen document.
- `activeTab`: Reads the hostname of the currently active tab when you open the extension popup so you can enable or disable checking for that site.
- Host access (`<all_urls>`): Injects the content script so the extension can detect editable inputs (`input`, `textarea`, `contenteditable`), underline spelling/grammar issues, and apply your chosen corrections locally.

## Contact

If you have questions about this Privacy Policy, please open an issue in the project repository.

---

# Chính sách Quyền riêng tư — Cảnh Sát Ngữ Pháp

- **Xử lý 100% cục bộ (Offline):** Toàn bộ quá trình kiểm tra chính tả và ngữ pháp chạy trực tiếp trên trình duyệt thông qua WebAssembly (`harper.js`) và tùy chọn AI tích hợp sẵn trên thiết bị (Chrome Built-in AI gồm Gemini Nano và Translator API). Extension **không gửi** nội dung bạn gõ ra bất kỳ máy chủ bên ngoài nào.
- **Không thu thập dữ liệu:** Không theo dõi lịch sử duyệt web, không thu thập dữ liệu cá nhân hay phân tích hành vi.
- **Lưu trữ cục bộ:** Cài đặt, từ điển cá nhân và danh sách lỗi đã bỏ qua chỉ được lưu trên máy của bạn qua `chrome.storage.local`.

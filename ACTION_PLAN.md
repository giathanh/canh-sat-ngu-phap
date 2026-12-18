# Action Plan & Checklist Triển Khai (Đối ứng với `PLAN.md`)

Tài liệu này chia nhỏ từng giai đoạn trong [PLAN.md](./PLAN.md) thành các đầu việc cụ thể, file cần tạo và tiêu chí nghiệm thu (**Definition of Done**) để theo dõi tiến độ từ lúc khởi tạo đến khi cài đặt dùng thật trên Chrome.

## Tổng quan tiến độ

| Giai đoạn | Mục tiêu chính | Số task | Trạng thái |
| :--- | :--- | :---: | :--- |
| **Giai đoạn 1** | Khởi tạo dự án WXT & Kết nối Harper WASM + VI Explainer | 5 | ✅ Đã hoàn thành code & build |
| **Giai đoạn 2** | Phát hiện ô nhập liệu (`ElementTracker`) & Vẽ gạch chân lỗi | 5 | ✅ Đã hoàn thành code & unit test |
| **Giai đoạn 3** | Shadow DOM UI (Badge + Suggestion Card VI) & 1-Click Apply | 5 | ✅ Đã hoàn thành code |
| **Giai đoạn 4** | Popup điều khiển, Chrome Built-in AI, Testing & Đóng gói | 5 | 🟡 Đã xong 4/5 (còn test trình duyệt thực tế) |

---

## Giai đoạn 1: Khởi tạo dự án & Core Grammar Engine

### Checklist công việc
- [x] **Task 1.1 — Khởi tạo dự án WXT + React + TypeScript + Tailwind CSS**
  - Khởi tạo project trong `clone-grammarly-ext`, cấu hình `package.json`, `tsconfig.json`, Tailwind CSS.
  - Cấu hình `wxt.config.ts` cho Manifest V3: quyền `storage`, `offscreen`, `activeTab`, và `content_security_policy.extension_pages` hỗ trợ `'wasm-unsafe-eval'`.
  - **Deliverables**: `package.json`, `wxt.config.ts`, `tsconfig.json`.
- [x] **Task 1.2 — Định nghĩa kiểu dữ liệu & hợp đồng giao tiếp (Messaging)**
  - Định nghĩa `GrammarIssue`, `IssueCategory` (`spelling` | `grammar` | `punctuation` | `style`), `CheckRequest`, `CheckResponse`, `ExtensionSettings`.
  - Xây dựng helper gửi/nhận message có định kiểu chặt chẽ giữa Content Script ↔ Background ↔ Offscreen.
  - **Deliverables**: `src/shared/types.ts`.
- [x] **Task 1.3 — Tích hợp Harper WASM trong Offscreen Document**
  - Cài đặt `harper.js` và tạo Offscreen Document để khởi tạo `LocalLinter` (giữ WASM sống ổn định, không bị chặn bởi CSP trang web).
  - Xử lý khởi tạo lazy + auto-recreate nếu Offscreen bị Chrome đóng.
  - **Deliverables**: `src/entrypoints/offscreen/index.html`, `src/entrypoints/offscreen/main.ts`.
- [x] **Task 1.4 — Xây dựng bộ giải thích lỗi tiếng Việt offline (`vi-explainer`)**
  - Ánh xạ toàn bộ `lint_kind` chính của Harper sang nhãn tiếng Việt và màu sắc tương ứng.
  - Xây dựng bộ rule mẫu chuyển các thông điệp lỗi phổ biến (`a/an`, spelling, capitalization, repeated words, punctuation, agreement...) sang câu giải thích tiếng Việt tự nhiên, kèm giữ nguyên văn tiếng Anh để tham khảo.
  - **Deliverables**: `src/shared/vi-explainer.ts`.
- [x] **Task 1.5 — Background Router & LRU Cache theo câu**
  - Điều phối message `CHECK_TEXT` từ Content Script sang Offscreen, áp dụng LRU cache (tối đa ~500 câu) để tránh lint lại đoạn văn không đổi.
  - **Deliverables**: `src/entrypoints/background.ts`, `src/shared/cache.ts`.

### Tiêu chí nghiệm thu & Kiểm thử Giai đoạn 1
- `pnpm build` thành công không lỗi TypeScript hay lỗi đóng gói WASM.
- Load extension vào Chrome không có lỗi CSP ở Service Worker / Offscreen Console.
- Gửi thử câu mẫu `"This is an test sentence with a speling eror."` qua Background trả về đúng danh sách `GrammarIssue[]` kèm nhãn & giải thích tiếng Việt trong `< 50ms`.

---

## Giai đoạn 2: Phát hiện ô nhập liệu & Vẽ gạch chân lỗi

### Checklist công việc
- [x] **Task 2.1 — Tạo trang kiểm thử cục bộ (`playground.html`)**
  - Gồm đủ 4 loại vùng nhập liệu: `<input type="text">`, `<textarea>`, `<div contenteditable="true">` (nhiều đoạn/format), và các trường cần bỏ qua (`password`, `email`, `<code>`).
  - Có sẵn các đoạn tiếng Anh chứa nhiều dạng lỗi (chính tả, mạo từ, lặp từ, viết hoa, dấu câu).
  - **Deliverables**: `public/playground.html`.
- [x] **Task 2.2 — Bộ nhận diện & theo dõi ô nhập liệu (`ElementTracker`)**
  - Lắng nghe `focusin`, `input`, `scroll`, `resize` và `MutationObserver` cho DOM động.
  - Bộ lọc an toàn: bỏ qua `input[type="password"]`, `email`, `url`, `search`, thẻ `readonly`/`disabled`, ô `< 3` ký tự, editor code (`Monaco`, `CodeMirror`, `Ace`).
  - Debounce `300ms` khi đang gõ trước khi gửi yêu cầu kiểm tra.
  - **Deliverables**: `src/entrypoints/content/tracker.ts`.
- [x] **Task 2.3 — Ánh xạ vị trí văn bản (`TextMapper`)**
  - Viết bộ chuyển đổi 2 chiều giữa `plainTextOffset` và `{ node: Text, offset: number }` / `DOM Range` cho `contenteditable` nhiều thẻ con (`<p>`, `<div>`, `<br>`, `<span>`).
  - **Deliverables**: `src/entrypoints/content/text-mapper.ts`.
- [x] **Task 2.4 — Bộ vẽ gạch chân cho `contenteditable` (CSS Custom Highlight API)**
  - Đăng ký `CSS.highlights` với 3 nhóm màu:
    - `gc-spelling`: gạch chân đỏ (`#ef4444`)
    - `gc-grammar`: gạch chân cam/đỏ đậm (`#f97316`)
    - `gc-style`: gạch chân xanh dương (`#3b82f6`)
  - Cập nhật & xóa highlight sạch sẽ khi text đổi hoặc khi blur.
  - **Deliverables**: `src/entrypoints/content/highlighter.ts`.
- [x] **Task 2.5 — Bộ vẽ gạch chân cho `<textarea>` & `<input>` (Mirror Overlay)**
  - Tạo lớp phủ mirror đồng bộ chính xác `font`, `padding`, `border`, `line-height`, `word-wrap`, `scrollTop`, `scrollLeft` với thẻ gốc.
  - Đảm bảo `pointer-events: none` cho lớp nền để không cản trở chọn chữ/gõ phím.
  - **Deliverables**: `src/entrypoints/content/highlighter.ts` (nhánh mirror overlay).

### Tiêu chí nghiệm thu & Kiểm thử Giai đoạn 2
- Gõ lỗi tiếng Anh trên cả `<textarea>`, `<input type="text">` và `contenteditable` tại `playground.html` đều hiện gạch chân đúng vị trí từ bị sai.
- Cuộn dọc/ngang trong `<textarea>` hoặc resize cửa sổ trình duyệt: đường gạch chân vẫn khớp vị trí chữ, không bị lệch.
- Gõ vào `input[type="password"]` không kích hoạt kiểm tra và không hiển thị gạch chân.

---

## Giai đoạn 3: Giao diện gợi ý sửa lỗi (Shadow DOM) & 1-Click Apply

### Checklist công việc
- [x] **Task 3.1 — Mount Shadow DOM UI trong Content Script**
  - Sử dụng `createShadowRootUi()` của WXT kết hợp Tailwind CSS bên trong Shadow Root để giao diện không bị CSS của Gmail/GitHub/LinkedIn ảnh hưởng.
  - **Deliverables**: `src/entrypoints/content/index.ts`, `src/entrypoints/content/style.css`.
- [x] **Task 3.2 — Status Badge góc dưới ô nhập liệu (`StatusBadge.tsx`)**
  - Hiển thị trạng thái: đang kiểm tra (spinner), không có lỗi (dấu tích xanh), có `N` lỗi (vòng tròn đỏ hiển thị số lỗi).
  - Bấm vào badge mở danh sách/nhảy tới lỗi đầu tiên; tự ẩn khi rời ô nhập liệu.
  - **Deliverables**: `src/entrypoints/content/ui/StatusBadge.tsx`.
- [x] **Task 3.3 — Popover Suggestion Card giải thích tiếng Việt (`SuggestionCard.tsx`)**
  - Định vị bằng `@floating-ui/dom` khi người dùng hover hoặc click vào vùng từ bị gạch chân.
  - Nội dung card: badge loại lỗi tiếng Việt, từ sai → các nút gợi ý thay thế (bấm là sửa ngay), giải thích ngữ pháp bằng tiếng Việt, nút **Bỏ qua (Ignore)** và nút **Thêm vào từ điển**.
  - **Deliverables**: `src/entrypoints/content/ui/SuggestionCard.tsx`.
- [x] **Task 3.4 — Bộ thay thế văn bản an toàn (`SafeTextReplacer`)**
  - Cho `<textarea>` / `<input>`: ưu tiên `setSelectionRange` + `document.execCommand('insertText')` để giữ Undo stack (`Ctrl/Cmd + Z`) và kích hoạt sự kiện cho React/Vue controlled inputs (fallback `setRangeText` + dispatch `InputEvent`).
  - Cho `contenteditable`: chọn đúng `Range` qua `Selection API` rồi gọi `execCommand('insertText')` / `beforeinput` để tương thích Gmail, GitHub, LinkedIn, Notion.
  - **Deliverables**: `src/entrypoints/content/replacer.ts`.
- [x] **Task 3.5 — Lưu từ bỏ qua & Từ điển cá nhân**
  - Khi bấm **Bỏ qua**: ẩn lỗi đó trong phiên làm việc hiện tại.
  - Khi bấm **Thêm vào từ điển**: lưu vào `chrome.storage.local` và truyền xuống Harper để không báo lỗi từ đó nữa.
  - **Deliverables**: cập nhật `background.ts`, `offscreen/main.ts`, `SuggestionCard.tsx`.

### Tiêu chí nghiệm thu & Kiểm thử Giai đoạn 3
- Click vào gợi ý trên Suggestion Card sửa đúng từ bị lỗi, các từ xung quanh không bị mất hay nhảy con trỏ.
- Bấm `Cmd+Z` / `Ctrl+Z` ngay sau khi sửa 1-click có thể hoàn tác lại từ cũ.
- Thêm một từ riêng (ví dụ tên thương hiệu hoặc tên tiếng Việt như `"Lerd"`, `"Thanh"`) vào từ điển → gạch chân biến mất ngay lập tức và không báo lại sau khi reload trang.

---

## Giai đoạn 4: Chrome Built-in AI, Popup Điều Khiển, Kiểm thử & Đóng gói

### Checklist công việc
- [x] **Task 4.1 — Tích hợp Chrome Built-in AI tùy chọn (`chrome-ai.ts`)**
  - Tự động phát hiện API Gemini Nano cục bộ (`LanguageModel.availability()`).
  - Nếu khả dụng: hiển thị thêm nút **"Giải thích chi tiết (AI)"** trên Suggestion Card để sinh giải thích ngữ pháp theo ngữ cảnh bằng tiếng Việt (kèm cache kết quả).
  - Nếu không khả dụng: ẩn nút hoặc hiển thị trạng thái chưa bật trong Popup, không gây lỗi console.
  - **Deliverables**: `src/shared/chrome-ai.ts`.
- [x] **Task 4.2 — Giao diện Extension Popup (`popup/App.tsx`)**
  - Công tắc **Bật/Tắt toàn cục** và **Bật/Tắt riêng cho website hiện tại** (theo hostname).
  - Bảng trạng thái Engine:
    - Harper WASM: Sẵn sàng (Offline)
    - Chrome Built-in AI: Sẵn sàng / Chưa kích hoạt (kèm hướng dẫn bật flag Chrome).
  - Nút mở nhanh danh sách từ điển cá nhân (xem/xóa từ đã thêm).
  - **Deliverables**: `src/entrypoints/popup/index.html`, `src/entrypoints/popup/App.tsx`.
- [x] **Task 4.3 — Viết Unit Test (Vitest)**
  - Test `vi-explainer.ts`: đảm bảo mọi `lint_kind` trả về nhãn & câu giải thích tiếng Việt hợp lệ.
  - Test `text-mapper.ts`: test mapping offset với DOM lồng nhau nhiều thẻ `<p>`, `<br>`, emoji/UTF-16.
  - Test `cache.ts`: test eviction khi vượt quá giới hạn LRU.
  - **Deliverables**: `tests/vi-explainer.test.ts`, `tests/text-mapper.test.ts`, `tests/cache.test.ts`.
- [ ] **Task 4.4 — Kiểm thử thực tế trên website phổ biến (Manual & Playwright)**
  - Chạy kiểm thử tự động trên `playground.html` bằng Playwright với extension đã build.
  - Kiểm tra thực tế ít nhất 4 trang web: **Gmail** (soạn email), **GitHub** (comment/issue), **LinkedIn** (viết bài), **Google/Web forms** (`textarea`).
- [x] **Task 4.5 — Build đóng gói & Hướng dẫn sử dụng (`README.md`)**
  - Chạy `pnpm build` & `pnpm zip` tạo bản phân phối `.output/chrome-mv3`.
  - Viết `README.md` ngắn gọn hướng dẫn cài đặt `Load unpacked` trên Chrome và cách bật Chrome Built-in AI (nếu muốn dùng thêm Gemini Nano).
  - **Deliverables**: `README.md`, `.output/chrome-mv3/`.

### Tiêu chí nghiệm thu & Kiểm thử Giai đoạn 4
- `pnpm test` (Vitest) đạt 100% pass.
- `pnpm build` không có warning/error nghiêm trọng.
- Cài đặt `.output/chrome-mv3` qua `chrome://extensions` hoạt động mượt trên Chrome, tắt ở domain A thì không chạy trên domain A nhưng vẫn chạy bình thường trên domain B.

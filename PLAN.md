# Kế hoạch triển khai: English Grammar Checker Extension (100% Offline & Miễn phí)

## 1. Phạm vi & Kiến trúc đã chốt

- **Mục tiêu**: Dùng cá nhân / MVP gọn nhẹ, **không cần Backend**, **không cần API Key**, dữ liệu không rời khỏi máy.
- **Core Engine**: **Harper (`harper.js` — Rust/WASM)** chạy cục bộ hoàn toàn offline (< 15ms) + **Chrome Built-in AI (Gemini Nano)** dạng *progressive enhancement* (tự động kích hoạt nếu trình duyệt hỗ trợ, tự fallback nếu không).
- **Tính năng MVP**:
  1. Kiểm tra chính tả & ngữ pháp tiếng Anh tức thì trên `<textarea>`, `<input type="text">` và `contenteditable` (Gmail, GitHub, LinkedIn, Notion, Facebook...).
  2. Gạch chân phân loại lỗi theo màu sắc trực tiếp trên ô nhập liệu + badge đếm lỗi ở góc dưới.
  3. Popover gợi ý sửa lỗi **1-click Apply** (giữ nguyên Undo stack) + nút **Bỏ qua (Ignore)**.
  4. **Giải thích lỗi ngữ pháp bằng tiếng Việt** theo cơ chế 2 lớp:
     - **Lớp tức thì (0ms — luôn hoạt động)**: Bộ chuyển ngữ & giải thích ngữ pháp tiếng Việt dựa trên `lint_kind` và mẫu quy tắc của Harper (chính tả, mạo từ `a/an`, viết hoa, lặp từ, dấu câu, hòa hợp chủ-vị...).
     - **Lớp thông minh (khi có Chrome Built-in AI)**: Khi người dùng mở thẻ lỗi (hoặc bấm "Giải thích chi tiết"), Gemini Nano chạy cục bộ sẽ giải thích ngữ cảnh cụ thể bằng tiếng Việt tự nhiên.

---

## 2. Tech Stack & Công cụ cụ thể

| Thành phần | Công cụ | Lý do chọn |
| :--- | :--- | :--- |
| **Extension Framework** | **WXT** (Manifest V3) | Hỗ trợ TypeScript, Vite HMR, `createShadowRootUi()` cô lập CSS sạch sẽ, quản lý manifest & WASM CSP gọn gàng. |
| **UI Library** | **React 19 + TypeScript + Tailwind CSS** | Gọn nhẹ, xây dựng Suggestion Card, Status Badge và Popup Settings nhanh. |
| **Offline Grammar Engine** | **`harper.js`** (WebAssembly) | Bộ kiểm tra ngữ pháp tiếng Anh viết bằng Rust, chạy offline 100%, phản hồi ~5–15ms, miễn phí & mã nguồn mở. |
| **Local AI (Tùy chọn)** | **Chrome Built-in AI** (`LanguageModel` / `Proofreader` API) | Chạy Gemini Nano ngay trên máy để giải thích ngữ pháp tiếng Việt sâu hơn & bắt thêm lỗi ngữ cảnh khi có sẵn. |
| **Popup Positioning** | **`@floating-ui/dom`** | Căn chỉnh thẻ gợi ý bám sát từ bị gạch chân, tự chống tràn mép màn hình. |
| **Highlighting** | **CSS Custom Highlight API** + **Mirror Overlay** | Không chèn thẻ `<span>` vào DOM trang web → tránh lỗi con trỏ trên Gmail/Notion/LinkedIn. |
| **Testing** | **Vitest** + **Playwright** | Test logic offset/translator và kiểm thử thực tế trên Chrome với trang `playground.html`. |

> [!IMPORTANT]
> **Lưu ý kỹ thuật Manifest V3 cho WASM**:
> - Phải khai báo `content_security_policy.extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';"` trong `wxt.config.ts`.
> - Chạy **Harper WASM** trong **Offscreen Document** (hoặc Background Worker) để tái sử dụng bộ nhớ WASM mượt mà và tránh bị CSP của từng trang web chặn nạp file `.wasm`.

---

## 3. Kiến trúc luồng dữ liệu

```mermaid
flowchart LR
    subgraph Page["Trang web (Content Script)"]
        Field["Input / Textarea / ContentEditable"]
        Mapper["ElementTracker & TextMapper\n(Offset <-> DOM Range)"]
        HL["HighlightRenderer\n(CSS.highlights / Mirror Div)"]
        Card["Shadow DOM UI\n(Badge + Suggestion Card VI)"]
        Replacer["SafeTextReplacer\n(1-Click Apply + Undo)"]
    end

    subgraph Ext["Extension Background & Offscreen"]
        BG["Background Service Worker\n(Message Router & Cache)"]
        Harper["Offscreen / Worker\n(Harper WASM Linter)"]
        ViMap["Offline VI Explainer\n(Rule & LintKind -> Tiếng Việt)"]
        Nano["Chrome Built-in AI\n(Gemini Nano - Optional)"]
        Store["chrome.storage.local\n(Bật/tắt, Từ bỏ qua, AI status)"]
    end

    Field -->|"input / focusin (debounce 300ms)"| Mapper
    Mapper -->|"CHECK_TEXT"| BG
    BG --> Harper
    Harper --> ViMap
    BG -.->|"On-demand khi mở card"| Nano
    BG -->|"GrammarIssue[]"| HL
    HL --> Card
    Card -->|"Accept"| Replacer
    Replacer --> Field
    BG <--> Store
```

---

## 4. Cấu trúc dự án dự kiến

```text
clone-grammarly-ext/
├── wxt.config.ts                    # Cấu hình WXT, Manifest V3, wasm-unsafe-eval
├── package.json
├── public/
│   └── playground.html              # Trang test cục bộ (textarea, input, contenteditable)
└── src/
    ├── entrypoints/
    │   ├── background.ts            # Điều phối check text, LRU cache, gọi offscreen/AI
    │   ├── offscreen/               # Chạy Harper WASM ổn định ngoài trang web
    │   │   ├── index.html
    │   │   └── main.ts
    │   ├── content/                 # Content script + Shadow DOM UI
    │   │   ├── index.ts
    │   │   ├── tracker.ts           # Theo dõi focusin/blur/MutationObserver
    │   │   ├── text-mapper.ts       # Map plain text offset <-> DOM Range
    │   │   ├── highlighter.ts       # CSS Highlight API + Mirror Overlay fallback
    │   │   ├── replacer.ts          # 1-Click apply an toàn (giữ Undo & React state)
    │   │   └── ui/
    │   │       ├── StatusBadge.tsx  # Icon góc dưới ô nhập liệu hiển thị số lỗi
    │   │       └── SuggestionCard.tsx # Thẻ gợi ý + giải thích tiếng Việt
    │   └── popup/                   # Popup khi bấm icon trên thanh Chrome
    │       ├── index.html
    │       └── App.tsx              # Bật/tắt nhanh, trạng thái Harper & Chrome AI
    └── shared/
        ├── types.ts                 # GrammarIssue, Message contracts
        ├── vi-explainer.ts          # Bộ chuyển ngữ & giải thích lỗi Harper sang tiếng Việt
        ├── chrome-ai.ts             # Wrapper phát hiện & gọi Chrome Built-in AI (Gemini Nano)
        └── cache.ts                 # LRU cache theo câu
```

---

## 5. Lộ trình thực thi từng bước

### Bước 1: Khởi tạo dự án & Kết nối Harper WASM (Core Engine)
- Khởi tạo dự án WXT + React + TypeScript + Tailwind CSS tại `/Users/giathanh/Documents/projects/clone-grammarly-ext`.
- Cài đặt `harper.js`, cấu hình CSP cho WASM và thiết lập Offscreen Document chạy `LocalLinter`.
- Xây dựng bộ **Vietnamese Explainer (`vi-explainer.ts`)** chuyển đổi loại lỗi + giải thích từ Harper sang tiếng Việt rõ ràng, dễ hiểu.
- Tạo wrapper kiểm tra khả dụng của **Chrome Built-in AI** (tự nhận diện & dùng giải thích sâu bằng tiếng Việt khi người dùng bấm nút trên thẻ lỗi).

### Bước 2: Phát hiện ô nhập liệu & Vẽ gạch chân lỗi
- Xây dựng `ElementTracker` bắt `<textarea>`, `<input type="text">`, `[contenteditable="true"]` (tự động bỏ qua `password`, `email`, ô code, ô quá ngắn).
- Triển khai `TextMapper` + `Highlighter`:
  - `contenteditable`: dùng **CSS Custom Highlight API** (`::highlight(gc-spelling)`, `::highlight(gc-grammar)`, `::highlight(gc-style)`).
  - `<textarea>` / `<input>`: dùng lớp phủ **Mirror Overlay** đồng bộ scroll, font, padding, line-height.
- Tạo trang test cục bộ có sẵn nhiều đoạn tiếng Anh chứa lỗi ngữ pháp để test trực quan.

### Bước 3: Suggestion Card, Giải thích tiếng Việt & 1-Click Apply
- Dùng `createShadowRootUi` của WXT + `@floating-ui/dom` hiển thị:
  - **Status Badge** góc dưới bên phải ô nhập liệu (đang kiểm tra / 0 lỗi / N lỗi).
  - **Suggestion Card** khi hover/click vào vùng gạch chân: hiển thị nhãn loại lỗi tiếng Việt, lời giải thích tiếng Việt, các nút gợi ý thay thế, nút **Giải thích sâu (Chrome AI)** (nếu máy hỗ trợ), và nút **Bỏ qua**.
- Triển khai `SafeTextReplacer` thay thế văn bản mượt mà trên cả `<textarea>` và `contenteditable` (tương thích React/Gmail/GitHub) mà vẫn giữ được `Ctrl/Cmd + Z`.

### Bước 4: Popup điều khiển, Tối ưu & Kiểm thử thực tế
- Hoàn thiện **Extension Popup**: bật/tắt extension toàn cục hoặc riêng từng trang web, xem trạng thái Engine (Harper Offline sẵn sàng / Chrome Built-in AI sẵn sàng hay chưa + hướng dẫn bật).
- Viết unit test (Vitest) cho `vi-explainer`, `text-mapper`, `cache`.
- Build bản hoàn chỉnh (`pnpm build`) và hướng dẫn nạp vào Chrome (`chrome://extensions` → **Load unpacked**) để bạn dùng thử ngay trên Gmail, GitHub, LinkedIn và trang playground.

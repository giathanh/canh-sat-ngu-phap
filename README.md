# Cảnh Sát Ngữ Pháp (`canh-sat-ngu-phap`)

Chrome Extension kiểm tra chính tả & ngữ pháp tiếng Anh **100% offline, miễn phí** dành cho người Việt, với linh vật **chú gấu trúc cảnh sát** soi lỗi và **giải thích ngữ pháp bằng tiếng Việt**.

## Công nghệ sử dụng
- **WXT** (Manifest V3) + **React 19** + **TypeScript** + **Tailwind CSS**
- **Harper (`harper.js` — Rust/WASM)**: kiểm tra chính tả & ngữ pháp tức thì ngay trong Offscreen Document
- **CSS Custom Highlight API** + **Mirror Overlay** + **Shadow DOM UI** (`@floating-ui/dom`)
- **Chrome Built-in AI (tùy chọn)**: nút *"AI giải thích sâu"* xuất hiện sau khi bấm *"Tải Gemini Nano"* trong popup (tải một lần, cần trống ít nhất 22 GB ổ đĩa). Gemini Nano giải thích bằng tiếng Anh, sau đó **Translator API** dịch sang tiếng Việt ngay trên máy (cần tải thêm gói tiếng Việt trong popup). Nút **✨** cạnh ô nhập viết lại câu theo giọng tự nhiên, trang trọng hoặc thân mật
- **Tự nhận diện tiếng Việt theo từng câu** (`src/shared/language.ts`, chạy offline): câu tiếng Việt được bỏ qua, chỉ câu tiếng Anh mới bị soi lỗi

## Cài đặt & Chạy phát triển

```bash
npm install
npm run test       # Chạy unit test (Vitest)
npm run typecheck  # Kiểm tra kiểu TypeScript
npm run build      # Build extension ra .output/chrome-mv3
```

Hoặc chạy chế độ dev tự động mở Chrome với extension đã nạp sẵn:

```bash
npm run dev
```

## Cài đặt lên Chrome (Load unpacked)

1. Chạy `npm run build` để tạo thư mục `.output/chrome-mv3`.
2. Mở Chrome và truy cập `chrome://extensions/`.
3. Bật **Developer mode** (góc trên bên phải).
4. Chọn **Load unpacked** → chọn thư mục `.output/chrome-mv3`.

## Kiểm thử nhanh với Playground

Để mở trang test `playground.html` qua HTTP (để Content Script inject đầy đủ):

```bash
npx serve dev -p 4173
```

Sau đó truy cập `http://localhost:4173/playground.html` trên Chrome đã cài extension.

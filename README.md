# Cảnh Sát Ngữ Pháp (`canh-sat-ngu-phap`)

Chrome Extension kiểm tra chính tả & ngữ pháp tiếng Anh **100% offline, miễn phí** dành cho người Việt, với linh vật **chú gấu trúc cảnh sát** soi lỗi và **giải thích ngữ pháp bằng tiếng Việt**.

## Công nghệ sử dụng
- **WXT** (Manifest V3) + **React 19** + **TypeScript** + **Tailwind CSS**
- **Harper (`harper.js` — Rust/WASM)**: kiểm tra chính tả & ngữ pháp tức thì ngay trong Offscreen Document
- **Soi lỗi cả trong iframe**: các trình soạn thảo đặt nội dung trong iframe (TinyMCE, CKEditor 4...) cũng được kiểm tra. Mỗi iframe chỉ khởi động khi người dùng bấm hoặc đặt con trỏ vào (`src/entrypoints/content/frame.ts`), và tắt extension trên một trang sẽ tắt luôn các iframe của trang đó
- **CSS Custom Highlight API** + **Mirror Overlay** + **Shadow DOM UI** (`@floating-ui/dom`)
- **Chrome Built-in AI (tùy chọn)**: nút *"AI giải thích sâu"* xuất hiện sau khi bấm *"Tải Gemini Nano"* trong popup (tải một lần, cần trống ít nhất 22 GB ổ đĩa). Gemini Nano giải thích bằng tiếng Anh, sau đó **Translator API** dịch sang tiếng Việt ngay trên máy (cần tải thêm gói tiếng Việt trong popup). Nút **✨** cạnh ô nhập viết lại câu theo giọng tự nhiên, trang trọng hoặc thân mật
- **Tự nhận diện tiếng Việt theo từng câu** (`src/shared/language.ts`, chạy offline): câu tiếng Việt được bỏ qua, chỉ câu tiếng Anh mới bị soi lỗi
- **Tra từ bằng phím tắt**: bôi đen (hoặc nhấp đúp) một từ hoặc cụm từ tiếng Anh (*kick off*, *as soon as possible*) trên trang rồi nhấn **Alt+L** (**⌥L** trên Mac, đổi được tại `chrome://extensions/shortcuts`) để xem nghĩa tiếng Việt, loại từ, phiên âm, nghe phát âm giọng Mỹ hoặc giọng Anh và câu ví dụ. Bấm **Lưu từ** để xem lại trong popup hoặc trên trang **Từ vựng đã lưu** (tìm kiếm, sắp xếp), kèm câu gốc nơi gặp từ. Từ điển (~85.000 từ và ~8.500 cụm từ) đóng gói sẵn trong extension nên tra được khi không có mạng; cụm từ chưa có trong từ điển được Chrome dịch ngay trên máy nếu đã tải gói dịch Anh → Việt trong popup
- **Ôn từ bằng flashcard**: từ đã lưu quay lại theo lịch lặp lại ngắt quãng (`src/shared/review.ts`): nhớ thì 1, 3, 7, 14, 30, 60 rồi 120 ngày sau mới gặp lại, quên thì gặp lại ngay trong lượt và bắt đầu lại từ 1 ngày. Mỗi lượt tối đa 20 từ; phím tắt **Space** xem nghĩa, **1** chưa nhớ, **2** đã nhớ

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

## Dữ liệu từ điển

`public/dict/*.json` được sinh từ Wiktionary tiếng Việt, Tatoeba và ipa-dict (giấy phép ghi trong `public/dict/NOTICE.txt`). Từ bị thiếu hoặc sai nghĩa thì sửa trong `scripts/dictionary-supplement.json` (cụm từ: `scripts/dictionary-phrases.json`) rồi sinh lại (Node 22.18+, tải khoảng 140 MB ở lần đầu):

```bash
npm run build:dict -- /tmp/dict-sources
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

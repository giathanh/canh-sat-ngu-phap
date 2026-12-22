import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { LOOKUP_COMMAND } from './src/shared/types';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
    optimizeDeps: {
      exclude: ['harper.js'],
    },
  }),
  manifest: {
    name: 'Cảnh Sát Ngữ Pháp — Kiểm tra tiếng Anh Offline',
    short_name: 'Cảnh Sát Ngữ Pháp',
    description:
      'Chú gấu trúc cảnh sát soi lỗi chính tả & ngữ pháp tiếng Anh 100% offline trên Chrome, giải thích bằng tiếng Việt.',
    version: '0.1.4',
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_title: 'Cảnh Sát Ngữ Pháp',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
        48: 'icons/icon-48.png',
        128: 'icons/icon-128.png',
      },
    },
    commands: {
      // Default only; users can change it at chrome://extensions/shortcuts
      [LOOKUP_COMMAND]: {
        suggested_key: { default: 'Alt+L' },
        description: 'Tra nghĩa từ tiếng Anh đang bôi đen',
      },
    },
    permissions: ['storage', 'offscreen', 'activeTab'],
    web_accessible_resources: [
      {
        resources: ['icons/icon-48.png'],
        matches: ['<all_urls>'],
      },
    ],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});

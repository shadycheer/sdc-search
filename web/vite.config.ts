import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 开发时 /api 交给本地的中间层（server/dev.ts）
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true, proxy: { '/api': 'http://127.0.0.1:13200' } },
});

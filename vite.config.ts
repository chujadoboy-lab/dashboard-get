import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 첫 화면은 출력소 TV, /work 는 출력실 직원용 화면입니다.
  build: { rollupOptions: { input: ['index.html', 'work/index.html'] } },
})

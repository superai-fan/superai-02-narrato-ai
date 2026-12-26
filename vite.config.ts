import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { reportCompressedSize: false },
  logLevel: 'warn',
  test: { environment: 'jsdom' },
})

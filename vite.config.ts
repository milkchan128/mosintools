import { execFileSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

function commit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).slice(0, 7)
  } catch {
    // 압축 파일로 받은 소스처럼 Git 정보가 없으면 표시하지 않는다.
    return ''
  }
}

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __COMMIT__: JSON.stringify(commit()) },
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: 'chrome120' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})

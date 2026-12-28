import { execFileSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import type { UserConfig } from 'vite'
import { defineConfig } from 'vitest/config'

function commit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).slice(0, 7)
  } catch {
    // 압축 파일로 받은 소스처럼 Git 정보가 없으면 표시하지 않는다.
    return ''
  }
}

// 설치 창과 기록 뷰어는 `--mode`를 붙여 따로 빌드한다.
const extra: Record<string, UserConfig> = {
  installer: { build: { outDir: 'dist-installer', rollupOptions: { input: 'installer.html' } } },
  viewer: { root: 'viewer/ui', build: { outDir: '../../dist-viewer', emptyOutDir: true } },
}

export default defineConfig(({ mode }) => ({
  root: extra[mode]?.root,
  base: './',
  plugins: [react()],
  define: { __COMMIT__: JSON.stringify(commit()) },
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: {
    target: 'chrome120',
    ...extra[mode]?.build,
  },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'relay/*.test.js'] },
}))

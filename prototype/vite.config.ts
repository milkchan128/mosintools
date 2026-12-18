import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

const FONT_CDN =
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css'

/** 단일 HTML 빌드에서는 글꼴을 내장하지 않고 CDN에서 불러온다. */
function artifactPlugin(): Plugin {
  return {
    name: 'mosintools-artifact',
    enforce: 'pre',
    resolveId: (id) => (id.startsWith('pretendard/') ? '\0empty-font.js' : null),
    load: (id) => (id === '\0empty-font.js' ? 'export {}' : null),
    transformIndexHtml: (html) =>
      html
        .replace('<html lang="ko">', '<html lang="ko" data-artifact>')
        .replace(
          '</title>',
          `</title>\n    <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />\n    <link rel="stylesheet" href="${FONT_CDN}" />`,
        ),
  }
}

export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact'
  return {
    base: './',
    plugins: [react(), ...(artifact ? [artifactPlugin(), viteSingleFile()] : [])],
    build: { outDir: artifact ? 'dist-artifact' : 'dist' },
    test: { environment: 'node' },
  }
})

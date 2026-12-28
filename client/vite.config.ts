import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** VITE_PREVIEW=1 собирает витрину дизайна без сервера: данные берутся из client/preview. */
const preview = process.env.VITE_PREVIEW === '1'
export default defineConfig({
  root: import.meta.dirname,
  base: preview ? './' : '/',
  plugins: [react(), preview && {
    name: 'tripuxa-preview',
    enforce: 'pre',
    resolveId: (id: string) => (/\/transport\.ts$/.test(id) ? resolve(import.meta.dirname, 'preview/transport.ts') : null),
    transformIndexHtml: (html: string) => html.replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '').replace('<title>Tripuxa</title>', '<title>Tripuxa</title>\n    <meta name="claude:search" content="Clickable design mock-up of the Tripuxa travel planning app: search a city, browse flights and stays with invented prices, build a day-by-day route, manage a trip and its budget, test wallet. Clean light and dark mobile interface in Russian and English with a sky-blue accent." />').replace('src="/theme.js"', 'src="./theme.js"'),
  }],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, outDir: preview ? 'dist-preview' : 'dist' },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
})

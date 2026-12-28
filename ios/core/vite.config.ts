import { resolve } from 'node:path'
import { defineConfig } from 'vite'

/** Собирает данные макета в один файл для JavaScriptCore: ios/Resources/core.js */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [{
    name: 'tripuxa-ios-core', enforce: 'pre',
    resolveId: (id) => (/\/prefs\.ts$/.test(id) ? resolve(import.meta.dirname, 'prefs.ts') : null),
    transform: (code, id) => (id.endsWith('preview/transport.ts') ? code.replace(/import\.meta\.glob<string>\([^\n]*/, "new Proxy({} as Record<string, string>, { get: (_, k) => `photo:${String(k).slice(9)}` })") : null),
  }],
  build: { target: 'safari17', outDir: '../Resources', emptyOutDir: false, lib: { entry: resolve(import.meta.dirname, 'index.ts'), formats: ['iife'], name: 'TripuxaCore', fileName: () => 'core.js' } },
})

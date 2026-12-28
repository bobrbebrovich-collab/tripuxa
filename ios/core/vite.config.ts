import { resolve } from 'node:path'
import { defineConfig } from 'vite'

const here = (f: string) => resolve(import.meta.dirname, f)
/** Собирает данные приложения в один файл для JavaScriptCore: ios/Resources/core.js */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [{
    name: 'tripuxa-ios-core', enforce: 'pre',
    // Из серверного кода берутся только чистые функции: ссылки партнёров и раскладка по дням
    resolveId: (id, from) => (/\/prefs\.ts$/.test(id) ? here('prefs.ts') : /server\/(planner|providers\/links)\.ts/.test(from ?? '') && /(config|geo|misc|places|destinations)\.ts$/.test(id) ? here('server-stub.ts') : /places\.json$/.test(id) ? '\0empty' : null),
    load: (id) => (id === '\0empty' ? 'export default {}' : null),
    transform: (code, id) => (id.endsWith('preview/transport.ts') ? code.replace(/import\.meta\.glob<string>\([^\n]*/, '{} as Record<string, string>') : null),
  }],
  build: { target: 'safari17', outDir: '../Resources', emptyOutDir: false, lib: { entry: here('index.ts'), formats: ['iife'], name: 'TripuxaCore', fileName: () => 'core.js' } },
})

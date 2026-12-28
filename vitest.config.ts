import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { include: ['tests/api/**/*.test.ts'], hookTimeout: 40_000, testTimeout: 20_000 } })

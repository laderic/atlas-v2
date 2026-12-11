import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// Testes do mobile (adaptador SQLite WASM + transferência de mundo de
// ponta a ponta). Rodam no Node: o mesmo WASM que vai para o celular.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@atlas\/core$/,
        replacement: resolve(__dirname, '../../packages/core/src/portable.ts'),
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 30000,
  },
})

import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

export default defineConfig({
  resolve: {
    alias: [
      // O alias mais longo primeiro: '@atlas/core' sozinho não pode
      // engolir '@atlas/core/db/...'.
      { find: /^@atlas\/core\/(.*)$/, replacement: resolve(__dirname, 'packages/core/src') + '/$1' },
      { find: /^@atlas\/core$/, replacement: resolve(__dirname, 'packages/core/src/index.ts') },
      // O better-sqlite3 nativo tem uma ABI por runtime: o binário do
      // Electron (v130) não carrega no Node do sistema (v127 no Node 22,
      // v137 no Node 24). Os testes usam a cópia com o binário do Node,
      // preparada por scripts/setup-test-sqlite.mjs.
      { find: 'better-sqlite3', replacement: resolve(__dirname, 'node_modules/.cache/better-sqlite3-node/lib/index.js') },
    ],
  },
  test: {
    environment: 'node',
    include: ['packages/core/src/**/*.test.ts'],
    // Testes nunca tocam o userData real: banco em memória e diretórios temporários.
    testTimeout: 30000,
  },
})

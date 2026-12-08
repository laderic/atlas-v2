import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// O alias mais longo primeiro: '@atlas/core' sozinho não pode engolir
// '@atlas/core/db/...' (o `find` string do Vite casa por prefixo).
const coreAlias = [
  { find: /^@atlas\/core\/(.*)$/, replacement: resolve(__dirname, 'packages/core/src') + '/$1' },
  { find: /^@atlas\/core$/, replacement: resolve(__dirname, 'packages/core/src/index.ts') },
]

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: coreAlias },
    build: {
      outDir: 'apps/desktop/out/main',
      rollupOptions: { input: resolve(__dirname, 'apps/desktop/src/main/index.ts') },
    },
  },
  preload: {
    // SEM externalizeDepsPlugin aqui: o preload é embutido (bundle) com o
    // CHANNELS dentro — nada de `require('@atlas/core')` em runtime. O
    // preload roda no renderer em sandbox e só pode carregar 'electron';
    // qualquer outro `require` quebra o script antes do
    // `exposeInMainWorld('atlas')` e deixa `window.atlas` undefined no app
    // empacotado. O main continua externalizado (não é sandbox).
    resolve: { alias: coreAlias },
    build: {
      outDir: 'apps/desktop/out/preload',
      rollupOptions: { input: resolve(__dirname, 'apps/desktop/src/preload/index.ts') },
    },
  },
  renderer: {
    root: resolve(__dirname, 'apps/desktop/src/renderer'),
    plugins: [react()],
    resolve: { alias: coreAlias },
    build: {
      outDir: resolve(__dirname, 'apps/desktop/out/renderer'),
      rollupOptions: { input: resolve(__dirname, 'apps/desktop/src/renderer/index.html') },
    },
  },
})

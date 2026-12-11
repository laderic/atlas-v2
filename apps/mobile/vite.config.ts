import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// O mobile importa o núcleo pelo entry portátil (sem Node): o alias
// aponta '@atlas/core' para packages/core/src/portable.ts, igual ao
// renderer do desktop aponta para o browser.ts. Se algum serviço de
// desktop (node:fs, better-sqlite3) vazar para o portable, o build
// quebra aqui — é a trava que mantém o núcleo compartilhado honesto.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      {
        find: /^@atlas\/core$/,
        replacement: resolve(__dirname, '../../packages/core/src/portable.ts'),
      },
    ],
  },
  build: {
    target: 'es2022',
    // O .wasm do SQLite vai como arquivo próprio (nada de base64 gigante
    // dentro do JS); o WebView carrega ele da pasta do app, offline.
    assetsInlineLimit: 0,
  },
})

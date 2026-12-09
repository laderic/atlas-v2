// Copia os carimbos de mapa (~/workspace/atlas-map-assets/, 100 PNGs com
// fundo transparente) para dentro do app e gera o manifesto que o renderer
// usa para montar a paleta de carimbos.
//
// Uso: node scripts/copy-map-stamps.mjs [--from <pasta-dos-assets>]
// Por padrão lê ~/workspace/atlas-map-assets (ou ATLAS_MAP_ASSETS).
// Saídas:
//   apps/desktop/src/renderer/public/map-stamps/<categoria>/*.png
//   apps/desktop/src/renderer/src/lib/mapStamps.ts  (manifesto gerado)
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const from = process.argv.includes('--from')
  ? process.argv[process.argv.indexOf('--from') + 1]
  : process.env.ATLAS_MAP_ASSETS || join(process.env.HOME || '', 'workspace', 'atlas-map-assets')
const publicDir = join(root, 'apps/desktop/src/renderer/public/map-stamps')
const manifestPath = join(root, 'apps/desktop/src/renderer/src/lib/mapStamps.ts')

const LABELS = {
  montanhas: 'Montanhas',
  floresta: 'Floresta',
  cidades: 'Cidades',
  costa: 'Costa',
  agua: 'Água',
  construcoes: 'Construções',
  terreno: 'Terreno',
  marcadores: 'Marcadores',
  estradas: 'Estradas',
  ornamentos: 'Ornamentos',
}

if (!existsSync(from)) {
  console.error(`pasta de assets não encontrada: ${from}`)
  process.exit(1)
}

const categories = []
let total = 0
for (const dir of readdirSync(from).sort()) {
  const abs = join(from, dir)
  if (!statSync(abs).isDirectory() || !LABELS[dir]) continue
  const files = readdirSync(abs).filter((f) => f.endsWith('.png')).sort()
  if (files.length === 0) continue
  const dest = join(publicDir, dir)
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  for (const file of files) cpSync(join(abs, file), join(dest, file))
  categories.push({ id: dir, label: LABELS[dir], files: files.map((f) => f.replace(/\.png$/, '')) })
  total += files.length
}

const manifest = `// GERADO por scripts/copy-map-stamps.mjs — não edite à mão.
// Carimbos do editor de mapas em pergaminho (Fase 2, 0.3.0): 100 assets
// desenhados no traço de pergaminho aprovado pelo laderic, com fundo
// transparente. Os PNGs vivem em public/map-stamps/<categoria>/ e são
// servidos como arquivos do próprio app (img-src 'self').
export interface MapStampCategory {
  id: string
  label: string
  /** Nomes dos arquivos (sem extensão) em public/map-stamps/<id>/. */
  files: string[]
}

export const MAP_STAMP_CATEGORIES: MapStampCategory[] = ${JSON.stringify(categories, null, 2)}

export const MAP_STAMP_TOTAL = ${total}

/** URL do PNG de um carimbo, a partir de "categoria/arquivo". */
export function stampUrl(asset: string): string {
  const [category, file] = asset.split('/')
  // Caminho RELATIVO (sem barra inicial): no app empacotado o renderer é
  // carregado por loadFile (file://) e "/map-stamps/..." viraria
  // file:///map-stamps/... — fora do app. Relativo resolve junto ao
  // index.html, em dev e no empacotado.
  return \`map-stamps/\${category}/\${file}.png\`
}

/** "categoria/arquivo" — o identificador que vai para o banco. */
export function stampAsset(category: string, file: string): string {
  return \`\${category}/\${file}\`
}
`

writeFileSync(manifestPath, manifest)
console.log(`carimbos copiados: ${total} PNGs em ${categories.length} categorias -> ${publicDir}`)
console.log(`manifesto gerado: ${manifestPath}`)

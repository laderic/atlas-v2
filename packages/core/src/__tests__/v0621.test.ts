import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0621, runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import {
  addDocument,
  docxToText,
  listDocuments,
  readDocumentText,
  removeDocument,
  renameDocument,
  textFileToText,
} from '@atlas/core/services/documents'
import { isMediaInUse, listMedia } from '@atlas/core/services/media'
import { deleteWorldMedia, mediaUsage } from '@atlas/core/services/mediaLibrary'
import { createWorld } from '@atlas/core/services/store'
import { buildWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.21 — Documentos do mundo para consultar (pedido do laderic:
 * ferramenta nova nos ícones da barra lateral, para colocar PDF, Word,
 * texto e imagens). Aqui fica o núcleo: tabela/migração, adicionar com
 * dedup por conteúdo, recusas honestas, renomear/apagar sem deixar
 * arquivo órfão, texto extraído de .txt/.md/.docx e o save do mundo
 * levando os documentos junto.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function tmpMediaDir(): string {
  return join(mkdtempSync(join(tmpdir(), 'atlas-docs-')), 'media')
}

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'latin1')
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
)

function makeDocx(): Buffer {
  const zip = new AdmZip()
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>O Reino de Asthalia</w:t></w:r></w:p>
<w:p><w:r><w:t>Era uma vez &amp; sempre será.</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>Nota</w:t></w:r></w:p>
<w:p><w:r><w:t>Segundo parágrafo, com acentuação.</w:t></w:r></w:p>
</w:body></w:document>`,
      'utf8',
    ),
  )
  return zip.toBuffer()
}

describe('0.6.21 — documentos do mundo', () => {
  it('migração v19 cria a tabela documents e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(32)
    expect(currentVersion(db)).toBe(32)
    ensure0621(db)
    ensure0621(db)
    const cols = (db.pragma('table_info(documents)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('media_id')
    expect(cols).toContain('kind')
  })

  it('adiciona PDF, Word, texto e imagem; lista com tipo, tamanho e data', () => {
    const db = openTestDb()
    const mediaDir = tmpMediaDir()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const pdf = addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'regras.pdf' })
    const word = addDocument(db, mediaDir, { worldId: world.id, buffer: makeDocx(), name: 'lore.docx' })
    const txt = addDocument(db, mediaDir, { worldId: world.id, buffer: Buffer.from('anotações', 'utf8'), name: 'notas.txt' })
    const img = addDocument(db, mediaDir, { worldId: world.id, buffer: PNG_BYTES, name: 'mapa.png' })

    expect(pdf.kind).toBe('pdf')
    expect(word.kind).toBe('word')
    expect(txt.kind).toBe('text')
    expect(img.kind).toBe('image')
    expect(pdf.size).toBe(PDF_BYTES.length)
    expect(existsSync(join(mediaDir, pdf.filePath))).toBe(true)

    const list = listDocuments(db, world.id)
    expect(list).toHaveLength(4)
    expect(list.map((d) => d.name)).toContain('regras.pdf')

    // Documento não vaza para a Biblioteca de mídia nem para seletores.
    expect(listMedia(db, world.id)).toHaveLength(0)
    // E a mídia do documento está protegida de exclusão pela biblioteca.
    expect(isMediaInUse(db, pdf.mediaId)).toBe(true)
    expect(mediaUsage(db, pdf.mediaId)).toContain('document')
    expect(() => deleteWorldMedia(db, pdf.mediaId)).toThrow(/media-in-use/)
  })

  it('mesmo arquivo duas vezes não duplica (dedup por conteúdo no mundo)', () => {
    const db = openTestDb()
    const mediaDir = tmpMediaDir()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const a = addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'regras.pdf' })
    const b = addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'copia-das-regras.pdf' })
    expect(b.id).toBe(a.id)
    expect(listDocuments(db, world.id)).toHaveLength(1)
  })

  it('recusa extensão não suportada, PDF/Word falsos e arquivo vazio', () => {
    const db = openTestDb()
    const mediaDir = tmpMediaDir()
    const world = createWorld(db, { name: 'Mundo Teste' })
    expect(() =>
      addDocument(db, mediaDir, { worldId: world.id, buffer: Buffer.from('x'), name: 'programa.exe' }),
    ).toThrow(/documento-nao-suportado/)
    expect(() =>
      addDocument(db, mediaDir, { worldId: world.id, buffer: Buffer.from('não é pdf'), name: 'falso.pdf' }),
    ).toThrow(/documento-invalido/)
    expect(() =>
      addDocument(db, mediaDir, { worldId: world.id, buffer: Buffer.from('não é word'), name: 'falso.docx' }),
    ).toThrow(/documento-invalido/)
    expect(() =>
      addDocument(db, mediaDir, { worldId: world.id, buffer: Buffer.alloc(0), name: 'vazio.txt' }),
    ).toThrow(/documento-vazio/)
    expect(listDocuments(db, world.id)).toHaveLength(0)
  })

  it('renomear muda o nome exibido; apagar tira o documento e o arquivo', () => {
    const db = openTestDb()
    const mediaDir = tmpMediaDir()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const doc = addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'regras.pdf' })
    const renamed = renameDocument(db, doc.id, 'Regras da casa')
    expect(renamed.name).toBe('Regras da casa')
    expect(listDocuments(db, world.id)[0].name).toBe('Regras da casa')
    expect(() => renameDocument(db, doc.id, '   ')).toThrow(/documento-name-empty/)

    const abs = join(mediaDir, doc.filePath)
    expect(existsSync(abs)).toBe(true)
    removeDocument(db, mediaDir, doc.id)
    expect(listDocuments(db, world.id)).toHaveLength(0)
    expect(existsSync(abs)).toBe(false)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM media`).get()).toEqual({ n: 0 })
  })

  it('texto do Word sai limpo, com título marcado e tabulação', () => {
    const text = docxToText(makeDocx())
    expect(text).toContain('# O Reino de Asthalia')
    expect(text).toContain('Era uma vez & sempre será.\tNota')
    expect(text).toContain('Segundo parágrafo, com acentuação.')
  })

  it('texto .txt antigo em Latin-1 lê os acentos; UTF-8 continua UTF-8', () => {
    const latin1 = Buffer.from('coração e açaí', 'latin1')
    expect(textFileToText(latin1)).toBe('coração e açaí')
    expect(textFileToText(Buffer.from('coração e açaí', 'utf8'))).toBe('coração e açaí')
  })

  it('readDocumentText lê texto e Word do disco; PDF é visual', () => {
    const db = openTestDb()
    const mediaDir = tmpMediaDir()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const word = addDocument(db, mediaDir, { worldId: world.id, buffer: makeDocx(), name: 'lore.docx' })
    expect(readDocumentText(db, mediaDir, word.id)).toContain('O Reino de Asthalia')
    const pdf = addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'regras.pdf' })
    expect(() => readDocumentText(db, mediaDir, pdf.id)).toThrow(/documento-sem-texto/)
  })

  it('save do mundo leva os documentos e a importação traz de volta', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-docs-save-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo Teste' })
    addDocument(db, mediaDir, { worldId: world.id, buffer: PDF_BYTES, name: 'regras.pdf' })
    addDocument(db, mediaDir, { worldId: world.id, buffer: makeDocx(), name: 'lore.docx' })

    const { manifest, mediaFilePaths } = buildWorldManifest(db, world.id)
    expect(manifest.tables.documents).toHaveLength(2)
    expect(mediaFilePaths).toHaveLength(2)

    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, mediaDir, world.id, zipPath)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-docs-save2-'))
    await importSaveZip(db2, dataDir2, zipPath)
    const docs = listDocuments(db2, world.id)
    expect(docs.map((d) => d.name).sort()).toEqual(['lore.docx', 'regras.pdf'])
    for (const doc of docs) {
      expect(existsSync(join(dataDir2, 'media', doc.filePath))).toBe(true)
    }
    const word = docs.find((d) => d.kind === 'word')!
    expect(readDocumentText(db2, join(dataDir2, 'media'), word.id)).toContain('O Reino de Asthalia')
  })

  it('textos da tela existem em português e inglês', () => {
    expect(translate('pt-BR', 'nav.documentos')).toBe('Documentos')
    expect(translate('en', 'nav.documentos')).toBe('Documents')
    expect(translate('pt-BR', 'documents.add')).toBe('Adicionar documento')
    expect(translate('en', 'documents.add')).toBe('Add document')
  })
})

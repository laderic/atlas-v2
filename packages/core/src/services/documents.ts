import AdmZip from 'adm-zip'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { SqliteDatabase } from '../db/database'
import { ensure0621 } from '../db/migrations'
import type { DocumentKind, WorldDocument } from '../types'
import { getMedia, hashFile, removeMedia, storeMedia } from './media'
import { newId } from './store'
import { stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Documentos do mundo (0.6.21, pedido do laderic): uma ferramenta na
 * barra lateral para a pessoa colocar documentos para consultar —
 * PDF, Word, texto e imagens — sem sair do Atlas.
 *
 * O arquivo físico mora onde toda mídia mora: pasta de dados,
 * endereçado por conteúdo (`media/<hh>/<hash><ext>`, dedup por hash),
 * numa linha de `media` com `type = 'document'` que a Biblioteca de
 * mídia não lista. A tabela `documents` guarda o que é do documento
 * (mundo, nome exibido, tipo, datas). Como o arquivo já vive na pasta
 * de mídia, backup automático, save de mundo .zip e a troca de pasta
 * de dados levam os documentos junto sem caminho novo — e no celular
 * o save continua compatível (a tabela viaja no manifesto; a tela de
 * Documentos, por enquanto, é só do PC).
 *
 * Consultar dentro do app: PDF renderiza página a página (pdf.js,
 * como nas fichas), imagem abre com zoom, texto (.txt/.md) e Word
 * (.docx) mostram o texto extraído e legível — formatação fiel de
 * Word é outro mundo, então o texto sai limpo, com parágrafos e
 * títulos, e o botão "abrir no programa do sistema" fica para quem
 * quiser o original.
 */

export const DOCUMENT_EXTS: Record<string, DocumentKind> = {
  '.pdf': 'pdf',
  '.docx': 'word',
  '.txt': 'text',
  '.md': 'text',
  '.markdown': 'text',
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.gif': 'image',
  '.webp': 'image',
  '.avif': 'image',
}

/** Extensões aceitas, para o filtro do seletor de arquivos. */
export const DOCUMENT_EXTENSIONS = Object.keys(DOCUMENT_EXTS).map((e) => e.slice(1))

/** Tamanho máximo de um documento (PDF de RPG costuma ser grandinho). */
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024

export function documentKindForName(name: string): DocumentKind | null {
  return DOCUMENT_EXTS[extname(name).toLowerCase()] ?? null
}

function rowToDocument(db: SqliteDatabase, row: Record<string, unknown>): WorldDocument {
  const media = getMedia(db, String(row.media_id))
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    mediaId: String(row.media_id),
    name: String(row.name),
    kind: (['pdf', 'word', 'text', 'image'].includes(String(row.kind)) ? String(row.kind) : 'text') as DocumentKind,
    ext: String(row.ext),
    size: Number(row.size ?? media?.size ?? 0),
    filePath: media?.filePath ?? '',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

/** Documentos de um mundo, os mais recentes primeiro. */
export function listDocuments(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): WorldDocument[] {
  ensure0621(db)
  const rows = db
    .prepare(`SELECT * FROM documents WHERE world_id = ? ORDER BY created_at DESC, rowid DESC`)
    .all(worldId) as Record<string, unknown>[]
  const docs = rows.map((row) => rowToDocument(db, row))
  return opts?.playerMode ? docs.map((d) => ({ ...d, name: stripSecretText(d.name) })) : docs
}

export function getDocument(db: SqliteDatabase, id: string): WorldDocument | null {
  ensure0621(db)
  const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  return row ? rowToDocument(db, row) : null
}

/**
 * Confere se os bytes combinam com a extensão — um .txt renomeado para
 * .pdf/.docx não entra fingindo ser o que não é (mesmo cuidado do
 * importador de planilha). Devolve o código de erro ou null.
 */
function validateDocumentBytes(kind: DocumentKind, buffer: Buffer): string | null {
  if (buffer.length === 0) return 'documento-vazio: o arquivo está vazio'
  if (kind === 'pdf') {
    if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      return 'documento-invalido: o arquivo não é um PDF válido'
    }
  }
  if (kind === 'word') {
    // .docx é um ZIP com word/document.xml dentro.
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      return 'documento-invalido: o arquivo não é um Word (.docx) válido'
    }
    try {
      const zip = new AdmZip(buffer)
      if (!zip.getEntry('word/document.xml')) {
        return 'documento-invalido: o arquivo não é um Word (.docx) válido'
      }
    } catch {
      return 'documento-invalido: o arquivo não é um Word (.docx) válido'
    }
  }
  return null
}

/**
 * Adiciona um documento ao mundo. Dedup por conteúdo dentro do mundo:
 * o mesmo arquivo colocado duas vezes devolve o documento que já
 * existe, sem duplicar na lista nem no disco.
 */
export function addDocument(
  db: SqliteDatabase,
  mediaDir: string,
  input: { worldId: string; buffer: Buffer; name: string },
): WorldDocument {
  ensure0621(db)
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(input.worldId)
  if (!world) throw new Error('world-not-found')
  const ext = extname(input.name).toLowerCase()
  const kind = DOCUMENT_EXTS[ext]
  if (!kind) {
    throw new Error('documento-nao-suportado: escolha um PDF, Word (.docx), texto (.txt/.md) ou imagem')
  }
  if (input.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new Error('documento-grande-demais: o documento passa de 50 MB')
  }
  const invalid = validateDocumentBytes(kind, input.buffer)
  if (invalid) throw new Error(invalid)

  const hash = hashFile(input.buffer)
  const existing = db
    .prepare(
      `SELECT d.* FROM documents d JOIN media m ON m.id = d.media_id
       WHERE d.world_id = ? AND m.hash = ?`,
    )
    .get(input.worldId, hash) as Record<string, unknown> | undefined
  if (existing) return rowToDocument(db, existing)

  const media = storeMedia(db, mediaDir, {
    worldId: input.worldId,
    buffer: input.buffer,
    name: input.name,
    type: 'document',
  })
  const now = Date.now()
  const doc: WorldDocument = {
    id: newId(),
    worldId: input.worldId,
    mediaId: media.id,
    name: input.name.trim() || `documento${ext}`,
    kind,
    ext,
    size: input.buffer.length,
    filePath: media.filePath,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO documents (id, world_id, media_id, name, kind, ext, size, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(doc.id, doc.worldId, doc.mediaId, doc.name, doc.kind, doc.ext, doc.size, doc.createdAt, doc.updatedAt)
  return doc
}

/** Renomeia o nome exibido (o arquivo por hash não muda). */
export function renameDocument(db: SqliteDatabase, id: string, name: string): WorldDocument {
  const doc = getDocument(db, id)
  if (!doc) throw new Error('documento-not-found')
  const clean = name.trim()
  if (!clean) throw new Error('documento-name-empty: o nome não pode ficar vazio')
  if (clean.length > 200) throw new Error('documento-name-too-long: o nome passa de 200 caracteres')
  const now = Date.now()
  db.prepare(`UPDATE documents SET name = ?, updated_at = ? WHERE id = ?`).run(clean, now, id)
  return { ...doc, name: clean, updatedAt: now }
}

/**
 * Apaga o documento. A linha de mídia (e o arquivo, se nenhum outro
 * mundo/documento usa o mesmo conteúdo) sai junto — documento apagado
 * não deixa arquivo órfão ocupando a pasta de dados.
 */
export function removeDocument(db: SqliteDatabase, mediaDir: string, id: string): void {
  const doc = getDocument(db, id)
  if (!doc) throw new Error('documento-not-found')
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(id)
  const stillDocument = (
    db.prepare(`SELECT COUNT(*) AS n FROM documents WHERE media_id = ?`).get(doc.mediaId) as { n: number }
  ).n
  if (stillDocument === 0) {
    const media = getMedia(db, doc.mediaId)
    // Só apaga a mídia se ela nasceu como documento — se o mesmo arquivo
    // também é capa/ficha/etc., quem manda é o uso dela lá.
    if (media && media.type === 'document') removeMedia(db, mediaDir, doc.mediaId)
  }
}

/** Caminho absoluto do arquivo do documento na pasta de mídia. */
export function documentFilePath(db: SqliteDatabase, mediaDir: string, id: string): string {
  const doc = getDocument(db, id)
  if (!doc || !doc.filePath) throw new Error('documento-not-found')
  return join(mediaDir, doc.filePath)
}

/* ---------------- texto para consultar ---------------- */

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, '&')
}

/**
 * Texto limpo de um .docx: parágrafos na ordem, títulos marcados com
 * `#` (pelo estilo do parágrafo), células de tabela separadas por
 * tabulação e linhas da tabela por quebra. Sem formatação fiel — é
 * para consultar o conteúdo; o original abre no Word pelo botão.
 */
export function docxToText(buffer: Buffer): string {
  let xml: string
  try {
    const zip = new AdmZip(buffer)
    const entry = zip.getEntry('word/document.xml')
    if (!entry) throw new Error('sem document.xml')
    xml = entry.getData().toString('utf8')
  } catch {
    throw new Error('documento-invalido: não consegui ler este arquivo Word (.docx)')
  }
  const paragraphs: string[] = []
  // Cada <w:p> vira uma linha; dentro dele, os <w:t> são os trechos de
  // texto, <w:tab/> vira tabulação e <w:br/> quebra de linha.
  const pRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:p(?:\s[^>]*)?\/>/g
  let pm: RegExpExecArray | null
  while ((pm = pRe.exec(xml)) !== null) {
    const inner = pm[1] ?? ''
    const style = /<w:pStyle\s+w:val=(?:"([^"]+)"|'([^']+)')/.exec(inner)
    const styleName = style?.[1] ?? style?.[2] ?? ''
    let text = ''
    const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>|<w:cr\s*\/>/g
    let tm: RegExpExecArray | null
    while ((tm = tokenRe.exec(inner)) !== null) {
      if (tm[1] !== undefined) text += decodeXmlEntities(tm[1])
      else if (tm[0].startsWith('<w:tab')) text += '\t'
      else text += '\n'
    }
    const heading = /^(?:Heading|Ttulo|Título)\s*([1-6])$/i.exec(styleName.trim())
    const clean = text.replace(/[ \t]+\n/g, '\n').trim()
    if (!clean) continue
    paragraphs.push(heading ? `${'#'.repeat(Number(heading[1]))} ${clean}` : clean)
  }
  return paragraphs.join('\n\n')
}

/** Texto de um .txt/.md: UTF-8, com queda para Latin-1 (arquivo antigo do Windows). */
export function textFileToText(buffer: Buffer): string {
  const utf8 = buffer.toString('utf8')
  // U+FFFD em quantidade = não era UTF-8; tenta Latin-1, que lê os
  // acentos dos .txt salvos pelo Bloco de Notas antigo.
  const replacements = (utf8.match(/�/g) ?? []).length
  if (replacements > 0 && replacements > buffer.length / 100) {
    return buffer.toString('latin1')
  }
  return utf8.replace(/^﻿/, '')
}

/**
 * Texto para consultar um documento de texto ou Word. PDF e imagem
 * são exibidos visualmente na tela, não por aqui.
 */
export function readDocumentText(db: SqliteDatabase, mediaDir: string, id: string, opts?: PlayerViewOptions): string {
  const doc = getDocument(db, id)
  if (!doc) throw new Error('documento-not-found')
  if (doc.kind !== 'text' && doc.kind !== 'word') {
    throw new Error('documento-sem-texto: este documento se consulta visualmente')
  }
  const abs = join(mediaDir, doc.filePath)
  if (!existsSync(abs)) throw new Error('documento-arquivo-sumiu: o arquivo do documento não está na pasta de dados')
  const buffer = readFileSync(abs)
  const text = doc.kind === 'word' ? docxToText(buffer) : textFileToText(buffer)
  return opts?.playerMode ? stripSecretText(text) : text
}

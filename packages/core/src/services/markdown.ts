import AdmZip from 'adm-zip'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { SqliteDatabase } from '../db/database'
import type { Card, CardContent } from '../types'
import { asDoc, extractTags, normalizeTag, setTags, type TiptapNode } from './content'
import { createCard, getWorld, listCards, listCardTypes, updateCard } from './store'
import type { PlayerViewOptions } from './secrets'
import { formatFantasyDateShort, isFantasyDateValue } from './calendar'
import { getCalendar } from './timeline'
import { SPAN_SCALE, parseSpanRuns } from './textFormat'

/**
 * Importar/exportar Markdown (0.6.36) — ponte com o Obsidian e afins.
 *
 * EXPORTAR: um .zip com um .md por card (frontmatter com título, tipo
 * e tags; propriedades legíveis; texto com menções virando [[Nome]] e
 * tags #tag) e as capas numa pasta `anexos/`, referenciadas com
 * ![[anexos/arquivo]]. No modo jogador sai filtrado: card secreto e
 * trecho ||…|| não entram (a leitura já vem limpa de `listCards`).
 *
 * IMPORTAR: arquivos .md (vários de uma vez), um .zip de notas ou uma
 * pasta inteira viram cards. Título do frontmatter, do primeiro
 * `# Título` ou do nome do arquivo; [[links]] viram menções quando o
 * card existe ou entra junto na mesma importação; #tags viram tags;
 * frontmatter simples (tipo/type, tags) é respeitado. Título repetido
 * segue a escolha da tela: pular, atualizar ou criar outro. Arquivo
 * ruim entra na lista de falhas e não derruba o resto.
 */

export type MarkdownDuplicateMode = 'skip' | 'update' | 'create'

export interface MarkdownImportSummary {
  created: number
  updated: number
  skipped: number
  /** Menções [[…]] que viraram ligação de verdade. */
  mentionsLinked: number
  failed: { name: string; error: string }[]
}

export interface MarkdownExportSummary {
  path: string
  cards: number
  attachments: number
}

const MAX_MD_BYTES = 5 * 1024 * 1024
const MAX_IMPORT_FILES = 2000

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Nome de arquivo seguro a partir do título do card. */
export function markdownFileName(title: string, taken: Set<string>): string {
  const base = title.replace(/[\\/:*?"<>|#[\]]/g, '-').replace(/\s+/g, ' ').trim() || 'Sem título'
  let name = `${base}.md`
  let n = 2
  while (taken.has(name.toLowerCase())) {
    name = `${base} (${n}).md`
    n++
  }
  taken.add(name.toLowerCase())
  return name
}

function yamlString(value: string): string {
  return /[:#[\]{}&*!|>'"%@`,]/.test(value) || value.trim() !== value
    ? `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    : value
}

/** Um parágrafo do doc virando linha de Markdown (menção [[Nome]], tag #tag). */
function paragraphMarkdown(p: TiptapNode): string {
  return (p.content ?? [])
    .map((n) => {
      // Tamanho de trecho (1.0.30) vira HTML embutido no Markdown.
      if (n.type === 'text') {
        return parseSpanRuns(n.text ?? '')
          .filter((run) => !run.marker)
          .map((run) =>
            run.size === 'pequeno'
              ? `<small>${run.text}</small>`
              : run.size
                ? `<span style="font-size:${SPAN_SCALE[run.size]}em">${run.text}</span>`
                : run.text,
          )
          .join('')
      }
      if (n.type === 'mention') return `[[${String(n.attrs?.label ?? '')}]]`
      if (n.type === 'tagMention') return `#${String(n.attrs?.label ?? '')}`
      return ''
    })
    .join('')
}

function propertyMarkdown(
  db: SqliteDatabase,
  worldId: string,
  card: Card,
  visibleTitles: Map<string, string>,
): string[] {
  const type = card.typeId ? listCardTypes(db, worldId).find((t) => t.id === card.typeId) : undefined
  const lines: string[] = []
  const calendar = getCalendar(db, worldId)
  const seen = new Set<string>()
  const render = (label: string, value: unknown): void => {
    if (value === null || value === undefined || value === '') return
    if (Array.isArray(value)) {
      const items = value
        .map((v) => (typeof v === 'string' && visibleTitles.has(v) ? `[[${visibleTitles.get(v)}]]` : String(v)))
        .filter((v) => v !== '')
      if (items.length > 0) lines.push(`- **${label}:** ${items.join(', ')}`)
      return
    }
    if (isFantasyDateValue(value)) {
      lines.push(`- **${label}:** ${formatFantasyDateShort(calendar, value)}`)
      return
    }
    if (typeof value === 'string' && visibleTitles.has(value)) {
      lines.push(`- **${label}:** [[${visibleTitles.get(value)}]]`)
      return
    }
    if (typeof value === 'object') return
    lines.push(`- **${label}:** ${String(value)}`)
  }
  for (const field of type?.schema ?? []) {
    seen.add(field.key)
    render(field.label, card.properties[field.key])
  }
  for (const [key, value] of Object.entries(card.properties)) {
    if (!seen.has(key)) render(key, value)
  }
  return lines
}

/** O .md de um card (frontmatter + capa + propriedades + texto). */
export function cardToMarkdown(
  db: SqliteDatabase,
  card: Card,
  opts: { typeName: string | null; coverFile: string | null; visibleTitles: Map<string, string> },
): string {
  const tags = extractTags(card.content)
  const front = ['---', `title: ${yamlString(card.title)}`]
  if (opts.typeName) front.push(`tipo: ${yamlString(opts.typeName)}`)
  if (tags.length > 0) front.push(`tags: [${tags.map(yamlString).join(', ')}]`)
  front.push('---', '', `# ${card.title}`, '')
  if (opts.coverFile) front.push(`![[${opts.coverFile}]]`, '')
  const props = propertyMarkdown(db, card.worldId, card, opts.visibleTitles)
  if (props.length > 0) front.push('## Propriedades', '', ...props, '')
  const doc = asDoc(card.content)
  const body: string[] = []
  for (const p of doc.content ?? []) {
    if (p.type !== 'paragraph') continue
    const children = p.content ?? []
    // Parágrafo final só de tags já foi para o frontmatter.
    if (children.length > 0 && children.every((n) => n.type === 'tagMention')) continue
    body.push(paragraphMarkdown(p))
  }
  while (body.length > 0 && body[body.length - 1].trim() === '') body.pop()
  return [...front, ...body].join('\n').trimEnd() + '\n'
}

/**
 * Exporta os cards do mundo como Markdown num .zip: um .md por card e
 * as capas em `anexos/`. No modo jogador, só o que o jogador pode ver.
 */
export function exportMarkdownZip(
  db: SqliteDatabase,
  mediaDir: string,
  worldId: string,
  destPath: string,
  opts?: PlayerViewOptions,
): MarkdownExportSummary {
  const world = getWorld(db, worldId)
  if (!world) throw new Error('world-not-found')
  const cards = listCards(db, worldId, undefined, opts)
  const types = new Map(listCardTypes(db, worldId).map((t) => [t.id, t.name]))
  const visibleTitles = new Map(cards.map((c) => [c.id, c.title]))
  const zip = new AdmZip()
  const taken = new Set<string>()
  const takenAttachments = new Set<string>()
  let attachments = 0
  for (const card of cards) {
    let coverFile: string | null = null
    if (card.coverMediaId) {
      const media = db
        .prepare(`SELECT file_path, name FROM media WHERE id = ? AND world_id = ? AND type <> 'document'`)
        .get(card.coverMediaId, worldId) as { file_path: string; name: string } | undefined
      if (media) {
        const abs = join(mediaDir, media.file_path)
        if (existsSync(abs)) {
          const ext = extname(media.file_path) || extname(media.name) || '.png'
          const base = card.title.replace(/[\\/:*?"<>|#[\]]/g, '-').trim() || 'capa'
          let name = `${base}${ext}`
          let n = 2
          while (takenAttachments.has(name.toLowerCase())) {
            name = `${base} (${n})${ext}`
            n++
          }
          takenAttachments.add(name.toLowerCase())
          zip.addFile(`anexos/${name}`, readFileSync(abs))
          coverFile = `anexos/${name}`
          attachments++
        }
      }
    }
    const md = cardToMarkdown(db, card, {
      typeName: card.typeId ? (types.get(card.typeId) ?? null) : null,
      coverFile,
      visibleTitles,
    })
    zip.addFile(markdownFileName(card.title, taken), Buffer.from(md, 'utf-8'))
  }
  writeFileSync(destPath, zip.toBuffer())
  return { path: destPath, cards: cards.length, attachments }
}

/* ---------------- importar ---------------- */

export interface ParsedMarkdownNote {
  title: string
  typeName: string | null
  tags: string[]
  body: string
}

/** Lê frontmatter simples (chave: valor, tags em lista) + título. */
export function parseMarkdownNote(fileName: string, text: string): ParsedMarkdownNote {
  let rest = text.replace(/^\uFEFF/, '')
  const meta = new Map<string, string>()
  const metaTags: string[] = []
  if (rest.startsWith('---')) {
    const end = rest.indexOf('\n---', 3)
    if (end > 0) {
      const block = rest.slice(3, end)
      let inTags = false
      for (const line of block.split('\n')) {
        const item = line.match(/^\s*-\s+(.+)$/)
        if (item && inTags) {
          metaTags.push(item[1].trim().replace(/^["']|["']$/g, ''))
          continue
        }
        const kv = line.match(/^([A-Za-zÀ-ÿ_-]+)\s*:\s*(.*)$/)
        if (!kv) {
          inTags = false
          continue
        }
        const key = kv[1].toLowerCase()
        inTags = key === 'tags' || key === 'tag'
        meta.set(key, kv[2].trim())
      }
      rest = rest.slice(end + 4).replace(/^\r?\n/, '')
    }
  }
  const tags = new Set<string>(metaTags.map(normalizeTag).filter(Boolean))
  const rawTags = meta.get('tags') ?? meta.get('tag') ?? ''
  for (const piece of rawTags.replace(/^\[|\]$/g, '').split(',')) {
    const tag = normalizeTag(piece.trim().replace(/^["']|["']$/g, ''))
    if (tag) tags.add(tag)
  }
  let title = (meta.get('title') ?? meta.get('titulo') ?? meta.get('título') ?? '')
    .replace(/^["']|["']$/g, '')
    .trim()
  const lines = rest.split('\n')
  const h1Index = lines.findIndex((l) => /^#\s+\S/.test(l))
  if (!title && h1Index >= 0) title = lines[h1Index].replace(/^#\s+/, '').trim()
  if (h1Index >= 0 && normalizeTitle(lines[h1Index].replace(/^#\s+/, '')) === normalizeTitle(title)) {
    lines.splice(h1Index, 1)
  }
  if (!title) title = basename(fileName).replace(/\.(md|markdown|txt)$/i, '').trim()
  const typeName = (meta.get('tipo') ?? meta.get('type') ?? '').replace(/^["']|["']$/g, '').trim() || null
  return { title, typeName, tags: [...tags], body: lines.join('\n').trim() }
}

const INLINE_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|#([\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu

/** Corpo da nota virando documento do card, com menções e tags em linha. */
export function markdownBodyToDoc(
  body: string,
  resolveTitle: (title: string) => string | null,
  extraTags: string[],
): { content: CardContent; mentionsLinked: number } {
  let mentionsLinked = 0
  const paragraphs: TiptapNode[] = []
  for (const block of body.split(/\n\s*\n/)) {
    const text = block.replace(/\n/g, ' ').trim()
    if (!text) continue
    const children: TiptapNode[] = []
    let last = 0
    for (const match of text.matchAll(INLINE_RE)) {
      const index = match.index ?? 0
      // `#` de título Markdown (## …) não é tag.
      if (match[3] !== undefined && index > 0 && text[index - 1] === '#') continue
      if (index > last) children.push({ type: 'text', text: text.slice(last, index) })
      if (match[1] !== undefined) {
        const targetTitle = match[1].trim()
        const label = (match[2] ?? match[1]).trim()
        const id = resolveTitle(targetTitle)
        if (id) {
          children.push({ type: 'mention', attrs: { id, label } })
          mentionsLinked++
        } else {
          children.push({ type: 'text', text: match[0] })
        }
      } else if (match[3] !== undefined) {
        children.push({ type: 'tagMention', attrs: { label: normalizeTag(match[3]) } })
      }
      last = index + match[0].length
    }
    if (last < text.length) children.push({ type: 'text', text: text.slice(last) })
    paragraphs.push({ type: 'paragraph', content: children })
  }
  if (paragraphs.length === 0) paragraphs.push({ type: 'paragraph' })
  let content: CardContent = { type: 'doc', content: paragraphs }
  const inlineTags = extractTags(content)
  const allTags = [...new Set([...inlineTags, ...extraTags.map(normalizeTag).filter(Boolean)])]
  if (allTags.length > 0) content = setTags(content, allTags)
  return { content, mentionsLinked }
}

/**
 * Importa notas Markdown já lidas (nome + texto) para um mundo.
 * Duas passadas: primeiro os cards existem (criados/atualizados),
 * depois o texto entra com as menções resolvidas — assim [[links]]
 * entre notas importadas juntas viram ligação de verdade.
 */
export function importMarkdownNotes(
  db: SqliteDatabase,
  worldId: string,
  notes: { name: string; text: string }[],
  duplicate: MarkdownDuplicateMode,
): MarkdownImportSummary {
  const world = getWorld(db, worldId)
  if (!world) throw new Error('world-not-found')
  const summary: MarkdownImportSummary = { created: 0, updated: 0, skipped: 0, mentionsLinked: 0, failed: [] }
  const types = listCardTypes(db, worldId)
  const typeByName = new Map(types.map((t) => [normalizeTitle(t.name), t.id]))
  const existingByTitle = new Map<string, Card>()
  for (const card of listCards(db, worldId)) {
    const key = normalizeTitle(card.title)
    if (!existingByTitle.has(key)) existingByTitle.set(key, card)
  }
  type Job = { note: ParsedMarkdownNote; cardId: string; isNew: boolean }
  const jobs: Job[] = []
  const batchByTitle = new Map<string, string>()
  for (const raw of notes.slice(0, MAX_IMPORT_FILES)) {
    try {
      if (typeof raw.text !== 'string' || raw.text.includes('\u0000')) {
        throw new Error('markdown-invalido')
      }
      const note = parseMarkdownNote(raw.name, raw.text)
      if (!note.title) throw new Error('markdown-sem-titulo')
      const key = normalizeTitle(note.title)
      const existing = existingByTitle.get(key)
      const inBatch = batchByTitle.get(key)
      if ((existing || inBatch) && duplicate === 'skip') {
        summary.skipped++
        continue
      }
      const typeId = note.typeName ? (typeByName.get(normalizeTitle(note.typeName)) ?? null) : null
      if ((existing || inBatch) && duplicate === 'update') {
        const cardId = existing?.id ?? inBatch!
        jobs.push({ note, cardId, isNew: false })
        summary.updated++
        continue
      }
      const created = createCard(db, { worldId, title: note.title, typeId })
      jobs.push({ note, cardId: created.id, isNew: true })
      summary.created++
      if (!batchByTitle.has(key)) batchByTitle.set(key, created.id)
      if (!existingByTitle.has(key)) existingByTitle.set(key, created)
    } catch (err) {
      summary.failed.push({ name: raw.name, error: err instanceof Error ? err.message : String(err) })
    }
  }
  const resolveTitle = (title: string): string | null => {
    const key = normalizeTitle(title)
    return batchByTitle.get(key) ?? existingByTitle.get(key)?.id ?? null
  }
  for (const job of jobs) {
    try {
      const { content, mentionsLinked } = markdownBodyToDoc(job.note.body, resolveTitle, job.note.tags)
      summary.mentionsLinked += mentionsLinked
      const typeId = job.note.typeName
        ? (typeByName.get(normalizeTitle(job.note.typeName)) ?? undefined)
        : undefined
      updateCard(db, job.cardId, {
        content,
        ...(typeId !== undefined ? { typeId } : {}),
      })
    } catch (err) {
      summary.failed.push({ name: job.note.title, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return summary
}

function readNoteFile(path: string): { name: string; text: string } {
  const stat = statSync(path)
  if (stat.size > MAX_MD_BYTES) throw new Error('markdown-muito-grande')
  return { name: basename(path), text: readFileSync(path, 'utf-8') }
}

function notesFromZip(path: string, failed: { name: string; error: string }[]): { name: string; text: string }[] {
  const zip = new AdmZip(path)
  const notes: { name: string; text: string }[] = []
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue
    const name = entry.entryName
    if (name.startsWith('__MACOSX/') || basename(name).startsWith('.')) continue
    if (!/\.(md|markdown)$/i.test(name)) continue
    try {
      const data = entry.getData()
      if (data.length > MAX_MD_BYTES) throw new Error('markdown-muito-grande')
      notes.push({ name: basename(name), text: data.toString('utf-8') })
    } catch (err) {
      failed.push({ name, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return notes
}

function notesFromFolder(dir: string, failed: { name: string; error: string }[]): { name: string; text: string }[] {
  const notes: { name: string; text: string }[] = []
  const walk = (current: string, depth: number): void => {
    if (depth > 8 || notes.length >= MAX_IMPORT_FILES) return
    let entries: string[]
    try {
      entries = readdirSync(current)
    } catch (err) {
      failed.push({ name: current, error: err instanceof Error ? err.message : String(err) })
      return
    }
    for (const entry of entries) {
      if (entry.startsWith('.')) continue
      const path = join(current, entry)
      try {
        const stat = statSync(path)
        if (stat.isDirectory()) walk(path, depth + 1)
        else if (/\.(md|markdown)$/i.test(entry)) notes.push(readNoteFile(path))
      } catch (err) {
        failed.push({ name: entry, error: err instanceof Error ? err.message : String(err) })
      }
    }
  }
  walk(dir, 0)
  return notes
}

/**
 * Importa de caminhos escolhidos na tela: arquivos .md, .zip de notas
 * ou pastas (recursivo). Arquivo ruim vira falha na lista, sem derrubar
 * o resto.
 */
export function importMarkdownPaths(
  db: SqliteDatabase,
  worldId: string,
  paths: string[],
  duplicate: MarkdownDuplicateMode,
): MarkdownImportSummary {
  const failed: { name: string; error: string }[] = []
  const notes: { name: string; text: string }[] = []
  for (const path of paths) {
    try {
      const stat = statSync(path)
      if (stat.isDirectory()) notes.push(...notesFromFolder(path, failed))
      else if (/\.zip$/i.test(path)) notes.push(...notesFromZip(path, failed))
      else if (/\.(md|markdown|txt)$/i.test(path)) notes.push(readNoteFile(path))
      else failed.push({ name: basename(path), error: 'markdown-tipo-nao-suportado' })
    } catch (err) {
      failed.push({ name: basename(path), error: err instanceof Error ? err.message : String(err) })
    }
  }
  const summary = importMarkdownNotes(db, worldId, notes, duplicate)
  summary.failed = [...failed, ...summary.failed]
  return summary
}

/**
 * Histórico de versões dentro do app (0.6.14, pedido do laderic): a
 * seção "Novidades" das Configurações lê o `CHANGELOG.md` da raiz do
 * repositório, embutido no app na build — fonte única de verdade, sem
 * lista duplicada para manter. Cada versão nova escrita no CHANGELOG
 * aparece sozinha na tela.
 *
 * O formato do arquivo é o de sempre: `## 0.6.14 — Título (2026-12-11)`
 * por versão, com `### Novo`/`### Corrigido`, itens `- ...` (com
 * continuação indentada) e parágrafos. Entrada fora do padrão não
 * quebra a tela: cabeçalho sem número de versão vira uma entrada com o
 * próprio texto como título, e qualquer linha estranha vira parágrafo.
 */

export interface ChangelogBlock {
  kind: 'heading' | 'bullet' | 'paragraph'
  /** Texto do bloco, ainda com a marcação leve (`**negrito**`, `` `código` ``). */
  text: string
}

export interface ChangelogEntry {
  /** Versão ("0.6.14"); null quando o cabeçalho não traz número. */
  version: string | null
  /** Título da versão, sem o número e sem a data. */
  title: string
  /** Data no fim do cabeçalho ("2026-12-11"); null quando não há. */
  date: string | null
  blocks: ChangelogBlock[]
}

const VERSION_HEADING = /^##\s+(\d+\.\d+\.\d+)\s*(?:—|–|-)?\s*(.*?)\s*$/
const ANY_HEADING = /^##\s+(.*?)\s*$/
const DATE_AT_END = /\((\d{4}-\d{2}-\d{2})\)\s*$/

/** Quebra o CHANGELOG em entradas por versão, na ordem do arquivo (mais nova primeiro). */
export function parseChangelog(markdown: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null
  let open: ChangelogBlock | null = null

  const closeBlock = () => {
    if (current && open && open.text.trim()) current.blocks.push({ ...open, text: open.text.trim() })
    open = null
  }

  for (const rawLine of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.replace(/\s+$/, '')
    const versionMatch = line.match(VERSION_HEADING)
    const anyMatch = versionMatch ? null : line.match(ANY_HEADING)
    if (versionMatch || anyMatch) {
      closeBlock()
      let title = (versionMatch ? versionMatch[2] : anyMatch![1]).trim()
      let date: string | null = null
      const dateMatch = title.match(DATE_AT_END)
      if (dateMatch) {
        date = dateMatch[1]
        title = title.slice(0, dateMatch.index).trim()
      }
      current = { version: versionMatch ? versionMatch[1] : null, title, date, blocks: [] }
      entries.push(current)
      continue
    }
    if (!current) continue // preâmbulo do arquivo, antes da primeira versão
    if (!line.trim()) {
      closeBlock()
      continue
    }
    if (/^---+$/.test(line.trim())) {
      closeBlock()
      continue
    }
    const subHeading = line.match(/^###\s+(.*?)\s*$/)
    if (subHeading) {
      closeBlock()
      current.blocks.push({ kind: 'heading', text: subHeading[1] })
      continue
    }
    const bullet = line.match(/^-\s+(.*)$/)
    if (bullet) {
      closeBlock()
      open = { kind: 'bullet', text: bullet[1].trim() }
      continue
    }
    // Continuação do item/parágrafo aberto (linha indentada ou texto
    // corrido) ou parágrafo novo.
    const text = line.trim()
    if (open) open.text += ` ${text}`
    else open = { kind: 'paragraph', text }
  }
  closeBlock()
  return entries
}

/**
 * Edição de texto do card no celular (0.7.1): inserir menção `@` e tag
 * `#` escolhidas na sugestão, do mesmo jeito que o editor do desktop —
 * a menção/tag entra no texto como `@Título`/`#tag` e o `setBodyText`
 * do núcleo reconhece de volta, guardando o nó de verdade em linha
 * (nada de texto puro que quebra a ligação). Funções puras, testáveis
 * sem banco nem tela.
 */
import {
  addMention,
  docText,
  normalizeTag,
  replaceRange,
  setBodyText,
  type CardBirthday,
  type CardContent,
  type TextTrigger,
  type TimelineEvent,
} from '@atlas/core'

export interface DraftInsert {
  /** Documento novo do rascunho (com o nó de menção/tag dentro). */
  content: CardContent
  /** Texto novo do textarea (o que o documento mostra). */
  text: string
  /** Onde o cursor fica depois da inserção. */
  cursor: number
}

/** Insere a menção escolhida no lugar do `@consulta` digitado. */
export function insertMentionIntoDraft(
  content: CardContent,
  text: string,
  trigger: TextTrigger,
  target: { id: string; title: string },
): DraftInsert {
  // Se depois do cursor já há um espaço (a menção está no meio da frase),
  // não põe outro — senão ficariam dois espaços (mesma regra do desktop).
  const after = text[trigger.end]
  const addedSpace = after !== ' ' && after !== '\n'
  const replacement = addedSpace ? `@${target.title} ` : `@${target.title}`
  const nextText = replaceRange(text, trigger.start, trigger.end, replacement)
  const nextContent = setBodyText(addMention(content, target.id, target.title), nextText)
  return {
    content: nextContent,
    text: docText(nextContent),
    cursor: trigger.start + target.title.length + 1 + (addedSpace ? 1 : 0),
  }
}

/** Insere a tag escolhida (ou criada) no lugar do `#consulta` digitado. */
export function insertTagIntoDraft(
  content: CardContent,
  text: string,
  trigger: TextTrigger,
  tag: string,
): DraftInsert | null {
  const clean = normalizeTag(tag)
  if (!clean) return null
  const after = text[trigger.end]
  const addedSpace = after !== ' ' && after !== '\n'
  const replacement = addedSpace ? `#${clean} ` : `#${clean}`
  const nextText = replaceRange(text, trigger.start, trigger.end, replacement)
  const nextContent = setBodyText(content, nextText, [clean])
  return {
    content: nextContent,
    text: docText(nextContent),
    cursor: trigger.start + clean.length + 1 + (addedSpace ? 1 : 0),
  }
}

/** Eventos agrupados por ano, na ordem cronológica que o núcleo entrega. */
export function groupEventsByYear(events: TimelineEvent[]): { year: number; events: TimelineEvent[] }[] {
  const groups: { year: number; events: TimelineEvent[] }[] = []
  for (const event of events) {
    const last = groups[groups.length - 1]
    if (last && last.year === event.year) last.events.push(event)
    else groups.push({ year: event.year, events: [event] })
  }
  return groups
}

/**
 * Idade atual a partir do aniversário que o núcleo calcula: sem ano de
 * nascimento ou sem data atual do mundo, não dá para saber (null). No
 * dia do aniversário a idade já é a nova; antes dele, é a do próximo
 * aniversário menos um.
 */
export function currentAge(birthday: Pick<CardBirthday, 'daysUntil' | 'nextAge'>): number | null {
  if (birthday.daysUntil === null || birthday.nextAge === null) return null
  return birthday.daysUntil === 0 ? birthday.nextAge : birthday.nextAge - 1
}

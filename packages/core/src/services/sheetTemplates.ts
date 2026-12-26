import type { SheetField, SheetFieldKind, SheetTableColumn, SheetTableRow, SheetTemplate, SimpleSheetData } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { enSheets, ptSheets } from '../locales/sheetsData'
import { cardTypeKeyFromName } from './store'

/**
 * Modelos pré-feitos de ficha (0.4.1, revistos na 0.4.2) — constantes do
 * núcleo, não vão ao banco: ao criar uma ficha a partir de um modelo, os
 * campos dele são copiados para a ficha, e dali em diante a ficha é livre
 * (o modelo não muda as fichas já criadas).
 *
 * Todos os modelos são fichas SIMPLES editáveis, no estilo de card
 * (seções com campos de rótulo + valor, adicionar/remover campos e
 * seções, tudo editável). Não existe mais "Planilha em branco" (0.4.2):
 * planilha só existe quando importada de um .xlsx de fora.
 *
 * Cada modelo diz quais tipos de card ele serve (`cardTypes`, pelo NOME
 * do tipo): a ficha de Criatura é para card de Criatura; Personagem RPG
 * e NPC são para card de Personagem. PDFs e Excels importados servem
 * para qualquer card (são fichas genéricas de fora).
 */

export type SheetFieldSpec = {
  label: string
  kind?: SheetFieldKind
  /** Valor inicial (ex.: atributo começando em 0). */
  value?: string
  /** Nº de bolinhas (kind 'dots', 1..10). */
  dots?: number
  /** Opções (kind 'select'). */
  options?: string[]
  /** Máximo do recurso (kind 'resource', 0.6.54). */
  max?: number
  /** Quantidade de caixinhas (kind 'uses', 0.6.54). */
  uses?: number
  /** Conta do campo calculado (kind 'calculated', 0.6.56). */
  formula?: string
  /** Dado do botão de rolar (0.6.56). */
  rollDie?: SheetField['rollDie']
  /** Colunas da tabela (kind 'table', 0.6.55), com ids estáveis para traduzir. */
  columns?: SheetTableColumn[]
  /** Linhas iniciais da tabela (kind 'table'). */
  rows?: SheetTableRow[]
  /** Coluna de bônus da rolagem da tabela. */
  rollBonusColumnId?: string
}

function toField(spec: SheetFieldSpec, sectionIdx: number, fieldIdx: number): SheetField {
  const kind: SheetFieldKind = spec.kind ?? 'text'
  const field: SheetField = { id: `campo-${sectionIdx + 1}-${fieldIdx + 1}`, label: spec.label, kind, value: spec.value ?? '' }
  if (kind === 'dots') field.dots = Math.max(1, Math.min(10, spec.dots ?? 5))
  if (kind === 'select') field.options = (spec.options ?? []).filter((o) => o.trim() !== '').slice(0, 20)
  if (kind === 'resource') {
    field.max = spec.max ?? 10
    field.temp = 0
    if (field.value === '') field.value = String(field.max)
  }
  if (kind === 'uses') {
    field.uses = Math.max(1, Math.min(60, spec.uses ?? 6))
    if (field.value === '') field.value = '0'
  }
  if (kind === 'calculated') field.formula = spec.formula ?? ''
  if (kind === 'table') {
    field.columns = JSON.parse(JSON.stringify(spec.columns ?? [])) as SheetTableColumn[]
    field.rows = JSON.parse(JSON.stringify(spec.rows ?? [])) as SheetTableRow[]
    if (spec.rollBonusColumnId) field.rollBonusColumnId = spec.rollBonusColumnId
  }
  if (spec.rollDie) field.rollDie = spec.rollDie
  return field
}

function simpleTemplate(
  id: string,
  name: string,
  description: string,
  cardTypes: string[],
  sections: { title: string; fields: SheetFieldSpec[] }[],
): SheetTemplate {
  const data: SimpleSheetData = {
    sections: sections.map((s, i) => ({
      id: `secao-${i + 1}`,
      title: s.title,
      fields: s.fields.map((f, j) => toField(f, i, j)),
    })),
  }
  return { id, name, description, kind: 'simples', cardTypes, data }
}

export const SHEET_TEMPLATES: SheetTemplate[] = [
  simpleTemplate(
    'personagem-rpg',
    'Ficha de Personagem RPG',
    'Para o herói da campanha: identidade, atributos, recursos e perícias.',
    ['Personagem'],
    [
      { title: 'Identidade', fields: [{ label: 'Nome' }, { label: 'Raça' }, { label: 'Classe' }, { label: 'Nível', kind: 'number' }, { label: 'Antecedente' }] },
      {
        title: 'Atributos',
        // O campo de bolinhas é genérico (0.4.2, adendo): não vem com uma
        // lista fixa de nomes — a seção nasce vazia e quem usa cria o
        // campo em "+ Campo → Bolinhas": escreve o nome do atributo
        // (ex.: Carisma) e escolhe quantas bolinhas quer.
        fields: [],
      },
      {
        title: 'Recursos',
        fields: [
          { label: 'Vida', kind: 'number' },
          { label: 'Mana', kind: 'number' },
          { label: 'Armadura', kind: 'number' },
          { label: 'Ouro', kind: 'number' },
        ],
      },
      {
        title: 'Perícias',
        fields: [],
      },
      { title: 'Anotações', fields: [{ label: 'Anotações', kind: 'notes' }] },
    ],
  ),
  simpleTemplate(
    'npc-simples',
    'Ficha de NPC simples',
    'Para quem aparece na história: quem é, onde está, se está vivo e o que quer.',
    ['Personagem'],
    [
      {
        title: 'Identidade',
        fields: [
          { label: 'Nome' },
          { label: 'Local' },
          { label: 'Status', kind: 'select', options: ['Vivo', 'Morto', 'Desconhecido'] },
        ],
      },
      { title: 'Detalhes', fields: [{ label: 'Aparência' }, { label: 'Personalidade' }, { label: 'Objetivo' }, { label: 'Segredo' }] },
      { title: 'Anotações', fields: [{ label: 'Anotações', kind: 'notes' }] },
    ],
  ),
  simpleTemplate(
    'criatura',
    'Ficha de Criatura',
    'Para monstros e bichos do mundo: o que é, onde vive e como luta.',
    ['Criatura'],
    [
      { title: 'Identidade', fields: [{ label: 'Nome' }, { label: 'Tipo' }, { label: 'Habitat' }, { label: 'Tamanho' }] },
      {
        title: 'Atributos',
        fields: [
          { label: 'Perigo', kind: 'number' },
          { label: 'Vida', kind: 'number' },
          { label: 'Velocidade', kind: 'number' },
        ],
      },
      { title: 'Habilidades', fields: [{ label: 'Ataque' }, { label: 'Defesa' }, { label: 'Habilidade especial' }] },
      { title: 'Anotações', fields: [{ label: 'Anotações', kind: 'notes' }] },
    ],
  ),
  // Modelos completos (0.6.57): já montados com recurso, caixinhas,
  // tabela, calculado e botão de rolar — inspirados nos jeitos das
  // fichas que o laderic mandou, sem copiar arte nem texto de sistema.
  simpleTemplate(
    'heroi-classico',
    'Herói clássico (completo)',
    'Ficha completa de aventura: atributos, PV/PM, defesa calculada, perícias e ataques com botão de rolar.',
    ['Personagem'],
    [
      {
        title: 'Identidade',
        fields: [
          { label: 'Nome' },
          { label: 'Jogador' },
          { label: 'Raça / Ancestralidade' },
          { label: 'Classe' },
          { label: 'Nível', kind: 'number', value: '1' },
          { label: 'Origem' },
        ],
      },
      {
        title: 'Atributos',
        fields: [
          { label: 'Força', kind: 'number', value: '0' },
          { label: 'Destreza', kind: 'number', value: '0' },
          { label: 'Constituição', kind: 'number', value: '0' },
          { label: 'Inteligência', kind: 'number', value: '0' },
          { label: 'Sabedoria', kind: 'number', value: '0' },
          { label: 'Carisma', kind: 'number', value: '0' },
        ],
      },
      {
        title: 'Recursos',
        fields: [
          { label: 'PV', kind: 'resource', max: 20 },
          { label: 'PM', kind: 'resource', max: 10 },
          { label: 'Defesa', kind: 'calculated', formula: '10 + Destreza' },
          { label: 'Iniciativa', kind: 'calculated', formula: 'Destreza', rollDie: 'd20' },
          { label: 'Ouro', kind: 'number', value: '0' },
        ],
      },
      {
        title: 'Perícias',
        fields: [
          {
            label: 'Perícias',
            kind: 'table',
            rollDie: 'd20',
            rollBonusColumnId: 'bonus',
            columns: [
              { id: 'pericia', label: 'Perícia', kind: 'text' },
              { id: 'bonus', label: 'Bônus', kind: 'number' },
              { id: 'treinada', label: 'Treinada', kind: 'checkbox' },
            ],
            rows: [
              { id: 'linha-1', cells: { pericia: 'Atletismo', bonus: '0', treinada: 'false' } },
              { id: 'linha-2', cells: { pericia: 'Furtividade', bonus: '0', treinada: 'false' } },
              { id: 'linha-3', cells: { pericia: 'Percepção', bonus: '0', treinada: 'false' } },
              { id: 'linha-4', cells: { pericia: 'Persuasão', bonus: '0', treinada: 'false' } },
              { id: 'linha-5', cells: { pericia: 'Sobrevivência', bonus: '0', treinada: 'false' } },
            ],
          },
        ],
      },
      {
        title: 'Ataques',
        fields: [
          {
            label: 'Ataques',
            kind: 'table',
            rollDie: 'd20',
            rollBonusColumnId: 'bonus',
            columns: [
              { id: 'ataque', label: 'Ataque', kind: 'text' },
              { id: 'bonus', label: 'Bônus', kind: 'number' },
              { id: 'dano', label: 'Dano', kind: 'text' },
            ],
            rows: [
              { id: 'linha-1', cells: { ataque: '', bonus: '0', dano: '' } },
              { id: 'linha-2', cells: { ataque: '', bonus: '0', dano: '' } },
            ],
          },
        ],
      },
      {
        title: 'Equipamento',
        fields: [
          {
            label: 'Equipamento',
            kind: 'table',
            columns: [
              { id: 'item', label: 'Item', kind: 'text' },
              { id: 'qtd', label: 'Qtd.', kind: 'number' },
              { id: 'peso', label: 'Peso', kind: 'number' },
            ],
            rows: [{ id: 'linha-1', cells: { item: '', qtd: '1', peso: '0' } }],
          },
        ],
      },
      { title: 'Anotações', fields: [{ label: 'Anotações', kind: 'notes' }] },
    ],
  ),
  simpleTemplate(
    'investigador-horror',
    'Investigador de horror (completo)',
    'Para mistério e medo: vida, sanidade, esforço, perícias de investigação e condições marcáveis.',
    ['Personagem'],
    [
      {
        title: 'Identidade',
        fields: [{ label: 'Nome' }, { label: 'Ocupação' }, { label: 'Idade', kind: 'number' }],
      },
      {
        title: 'Atributos',
        fields: [
          { label: 'Corpo', kind: 'number', value: '0' },
          { label: 'Mente', kind: 'number', value: '0' },
          { label: 'Presença', kind: 'number', value: '0' },
        ],
      },
      {
        title: 'Recursos',
        fields: [
          { label: 'Vida', kind: 'resource', max: 12 },
          { label: 'Sanidade', kind: 'resource', max: 10 },
          { label: 'Esforço', kind: 'uses', uses: 6 },
        ],
      },
      {
        title: 'Perícias',
        fields: [
          {
            label: 'Perícias',
            kind: 'table',
            rollDie: 'd20',
            rollBonusColumnId: 'bonus',
            columns: [
              { id: 'pericia', label: 'Perícia', kind: 'text' },
              { id: 'bonus', label: 'Bônus', kind: 'number' },
            ],
            rows: [
              { id: 'linha-1', cells: { pericia: 'Investigação', bonus: '0' } },
              { id: 'linha-2', cells: { pericia: 'Medicina', bonus: '0' } },
              { id: 'linha-3', cells: { pericia: 'Ocultismo', bonus: '0' } },
              { id: 'linha-4', cells: { pericia: 'Luta', bonus: '0' } },
              { id: 'linha-5', cells: { pericia: 'Fuga', bonus: '0' } },
            ],
          },
        ],
      },
      {
        title: 'Condições',
        fields: [
          {
            label: 'Condições',
            kind: 'table',
            columns: [
              { id: 'condicao', label: 'Condição', kind: 'text' },
              { id: 'ativa', label: 'Ativa', kind: 'checkbox' },
            ],
            rows: [
              { id: 'linha-1', cells: { condicao: 'Ferido', ativa: 'false' } },
              { id: 'linha-2', cells: { condicao: 'Abalado', ativa: 'false' } },
              { id: 'linha-3', cells: { condicao: 'Exausto', ativa: 'false' } },
            ],
          },
        ],
      },
      {
        title: 'Inventário',
        fields: [
          {
            label: 'Inventário',
            kind: 'table',
            columns: [
              { id: 'item', label: 'Item', kind: 'text' },
              { id: 'qtd', label: 'Qtd.', kind: 'number' },
            ],
            rows: [{ id: 'linha-1', cells: { item: '', qtd: '1' } }],
          },
        ],
      },
      {
        title: 'Anotações',
        fields: [
          { label: 'Pistas', kind: 'notes' },
          { label: 'Anotações', kind: 'notes' },
        ],
      },
    ],
  ),
  simpleTemplate(
    'exploracao-simples',
    'Exploração simples (completo)',
    'Para desbravar o mapa: vida, provisões e tochas em caixinhas, equipamento e rumos.',
    ['Personagem'],
    [
      {
        title: 'Identidade',
        fields: [{ label: 'Nome' }, { label: 'Papel' }],
      },
      {
        title: 'Atributos',
        fields: [
          { label: 'Força', kind: 'number', value: '0' },
          { label: 'Agilidade', kind: 'number', value: '0' },
          { label: 'Mente', kind: 'number', value: '0' },
        ],
      },
      {
        title: 'Recursos',
        fields: [
          { label: 'Vida', kind: 'resource', max: 10 },
          { label: 'Provisões', kind: 'uses', uses: 10 },
          { label: 'Tochas', kind: 'uses', uses: 6 },
          { label: 'Ouro', kind: 'number', value: '0' },
        ],
      },
      {
        title: 'Perícias',
        fields: [
          {
            label: 'Perícias',
            kind: 'table',
            rollDie: 'd6',
            rollBonusColumnId: 'bonus',
            columns: [
              { id: 'pericia', label: 'Perícia', kind: 'text' },
              { id: 'bonus', label: 'Bônus', kind: 'number' },
            ],
            rows: [
              { id: 'linha-1', cells: { pericia: 'Explorar', bonus: '0' } },
              { id: 'linha-2', cells: { pericia: 'Furtividade', bonus: '0' } },
              { id: 'linha-3', cells: { pericia: 'Negociar', bonus: '0' } },
            ],
          },
        ],
      },
      {
        title: 'Equipamento',
        fields: [
          {
            label: 'Equipamento',
            kind: 'table',
            columns: [
              { id: 'item', label: 'Item', kind: 'text' },
              { id: 'qtd', label: 'Qtd.', kind: 'number' },
              { id: 'espacos', label: 'Espaços', kind: 'number' },
            ],
            rows: [{ id: 'linha-1', cells: { item: '', qtd: '1', espacos: '1' } }],
          },
        ],
      },
      { title: 'Mapa e rumos', fields: [{ label: 'Mapa e rumos', kind: 'notes' }] },
    ],
  ),
  simpleTemplate(
    'personagem-narrativo',
    'Personagem narrativo (completo)',
    'Para histórias sem muita conta: traços, vínculos, fôlego e pontos de história.',
    ['Personagem'],
    [
      {
        title: 'Identidade',
        fields: [{ label: 'Nome' }, { label: 'Conceito' }, { label: 'Origem' }],
      },
      {
        title: 'Traços',
        fields: [
          {
            label: 'Traços',
            kind: 'table',
            rollDie: 'd6',
            rollBonusColumnId: 'forca',
            columns: [
              { id: 'traco', label: 'Traço', kind: 'text' },
              { id: 'forca', label: 'Força', kind: 'number' },
            ],
            rows: [
              { id: 'linha-1', cells: { traco: '', forca: '1' } },
              { id: 'linha-2', cells: { traco: '', forca: '1' } },
              { id: 'linha-3', cells: { traco: '', forca: '1' } },
            ],
          },
        ],
      },
      {
        title: 'Vínculos',
        fields: [
          {
            label: 'Vínculos',
            kind: 'table',
            columns: [
              { id: 'quem', label: 'Quem', kind: 'text' },
              { id: 'ligacao', label: 'Ligação', kind: 'text' },
            ],
            rows: [{ id: 'linha-1', cells: { quem: '', ligacao: '' } }],
          },
        ],
      },
      {
        title: 'Recursos',
        fields: [
          { label: 'Fôlego', kind: 'uses', uses: 5 },
          { label: 'Pontos de história', kind: 'uses', uses: 3 },
        ],
      },
      {
        title: 'Detalhes',
        fields: [
          { label: 'Aparência', kind: 'notes' },
          { label: 'Personalidade', kind: 'notes' },
          { label: 'Objetivo', kind: 'notes' },
        ],
      },
      { title: 'Anotações', fields: [{ label: 'Anotações', kind: 'notes' }] },
    ],
  ),
]

export function getSheetTemplate(id: string): SheetTemplate | null {
  return SHEET_TEMPLATES.find((t) => t.id === id) ?? null
}

/* ---------------- localização (0.6.7) ---------------- */

/** Texto do dicionário de modelos, ou o texto original quando não há chave. */
function sheetText(locale: Locale, key: string, fallback: string): string {
  const dict: Record<string, string> = locale === 'en' ? enSheets : ptSheets
  return dict[key] ?? fallback
}

/**
 * O modelo com nome, descrição, títulos de seção, rótulos de campo e
 * opções traduzidos (0.6.7) — cópia nova, o `SHEET_TEMPLATES` original
 * continua em português. Sem a chave no dicionário (modelo novo, por
 * exemplo), o texto fica o original em português.
 */
export function localizeSheetTemplate(locale: Locale, template: SheetTemplate): SheetTemplate {
  const base = `sheets.template.${template.id}`
  const data = template.data
  if (!('sections' in data)) return { ...template }
  // Rótulo original -> traduzido, para a conta do campo calculado
  // continuar apontando para o campo certo no outro idioma (0.6.57).
  const labelMap = new Map<string, string>()
  for (const section of data.sections) {
    for (const field of section.fields) {
      labelMap.set(field.label, sheetText(locale, `${base}.${section.id}.${field.id}.label`, field.label))
    }
  }
  const translateFormula = (formula: string | undefined): string | undefined => {
    if (!formula) return formula
    let out = formula
    // Do nome mais longo para o mais curto, para um não comer o outro.
    for (const [from, to] of [...labelMap.entries()].sort((a, b) => b[0].length - a[0].length)) {
      if (from === to) continue
      out = out.split(`[${from}]`).join(`[${to}]`)
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${from.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'gu'), to)
    }
    return out
  }
  return {
    ...template,
    name: sheetText(locale, `${base}.name`, template.name),
    description: sheetText(locale, `${base}.description`, template.description),
    data: {
      sections: data.sections.map((section) => ({
        ...section,
        title: sheetText(locale, `${base}.${section.id}.title`, section.title),
        fields: section.fields.map((field) => ({
          ...field,
          label: sheetText(locale, `${base}.${section.id}.${field.id}.label`, field.label),
          options: field.options?.map((opt, i) =>
            sheetText(locale, `${base}.${section.id}.${field.id}.option.${i}`, opt),
          ),
          formula: translateFormula(field.formula),
          columns: field.columns?.map((col) => ({
            ...col,
            label: sheetText(locale, `${base}.${section.id}.${field.id}.column.${col.id}.label`, col.label),
          })),
          rows: field.rows?.map((row) => ({
            ...row,
            cells: Object.fromEntries(
              Object.entries(row.cells).map(([colId, value]) => [
                colId,
                sheetText(locale, `${base}.${section.id}.${field.id}.row.${row.id}.${colId}`, value),
              ]),
            ),
          })),
        })),
      })),
    },
  }
}

/** Todos os modelos no idioma (0.6.7). */
export function localizedSheetTemplates(locale: Locale): SheetTemplate[] {
  return SHEET_TEMPLATES.map((t) => localizeSheetTemplate(locale, t))
}

/** Cópia profunda dos dados de um modelo, para a ficha nascer independente dele. No idioma (0.6.7): rótulos de seção e campo já nascem traduzidos. */
export function templateDataCopy(template: SheetTemplate, locale: Locale = 'pt-BR'): SimpleSheetData | { cells: Record<string, string> } {
  return JSON.parse(JSON.stringify(localizeSheetTemplate(locale, template).data)) as SimpleSheetData | { cells: Record<string, string> }
}

/**
 * O modelo serve para um card deste tipo? Compara pela CHAVE estável do
 * tipo (0.6.7): o nome do tipo pode estar em pt-BR (mundos antigos) ou
 * em en (mundos novos) e o modelo guarda os tipos em português.
 */
export function templateAppliesToCardType(template: SheetTemplate, cardTypeName: string): boolean {
  const types = template.cardTypes ?? []
  if (types.length === 0) return true
  const key = cardTypeKeyFromName(cardTypeName)
  if (key === null) return types.includes(cardTypeName)
  return types.some((n) => cardTypeKeyFromName(n) === key)
}

/** Nomes dos tipos do modelo no idioma (0.6.7). */
export function templateCardTypeNames(locale: Locale, template: SheetTemplate): string[] {
  return (template.cardTypes ?? []).map((n) => {
    const key = cardTypeKeyFromName(n)
    return key ? translate(locale, `cardtype.${key}.name`) : n
  })
}

/**
 * Modelos que servem para um card, pelo NOME do tipo do card (0.4.2).
 * Card sem tipo (ou de outro tipo) não tem modelo próprio — só as fichas
 * importadas (PDF/Excel) servem para ele.
 */
export function templatesForCardType(cardTypeName: string | null): SheetTemplate[] {
  if (!cardTypeName) return []
  return SHEET_TEMPLATES.filter((t) => (t.cardTypes ?? []).includes(cardTypeName))
}

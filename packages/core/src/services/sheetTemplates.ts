import type { SheetField, SheetFieldKind, SheetTemplate, SimpleSheetData } from '../types'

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
  /** Nº de bolinhas (kind 'dots', 1..10). */
  dots?: number
  /** Opções (kind 'select'). */
  options?: string[]
}

function toField(spec: SheetFieldSpec, sectionIdx: number, fieldIdx: number): SheetField {
  const kind: SheetFieldKind = spec.kind ?? 'text'
  const field: SheetField = { id: `campo-${sectionIdx + 1}-${fieldIdx + 1}`, label: spec.label, kind, value: '' }
  if (kind === 'dots') field.dots = Math.max(1, Math.min(10, spec.dots ?? 5))
  if (kind === 'select') field.options = (spec.options ?? []).filter((o) => o.trim() !== '').slice(0, 20)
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
]

export function getSheetTemplate(id: string): SheetTemplate | null {
  return SHEET_TEMPLATES.find((t) => t.id === id) ?? null
}

/** Cópia profunda dos dados de um modelo, para a ficha nascer independente dele. */
export function templateDataCopy(template: SheetTemplate): SimpleSheetData | { cells: Record<string, string> } {
  return JSON.parse(JSON.stringify(template.data)) as SimpleSheetData | { cells: Record<string, string> }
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

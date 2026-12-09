import type { SheetTemplate, SimpleSheetData } from '../types'

/**
 * Modelos pré-feitos de ficha (0.4.1) — constantes do núcleo, não vão ao
 * banco: ao criar uma ficha a partir de um modelo, os campos dele são
 * copiados para a ficha, e dali em diante a ficha é livre (o modelo não
 * muda as fichas já criadas).
 *
 * A ficha simples é montada como uma parte de card: seções com campos de
 * rótulo + valor (como as propriedades de um card), e o usuário pode
 * adicionar/remover campos e seções. A planilha continua existindo como
 * uma das opções — é o modelo "Planilha em branco".
 */

function simpleTemplate(id: string, name: string, description: string, sections: { title: string; fields: string[] }[]): SheetTemplate {
  const data: SimpleSheetData = {
    sections: sections.map((s, i) => ({
      id: `secao-${i + 1}`,
      title: s.title,
      fields: s.fields.map((label, j) => ({ id: `campo-${i + 1}-${j + 1}`, label, value: '' })),
    })),
  }
  return { id, name, description, kind: 'simples', data }
}

export const SHEET_TEMPLATES: SheetTemplate[] = [
  simpleTemplate(
    'personagem-rpg',
    'Ficha de Personagem RPG',
    'Para o herói da campanha: identidade, atributos, recursos e perícias.',
    [
      { title: 'Identidade', fields: ['Nome', 'Raça', 'Classe', 'Nível', 'Antecedente'] },
      { title: 'Atributos', fields: ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma'] },
      { title: 'Recursos', fields: ['Vida', 'Mana', 'Armadura', 'Ouro'] },
      { title: 'Perícias', fields: ['Acrobacia', 'Furtividade', 'Percepção', 'Persuasão'] },
    ],
  ),
  simpleTemplate(
    'npc-simples',
    'Ficha de NPC simples',
    'Para quem aparece na história: quem é, onde está e o que quer.',
    [
      { title: 'Identidade', fields: ['Nome', 'Função', 'Local', 'Facção'] },
      { title: 'Detalhes', fields: ['Aparência', 'Personalidade', 'Objetivo', 'Segredo'] },
    ],
  ),
  simpleTemplate(
    'criatura',
    'Ficha de Criatura',
    'Para monstros e bichos do mundo: o que é, onde vive e como luta.',
    [
      { title: 'Identidade', fields: ['Nome', 'Tipo', 'Habitat', 'Tamanho'] },
      { title: 'Atributos', fields: ['Perigo', 'Vida', 'Velocidade'] },
      { title: 'Habilidades', fields: ['Ataque', 'Defesa', 'Habilidade especial'] },
    ],
  ),
  {
    id: 'planilha-branco',
    name: 'Planilha em branco',
    description: 'Grade livre com as fórmulas em português (=SOMA, =MÉDIA, =SE…).',
    kind: 'planilha',
    data: { cells: {} },
  },
]

export function getSheetTemplate(id: string): SheetTemplate | null {
  return SHEET_TEMPLATES.find((t) => t.id === id) ?? null
}

/** Cópia profunda dos dados de um modelo, para a ficha nascer independente dele. */
export function templateDataCopy(template: SheetTemplate): SimpleSheetData | { cells: Record<string, string> } {
  return JSON.parse(JSON.stringify(template.data)) as SimpleSheetData | { cells: Record<string, string> }
}

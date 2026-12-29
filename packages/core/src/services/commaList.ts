/**
 * Lista separada por vírgula (dias da semana, chips do card, opções
 * da ficha): o texto do campo é cru enquanto a pessoa digita — quem
 * guarda a lista é `parseCommaList`, e o campo mostra o texto como
 * foi digitado (ver CommaListInput no desktop). Antes o campo fazia
 * split/trim/filter e re-juntava a cada tecla, então a vírgula
 * recém-digitada no fim sumia e não dava para escrever o próximo
 * item (bug achado pelo laderic na 1.0.36).
 */

/** Texto do campo → lista limpa: sem vazios, sem espaços das bordas. */
export function parseCommaList(text: string, maxItems?: number): string[] {
  const items = text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
  return maxItems === undefined ? items : items.slice(0, maxItems)
}

/** Lista → texto do campo (`Deh, Ronuh, Kel`). */
export function formatCommaList(items: readonly string[]): string {
  return items.join(', ')
}

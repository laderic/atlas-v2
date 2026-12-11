/**
 * Textos do autosave (0.6.7): os avisos de falha ao salvar, mostrados
 * como toast pelo `lib/autosave.ts` do renderer (via `tNow`).
 */

export const ptAutosave = {
  'autosave.cardFailed': 'Não foi possível salvar: a edição continua pendente',
  'autosave.cardLastFailed': 'Não foi possível salvar a última edição',
  'autosave.chapterFailed': 'Não foi possível salvar o capítulo: o texto continua pendente',
  'autosave.chapterLastFailed': 'Não foi possível salvar a última edição do capítulo',
} as const

export const enAutosave = {
  'autosave.cardFailed': 'Could not save: your edit is still pending',
  'autosave.cardLastFailed': 'Could not save the last edit',
  'autosave.chapterFailed': 'Could not save the chapter: the text is still pending',
  'autosave.chapterLastFailed': 'Could not save the last edit to the chapter',
} as const

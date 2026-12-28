/**
 * Idiomas da interface (0.6.7): Português (pt-BR, padrão) e Inglês (en).
 *
 * Como funciona:
 * - Cada domínio tem um arquivo próprio em `locales/` (`common.ts`,
 *   `nav.ts`, `cards.ts`...) com dois mapas planos: `ptX` e `enX`.
 *   As chaves são as mesmas nos dois — o teste de `v067.test.ts` falha
 *   se faltar ou sobrar uma chave em qualquer idioma.
 * - `translate(locale, key, vars)` devolve o texto no idioma, com
 *   `{variavel}` substituída por `vars`. Se a chave não existir em inglês,
 *   cai para o português; se não existir em nenhum, devolve a chave.
 * - O renderer usa o `useT()` de `store/locale.ts` (que reage à troca de
 *   idioma sem reiniciar); o processo principal usa `translate` direto
 *   com o idioma guardado em `meta` (`locale`).
 * - Só a interface é traduzida: conteúdo do usuário (títulos, textos,
 *   nomes de mundos/pastas) continua exatamente como ele escreveu.
 */
import { enAutosave, ptAutosave } from './autosave'
import { enCards, ptCards } from './cards'
import { enCardTypes, ptCardTypes } from './cardTypes'
import { enCommon, ptCommon } from './common'
import { enDice, ptDice } from './dice'
import { enDocuments, ptDocuments } from './documents'
import { enEditor, ptEditor } from './editorTools'
import { enErrors, ptErrors } from './errors'
import { enExports, ptExports } from './exports'
import { enFeatures, ptFeatures } from './features'
import { enGameTable, ptGameTable } from './gameTable'
import { enGenerators, ptGenerators } from './generators'
import { enGraph, ptGraph } from './graph'
import { enGoals, ptGoals } from './goals'
import { enHome, ptHome } from './home'
import { enImportExport, ptImportExport } from './importExport'
import { enMain, ptMain } from './main'
import { enMaps, ptMaps } from './maps'
import { enMedia, ptMedia } from './media'
import { enMentions, ptMentions } from './mentions'
import { enMisc, ptMisc } from './misc'
import { enNav, ptNav } from './nav'
import { enPomodoro, ptPomodoro } from './pomodoro'
import { enRadio, ptRadio } from './radio'
import { enSettings, ptSettings } from './settings'
import { enSheets, ptSheets } from './sheets'
// `sheetsData.ts` (modelos de ficha, dados do núcleo) exporta os mesmos
// nomes que `sheets.ts` (tela de fichas) — importa com alias.
import { enSheets as enSheetsData, ptSheets as ptSheetsData } from './sheetsData'
import { enStatistics, ptStatistics } from './statistics'
import { enReview, ptReview } from './review'
import { enStamps, ptStamps } from './stamps'
import { enTerrain, ptTerrain } from './terrain'
import { enTimeline, ptTimeline } from './timeline'
import { enTutorial, ptTutorial } from './tutorial'
import { enWriting, ptWriting } from './writing'

export type Locale = 'pt-BR' | 'en'

export { errorCode, translateError } from './errors'

export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'pt-BR', label: 'Português' },
  { id: 'en', label: 'English' },
]

export function isLocale(value: unknown): value is Locale {
  return value === 'pt-BR' || value === 'en'
}

/** Idioma padrão quando não há escolha guardada. */
export const DEFAULT_LOCALE: Locale = 'pt-BR'

/** Código do dicionário do corretor (0.6.6) para cada idioma. */
export function spellcheckLanguage(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'pt-BR'
}

export type Dict = Record<string, string>

/** Todos os textos em português (a fonte da verdade das chaves). */
export const pt = {
  ...ptAutosave,
  ...ptCards,
  ...ptCardTypes,
  ...ptCommon,
  ...ptDice,
  ...ptDocuments,
  ...ptEditor,
  ...ptErrors,
  ...ptExports,
  ...ptFeatures,
  ...ptGameTable,
  ...ptGenerators,
  ...ptGraph,
  ...ptGoals,
  ...ptHome,
  ...ptImportExport,
  ...ptMain,
  ...ptMaps,
  ...ptMedia,
  ...ptMentions,
  ...ptMisc,
  ...ptNav,
  ...ptPomodoro,
  ...ptRadio,
  ...ptSettings,
  ...ptSheets,
  ...ptSheetsData,
  ...ptStatistics,
  ...ptReview,
  ...ptStamps,
  ...ptTerrain,
  ...ptTimeline,
  ...ptTutorial,
  ...ptWriting,
}

/** Chave de tradução válida (qualquer chave do dicionário em português). */
export type TKey = keyof typeof pt

/**
 * Todos os textos em inglês — `Record<TKey, string>` obriga as MESMAS
 * chaves do `pt`: faltar ou sobrar uma chave em inglês é erro de compilação.
 */
export const en: Record<TKey, string> = {
  ...enAutosave,
  ...enCards,
  ...enCardTypes,
  ...enCommon,
  ...enDice,
  ...enDocuments,
  ...enEditor,
  ...enErrors,
  ...enExports,
  ...enFeatures,
  ...enGameTable,
  ...enGenerators,
  ...enGraph,
  ...enGoals,
  ...enHome,
  ...enImportExport,
  ...enMain,
  ...enMaps,
  ...enMedia,
  ...enMentions,
  ...enMisc,
  ...enNav,
  ...enPomodoro,
  ...enRadio,
  ...enSettings,
  ...enSheets,
  ...enSheetsData,
  ...enStatistics,
  ...enReview,
  ...enStamps,
  ...enTerrain,
  ...enTimeline,
  ...enTutorial,
  ...enWriting,
}

export function dictFor(locale: Locale): Dict {
  return locale === 'en' ? en : pt
}

function interpolate(raw: string, vars?: Record<string, string | number>): string {
  if (!vars) return raw
  return raw.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] === undefined ? `{${name}}` : String(vars[name]),
  )
}

/**
 * Traduz uma chave. `key` pode ser qualquer string: se não existir no
 * dicionário, devolve a própria chave (nunca quebra a tela).
 */
export function translate(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const dict = dictFor(locale)
  const raw = dict[key] ?? (locale === 'en' ? (pt as Dict)[key] : undefined) ?? key
  return interpolate(raw, vars)
}

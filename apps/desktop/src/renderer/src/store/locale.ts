import { create } from 'zustand'
import { dictFor, isLocale, translate, type Locale, type TKey } from '@atlas/core/locales'

/**
 * Idioma da interface (0.6.7): Português (pt-BR, padrão) ou Inglês (en).
 * A escolha fica guardada nas configurações do app (`meta`, chave
 * `locale`) e vale ao reabrir. Trocar o idioma re-renderiza o app
 * inteiro na hora — sem reiniciar. O processo principal lê a mesma chave
 * para os diálogos nativos e o dicionário do corretor.
 */
interface LocaleState {
  locale: Locale
  loaded: boolean
  load: () => Promise<void>
  setLocale: (locale: Locale) => Promise<void>
}

export const useLocale = create<LocaleState>()((set) => ({
  locale: 'pt-BR',
  loaded: false,
  load: async () => {
    try {
      const result = await window.atlas.appSettings.get('locale')
      const locale = result.ok && isLocale(result.data) ? result.data : 'pt-BR'
      document.documentElement.lang = locale
      set({ locale, loaded: true })
    } catch {
      set({ loaded: true })
    }
  },
  setLocale: async (locale) => {
    set({ locale })
    document.documentElement.lang = locale
    try {
      await window.atlas.appSettings.set('locale', locale)
    } catch {
      // Sem banco por perto, a escolha vale só nesta abertura.
    }
  },
}))

/** Tradutor do componente: `const t = useT()` e depois `t('nav.cards')`. */
export function useT(): (key: TKey | (string & {}), vars?: Record<string, string | number>) => string {
  const locale = useLocale((s) => s.locale)
  return (key, vars) => translate(locale, key, vars)
}

/** Tradutor fora de componente (toasts, autosave): lê o idioma atual. */
export function tNow(key: TKey | (string & {}), vars?: Record<string, string | number>): string {
  return translate(useLocale.getState().locale, key, vars)
}

/** Dicionário do idioma atual (para formatar datas com o idioma certo). */
export function currentDict(): Record<string, string> {
  return dictFor(useLocale.getState().locale)
}

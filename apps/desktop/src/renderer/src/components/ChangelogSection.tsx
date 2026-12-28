import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { filterChangelogHighlights, parseChangelog, type ChangelogBlock } from '@atlas/core/browser'
import { useLocale, useT } from '../store/locale'
// Fonte única de verdade (0.6.14): o CHANGELOG.md da raiz do
// repositório, embutido no app na build. Cada versão nova escrita lá
// aparece aqui sozinha, sem lista duplicada para manter.
import changelogText from '../../../../../../CHANGELOG.md?raw'

/**
 * Seção "Novidades" das Configurações (0.6.14, pedido do laderic):
 * o que cada versão do Atlas foi colocando, da mais nova para a mais
 * antiga, dentro do app — sem precisar ir ao GitHub. Cada versão é
 * recolhível para não virar uma parede de texto, e a versão instalada
 * vem aberta e destacada. O conteúdo vem do `CHANGELOG.md` (em
 * português); a interface da seção segue o idioma escolhido. Desde a
 * 0.6.15 a tela mostra só as novidades de cada versão (Novo,
 * Adicionado, Corrigido, Alterado, Confirmado): Limitações, Testes e
 * Pendências são bastidor e ficam só no CHANGELOG do GitHub — o
 * filtro é `filterChangelogHighlights`, no core.
 */

/** Marcação leve do CHANGELOG: **negrito**, `código` e *itálico*. */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`'))
      return (
        <code key={i} className="rounded bg-raised px-1 py-0.5 text-[0.85em]">
          {part.slice(1, -1)}
        </code>
      )
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>
    return part
  })
}

function ChangelogBlocks({ blocks }: { blocks: ChangelogBlock[] }) {
  const groups: (ChangelogBlock | ChangelogBlock[])[] = []
  for (const block of blocks) {
    const last = groups[groups.length - 1]
    if (block.kind === 'bullet' && Array.isArray(last)) last.push(block)
    else if (block.kind === 'bullet') groups.push([block])
    else groups.push(block)
  }
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group, i) =>
        Array.isArray(group) ? (
          <ul key={i} className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed">
            {group.map((block, j) => (
              <li key={j}>{renderInline(block.text)}</li>
            ))}
          </ul>
        ) : group.kind === 'heading' ? (
          <h4 key={i} className="mt-1 font-serif text-base">
            {renderInline(group.text)}
          </h4>
        ) : (
          <p key={i} className="text-sm leading-relaxed">
            {renderInline(group.text)}
          </p>
        ),
      )}
    </div>
  )
}

export function CurrentVersionNews() {
  const t = useT()
  const entries = useMemo(() => filterChangelogHighlights(parseChangelog(changelogText)), [])
  const [currentVersion, setCurrentVersion] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void window.atlas.app.version().then((result) => {
      if (alive && result.ok) setCurrentVersion(result.data)
    }).catch(() => undefined)
    return () => { alive = false }
  }, [])
  const entry = entries.find((item) => item.version === currentVersion) ?? entries[0]
  if (!entry) return null
  return (
    <section className="card-surface flex flex-col gap-2 border-accent p-5" aria-label={t('settings.news.title')} data-current-news>
      <h3 className="font-serif text-lg">{t('settings.news.title')}{entry.version ? ` — ${entry.version}` : ''}</h3>
      <p className="text-sm text-muted">{t('settings.news.description')}</p>
      <p className="font-serif text-base font-medium">{entry.title}</p>
      <ChangelogBlocks blocks={entry.blocks} />
    </section>
  )
}

export function ChangelogSection() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const entries = useMemo(() => filterChangelogHighlights(parseChangelog(changelogText)), [])
  const [currentVersion, setCurrentVersion] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void window.atlas.app
      .version()
      .then((result) => {
        if (alive && result.ok) setCurrentVersion(result.data)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  return (
    <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.changelog.title')}>
      <h3 className="font-serif text-lg">{t('settings.changelog.title')}</h3>
      <p className="text-sm text-muted">{t('settings.changelog.description')}</p>
      {locale !== 'pt-BR' && <p className="text-sm text-muted">{t('settings.changelog.portugueseOnly')}</p>}
      {entries.length === 0 ? (
        <p className="text-sm text-muted">{t('settings.changelog.empty')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {entries.map((entry, index) => {
            const isCurrent = entry.version !== null && entry.version === currentVersion
            return (
              <details
                key={`${entry.version ?? 'sem-versao'}-${index}`}
                open={isCurrent || index === 0}
                className={`rounded-lg border px-3 py-2 ${isCurrent ? 'border-accent bg-raised' : 'border-line'}`}
              >
                <summary className="cursor-pointer text-sm">
                  <span className="font-serif text-base font-medium">
                    {entry.version ? `${entry.version} — ` : ''}
                    {entry.title}
                  </span>
                  {entry.date && <span className="ml-2 text-xs text-muted">{entry.date}</span>}
                  {isCurrent && (
                    <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-ink">
                      {t('settings.changelog.current')}
                    </span>
                  )}
                </summary>
                <div className="mt-2">
                  <ChangelogBlocks blocks={entry.blocks} />
                </div>
              </details>
            )
          })}
        </div>
      )}
    </section>
  )
}

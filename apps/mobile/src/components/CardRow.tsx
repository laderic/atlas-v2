import type { Card } from '@atlas/core'
import { useApp } from '../lib/appContext'
import { Cover } from './ui'
import { cardBaseImage } from '../lib/queries'

/** Linha de card na lista: miniatura/capa, nome, tipo e estado. */
export function CardRow({
  card,
  typeName,
  worldName,
  onOpen,
}: {
  card: Card
  typeName?: string
  worldName?: string
  onOpen: () => void
}) {
  const { db, t } = useApp()
  const sub = [worldName, typeName ?? t('mobile.card.noType')].filter(Boolean).join(' · ')
  return (
    <button type="button" className="card-row" onClick={onOpen}>
      <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="thumb" baseImage={cardBaseImage(db, card)} />
      <span className="card-row-main">
        <span className="card-row-title">{card.title}</span>
        <span className="card-row-sub">
          <span className={`status-dot${card.status === 'rascunho' ? ' status-dot--draft' : ''}`} />
          {sub}
          {' · '}
          {card.status === 'canon' ? t('mobile.card.statusCanon') : t('mobile.card.statusDraft')}
        </span>
      </span>
      <span className="card-row-chevron" aria-hidden="true">›</span>
    </button>
  )
}

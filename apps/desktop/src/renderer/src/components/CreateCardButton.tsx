import { useState } from 'react'
import { useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { TypePicker } from './TypePicker'

/**
 * Botão "+ Card" (1.0.1): criar card novo é a ação principal da seção
 * Cards, então o botão mora no topo da seção, ao lado das abas de
 * visão — aparece igual na Lista, na Tabela, nas Colunas e na
 * Galeria (antes só existia dentro da Lista, e nas outras visões não
 * dava para criar). Clicar abre a grade de tipos; escolher cria o
 * card e abre o editor. No modo jogador o botão não aparece.
 *
 * `folderId`: pasta onde o card nasce (a Lista passa a pasta do
 * filtro; nas outras visões nasce sem pasta). `className`/`label`
 * deixam o mesmo botão servir ao estado vazio da Lista.
 */
export function CreateCardButton({
  folderId,
  className = 'shrink-0 rounded bg-accent px-4 py-2 font-medium text-accent-ink',
  label,
}: {
  folderId?: string
  className?: string
  label?: string
}) {
  const t = useT()
  const readOnly = usePlayerMode()
  const { cardTypes, createCard, selectCard } = useWorkspace()
  const [showTypePicker, setShowTypePicker] = useState(false)

  if (readOnly) return null

  return (
    <>
      <button className={className} data-create-card onClick={() => setShowTypePicker(true)}>
        {label ?? t('cards.create')}
      </button>
      {showTypePicker && (
        <TypePicker
          types={cardTypes}
          onClose={() => setShowTypePicker(false)}
          onPick={async (typeId) => {
            setShowTypePicker(false)
            const card = await createCard({ title: t('cards.newCardTitle'), typeId: typeId ?? undefined, folderId })
            selectCard(card.id)
          }}
        />
      )}
    </>
  )
}

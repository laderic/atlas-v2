import { useState } from 'react'
import { characterTemplates, docFromText, type CharacterTemplate } from '@atlas/core/browser'
import { useLocale, useT } from '../store/locale'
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
  const locale = useLocale((s) => s.locale)
  const readOnly = usePlayerMode()
  const { cardTypes, createCard, selectCard } = useWorkspace()
  const [showTypePicker, setShowTypePicker] = useState(false)
  const [templateTypeId, setTemplateTypeId] = useState<string | null>(null)

  const createWithTemplate = async (typeId: string, template: CharacterTemplate) => {
    setTemplateTypeId(null)
    const card = await createCard({ title: t('cards.newCardTitle'), typeId, folderId })
    if (template.contentText) {
      await window.atlas.cards.update(card.id, { content: docFromText(template.contentText) })
      const worldId = useWorkspace.getState().activeWorldId
      if (worldId) await useWorkspace.getState().loadWorldData(worldId)
    }
    selectCard(card.id)
  }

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
            // Personagem (1.0.36): ao lado do simples, modelos mais
            // profundos — segundo passo só para esse tipo.
            const type = cardTypes.find((candidate) => candidate.id === typeId)
            if (type?.icon === 'user' && typeId) {
              setTemplateTypeId(typeId)
              return
            }
            const card = await createCard({ title: t('cards.newCardTitle'), typeId: typeId ?? undefined, folderId })
            selectCard(card.id)
          }}
        />
      )}
      {templateTypeId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('chartemplate.title')}
          data-char-template-modal
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setTemplateTypeId(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setTemplateTypeId(null)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-line bg-panel p-5 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-serif text-xl">{t('chartemplate.title')}</h2>
              <button className="rounded px-2 py-1 text-muted hover:text-ink" onClick={() => setTemplateTypeId(null)} aria-label={t('common.close')}>
                ×
              </button>
            </div>
            <p className="text-sm text-muted">{t('chartemplate.intro')}</p>
            <div className="mt-4 flex flex-col gap-2">
              {characterTemplates(locale).map((template) => (
                <button
                  key={template.id}
                  className="rounded-xl border border-line bg-raised px-4 py-3 text-left hover:border-accent"
                  data-char-template={template.id}
                  onClick={() => void createWithTemplate(templateTypeId, template)}
                >
                  <span className="font-serif text-lg">
                    {template.icon} {template.title}
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">{template.description}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

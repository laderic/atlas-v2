import { useEffect, useState } from 'react'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'
import { LoadingState } from './LoadingState'

/**
 * Sobre o Atlas (0.6.0, Fase 5): versão, licença do código, licença das
 * imagens e o que o app é — offline, sem conta, com os dados no computador
 * do usuário. O detalhe completo vive em `LICENSES.md`, na raiz do repo.
 */
export function AboutView() {
  const [version, setVersion] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const startTutorial = useUi((s) => s.startTutorial)

  useEffect(() => {
    let alive = true
    safeCall('Não foi possível carregar a versão', () => window.atlas.app.version())
      .then((v) => {
        if (alive) setVersion(v)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div className="flex items-center gap-4">
        <img src="atlas-icon.png" alt="Ícone do Atlas: rosa-dos-ventos com uma pena cruzada, sobre pergaminho" className="h-20 w-20 rounded-xl shadow-md" />
        <div>
          <h2 className="font-serif text-3xl">Atlas</h2>
          {error ? (
            <p className="text-sm text-danger">Não foi possível carregar a versão: {error}</p>
          ) : !version ? (
            <p className="text-sm text-muted">Carregando a versão…</p>
          ) : (
            <p className="text-sm text-muted">Versão {version} · app offline de worldbuilding para escritores e mestres de RPG</p>
          )}
        </div>
      </div>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label="Licença do código">
        <h3 className="font-serif text-lg">Código — licença PolyForm Noncommercial 1.0.0</h3>
        <p className="text-sm text-muted">
          O código do Atlas é distribuído sob a licença PolyForm Noncommercial 1.0.0 (arquivo{' '}
          <span className="font-medium text-ink">LICENSE</span> na raiz do projeto): pode usar, copiar, modificar e distribuir, só de graça — ninguém
          pode vender o Atlas nem uma versão modificada dele. Quem mudar o código tem que manter o app gratuito.
        </p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label="Licença das imagens">
        <h3 className="font-serif text-lg">Imagens — arte original do Atlas</h3>
        <p className="text-sm text-muted">
          Os 100 carimbos de mapa (montanhas, floresta, cidades, costa, água, construções, terreno, marcadores, estradas e ornamentos) e o ícone do app
          (rosa-dos-ventos com pena cruzada) são arte original feita para o Atlas. Não há imagem de estoque nem imagem de terceiros sem licença dentro do
          app — as imagens que você importa para os seus mundos continuam sendo suas.
        </p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label="Fontes e privacidade">
        <h3 className="font-serif text-lg">Fontes e privacidade</h3>
        <p className="text-sm text-muted">
          As fontes são só as do sistema (serifada de livro para a lore e a escrita, sans limpa para a interface) — nada é baixado. O Atlas é offline, sem
          conta e sem servidor: mundos, cards, mapas e backups ficam no seu computador.
        </p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label="Tutorial guiado">
        <h3 className="font-serif text-lg">Tutorial guiado</h3>
        <p className="text-sm text-muted">Um passeio passo a passo pelas áreas do app, destacando onde apertar em cada uma. Dá para pular a qualquer momento.</p>
        <div>
          <button className="btn btn-primary btn-sm mt-1" onClick={startTutorial}>
            Ver tutorial
          </button>
        </div>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label="Instalador">
        <h3 className="font-serif text-lg">Instalador</h3>
        <p className="text-sm text-muted">
          O instalador Windows ainda não é assinado: na primeira instalação o SmartScreen avisa, e basta clicar em “Mais informações &gt; Executar mesmo
          assim”. A assinatura depende de um certificado de assinatura de código, que ainda não foi comprado — quando houver, a mesma build passa a sair
          assinada, sem mudar nada no app.
        </p>
      </section>

      <p className="text-xs text-muted">
        Licenças completas em <span className="font-medium text-ink">LICENSE</span> (código, PolyForm Noncommercial 1.0.0) e{' '}
        <span className="font-medium text-ink">LICENSES.md</span> (imagens, fontes e dependências).
      </p>
      {version === null && !error && <LoadingState label="Carregando a versão…" lines={1} />}
    </div>
  )
}

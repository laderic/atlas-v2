import { Component, type ReactNode } from 'react'

/**
 * Rede de segurança das telas (0.7.2): se uma tela quebrar ao
 * renderizar, o app mostra um aviso com caminho de volta em vez de
 * fechar/tela branca. O banco não é tocado — os mundos continuam
 * guardados. Trocar de rota remonta a boundary (key na rota) e limpa
 * o erro.
 */
export class ErrorBoundary extends Component<
  {
    title: string
    hint: string
    backLabel: string
    onBack: () => void
    children: ReactNode
  },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(err: unknown): void {
    console.error('Atlas: erro numa tela', err)
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="screen">
        <div className="center-state">
          <span className="big-initial">A</span>
          <p>
            <strong>{this.props.title}</strong>
          </p>
          <p className="sheet-text">{this.props.hint}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              this.setState({ failed: false })
              this.props.onBack()
            }}
          >
            {this.props.backLabel}
          </button>
        </div>
      </div>
    )
  }
}

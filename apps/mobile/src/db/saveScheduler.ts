/**
 * Agenda de gravação do banco do celular (0.7.2).
 *
 * Gravar o banco é serializar ele INTEIRO (bytes + base64 + escrita no
 * arquivo) — a operação mais pesada do app. Escrevendo um capítulo, o
 * autosave chamava isso a cada pausa de digitação (~1,3s), em
 * sequência, na thread da tela: travamento e pressão de memória no
 * WebView até o Android encerrar o app ("fechou sozinho" escrevendo).
 *
 * A agenda limita a frequência: mudanças seguidas viram UMA gravação,
 * no máximo uma a cada `minIntervalMs`. `flush()` (pausar o app, sair
 * da tela, fechar) ignora o limite e grava na hora — nada se perde.
 * Se a gravação falhar, continua "sujo" e tenta de novo na próxima.
 */
export interface SaveScheduler {
  /** Marca que mudou e agenda a gravação (respeitando o intervalo mínimo). */
  schedule: () => void
  /** Grava agora, sem esperar o intervalo. Resolve quando terminar. */
  flush: () => Promise<void>
  readonly dirty: boolean
}

export function createSaveScheduler(options: {
  /** Serializa e grava; chamado no máximo uma vez por vez, em ordem. */
  write: () => Promise<void>
  /** Espera curta para juntar mudanças seguidas numa gravação só. */
  debounceMs?: number
  /** Intervalo mínimo entre gravações agendadas (flush ignora). */
  minIntervalMs?: number
  onError?: (err: unknown) => void
}): SaveScheduler {
  const debounceMs = options.debounceMs ?? 400
  const minIntervalMs = options.minIntervalMs ?? 4000
  let timer: ReturnType<typeof setTimeout> | null = null
  let chain: Promise<void> = Promise.resolve()
  let dirty = false
  let lastWriteAt = 0

  const runWrite = (): Promise<void> => {
    if (!dirty) return chain
    dirty = false
    lastWriteAt = Date.now()
    chain = chain.then(options.write).catch((err) => {
      dirty = true // tenta de novo na próxima mudança/pausa
      options.onError?.(err)
    })
    return chain
  }

  const schedule = (): void => {
    dirty = true
    if (timer) clearTimeout(timer)
    const sinceLast = Date.now() - lastWriteAt
    const wait = Math.max(debounceMs, minIntervalMs - sinceLast)
    timer = setTimeout(() => {
      timer = null
      void runWrite()
    }, wait)
  }

  const flush = (): Promise<void> => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    return runWrite()
  }

  return {
    schedule,
    flush,
    get dirty() {
      return dirty
    },
  }
}

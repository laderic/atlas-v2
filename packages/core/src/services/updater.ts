/**
 * Atualização do app (0.6.13): lógica pura dos estados da atualização.
 *
 * O Atlas se atualiza pelos Releases públicos do GitHub
 * (laderic/atlas-v2), com o `electron-updater` no processo principal.
 * Só Release conta como atualização — os artifacts de teste das builds
 * manuais ficam fora, como sempre: quem usa o Atlas só recebe versão
 * aprovada. Nada baixa nem instala sem o usuário clicar: ao abrir, o
 * app só verifica e avisa; baixar e reiniciar são botões nas
 * Configurações.
 *
 * Este arquivo não importa Electron nem Node: é a máquina de estados
 * que o main alimenta com os eventos do `autoUpdater` e que a tela de
 * Configurações desenha — assim os estados e as mensagens têm teste
 * sem precisar de rede nem de app empacotado.
 */

export type UpdateStatus =
  /** Nada verificado ainda nesta abertura. */
  | 'idle'
  /** Consultando o GitHub Releases. */
  | 'checking'
  /** Já está na versão mais nova publicada. */
  | 'up-to-date'
  /** Há uma versão mais nova esperando o usuário mandar baixar. */
  | 'available'
  /** Baixando a versão nova (percentual em `percent`). */
  | 'downloading'
  /** Baixada: falta o usuário apertar "Reiniciar e atualizar". */
  | 'downloaded'
  /** Algo falhou (sem internet, GitHub fora do ar...). Dá para tentar de novo. */
  | 'error'
  /** Atualização não funciona nesta cópia (app rodando do código-fonte). */
  | 'unsupported'

export interface UpdateState {
  status: UpdateStatus
  /** Versão instalada (a do package.json, via `app.getVersion()`). */
  currentVersion: string
  /** Versão nova encontrada, quando há (`available`/`downloading`/`downloaded`). */
  availableVersion: string | null
  /** Progresso do download, 0–100, só em `downloading`. */
  percent: number | null
  /** Mensagem crua do erro (detalhe técnico pequeno na tela), só em `error`. */
  error: string | null
}

export type UpdateEvent =
  | { type: 'check-started' }
  | { type: 'no-update' }
  | { type: 'update-available'; version: string }
  | { type: 'download-started' }
  | { type: 'download-progress'; percent: number }
  | { type: 'downloaded'; version: string }
  | { type: 'error'; message: string }

export function initialUpdateState(currentVersion: string, supported: boolean): UpdateState {
  return {
    status: supported ? 'idle' : 'unsupported',
    currentVersion,
    availableVersion: null,
    percent: null,
    error: null,
  }
}

/**
 * Transições da atualização. Eventos fora de ordem (o `autoUpdater`
 * pode repetir ou atrasar um aviso) não quebram o estado: por exemplo,
 * um progresso atrasado depois do download pronto é ignorado, e um
 * erro durante o download não apaga a versão que estava baixando —
 * o usuário pode tentar baixar de novo.
 */
export function reduceUpdateState(state: UpdateState, event: UpdateEvent): UpdateState {
  if (state.status === 'unsupported') return state
  switch (event.type) {
    case 'check-started':
      // Verificar de novo não pode desfazer um download pronto nem um
      // download em andamento.
      if (state.status === 'downloading' || state.status === 'downloaded') return state
      return { ...state, status: 'checking', percent: null, error: null }
    case 'no-update':
      if (state.status === 'downloading' || state.status === 'downloaded') return state
      return { ...state, status: 'up-to-date', availableVersion: null, percent: null, error: null }
    case 'update-available':
      if (state.status === 'downloading' || state.status === 'downloaded') return state
      return { ...state, status: 'available', availableVersion: event.version, percent: null, error: null }
    case 'download-started':
      if (state.status !== 'available' && state.status !== 'error') return state
      return { ...state, status: 'downloading', percent: 0, error: null }
    case 'download-progress':
      if (state.status !== 'downloading') return state
      return { ...state, percent: clampPercent(event.percent) }
    case 'downloaded':
      return {
        ...state,
        status: 'downloaded',
        availableVersion: event.version || state.availableVersion,
        percent: 100,
        error: null,
      }
    case 'error':
      // Download pronto não volta atrás por um erro tardio.
      if (state.status === 'downloaded') return state
      return { ...state, status: 'error', percent: null, error: event.message }
  }
}

function clampPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0
  return Math.min(100, Math.max(0, Math.round(percent)))
}

/**
 * Compara duas versões `x.y.z` (aceita prefixo `v` e sufixo de
 * pré-lançamento, que vale menos que a versão final). Devolve
 * negativo se `a` é mais antiga, 0 se iguais, positivo se `a` é mais
 * nova. O `electron-updater` já decide isso por dentro; aqui serve
 * para a interface e para os testes não dependerem dele.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a)
  const pb = parseVersion(b)
  for (let i = 0; i < 3; i++) {
    if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] - pb.parts[i]
  }
  if (pa.prerelease === pb.prerelease) return 0
  if (pa.prerelease === null) return 1
  if (pb.prerelease === null) return -1
  return pa.prerelease < pb.prerelease ? -1 : 1
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}

function parseVersion(version: string): { parts: [number, number, number]; prerelease: string | null } {
  const clean = version.trim().replace(/^v/i, '')
  const [core, ...rest] = clean.split('-')
  const nums = core.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10)
    return Number.isFinite(parsed) ? parsed : 0
  })
  return {
    parts: [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0],
    prerelease: rest.length > 0 ? rest.join('-') : null,
  }
}

export type UpdateErrorKind = 'network' | 'not-found' | 'generic'

/**
 * Classifica a mensagem crua do `autoUpdater` para a tela mostrar uma
 * frase simples no idioma escolhido, em vez do erro técnico em inglês.
 * O detalhe cru continua guardado no estado, pequeno, para quem quiser
 * reportar o problema.
 */
export function classifyUpdateError(message: string): UpdateErrorKind {
  const text = message.toLowerCase()
  if (
    text.includes('err_internet_disconnected') ||
    text.includes('err_name_not_resolved') ||
    text.includes('err_connection') ||
    text.includes('err_network') ||
    text.includes('enotfound') ||
    text.includes('econnrefused') ||
    text.includes('econnreset') ||
    text.includes('etimedout') ||
    text.includes('timed out') ||
    text.includes('getaddrinfo') ||
    text.includes('network')
  ) {
    return 'network'
  }
  if (
    text.includes('404') ||
    text.includes('not found') ||
    text.includes('cannot find latest') ||
    text.includes('no published versions')
  ) {
    return 'not-found'
  }
  return 'generic'
}

import { app, BrowserWindow, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import {
  CHANNELS,
  playerChannelAllowed,
  initialUpdateState,
  reduceUpdateState,
  type IpcResult,
  type UpdateEvent,
  type UpdateState,
} from '@atlas/core'

/**
 * Atualização do app (0.6.13): o Atlas se atualiza pelos Releases
 * públicos do GitHub (laderic/atlas-v2), com o `electron-updater` —
 * o companheiro do electron-builder, que já gera o instalador. O
 * endereço do feed vai embutido no pacote (`app-update.yml`, gerado a
 * partir do `publish` do electron-builder.yml); só Release conta como
 * atualização, os artifacts de teste das builds manuais ficam fora.
 *
 * Regras combinadas com o laderic:
 * - Ao abrir, o app só VERIFICA e avisa discretamente se houver versão
 *   nova (toast no renderer). Nada baixa nem instala sem clique:
 *   `autoDownload` e `autoInstallOnAppQuit` ficam desligados, e baixar
 *   / reiniciar são botões na seção Atualização das Configurações.
 * - Erro (sem internet, GitHub fora do ar) vira estado `error` com
 *   mensagem simples na tela — nunca trava o app. A verificação
 *   automática da abertura, se falhar, nem isso: volta para `idle`
 *   em silêncio, para não assustar quem abriu o app offline.
 * - Rodando do código-fonte (dev), atualização não funciona: o estado
 *   nasce `unsupported` e a tela explica.
 *
 * `ATLAS_UPDATE_FEED_URL` troca o feed por um endereço genérico
 * (https, ou http só em localhost) — é o gancho da sonda de
 * verificação, que serve um feed local com uma versão maior para
 * provar detectar/baixar/reiniciar sem publicar Release de verdade.
 */

let state: UpdateState = initialUpdateState(app.getVersion(), updaterSupported())
let wired = false
let automaticCheckInFlight = false

/**
 * A atualização só funciona na cópia instalada: empacotada e, no Linux,
 * rodando como AppImage (a variável `APPIMAGE` que o runtime define) —
 * sem ela o `electron-updater` se considera inativo e nem consulta.
 * No Windows (NSIS) e no macOS, empacotado basta.
 */
function updaterSupported(): boolean {
  if (!app.isPackaged) return false
  if (process.platform === 'linux' && !process.env.APPIMAGE) return false
  return true
}

function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

function broadcast(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(CHANNELS.updateChanged, state)
  }
}

// Lê o status sem o estreitamento de tipo do TS: `dispatch` troca o
// estado por fora do fluxo que o compilador enxerga.
function currentStatus(): UpdateState['status'] {
  return state.status
}

function dispatch(event: UpdateEvent): void {
  const next = reduceUpdateState(state, event)
  if (next !== state) {
    state = next
    broadcast()
  }
}

function feedOverride(): string | null {
  const raw = process.env.ATLAS_UPDATE_FEED_URL?.trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    const isLocalhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol === 'https:' || (url.protocol === 'http:' && isLocalhost)) return raw
  } catch {
    // Endereço inválido: ignora e usa o feed do GitHub embutido.
  }
  return null
}

function wireAutoUpdater(): void {
  if (wired) return
  wired = true
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false
  // Log no console do processo principal: se a atualização falhar no PC
  // do usuário, o motivo fica registrado em vez de sumir.
  autoUpdater.logger = console
  const feed = feedOverride()
  if (feed) autoUpdater.setFeedURL({ provider: 'generic', url: feed })

  autoUpdater.on('checking-for-update', () => dispatch({ type: 'check-started' }))
  autoUpdater.on('update-available', (info) => {
    automaticCheckInFlight = false
    dispatch({ type: 'update-available', version: info.version })
  })
  autoUpdater.on('update-not-available', () => {
    automaticCheckInFlight = false
    dispatch({ type: 'no-update' })
  })
  autoUpdater.on('download-progress', (progress) => {
    dispatch({ type: 'download-progress', percent: progress.percent })
  })
  autoUpdater.on('update-downloaded', (info) => {
    dispatch({ type: 'downloaded', version: info.version })
  })
  autoUpdater.on('error', (err) => {
    // Falha da verificação automática da abertura: silêncio (o catch
    // de `check` devolve o estado para `idle`). Erro de verificação
    // manual ou de download aparece na tela, em mensagem simples.
    if (automaticCheckInFlight) return
    dispatch({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  })
}

async function check(automatic: boolean): Promise<UpdateState> {
  if (state.status === 'unsupported') return state
  if (state.status === 'checking' || state.status === 'downloading' || state.status === 'downloaded') {
    return state
  }
  wireAutoUpdater()
  automaticCheckInFlight = automatic
  dispatch({ type: 'check-started' })
  try {
    // Rede ruim não pode deixar a tela em "Verificando…" para sempre:
    // se o GitHub não responder em 30 s, a verificação desiste com
    // mensagem simples (o pedido em si pode até completar depois — o
    // estado aceita o resultado tardio sem quebrar).
    const result = await Promise.race([
      autoUpdater.checkForUpdates(),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('update check timed out')), 30000),
      ),
    ])
    // Atualizador inativo devolve null sem emitir evento nenhum: sem
    // esta rede de segurança a tela ficaria em "Verificando…" para
    // sempre. Acontece, por exemplo, rodando o binário fora do AppImage.
    if (result === null && currentStatus() === 'checking') {
      state = initialUpdateState(app.getVersion(), false)
      broadcast()
    }
  } catch (err) {
    if (automatic) {
      // Offline na abertura não é erro para mostrar: volta ao repouso.
      state = initialUpdateState(app.getVersion(), true)
      broadcast()
    } else if (currentStatus() === 'checking') {
      dispatch({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  } finally {
    automaticCheckInFlight = false
  }
  return state
}

async function download(): Promise<UpdateState> {
  if (state.status !== 'available' && !(state.status === 'error' && state.availableVersion)) {
    return state
  }
  wireAutoUpdater()
  dispatch({ type: 'download-started' })
  try {
    await autoUpdater.downloadUpdate()
  } catch (err) {
    if (currentStatus() === 'downloading') {
      dispatch({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }
  return state
}

function install(): UpdateState {
  if (state.status !== 'downloaded') return state
  // Fecha o app, instala e abre de novo já na versão nova. O instalador
  // do Windows aparece (oneClick: false) — o usuário vê o que acontece.
  autoUpdater.quitAndInstall(false, true)
  return state
}

/** Handlers IPC da seção Atualização das Configurações. */
export function registerUpdaterIpc(isPlayerMode: () => boolean = () => false): void {
  // Mesma trava fail-closed do resto do main (1.0.22): estes canais
  // são classificados como permitidos no jogador, mas passam pela
  // classificação como todos os outros — nenhum canal fica de fora.
  const guard = <T>(channel: string, run: () => T): T | IpcResult<never> =>
    playerChannelAllowed(channel, isPlayerMode())
      ? run()
      : { ok: false, error: { code: 'atlas-error', message: 'modo-jogador-ativo' } }
  ipcMain.handle(CHANNELS.updateState, () => guard(CHANNELS.updateState, () => ok(state)))
  ipcMain.handle(CHANNELS.updateCheck, () =>
    guard(CHANNELS.updateCheck, async () => ok(await check(false))),
  )
  ipcMain.handle(CHANNELS.updateDownload, () =>
    guard(CHANNELS.updateDownload, async () => ok(await download())),
  )
  ipcMain.handle(CHANNELS.updateInstall, () => guard(CHANNELS.updateInstall, () => ok(install())))
}

/**
 * Verificação discreta ao abrir (0.6.13): alguns segundos depois da
 * janela nascer, consulta o GitHub em silêncio. Se houver versão nova,
 * o estado muda e o renderer mostra o aviso; se não houver ou se
 * falhar, ninguém fica sabendo — nada baixa sem clique.
 */
export function scheduleStartupUpdateCheck(): void {
  if (state.status === 'unsupported') return
  setTimeout(() => {
    void check(true)
  }, 6000)
}

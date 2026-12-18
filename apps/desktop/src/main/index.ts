import Database from 'better-sqlite3'
import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron'
import type { DiceSelectionEntry, SpreadsheetSheetData } from '@atlas/core'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, protocol, session, shell } from 'electron'
import { join, sep, basename, extname } from 'node:path'
import { mkdirSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import {
  CHANNELS,
  RADIO_AUDIO_EXTENSIONS,
  addBoardEdge,
  addBoardNodeEdge,
  addBoardNode,
  addMapPath,
  addMapPin,
  addMapStamp,
  addQuestCard,
  addRadioTrack,
  addYoutubePlaylist,
  buildSpellcheckMenuItems,
  addBlankNode,
  addImageNode,
  fetchYouTubePlaylistTitle,
  fetchYouTubeVideoTitles,
  autoBackup,
  BOOK_PAGE_SIZES,
  addChapterImage,
  addDocument,
  clearDiceRolls,
  listDiceRolls,
  recordDiceRoll,
  createRollTable,
  deleteRollTable,
  duplicateRollTable,
  listRollTables,
  rollOnTable,
  updateRollTable,
  DOCUMENT_EXTENSIONS,
  documentFilePath,
  listDocuments,
  readDocumentText,
  removeDocument,
  renameDocument,
  buildBookEpub,
  buildCoverPdf,
  buildDesignedBookPdf,
  listBookChapterImages,
  removeChapterImage,
  updateChapterImage,
  buildWikiPdf,
  checkIntegrity,
  createBoard,
  createBook,
  createCard,
  createCardType,
  createChapter,
  createCharacterSheet,
  copyCharacterSheet,
  createFolder,
  createMap,
  createQuest,
  createSession,
  createTimelineEvent,
  createWorld,
  ensureBoard,
  exportBackupZip,
  exportWorldZip,
  exportXlsxBuffer,
  fillPdfBytes,
  getBoard,
  getCalendar,
  getCard,
  getCharacterSheet,
  getMap,
  getAppSetting,
  getOrCreateTerrainGrid,
  getRadioState,
  getRadioTrack,
  getTodayGoal,
  isLocale,
  deleteMedia,
  dataDirHasDatabase,
  dataDirSize,
  getBook,
  getMedia,
  getSheet,
  getWorld,
  getWorldHome,
  getWorldStats,
  importLegacyV1Db,
  importLegacyV1Json,
  importSaveZip,
  importMediaFromUrl,
  importXlsxBuffer,
  isSafeYouTubeExternalUrl,
  inspectPdfBytes,
  isMediaInUse,
  latestAutoBackup,
  backupReminderState,
  restoreLatestAutoBackupFile,
  IntegrityError,
  type BackupReminderState,
  listBacklinks,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  listBoards,
  listBooks,
  listBirthdays,
  listCards,
  listCardTypes,
  listCardVersions,
  listChapters,
  listCharacterSheets,
  listFolders,
  listMapPins,
  listMapPaths,
  listMapStamps,
  listMaps,
  listMedia,
  listMentions,
  listQuestCards,
  listQuests,
  listRevisions,
  listSessions,
  listTagMeta,
  listTimelineEvents,
  listWorldTags,
  listWorlds,
  listYoutubePlaylists,
  migrateDataDir,
  moveBoardNode,
  moveFolder,
  moveMapPin,
  moveMediaToFolder,
  openDatabase,
  radioTrackExists,
  rebuildSearchIndex,
  removeBoard,
  removeBoardEdge,
  removeBoardNodeEdge,
  removeBoardNode,
  removeBook,
  removeCard,
  removeCardType,
  removeCardVersion,
  removeCharacterSheet,
  removeChapter,
  removeFolder,
  removeMap,
  removeMapPath,
  removeMapPin,
  removeMapStamp,
  removeMedia,
  removeRadioTrack,
  removeYoutubePlaylist,
  renameMedia,
  renameYoutubePlaylist,
  removeQuest,
  removeQuestCard,
  removeRevision,
  removeSession,
  removeTimelineEvent,
  restoreMapPath,
  restoreMapStamp,
  resizeBoardNode,
  setBoardEdgeLabel,
  setBoardNodeEdgeLabel,
  restoreBoardNode,
  removeWorld,
  restoreCardDelete,
  restoreCardVersion,
  restoreRevision,
  saveCalendar,
  saveSheet,
  saveTerrainGrid,
  searchCards,
  serializeGrid,
  deserializeGrid,
  setAppSetting,
  setImageNode,
  setTextNode,
  setRadioLastPlayed,
  setRadioPlaybackPrefs,
  setRadioVolume,
  setTagDescription,
  snapshotCardDelete,
  spellcheckLanguage,
  storeMedia,
  updateBoard,
  updateBook,
  updateCard,
  updateCardType,
  updateChapter,
  updateCharacterSheet,
  updateFolder,
  updateMap,
  updateMapStamp,
  updateQuest,
  updateSession,
  updateTimelineEvent,
  updateWorld,
  verifyBackupZip,
  validateDataDirTarget,
  wikiArticleInput,
  writeDataDirConfig,
  readDataDirConfig,
  PDF_MAX_BYTES,
  translate,
  type BookCoverImage,
  type CardDeleteSnapshot,
  type CardPatch,
  type IpcResult,
  type Locale,
  type MediaItem,
} from '@atlas/core'
import { registerUpdaterIpc, scheduleStartupUpdateCheck } from './updater'

// Reprodução automática (0.6.2): o player do YouTube e o `<audio>` das
// músicas do PC só tocam quando o usuário aperta play — mas o Chromium
// pode barrar o play disparado por efeito (o clique que montou o player
// já passou) num perfil novo, sem engajamento com o site. Deixar a
// política explícita aqui vale para o app inteiro; o gesto do usuário
// continua sendo o que inicia o som.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Protocolo de mídia local: as imagens de capa/banner são servidas da pasta
// de dados, sem expor o disco inteiro. Precisa ser registrado antes do
// `app.whenReady` (regra do Electron).
protocol.registerSchemesAsPrivileged([
  { scheme: 'atlas-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } },
  { scheme: 'atlas-audio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } },
])

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif'])
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v'])
const MAX_MEDIA_BYTES = 20 * 1024 * 1024

const isDev = !app.isPackaged

/** Pasta padrão: `<userData>/dados` (banco + mídia + backups). */
function defaultDataDir(): string {
  return join(app.getPath('userData'), 'dados')
}

/** Onde fica a escolha da pasta personalizada (JSON minúsculo, fora do banco). */
function configFilePath(): string {
  return join(app.getPath('userData'), 'atlas-config.json')
}

/**
 * Pasta de dados resolvida uma vez por abertura (Fase 4, 0.5.0). Se o
 * usuário escolheu outra pasta e ela sumiu, o app volta para a padrão e
 * guarda o aviso em `dataDirNotice` — nunca trava na abertura por isso.
 */
let resolvedDataDir: string | null = null
let dataDirNotice: string | null = null

export function dataDir(): string {
  if (resolvedDataDir) return resolvedDataDir
  const custom = readDataDirConfig(configFilePath())
  if (custom && existsSync(custom) && existsSync(join(custom, 'atlas.db'))) {
    resolvedDataDir = custom
  } else {
    if (custom) {
      // Código + caminho (0.6.7): as Configurações traduzem o código e
      // mostram o caminho que faltou — nunca texto em português cru.
      dataDirNotice = `pasta-dados-nao-encontrada:${custom}`
    }
    resolvedDataDir = defaultDataDir()
  }
  return resolvedDataDir
}

/** Reinicia o app (depois da troca de pasta) com um pequeno respiro. */
let relaunchScheduled = false
function scheduleRelaunch(): void {
  if (relaunchScheduled) return
  relaunchScheduled = true
  setTimeout(() => {
    app.relaunch()
    app.exit(0)
  }, 900)
}

/**
 * Troca a pasta de dados (`null` = voltar para a padrão): backup de
 * segurança, fecha o banco, copia tudo, grava a escolha e reinicia o
 * app. Se algo falhar, reabre o banco original e o app continua onde
 * estava — a origem nunca é apagada.
 */
async function switchDataDir(
  target: string | null,
): Promise<{ cancelled: boolean; dataDir?: string; filesCopied?: number; error?: string }> {
  const current = dataDir()
  const dest = target ?? defaultDataDir()
  if (target !== null) {
    const problem = validateDataDirTarget(target, current)
    if (problem) return { cancelled: false, error: problem }
    if (dataDirHasDatabase(target)) {
      return { cancelled: false, error: 'pasta-ja-tem-banco' }
    }
  }
  if (dest === current) return { cancelled: false, dataDir: current, filesCopied: 0 }
  try {
    await autoBackup(db, current)
  } catch {
    return { cancelled: false, error: 'pasta-backup-falhou' }
  }
  try {
    db.close()
    const { filesCopied } = migrateDataDir(current, dest)
    writeDataDirConfig(configFilePath(), target)
    resolvedDataDir = dest
    scheduleRelaunch()
    return { cancelled: false, dataDir: dest, filesCopied }
  } catch (err) {
    // Migração falhou: reabre o banco original e o app continua.
    try {
      db = await openDatabaseOrRecover()
    } catch {
      // Se nem reabrir der, o app vai mostrar o erro de abertura normal.
    }
    return { cancelled: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export function dbPath(): string {
  return join(dataDir(), 'atlas.db')
}

export function mediaDir(): string {
  return join(dataDir(), 'media')
}

let db: Database.Database
// Lembrete de backup antigo (0.6.16): capturado na abertura, ANTES do
// backup automático atualizar o lastBackupAt; o renderer pergunta uma
// vez e mostra o toast discreto com ação de exportar.
let startupBackupReminder: BackupReminderState | null = null
let mainWindow: BrowserWindow | null = null

// Idioma da interface (0.6.7): lido de `meta` (chave `locale`) quando o
// banco abre; o renderer avisa quando o usuário troca (appSettings.set)
// e o main aplica na hora nos diálogos nativos e no dicionário do
// corretor. Antes do banco abrir, vale português.
let currentLocale: Locale = 'pt-BR'

function mainT(key: string, vars?: Record<string, string | number>): string {
  return translate(currentLocale, key, vars)
}

function applyLocale(locale: Locale): void {
  currentLocale = locale
  try {
    session.defaultSession.setSpellCheckerLanguages([spellcheckLanguage(locale)])
  } catch {
    // Sem dicionário: o app segue sem sublinhar.
  }
}

function readLocaleFromDb(dbHandle: Database.Database): Locale {
  const value = getAppSetting(dbHandle, 'locale')
  return isLocale(value) ? value : 'pt-BR'
}
/** Snapshot da última exclusão de card — o Ctrl+Z da interface (Fase 1). */
let lastDeletedCard: CardDeleteSnapshot | null = null

function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

function fail(err: unknown): IpcResult<never> {
  const message = err instanceof Error ? err.message : String(err)
  return { ok: false, error: { code: 'atlas-error', message } }
}

function registerIpc(): void {
  ipcMain.handle(CHANNELS.worldsList, () => {
    try {
      return ok(listWorlds(db))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.worldsCreate, (_e, input: { name: string; description?: string }) => {
    try {
      // Mundos novos nascem com os tipos no idioma atual (0.6.7).
      return ok(createWorld(db, { ...input, locale: currentLocale }))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.worldsGet, (_e, id: string) => {
    try {
      return ok(getWorld(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.worldsStats, (_e, id: string) => {
    try {
      return ok(getWorldStats(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.worldsHome, (_e, id: string) => {
    try {
      return ok(getWorldHome(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  // Notificação do sistema (0.6.13): o aviso do Pomodoro só vira
  // notificação quando a janela está minimizada ou sem foco — com o app
  // na frente, o aviso na tela já basta e não incomoda duas vezes.
  ipcMain.handle(CHANNELS.appNotify, (_event, title: string, body: string) => {
    try {
      const win = mainWindow
      if (!win || win.isDestroyed() || !Notification.isSupported()) return ok(false)
      if (!win.isMinimized() && win.isFocused()) return ok(false)
      const notification = new Notification({ title: String(title ?? 'Atlas'), body: String(body ?? '') })
      notification.on('click', () => {
        if (win.isMinimized()) win.restore()
        win.focus()
      })
      notification.show()
      return ok(true)
    } catch {
      return ok(false)
    }
  })
  ipcMain.handle(CHANNELS.appVersion, () => {
    try {
      return ok(app.getVersion())
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.appOpenExternal, async (_e, url: string) => {
    // Só abre link do YouTube no navegador (botão "Assistir no YouTube"
    // do Rádio, 0.6.3) — qualquer outra coisa é recusada sem abrir nada.
    // Devolve `false` quando não abriu (sem navegador no PC, por ex.),
    // sem estourar erro na tela: a barra mostra o link para copiar.
    try {
      if (typeof url !== 'string' || !isSafeYouTubeExternalUrl(url)) return ok(false)
      await shell.openExternal(url)
      return ok(true)
    } catch {
      return ok(false)
    }
  })
  ipcMain.handle(CHANNELS.worldsUpdate, (_e, id: string, patch: Parameters<typeof updateWorld>[2]) => {
    try {
      return ok(updateWorld(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.worldsRemove, async (_e, id: string) => {
    try {
      // Excluir um mundo é destrutivo: backup automático antes, para o
      // usuário poder voltar atrás restaurando o backup.
      await autoBackup(db, dataDir()).catch(() => undefined)
      removeWorld(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardTypesList, (_e, worldId: string) => {
    try {
      return ok(listCardTypes(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardTypesCreate, (_e, input: Parameters<typeof createCardType>[1]) => {
    try {
      return ok(createCardType(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardTypesUpdate, (_e, id: string, patch: Parameters<typeof updateCardType>[2]) => {
    try {
      return ok(updateCardType(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardTypesRemove, (_e, id: string) => {
    try {
      removeCardType(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.foldersList, (_e, worldId: string, scope?: string) => {
    try {
      return ok(listFolders(db, worldId, scope ?? 'cards'))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.foldersCreate, (_e, input: Parameters<typeof createFolder>[1]) => {
    try {
      return ok(createFolder(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.foldersUpdate, (_e, id: string, patch: Parameters<typeof updateFolder>[2]) => {
    try {
      return ok(updateFolder(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.foldersRemove, (_e, id: string) => {
    try {
      removeFolder(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.foldersMove, (_e, id: string, direction: 'up' | 'down') => {
    try {
      return ok(moveFolder(db, id, direction))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsList, (_e, worldId: string, filters?: Parameters<typeof listCards>[2]) => {
    try {
      return ok(listCards(db, worldId, filters))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsCreate, (_e, input: { worldId: string; title: string }) => {
    try {
      return ok(createCard(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsUpdate, (_e, id: string, patch: CardPatch) => {
    try {
      return ok(updateCard(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsRemove, (_e, id: string) => {
    try {
      // Fotografa antes de excluir: o undo usa ids estáveis, nunca rowid.
      lastDeletedCard = snapshotCardDelete(db, id)
      removeCard(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsRestore, () => {
    try {
      if (!lastDeletedCard) return ok(null)
      const snapshot = lastDeletedCard
      lastDeletedCard = null
      restoreCardDelete(db, snapshot)
      return ok(snapshot.card)
    } catch (err) {
      return fail(err)
    }
  })
  // Histórico de versões dos cards (0.6.1).
  ipcMain.handle(CHANNELS.cardVersionsList, (_e, cardId: string) => {
    try {
      return ok(listCardVersions(db, cardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardVersionsRestore, (_e, versionId: string) => {
    try {
      return ok(restoreCardVersion(db, versionId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardVersionsRemove, (_e, versionId: string) => {
    try {
      removeCardVersion(db, versionId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsSearch, (_e, worldId: string, query: string) => {
    try {
      return ok(searchCards(db, worldId, query))
    } catch (err) {
      return fail(err)
    }
  })
  // Reconstruir o índice de busca do zero (0.6.1): para o caso de ele
  // dessincronizar sem conserto — o botão fica nas Configurações.
  ipcMain.handle(CHANNELS.searchRebuild, () => {
    try {
      return ok({ indexed: rebuildSearchIndex(db) })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsMentions, (_e, cardId: string) => {
    try {
      return ok(listMentions(db, cardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsBacklinks, (_e, cardId: string) => {
    try {
      return ok(listBacklinks(db, cardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.cardsTags, (_e, worldId: string) => {
    try {
      return ok(listWorldTags(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tagsMetaList, (_e, worldId: string) => {
    try {
      return ok(listTagMeta(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tagsMetaSet, (_e, worldId: string, tag: string, description: string) => {
    try {
      return ok(setTagDescription(db, worldId, tag, description))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaGet, (_e, id: string) => {
    try {
      return ok(getMedia(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaList, (_e, worldId: string) => {
    try {
      return ok(listMedia(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaRemove, (_e, id: string) => {
    try {
      deleteMedia(db, mediaDir(), id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaMove, (_e, id: string, folderId: string | null) => {
    try {
      return ok(moveMediaToFolder(db, id, folderId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaRename, (_e, id: string, name: string) => {
    try {
      return ok(renameMedia(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  // Documentos do mundo para consultar (0.6.21): PDF, Word, texto e
  // imagens guardados na pasta de dados, como o resto do mundo.
  ipcMain.handle(CHANNELS.documentsList, (_e, worldId: string) => {
    try {
      return ok(listDocuments(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsAdd, (_e, input: { worldId: string; filePath: string }) => {
    try {
      const buffer = readFileSync(input.filePath)
      return ok(addDocument(db, mediaDir(), { worldId: input.worldId, buffer, name: basename(input.filePath) }))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsPick, async (_e, worldId: string) => {
    try {
      const choice = await dialog.showOpenDialog({
        title: mainT('main.dialog.addDocuments'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: mainT('main.dialog.filter.documents'), extensions: [...DOCUMENT_EXTENSIONS] }],
      })
      if (choice.canceled) return ok({ cancelled: true, added: [], skipped: [] })
      const added = []
      const skipped: string[] = []
      for (const filePath of choice.filePaths) {
        try {
          added.push(addDocument(db, mediaDir(), { worldId, buffer: readFileSync(filePath), name: basename(filePath) }))
        } catch {
          skipped.push(basename(filePath))
        }
      }
      return ok({ cancelled: false, added, skipped })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsRename, (_e, id: string, name: string) => {
    try {
      return ok(renameDocument(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsRemove, (_e, id: string) => {
    try {
      removeDocument(db, mediaDir(), id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsText, (_e, id: string) => {
    try {
      return ok(readDocumentText(db, mediaDir(), id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.documentsOpenExternal, async (_e, id: string) => {
    try {
      const abs = documentFilePath(db, mediaDir(), id)
      if (!existsSync(abs)) throw new Error('documento-arquivo-sumiu: o arquivo do documento não está na pasta de dados')
      const error = await shell.openPath(abs)
      if (error) throw new Error(`documento-abrir-falhou: ${error}`)
      return ok(true)
    } catch (err) {
      return fail(err)
    }
  })
  // Sistema de dados (0.6.24): sortear grava no histórico do mundo na
  // mesma tacada — o resultado da animação é o que fica registrado.
  ipcMain.handle(CHANNELS.diceRoll, (_e, input: { worldId: string; selection: DiceSelectionEntry[]; modifier?: number }) => {
    try {
      return ok(recordDiceRoll(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.diceHistory, (_e, worldId: string) => {
    try {
      return ok(listDiceRolls(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.diceClearHistory, (_e, worldId: string) => {
    try {
      return ok(clearDiceRolls(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  // Geradores e tabelas próprias (0.6.27): as tabelas moram no mundo e
  // rolar numa delas grava no mesmo histórico da aba Dados.
  ipcMain.handle(CHANNELS.tablesList, (_e, worldId: string) => {
    try {
      return ok(listRollTables(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tablesCreate, (_e, input: { worldId: string; name: string; items: string[] }) => {
    try {
      return ok(createRollTable(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tablesUpdate, (_e, id: string, patch: { name?: string; items?: string[] }) => {
    try {
      return ok(updateRollTable(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tablesRemove, (_e, id: string) => {
    try {
      return ok(deleteRollTable(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tablesDuplicate, (_e, id: string, name: string) => {
    try {
      return ok(duplicateRollTable(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.tablesRoll, (_e, id: string) => {
    try {
      return ok(rollOnTable(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaStore, (_e, input: { worldId: string; filePath: string }) => {
    try {
      const ext = extname(input.filePath).toLowerCase()
      const isVideo = VIDEO_EXTS.has(ext)
      if (!IMAGE_EXTS.has(ext) && !isVideo) throw new Error('media-not-supported: só imagens e vídeos (png, jpg, gif, webp, avif, mp4, webm, mov)')
      if (statSync(input.filePath).size > MAX_MEDIA_BYTES) throw new Error('media-too-large: máximo 20 MB')
      const world = getWorld(db, input.worldId)
      if (!world) throw new Error('world-not-found')
      const buffer = readFileSync(input.filePath)
      const item: MediaItem = storeMedia(db, mediaDir(), {
        worldId: input.worldId,
        buffer,
        name: basename(input.filePath),
        type: isVideo ? 'video' : 'image',
      })
      return ok(item)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mediaImportUrl, async (_e, input: { worldId: string; url: string }) => {
    try {
      const world = getWorld(db, input.worldId)
      if (!world) throw new Error('world-not-found')
      const item = await importMediaFromUrl(db, mediaDir(), input.worldId, input.url, net.fetch)
      return ok(item)
    } catch (err) {
      return fail(err)
    }
  })
  // Canal síncrono: última chance do autosave no beforeunload (revisão, item 1).
  ipcMain.on(CHANNELS.cardsUpdateSync, (event, id: string, patch: CardPatch) => {
    try {
      const card = getCard(db, id)
      if (card) updateCard(db, id, patch)
      event.returnValue = true
    } catch {
      event.returnValue = false
    }
  })
  // Canal síncrono do autosave de capítulo (Fase 3, 0.4.0): mesma ideia.
  ipcMain.on(CHANNELS.chaptersUpdateSync, (event, id: string, patch: Parameters<typeof updateChapter>[2]) => {
    try {
      updateChapter(db, id, patch)
      event.returnValue = true
    } catch {
      event.returnValue = false
    }
  })
  ipcMain.handle(CHANNELS.backupNow, async () => {
    try {
      return ok(await autoBackup(db, dataDir()))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupExport, (_e, destPath: string) => {
    try {
      return ok(exportBackupZip(db, mediaDir(), destPath))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupImport, async (_e, zipPath: string) => {
    try {
      // Importa um save da v2: completo substitui tudo (com checkpoint);
      // de um mundo só, mescla sem apagar nada.
      return ok(await importSaveZip(db, dataDir(), zipPath))
    } catch (err) {
      return fail(err)
    }
  })
  // Exportar save com diálogo "Salvar como" (0.2.6): o usuário escolhe
  // onde guardar o .zip — o "save" dos mundos dele.
  ipcMain.handle(CHANNELS.backupExportDialog, async () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportSaveAll'),
        defaultPath: `atlas-save-${stamp}.zip`,
        filters: [{ name: mainT('main.dialog.filter.save'), extensions: ['zip'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      const path = exportBackupZip(db, mediaDir(), choice.filePath)
      return ok({ cancelled: false, path })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupExportWorldDialog, async (_e, worldId: string) => {
    try {
      const world = getWorld(db, worldId)
      if (!world) throw new Error('world-not-found')
      const stamp = new Date().toISOString().slice(0, 10)
      const safeName = world.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'mundo'
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportSaveWorld', { name: world.name }),
        defaultPath: `atlas-${safeName}-${stamp}.zip`,
        filters: [{ name: mainT('main.dialog.filter.save'), extensions: ['zip'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      const path = exportWorldZip(db, mediaDir(), worldId, choice.filePath)
      return ok({ cancelled: false, path })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupVerify, (_e, zipPath: string) => {
    try {
      return ok(verifyBackupZip(zipPath))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupReminder, () => {
    try {
      return ok(startupBackupReminder ?? backupReminderState(db))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupImportLegacyJson, async (_e, raw: string) => {
    try {
      return ok(await importLegacyV1Json(db, dataDir(), raw))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.backupImportLegacyDb, async (_e, v1DbPath: string) => {
    try {
      return ok(await importLegacyV1Db(db, dataDir(), v1DbPath))
    } catch (err) {
      return fail(err)
    }
  })
  // Mapas e quadros (Fase 2, 0.3.0).
  ipcMain.handle(CHANNELS.mapsList, (_e, worldId: string) => {
    try {
      return ok(listMaps(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mapsCreate, (_e, input: Parameters<typeof createMap>[1]) => {
    try {
      return ok(createMap(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mapsUpdate, (_e, id: string, patch: Parameters<typeof updateMap>[2]) => {
    try {
      return ok(updateMap(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.mapsRemove, (_e, id: string) => {
    try {
      removeMap(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pinsList, (_e, mapId: string) => {
    try {
      return ok(listMapPins(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pinsAdd, (_e, input: Parameters<typeof addMapPin>[1]) => {
    try {
      return ok(addMapPin(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pinsMove, (_e, id: string, x: number, y: number) => {
    try {
      return ok(moveMapPin(db, id, x, y))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pinsRemove, (_e, id: string) => {
    try {
      removeMapPin(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.stampsList, (_e, mapId: string) => {
    try {
      return ok(listMapStamps(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.stampsAdd, (_e, input: Parameters<typeof addMapStamp>[1]) => {
    try {
      return ok(addMapStamp(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.stampsUpdate, (_e, id: string, patch: Parameters<typeof updateMapStamp>[2]) => {
    try {
      return ok(updateMapStamp(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.stampsRemove, (_e, id: string) => {
    try {
      removeMapStamp(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.stampsRestore, (_e, stamp: Parameters<typeof restoreMapStamp>[1]) => {
    try {
      return ok(restoreMapStamp(db, stamp))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.terrainGridGet, (_e, mapId: string) => {
    try {
      const grid = getOrCreateTerrainGrid(db, mapId)
      return ok({ cols: grid.cols, rows: grid.rows, data: serializeGrid(grid) })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.terrainGridSave, (_e, input: { mapId: string; cols: number; rows: number; data: string }) => {
    try {
      const grid = deserializeGrid(input.data, input.cols, input.rows)
      saveTerrainGrid(db, input.mapId, grid)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pathsList, (_e, mapId: string) => {
    try {
      return ok(listMapPaths(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pathsAdd, (_e, input: Parameters<typeof addMapPath>[1]) => {
    try {
      return ok(addMapPath(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pathsRemove, (_e, id: string) => {
    try {
      removeMapPath(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.pathsRestore, (_e, path: Parameters<typeof restoreMapPath>[1]) => {
    try {
      return ok(restoreMapPath(db, path))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardsList, (_e, worldId: string) => {
    try {
      return ok(listBoards(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardsEnsure, (_e, worldId: string) => {
    try {
      return ok(ensureBoard(db, worldId, currentLocale))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardsCreate, (_e, input: Parameters<typeof createBoard>[1]) => {
    try {
      return ok(createBoard(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardsUpdate, (_e, id: string, patch: Parameters<typeof updateBoard>[2]) => {
    try {
      return ok(updateBoard(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardsRemove, (_e, id: string) => {
    try {
      removeBoard(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesList, (_e, boardId: string) => {
    try {
      return ok(listBoardNodes(db, boardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesAdd, (_e, input: Parameters<typeof addBoardNode>[1]) => {
    try {
      return ok(addBoardNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesAddBlank, (_e, input: Parameters<typeof addBlankNode>[1]) => {
    try {
      return ok(addBlankNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesAddImage, (_e, input: Parameters<typeof addImageNode>[1]) => {
    try {
      return ok(addImageNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesSetText, (_e, id: string, text: string) => {
    try {
      return ok(setTextNode(db, id, text))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesSetImage, (_e, id: string, mediaId: string) => {
    try {
      return ok(setImageNode(db, id, mediaId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesRestore, (_e, node: Parameters<typeof restoreBoardNode>[1]) => {
    try {
      return ok(restoreBoardNode(db, node))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesMove, (_e, id: string, x: number, y: number) => {
    try {
      return ok(moveBoardNode(db, id, x, y))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesResize, (_e, id: string, width: number, height: number) => {
    try {
      return ok(resizeBoardNode(db, id, width, height))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodesRemove, (_e, id: string) => {
    try {
      removeBoardNode(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardEdgesList, (_e, boardId: string) => {
    try {
      return ok(listBoardEdges(db, boardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardEdgesAdd, (_e, input: Parameters<typeof addBoardEdge>[1]) => {
    try {
      return ok(addBoardEdge(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardEdgesRemove, (_e, id: string) => {
    try {
      removeBoardEdge(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardEdgesSetLabel, (_e, id: string, label: string | null) => {
    try {
      return ok(setBoardEdgeLabel(db, id, label))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodeEdgesList, (_e, boardId: string) => {
    try {
      return ok(listBoardNodeEdges(db, boardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodeEdgesAdd, (_e, input: Parameters<typeof addBoardNodeEdge>[1]) => {
    try {
      return ok(addBoardNodeEdge(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodeEdgesRemove, (_e, id: string) => {
    try {
      removeBoardNodeEdge(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.boardNodeEdgesSetLabel, (_e, id: string, label: string | null) => {
    try {
      return ok(setBoardNodeEdgeLabel(db, id, label))
    } catch (err) {
      return fail(err)
    }
  })
  // Calendário de fantasia e linha do tempo (Fase 3, 0.4.0).
  ipcMain.handle(CHANNELS.calendarGet, (_e, worldId: string) => {
    try {
      return ok(getCalendar(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.calendarSave, (_e, worldId: string, calendar: Parameters<typeof saveCalendar>[2]) => {
    try {
      return ok(saveCalendar(db, worldId, calendar))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.timelineList, (_e, worldId: string) => {
    try {
      return ok(listTimelineEvents(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.timelineCreate, (_e, worldId: string, input: Parameters<typeof createTimelineEvent>[2]) => {
    try {
      return ok(createTimelineEvent(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.timelineUpdate, (_e, id: string, patch: Parameters<typeof updateTimelineEvent>[2]) => {
    try {
      return ok(updateTimelineEvent(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.timelineRemove, (_e, id: string) => {
    try {
      removeTimelineEvent(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.timelineBirthdays, (_e, worldId: string) => {
    try {
      return ok(listBirthdays(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  // Quests e sessões (Fase 3, 0.4.0).
  ipcMain.handle(CHANNELS.questsList, (_e, worldId: string) => {
    try {
      return ok(listQuests(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questsCreate, (_e, worldId: string, input: Parameters<typeof createQuest>[2]) => {
    try {
      return ok(createQuest(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questsUpdate, (_e, id: string, patch: Parameters<typeof updateQuest>[2]) => {
    try {
      return ok(updateQuest(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questsRemove, (_e, id: string) => {
    try {
      removeQuest(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questCardsList, (_e, questId: string) => {
    try {
      return ok(listQuestCards(db, questId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questCardsAdd, (_e, questId: string, cardId: string) => {
    try {
      addQuestCard(db, questId, cardId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.questCardsRemove, (_e, questId: string, cardId: string) => {
    try {
      removeQuestCard(db, questId, cardId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.sessionsList, (_e, worldId: string) => {
    try {
      return ok(listSessions(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.sessionsCreate, (_e, worldId: string, input: Parameters<typeof createSession>[2]) => {
    try {
      return ok(createSession(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.sessionsUpdate, (_e, id: string, patch: Parameters<typeof updateSession>[2]) => {
    try {
      return ok(updateSession(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.sessionsRemove, (_e, id: string) => {
    try {
      removeSession(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Livros, capítulos e revisões (Fase 3, 0.4.0).
  ipcMain.handle(CHANNELS.booksList, (_e, worldId: string) => {
    try {
      return ok(listBooks(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksCreate, (_e, worldId: string, input: Parameters<typeof createBook>[2]) => {
    try {
      return ok(createBook(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksUpdate, (_e, id: string, patch: Parameters<typeof updateBook>[2]) => {
    try {
      return ok(updateBook(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksRemove, (_e, id: string) => {
    try {
      removeBook(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chaptersList, (_e, bookId: string) => {
    try {
      return ok(listChapters(db, bookId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chaptersCreate, (_e, bookId: string, input: Parameters<typeof createChapter>[2]) => {
    try {
      return ok(createChapter(db, bookId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chaptersUpdate, (_e, id: string, patch: Parameters<typeof updateChapter>[2]) => {
    try {
      return ok(updateChapter(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chaptersRemove, (_e, id: string) => {
    try {
      removeChapter(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.revisionsList, (_e, chapterId: string) => {
    try {
      return ok(listRevisions(db, chapterId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.revisionsRestore, (_e, revisionId: string) => {
    try {
      return ok(restoreRevision(db, revisionId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.revisionsRemove, (_e, revisionId: string) => {
    try {
      removeRevision(db, revisionId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Imagens livres nos capítulos do livro diagramado (0.6.17).
  ipcMain.handle(CHANNELS.chapterImagesList, (_e, bookId: string) => {
    try {
      return ok(listBookChapterImages(db, bookId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chapterImagesAdd, (_e, chapterId: string, input: Parameters<typeof addChapterImage>[2]) => {
    try {
      return ok(addChapterImage(db, chapterId, input))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chapterImagesUpdate, (_e, id: string, patch: Parameters<typeof updateChapterImage>[2]) => {
    try {
      return ok(updateChapterImage(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.chapterImagesRemove, (_e, id: string) => {
    try {
      removeChapterImage(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Planilha da ficha do card (Fase 3, 0.4.0).
  ipcMain.handle(CHANNELS.sheetsGet, (_e, cardId: string) => {
    try {
      return ok(getSheet(db, cardId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.sheetsSave, (_e, cardId: string, cells: Parameters<typeof saveSheet>[2]) => {
    try {
      return ok(saveSheet(db, cardId, cells))
    } catch (err) {
      return fail(err)
    }
  })
  // Fichas de personagem (0.4.1): simples, planilha e PDF importado.
  ipcMain.handle(CHANNELS.fichasList, (_e, worldId: string) => {
    try {
      return ok(listCharacterSheets(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasGet, (_e, id: string) => {
    try {
      return ok(getCharacterSheet(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasCreate, (_e, worldId: string, input: Parameters<typeof createCharacterSheet>[2]) => {
    try {
      return ok(createCharacterSheet(db, worldId, { ...input, locale: currentLocale }))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasUpdate, (_e, id: string, patch: Parameters<typeof updateCharacterSheet>[2]) => {
    try {
      return ok(updateCharacterSheet(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasRemove, (_e, id: string) => {
    try {
      const { filePathToDelete } = removeCharacterSheet(db, id)
      if (filePathToDelete) rmSync(join(mediaDir(), filePathToDelete), { force: true })
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasImportXlsx, async (_e, worldId: string, input: { filePath: string; name?: string }) => {
    try {
      if (extname(input.filePath).toLowerCase() !== '.xlsx') throw new Error('xlsx-invalido: escolha um arquivo .xlsx')
      const buffer = readFileSync(input.filePath)
      const { sheetName, sheetCount, data, warnings } = await importXlsxBuffer(buffer)
      const sheet = createCharacterSheet(db, worldId, { name: input.name?.trim() || sheetName, kind: 'planilha', data })
      return ok({ sheet, sheetName, sheetCount, warnings })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasExportXlsx, async (_e, id: string) => {
    try {
      const sheet = getCharacterSheet(db, id)
      if (!sheet) throw new Error('ficha-not-found')
      if (sheet.kind !== 'planilha') throw new Error('ficha-nao-planilha: só a ficha em planilha exporta para .xlsx')
      const { buffer, warnings } = await exportXlsxBuffer(sheet.data as SpreadsheetSheetData, currentLocale)
      const safeName = sheet.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'ficha'
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportSheetXlsx'),
        defaultPath: `${safeName}.xlsx`,
        filters: [{ name: mainT('main.dialog.filter.spreadsheet'), extensions: ['xlsx'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true, warnings })
      writeFileSync(choice.filePath, buffer)
      return ok({ cancelled: false, path: choice.filePath, warnings })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasImportPdf, async (_e, worldId: string, input: { filePath: string; name?: string }) => {
    try {
      if (extname(input.filePath).toLowerCase() !== '.pdf') throw new Error('pdf-invalido: escolha um arquivo .pdf')
      const buffer = readFileSync(input.filePath)
      if (buffer.length > PDF_MAX_BYTES) throw new Error('pdf-grande-demais: o PDF precisa ter no máximo 20 MB')
      const media = storeMedia(db, mediaDir(), { worldId, buffer, name: basename(input.filePath), type: 'pdf' })
      const inspection = await inspectPdfBytes(buffer)
      const fields: Record<string, string | boolean> = {}
      for (const f of inspection.fields) fields[f.name] = f.value
      let sheet = createCharacterSheet(db, worldId, { name: input.name?.trim() || basename(input.filePath, '.pdf'), kind: 'pdf', data: { fields } })
      sheet = updateCharacterSheet(db, sheet.id, { fileMediaId: media.id })
      return ok({ sheet, fields: inspection.fields, fillable: inspection.fillable })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasPdfFields, async (_e, id: string) => {
    try {
      const sheet = getCharacterSheet(db, id)
      if (!sheet) throw new Error('ficha-not-found')
      if (sheet.kind !== 'pdf' || !sheet.fileMediaId) throw new Error('ficha-nao-pdf: esta ficha não tem um PDF importado')
      const media = getMedia(db, sheet.fileMediaId)
      if (!media) throw new Error('media-not-found')
      const buffer = readFileSync(join(mediaDir(), media.filePath))
      const inspection = await inspectPdfBytes(buffer)
      // Os valores preenchidos na ficha mandam sobre os do arquivo.
      const saved = (sheet.data as { fields?: Record<string, string | boolean> }).fields ?? {}
      const fields = inspection.fields.map((f) => (f.name in saved ? { ...f, value: saved[f.name] } : f))
      return ok({ fields, fillable: inspection.fillable, error: inspection.error })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasFillPdf, async (_e, id: string, values: Record<string, string | boolean>) => {
    try {
      const sheet = getCharacterSheet(db, id)
      if (!sheet) throw new Error('ficha-not-found')
      if (sheet.kind !== 'pdf' || !sheet.fileMediaId) throw new Error('ficha-nao-pdf: esta ficha não tem um PDF importado')
      const media = getMedia(db, sheet.fileMediaId)
      if (!media) throw new Error('media-not-found')
      const buffer = readFileSync(join(mediaDir(), media.filePath))
      const filled = await fillPdfBytes(buffer, values)
      const oldMediaId = sheet.fileMediaId
      const newMedia = storeMedia(db, mediaDir(), { worldId: sheet.worldId, buffer: filled, name: media.name, type: 'pdf' })
      const saved = { ...((sheet.data as { fields?: Record<string, string | boolean> }).fields ?? {}), ...values }
      const updated = updateCharacterSheet(db, id, { fileMediaId: newMedia.id, data: { fields: saved } })
      // O PDF antigo sai quando ninguém mais usa — o arquivo físico some junto.
      if (newMedia.id !== oldMediaId && !isMediaInUse(db, oldMediaId)) {
        removeMedia(db, mediaDir(), oldMediaId)
      }
      return ok(updated)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.fichasCopy, (_e, sourceId: string, input: { name: string; cardId: string }) => {
    try {
      // A cópia aponta para a MESMA linha de mídia do PDF da base: o
      // preenchimento nunca reescreve o arquivo no lugar — ele cria uma
      // mídia nova e só apaga a antiga quando ninguém mais usa (o mesmo
      // vale ao apagar a ficha). Duplicar a linha aqui criaria duas
      // linhas com o mesmo arquivo e a primeira edição apagaria o PDF
      // da base junto.
      return ok(copyCharacterSheet(db, sourceId, { name: input.name, cardId: input.cardId }))
    } catch (err) {
      return fail(err)
    }
  })
  // Exportações do livro (0.5.0; diagramado na 0.6.17): miolo em PDF,
  // EPUB com capa/imagens e capa aberta para a gráfica (PDF/PNG).
  const readMediaImage = (mediaId: string | null): { bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' } | undefined => {
    if (!mediaId) return undefined
    const media = getMedia(db, mediaId)
    if (!media) return undefined
    try {
      const raw = readFileSync(join(mediaDir(), media.filePath))
      const ext = extname(media.filePath).toLowerCase()
      if (ext === '.jpg' || ext === '.jpeg') return { bytes: raw, mime: 'image/jpeg' }
      if (ext === '.png') return { bytes: raw, mime: 'image/png' }
      // webp/gif e afins: o pdf-lib só embute jpg/png — converte aqui.
      const converted = nativeImage.createFromBuffer(raw)
      if (!converted.isEmpty()) return { bytes: converted.toPNG(), mime: 'image/png' }
    } catch {
      // Arquivo sumido não derruba a exportação.
    }
    return undefined
  }
  const bookExportContext = (bookId: string) => {
    const book = getBook(db, bookId)
    if (!book) throw new Error('livro-not-found')
    const world = getWorld(db, book.worldId)
    if (!world) throw new Error('world-not-found')
    const chapters = listChapters(db, bookId)
    const imagesByChapter = listBookChapterImages(db, bookId)
    const mediaBytes: Record<string, { bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' }> = {}
    for (const images of Object.values(imagesByChapter)) {
      for (const image of images) {
        if (!mediaBytes[image.mediaId]) {
          const bytes = readMediaImage(image.mediaId)
          if (bytes) mediaBytes[image.mediaId] = bytes
        }
      }
    }
    return { book, world, chapters, imagesByChapter, mediaBytes }
  }
  const saveDialogFor = async (title: string, defaultName: string, ext: string) => {
    const choice = await dialog.showSaveDialog({
      title,
      defaultPath: defaultName,
      filters: [{ name: mainT(ext === 'pdf' ? 'main.dialog.filter.pdf' : 'main.dialog.filter.epub'), extensions: [ext] }],
    })
    return choice.canceled || !choice.filePath ? null : choice.filePath
  }
  const safeBookName = (title: string) => title.replace(/[\\/:*?"<>|]/g, '').trim() || 'livro'
  ipcMain.handle(CHANNELS.booksExportPdf, async (_e, bookId: string) => {
    try {
      const { book, world, chapters, imagesByChapter, mediaBytes } = bookExportContext(bookId)
      const { bytes } = await buildDesignedBookPdf(book, chapters, {
        worldName: world.name,
        imagesByChapter,
        mediaBytes,
        locale: currentLocale,
      })
      const filePath = await saveDialogFor(
        mainT('main.dialog.exportBookPdf', { name: book.title }),
        `${safeBookName(book.title)}.pdf`,
        'pdf',
      )
      if (!filePath) return ok({ cancelled: true })
      writeFileSync(filePath, bytes)
      return ok({ cancelled: false, path: filePath })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksExportEpub, async (_e, bookId: string) => {
    try {
      const { book, world, chapters, imagesByChapter, mediaBytes } = bookExportContext(bookId)
      const pageWidthMm = BOOK_PAGE_SIZES[book.design.pageSize].widthMm
      const chapterImages: Record<string, { bytes: Uint8Array; mime: 'image/jpeg' | 'image/png'; caption: string; float: 'left' | 'right' | 'none'; widthPercent: number }[]> = {}
      for (const [chapterId, images] of Object.entries(imagesByChapter)) {
        chapterImages[chapterId] = images
          .filter((image) => mediaBytes[image.mediaId])
          .sort((a, b) => a.pageIndex - b.pageIndex || a.yMm - b.yMm)
          .map((image) => ({
            bytes: mediaBytes[image.mediaId].bytes,
            mime: mediaBytes[image.mediaId].mime,
            caption: image.caption,
            float:
              image.widthMm > pageWidthMm * 0.72
                ? 'none'
                : image.xMm + image.widthMm / 2 < pageWidthMm / 2
                  ? 'left'
                  : 'right',
            widthPercent: (image.widthMm / pageWidthMm) * 100,
          }))
      }
      const cover = readMediaImage(book.coverMediaId)
      const buffer = buildBookEpub(book, chapters, {
        worldName: world.name,
        locale: currentLocale,
        coverImage: cover ? { ...cover, caption: '', float: 'none', widthPercent: 100 } : undefined,
        chapterImages,
      })
      const filePath = await saveDialogFor(
        mainT('main.dialog.exportBookEpub', { name: book.title }),
        `${safeBookName(book.title)}.epub`,
        'epub',
      )
      if (!filePath) return ok({ cancelled: true })
      writeFileSync(filePath, buffer)
      return ok({ cancelled: false, path: filePath })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksExportCoverPdf, async (_e, bookId: string) => {
    try {
      const { book, world, chapters, imagesByChapter, mediaBytes } = bookExportContext(bookId)
      // A lombada sai do miolo diagramado de verdade.
      const { pageCount } = await buildDesignedBookPdf(book, chapters, {
        worldName: world.name,
        imagesByChapter,
        mediaBytes,
        locale: currentLocale,
      })
      const { bytes } = await buildCoverPdf(book, {
        pageCount,
        coverImage: readMediaImage(book.coverMediaId),
        backImage: readMediaImage(book.backMediaId),
        locale: currentLocale,
      })
      const filePath = await saveDialogFor(
        mainT('main.dialog.exportBookCover', { name: book.title }),
        `${safeBookName(book.title)}-capa.pdf`,
        'pdf',
      )
      if (!filePath) return ok({ cancelled: true })
      writeFileSync(filePath, bytes)
      return ok({ cancelled: false, path: filePath })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.booksExportCoverPng, async (_e, bookId: string, png: Uint8Array) => {
    try {
      const book = getBook(db, bookId)
      if (!book) throw new Error('livro-not-found')
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportBookCover', { name: book.title }),
        defaultPath: `${safeBookName(book.title)}-capa.png`,
        filters: [{ name: 'PNG', extensions: ['png'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      writeFileSync(choice.filePath, Buffer.from(png))
      return ok({ cancelled: false, path: choice.filePath })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.wikiExportPdf, async (_e, worldId: string) => {
    try {
      const world = getWorld(db, worldId)
      if (!world) throw new Error('world-not-found')
      const types = listCardTypes(db, worldId)
      const cards = listCards(db, worldId)
      const typeById = new Map(types.map((t) => [t.id, t]))
      const articles = cards.map((card) => {
        const type = card.typeId ? typeById.get(card.typeId) : undefined
        return wikiArticleInput(card, type?.name ?? mainT('pdf.wiki.noType'), type?.schema ?? [], currentLocale)
      })
      const bytes = await buildWikiPdf(world, articles, { locale: currentLocale })
      const safeName = world.name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'mundo'
      const stamp = new Date().toISOString().slice(0, 10)
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportWikiPdf', { name: world.name }),
        defaultPath: `biblia-${safeName}-${stamp}.pdf`,
        filters: [{ name: mainT('main.dialog.filter.pdf'), extensions: ['pdf'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      writeFileSync(choice.filePath, bytes)
      return ok({ cancelled: false, path: choice.filePath })
    } catch (err) {
      return fail(err)
    }
  })
  // Pasta de dados (Fase 4, 0.5.0).
  ipcMain.handle(CHANNELS.dataDirGet, () => {
    try {
      const dir = dataDir()
      return ok({ dataDir: dir, isDefault: dir === defaultDataDir(), sizeBytes: dataDirSize(dir), notice: dataDirNotice })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.dataDirChoose, async () => {
    try {
      const choice = await dialog.showOpenDialog({
        title: mainT('main.dialog.chooseDataDir'),
        properties: ['openDirectory', 'createDirectory'],
      })
      if (choice.canceled || choice.filePaths.length === 0) return ok({ cancelled: true })
      return ok(await switchDataDir(choice.filePaths[0]))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.dataDirReset, async () => {
    try {
      return ok(await switchDataDir(null))
    } catch (err) {
      return fail(err)
    }
  })
  // Metas diárias (0.6.1): a meta de hoje, com progresso e histórico.
  ipcMain.handle(CHANNELS.dailyGoalsToday, () => {
    try {
      return ok(getTodayGoal(db))
    } catch (err) {
      return fail(err)
    }
  })
  // Rádio (0.6.1): músicas do PC e playlist do YouTube.
  ipcMain.handle(CHANNELS.radioState, () => {
    try {
      return ok(getRadioState(db))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioPickFiles, async () => {
    try {
      const choice = await dialog.showOpenDialog({
        title: mainT('main.dialog.addRadioMusic'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: mainT('main.dialog.filter.audio'), extensions: [...RADIO_AUDIO_EXTENSIONS] }],
      })
      if (choice.canceled) return ok({ cancelled: true, added: [] })
      const added = choice.filePaths.map((filePath) => addRadioTrack(db, { name: basename(filePath), path: filePath }))
      return ok({ cancelled: false, added })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioRemoveTrack, (_e, id: string) => {
    try {
      removeRadioTrack(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioCheckTrack, (_e, id: string) => {
    try {
      const track = getRadioTrack(db, id)
      return ok({ exists: track ? radioTrackExists(track.path) : false })
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioAddYoutube, async (_e, url: string) => {
    try {
      const item = addYoutubePlaylist(db, url)
      // O nome da playlist é buscado na página dela (best-effort, sem
      // internet ou com a página sem título o nome fica vazio e a tela
      // mostra o id) — nunca trava a adição.
      if (!item.name) {
        const title = await fetchYouTubePlaylistTitle(item.url, net.fetch)
        if (title) renameYoutubePlaylist(db, item.id, title)
      }
      const saved = listYoutubePlaylists(db).find((p) => p.id === item.id)
      return ok(saved ?? item)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioRemoveYoutube, (_e, id: string) => {
    try {
      removeYoutubePlaylist(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioRenameYoutube, (_e, id: string, name: string) => {
    try {
      return ok(renameYoutubePlaylist(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioFetchYoutubeTitle, async (_e, url: string) => {
    try {
      return ok(await fetchYouTubePlaylistTitle(url, net.fetch))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioSetVolume, (_e, volume: number) => {
    try {
      setRadioVolume(db, volume)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.radioSetLastPlayed, (_e, source: 'local' | 'youtube' | null, trackId?: string | null) => {
    try {
      setRadioLastPlayed(db, source, trackId ?? null)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Rádio (0.6.12): aleatório e repetir persistem, como o volume.
  ipcMain.handle(CHANNELS.radioSetPlaybackPrefs, (_e, prefs: { shuffle: boolean; repeat: 'off' | 'all' | 'one' }) => {
    try {
      setRadioPlaybackPrefs(db, prefs)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Títulos dos vídeos da playlist (0.6.12): oEmbed pelo `net.fetch`
  // (a rede do Chromium, com o proxy do sistema), com cache no banco —
  // o renderer nunca busca direto.
  ipcMain.handle(CHANNELS.radioFetchYoutubeVideoTitles, async (_e, videoIds: string[]) => {
    try {
      return ok(await fetchYouTubeVideoTitles(db, Array.isArray(videoIds) ? videoIds : [], net.fetch))
    } catch (err) {
      return fail(err)
    }
  })
  // Configurações do app (0.6.1): chave/valor na tabela `meta`.
  ipcMain.handle(CHANNELS.appSettingsGet, (_e, key: string) => {
    try {
      return ok(getAppSetting(db, key))
    } catch (err) {
      return fail(err)
    }
  })
  ipcMain.handle(CHANNELS.appSettingsSet, (_e, key: string, value: string) => {
    try {
      setAppSetting(db, key, value)
      // Troca de idioma (0.6.7): o renderer avisa e o main aplica na hora
      // nos diálogos nativos e no dicionário do corretor.
      if (key === 'locale' && isLocale(value)) applyLocale(value)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
}

async function openDatabaseOrRecover(): Promise<Database.Database> {
  mkdirSync(mediaDir(), { recursive: true })
  try {
    return openDatabase(dbPath())
  } catch (err) {
    // Só corrupção ganha diálogo de restauração (0.6.16); outro erro de
    // abertura continua subindo como antes. Nada foi escrito no banco
    // corrompido: a integridade é checada antes de qualquer escrita.
    if (!(err instanceof IntegrityError)) throw err
    const latest = latestAutoBackup(dataDir())
    const hasBackup = latest !== null && existsSync(join(latest, 'atlas.db'))
    // O idioma guardado (0.6.7): tenta ler a chave `locale` do banco
    // corrompido sem escrever nele; se não der, o diálogo sai em português.
    let corruptLocale: Locale = 'pt-BR'
    try {
      const probe = new Database(dbPath(), { readonly: true })
      try {
        const value = getAppSetting(probe, 'locale')
        if (isLocale(value)) corruptLocale = value
      } finally {
        probe.close()
      }
    } catch {
      // Banco ilegível: diálogo em português.
    }
    const choice = await dialog.showMessageBox({
      type: 'warning',
      buttons: hasBackup
        ? [translate(corruptLocale, 'main.dialog.corruptDb.restore'), translate(corruptLocale, 'main.dialog.corruptDb.quit')]
        : [translate(corruptLocale, 'main.dialog.corruptDb.quit')],
      defaultId: 0,
      cancelId: hasBackup ? 1 : 0,
      title: translate(corruptLocale, 'main.dialog.corruptDb.title'),
      message: translate(corruptLocale, 'main.dialog.corruptDb.message'),
      detail: translate(
        corruptLocale,
        hasBackup ? 'main.dialog.corruptDb.detail' : 'main.dialog.corruptDb.noBackup',
      ),
    })
    if (hasBackup && choice.response === 0) {
      // O corrompido é guardado renomeado (atlas-corrompido-<data>.db,
      // com -wal/-shm junto) e o backup mais recente entra no lugar.
      restoreLatestAutoBackupFile(dataDir(), dbPath())
      return openDatabase(dbPath())
    }
    app.quit()
    throw err
  }
}

/**
 * Serve `atlas-media://<filePath>` a partir da pasta de mídia.
 * O caminho é resolvido e conferido: nada fora de `media/` é servido —
 * um URL malicioso não lê o resto do disco.
 */
function registerMediaProtocol(): void {
  const MIME: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.m4v': 'video/x-m4v',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }
  protocol.handle('atlas-media', (req) => {
    try {
      const url = new URL(req.url)
      // Formato novo (0.6.2): `atlas-media://media/<filePath>` — o host
      // fixo `media` evita a normalização para IP (ver `mediaUrl`). O
      // formato antigo (`atlas-media://<filePath>`) continua aceito.
      const rel =
        url.host === 'media'
          ? decodeURIComponent(url.pathname.replace(/^\/+/, ''))
          : decodeURIComponent(`${url.host}${url.pathname}`)
      const abs = join(mediaDir(), rel)
      const root = mediaDir() + sep
      if (!abs.startsWith(root)) return new Response('proibido', { status: 403 })
      const buffer = readFileSync(abs)
      return new Response(new Uint8Array(buffer), {
        headers: { 'Content-Type': MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream' },
      })
    } catch {
      return new Response('não encontrado', { status: 404 })
    }
  })
}

/**
 * Serve `atlas-audio://<id-da-faixa>` a partir do caminho guardado no
 * banco (Rádio, 0.6.1): só serve arquivos que estão na tabela
 * `radio_tracks` — o id vem da URL, nunca um caminho cru, então nada
 * fora da lista do Rádio é servido. Com suporte a `Range` (206), para o
 * player poder buscar (seek) dentro da música.
 */
const AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
}

function registerAudioProtocol(): void {
  protocol.handle('atlas-audio', (req) => {
    try {
      const url = new URL(req.url)
      // O navegador normaliza `atlas-audio://<id>` para `atlas-audio://<id>/`
      // (barra no fim): sem tirar a barra, o id nunca bate com a tabela e
      // o player recebe 404 (o áudio não tocava no app empacotado).
      const trackId = decodeURIComponent(`${url.host}${url.pathname}`).replace(/\/+$/, '')
      const track = getRadioTrack(db, trackId)
      if (!track) return new Response('música não encontrada', { status: 404 })
      if (!existsSync(track.path)) return new Response('arquivo não encontrado', { status: 404 })
      const buffer = readFileSync(track.path)
      const mime = AUDIO_MIME[extname(track.path).toLowerCase()] ?? 'application/octet-stream'
      const range = req.headers.get('range')
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range)
        const start = m && m[1] ? Number(m[1]) : 0
        const end = m && m[2] ? Math.min(Number(m[2]), buffer.length - 1) : buffer.length - 1
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= buffer.length) {
          return new Response('intervalo inválido', { status: 416, headers: { 'Content-Range': `bytes */${buffer.length}` } })
        }
        const slice = buffer.subarray(start, end + 1)
        return new Response(new Uint8Array(slice), {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(slice.length),
            'Content-Range': `bytes ${start}-${end}/${buffer.length}`,
            'Accept-Ranges': 'bytes',
          },
        })
      }
      return new Response(new Uint8Array(buffer), {
        headers: { 'Content-Type': mime, 'Content-Length': String(buffer.length), 'Accept-Ranges': 'bytes' },
      })
    } catch {
      return new Response('não encontrado', { status: 404 })
    }
  })
}

/**
 * Menu do botão direito nos campos de texto (0.6.6): sugestões do
 * corretor para a palavra errada, "Adicionar ao dicionário" e as ações
 * de edição normais. O Electron não mostra menu nenhum sozinho — sem
 * isso, o botão direito nas áreas de escrita não fazia nada (nem
 * corrigir, nem copiar/colar). Só vale para campo editável: fora dele o
 * clique direito continua sem menu, como antes. A lista vem de
 * `buildSpellcheckMenuItems` (core, testável); aqui só vira item de
 * `Menu` do Electron.
 */
function buildTextContextMenu(contents: WebContents, params: ContextMenuParams): Electron.Menu {
  const items = buildSpellcheckMenuItems({
    misspelledWord: params.misspelledWord,
    dictionarySuggestions: params.dictionarySuggestions,
    editFlags: params.editFlags,
  })
  const template: MenuItemConstructorOptions[] = items.map((item) => {
    switch (item.kind) {
      case 'suggestion':
        return { label: item.label, click: () => contents.replaceMisspelling(item.suggestion) }
      case 'add-word':
        return {
          label: item.label,
          click: () => session.defaultSession.addWordToSpellCheckerDictionary(item.word),
        }
      case 'separator':
        return { type: 'separator' }
      case 'cut':
        return { label: item.label, role: 'cut', enabled: item.enabled }
      case 'copy':
        return { label: item.label, role: 'copy', enabled: item.enabled }
      case 'paste':
        return { label: item.label, role: 'paste', enabled: item.enabled }
      case 'select-all':
        return { label: item.label, role: 'selectAll', enabled: item.enabled }
    }
  })
  return Menu.buildFromTemplate(template)
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    // Ícone da janela (0.6.0): pena e bússola, em `build/icon.png` — o
    // `files` do electron-builder leva o PNG para dentro do pacote, e o
    // `app.getAppPath()` resolve tanto em dev quanto no app empacotado.
    icon: join(app.getAppPath(), 'build/icon.png'),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Corretor ortográfico (0.6.6): sublinhar palavra errada nas
      // áreas de texto. O padrão do Electron já é `true`, mas fica
      // explícito aqui — sem ele, o `spellCheck` dos campos não faz
      // nada. O dicionário pt-BR é configurado no `app.on('ready')`.
      spellcheck: true,
      preload: join(__dirname, '../preload/index.js'),
    },
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.webContents.on('context-menu', (_event, params) => {
    if (!params.isEditable || !mainWindow) return
    buildTextContextMenu(mainWindow.webContents, params).popup({ window: mainWindow })
  })
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Links externos sempre fora do app.
    void import('electron').then(({ shell }) => shell.openExternal(url))
    return { action: 'deny' }
  })
}

app.whenReady().then(async () => {
  db = await openDatabaseOrRecover()
  // Idioma guardado (0.6.7): vale para os diálogos nativos e o corretor.
  applyLocale(readLocaleFromDb(db))
  // Lembrete de backup antigo (0.6.16): o estado vale o de ANTES do
  // backup automático da abertura, senão nunca passaria de 7 dias.
  try {
    startupBackupReminder = backupReminderState(db)
  } catch {
    startupBackupReminder = null
  }
  // Backup automático ao abrir.
  await autoBackup(db, dataDir()).catch(() => undefined)
  registerIpc()
  // Atualização do app (0.6.13): handlers da seção Atualização e a
  // verificação discreta alguns segundos depois de abrir — só avisa,
  // nada baixa nem instala sem clique.
  registerUpdaterIpc()
  registerMediaProtocol()
  registerAudioProtocol()
  createWindow()
  scheduleStartupUpdateCheck()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  // Backup automático ao fechar. O backup é assíncrono; o Electron aguarda
  // o evento `before-quit` apenas brevemente — por isso o backup de abertura
  // é o principal e o de fechamento é best-effort.
  if (db) {
    void autoBackup(db, dataDir()).catch(() => undefined)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// CSP no modo empacotado — SÓ nas páginas do próprio app (file://).
// Aplicar em todas as respostas quebrava o player do YouTube (0.6.2):
// o CSP ia junto no documento do iframe e `script-src 'self'` bloqueava
// os scripts inline do embed (que constroem o player — sem eles não há
// `YT`, vídeo, `onReady` nem som), `font-src 'self'` bloqueava as fontes,
// `img-src` os thumbnails, `media-src` o vídeo e `connect-src` os dados.
// O player carregava os .js e ficava parado, sem erro visível — era o
// "coloquei para tocar e não foi". As respostas https (YouTube) e os
// protocolos de mídia passam sem o CSP do app.
app.on('ready', () => {
  // Corretor ortográfico (0.6.6, idioma em 0.6.7): o Chromium baixa o
  // dicionário na primeira vez que há internet e guarda em
  // `<userData>/Dictionaries` — depois disso o corretor funciona
  // offline. Sem internet o download só falha em silêncio (nada é
  // sublinhado até o dicionário chegar) e o app abre normal: nunca
  // trava a abertura por isso. Os campos de texto pedem o corretor com
  // `spellCheck` + `lang` no renderer. O idioma certo é aplicado de novo
  // quando o banco abre (`applyLocale`); aqui vale o padrão.
  applyLocale(currentLocale)
  // Identidade do app para o YouTube (0.6.3): o player embutido exige que
  // quem o incorpora se identifique pelo cabeçalho HTTP `Referer` — sem
  // ele, o YouTube devolve o erro 153 ("Video player configuration
  // error") e o vídeo nunca toca. A página do app é `file://` e não manda
  // Referer nenhum (origem opaca), por isso o 153 acontecia até no
  // Windows com internet direta — não era o proxy, como se pensou na
  // 0.6.2. O Electron injeta aqui o Referer do Atlas nas requisições ao
  // YouTube, sem tocar em nenhum outro site — é o conserto que o próprio
  // YouTube documenta para apps de desktop.
  const ATLAS_ORIGIN = 'https://local.atlas.worldbuilding'
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    try {
      if (details.url.startsWith('https://')) {
        const host = new URL(details.url).hostname
        const isYouTube =
          host === 'youtube-nocookie.com' ||
          host.endsWith('.youtube-nocookie.com') ||
          host === 'youtube.com' ||
          host.endsWith('.youtube.com')
        if (isYouTube) {
          const referer = details.requestHeaders.Referer ?? details.requestHeaders.referer
          if (!referer || referer.startsWith('file://')) {
            callback({ requestHeaders: { ...details.requestHeaders, Referer: `${ATLAS_ORIGIN}/` } })
            return
          }
        }
      }
    } catch {
      // URL esquisita: deixa passar sem mexer.
    }
    callback({ requestHeaders: details.requestHeaders })
  })
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (app.isPackaged && details.url.startsWith('file://')) {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: atlas-media: blob:; media-src 'self' atlas-media: atlas-audio: blob:; frame-src 'self' atlas-media: blob: https://www.youtube-nocookie.com https://www.youtube.com; font-src 'self'; connect-src 'self' atlas-media:"],
        },
      })
    } else {
      callback({ responseHeaders: details.responseHeaders })
    }
  })
})

export { checkIntegrity }

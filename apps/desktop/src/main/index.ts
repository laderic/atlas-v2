import Database from 'better-sqlite3'
import type { ContextMenuParams, MenuItemConstructorOptions, WebContents } from 'electron'
import type { DiceSelectionEntry, SpreadsheetSheetData, WikiBlockInput, WikiBlockPatch } from '@atlas/core'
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
  bookPageSizeMm,
  addChapterImage,
  addDocument,
  clearDiceRolls,
  listDiceRolls,
  recordDiceRoll,
  createRollTable,
  createWikiBlock,
  deleteWikiBlock,
  deleteRollTable,
  duplicateRollTable,
  listRollTables,
  listWikiBlocks,
  buildWorldGraph,
  getWorldStatistics,
  listContradictions,
  dismissContradiction,
  restoreContradiction,
  buildFamilyTree,
  listLanguageWords,
  createLanguageWord,
  updateLanguageWord,
  removeLanguageWord,
  listLanguageLetters,
  setLanguageLetter,
  removeLanguageLetter,
  setMapPinTarget,
  listMapRegions,
  createMapRegion,
  removeMapRegion,
  updateMapRegion,
  getMapFog,
  saveMapFog,
  getMapScale,
  saveMapScale,
  listWorldWikiBlocks,
  rollOnTable,
  updateRollTable,
  getCombatState,
  addCombatant,
  addCombatantFromCard,
  updateCombatant,
  applyCombatantHp,
  removeCombatant,
  clearCombat,
  nextCombatTurn,
  rollInitiative,
  getGmNotes,
  saveGmNotes,
  listQuickMonsters,
  createQuickMonster,
  updateQuickMonster,
  removeQuickMonster,
  sendQuickMonsterToCombat,
  listCustomBoards,
  createCustomBoard,
  renameCustomBoard,
  removeCustomBoard,
  createCustomBoardColumn,
  renameCustomBoardColumn,
  removeCustomBoardColumn,
  moveCustomBoardColumn,
  moveCardInCustomBoard,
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
  createTag,
  createTimelineEvent,
  createWorld,
  ensureBoard,
  exportBackupZip,
  exportMarkdownZip,
  exportWorldZip,
  importMarkdownPaths,
  type MarkdownDuplicateMode,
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
  listCardSummaries,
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
  stripBookSecrets,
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
  reorderWikiBlocks,
  updateWikiBlock,
  wikiArticleInput,
  stripSecretText,
  stripSecretValue,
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

/**
 * Modo jogador com segredos (0.6.28): quando ligado num mundo, o main
 * filtra os segredos de TODAS as leituras (lista, busca, quadro,
 * pins, wiki, exportações…) e recusa edições — a tela compartilhada
 * com os jogadores mostra só o que eles podem ver, e um clique
 * distraído não apaga segredo nenhum. Desligar volta tudo como estava
 * (nada foi alterado no banco). Não persiste entre aberturas: reabrir
 * o app sempre começa no modo do mestre.
 */
let playerWorldId: string | null = null

/** Opções de leitura para um mundo: filtra só se o modo é dele. */
function poW(worldId: string): { playerMode: boolean } {
  return { playerMode: playerWorldId !== null && playerWorldId === worldId }
}

/** Opções para leitura por id de entidade (card, quadro, mapa…): com o modo ligado, filtra sempre. */
function po(): { playerMode: boolean } {
  return { playerMode: playerWorldId !== null }
}

function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

function fail(err: unknown): IpcResult<never> {
  const message = err instanceof Error ? err.message : String(err)
  return { ok: false, error: { code: 'atlas-error', message } }
}

function registerIpc(): void {
  // Canais de escrita recusados no modo jogador (0.6.28): a tela vira
  // só leitura. Rolar dados/tabela continua (é o jogo acontecendo),
  // exportar continua (sai filtrado) e o Rádio/Pomodoro/configurações
  // do app não são segredo de mundo.
  const PLAYER_READONLY = new Set<string>([
    CHANNELS.worldsCreate, CHANNELS.worldsUpdate, CHANNELS.worldsRemove,
    CHANNELS.cardTypesCreate, CHANNELS.cardTypesUpdate, CHANNELS.cardTypesRemove,
    CHANNELS.foldersCreate, CHANNELS.foldersUpdate, CHANNELS.foldersRemove, CHANNELS.foldersMove,
    CHANNELS.cardsCreate, CHANNELS.cardsUpdate, CHANNELS.cardsRemove, CHANNELS.cardsRestore,
    CHANNELS.cardVersionsRestore, CHANNELS.cardVersionsRemove,
    CHANNELS.tagsMetaSet, CHANNELS.tagsCreate,
    CHANNELS.mediaStore, CHANNELS.mediaStoreBytes, CHANNELS.mediaImportUrl, CHANNELS.mediaRemove, CHANNELS.mediaMove, CHANNELS.mediaRename,
    CHANNELS.documentsAdd, CHANNELS.documentsPick, CHANNELS.documentsRename, CHANNELS.documentsRemove,
    CHANNELS.documentsOpenExternal,
    CHANNELS.diceClearHistory,
    // Mesa do mestre (0.6.46): nem ler combate/notas/fichas rápidas
    // no modo jogador — a tela esconde e o main recusa também.
    CHANNELS.mesaCombatGet, CHANNELS.mesaCombatAdd, CHANNELS.mesaCombatAddFromCard,
    CHANNELS.mesaCombatUpdate, CHANNELS.mesaCombatHp, CHANNELS.mesaCombatRemove,
    CHANNELS.mesaCombatClear, CHANNELS.mesaCombatNextTurn, CHANNELS.mesaCombatRollInitiative,
    CHANNELS.mesaNotesGet, CHANNELS.mesaNotesSave,
    CHANNELS.mesaMonstersList, CHANNELS.mesaMonstersCreate, CHANNELS.mesaMonstersUpdate,
    CHANNELS.mesaMonstersRemove, CHANNELS.mesaMonstersSendToCombat,
    // Quadros livres (0.6.52): ler pode (sai sem segredo), escrever não.
    CHANNELS.cardBoardsCreate, CHANNELS.cardBoardsRename, CHANNELS.cardBoardsRemove,
    CHANNELS.cardBoardsColumnCreate, CHANNELS.cardBoardsColumnRename,
    CHANNELS.cardBoardsColumnRemove, CHANNELS.cardBoardsColumnMove,
    CHANNELS.cardBoardsMoveCard,
    CHANNELS.tablesCreate, CHANNELS.tablesUpdate, CHANNELS.tablesRemove, CHANNELS.tablesDuplicate,
    CHANNELS.wikiBlocksCreate, CHANNELS.wikiBlocksUpdate, CHANNELS.wikiBlocksRemove, CHANNELS.wikiBlocksReorder,
    CHANNELS.backupNow, CHANNELS.backupImport,
    CHANNELS.markdownImportFilesDialog, CHANNELS.markdownImportFolderDialog,
    CHANNELS.mapsCreate, CHANNELS.mapsUpdate, CHANNELS.mapsRemove,
    CHANNELS.pinsAdd, CHANNELS.pinsMove, CHANNELS.pinsRemove,
    CHANNELS.pinsSetTarget, CHANNELS.regionsCreate, CHANNELS.regionsRemove, CHANNELS.regionsUpdate, CHANNELS.fogSave, CHANNELS.scaleSave,
    CHANNELS.reviewDismiss, CHANNELS.reviewRestore,
    CHANNELS.languageWordCreate, CHANNELS.languageWordUpdate, CHANNELS.languageWordRemove,
    CHANNELS.languageLetterSet, CHANNELS.languageLetterRemove,
    CHANNELS.stampsAdd, CHANNELS.stampsUpdate, CHANNELS.stampsRemove, CHANNELS.stampsRestore,
    CHANNELS.terrainGridSave,
    CHANNELS.pathsAdd, CHANNELS.pathsRemove, CHANNELS.pathsRestore,
    CHANNELS.boardsEnsure, CHANNELS.boardsCreate, CHANNELS.boardsUpdate, CHANNELS.boardsRemove,
    CHANNELS.boardNodesAdd, CHANNELS.boardNodesAddBlank, CHANNELS.boardNodesAddImage,
    CHANNELS.boardNodesSetText, CHANNELS.boardNodesSetImage, CHANNELS.boardNodesRestore,
    CHANNELS.boardNodesMove, CHANNELS.boardNodesResize, CHANNELS.boardNodesRemove,
    CHANNELS.boardEdgesAdd, CHANNELS.boardEdgesRemove, CHANNELS.boardEdgesSetLabel,
    CHANNELS.boardNodeEdgesAdd, CHANNELS.boardNodeEdgesRemove, CHANNELS.boardNodeEdgesSetLabel,
    CHANNELS.calendarSave,
    CHANNELS.timelineCreate, CHANNELS.timelineUpdate, CHANNELS.timelineRemove,
    CHANNELS.questsCreate, CHANNELS.questsUpdate, CHANNELS.questsRemove,
    CHANNELS.questCardsAdd, CHANNELS.questCardsRemove,
    CHANNELS.sessionsCreate, CHANNELS.sessionsUpdate, CHANNELS.sessionsRemove,
    CHANNELS.booksCreate, CHANNELS.booksUpdate, CHANNELS.booksRemove,
    CHANNELS.chaptersCreate, CHANNELS.chaptersUpdate, CHANNELS.chaptersRemove,
    CHANNELS.revisionsRestore, CHANNELS.revisionsRemove,
    CHANNELS.chapterImagesAdd, CHANNELS.chapterImagesUpdate, CHANNELS.chapterImagesRemove,
    CHANNELS.sheetsSave,
    CHANNELS.fichasCreate, CHANNELS.fichasUpdate, CHANNELS.fichasRemove,
    CHANNELS.fichasImportXlsx, CHANNELS.fichasImportPdf, CHANNELS.fichasFillPdf, CHANNELS.fichasCopy,
    CHANNELS.dataDirChoose, CHANNELS.dataDirReset,
  ])
  const handle = (
    channel: string,
    listener: (event: Electron.IpcMainInvokeEvent, ...args: never[]) => unknown,
  ): void => {
    ipcMain.handle(channel, (event, ...args) => {
      if (playerWorldId !== null && PLAYER_READONLY.has(channel)) {
        return fail(new Error('modo-jogador-ativo'))
      }
      return (listener as (e: Electron.IpcMainInvokeEvent, ...a: unknown[]) => unknown)(event, ...args)
    })
  }
  handle(CHANNELS.worldsList, () => {
    try {
      const worlds = listWorlds(db)
      return ok(
        playerWorldId
          ? worlds.map((w) =>
              w.id === playerWorldId
                ? { ...w, name: stripSecretText(w.name), description: w.description ? stripSecretText(w.description) : w.description }
                : w,
            )
          : worlds,
      )
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.worldsCreate, (_e, input: { name: string; description?: string }) => {
    try {
      // Mundos novos nascem com os tipos no idioma atual (0.6.7).
      return ok(createWorld(db, { ...input, locale: currentLocale }))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.worldsGet, (_e, id: string) => {
    try {
      const world = getWorld(db, id)
      return ok(
        world && playerWorldId === id
          ? { ...world, name: stripSecretText(world.name), description: world.description ? stripSecretText(world.description) : world.description }
          : world,
      )
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.worldsStats, (_e, id: string) => {
    try {
      return ok(getWorldStats(db, id, poW(id)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.worldsHome, (_e, id: string) => {
    try {
      return ok(getWorldHome(db, id, poW(id)))
    } catch (err) {
      return fail(err)
    }
  })
  // Notificação do sistema (0.6.13): o aviso do Pomodoro só vira
  // notificação quando a janela está minimizada ou sem foco — com o app
  // na frente, o aviso na tela já basta e não incomoda duas vezes.
  handle(CHANNELS.appNotify, (_event, title: string, body: string) => {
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
  handle(CHANNELS.appVersion, () => {
    try {
      return ok(app.getVersion())
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.appOpenExternal, async (_e, url: string) => {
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
  handle(CHANNELS.worldsUpdate, (_e, id: string, patch: Parameters<typeof updateWorld>[2]) => {
    try {
      return ok(updateWorld(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.worldsRemove, async (_e, id: string) => {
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
  handle(CHANNELS.cardTypesList, (_e, worldId: string) => {
    try {
      return ok(listCardTypes(db, worldId).map((t) => (poW(worldId).playerMode ? { ...t, name: stripSecretText(t.name) } : t)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardTypesCreate, (_e, input: Parameters<typeof createCardType>[1]) => {
    try {
      return ok(createCardType(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardTypesUpdate, (_e, id: string, patch: Parameters<typeof updateCardType>[2]) => {
    try {
      return ok(updateCardType(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardTypesRemove, (_e, id: string) => {
    try {
      removeCardType(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.foldersList, (_e, worldId: string, scope?: string) => {
    try {
      return ok(listFolders(db, worldId, scope ?? 'cards').map((f) => (poW(worldId).playerMode ? { ...f, name: stripSecretText(f.name) } : f)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.foldersCreate, (_e, input: Parameters<typeof createFolder>[1]) => {
    try {
      return ok(createFolder(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.foldersUpdate, (_e, id: string, patch: Parameters<typeof updateFolder>[2]) => {
    try {
      return ok(updateFolder(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.foldersRemove, (_e, id: string) => {
    try {
      removeFolder(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.foldersMove, (_e, id: string, direction: 'up' | 'down') => {
    try {
      return ok(moveFolder(db, id, direction))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsList, (_e, worldId: string, filters?: Parameters<typeof listCards>[2]) => {
    try {
      // Resumo leve (1.0.18, item 19): abrir o mundo não carrega o
      // texto de todos os cards para a tela.
      return ok(listCardSummaries(db, worldId, filters, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsGet, (_e, id: string) => {
    try {
      // Card completo, com texto — só quando abre. No modo jogador o
      // filtro é na origem: card secreto devolve null.
      return ok(getCard(db, id, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsCreate, (_e, input: { worldId: string; title: string }) => {
    try {
      return ok(createCard(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsUpdate, (_e, id: string, patch: CardPatch) => {
    try {
      return ok(updateCard(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsRemove, (_e, id: string) => {
    try {
      // Fotografa antes de excluir: o undo usa ids estáveis, nunca rowid.
      lastDeletedCard = snapshotCardDelete(db, id)
      removeCard(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsRestore, () => {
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
  handle(CHANNELS.cardVersionsList, (_e, cardId: string) => {
    try {
      return ok(listCardVersions(db, cardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardVersionsRestore, (_e, versionId: string) => {
    try {
      return ok(restoreCardVersion(db, versionId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardVersionsRemove, (_e, versionId: string) => {
    try {
      removeCardVersion(db, versionId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsSearch, (_e, worldId: string, query: string) => {
    try {
      return ok(searchCards(db, worldId, query, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  // Reconstruir o índice de busca do zero (0.6.1): para o caso de ele
  // dessincronizar sem conserto — o botão fica nas Configurações.
  handle(CHANNELS.searchRebuild, () => {
    try {
      return ok({ indexed: rebuildSearchIndex(db) })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsMentions, (_e, cardId: string) => {
    try {
      return ok(listMentions(db, cardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsBacklinks, (_e, cardId: string) => {
    try {
      return ok(listBacklinks(db, cardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardsTags, (_e, worldId: string) => {
    try {
      return ok(listWorldTags(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tagsMetaList, (_e, worldId: string) => {
    try {
      return ok(listTagMeta(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tagsMetaSet, (_e, worldId: string, tag: string, description: string) => {
    try {
      return ok(setTagDescription(db, worldId, tag, description))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tagsCreate, (_e, worldId: string, name: string, description: string) => {
    try {
      return ok(createTag(db, worldId, name, description))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaGet, (_e, id: string) => {
    try {
      return ok(getMedia(db, id, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaList, (_e, worldId: string) => {
    try {
      return ok(listMedia(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaRemove, (_e, id: string) => {
    try {
      deleteMedia(db, mediaDir(), id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaMove, (_e, id: string, folderId: string | null) => {
    try {
      return ok(moveMediaToFolder(db, id, folderId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaRename, (_e, id: string, name: string) => {
    try {
      return ok(renameMedia(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  // Documentos do mundo para consultar (0.6.21): PDF, Word, texto e
  // imagens guardados na pasta de dados, como o resto do mundo.
  handle(CHANNELS.documentsList, (_e, worldId: string) => {
    try {
      return ok(listDocuments(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.documentsAdd, (_e, input: { worldId: string; filePath: string }) => {
    try {
      const buffer = readFileSync(input.filePath)
      return ok(addDocument(db, mediaDir(), { worldId: input.worldId, buffer, name: basename(input.filePath) }))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.documentsPick, async (_e, worldId: string) => {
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
  handle(CHANNELS.documentsRename, (_e, id: string, name: string) => {
    try {
      return ok(renameDocument(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.documentsRemove, (_e, id: string) => {
    try {
      removeDocument(db, mediaDir(), id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.documentsText, (_e, id: string) => {
    try {
      return ok(readDocumentText(db, mediaDir(), id, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.documentsOpenExternal, async (_e, id: string) => {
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
  handle(CHANNELS.diceRoll, (_e, input: { worldId: string; selection: DiceSelectionEntry[]; modifier?: number; label?: string | null }) => {
    try {
      return ok(recordDiceRoll(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.diceHistory, (_e, worldId: string) => {
    try {
      return ok(listDiceRolls(db, worldId, 100, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.diceClearHistory, (_e, worldId: string) => {
    try {
      return ok(clearDiceRolls(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  // Geradores e tabelas próprias (0.6.27): as tabelas moram no mundo e
  // rolar numa delas grava no mesmo histórico da subaba Dados da Mesa.
  handle(CHANNELS.tablesList, (_e, worldId: string) => {
    try {
      return ok(listRollTables(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tablesCreate, (_e, input: { worldId: string; name: string; items: string[] }) => {
    try {
      return ok(createRollTable(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tablesUpdate, (_e, id: string, patch: { name?: string; items?: string[] }) => {
    try {
      return ok(updateRollTable(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tablesRemove, (_e, id: string) => {
    try {
      return ok(deleteRollTable(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tablesDuplicate, (_e, id: string, name: string) => {
    try {
      return ok(duplicateRollTable(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.tablesRoll, (_e, id: string) => {
    try {
      return ok(rollOnTable(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  // Mesa de RPG (0.6.46): combate/iniciativa, notas rápidas e fichas
  // rápidas do mestre. Todos estes canais estão no PLAYER_READONLY —
  // no modo jogador o main recusa leitura e escrita, sem vazar segredo.
  // Rolar dados continua permitido, como sempre foi.
  handle(CHANNELS.mesaCombatGet, (_e, worldId: string) => {
    try {
      return ok(getCombatState(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatAdd, (_e, worldId: string, input: Parameters<typeof addCombatant>[2]) => {
    try {
      return ok(addCombatant(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatAddFromCard, (_e, worldId: string, cardId: string) => {
    try {
      return ok(addCombatantFromCard(db, worldId, cardId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatUpdate, (_e, id: string, patch: Parameters<typeof updateCombatant>[2]) => {
    try {
      return ok(updateCombatant(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatHp, (_e, id: string, delta: number) => {
    try {
      return ok(applyCombatantHp(db, id, delta))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatRemove, (_e, id: string) => {
    try {
      return ok(removeCombatant(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatClear, (_e, worldId: string) => {
    try {
      return ok(clearCombat(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatNextTurn, (_e, worldId: string) => {
    try {
      return ok(nextCombatTurn(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaCombatRollInitiative, (_e, worldId: string, combatantId: string | null) => {
    try {
      return ok(
        rollInitiative(db, worldId, combatantId, Math.random, (name) =>
          mainT('mesa.combat.initiativeLabel', { name }),
        ),
      )
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaNotesGet, (_e, worldId: string) => {
    try {
      return ok(getGmNotes(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaNotesSave, (_e, worldId: string, text: string) => {
    try {
      return ok(saveGmNotes(db, worldId, text))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaMonstersList, (_e, worldId: string) => {
    try {
      return ok(listQuickMonsters(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaMonstersCreate, (_e, worldId: string, input: Parameters<typeof createQuickMonster>[2]) => {
    try {
      return ok(createQuickMonster(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaMonstersUpdate, (_e, id: string, patch: Parameters<typeof updateQuickMonster>[2]) => {
    try {
      return ok(updateQuickMonster(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaMonstersRemove, (_e, id: string) => {
    try {
      removeQuickMonster(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mesaMonstersSendToCombat, (_e, id: string) => {
    try {
      return ok(sendQuickMonsterToCombat(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  // Quadros livres dos cards (0.6.52): quadros e colunas da pessoa na
  // visão Quadro. A leitura filtra no modo jogador (posição de card
  // secreto fora, nome limpo) e a escrita é recusada pelo
  // PLAYER_READONLY.
  handle(CHANNELS.cardBoardsList, (_e, worldId: string) => {
    try {
      return ok(listCustomBoards(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsCreate, (_e, worldId: string, name: string) => {
    try {
      return ok(createCustomBoard(db, worldId, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsRename, (_e, boardId: string, name: string) => {
    try {
      return ok(renameCustomBoard(db, boardId, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsRemove, (_e, boardId: string) => {
    try {
      return ok(removeCustomBoard(db, boardId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsColumnCreate, (_e, boardId: string, name: string) => {
    try {
      return ok(createCustomBoardColumn(db, boardId, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsColumnRename, (_e, columnId: string, name: string) => {
    try {
      return ok(renameCustomBoardColumn(db, columnId, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsColumnRemove, (_e, columnId: string) => {
    try {
      return ok(removeCustomBoardColumn(db, columnId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsColumnMove, (_e, columnId: string, direction: 'left' | 'right') => {
    try {
      return ok(moveCustomBoardColumn(db, columnId, direction))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.cardBoardsMoveCard, (_e, boardId: string, cardId: string, columnId: string | null) => {
    try {
      return ok(moveCardInCustomBoard(db, boardId, cardId, columnId))
    } catch (err) {
      return fail(err)
    }
  })
  // Blocos da caixa de informações da Wiki (0.6.29): texto, imagem e
  // link montados pelo usuário na página do card. A leitura filtra no
  // modo jogador (card secreto sem bloco, trecho limpo, link para
  // segredo fora) e a escrita é recusada pelo PLAYER_READONLY.
  handle(CHANNELS.wikiBlocksList, (_e, cardId: string) => {
    try {
      return ok(listWikiBlocks(db, cardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.wikiBlocksCreate, (_e, input: WikiBlockInput) => {
    try {
      return ok(createWikiBlock(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.wikiBlocksUpdate, (_e, id: string, patch: WikiBlockPatch) => {
    try {
      return ok(updateWikiBlock(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.wikiBlocksRemove, (_e, id: string) => {
    try {
      return ok(deleteWikiBlock(db, id))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.wikiBlocksReorder, (_e, cardId: string, orderedIds: string[]) => {
    try {
      return ok(reorderWikiBlocks(db, cardId, orderedIds))
    } catch (err) {
      return fail(err)
    }
  })
  // Grafo de relações (0.6.30): só leitura — nós e ligações reais do
  // mundo. No modo jogador a montagem filtra na origem (card secreto
  // fora, sem nó nem linha), então a tela não precisa esconder nada.
  handle(CHANNELS.graphWorld, (_e, worldId: string) => {
    try {
      return ok(buildWorldGraph(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  // Estatísticas do mundo (0.6.38): só leitura — totais, destaques e
  // atividade. No modo jogador a contagem filtra na origem (card
  // secreto fora de tudo), então a tela não precisa esconder nada.
  handle(CHANNELS.statisticsWorld, (_e, worldId: string) => {
    try {
      return ok(getWorldStatistics(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  // Revisão do mundo (0.6.39): contradições e árvore de família, já
  // filtradas no modo jogador; dispensar aviso é escrita (travada lá).
  handle(CHANNELS.reviewContradictions, (_e, worldId: string) => {
    try {
      return ok(listContradictions(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.reviewDismiss, (_e, worldId: string, key: string) => {
    try {
      dismissContradiction(db, worldId, key)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.reviewRestore, (_e, worldId: string, key: string) => {
    try {
      restoreContradiction(db, worldId, key)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.reviewFamily, (_e, worldId: string) => {
    try {
      return ok(buildFamilyTree(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  // Língua inventada (0.6.39): dicionário e alfabeto do card de Idioma.
  handle(CHANNELS.languageWords, (_e, worldId: string, cardId?: string | null) => {
    try {
      return ok(listLanguageWords(db, worldId, cardId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageWordCreate, (_e, input: Parameters<typeof createLanguageWord>[1]) => {
    try {
      return ok(createLanguageWord(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageWordUpdate, (_e, id: string, patch: Parameters<typeof updateLanguageWord>[2]) => {
    try {
      return ok(updateLanguageWord(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageWordRemove, (_e, id: string) => {
    try {
      removeLanguageWord(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageLetters, (_e, worldId: string, cardId?: string | null) => {
    try {
      return ok(listLanguageLetters(db, worldId, cardId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageLetterSet, (_e, input: Parameters<typeof setLanguageLetter>[1]) => {
    try {
      return ok(setLanguageLetter(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.languageLetterRemove, (_e, id: string) => {
    try {
      removeLanguageLetter(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaStore, (_e, input: { worldId: string; filePath: string }) => {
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
  // Imagem gerada no app (0.6.42): símbolo recortado de uma imagem da
  // biblioteca ou desenhado no editor de símbolos. Chega como PNG em
  // base64 e entra na biblioteca do mundo como qualquer imagem.
  handle(CHANNELS.mediaStoreBytes, (_e, input: { worldId: string; name: string; dataBase64: string }) => {
    try {
      const world = getWorld(db, input.worldId)
      if (!world) throw new Error('world-not-found')
      const buffer = Buffer.from(input.dataBase64, 'base64')
      if (buffer.length === 0 || buffer.length > MAX_MEDIA_BYTES) {
        throw new Error('media-too-large: máximo 20 MB')
      }
      // Assinatura PNG: o editor só manda PNG; outra coisa é recusada.
      const isPng =
        buffer.length > 8 &&
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
      if (!isPng) throw new Error('media-not-supported: só imagem PNG gerada no app')
      const name = input.name.trim().toLowerCase().endsWith('.png')
        ? input.name.trim()
        : `${input.name.trim() || 'simbolo'}.png`
      const item: MediaItem = storeMedia(db, mediaDir(), {
        worldId: input.worldId,
        buffer,
        name,
        type: 'image',
      })
      return ok(item)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mediaImportUrl, async (_e, input: { worldId: string; url: string }) => {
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
    if (playerWorldId !== null) {
      event.returnValue = false
      return
    }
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
    if (playerWorldId !== null) {
      event.returnValue = false
      return
    }
    try {
      updateChapter(db, id, patch)
      event.returnValue = true
    } catch {
      event.returnValue = false
    }
  })
  handle(CHANNELS.backupNow, async () => {
    try {
      return ok(await autoBackup(db, dataDir()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.backupExport, (_e, destPath: string) => {
    try {
      return ok(exportBackupZip(db, mediaDir(), destPath, playerWorldId ? { playerWorldId } : undefined))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.backupImport, async (_e, zipPath: string) => {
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
  handle(CHANNELS.backupExportDialog, async () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10)
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportSaveAll'),
        defaultPath: `atlas-save-${stamp}.zip`,
        filters: [{ name: mainT('main.dialog.filter.save'), extensions: ['zip'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      const path = exportBackupZip(db, mediaDir(), choice.filePath, playerWorldId ? { playerWorldId } : undefined)
      return ok({ cancelled: false, path })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.backupExportWorldDialog, async (_e, worldId: string) => {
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
      const path = exportWorldZip(db, mediaDir(), worldId, choice.filePath, { playerCopy: playerWorldId === worldId })
      return ok({ cancelled: false, path })
    } catch (err) {
      return fail(err)
    }
  })
  // Cópia do jogador (0.6.28): save do mundo sem nenhum segredo,
  // para mandar para os jogadores importarem no Atlas deles.
  handle(CHANNELS.backupExportPlayerWorldDialog, async (_e, worldId: string) => {
    try {
      const world = getWorld(db, worldId)
      if (!world) throw new Error('world-not-found')
      const stamp = new Date().toISOString().slice(0, 10)
      const safeName = stripSecretText(world.name).replace(/[\\/:*?"<>|]/g, '-').trim() || 'mundo'
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportPlayerCopy', { name: stripSecretText(world.name) }),
        defaultPath: `atlas-${safeName}-jogadores-${stamp}.zip`,
        filters: [{ name: mainT('main.dialog.filter.save'), extensions: ['zip'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      const path = exportWorldZip(db, mediaDir(), worldId, choice.filePath, { playerCopy: true })
      return ok({ cancelled: false, path })
    } catch (err) {
      return fail(err)
    }
  })

  // Markdown (0.6.36): exportar cards como .md num .zip (no modo
  // jogador sai filtrado) e importar notas .md/.zip/pasta virando
  // cards. Importar é escrita: recusado no modo jogador acima.
  handle(CHANNELS.markdownExportDialog, async (_e, worldId: string) => {
    try {
      const world = getWorld(db, worldId)
      if (!world) throw new Error('world-not-found')
      const stamp = new Date().toISOString().slice(0, 10)
      const safeName = stripSecretText(world.name).replace(/[\/:*?"<>|]/g, '-').trim() || 'mundo'
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportMarkdown', { name: stripSecretText(world.name) }),
        defaultPath: `atlas-${safeName}-markdown-${stamp}.zip`,
        filters: [{ name: mainT('main.dialog.filter.zip'), extensions: ['zip'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      const summary = exportMarkdownZip(db, mediaDir(), worldId, choice.filePath, poW(worldId))
      return ok({ cancelled: false, summary })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.markdownImportFilesDialog, async (_e, worldId: string, duplicate: MarkdownDuplicateMode) => {
    try {
      if (!getWorld(db, worldId)) throw new Error('world-not-found')
      const choice = await dialog.showOpenDialog({
        title: mainT('main.dialog.importMarkdown'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: mainT('main.dialog.filter.markdown'), extensions: ['md', 'markdown', 'zip'] }],
      })
      if (choice.canceled || choice.filePaths.length === 0) return ok({ cancelled: true })
      return ok({ cancelled: false, summary: importMarkdownPaths(db, worldId, choice.filePaths, duplicate) })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.markdownImportFolderDialog, async (_e, worldId: string, duplicate: MarkdownDuplicateMode) => {
    try {
      if (!getWorld(db, worldId)) throw new Error('world-not-found')
      const choice = await dialog.showOpenDialog({
        title: mainT('main.dialog.importMarkdownFolder'),
        properties: ['openDirectory'],
      })
      if (choice.canceled || choice.filePaths.length === 0) return ok({ cancelled: true })
      return ok({ cancelled: false, summary: importMarkdownPaths(db, worldId, choice.filePaths, duplicate) })
    } catch (err) {
      return fail(err)
    }
  })
  // Modo jogador (0.6.28): liga num mundo ou desliga (null).
  handle(CHANNELS.playerModeSet, (_e, worldId: string | null) => {
    try {
      if (worldId !== null && !getWorld(db, worldId)) throw new Error('world-not-found')
      playerWorldId = worldId
      return ok({ worldId: playerWorldId })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.backupVerify, (_e, zipPath: string) => {
    try {
      return ok(verifyBackupZip(zipPath))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.backupReminder, () => {
    try {
      return ok(startupBackupReminder ?? backupReminderState(db))
    } catch (err) {
      return fail(err)
    }
  })
  // Mapas e quadros (Fase 2, 0.3.0).
  handle(CHANNELS.mapsList, (_e, worldId: string) => {
    try {
      return ok(listMaps(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mapsCreate, (_e, input: Parameters<typeof createMap>[1]) => {
    try {
      return ok(createMap(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mapsUpdate, (_e, id: string, patch: Parameters<typeof updateMap>[2]) => {
    try {
      return ok(updateMap(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.mapsRemove, (_e, id: string) => {
    try {
      removeMap(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pinsList, (_e, mapId: string) => {
    try {
      return ok(listMapPins(db, mapId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pinsAdd, (_e, input: Parameters<typeof addMapPin>[1]) => {
    try {
      return ok(addMapPin(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pinsMove, (_e, id: string, x: number, y: number) => {
    try {
      return ok(moveMapPin(db, id, x, y))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pinsRemove, (_e, id: string) => {
    try {
      removeMapPin(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Mapa aninhado, regiões e névoa (0.6.39).
  handle(CHANNELS.pinsSetTarget, (_e, pinId: string, targetMapId: string | null) => {
    try {
      return ok(setMapPinTarget(db, pinId, targetMapId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.regionsList, (_e, mapId: string) => {
    try {
      return ok(listMapRegions(db, mapId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.regionsCreate, (_e, input: Parameters<typeof createMapRegion>[1]) => {
    try {
      return ok(createMapRegion(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.regionsRemove, (_e, id: string) => {
    try {
      removeMapRegion(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.regionsUpdate, (_e, id: string, patch: Parameters<typeof updateMapRegion>[2]) => {
    try {
      return ok(updateMapRegion(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fogGet, (_e, mapId: string) => {
    try {
      return ok(getMapFog(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fogSave, (_e, fog: Parameters<typeof saveMapFog>[1]) => {
    try {
      return ok(saveMapFog(db, fog))
    } catch (err) {
      return fail(err)
    }
  })
  // Escala customizável do mapa (0.6.47): ler vale no modo jogador
  // (medir pode); salvar está no PLAYER_READONLY (mudar, não).
  handle(CHANNELS.scaleGet, (_e, mapId: string) => {
    try {
      return ok(getMapScale(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.scaleSave, (_e, scale: Parameters<typeof saveMapScale>[1]) => {
    try {
      return ok(saveMapScale(db, scale))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.stampsList, (_e, mapId: string) => {
    try {
      return ok(listMapStamps(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.stampsAdd, (_e, input: Parameters<typeof addMapStamp>[1]) => {
    try {
      return ok(addMapStamp(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.stampsUpdate, (_e, id: string, patch: Parameters<typeof updateMapStamp>[2]) => {
    try {
      return ok(updateMapStamp(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.stampsRemove, (_e, id: string) => {
    try {
      removeMapStamp(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.stampsRestore, (_e, stamp: Parameters<typeof restoreMapStamp>[1]) => {
    try {
      return ok(restoreMapStamp(db, stamp))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.terrainGridGet, (_e, mapId: string) => {
    try {
      const grid = getOrCreateTerrainGrid(db, mapId)
      return ok({ cols: grid.cols, rows: grid.rows, data: serializeGrid(grid) })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.terrainGridSave, (_e, input: { mapId: string; cols: number; rows: number; data: string }) => {
    try {
      const grid = deserializeGrid(input.data, input.cols, input.rows)
      saveTerrainGrid(db, input.mapId, grid)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pathsList, (_e, mapId: string) => {
    try {
      return ok(listMapPaths(db, mapId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pathsAdd, (_e, input: Parameters<typeof addMapPath>[1]) => {
    try {
      return ok(addMapPath(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pathsRemove, (_e, id: string) => {
    try {
      removeMapPath(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.pathsRestore, (_e, path: Parameters<typeof restoreMapPath>[1]) => {
    try {
      return ok(restoreMapPath(db, path))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardsList, (_e, worldId: string) => {
    try {
      return ok(listBoards(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardsEnsure, (_e, worldId: string) => {
    try {
      return ok(ensureBoard(db, worldId, currentLocale))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardsCreate, (_e, input: Parameters<typeof createBoard>[1]) => {
    try {
      return ok(createBoard(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardsUpdate, (_e, id: string, patch: Parameters<typeof updateBoard>[2]) => {
    try {
      return ok(updateBoard(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardsRemove, (_e, id: string) => {
    try {
      removeBoard(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesList, (_e, boardId: string) => {
    try {
      return ok(listBoardNodes(db, boardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesAdd, (_e, input: Parameters<typeof addBoardNode>[1]) => {
    try {
      return ok(addBoardNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesAddBlank, (_e, input: Parameters<typeof addBlankNode>[1]) => {
    try {
      return ok(addBlankNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesAddImage, (_e, input: Parameters<typeof addImageNode>[1]) => {
    try {
      return ok(addImageNode(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesSetText, (_e, id: string, text: string) => {
    try {
      return ok(setTextNode(db, id, text))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesSetImage, (_e, id: string, mediaId: string) => {
    try {
      return ok(setImageNode(db, id, mediaId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesRestore, (_e, node: Parameters<typeof restoreBoardNode>[1]) => {
    try {
      return ok(restoreBoardNode(db, node))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesMove, (_e, id: string, x: number, y: number) => {
    try {
      return ok(moveBoardNode(db, id, x, y))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesResize, (_e, id: string, width: number, height: number) => {
    try {
      return ok(resizeBoardNode(db, id, width, height))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodesRemove, (_e, id: string) => {
    try {
      removeBoardNode(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardEdgesList, (_e, boardId: string) => {
    try {
      return ok(listBoardEdges(db, boardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardEdgesAdd, (_e, input: Parameters<typeof addBoardEdge>[1]) => {
    try {
      return ok(addBoardEdge(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardEdgesRemove, (_e, id: string) => {
    try {
      removeBoardEdge(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardEdgesSetLabel, (_e, id: string, label: string | null) => {
    try {
      return ok(setBoardEdgeLabel(db, id, label))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodeEdgesList, (_e, boardId: string) => {
    try {
      return ok(listBoardNodeEdges(db, boardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodeEdgesAdd, (_e, input: Parameters<typeof addBoardNodeEdge>[1]) => {
    try {
      return ok(addBoardNodeEdge(db, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodeEdgesRemove, (_e, id: string) => {
    try {
      removeBoardNodeEdge(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.boardNodeEdgesSetLabel, (_e, id: string, label: string | null) => {
    try {
      return ok(setBoardNodeEdgeLabel(db, id, label))
    } catch (err) {
      return fail(err)
    }
  })
  // Calendário de fantasia e linha do tempo (Fase 3, 0.4.0).
  handle(CHANNELS.calendarGet, (_e, worldId: string) => {
    try {
      return ok(poW(worldId).playerMode ? stripSecretValue(getCalendar(db, worldId)) : getCalendar(db, worldId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.calendarSave, (_e, worldId: string, calendar: Parameters<typeof saveCalendar>[2]) => {
    try {
      return ok(saveCalendar(db, worldId, calendar))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.timelineList, (_e, worldId: string) => {
    try {
      return ok(listTimelineEvents(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.timelineCreate, (_e, worldId: string, input: Parameters<typeof createTimelineEvent>[2]) => {
    try {
      return ok(createTimelineEvent(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.timelineUpdate, (_e, id: string, patch: Parameters<typeof updateTimelineEvent>[2]) => {
    try {
      return ok(updateTimelineEvent(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.timelineRemove, (_e, id: string) => {
    try {
      removeTimelineEvent(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.timelineBirthdays, (_e, worldId: string) => {
    try {
      return ok(listBirthdays(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  // Quests e sessões (Fase 3, 0.4.0).
  handle(CHANNELS.questsList, (_e, worldId: string) => {
    try {
      return ok(listQuests(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questsCreate, (_e, worldId: string, input: Parameters<typeof createQuest>[2]) => {
    try {
      return ok(createQuest(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questsUpdate, (_e, id: string, patch: Parameters<typeof updateQuest>[2]) => {
    try {
      return ok(updateQuest(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questsRemove, (_e, id: string) => {
    try {
      removeQuest(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questCardsList, (_e, questId: string) => {
    try {
      return ok(listQuestCards(db, questId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questCardsAdd, (_e, questId: string, cardId: string) => {
    try {
      addQuestCard(db, questId, cardId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.questCardsRemove, (_e, questId: string, cardId: string) => {
    try {
      removeQuestCard(db, questId, cardId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.sessionsList, (_e, worldId: string) => {
    try {
      return ok(listSessions(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.sessionsCreate, (_e, worldId: string, input: Parameters<typeof createSession>[2]) => {
    try {
      return ok(createSession(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.sessionsUpdate, (_e, id: string, patch: Parameters<typeof updateSession>[2]) => {
    try {
      return ok(updateSession(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.sessionsRemove, (_e, id: string) => {
    try {
      removeSession(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Livros, capítulos e revisões (Fase 3, 0.4.0).
  handle(CHANNELS.booksList, (_e, worldId: string) => {
    try {
      return ok(listBooks(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.booksCreate, (_e, worldId: string, input: Parameters<typeof createBook>[2]) => {
    try {
      return ok(createBook(db, worldId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.booksUpdate, (_e, id: string, patch: Parameters<typeof updateBook>[2]) => {
    try {
      return ok(updateBook(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.booksRemove, (_e, id: string) => {
    try {
      removeBook(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chaptersList, (_e, bookId: string) => {
    try {
      return ok(listChapters(db, bookId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chaptersCreate, (_e, bookId: string, input: Parameters<typeof createChapter>[2]) => {
    try {
      return ok(createChapter(db, bookId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chaptersUpdate, (_e, id: string, patch: Parameters<typeof updateChapter>[2]) => {
    try {
      return ok(updateChapter(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chaptersRemove, (_e, id: string) => {
    try {
      removeChapter(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.revisionsList, (_e, chapterId: string) => {
    try {
      return ok(listRevisions(db, chapterId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.revisionsRestore, (_e, revisionId: string) => {
    try {
      return ok(restoreRevision(db, revisionId))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.revisionsRemove, (_e, revisionId: string) => {
    try {
      removeRevision(db, revisionId)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Imagens livres nos capítulos do livro diagramado (0.6.17).
  handle(CHANNELS.chapterImagesList, (_e, bookId: string) => {
    try {
      const images = listBookChapterImages(db, bookId)
      return ok(
        po().playerMode
          ? Object.fromEntries(
              Object.entries(images).map(([chapterId, list]) => [
                chapterId,
                list.map((image) => ({ ...image, caption: stripSecretText(image.caption) })),
              ]),
            )
          : images,
      )
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chapterImagesAdd, (_e, chapterId: string, input: Parameters<typeof addChapterImage>[2]) => {
    try {
      return ok(addChapterImage(db, chapterId, input))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chapterImagesUpdate, (_e, id: string, patch: Parameters<typeof updateChapterImage>[2]) => {
    try {
      return ok(updateChapterImage(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.chapterImagesRemove, (_e, id: string) => {
    try {
      removeChapterImage(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Planilha da ficha do card (Fase 3, 0.4.0).
  handle(CHANNELS.sheetsGet, (_e, cardId: string) => {
    try {
      return ok(getSheet(db, cardId, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.sheetsSave, (_e, cardId: string, cells: Parameters<typeof saveSheet>[2]) => {
    try {
      return ok(saveSheet(db, cardId, cells))
    } catch (err) {
      return fail(err)
    }
  })
  // Fichas de personagem (0.4.1): simples, planilha e PDF importado.
  handle(CHANNELS.fichasList, (_e, worldId: string) => {
    try {
      return ok(listCharacterSheets(db, worldId, poW(worldId)))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasGet, (_e, id: string) => {
    try {
      return ok(getCharacterSheet(db, id, po()))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasCreate, (_e, worldId: string, input: Parameters<typeof createCharacterSheet>[2]) => {
    try {
      return ok(createCharacterSheet(db, worldId, { ...input, locale: currentLocale }))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasUpdate, (_e, id: string, patch: Parameters<typeof updateCharacterSheet>[2]) => {
    try {
      return ok(updateCharacterSheet(db, id, patch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasRemove, (_e, id: string) => {
    try {
      const { filePathToDelete } = removeCharacterSheet(db, id)
      if (filePathToDelete) rmSync(join(mediaDir(), filePathToDelete), { force: true })
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasImportXlsx, async (_e, worldId: string, input: { filePath: string; name?: string }) => {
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
  handle(CHANNELS.fichasExportXlsx, async (_e, id: string) => {
    try {
      const sheet = getCharacterSheet(db, id, po())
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
  handle(CHANNELS.fichasImportPdf, async (_e, worldId: string, input: { filePath: string; name?: string }) => {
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
  handle(CHANNELS.fichasPdfFields, async (_e, id: string) => {
    try {
      const sheet = getCharacterSheet(db, id, po())
      if (!sheet) throw new Error('ficha-not-found')
      if (sheet.kind !== 'pdf' || !sheet.fileMediaId) throw new Error('ficha-nao-pdf: esta ficha não tem um PDF importado')
      const media = getMedia(db, sheet.fileMediaId)
      if (!media) throw new Error('media-not-found')
      const buffer = readFileSync(join(mediaDir(), media.filePath))
      const inspection = await inspectPdfBytes(buffer)
      // Os valores preenchidos na ficha mandam sobre os do arquivo.
      const saved = (sheet.data as { fields?: Record<string, string | boolean> }).fields ?? {}
      const fields = inspection.fields.map((f) => {
        const value = f.name in saved ? saved[f.name] : f.value
        // No modo jogador, valor com `||…||` sai limpo (0.6.28).
        return { ...f, value: po().playerMode && typeof value === 'string' ? stripSecretText(value) : value }
      })
      return ok({ fields, fillable: inspection.fillable, error: inspection.error })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.fichasFillPdf, async (_e, id: string, values: Record<string, string | boolean>) => {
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
  handle(CHANNELS.fichasCopy, (_e, sourceId: string, input: { name: string; cardId: string }) => {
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
    const rawBook = getBook(db, bookId)
    if (!rawBook) throw new Error('livro-not-found')
    const rawWorld = getWorld(db, rawBook.worldId)
    if (!rawWorld) throw new Error('world-not-found')
    // Exportação com o modo jogador ligado sai sem segredos (0.6.28).
    const player = poW(rawBook.worldId).playerMode
    const book = player ? stripBookSecrets(rawBook) : rawBook
    const world = player ? { ...rawWorld, name: stripSecretText(rawWorld.name) } : rawWorld
    const chapters = listChapters(db, bookId, poW(rawBook.worldId))
    const rawImages = listBookChapterImages(db, bookId)
    const imagesByChapter = player
      ? Object.fromEntries(
          Object.entries(rawImages).map(([chapterId, list]) => [
            chapterId,
            list.map((image) => ({ ...image, caption: stripSecretText(image.caption) })),
          ]),
        )
      : rawImages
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
  handle(CHANNELS.booksExportPdf, async (_e, bookId: string) => {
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
  handle(CHANNELS.booksExportEpub, async (_e, bookId: string) => {
    try {
      const { book, world, chapters, imagesByChapter, mediaBytes } = bookExportContext(bookId)
      const pageWidthMm = bookPageSizeMm(book.design).widthMm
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
      // Ficha catalográfica no automático: o nº de páginas sai do
      // miolo diagramado de verdade (igual à capa).
      let pageCount: number | undefined
      if (book.catalog.includeInBook && book.catalog.pages === 0) {
        pageCount = (
          await buildDesignedBookPdf(book, chapters, {
            worldName: world.name,
            imagesByChapter,
            mediaBytes,
            locale: currentLocale,
          })
        ).pageCount
      }
      const buffer = buildBookEpub(book, chapters, {
        worldName: world.name,
        locale: currentLocale,
        coverImage: cover ? { ...cover, caption: '', float: 'none', widthPercent: 100 } : undefined,
        chapterImages,
        pageCount,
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
  handle(CHANNELS.booksExportCoverPdf, async (_e, bookId: string) => {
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
  handle(CHANNELS.booksExportCoverPng, async (_e, bookId: string, png: Uint8Array) => {
    try {
      const rawBook = getBook(db, bookId)
      if (!rawBook) throw new Error('livro-not-found')
      const book = poW(rawBook.worldId).playerMode ? stripBookSecrets(rawBook) : rawBook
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
  // Código de barras do ISBN em PNG (0.6.50): renderizado no renderer
  // (canvas), salvo aqui pelo diálogo "Salvar como", como a capa PNG.
  handle(CHANNELS.booksExportBarcodePng, async (_e, bookId: string, png: Uint8Array) => {
    try {
      const rawBook = getBook(db, bookId)
      if (!rawBook) throw new Error('livro-not-found')
      if (!rawBook.isbn) throw new Error('isbn-empty')
      const book = poW(rawBook.worldId).playerMode ? stripBookSecrets(rawBook) : rawBook
      const choice = await dialog.showSaveDialog({
        title: mainT('main.dialog.exportBarcode', { name: book.title }),
        defaultPath: `${safeBookName(book.title)}-isbn-${rawBook.isbn}.png`,
        filters: [{ name: 'PNG', extensions: ['png'] }],
      })
      if (choice.canceled || !choice.filePath) return ok({ cancelled: true })
      writeFileSync(choice.filePath, Buffer.from(png))
      return ok({ cancelled: false, path: choice.filePath })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.wikiExportPdf, async (_e, worldId: string) => {
    try {
      const rawWorld = getWorld(db, worldId)
      if (!rawWorld) throw new Error('world-not-found')
      const world = poW(worldId).playerMode ? { ...rawWorld, name: stripSecretText(rawWorld.name) } : rawWorld
      const types = listCardTypes(db, worldId)
      const cards = listCards(db, worldId, undefined, poW(worldId))
      const typeById = new Map(types.map((t) => [t.id, t]))
      const blocksByCard = new Map<string, ReturnType<typeof listWorldWikiBlocks>>()
      for (const block of listWorldWikiBlocks(db, worldId, poW(worldId))) {
        const list = blocksByCard.get(block.cardId) ?? []
        list.push(block)
        blocksByCard.set(block.cardId, list)
      }
      const cardTitle = new Map(cards.map((c) => [c.id, c.title]))
      const articles = cards.map((card) => {
        const type = card.typeId ? typeById.get(card.typeId) : undefined
        return wikiArticleInput(
          card,
          type?.name ?? mainT('pdf.wiki.noType'),
          type?.schema ?? [],
          currentLocale,
          (blocksByCard.get(card.id) ?? []).map((block) => ({
            label: block.label,
            value:
              block.kind === 'text'
                ? block.text
                : block.kind === 'link'
                  ? (block.targetCardId ? cardTitle.get(block.targetCardId) ?? '' : '')
                  : '',
          })),
        )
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
  handle(CHANNELS.dataDirGet, () => {
    try {
      const dir = dataDir()
      return ok({ dataDir: dir, isDefault: dir === defaultDataDir(), sizeBytes: dataDirSize(dir), notice: dataDirNotice })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.dataDirChoose, async () => {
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
  handle(CHANNELS.dataDirReset, async () => {
    try {
      return ok(await switchDataDir(null))
    } catch (err) {
      return fail(err)
    }
  })
  // Metas diárias (0.6.1): a meta de hoje, com progresso e histórico.
  handle(CHANNELS.dailyGoalsToday, () => {
    try {
      return ok(getTodayGoal(db))
    } catch (err) {
      return fail(err)
    }
  })
  // Rádio (0.6.1): músicas do PC e playlist do YouTube.
  handle(CHANNELS.radioState, () => {
    try {
      return ok(getRadioState(db))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioPickFiles, async () => {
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
  handle(CHANNELS.radioRemoveTrack, (_e, id: string) => {
    try {
      removeRadioTrack(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioCheckTrack, (_e, id: string) => {
    try {
      const track = getRadioTrack(db, id)
      return ok({ exists: track ? radioTrackExists(track.path) : false })
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioAddYoutube, async (_e, url: string) => {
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
  handle(CHANNELS.radioRemoveYoutube, (_e, id: string) => {
    try {
      removeYoutubePlaylist(db, id)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioRenameYoutube, (_e, id: string, name: string) => {
    try {
      return ok(renameYoutubePlaylist(db, id, name))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioFetchYoutubeTitle, async (_e, url: string) => {
    try {
      return ok(await fetchYouTubePlaylistTitle(url, net.fetch))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioSetVolume, (_e, volume: number) => {
    try {
      setRadioVolume(db, volume)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.radioSetLastPlayed, (_e, source: 'local' | 'youtube' | null, trackId?: string | null) => {
    try {
      setRadioLastPlayed(db, source, trackId ?? null)
      return ok(undefined)
    } catch (err) {
      return fail(err)
    }
  })
  // Rádio (0.6.12): aleatório e repetir persistem, como o volume.
  handle(CHANNELS.radioSetPlaybackPrefs, (_e, prefs: { shuffle: boolean; repeat: 'off' | 'all' | 'one' }) => {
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
  handle(CHANNELS.radioFetchYoutubeVideoTitles, async (_e, videoIds: string[]) => {
    try {
      return ok(await fetchYouTubeVideoTitles(db, Array.isArray(videoIds) ? videoIds : [], net.fetch))
    } catch (err) {
      return fail(err)
    }
  })
  // Configurações do app (0.6.1): chave/valor na tabela `meta`.
  handle(CHANNELS.appSettingsGet, (_e, key: string) => {
    try {
      return ok(getAppSetting(db, key))
    } catch (err) {
      return fail(err)
    }
  })
  handle(CHANNELS.appSettingsSet, (_e, key: string, value: string) => {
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
      // Miniatura (1.0.17, Fase 4 item 18): `?thumb=<largura>` serve a
      // versão pequena, gerada uma vez e guardada em `thumbs/` (fora
      // da pasta de mídia: não entra em backup nem save, regenera
      // sozinha). Grade/lista não carrega mais a imagem cheia para
      // mostrar pequena. GIF/vídeo/PDF e imagem já pequena voltam
      // como estão; qualquer falha cai para o arquivo original.
      const thumbParam = Number(url.searchParams.get('thumb'))
      const ext = extname(abs).toLowerCase()
      if (thumbParam > 0 && ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.bmp'].includes(ext)) {
        const bucket = [128, 256, 384, 512, 768, 1024].find((w) => w >= thumbParam) ?? 1024
        const outExt = ext === '.jpg' || ext === '.jpeg' ? '.jpg' : '.png'
        const cachePath = join(dataDir(), 'thumbs', String(bucket), `${rel}${outExt}`)
        try {
          if (existsSync(cachePath)) {
            return new Response(new Uint8Array(readFileSync(cachePath)), {
              headers: { 'Content-Type': MIME[outExt], 'Cache-Control': 'private, max-age=31536000, immutable' },
            })
          }
          const image = nativeImage.createFromBuffer(readFileSync(abs))
          if (!image.isEmpty() && image.getSize().width > bucket) {
            const resized = image.resize({ width: bucket, quality: 'good' })
            const bytes = outExt === '.jpg' ? resized.toJPEG(82) : resized.toPNG()
            mkdirSync(join(cachePath, '..'), { recursive: true })
            writeFileSync(cachePath, bytes)
            return new Response(new Uint8Array(bytes), {
              headers: { 'Content-Type': MIME[outExt], 'Cache-Control': 'private, max-age=31536000, immutable' },
            })
          }
        } catch {
          // Miniatura é otimização: falhou, serve o original abaixo.
        }
      }
      const buffer = readFileSync(abs)
      return new Response(new Uint8Array(buffer), {
        headers: { 'Content-Type': MIME[ext] ?? 'application/octet-stream' },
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
  registerIpc()
  // Atualização do app (0.6.13): handlers da seção Atualização e a
  // verificação discreta alguns segundos depois de abrir — só avisa,
  // nada baixa nem instala sem clique.
  registerUpdaterIpc()
  registerMediaProtocol()
  registerAudioProtocol()
  createWindow()
  // Backup automático ao abrir (1.0.16, Fase 4 item 17): a janela
  // abre primeiro e o backup roda depois, sem segurar a abertura —
  // antes ele era aguardado aqui e mundo com muita mídia demorava
  // para mostrar a tela. Continua existindo e restaurável; se o app
  // fechar no meio, o backup de fechamento entra na fila atrás dele.
  setTimeout(() => {
    void autoBackup(db, dataDir()).catch(() => undefined)
  }, 1500)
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

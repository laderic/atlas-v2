import { contextBridge, ipcRenderer, webUtils } from 'electron'
// Só o contrato IPC (CHANNELS + tipos): `packages/core/src/ipc.ts` não
// importa nada em runtime — é só um mapa de strings. O preload NÃO pode
// importar o barril '@atlas/core' (que puxa o better-sqlite3): a janela
// roda com `sandbox: true` e, no renderer em sandbox, o `require` do
// preload só carrega 'electron'. Um `require('@atlas/core')` quebra o
// preload antes do `exposeInMainWorld`, deixando `window.atlas` undefined
// no app empacotado (o erro "reading 'worlds'").
import { CHANNELS, type AtlasApi } from '@atlas/core/ipc'

/**
 * Ponte segura entre renderer e main: `contextBridge`, sem expor Node.
 * Cada chamada devolve `IpcResult<T>` — o renderer nunca recebe um erro
 * silencioso (revisão, item 5).
 */
const api: AtlasApi = {
  app: {
    version: () => ipcRenderer.invoke(CHANNELS.appVersion),
    openExternal: (url) => ipcRenderer.invoke(CHANNELS.appOpenExternal, url),
    notify: (title, body) => ipcRenderer.invoke(CHANNELS.appNotify, title, body),
  },
  worlds: {
    list: () => ipcRenderer.invoke(CHANNELS.worldsList),
    create: (input) => ipcRenderer.invoke(CHANNELS.worldsCreate, input),
    get: (id) => ipcRenderer.invoke(CHANNELS.worldsGet, id),
    stats: (id) => ipcRenderer.invoke(CHANNELS.worldsStats, id),
    home: (id) => ipcRenderer.invoke(CHANNELS.worldsHome, id),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.worldsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.worldsRemove, id),
  },
  cardTypes: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.cardTypesList, worldId),
    create: (input) => ipcRenderer.invoke(CHANNELS.cardTypesCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.cardTypesUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.cardTypesRemove, id),
  },
  folders: {
    list: (worldId, scope) => ipcRenderer.invoke(CHANNELS.foldersList, worldId, scope),
    create: (input) => ipcRenderer.invoke(CHANNELS.foldersCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.foldersUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.foldersRemove, id),
    move: (id, direction) => ipcRenderer.invoke(CHANNELS.foldersMove, id, direction),
  },
  cards: {
    list: (worldId, filters) => ipcRenderer.invoke(CHANNELS.cardsList, worldId, filters),
    get: (id) => ipcRenderer.invoke(CHANNELS.cardsGet, id),
    create: (input) => ipcRenderer.invoke(CHANNELS.cardsCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.cardsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.cardsRemove, id),
    restore: () => ipcRenderer.invoke(CHANNELS.cardsRestore),
    search: (worldId, query) => ipcRenderer.invoke(CHANNELS.cardsSearch, worldId, query),
    mentions: (cardId) => ipcRenderer.invoke(CHANNELS.cardsMentions, cardId),
    backlinks: (cardId) => ipcRenderer.invoke(CHANNELS.cardsBacklinks, cardId),
    tags: (worldId) => ipcRenderer.invoke(CHANNELS.cardsTags, worldId),
    tagsMeta: (worldId) => ipcRenderer.invoke(CHANNELS.tagsMetaList, worldId),
    setTagDescription: (worldId, tag, description) => ipcRenderer.invoke(CHANNELS.tagsMetaSet, worldId, tag, description),
    createTag: (worldId, name, description) => ipcRenderer.invoke(CHANNELS.tagsCreate, worldId, name, description),
    updateSync: (id, patch) => ipcRenderer.sendSync(CHANNELS.cardsUpdateSync, id, patch) as boolean,
    versions: (cardId) => ipcRenderer.invoke(CHANNELS.cardVersionsList, cardId),
    restoreVersion: (versionId) => ipcRenderer.invoke(CHANNELS.cardVersionsRestore, versionId),
    removeVersion: (versionId) => ipcRenderer.invoke(CHANNELS.cardVersionsRemove, versionId),
    renamePreview: (id, newTitle) => ipcRenderer.invoke(CHANNELS.cardsRenamePreview, id, newTitle),
    rename: (id, newTitle) => ipcRenderer.invoke(CHANNELS.cardsRename, id, newTitle),
    renameUndo: (undo) => ipcRenderer.invoke(CHANNELS.cardsRenameUndo, undo),
  },
  trash: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.trashList, worldId),
    restore: (trashId) => ipcRenderer.invoke(CHANNELS.trashRestore, trashId),
    remove: (trashId) => ipcRenderer.invoke(CHANNELS.trashRemove, trashId),
    empty: (worldId) => ipcRenderer.invoke(CHANNELS.trashEmpty, worldId),
  },
  /** Modo jogador com segredos (0.6.28). */
  playerMode: {
    set: (worldId) => ipcRenderer.invoke(CHANNELS.playerModeSet, worldId),
  },
  /** Busca (0.6.1). */
  search: {
    rebuild: () => ipcRenderer.invoke(CHANNELS.searchRebuild),
  },
  media: {
    get: (id) => ipcRenderer.invoke(CHANNELS.mediaGet, id),
    list: (worldId) => ipcRenderer.invoke(CHANNELS.mediaList, worldId),
    // `webUtils.getPathForFile` é o caminho sancionado pelo Electron para o
    // renderer obter o caminho de um arquivo escolhido pelo usuário.
    getPathForFile: (file) => webUtils.getPathForFile(file),
    store: (input) => ipcRenderer.invoke(CHANNELS.mediaStore, input),
    storeBytes: (input) => ipcRenderer.invoke(CHANNELS.mediaStoreBytes, input),
    importUrl: (input) => ipcRenderer.invoke(CHANNELS.mediaImportUrl, input),
    remove: (id) => ipcRenderer.invoke(CHANNELS.mediaRemove, id),
    move: (id, folderId) => ipcRenderer.invoke(CHANNELS.mediaMove, id, folderId),
    rename: (id, name) => ipcRenderer.invoke(CHANNELS.mediaRename, id, name),
  },
  /** Documentos do mundo para consultar (0.6.21). */
  documents: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.documentsList, worldId),
    add: (input) => ipcRenderer.invoke(CHANNELS.documentsAdd, input),
    pick: (worldId) => ipcRenderer.invoke(CHANNELS.documentsPick, worldId),
    rename: (id, name) => ipcRenderer.invoke(CHANNELS.documentsRename, id, name),
    remove: (id) => ipcRenderer.invoke(CHANNELS.documentsRemove, id),
    text: (id) => ipcRenderer.invoke(CHANNELS.documentsText, id),
    openExternal: (id) => ipcRenderer.invoke(CHANNELS.documentsOpenExternal, id),
  },
  /** Sistema de dados (0.6.24). */
  dice: {
    roll: (input) => ipcRenderer.invoke(CHANNELS.diceRoll, input),
    history: (worldId) => ipcRenderer.invoke(CHANNELS.diceHistory, worldId),
    clearHistory: (worldId) => ipcRenderer.invoke(CHANNELS.diceClearHistory, worldId),
  },
  /** Geradores e tabelas próprias (0.6.27). */
  tables: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.tablesList, worldId),
    create: (input) => ipcRenderer.invoke(CHANNELS.tablesCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.tablesUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.tablesRemove, id),
    duplicate: (id, name) => ipcRenderer.invoke(CHANNELS.tablesDuplicate, id, name),
    roll: (id) => ipcRenderer.invoke(CHANNELS.tablesRoll, id),
  },
  /** Mesa de RPG (0.6.46): combate, notas e fichas rápidas do mestre. */
  mesa: {
    combat: (worldId) => ipcRenderer.invoke(CHANNELS.mesaCombatGet, worldId),
    addCombatant: (worldId, input) => ipcRenderer.invoke(CHANNELS.mesaCombatAdd, worldId, input),
    addCombatantFromCard: (worldId, cardId) => ipcRenderer.invoke(CHANNELS.mesaCombatAddFromCard, worldId, cardId),
    updateCombatant: (id, patch) => ipcRenderer.invoke(CHANNELS.mesaCombatUpdate, id, patch),
    combatantHp: (id, delta) => ipcRenderer.invoke(CHANNELS.mesaCombatHp, id, delta),
    removeCombatant: (id) => ipcRenderer.invoke(CHANNELS.mesaCombatRemove, id),
    clearCombat: (worldId) => ipcRenderer.invoke(CHANNELS.mesaCombatClear, worldId),
    nextTurn: (worldId) => ipcRenderer.invoke(CHANNELS.mesaCombatNextTurn, worldId),
    rollInitiative: (worldId, combatantId) => ipcRenderer.invoke(CHANNELS.mesaCombatRollInitiative, worldId, combatantId),
    notes: (worldId) => ipcRenderer.invoke(CHANNELS.mesaNotesGet, worldId),
    saveNotes: (worldId, text) => ipcRenderer.invoke(CHANNELS.mesaNotesSave, worldId, text),
    monsters: (worldId) => ipcRenderer.invoke(CHANNELS.mesaMonstersList, worldId),
    createMonster: (worldId, input) => ipcRenderer.invoke(CHANNELS.mesaMonstersCreate, worldId, input),
    updateMonster: (id, patch) => ipcRenderer.invoke(CHANNELS.mesaMonstersUpdate, id, patch),
    removeMonster: (id) => ipcRenderer.invoke(CHANNELS.mesaMonstersRemove, id),
    sendMonsterToCombat: (id) => ipcRenderer.invoke(CHANNELS.mesaMonstersSendToCombat, id),
  },
  /** Quadros livres dos cards (0.6.52). */
  cardBoards: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.cardBoardsList, worldId),
    create: (worldId, name) => ipcRenderer.invoke(CHANNELS.cardBoardsCreate, worldId, name),
    rename: (boardId, name) => ipcRenderer.invoke(CHANNELS.cardBoardsRename, boardId, name),
    remove: (boardId) => ipcRenderer.invoke(CHANNELS.cardBoardsRemove, boardId),
    createColumn: (boardId, name) => ipcRenderer.invoke(CHANNELS.cardBoardsColumnCreate, boardId, name),
    renameColumn: (columnId, name) => ipcRenderer.invoke(CHANNELS.cardBoardsColumnRename, columnId, name),
    removeColumn: (columnId) => ipcRenderer.invoke(CHANNELS.cardBoardsColumnRemove, columnId),
    moveColumn: (columnId, direction) => ipcRenderer.invoke(CHANNELS.cardBoardsColumnMove, columnId, direction),
    moveCard: (boardId, cardId, columnId) => ipcRenderer.invoke(CHANNELS.cardBoardsMoveCard, boardId, cardId, columnId),
  },
  /** Blocos da caixa de informações da Wiki (0.6.29). */
  wikiBlocks: {
    list: (cardId) => ipcRenderer.invoke(CHANNELS.wikiBlocksList, cardId),
    create: (input) => ipcRenderer.invoke(CHANNELS.wikiBlocksCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.wikiBlocksUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.wikiBlocksRemove, id),
    reorder: (cardId, orderedIds) => ipcRenderer.invoke(CHANNELS.wikiBlocksReorder, cardId, orderedIds),
  },
  /** Grafo de relações (0.6.30). */
  graph: {
    world: (worldId) => ipcRenderer.invoke(CHANNELS.graphWorld, worldId),
  },
  /** Estatísticas do mundo (0.6.38). */
  statistics: {
    world: (worldId) => ipcRenderer.invoke(CHANNELS.statisticsWorld, worldId),
  },
  /** Revisão do mundo (0.6.39). */
  review: {
    contradictions: (worldId) => ipcRenderer.invoke(CHANNELS.reviewContradictions, worldId),
    dismiss: (worldId, key) => ipcRenderer.invoke(CHANNELS.reviewDismiss, worldId, key),
    restore: (worldId, key) => ipcRenderer.invoke(CHANNELS.reviewRestore, worldId, key),
    family: (worldId) => ipcRenderer.invoke(CHANNELS.reviewFamily, worldId),
  },
  /** Língua inventada (0.6.39). */
  language: {
    words: (worldId, cardId) => ipcRenderer.invoke(CHANNELS.languageWords, worldId, cardId),
    createWord: (input) => ipcRenderer.invoke(CHANNELS.languageWordCreate, input),
    updateWord: (id, patch) => ipcRenderer.invoke(CHANNELS.languageWordUpdate, id, patch),
    removeWord: (id) => ipcRenderer.invoke(CHANNELS.languageWordRemove, id),
    letters: (worldId, cardId) => ipcRenderer.invoke(CHANNELS.languageLetters, worldId, cardId),
    setLetter: (input) => ipcRenderer.invoke(CHANNELS.languageLetterSet, input),
    removeLetter: (id) => ipcRenderer.invoke(CHANNELS.languageLetterRemove, id),
  },
  backup: {
    now: () => ipcRenderer.invoke(CHANNELS.backupNow),
    exportZip: (destPath) => ipcRenderer.invoke(CHANNELS.backupExport, destPath),
    importZip: (zipPath) => ipcRenderer.invoke(CHANNELS.backupImport, zipPath),
    verify: (zipPath) => ipcRenderer.invoke(CHANNELS.backupVerify, zipPath),
    reminder: () => ipcRenderer.invoke(CHANNELS.backupReminder),
    exportDialog: () => ipcRenderer.invoke(CHANNELS.backupExportDialog),
    exportWorldDialog: (worldId) => ipcRenderer.invoke(CHANNELS.backupExportWorldDialog, worldId),
    exportPlayerWorldDialog: (worldId) => ipcRenderer.invoke(CHANNELS.backupExportPlayerWorldDialog, worldId),
  },
  markdown: {
    exportDialog: (worldId) => ipcRenderer.invoke(CHANNELS.markdownExportDialog, worldId),
    importFilesDialog: (worldId, duplicate) =>
      ipcRenderer.invoke(CHANNELS.markdownImportFilesDialog, worldId, duplicate),
    importFolderDialog: (worldId, duplicate) =>
      ipcRenderer.invoke(CHANNELS.markdownImportFolderDialog, worldId, duplicate),
  },
  maps: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.mapsList, worldId),
    create: (input) => ipcRenderer.invoke(CHANNELS.mapsCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.mapsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.mapsRemove, id),
    pins: (mapId) => ipcRenderer.invoke(CHANNELS.pinsList, mapId),
    addPin: (input) => ipcRenderer.invoke(CHANNELS.pinsAdd, input),
    movePin: (id, x, y) => ipcRenderer.invoke(CHANNELS.pinsMove, id, x, y),
    removePin: (id) => ipcRenderer.invoke(CHANNELS.pinsRemove, id),
    setPinTarget: (pinId, targetMapId) => ipcRenderer.invoke(CHANNELS.pinsSetTarget, pinId, targetMapId),
    regions: (mapId) => ipcRenderer.invoke(CHANNELS.regionsList, mapId),
    createRegion: (input) => ipcRenderer.invoke(CHANNELS.regionsCreate, input),
    removeRegion: (id) => ipcRenderer.invoke(CHANNELS.regionsRemove, id),
    updateRegion: (id, patch) => ipcRenderer.invoke(CHANNELS.regionsUpdate, id, patch),
    fog: (mapId) => ipcRenderer.invoke(CHANNELS.fogGet, mapId),
    saveFog: (fog) => ipcRenderer.invoke(CHANNELS.fogSave, fog),
    scale: (mapId) => ipcRenderer.invoke(CHANNELS.scaleGet, mapId),
    saveScale: (scale) => ipcRenderer.invoke(CHANNELS.scaleSave, scale),
    stamps: (mapId) => ipcRenderer.invoke(CHANNELS.stampsList, mapId),
    addStamp: (input) => ipcRenderer.invoke(CHANNELS.stampsAdd, input),
    updateStamp: (id, patch) => ipcRenderer.invoke(CHANNELS.stampsUpdate, id, patch),
    removeStamp: (id) => ipcRenderer.invoke(CHANNELS.stampsRemove, id),
    restoreStamp: (stamp) => ipcRenderer.invoke(CHANNELS.stampsRestore, stamp),
    terrainGrid: (mapId) => ipcRenderer.invoke(CHANNELS.terrainGridGet, mapId),
    saveTerrainGrid: (input) => ipcRenderer.invoke(CHANNELS.terrainGridSave, input),
    paths: (mapId) => ipcRenderer.invoke(CHANNELS.pathsList, mapId),
    addPath: (input) => ipcRenderer.invoke(CHANNELS.pathsAdd, input),
    removePath: (id) => ipcRenderer.invoke(CHANNELS.pathsRemove, id),
    restorePath: (path) => ipcRenderer.invoke(CHANNELS.pathsRestore, path),
  },
  boards: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.boardsList, worldId),
    ensure: (worldId) => ipcRenderer.invoke(CHANNELS.boardsEnsure, worldId),
    create: (input) => ipcRenderer.invoke(CHANNELS.boardsCreate, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.boardsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.boardsRemove, id),
    nodes: (boardId) => ipcRenderer.invoke(CHANNELS.boardNodesList, boardId),
    addNode: (input) => ipcRenderer.invoke(CHANNELS.boardNodesAdd, input),
    addBlankNode: (input) => ipcRenderer.invoke(CHANNELS.boardNodesAddBlank, input),
    addImageNode: (input) => ipcRenderer.invoke(CHANNELS.boardNodesAddImage, input),
    setTextNode: (id, text) => ipcRenderer.invoke(CHANNELS.boardNodesSetText, id, text),
    setImageNode: (id, mediaId) => ipcRenderer.invoke(CHANNELS.boardNodesSetImage, id, mediaId),
    restoreNode: (node) => ipcRenderer.invoke(CHANNELS.boardNodesRestore, node),
    moveNode: (id, x, y) => ipcRenderer.invoke(CHANNELS.boardNodesMove, id, x, y),
    resizeNode: (id, width, height) => ipcRenderer.invoke(CHANNELS.boardNodesResize, id, width, height),
    removeNode: (id) => ipcRenderer.invoke(CHANNELS.boardNodesRemove, id),
    edges: (boardId) => ipcRenderer.invoke(CHANNELS.boardEdgesList, boardId),
    addEdge: (input) => ipcRenderer.invoke(CHANNELS.boardEdgesAdd, input),
    removeEdge: (id) => ipcRenderer.invoke(CHANNELS.boardEdgesRemove, id),
    setEdgeLabel: (id, label) => ipcRenderer.invoke(CHANNELS.boardEdgesSetLabel, id, label),
    nodeEdges: (boardId) => ipcRenderer.invoke(CHANNELS.boardNodeEdgesList, boardId),
    addNodeEdge: (input) => ipcRenderer.invoke(CHANNELS.boardNodeEdgesAdd, input),
    removeNodeEdge: (id) => ipcRenderer.invoke(CHANNELS.boardNodeEdgesRemove, id),
    setNodeEdgeLabel: (id, label) => ipcRenderer.invoke(CHANNELS.boardNodeEdgesSetLabel, id, label),
  },
  calendar: {
    get: (worldId) => ipcRenderer.invoke(CHANNELS.calendarGet, worldId),
    save: (worldId, calendar) => ipcRenderer.invoke(CHANNELS.calendarSave, worldId, calendar),
  },
  timeline: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.timelineList, worldId),
    create: (worldId, input) => ipcRenderer.invoke(CHANNELS.timelineCreate, worldId, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.timelineUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.timelineRemove, id),
    birthdays: (worldId) => ipcRenderer.invoke(CHANNELS.timelineBirthdays, worldId),
  },
  quests: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.questsList, worldId),
    create: (worldId, input) => ipcRenderer.invoke(CHANNELS.questsCreate, worldId, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.questsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.questsRemove, id),
    cards: (questId) => ipcRenderer.invoke(CHANNELS.questCardsList, questId),
    addCard: (questId, cardId) => ipcRenderer.invoke(CHANNELS.questCardsAdd, questId, cardId),
    removeCard: (questId, cardId) => ipcRenderer.invoke(CHANNELS.questCardsRemove, questId, cardId),
  },
  sessions: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.sessionsList, worldId),
    create: (worldId, input) => ipcRenderer.invoke(CHANNELS.sessionsCreate, worldId, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.sessionsUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.sessionsRemove, id),
  },
  books: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.booksList, worldId),
    create: (worldId, input) => ipcRenderer.invoke(CHANNELS.booksCreate, worldId, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.booksUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.booksRemove, id),
    chapters: (bookId) => ipcRenderer.invoke(CHANNELS.chaptersList, bookId),
    addChapter: (bookId, input) => ipcRenderer.invoke(CHANNELS.chaptersCreate, bookId, input),
    updateChapter: (id, patch) => ipcRenderer.invoke(CHANNELS.chaptersUpdate, id, patch),
    removeChapter: (id) => ipcRenderer.invoke(CHANNELS.chaptersRemove, id),
    updateChapterSync: (id, patch) => ipcRenderer.sendSync(CHANNELS.chaptersUpdateSync, id, patch) as boolean,
    revisions: (chapterId) => ipcRenderer.invoke(CHANNELS.revisionsList, chapterId),
    restoreRevision: (revisionId) => ipcRenderer.invoke(CHANNELS.revisionsRestore, revisionId),
    removeRevision: (revisionId) => ipcRenderer.invoke(CHANNELS.revisionsRemove, revisionId),
    chapterImages: (bookId) => ipcRenderer.invoke(CHANNELS.chapterImagesList, bookId),
    addChapterImage: (chapterId, input) => ipcRenderer.invoke(CHANNELS.chapterImagesAdd, chapterId, input),
    updateChapterImage: (id, patch) => ipcRenderer.invoke(CHANNELS.chapterImagesUpdate, id, patch),
    removeChapterImage: (id) => ipcRenderer.invoke(CHANNELS.chapterImagesRemove, id),
  },
  sheets: {
    get: (cardId) => ipcRenderer.invoke(CHANNELS.sheetsGet, cardId),
    save: (cardId, cells) => ipcRenderer.invoke(CHANNELS.sheetsSave, cardId, cells),
  },
  fichas: {
    list: (worldId) => ipcRenderer.invoke(CHANNELS.fichasList, worldId),
    get: (id) => ipcRenderer.invoke(CHANNELS.fichasGet, id),
    create: (worldId, input) => ipcRenderer.invoke(CHANNELS.fichasCreate, worldId, input),
    update: (id, patch) => ipcRenderer.invoke(CHANNELS.fichasUpdate, id, patch),
    remove: (id) => ipcRenderer.invoke(CHANNELS.fichasRemove, id),
    importXlsx: (worldId, input) => ipcRenderer.invoke(CHANNELS.fichasImportXlsx, worldId, input),
    exportXlsx: (id) => ipcRenderer.invoke(CHANNELS.fichasExportXlsx, id),
    importPdf: (worldId, input) => ipcRenderer.invoke(CHANNELS.fichasImportPdf, worldId, input),
    pdfFields: (id) => ipcRenderer.invoke(CHANNELS.fichasPdfFields, id),
    fillPdf: (id, values) => ipcRenderer.invoke(CHANNELS.fichasFillPdf, id, values),
    copy: (sourceId, input) => ipcRenderer.invoke(CHANNELS.fichasCopy, sourceId, input),
  },
  /** Exportações de leitura (Fase 4, 0.5.0). */
  exports: {
    bookPdf: (bookId) => ipcRenderer.invoke(CHANNELS.booksExportPdf, bookId),
    bookEpub: (bookId) => ipcRenderer.invoke(CHANNELS.booksExportEpub, bookId),
    bookCoverPdf: (bookId) => ipcRenderer.invoke(CHANNELS.booksExportCoverPdf, bookId),
    bookCoverPng: (bookId, png) => ipcRenderer.invoke(CHANNELS.booksExportCoverPng, bookId, png),
    bookBarcodePng: (bookId, png) => ipcRenderer.invoke(CHANNELS.booksExportBarcodePng, bookId, png),
    wikiPdf: (worldId) => ipcRenderer.invoke(CHANNELS.wikiExportPdf, worldId),
  },
  /** Pasta de dados (Fase 4, 0.5.0). */
  dataDir: {
    get: () => ipcRenderer.invoke(CHANNELS.dataDirGet),
    choose: () => ipcRenderer.invoke(CHANNELS.dataDirChoose),
    reset: () => ipcRenderer.invoke(CHANNELS.dataDirReset),
  },
  /** Metas diárias (0.6.1). */
  dailyGoals: {
    today: () => ipcRenderer.invoke(CHANNELS.dailyGoalsToday),
  },
  /** Rádio (0.6.1; playlists em lista na 0.6.2). */
  radio: {
    state: () => ipcRenderer.invoke(CHANNELS.radioState),
    pickFiles: () => ipcRenderer.invoke(CHANNELS.radioPickFiles),
    removeTrack: (id) => ipcRenderer.invoke(CHANNELS.radioRemoveTrack, id),
    checkTrack: (id) => ipcRenderer.invoke(CHANNELS.radioCheckTrack, id),
    addYoutube: (url) => ipcRenderer.invoke(CHANNELS.radioAddYoutube, url),
    removeYoutube: (id) => ipcRenderer.invoke(CHANNELS.radioRemoveYoutube, id),
    renameYoutube: (id, name) => ipcRenderer.invoke(CHANNELS.radioRenameYoutube, id, name),
    fetchYoutubeTitle: (url) => ipcRenderer.invoke(CHANNELS.radioFetchYoutubeTitle, url),
    setVolume: (volume) => ipcRenderer.invoke(CHANNELS.radioSetVolume, volume),
    setLastPlayed: (source, trackId) => ipcRenderer.invoke(CHANNELS.radioSetLastPlayed, source, trackId),
    setPlaybackPrefs: (prefs) => ipcRenderer.invoke(CHANNELS.radioSetPlaybackPrefs, prefs),
    fetchYoutubeVideoTitles: (videoIds) => ipcRenderer.invoke(CHANNELS.radioFetchYoutubeVideoTitles, videoIds),
  },
  /** Configurações do app (0.6.1). */
  appSettings: {
    get: (key) => ipcRenderer.invoke(CHANNELS.appSettingsGet, key),
    set: (key, value) => ipcRenderer.invoke(CHANNELS.appSettingsSet, key, value),
  },
  /** Atualização do app (0.6.13). */
  updates: {
    state: () => ipcRenderer.invoke(CHANNELS.updateState),
    check: () => ipcRenderer.invoke(CHANNELS.updateCheck),
    download: () => ipcRenderer.invoke(CHANNELS.updateDownload),
    install: () => ipcRenderer.invoke(CHANNELS.updateInstall),
    onChanged: (listener) => {
      const handler = (_event: unknown, state: Parameters<typeof listener>[0]) => listener(state)
      ipcRenderer.on(CHANNELS.updateChanged, handler)
      return () => ipcRenderer.removeListener(CHANNELS.updateChanged, handler)
    },
  },
}

contextBridge.exposeInMainWorld('atlas', api)

declare global {
  interface Window {
    atlas: AtlasApi
  }
}

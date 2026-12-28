/**
 * Contrato IPC tipado entre main, preload e renderer.
 * Os handlers do main devolvem `IpcResult<T>`; o preload repassa; o renderer
 * usa `safeApi` (toast + estado de erro) e nunca deixa uma falha silenciosa
 * virar tela vazia (revisão, item 5).
 */
import type { Board, BoardEdge, BoardNode, BoardNodeEdge, Book, BookCatalog, BookDesign, Card, CardSummary, ChapterImage, CardBirthday, CardFilters, CardPatch, CardSheet, CardType, CardTypeInput, CardVersion, Chapter, ChapterRevision, CharacterSheet, CharacterSheetInput, CustomBoardsData, DailyGoalToday, CombatState, DiceRoll, DiceSelectionEntry, GmNotes, QuickMonster, RollTable, RollTableResult, Folder, FolderInput, IpcResult, MapPath, MapPin, MapStamp, MediaItem, PdfFormField, Quest, QuestStatus, RadioRepeatMode, RadioState, RadioTrack, Session, TagMeta, TerrainGridData, TimelineEvent, TimelineEventInput, WikiBlock, WikiBlockInput, WikiBlockPatch, World, WorldGraph, WorldStatistics, Contradiction, FamilyTree, LanguageLetter, LanguageWord, MapFog, MapRegion, MapScale, WorldCalendar, WorldDocument, WorldHomeData, WorldMap, WorldStats, YouTubePlaylist, TrashItem } from './types'
import type { BackupReminderState, SaveImportSummary } from './services/backup'
import type { MarkdownDuplicateMode, MarkdownExportSummary, MarkdownImportSummary } from './services/markdown'
import type { UpdateState } from './services/updater'
import type { XlsxImportWarning } from './services/excelSheet'

export const CHANNELS = {
  worldsList: 'atlas:worlds:list',
  worldsCreate: 'atlas:worlds:create',
  worldsGet: 'atlas:worlds:get',
  worldsStats: 'atlas:worlds:stats',
  /** Home do mundo: estatísticas + resumos dos mapas, numa só chamada (0.6.0). */
  worldsHome: 'atlas:worlds:home',
  worldsUpdate: 'atlas:worlds:update',
  worldsRemove: 'atlas:worlds:remove',
  cardTypesList: 'atlas:card-types:list',
  cardTypesCreate: 'atlas:card-types:create',
  cardTypesUpdate: 'atlas:card-types:update',
  cardTypesRemove: 'atlas:card-types:remove',
  foldersList: 'atlas:folders:list',
  foldersCreate: 'atlas:folders:create',
  foldersUpdate: 'atlas:folders:update',
  foldersRemove: 'atlas:folders:remove',
  foldersMove: 'atlas:folders:move',
  cardsList: 'atlas:cards:list',
  /** Um card completo, com texto — só ao abrir (1.0.18, item 19). */
  cardsGet: 'atlas:cards:get',
  cardsCreate: 'atlas:cards:create',
  cardsUpdate: 'atlas:cards:update',
  cardsRemove: 'atlas:cards:remove',
  cardsRestore: 'atlas:cards:restore',
  /** Renomear propagando menções/textos (1.0.32): prévia, aplicar, desfazer. */
  cardsRenamePreview: 'atlas:cards:rename-preview',
  cardsRename: 'atlas:cards:rename',
  cardsRenameUndo: 'atlas:cards:rename-undo',
  /** Lixeira do mundo (1.0.25): só do mestre, recusada no jogador. */
  trashList: 'atlas:trash:list',
  trashRestore: 'atlas:trash:restore',
  trashRemove: 'atlas:trash:remove',
  trashEmpty: 'atlas:trash:empty',
  cardsSearch: 'atlas:cards:search',
  /** Reconstrói o índice de busca do zero (0.6.1). */
  searchRebuild: 'atlas:search:rebuild',
  cardsMentions: 'atlas:cards:mentions',
  cardsBacklinks: 'atlas:cards:backlinks',
  cardsTags: 'atlas:cards:tags',
  tagsMetaList: 'atlas:tags:meta-list',
  tagsMetaSet: 'atlas:tags:meta-set',
  tagsCreate: 'atlas:tags:create',
  mapsList: 'atlas:maps:list',
  mapsCreate: 'atlas:maps:create',
  mapsUpdate: 'atlas:maps:update',
  mapsRemove: 'atlas:maps:remove',
  pinsList: 'atlas:maps:pins-list',
  pinsAdd: 'atlas:maps:pins-add',
  pinsMove: 'atlas:maps:pins-move',
  pinsRemove: 'atlas:maps:pins-remove',
  /** Mapa aninhado, regiões e névoa (0.6.39). */
  pinsSetTarget: 'atlas:maps:pins-set-target',
  regionsList: 'atlas:maps:regions-list',
  regionsCreate: 'atlas:maps:regions-create',
  regionsUpdate: 'atlas:maps:regions-update',
  regionsRemove: 'atlas:maps:regions-remove',
  fogGet: 'atlas:maps:fog-get',
  fogSave: 'atlas:maps:fog-save',
  /** Escala customizável, régua e tempo de viagem (0.6.47). */
  scaleGet: 'atlas:maps:scale-get',
  scaleSave: 'atlas:maps:scale-save',
  stampsList: 'atlas:maps:stamps-list',
  stampsAdd: 'atlas:maps:stamps-add',
  stampsUpdate: 'atlas:maps:stamps-update',
  stampsRemove: 'atlas:maps:stamps-remove',
  /** Reinsere um carimbo com o mesmo id (Ctrl+Z de uma exclusão, 0.6.20). */
  stampsRestore: 'atlas:maps:stamps-restore',
  terrainGridGet: 'atlas:maps:terrain-grid-get',
  terrainGridSave: 'atlas:maps:terrain-grid-save',
  pathsList: 'atlas:maps:paths-list',
  pathsAdd: 'atlas:maps:paths-add',
  pathsRemove: 'atlas:maps:paths-remove',
  /** Reinsere um caminho com o mesmo id (Ctrl+Z de uma exclusão). */
  pathsRestore: 'atlas:maps:paths-restore',
  boardsList: 'atlas:boards:list',
  boardsEnsure: 'atlas:boards:ensure',
  boardsCreate: 'atlas:boards:create',
  boardsUpdate: 'atlas:boards:update',
  boardsRemove: 'atlas:boards:remove',
  boardNodesList: 'atlas:boards:nodes-list',
  boardNodesAdd: 'atlas:boards:nodes-add',
  boardNodesAddBlank: 'atlas:boards:nodes-add-blank',
  boardNodesAddImage: 'atlas:boards:nodes-add-image',
  boardNodesSetText: 'atlas:boards:nodes-set-text',
  boardNodesSetImage: 'atlas:boards:nodes-set-image',
  boardNodesRestore: 'atlas:boards:nodes-restore',
  boardNodesMove: 'atlas:boards:nodes-move',
  boardNodesResize: 'atlas:boards:nodes-resize',
  boardNodesRemove: 'atlas:boards:nodes-remove',
  boardEdgesList: 'atlas:boards:edges-list',
  boardEdgesAdd: 'atlas:boards:edges-add',
  boardEdgesRemove: 'atlas:boards:edges-remove',
  boardEdgesSetLabel: 'atlas:boards:edges-set-label',
  boardNodeEdgesList: 'atlas:boards:node-edges-list',
  boardNodeEdgesAdd: 'atlas:boards:node-edges-add',
  boardNodeEdgesRemove: 'atlas:boards:node-edges-remove',
  boardNodeEdgesSetLabel: 'atlas:boards:node-edges-set-label',
  calendarGet: 'atlas:calendar:get',
  calendarSave: 'atlas:calendar:save',
  timelineList: 'atlas:timeline:list',
  timelineCreate: 'atlas:timeline:create',
  timelineUpdate: 'atlas:timeline:update',
  timelineRemove: 'atlas:timeline:remove',
  /** Aniversários dos cards do mundo (0.4.4). */
  timelineBirthdays: 'atlas:timeline:birthdays',
  questsList: 'atlas:quests:list',
  questsCreate: 'atlas:quests:create',
  questsUpdate: 'atlas:quests:update',
  questsRemove: 'atlas:quests:remove',
  questCardsList: 'atlas:quests:cards-list',
  questCardsAdd: 'atlas:quests:cards-add',
  questCardsRemove: 'atlas:quests:cards-remove',
  sessionsList: 'atlas:sessions:list',
  sessionsCreate: 'atlas:sessions:create',
  sessionsUpdate: 'atlas:sessions:update',
  sessionsRemove: 'atlas:sessions:remove',
  booksList: 'atlas:books:list',
  booksCreate: 'atlas:books:create',
  booksUpdate: 'atlas:books:update',
  booksRemove: 'atlas:books:remove',
  chaptersList: 'atlas:books:chapters-list',
  chaptersCreate: 'atlas:books:chapters-create',
  chaptersUpdate: 'atlas:books:chapters-update',
  chaptersRemove: 'atlas:books:chapters-remove',
  revisionsList: 'atlas:books:revisions-list',
  revisionsRestore: 'atlas:books:revisions-restore',
  /** Apaga UMA revisão (0.4.1). */
  revisionsRemove: 'atlas:books:revisions-remove',
  /** Imagens livres nos capítulos do livro diagramado (0.6.17). */
  chapterImagesList: 'atlas:books:chapter-images-list',
  chapterImagesAdd: 'atlas:books:chapter-images-add',
  chapterImagesUpdate: 'atlas:books:chapter-images-update',
  chapterImagesRemove: 'atlas:books:chapter-images-remove',
  /** Histórico de versões dos cards (0.6.1). */
  cardVersionsList: 'atlas:cards:versions-list',
  cardVersionsRestore: 'atlas:cards:versions-restore',
  cardVersionsRemove: 'atlas:cards:versions-remove',
  /** Canal síncrono (sendSync) para o flush do autosave do capítulo no beforeunload. */
  chaptersUpdateSync: 'atlas:books:chapters-update-sync',
  sheetsGet: 'atlas:sheets:get',
  sheetsSave: 'atlas:sheets:save',
  /** Fichas de personagem (0.4.1): simples, planilha e PDF importado. */
  fichasList: 'atlas:fichas:list',
  fichasGet: 'atlas:fichas:get',
  fichasCreate: 'atlas:fichas:create',
  fichasUpdate: 'atlas:fichas:update',
  fichasRemove: 'atlas:fichas:remove',
  fichasImportXlsx: 'atlas:fichas:import-xlsx',
  fichasExportXlsx: 'atlas:fichas:export-xlsx',
  fichasImportPdf: 'atlas:fichas:import-pdf',
  fichasPdfFields: 'atlas:fichas:pdf-fields',
  fichasFillPdf: 'atlas:fichas:fill-pdf',
  fichasCopy: 'atlas:fichas:copy',
  backupNow: 'atlas:backup:now',
  backupExport: 'atlas:backup:export',
  backupImport: 'atlas:backup:import',
  backupVerify: 'atlas:backup:verify',
  /** Lembrete de backup antigo da abertura (0.6.16), lido antes do backup automático. */
  backupReminder: 'atlas:backup:reminder',
  /** Abre o diálogo "Salvar como" e exporta o save completo (todos os mundos). */
  backupExportDialog: 'atlas:backup:export-dialog',
  /** Abre o diálogo "Salvar como" e exporta o save de UM mundo. */
  backupExportWorldDialog: 'atlas:backup:export-world-dialog',
  /** Exporta a cópia do jogador de UM mundo, sem segredos (0.6.28). */
  backupExportPlayerWorldDialog: 'atlas:backup:export-player-world-dialog',
  /** Exporta os cards de UM mundo como Markdown num .zip (0.6.36). */
  markdownExportDialog: 'atlas:markdown:export-dialog',
  /** Importa notas Markdown de arquivos .md/.zip escolhidos (0.6.36). */
  markdownImportFilesDialog: 'atlas:markdown:import-files-dialog',
  /** Importa notas Markdown de uma pasta inteira (0.6.36). */
  markdownImportFolderDialog: 'atlas:markdown:import-folder-dialog',
  /** Liga/desliga o modo jogador num mundo (0.6.28); null desliga. */
  playerModeSet: 'atlas:player-mode:set',
  mediaGet: 'atlas:media:get',
  mediaList: 'atlas:media:list',
  mediaStore: 'atlas:media:store',
  /** Guarda imagem gerada no app (recorte/desenho de símbolo, 0.6.42). */
  mediaStoreBytes: 'atlas:media:store-bytes',
  mediaImportUrl: 'atlas:media:import-url',
  mediaRemove: 'atlas:media:remove',
  mediaMove: 'atlas:media:move',
  /** Renomeia uma mídia da biblioteca (0.4.2): só o nome exibido. */
  mediaRename: 'atlas:media:rename',
  /** Documentos do mundo para consultar (0.6.21): PDF, Word, texto e imagens. */
  documentsList: 'atlas:documents:list',
  documentsAdd: 'atlas:documents:add',
  /** Seletor nativo de arquivos (vários de uma vez) para adicionar documentos. */
  documentsPick: 'atlas:documents:pick',
  documentsRename: 'atlas:documents:rename',
  documentsRemove: 'atlas:documents:remove',
  /** Texto extraído de um documento de texto/Word, para consultar na tela. */
  documentsText: 'atlas:documents:text',
  /** Abre o arquivo original no programa do sistema. */
  documentsOpenExternal: 'atlas:documents:open-external',
  /** Sistema de dados (0.6.24): jogar (sorteia e grava no histórico), histórico e limpar. */
  diceRoll: 'atlas:dice:roll',
  diceHistory: 'atlas:dice:history',
  diceClearHistory: 'atlas:dice:clear-history',
  /** Geradores e tabelas próprias (0.6.27): tabelas do mundo e rolagem nelas. */
  tablesList: 'atlas:tables:list',
  tablesCreate: 'atlas:tables:create',
  tablesUpdate: 'atlas:tables:update',
  tablesRemove: 'atlas:tables:remove',
  tablesDuplicate: 'atlas:tables:duplicate',
  tablesRoll: 'atlas:tables:roll',
  /** Mesa de RPG (0.6.46): combate/iniciativa, notas e fichas rápidas — do mestre. */
  mesaCombatGet: 'atlas:mesa:combat-get',
  mesaCombatAdd: 'atlas:mesa:combat-add',
  mesaCombatAddFromCard: 'atlas:mesa:combat-add-from-card',
  mesaCombatUpdate: 'atlas:mesa:combat-update',
  mesaCombatHp: 'atlas:mesa:combat-hp',
  mesaCombatRemove: 'atlas:mesa:combat-remove',
  mesaCombatClear: 'atlas:mesa:combat-clear',
  mesaCombatNextTurn: 'atlas:mesa:combat-next-turn',
  mesaCombatRollInitiative: 'atlas:mesa:combat-roll-initiative',
  mesaNotesGet: 'atlas:mesa:notes-get',
  mesaNotesSave: 'atlas:mesa:notes-save',
  mesaMonstersList: 'atlas:mesa:monsters-list',
  mesaMonstersCreate: 'atlas:mesa:monsters-create',
  mesaMonstersUpdate: 'atlas:mesa:monsters-update',
  mesaMonstersRemove: 'atlas:mesa:monsters-remove',
  mesaMonstersSendToCombat: 'atlas:mesa:monsters-send-to-combat',
  /** Quadros livres dos cards (0.6.52): quadros e colunas da pessoa. */
  cardBoardsList: 'atlas:card-boards:list',
  cardBoardsCreate: 'atlas:card-boards:create',
  cardBoardsRename: 'atlas:card-boards:rename',
  cardBoardsRemove: 'atlas:card-boards:remove',
  cardBoardsColumnCreate: 'atlas:card-boards:column-create',
  cardBoardsColumnRename: 'atlas:card-boards:column-rename',
  cardBoardsColumnRemove: 'atlas:card-boards:column-remove',
  cardBoardsColumnMove: 'atlas:card-boards:column-move',
  cardBoardsMoveCard: 'atlas:card-boards:move-card',
  /** Blocos da caixa de informações da Wiki (0.6.29). */
  wikiBlocksList: 'atlas:wiki-blocks:list',
  wikiBlocksCreate: 'atlas:wiki-blocks:create',
  wikiBlocksUpdate: 'atlas:wiki-blocks:update',
  wikiBlocksRemove: 'atlas:wiki-blocks:remove',
  wikiBlocksReorder: 'atlas:wiki-blocks:reorder',
  /** Grafo de relações do mundo (0.6.30): nós e ligações reais. */
  graphWorld: 'atlas:graph:world',
  /** Estatísticas do mundo (0.6.38): totais, destaques e atividade. */
  statisticsWorld: 'atlas:statistics:world',
  /** Revisão do mundo (0.6.39): contradições e árvore de família. */
  reviewContradictions: 'atlas:review:contradictions',
  reviewDismiss: 'atlas:review:dismiss',
  reviewRestore: 'atlas:review:restore',
  reviewFamily: 'atlas:review:family',
  /** Língua inventada (0.6.39): dicionário e alfabeto. */
  languageWords: 'atlas:language:words',
  languageWordCreate: 'atlas:language:word-create',
  languageWordUpdate: 'atlas:language:word-update',
  languageWordRemove: 'atlas:language:word-remove',
  languageLetters: 'atlas:language:letters',
  languageLetterSet: 'atlas:language:letter-set',
  languageLetterRemove: 'atlas:language:letter-remove',
  /** Canal síncrono (sendSync) para o flush do autosave no beforeunload. */
  cardsUpdateSync: 'atlas:cards:update-sync',
  /** Exportações de leitura (Fase 4, 0.5.0): livro em PDF/EPUB e wiki em PDF. */
  booksExportPdf: 'atlas:books:export-pdf',
  booksExportEpub: 'atlas:books:export-epub',
  /** Capa aberta para a gráfica (0.6.17): PDF com sangria/marcas e PNG. */
  booksExportCoverPdf: 'atlas:books:export-cover-pdf',
  booksExportCoverPng: 'atlas:books:export-cover-png',
  booksExportBarcodePng: 'atlas:books:export-barcode-png',
  wikiExportPdf: 'atlas:wiki:export-pdf',
  /** Pasta de dados (Fase 4, 0.5.0). */
  dataDirGet: 'atlas:data-dir:get',
  dataDirChoose: 'atlas:data-dir:choose',
  dataDirReset: 'atlas:data-dir:reset',
  /** Versão do app (0.6.0, tela Sobre). */
  appVersion: 'atlas:app:version',
  /** Abrir link do YouTube no navegador (botão "Assistir no YouTube", 0.6.3). */
  appOpenExternal: 'atlas:app:open-external',
  /** Metas diárias (0.6.1): a meta de hoje, com progresso e histórico. */
  dailyGoalsToday: 'atlas:daily-goals:today',
  /** Rádio (0.6.1): músicas do PC e playlist do YouTube. */
  radioState: 'atlas:radio:state',
  radioPickFiles: 'atlas:radio:pick-files',
  radioRemoveTrack: 'atlas:radio:remove-track',
  radioCheckTrack: 'atlas:radio:check-track',
  /** Rádio (0.6.2): lista de playlists do YouTube (antes era uma só). */
  radioAddYoutube: 'atlas:radio:add-youtube',
  radioRemoveYoutube: 'atlas:radio:remove-youtube',
  radioRenameYoutube: 'atlas:radio:rename-youtube',
  radioFetchYoutubeTitle: 'atlas:radio:fetch-youtube-title',
  radioSetVolume: 'atlas:radio:set-volume',
  radioSetLastPlayed: 'atlas:radio:set-last-played',
  /** Rádio (0.6.12): aleatório/repetir guardados e títulos dos vídeos da playlist (oEmbed com cache). */
  radioSetPlaybackPrefs: 'atlas:radio:set-playback-prefs',
  radioFetchYoutubeVideoTitles: 'atlas:radio:fetch-youtube-video-titles',
  /** Configurações do app (0.6.1): chave/valor na tabela `meta`. */
  appSettingsGet: 'atlas:app-settings:get',
  appSettingsSet: 'atlas:app-settings:set',
  /** Atualização do app (0.6.13): verificar/baixar/instalar via GitHub Releases. */
  updateState: 'atlas:update:state',
  updateCheck: 'atlas:update:check',
  updateDownload: 'atlas:update:download',
  updateInstall: 'atlas:update:install',
  /** Evento main → renderer: o estado da atualização mudou. */
  updateChanged: 'atlas:update:changed',
  appNotify: 'atlas:app:notify',
} as const

/**
 * Modo jogador blindado contra esquecimento (Fase 5, item 35 — 1.0.22).
 *
 * TODO canal IPC tem uma classe explícita aqui, e o tipo
 * `Record<keyof typeof CHANNELS, …>` faz o compilador quebrar se um
 * canal novo nascer sem classificação — função nova não vaza segredo
 * por esquecimento. Em tempo de execução a trava é fail-closed: no
 * modo jogador, canal sem classificação (ou classificado como
 * recusado) é recusado pelo main antes de chegar ao handler.
 *
 * - `leitura-filtrada`: leitura do mundo; o handler filtra o segredo
 *   na origem antes de responder.
 * - `recusado-no-jogador`: escrita ou ferramenta só do mestre; o main
 *   recusa com `modo-jogador-ativo` e nada muda no banco.
 * - `permitido-no-jogador`: ação do jogador ou do app, sem segredo de
 *   mundo no payload (rolar, medir, Rádio, configurações…).
 */
export type PlayerChannelClass =
  | 'leitura-filtrada'
  | 'recusado-no-jogador'
  | 'permitido-no-jogador'

export const PLAYER_CHANNEL_CLASS: Record<keyof typeof CHANNELS, PlayerChannelClass> = {
  // Leitura do mundo: o handler filtra o segredo na origem
  // (po()/poW()/strip/exportação filtrada) antes de responder.
  // Inclui a geometria do mapa (névoa, carimbos, caminhos, terreno),
  // cujo payload não carrega texto secreto.
  worldsList: 'leitura-filtrada', worldsGet: 'leitura-filtrada', worldsStats: 'leitura-filtrada',
  worldsHome: 'leitura-filtrada', cardTypesList: 'leitura-filtrada', foldersList: 'leitura-filtrada',
  cardsList: 'leitura-filtrada', cardsGet: 'leitura-filtrada', cardsSearch: 'leitura-filtrada',
  cardsMentions: 'leitura-filtrada', cardsBacklinks: 'leitura-filtrada', cardsTags: 'leitura-filtrada',
  tagsMetaList: 'leitura-filtrada', mapsList: 'leitura-filtrada', pinsList: 'leitura-filtrada',
  regionsList: 'leitura-filtrada', fogGet: 'leitura-filtrada', stampsList: 'leitura-filtrada',
  terrainGridGet: 'leitura-filtrada', pathsList: 'leitura-filtrada', boardsList: 'leitura-filtrada',
  boardNodesList: 'leitura-filtrada', boardEdgesList: 'leitura-filtrada', boardNodeEdgesList: 'leitura-filtrada',
  calendarGet: 'leitura-filtrada', timelineList: 'leitura-filtrada', timelineBirthdays: 'leitura-filtrada',
  questsList: 'leitura-filtrada', questCardsList: 'leitura-filtrada', sessionsList: 'leitura-filtrada',
  booksList: 'leitura-filtrada', chaptersList: 'leitura-filtrada', revisionsList: 'leitura-filtrada',
  chapterImagesList: 'leitura-filtrada', cardVersionsList: 'leitura-filtrada', sheetsGet: 'leitura-filtrada',
  fichasList: 'leitura-filtrada', fichasGet: 'leitura-filtrada', fichasExportXlsx: 'leitura-filtrada',
  fichasPdfFields: 'leitura-filtrada', backupExport: 'leitura-filtrada', backupExportDialog: 'leitura-filtrada',
  backupExportWorldDialog: 'leitura-filtrada', backupExportPlayerWorldDialog: 'leitura-filtrada',
  markdownExportDialog: 'leitura-filtrada', mediaGet: 'leitura-filtrada', mediaList: 'leitura-filtrada',
  documentsList: 'leitura-filtrada', documentsText: 'leitura-filtrada', diceHistory: 'leitura-filtrada',
  tablesList: 'leitura-filtrada', cardBoardsList: 'leitura-filtrada', wikiBlocksList: 'leitura-filtrada',
  graphWorld: 'leitura-filtrada', statisticsWorld: 'leitura-filtrada', reviewContradictions: 'leitura-filtrada',
  reviewFamily: 'leitura-filtrada', languageWords: 'leitura-filtrada', languageLetters: 'leitura-filtrada',
  booksExportPdf: 'leitura-filtrada', booksExportEpub: 'leitura-filtrada', booksExportCoverPdf: 'leitura-filtrada',
  booksExportCoverPng: 'leitura-filtrada', booksExportBarcodePng: 'leitura-filtrada',
  wikiExportPdf: 'leitura-filtrada',
  // Escrita e ferramenta só do mestre (Mesa): recusado no modo
  // jogador. Inclui os canais síncronos de autosave e reconstruir
  // o índice de busca (escreve no banco; entrou aqui na 1.0.22).
  worldsCreate: 'recusado-no-jogador', worldsUpdate: 'recusado-no-jogador', worldsRemove: 'recusado-no-jogador',
  cardTypesCreate: 'recusado-no-jogador', cardTypesUpdate: 'recusado-no-jogador',
  cardTypesRemove: 'recusado-no-jogador', foldersCreate: 'recusado-no-jogador', foldersUpdate: 'recusado-no-jogador',
  foldersRemove: 'recusado-no-jogador', foldersMove: 'recusado-no-jogador', cardsCreate: 'recusado-no-jogador',
  cardsUpdate: 'recusado-no-jogador', cardsRemove: 'recusado-no-jogador', cardsRestore: 'recusado-no-jogador',
  cardsRenamePreview: 'recusado-no-jogador', cardsRename: 'recusado-no-jogador',
  cardsRenameUndo: 'recusado-no-jogador',
  trashList: 'recusado-no-jogador', trashRestore: 'recusado-no-jogador',
  trashRemove: 'recusado-no-jogador', trashEmpty: 'recusado-no-jogador',
  searchRebuild: 'recusado-no-jogador', tagsMetaSet: 'recusado-no-jogador', tagsCreate: 'recusado-no-jogador',
  mapsCreate: 'recusado-no-jogador', mapsUpdate: 'recusado-no-jogador', mapsRemove: 'recusado-no-jogador',
  pinsAdd: 'recusado-no-jogador', pinsMove: 'recusado-no-jogador', pinsRemove: 'recusado-no-jogador',
  pinsSetTarget: 'recusado-no-jogador', regionsCreate: 'recusado-no-jogador', regionsUpdate: 'recusado-no-jogador',
  regionsRemove: 'recusado-no-jogador', fogSave: 'recusado-no-jogador', scaleSave: 'recusado-no-jogador',
  stampsAdd: 'recusado-no-jogador', stampsUpdate: 'recusado-no-jogador', stampsRemove: 'recusado-no-jogador',
  stampsRestore: 'recusado-no-jogador', terrainGridSave: 'recusado-no-jogador', pathsAdd: 'recusado-no-jogador',
  pathsRemove: 'recusado-no-jogador', pathsRestore: 'recusado-no-jogador', boardsEnsure: 'recusado-no-jogador',
  boardsCreate: 'recusado-no-jogador', boardsUpdate: 'recusado-no-jogador', boardsRemove: 'recusado-no-jogador',
  boardNodesAdd: 'recusado-no-jogador', boardNodesAddBlank: 'recusado-no-jogador',
  boardNodesAddImage: 'recusado-no-jogador', boardNodesSetText: 'recusado-no-jogador',
  boardNodesSetImage: 'recusado-no-jogador', boardNodesRestore: 'recusado-no-jogador',
  boardNodesMove: 'recusado-no-jogador', boardNodesResize: 'recusado-no-jogador',
  boardNodesRemove: 'recusado-no-jogador', boardEdgesAdd: 'recusado-no-jogador',
  boardEdgesRemove: 'recusado-no-jogador', boardEdgesSetLabel: 'recusado-no-jogador',
  boardNodeEdgesAdd: 'recusado-no-jogador', boardNodeEdgesRemove: 'recusado-no-jogador',
  boardNodeEdgesSetLabel: 'recusado-no-jogador', calendarSave: 'recusado-no-jogador',
  timelineCreate: 'recusado-no-jogador', timelineUpdate: 'recusado-no-jogador',
  timelineRemove: 'recusado-no-jogador', questsCreate: 'recusado-no-jogador', questsUpdate: 'recusado-no-jogador',
  questsRemove: 'recusado-no-jogador', questCardsAdd: 'recusado-no-jogador', questCardsRemove: 'recusado-no-jogador',
  sessionsCreate: 'recusado-no-jogador', sessionsUpdate: 'recusado-no-jogador',
  sessionsRemove: 'recusado-no-jogador', booksCreate: 'recusado-no-jogador', booksUpdate: 'recusado-no-jogador',
  booksRemove: 'recusado-no-jogador', chaptersCreate: 'recusado-no-jogador', chaptersUpdate: 'recusado-no-jogador',
  chaptersRemove: 'recusado-no-jogador', revisionsRestore: 'recusado-no-jogador',
  revisionsRemove: 'recusado-no-jogador', chapterImagesAdd: 'recusado-no-jogador',
  chapterImagesUpdate: 'recusado-no-jogador', chapterImagesRemove: 'recusado-no-jogador',
  cardVersionsRestore: 'recusado-no-jogador', cardVersionsRemove: 'recusado-no-jogador',
  chaptersUpdateSync: 'recusado-no-jogador', sheetsSave: 'recusado-no-jogador', fichasCreate: 'recusado-no-jogador',
  fichasUpdate: 'recusado-no-jogador', fichasRemove: 'recusado-no-jogador', fichasImportXlsx: 'recusado-no-jogador',
  fichasImportPdf: 'recusado-no-jogador', fichasFillPdf: 'recusado-no-jogador', fichasCopy: 'recusado-no-jogador',
  backupNow: 'recusado-no-jogador', backupImport: 'recusado-no-jogador',
  markdownImportFilesDialog: 'recusado-no-jogador', markdownImportFolderDialog: 'recusado-no-jogador',
  mediaStore: 'recusado-no-jogador', mediaStoreBytes: 'recusado-no-jogador', mediaImportUrl: 'recusado-no-jogador',
  mediaRemove: 'recusado-no-jogador', mediaMove: 'recusado-no-jogador', mediaRename: 'recusado-no-jogador',
  documentsAdd: 'recusado-no-jogador', documentsPick: 'recusado-no-jogador', documentsRename: 'recusado-no-jogador',
  documentsRemove: 'recusado-no-jogador', documentsOpenExternal: 'recusado-no-jogador',
  diceClearHistory: 'recusado-no-jogador', tablesCreate: 'recusado-no-jogador', tablesUpdate: 'recusado-no-jogador',
  tablesRemove: 'recusado-no-jogador', tablesDuplicate: 'recusado-no-jogador', mesaCombatGet: 'recusado-no-jogador',
  mesaCombatAdd: 'recusado-no-jogador', mesaCombatAddFromCard: 'recusado-no-jogador',
  mesaCombatUpdate: 'recusado-no-jogador', mesaCombatHp: 'recusado-no-jogador',
  mesaCombatRemove: 'recusado-no-jogador', mesaCombatClear: 'recusado-no-jogador',
  mesaCombatNextTurn: 'recusado-no-jogador', mesaCombatRollInitiative: 'recusado-no-jogador',
  mesaNotesGet: 'recusado-no-jogador', mesaNotesSave: 'recusado-no-jogador', mesaMonstersList: 'recusado-no-jogador',
  mesaMonstersCreate: 'recusado-no-jogador', mesaMonstersUpdate: 'recusado-no-jogador',
  mesaMonstersRemove: 'recusado-no-jogador', mesaMonstersSendToCombat: 'recusado-no-jogador',
  cardBoardsCreate: 'recusado-no-jogador', cardBoardsRename: 'recusado-no-jogador',
  cardBoardsRemove: 'recusado-no-jogador', cardBoardsColumnCreate: 'recusado-no-jogador',
  cardBoardsColumnRename: 'recusado-no-jogador', cardBoardsColumnRemove: 'recusado-no-jogador',
  cardBoardsColumnMove: 'recusado-no-jogador', cardBoardsMoveCard: 'recusado-no-jogador',
  wikiBlocksCreate: 'recusado-no-jogador', wikiBlocksUpdate: 'recusado-no-jogador',
  wikiBlocksRemove: 'recusado-no-jogador', wikiBlocksReorder: 'recusado-no-jogador',
  reviewDismiss: 'recusado-no-jogador', reviewRestore: 'recusado-no-jogador',
  languageWordCreate: 'recusado-no-jogador', languageWordUpdate: 'recusado-no-jogador',
  languageWordRemove: 'recusado-no-jogador', languageLetterSet: 'recusado-no-jogador',
  languageLetterRemove: 'recusado-no-jogador', cardsUpdateSync: 'recusado-no-jogador',
  dataDirChoose: 'recusado-no-jogador', dataDirReset: 'recusado-no-jogador',
  // O jogo acontecendo e o app em si: rolar dado/tabela (a rolagem
  // sai limpa de segredo), medir na régua (escala), ligar/desligar o
  // modo jogador, Rádio, Pomodoro, configurações e atualização —
  // nada disso é segredo de mundo.
  scaleGet: 'permitido-no-jogador', backupVerify: 'permitido-no-jogador', backupReminder: 'permitido-no-jogador',
  playerModeSet: 'permitido-no-jogador', diceRoll: 'permitido-no-jogador', tablesRoll: 'permitido-no-jogador',
  dataDirGet: 'permitido-no-jogador', appVersion: 'permitido-no-jogador', appOpenExternal: 'permitido-no-jogador',
  dailyGoalsToday: 'permitido-no-jogador', radioState: 'permitido-no-jogador',
  radioPickFiles: 'permitido-no-jogador', radioRemoveTrack: 'permitido-no-jogador',
  radioCheckTrack: 'permitido-no-jogador', radioAddYoutube: 'permitido-no-jogador',
  radioRemoveYoutube: 'permitido-no-jogador', radioRenameYoutube: 'permitido-no-jogador',
  radioFetchYoutubeTitle: 'permitido-no-jogador', radioSetVolume: 'permitido-no-jogador',
  radioSetLastPlayed: 'permitido-no-jogador', radioSetPlaybackPrefs: 'permitido-no-jogador',
  radioFetchYoutubeVideoTitles: 'permitido-no-jogador', appSettingsGet: 'permitido-no-jogador',
  appSettingsSet: 'permitido-no-jogador', updateState: 'permitido-no-jogador', updateCheck: 'permitido-no-jogador',
  updateDownload: 'permitido-no-jogador', updateInstall: 'permitido-no-jogador',
  updateChanged: 'permitido-no-jogador', appNotify: 'permitido-no-jogador',
}

const PLAYER_CLASS_BY_CHANNEL: ReadonlyMap<string, PlayerChannelClass> = new Map(
  (Object.keys(CHANNELS) as (keyof typeof CHANNELS)[]).map((key) => [
    CHANNELS[key],
    PLAYER_CHANNEL_CLASS[key],
  ]),
)

/** Classe de um canal pelo nome IPC; `undefined` = não classificado. */
export function playerChannelClass(channel: string): PlayerChannelClass | undefined {
  return PLAYER_CLASS_BY_CHANNEL.get(channel)
}

/**
 * A trava do modo jogador (fail-closed): com o modo ligado, só passa
 * canal classificado como leitura filtrada ou permitido. Canal novo
 * sem classificação é recusado até alguém classificar de propósito.
 * Com o modo desligado, tudo passa como sempre passou.
 */
export function playerChannelAllowed(channel: string, playerModeActive: boolean): boolean {
  if (!playerModeActive) return true
  const cls = PLAYER_CLASS_BY_CHANNEL.get(channel)
  return cls === 'leitura-filtrada' || cls === 'permitido-no-jogador'
}

export interface AtlasApi {
  /** Versão do app (do package.json, via `app.getVersion()` no main). */
  app: {
    version: () => Promise<IpcResult<string>>
    /** Abre um link do YouTube no navegador (só YouTube é aceito). */
    openExternal: (url: string) => Promise<IpcResult<boolean>>
    /**
     * Notificação do sistema (0.6.13, aviso do Pomodoro): o processo
     * principal só mostra se a janela estiver minimizada ou sem foco;
     * resolve `true` quando mostrou.
     */
    notify: (title: string, body: string) => Promise<IpcResult<boolean>>
  }
  worlds: {
    list: () => Promise<IpcResult<World[]>>
    create: (input: { name: string; description?: string }) => Promise<IpcResult<World>>
    get: (id: string) => Promise<IpcResult<World | null>>
    stats: (id: string) => Promise<IpcResult<WorldStats>>
    /** Home do mundo (0.6.0): estatísticas + resumos dos mapas. */
    home: (id: string) => Promise<IpcResult<WorldHomeData>>
    update: (id: string, patch: Partial<Pick<World, 'name' | 'description' | 'theme' | 'coverMediaId'>>) => Promise<IpcResult<World>>
    remove: (id: string) => Promise<IpcResult<void>>
  }
  cardTypes: {
    list: (worldId: string) => Promise<IpcResult<CardType[]>>
    create: (input: { worldId: string } & CardTypeInput) => Promise<IpcResult<CardType>>
    update: (id: string, patch: Partial<CardTypeInput>) => Promise<IpcResult<CardType>>
    remove: (id: string) => Promise<IpcResult<void>>
  }
  folders: {
    list: (worldId: string, scope?: string) => Promise<IpcResult<Folder[]>>
    create: (input: { worldId: string; scope?: string } & FolderInput) => Promise<IpcResult<Folder>>
    update: (id: string, patch: Partial<FolderInput & { position?: number }>) => Promise<IpcResult<Folder>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Sobe ou desce uma pasta dentro do mesmo nível (0.2.3). */
    move: (id: string, direction: 'up' | 'down') => Promise<IpcResult<Folder>>
  }
  cards: {
    /** Resumos leves, sem o texto inteiro (1.0.18, item 19). */
    list: (worldId: string, filters?: CardFilters) => Promise<IpcResult<CardSummary[]>>
    /** O card completo, com texto — abrir o card busca aqui. */
    get: (id: string) => Promise<IpcResult<Card | null>>
    create: (input: { worldId: string; title: string; typeId?: string | null; folderId?: string | null }) => Promise<IpcResult<Card>>
    update: (id: string, patch: CardPatch) => Promise<IpcResult<Card>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Desfaz a última exclusão de card (snapshot por id estável). */
    restore: () => Promise<IpcResult<Card | null>>
    search: (worldId: string, query: string) => Promise<IpcResult<CardSummary[]>>
    mentions: (cardId: string) => Promise<IpcResult<CardSummary[]>>
    backlinks: (cardId: string) => Promise<IpcResult<CardSummary[]>>
    tags: (worldId: string) => Promise<IpcResult<{ tag: string; count: number }[]>>
    /** Descrições das tags do mundo (tabela `tags`, 0.2.3). */
    tagsMeta: (worldId: string) => Promise<IpcResult<TagMeta[]>>
    /** Define a descrição de uma tag. */
    setTagDescription: (worldId: string, tag: string, description: string) => Promise<IpcResult<TagMeta>>
    /** Cria uma tag nova sozinha, sem card ainda (1.0.7, botão "+ Tag"). */
    createTag: (worldId: string, name: string, description: string) => Promise<IpcResult<TagMeta>>
    /** Salva de forma síncrona (beforeunload). Devolve `true` se salvou. */
    updateSync: (id: string, patch: CardPatch) => boolean
    /** Histórico de versões do card (0.6.1), da mais recente para a mais antiga. */
    versions: (cardId: string) => Promise<IpcResult<CardVersion[]>>
    /** Restaura uma versão no card (cria uma versão nova com o conteúdo restaurado). */
    restoreVersion: (versionId: string) => Promise<IpcResult<Card>>
    /** Apaga UMA versão (0.6.1) — o card não muda. */
    removeVersion: (versionId: string) => Promise<IpcResult<void>>
    /** Prévia do renomear (1.0.32): quantos lugares mudam, sem mudar nada. */
    renamePreview: (id: string, newTitle: string) => Promise<IpcResult<import('./services/renameCard').RenamePreview>>
    /** Renomeia propagando menções e nome nos textos; devolve o retrato p/ desfazer. */
    rename: (id: string, newTitle: string) => Promise<IpcResult<import('./services/renameCard').RenameResult>>
    /** Desfaz um renomear pelo retrato devolvido. */
    renameUndo: (undo: import('./services/renameCard').RenameUndo) => Promise<IpcResult<Card>>
  }
  /** Lixeira do mundo (1.0.25): card, pasta e mapa apagados, restauráveis. */
  trash: {
    list: (worldId: string) => Promise<IpcResult<TrashItem[]>>
    restore: (trashId: string) => Promise<IpcResult<TrashItem | null>>
    /** Apaga de vez, sem volta. */
    remove: (trashId: string) => Promise<IpcResult<void>>
    /** Esvazia a lixeira do mundo; devolve quantos itens saíram. */
    empty: (worldId: string) => Promise<IpcResult<number>>
  }
  /** Modo jogador com segredos (0.6.28). */
  playerMode: {
    /**
     * Liga o modo jogador no mundo (ou desliga, com null). Com ele
     * ligado, o main filtra segredos de TODAS as leituras e recusa
     * edições — a tela vira só leitura do que o jogador pode ver.
     */
    set: (worldId: string | null) => Promise<IpcResult<{ worldId: string | null }>>
  }
  /** Busca (0.6.1): reconstruir o índice do zero. */
  search: {
    /** Refaz o índice de busca do zero; devolve quantos cards foram indexados. */
    rebuild: () => Promise<IpcResult<{ indexed: number }>>
  }
  media: {
    get: (id: string) => Promise<IpcResult<MediaItem | null>>
    /** Todas as mídias de um mundo (biblioteca). */
    list: (worldId: string) => Promise<IpcResult<MediaItem[]>>
    /** Caminho local do arquivo no computador (via `webUtils`, no preload). */
    getPathForFile: (file: File) => string
    /** Importa um arquivo de imagem para a mídia do mundo (dedup por hash). */
    store: (input: { worldId: string; filePath: string }) => Promise<IpcResult<MediaItem>>
    /** Guarda uma imagem PNG gerada no app (símbolo recortado/desenhado). */
    storeBytes: (input: { worldId: string; name: string; dataBase64: string }) => Promise<IpcResult<MediaItem>>
    /** Baixa uma imagem, GIF ou vídeo de um link e salva na biblioteca. */
    importUrl: (input: { worldId: string; url: string }) => Promise<IpcResult<MediaItem>>
    /** Exclui uma mídia — falha se ela for capa de um mundo ou de um card. */
    remove: (id: string) => Promise<IpcResult<void>>
    /** Move uma mídia para uma pasta da biblioteca (null = sem pasta). */
    move: (id: string, folderId: string | null) => Promise<IpcResult<MediaItem>>
    /** Renomeia uma mídia da biblioteca — só o nome exibido (0.4.2). */
    rename: (id: string, name: string) => Promise<IpcResult<MediaItem>>
  }
  /** Documentos do mundo para consultar (0.6.21). */
  documents: {
    /** Documentos do mundo, os mais recentes primeiro. */
    list: (worldId: string) => Promise<IpcResult<WorldDocument[]>>
    /** Adiciona um documento a partir do caminho no computador (dedup por conteúdo). */
    add: (input: { worldId: string; filePath: string }) => Promise<IpcResult<WorldDocument>>
    /** Abre o seletor de arquivos e adiciona os escolhidos de uma vez. */
    pick: (worldId: string) => Promise<IpcResult<{ cancelled: boolean; added: WorldDocument[]; skipped: string[] }>>
    /** Renomeia o nome exibido do documento. */
    rename: (id: string, name: string) => Promise<IpcResult<WorldDocument>>
    /** Apaga o documento e o arquivo dele na pasta de dados. */
    remove: (id: string) => Promise<IpcResult<void>>
    /** Texto de um documento .txt/.md/.docx, para consultar dentro do Atlas. */
    text: (id: string) => Promise<IpcResult<string>>
    /** Abre o arquivo original no programa do sistema (Word, leitor de PDF…). */
    openExternal: (id: string) => Promise<IpcResult<boolean>>
  }
  /** Sistema de dados (0.6.24): bola flutuante, menu radial e histórico do mundo. */
  dice: {
    /** Sorteia a jogada montada e grava no histórico; devolve o resultado para a animação. */
    roll: (input: { worldId: string; selection: DiceSelectionEntry[]; modifier?: number; label?: string | null }) => Promise<IpcResult<DiceRoll>>
    /** Histórico do mundo, a jogada mais recente primeiro. */
    history: (worldId: string) => Promise<IpcResult<DiceRoll[]>>
    /** Apaga o histórico do mundo; devolve quantas jogadas saíram. */
    clearHistory: (worldId: string) => Promise<IpcResult<number>>
  }
  /** Geradores e tabelas próprias (0.6.27), na subaba Dados e geradores da Mesa. */
  tables: {
    /** Tabelas próprias do mundo, em ordem alfabética. */
    list: (worldId: string) => Promise<IpcResult<RollTable[]>>
    /** Cria uma tabela com nome e itens (um por linha). */
    create: (input: { worldId: string; name: string; items: string[] }) => Promise<IpcResult<RollTable>>
    /** Edita nome e/ou itens de uma tabela. */
    update: (id: string, patch: { name?: string; items?: string[] }) => Promise<IpcResult<RollTable>>
    /** Apaga uma tabela; devolve a apagada. */
    remove: (id: string) => Promise<IpcResult<RollTable>>
    /** Duplica uma tabela com o nome dado. */
    duplicate: (id: string, name: string) => Promise<IpcResult<RollTable>>
    /** Sorteia um item da tabela e grava no histórico de dados. */
    roll: (id: string) => Promise<IpcResult<RollTableResult>>
  }
  /**
   * Mesa de RPG (0.6.46): combate/iniciativa, notas rápidas da sessão
   * e fichas rápidas de monstro/NPC. É ferramenta do mestre — no modo
   * jogador o main recusa leitura e escrita destes canais.
   */
  mesa: {
    combat: (worldId: string) => Promise<IpcResult<CombatState>>
    addCombatant: (worldId: string, input: { name: string; initiative?: number | null; initiativeBonus?: number; hpCurrent?: number; hpMax?: number; condition?: string }) => Promise<IpcResult<CombatState>>
    addCombatantFromCard: (worldId: string, cardId: string) => Promise<IpcResult<CombatState>>
    updateCombatant: (id: string, patch: { name?: string; initiative?: number | null; initiativeBonus?: number; hpCurrent?: number; hpMax?: number; condition?: string }) => Promise<IpcResult<CombatState>>
    /** Dano (delta negativo) ou cura (delta positivo) rápido. */
    combatantHp: (id: string, delta: number) => Promise<IpcResult<CombatState>>
    removeCombatant: (id: string) => Promise<IpcResult<CombatState>>
    clearCombat: (worldId: string) => Promise<IpcResult<CombatState>>
    nextTurn: (worldId: string) => Promise<IpcResult<CombatState>>
    /** Rola iniciativa de um combatente (id) ou de todos (null). */
    rollInitiative: (worldId: string, combatantId: string | null) => Promise<IpcResult<CombatState>>
    notes: (worldId: string) => Promise<IpcResult<GmNotes>>
    saveNotes: (worldId: string, text: string) => Promise<IpcResult<GmNotes>>
    monsters: (worldId: string) => Promise<IpcResult<QuickMonster[]>>
    createMonster: (worldId: string, input: { name: string; hp?: number; defense?: string; attack?: string; notes?: string }) => Promise<IpcResult<QuickMonster>>
    updateMonster: (id: string, patch: { name?: string; hp?: number; defense?: string; attack?: string; notes?: string }) => Promise<IpcResult<QuickMonster>>
    removeMonster: (id: string) => Promise<IpcResult<void>>
    sendMonsterToCombat: (id: string) => Promise<IpcResult<CombatState>>
  }
  /**
   * Quadros livres dos cards (0.6.52): quadros e colunas criados pela
   * pessoa na visão Quadro, além dos automáticos. No modo jogador a
   * leitura sai sem segredo e a escrita é recusada no main.
   */
  cardBoards: {
    /** Quadros, colunas e posições do mundo. */
    list: (worldId: string) => Promise<IpcResult<CustomBoardsData>>
    create: (worldId: string, name: string) => Promise<IpcResult<CustomBoardsData>>
    rename: (boardId: string, name: string) => Promise<IpcResult<CustomBoardsData>>
    /** Apaga o quadro e as posições dele — card nenhum é apagado. */
    remove: (boardId: string) => Promise<IpcResult<CustomBoardsData>>
    createColumn: (boardId: string, name: string) => Promise<IpcResult<CustomBoardsData>>
    renameColumn: (columnId: string, name: string) => Promise<IpcResult<CustomBoardsData>>
    /** Apaga a coluna; os cards dela voltam para "Sem coluna". */
    removeColumn: (columnId: string) => Promise<IpcResult<CustomBoardsData>>
    moveColumn: (columnId: string, direction: 'left' | 'right') => Promise<IpcResult<CustomBoardsData>>
    /** Arrasta o card para a coluna, ou para "Sem coluna" com null. */
    moveCard: (boardId: string, cardId: string, columnId: string | null) => Promise<IpcResult<CustomBoardsData>>
  }
  /** Blocos da caixa de informações da Wiki (0.6.29). */
  wikiBlocks: {
    /** Blocos próprios de um card, na ordem da caixa. */
    list: (cardId: string) => Promise<IpcResult<WikiBlock[]>>
    /** Cria um bloco (texto, imagem ou link) no fim da caixa. */
    create: (input: WikiBlockInput) => Promise<IpcResult<WikiBlock>>
    /** Edita rótulo e conteúdo de um bloco. */
    update: (id: string, patch: WikiBlockPatch) => Promise<IpcResult<WikiBlock>>
    /** Apaga um bloco; devolve o apagado. */
    remove: (id: string) => Promise<IpcResult<WikiBlock>>
    /** Reordena os blocos do card; devolve a lista já na ordem nova. */
    reorder: (cardId: string, orderedIds: string[]) => Promise<IpcResult<WikiBlock[]>>
  }
  /** Grafo de relações (0.6.30). */
  graph: {
    /** Nós (cards) e linhas (ligações reais) do mundo; no modo jogador, sem segredo. */
    world: (worldId: string) => Promise<IpcResult<WorldGraph>>
  }
  /** Estatísticas do mundo (0.6.38). */
  statistics: {
    /** Totais, destaques e atividade do mundo; no modo jogador, sem segredo. */
    world: (worldId: string) => Promise<IpcResult<WorldStatistics>>
  }
  /** Revisão do mundo (0.6.39): contradições prováveis e árvore de família. */
  review: {
    contradictions: (worldId: string) => Promise<IpcResult<Contradiction[]>>
    dismiss: (worldId: string, key: string) => Promise<IpcResult<void>>
    restore: (worldId: string, key: string) => Promise<IpcResult<void>>
    family: (worldId: string) => Promise<IpcResult<FamilyTree>>
  }
  /** Língua inventada (0.6.39): dicionário e alfabeto do card de Idioma. */
  language: {
    words: (worldId: string, cardId?: string | null) => Promise<IpcResult<LanguageWord[]>>
    createWord: (input: { worldId: string; cardId?: string | null; word: string; meaning?: string; pronunciation?: string; wordClass?: string; symbolMediaId?: string | null }) => Promise<IpcResult<LanguageWord>>
    updateWord: (id: string, patch: Partial<Pick<LanguageWord, 'word' | 'meaning' | 'pronunciation' | 'wordClass' | 'symbolMediaId'>>) => Promise<IpcResult<LanguageWord>>
    removeWord: (id: string) => Promise<IpcResult<void>>
    letters: (worldId: string, cardId?: string | null) => Promise<IpcResult<LanguageLetter[]>>
    setLetter: (input: { worldId: string; cardId?: string | null; letter: string; symbol?: string; mediaId?: string | null }) => Promise<IpcResult<LanguageLetter>>
    removeLetter: (id: string) => Promise<IpcResult<void>>
  }
  backup: {
    now: () => Promise<IpcResult<{ path: string; createdAt: number }>>
    exportZip: (destPath: string) => Promise<IpcResult<string>>
    importZip: (zipPath: string) => Promise<IpcResult<SaveImportSummary>>
    verify: (zipPath: string) => Promise<IpcResult<{ ok: boolean; problems: string[] }>>
    /** Estado do lembrete de backup antigo capturado na abertura (0.6.16). */
    reminder: () => Promise<IpcResult<BackupReminderState>>
    exportDialog: () => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    exportWorldDialog: (worldId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Cópia do jogador (0.6.28): save do mundo sem nenhum segredo. */
    exportPlayerWorldDialog: (worldId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
  }
  /** Markdown (0.6.36): exportar cards e importar notas estilo Obsidian. */
  markdown: {
    exportDialog: (
      worldId: string,
    ) => Promise<IpcResult<{ cancelled: boolean; summary?: MarkdownExportSummary }>>
    importFilesDialog: (
      worldId: string,
      duplicate: MarkdownDuplicateMode,
    ) => Promise<IpcResult<{ cancelled: boolean; summary?: MarkdownImportSummary }>>
    importFolderDialog: (
      worldId: string,
      duplicate: MarkdownDuplicateMode,
    ) => Promise<IpcResult<{ cancelled: boolean; summary?: MarkdownImportSummary }>>
  }
  /** Mapas (Fase 2, 0.3.0). */
  maps: {
    list: (worldId: string) => Promise<IpcResult<WorldMap[]>>
    create: (input: { worldId: string; name: string; kind?: 'image' | 'drawn'; backgroundMediaId?: string | null; width?: number; height?: number }) => Promise<IpcResult<WorldMap>>
    update: (id: string, patch: Partial<Pick<WorldMap, 'name' | 'backgroundMediaId'>>) => Promise<IpcResult<WorldMap>>
    remove: (id: string) => Promise<IpcResult<void>>
    pins: (mapId: string) => Promise<IpcResult<MapPin[]>>
    addPin: (input: { mapId: string; cardId: string; x: number; y: number }) => Promise<IpcResult<MapPin>>
    movePin: (id: string, x: number, y: number) => Promise<IpcResult<MapPin>>
    removePin: (id: string) => Promise<IpcResult<void>>
    /** Liga/desliga o mapa aninhado que o pin abre (0.6.39). */
    setPinTarget: (pinId: string, targetMapId: string | null) => Promise<IpcResult<MapPin>>
    regions: (mapId: string) => Promise<IpcResult<MapRegion[]>>
    createRegion: (input: { mapId: string; name: string; color?: string; points: { x: number; y: number }[]; cardId?: string | null }) => Promise<IpcResult<MapRegion>>
    removeRegion: (id: string) => Promise<IpcResult<void>>
    updateRegion: (id: string, patch: { name?: string; color?: string; points?: { x: number; y: number }[]; cardId?: string | null }) => Promise<IpcResult<MapRegion>>
    fog: (mapId: string) => Promise<IpcResult<MapFog>>
    saveFog: (fog: MapFog) => Promise<IpcResult<MapFog>>
    /** Escala do mapa (0.6.47): tamanho/unidade/velocidades; sem linha salva, o padrão. */
    scale: (mapId: string) => Promise<IpcResult<MapScale>>
    saveScale: (scale: MapScale) => Promise<IpcResult<MapScale>>
    stamps: (mapId: string) => Promise<IpcResult<MapStamp[]>>
    addStamp: (input: { mapId: string; asset: string; x: number; y: number; scale?: number; rotation?: number; flip?: boolean }) => Promise<IpcResult<MapStamp>>
    updateStamp: (id: string, patch: Partial<Pick<MapStamp, 'x' | 'y' | 'scale' | 'rotation' | 'asset' | 'flip'>>) => Promise<IpcResult<MapStamp>>
    removeStamp: (id: string) => Promise<IpcResult<void>>
    /** Reinsere um carimbo com o mesmo id (Ctrl+Z de uma exclusão, 0.6.20). */
    restoreStamp: (stamp: MapStamp) => Promise<IpcResult<MapStamp>>
    /**
     * Grade de terreno (0.3.3) — só em mapas desenhados. `terrainGrid`
     * cria a grade na primeira abertura (migrando os traços antigos da
     * 0.3.2) e `saveTerrainGrid` grava a grade inteira de uma vez.
     */
    terrainGrid: (mapId: string) => Promise<IpcResult<TerrainGridData>>
    saveTerrainGrid: (input: TerrainGridData & { mapId: string }) => Promise<IpcResult<void>>
    /** Caminhos desenhados à mão livre (0.3.4) — em mapas desenhados e de imagem. */
    paths: (mapId: string) => Promise<IpcResult<MapPath[]>>
    addPath: (input: { mapId: string; style: MapPath['style']; width?: number; points: { x: number; y: number }[] }) => Promise<IpcResult<MapPath>>
    removePath: (id: string) => Promise<IpcResult<void>>
    /** Reinsere um caminho com o mesmo id (Ctrl+Z de uma exclusão). */
    restorePath: (path: MapPath) => Promise<IpcResult<MapPath>>
  }
  /** Quadros (canvas livre, Fase 2, 0.3.0). */
  boards: {
    list: (worldId: string) => Promise<IpcResult<Board[]>>
    /** Garante o quadro padrão do mundo ("Quadro") e o devolve. */
    ensure: (worldId: string) => Promise<IpcResult<Board>>
    create: (input: { worldId: string; name: string }) => Promise<IpcResult<Board>>
    update: (id: string, patch: Partial<Pick<Board, 'name'>>) => Promise<IpcResult<Board>>
    remove: (id: string) => Promise<IpcResult<void>>
    nodes: (boardId: string) => Promise<IpcResult<BoardNode[]>>
    addNode: (input: { boardId: string; cardId: string; x: number; y: number }) => Promise<IpcResult<BoardNode>>
    /** Card em branco (0.6.8): um nó vazio que vira texto ou foto. */
    addBlankNode: (input: { boardId: string; x: number; y: number }) => Promise<IpcResult<BoardNode>>
    /** Nó de imagem direto (soltar uma foto no canvas vazio). */
    addImageNode: (input: { boardId: string; x: number; y: number; mediaId: string }) => Promise<IpcResult<BoardNode>>
    /** Escreve no card em branco (vira texto) ou edita um nó de texto. */
    setTextNode: (id: string, text: string) => Promise<IpcResult<BoardNode>>
    /** Coloca (ou troca) a foto de um card em branco ou nó de imagem. */
    setImageNode: (id: string, mediaId: string) => Promise<IpcResult<BoardNode>>
    /** Reinsere um nó com o mesmo id (Ctrl+Z de uma exclusão). */
    restoreNode: (node: BoardNode) => Promise<IpcResult<BoardNode>>
    moveNode: (id: string, x: number, y: number) => Promise<IpcResult<BoardNode>>
    /** Redimensiona texto, imagem ou card em branco (0.6.11). */
    resizeNode: (id: string, width: number, height: number) => Promise<IpcResult<BoardNode>>
    removeNode: (id: string) => Promise<IpcResult<void>>
    edges: (boardId: string) => Promise<IpcResult<BoardEdge[]>>
    addEdge: (input: { boardId: string; sourceCardId: string; targetCardId: string; label?: string | null }) => Promise<IpcResult<BoardEdge>>
    removeEdge: (id: string) => Promise<IpcResult<void>>
    /** Edita o rótulo de uma ligação card-card já criada (0.6.11). */
    setEdgeLabel: (id: string, label: string | null) => Promise<IpcResult<BoardEdge>>
    /** Ligações do quadro com nós de em branco/texto/imagem (0.6.10). */
    nodeEdges: (boardId: string) => Promise<IpcResult<BoardNodeEdge[]>>
    addNodeEdge: (input: { boardId: string; fromNodeId: string; toNodeId: string; label?: string | null }) => Promise<IpcResult<BoardNodeEdge>>
    removeNodeEdge: (id: string) => Promise<IpcResult<void>>
    /** Edita o rótulo de uma ligação do quadro já criada (0.6.11). */
    setNodeEdgeLabel: (id: string, label: string | null) => Promise<IpcResult<BoardNodeEdge>>
  }
  /** Calendário de fantasia e linha do tempo (Fase 3, 0.4.0). */
  calendar: {
    /** Calendário do mundo (padrão quando nunca foi configurado). */
    get: (worldId: string) => Promise<IpcResult<WorldCalendar>>
    save: (worldId: string, calendar: WorldCalendar) => Promise<IpcResult<WorldCalendar>>
  }
  timeline: {
    /** Eventos do mundo, em ordem cronológica no calendário de fantasia. */
    list: (worldId: string) => Promise<IpcResult<TimelineEvent[]>>
    create: (worldId: string, input: TimelineEventInput) => Promise<IpcResult<TimelineEvent>>
    update: (id: string, patch: Partial<TimelineEventInput>) => Promise<IpcResult<TimelineEvent>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Aniversários dos cards do mundo (0.4.4), ordenados pelo dia do ano. */
    birthdays: (worldId: string) => Promise<IpcResult<CardBirthday[]>>
  }
  /** Quests e sessões de campanha (Fase 3, 0.4.0). */
  quests: {
    list: (worldId: string) => Promise<IpcResult<Quest[]>>
    create: (worldId: string, input: { title: string; description?: string }) => Promise<IpcResult<Quest>>
    update: (id: string, patch: Partial<{ title: string; description: string; status: QuestStatus }>) => Promise<IpcResult<Quest>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Ids dos cards ligados à quest. */
    cards: (questId: string) => Promise<IpcResult<string[]>>
    addCard: (questId: string, cardId: string) => Promise<IpcResult<void>>
    removeCard: (questId: string, cardId: string) => Promise<IpcResult<void>>
  }
  sessions: {
    list: (worldId: string) => Promise<IpcResult<Session[]>>
    create: (worldId: string, input: { title: string; date: number; notes?: string; questId?: string | null }) => Promise<IpcResult<Session>>
    update: (id: string, patch: Partial<{ title: string; date: number; notes: string; questId: string | null }>) => Promise<IpcResult<Session>>
    remove: (id: string) => Promise<IpcResult<void>>
  }
  /** Livros, capítulos e revisões (Fase 3, 0.4.0). */
  books: {
    list: (worldId: string) => Promise<IpcResult<Book[]>>
    create: (worldId: string, input: { title: string }) => Promise<IpcResult<Book>>
    update: (
      id: string,
      patch: Partial<{
        title: string
        author: string
        synopsis: string
        coverMediaId: string | null
        backMediaId: string | null
        design: BookDesign
        isbn: string
        catalog: BookCatalog
      }>,
    ) => Promise<IpcResult<Book>>
    /** Imagens de todos os capítulos do livro, por capítulo (0.6.17). */
    chapterImages: (bookId: string) => Promise<IpcResult<Record<string, ChapterImage[]>>>
    addChapterImage: (
      chapterId: string,
      input: { mediaId: string; pageIndex?: number; xMm?: number; yMm?: number; widthMm?: number; heightMm?: number; caption?: string },
    ) => Promise<IpcResult<ChapterImage>>
    updateChapterImage: (
      id: string,
      patch: Partial<Pick<ChapterImage, 'pageIndex' | 'xMm' | 'yMm' | 'widthMm' | 'heightMm' | 'caption'>>,
    ) => Promise<IpcResult<ChapterImage>>
    removeChapterImage: (id: string) => Promise<IpcResult<void>>
    remove: (id: string) => Promise<IpcResult<void>>
    chapters: (bookId: string) => Promise<IpcResult<Chapter[]>>
    addChapter: (bookId: string, input: { title: string }) => Promise<IpcResult<Chapter>>
    updateChapter: (id: string, patch: Partial<{ title: string; content: string }>) => Promise<IpcResult<Chapter>>
    removeChapter: (id: string) => Promise<IpcResult<void>>
    /** Salva de forma síncrona (beforeunload). Devolve `true` se salvou. */
    updateChapterSync: (id: string, patch: Partial<{ title: string; content: string }>) => boolean
    revisions: (chapterId: string) => Promise<IpcResult<ChapterRevision[]>>
    restoreRevision: (revisionId: string) => Promise<IpcResult<Chapter>>
    /** Apaga UMA revisão (0.4.1) — o texto do capítulo não muda. */
    removeRevision: (revisionId: string) => Promise<IpcResult<void>>
  }
  /** Planilha da ficha do card (Fase 3, 0.4.0). */
  sheets: {
    /** Planilha do card (vazia quando o card nunca teve planilha). */
    get: (cardId: string) => Promise<IpcResult<CardSheet>>
    /** Grava a planilha inteira do card (mapa ref -> texto digitado). */
    save: (cardId: string, cells: Record<string, string>) => Promise<IpcResult<CardSheet>>
  }
  /** Fichas de personagem do mundo (0.4.1). */
  fichas: {
    /** Fichas do mundo, em ordem de criação. */
    list: (worldId: string) => Promise<IpcResult<CharacterSheet[]>>
    get: (id: string) => Promise<IpcResult<CharacterSheet | null>>
    /** Cria uma ficha — de um modelo pré-feito, em branco ou em planilha. */
    create: (worldId: string, input: CharacterSheetInput) => Promise<IpcResult<CharacterSheet>>
    /** Renomeia, liga a um card ou grava os dados da ficha. */
    update: (id: string, patch: Partial<{ name: string; cardId: string | null; data: CharacterSheet['data'] }>) => Promise<IpcResult<CharacterSheet>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Importa um .xlsx como ficha em planilha (fórmulas traduzidas para português). */
    importXlsx: (worldId: string, input: { filePath: string; name?: string }) => Promise<IpcResult<{ sheet: CharacterSheet; sheetName: string; sheetCount: number; warnings: XlsxImportWarning[] }>>
    /** Exporta a planilha da ficha de volta para .xlsx (diálogo "Salvar como"). */
    exportXlsx: (id: string) => Promise<IpcResult<{ cancelled: boolean; path?: string; warnings: XlsxImportWarning[] }>>
    /** Importa um PDF como ficha (guardado na mídia, com dedup por hash). */
    importPdf: (worldId: string, input: { filePath: string; name?: string }) => Promise<IpcResult<{ sheet: CharacterSheet; fields: PdfFormField[]; fillable: boolean }>>
    /** Campos de formulário do PDF da ficha (para preencher). */
    pdfFields: (id: string) => Promise<IpcResult<{ fields: PdfFormField[]; fillable: boolean; error: string | null }>>
    /** Preenche os campos do PDF e salva os valores na ficha e no arquivo. */
    fillPdf: (id: string, values: Record<string, string | boolean>) => Promise<IpcResult<CharacterSheet>>
    /**
     * Copia uma ficha base para um card (0.4.2) — o fluxo "Escolher
     * ficha": a base continua intacta como modelo e a cópia nasce com o
     * nome do card, vinculada a ele. Para PDF, o arquivo é duplicado
     * junto (editar a cópia não mexe na base).
     */
    copy: (sourceId: string, input: { name: string; cardId: string }) => Promise<IpcResult<CharacterSheet>>
  }
  /** Exportações de leitura (Fase 4, 0.5.0). */
  exports: {
    /** Livro em PDF (diálogo "Salvar como"). */
    bookPdf: (bookId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Livro em EPUB 3 (diálogo "Salvar como"). */
    bookEpub: (bookId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Capa aberta em PDF para a gráfica (0.6.17). */
    bookCoverPdf: (bookId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Capa aberta em PNG (renderizada no renderer, salva pelo main). */
    bookCoverPng: (bookId: string, png: Uint8Array) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Código de barras do ISBN em PNG (renderizado no renderer, salvo pelo main) — 0.6.50. */
    bookBarcodePng: (bookId: string, png: Uint8Array) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Wiki do mundo em PDF — a "bíblia do mundo" (diálogo "Salvar como"). */
    wikiPdf: (worldId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
  }
  /** Pasta de dados (Fase 4, 0.5.0). */
  dataDir: {
    /** Pasta atual, se é a padrão, tamanho, e aviso de fallback da abertura. */
    get: () => Promise<IpcResult<{ dataDir: string; isDefault: boolean; sizeBytes: number; notice: string | null }>>
    /** Abre o diálogo de pasta, migra os dados e reinicia o app. */
    choose: () => Promise<IpcResult<{ cancelled: boolean; dataDir?: string; filesCopied?: number; error?: string }>>
    /** Volta para a pasta padrão (migra de volta e reinicia o app). */
    reset: () => Promise<IpcResult<{ cancelled: boolean; dataDir?: string; filesCopied?: number; error?: string }>>
  }
  /** Metas diárias (0.6.1): a meta de hoje, com progresso e histórico de 7 dias. */
  dailyGoals: {
    today: () => Promise<IpcResult<DailyGoalToday>>
  }
  /** Rádio (0.6.1): músicas do PC e playlists do YouTube (0.6.2: lista). */
  radio: {
    /** Tudo que a tela do Rádio precisa numa só chamada. */
    state: () => Promise<IpcResult<RadioState>>
    /** Abre o seletor de arquivos de áudio e adiciona os escolhidos. */
    pickFiles: () => Promise<IpcResult<{ cancelled: boolean; added: RadioTrack[] }>>
    /** Tira uma música da lista (o arquivo no PC não é apagado). */
    removeTrack: (id: string) => Promise<IpcResult<void>>
    /** O arquivo da música ainda existe no PC? */
    checkTrack: (id: string) => Promise<IpcResult<{ exists: boolean }>>
    /** Valida o link, busca o nome da playlist e adiciona à lista. */
    addYoutube: (url: string) => Promise<IpcResult<YouTubePlaylist>>
    /** Tira uma playlist/vídeo da lista. */
    removeYoutube: (id: string) => Promise<IpcResult<void>>
    /** Renomeia uma playlist/vídeo da lista ('' volta a mostrar o id). */
    renameYoutube: (id: string, name: string) => Promise<IpcResult<YouTubePlaylist | null>>
    /** Busca o nome de uma playlist/vídeo na página dele (null sem título). */
    fetchYoutubeTitle: (url: string) => Promise<IpcResult<string | null>>
    /** Volume 0..1 — vale para as músicas do PC e para o YouTube. */
    setVolume: (volume: number) => Promise<IpcResult<void>>
    /** Lembra o que estava tocando, para continuar na próxima abertura. */
    setLastPlayed: (source: 'local' | 'youtube' | null, trackId?: string | null) => Promise<IpcResult<void>>
    /** Aleatório e repetir (0.6.12) — persistem entre aberturas, como o volume. */
    setPlaybackPrefs: (prefs: { shuffle: boolean; repeat: RadioRepeatMode }) => Promise<IpcResult<void>>
    /** Títulos dos vídeos da playlist pelo oEmbed, com cache no banco (0.6.12). */
    fetchYoutubeVideoTitles: (videoIds: string[]) => Promise<IpcResult<Record<string, string | null>>>
  }
  /** Configurações do app (0.6.1): chave/valor — tutorial visto, e o que o Rádio guarda. */
  appSettings: {
    get: (key: string) => Promise<IpcResult<string | null>>
    set: (key: string, value: string) => Promise<IpcResult<void>>
  }
  /** Atualização do app (0.6.13): Releases do GitHub, sem baixar/instalar sem clique. */
  updates: {
    /** Estado atual da atualização (versão instalada, status, progresso). */
    state: () => Promise<IpcResult<UpdateState>>
    /** Consulta o GitHub Releases agora; devolve o estado depois da consulta. */
    check: () => Promise<IpcResult<UpdateState>>
    /** Baixa a versão nova encontrada (só depois do clique do usuário). */
    download: () => Promise<IpcResult<UpdateState>>
    /** Reinicia instalando a atualização já baixada. */
    install: () => Promise<IpcResult<UpdateState>>
    /** Assina as mudanças de estado (progresso etc.); devolve o cancelamento. */
    onChanged: (listener: (state: UpdateState) => void) => () => void
  }
}

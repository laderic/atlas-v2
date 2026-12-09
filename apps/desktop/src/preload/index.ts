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
  worlds: {
    list: () => ipcRenderer.invoke(CHANNELS.worldsList),
    create: (input) => ipcRenderer.invoke(CHANNELS.worldsCreate, input),
    get: (id) => ipcRenderer.invoke(CHANNELS.worldsGet, id),
    stats: (id) => ipcRenderer.invoke(CHANNELS.worldsStats, id),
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
    updateSync: (id, patch) => ipcRenderer.sendSync(CHANNELS.cardsUpdateSync, id, patch) as boolean,
  },
  media: {
    get: (id) => ipcRenderer.invoke(CHANNELS.mediaGet, id),
    list: (worldId) => ipcRenderer.invoke(CHANNELS.mediaList, worldId),
    // `webUtils.getPathForFile` é o caminho sancionado pelo Electron para o
    // renderer obter o caminho de um arquivo escolhido pelo usuário.
    getPathForFile: (file) => webUtils.getPathForFile(file),
    store: (input) => ipcRenderer.invoke(CHANNELS.mediaStore, input),
    importUrl: (input) => ipcRenderer.invoke(CHANNELS.mediaImportUrl, input),
    remove: (id) => ipcRenderer.invoke(CHANNELS.mediaRemove, id),
    move: (id, folderId) => ipcRenderer.invoke(CHANNELS.mediaMove, id, folderId),
  },
  backup: {
    now: () => ipcRenderer.invoke(CHANNELS.backupNow),
    exportZip: (destPath) => ipcRenderer.invoke(CHANNELS.backupExport, destPath),
    importZip: (zipPath) => ipcRenderer.invoke(CHANNELS.backupImport, zipPath),
    verify: (zipPath) => ipcRenderer.invoke(CHANNELS.backupVerify, zipPath),
    exportDialog: () => ipcRenderer.invoke(CHANNELS.backupExportDialog),
    exportWorldDialog: (worldId) => ipcRenderer.invoke(CHANNELS.backupExportWorldDialog),
    importLegacyJson: (raw) => ipcRenderer.invoke(CHANNELS.backupImportLegacyJson, raw),
    importLegacyDb: (dbPath) => ipcRenderer.invoke(CHANNELS.backupImportLegacyDb, dbPath),
  },
}

contextBridge.exposeInMainWorld('atlas', api)

declare global {
  interface Window {
    atlas: AtlasApi
  }
}

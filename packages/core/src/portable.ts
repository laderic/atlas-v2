/**
 * Entry do núcleo para o mobile (0.7.0) — tudo que roda sem Node.
 *
 * O `index.ts` exporta também os serviços de desktop (better-sqlite3,
 * `node:fs`, adm-zip), que não existem no WebView do celular. O
 * `browser.ts` é o entry do renderer do desktop (só tipos e funções
 * puras de tela). Este entry é o do app mobile: os serviços de verdade
 * (mundos, cards, busca, transferência de mundo) sobre a interface
 * `SqliteDatabase`, que no celular é implementada pelo adaptador WASM.
 *
 * Regra: nada importado daqui pode importar `node:*`, better-sqlite3 ou
 * adm-zip, nem transitivamente. Se um serviço novo entrar, confira os
 * imports dele antes.
 */
export * from './types'
export * from './parseJson'
export * from './locales'
export * from './db/database'
export * from './db/initialize'
export * from './db/migrations'
export * from './services/appSettings'
export * from './services/birthdays'
export * from './services/boards'
export * from './services/books'
export * from './services/bookDesign'
export * from './services/bookLayout'
export * from './services/calendar'
export * from './services/cardVersions'
export * from './services/content'
export * from './services/dice'
export * from './services/gameTable'
export * from './services/gameTableNav'
export * from './services/generators'
export * from './services/rollTables'
export * from './services/wikiBlocks'
export * from './services/graph'
export * from './services/graphLayout'
export * from './services/secrets'
export * from './services/statistics'
export * from './services/review'
export * from './services/language'
export * from './services/languageTools'
export * from './services/repeatedWords'
export * from './services/cardBaseImages'
export * from './services/inventory'
export * from './services/links'
export * from './services/maps'
export * from './services/mediaLibrary'
export * from './services/paths'
export * from './services/store'
export * from './services/tags'
export * from './services/terrain'
export * from './services/terrainGrid'
export * from './services/terrainCoast'
export * from './services/terrainMeta'
export * from './services/timeline'
export * from './services/timelineVisual'
export * from './services/undo'
export * from './services/worldTransfer'
export * from './services/fogTools'
export * from './services/pointDraft'
export * from './services/mapScale'
export * from './services/autoLink'
export * from './services/cardViews'
export * from './services/cardBoards'

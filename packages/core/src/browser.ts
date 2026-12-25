/**
 * Entry do núcleo seguro para o navegador (renderer).
 *
 * O `index.ts` exporta tudo, inclusive serviços de Node (better-sqlite3,
 * `node:fs`, adm-zip) — o renderer NÃO pode importar dele, senão o bundle
 * do Vite tenta empacotar módulos de Node e o build quebra. O renderer
 * importa tipos de '@atlas/core' (apagados em compilação) e valores
 * (como `AutosaveBuffer`) só daqui, via '@atlas/core/browser'.
 */
export * from './types'
export * from './parseJson'
export * from './ipc'
export * from './locales'
export * from './services/autosave'
export * from './services/dailyGoals'
export * from './services/dice'
export * from './services/generators'
export * from './services/cardBaseImages'
export * from './services/graphLayout'
export * from './services/calendar'
export * from './services/timelineVisual'
export * from './services/content'
export * from './services/secrets'
export * from './services/formula'
export * from './services/sheets'
export * from './services/inventory'
export * from './services/mapPointer'
export * from './services/mediaList'
export * from './services/paths'
export * from './services/mapStamps'
export * from './services/sheetTemplates'
export * from './services/stampBrush'
export * from './services/terrainGrid'
export * from './services/terrainCoast'
export * from './services/terrainMeta'
export * from './services/youtube'
export * from './services/radioQueue'
export * from './services/pomodoro'
export * from './services/updater'
export * from './services/changelog'
export * from './services/bookDesign'
export * from './services/bookLayout'
export * from './services/repeatedWords'
export * from './services/languageTools'
export * from './services/fogTools'
export * from './services/pointDraft'

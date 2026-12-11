import type { SqliteDatabase } from '../db/database'
import type { WorldHomeData } from '../types'
import { getWorldStats } from './store'
import { listMapSummaries } from './maps'

/**
 * Home do mundo (0.6.0, Fase 5): tudo que a tela principal precisa numa
 * só chamada — estatísticas (contagens, recentes, fixados e destaques) e
 * os resumos dos mapas do mundo (para o mapa em destaque no centro).
 */
export function getWorldHome(db: SqliteDatabase, worldId: string): WorldHomeData {
  return {
    stats: getWorldStats(db, worldId),
    maps: listMapSummaries(db, worldId),
  }
}

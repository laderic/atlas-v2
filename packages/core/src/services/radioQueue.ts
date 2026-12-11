import type { RadioRepeatMode } from '../types'

/**
 * Fila de reprodução do Rádio (0.6.12): lógica pura, sem Node nem banco —
 * o renderer usa para as músicas do PC (aleatório, repetir, próxima e
 * anterior) e os testes exercitam sem player nenhum. O YouTube tem a
 * fila dele dentro do player embutido (`setShuffle`/`setLoop`); aqui é
 * só o lado local.
 *
 * A fila é uma lista de ÍNDICES na lista de faixas (`order`), na ordem
 * em que vão tocar, e `position` é onde a faixa atual está nessa ordem.
 * Sem aleatório, a ordem é a da tela; com aleatório, a faixa atual fica
 * na frente e o resto é embaralhado — ligar o aleatório no meio de uma
 * música não troca a música, só o que vem depois.
 */

/** Ordem de reprodução: natural, ou atual na frente + resto embaralhado. */
export function buildQueueOrder(length: number, currentIndex: number, shuffle: boolean, rng: () => number = Math.random): number[] {
  if (length <= 0) return []
  const current = Math.min(Math.max(currentIndex, 0), length - 1)
  if (!shuffle) return Array.from({ length }, (_, i) => i)
  const rest = Array.from({ length }, (_, i) => i).filter((i) => i !== current)
  // Fisher–Yates com o rng injetável (testes usam um rng fixo).
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [current, ...rest]
}

/** Onde a faixa `index` está dentro da ordem (0 quando não está). */
export function queuePositionOf(order: number[], index: number): number {
  const pos = order.indexOf(index)
  return pos >= 0 ? pos : 0
}

export type QueueAdvance =
  /** Toca a faixa `index` (posição `position` na ordem). */
  | { kind: 'track'; index: number; position: number }
  /** Repete a faixa atual do começo (repetir uma, fim natural da faixa). */
  | { kind: 'restart'; index: number; position: number }
  /** A fila acabou e não repete: para de tocar. */
  | { kind: 'stop' }

/**
 * Avança a fila. `auto` = a faixa terminou sozinha; manual = botão
 * "Próxima". Regras, como nos players de verdade:
 * - repetir uma só vale no fim natural — apertar "Próxima" avança mesmo
 *   com repetir uma ligado;
 * - no fim da fila, repetir tudo volta para a primeira; sem repetir, o
 *   fim natural para, mas o botão "Próxima" dá a volta (como sempre foi
 *   no Rádio).
 */
export function advanceQueue(order: number[], position: number, repeat: RadioRepeatMode, auto: boolean): QueueAdvance {
  if (order.length === 0) return { kind: 'stop' }
  const pos = Math.min(Math.max(position, 0), order.length - 1)
  if (auto && repeat === 'one') return { kind: 'restart', index: order[pos], position: pos }
  if (pos + 1 < order.length) return { kind: 'track', index: order[pos + 1], position: pos + 1 }
  if (repeat === 'all' || !auto) return { kind: 'track', index: order[0], position: 0 }
  return { kind: 'stop' }
}

/** Volta uma faixa na fila (botão "Anterior" — dá a volta no começo). */
export function previousQueue(order: number[], position: number): { index: number; position: number } | null {
  if (order.length === 0) return null
  const pos = Math.min(Math.max(position, 0), order.length - 1)
  const prev = (pos - 1 + order.length) % order.length
  return { index: order[prev], position: prev }
}

/** Próximo modo do botão de repetir: desligado → tudo → uma → desligado. */
export function nextRepeatMode(mode: RadioRepeatMode): RadioRepeatMode {
  return mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off'
}

/** Tempo para a barra de progresso: 65 → "1:05", 3725 → "1:02:05". */
export function formatRadioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const s = total % 60
  const m = Math.floor(total / 60) % 60
  const h = Math.floor(total / 3600)
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

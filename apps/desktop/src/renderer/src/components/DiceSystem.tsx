import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CONVENTIONAL_DICE_KINDS,
  DICE_KINDS,
  DICE_SIDES,
  SPECIAL_DICE_FACES,
  SPECIAL_DICE_KINDS,
  isSpecialDiceKind,
  specialDiceSymbols,
  summarizeDiceSymbols,
} from '@atlas/core/browser'
import type { DiceKind, DiceRoll, DiceRollItem, SpecialDiceFace } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { allSettled, launchDice, separateDice, stepDice, type DiceBody } from '../lib/dicePhysics'
import { diceClacksPlayed, playDiceClack, playDiceThrow } from '../lib/diceSound'
import { useDice } from '../store/dice'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { ConfirmDialog } from './ConfirmDialog'
import { GeneratorsSection } from './GeneratorsSection'
import { LoadingState } from './LoadingState'

/**
 * Sistema de dados (0.6.24, pedido do laderic): opção de ativar, uma
 * bolinha flutuante menor sobre a tela (arrastável, posição salva) que
 * ao passar o mouse abre o menu radial com d20, d12, d10, d8, d6, d4,
 * d100 e, numa parte separada, o dado especial (sucesso, fracasso ou
 * mudança). Dá para escolher quantos dados jogar e tirar quantidade,
 * com modificador, limpar e repetir a última jogada.
 *
 * Ao jogar, os dados são lançados na tela girando como dado de RPG,
 * com física 2D (lib/dicePhysics): colidem uns com os outros e
 * ricocheteiam para os lados, batem nas bordas da área de jogo e o
 * atrito para tudo sem sobreposição, mostrando os valores sorteados
 * (o sorteio de verdade acontece no núcleo e já fica no histórico).
 * Depois de alguns segundos, somem. A aba Dados na barra lateral tem
 * o mesmo montar-e-jogar e o histórico com data, horário, quais dados
 * foram jogados e o resultado.
 */

const BALL_SIZE = 48
const MENU_SIZE = 348
const RADIAL_RADIUS = 124

export function dieLabel(kind: DiceKind): string {
  if (kind === 'especial') return '★'
  return kind.replace('especial-', '')
}

/** Nome do dado para a tela: "d20", "Especial d6"… */
export function dieName(kind: DiceKind, specialLabel: string): string {
  if (kind === 'especial') return specialLabel
  if (isSpecialDiceKind(kind)) return `${specialLabel} ${dieLabel(kind)}`
  return kind
}

/** Resumo da jogada montada, ex.: "2d20 + 1d6 + 3". */
function selectionSummary(
  selection: { kind: DiceKind; count: number }[],
  modifier: number,
  specialLabel: string,
): string {
  const parts = selection.map((e) =>
    isSpecialDiceKind(e.kind) || e.kind === 'especial'
      ? `${e.count} ${dieName(e.kind, specialLabel).toLowerCase()}`
      : `${e.count}${e.kind}`,
  )
  if (modifier !== 0) parts.push(modifier > 0 ? String(modifier) : `− ${Math.abs(modifier)}`)
  return parts.join(' + ').replace(/\+ −/g, '−')
}

/* ---------------- desenho do dado ---------------- */

const DIE_POLYGONS: Record<DiceKind, string> = {
  d4: '50,6 94,88 6,88',
  d6: '14,14 86,14 86,86 14,86',
  d8: '50,4 92,50 50,96 8,50',
  d10: '50,4 90,38 50,96 10,38',
  d12: '50,5 93,36 77,90 23,90 7,36',
  d20: '50,4 90,27 90,73 50,96 10,73 10,27',
  d100: '50,4 82,18 96,50 82,82 50,96 18,82 4,50 18,18',
  'especial-d6': '14,14 86,14 86,86 14,86',
  'especial-d10': '50,4 90,38 50,96 10,38',
  'especial-d12': '50,5 93,36 77,90 23,90 7,36',
  especial: '50,4 62,38 96,50 62,62 50,96 38,62 4,50 38,38',
}

/**
 * Os 3 símbolos do Assimilação, desenhados a partir das imagens do
 * laderic: sucesso é a máscara redonda de chifrinhos, fracasso é o
 * rosto quadrado de olhos claros e mudança é o Y de chifres. Traço
 * cheio em tinta sobre o dourado do dado especial.
 */
export function SpecialSymbol({ symbol, size = 24 }: { symbol: SpecialDiceFace; size?: number }) {
  const ink = 'var(--accent-ink)'
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden data-special-symbol={symbol}>
      {symbol === 'sucesso' && (
        <>
          <path d="M22 34 L14 12 L36 24 Z" fill={ink} />
          <path d="M78 34 L86 12 L64 24 Z" fill={ink} />
          <ellipse cx="50" cy="56" rx="34" ry="38" fill={ink} />
          <circle cx="37" cy="50" r="6" fill="var(--tag)" />
          <circle cx="63" cy="50" r="6" fill="var(--tag)" />
          <path d="M50 58 L60 72 L50 84 L40 72 Z" fill="var(--tag)" />
        </>
      )}
      {symbol === 'fracasso' && (
        <>
          <path d="M24 26 L18 8 L38 18 Z" fill={ink} />
          <path d="M76 26 L82 8 L62 18 Z" fill={ink} />
          <rect x="18" y="22" width="64" height="62" rx="8" fill={ink} />
          <rect x="30" y="44" width="14" height="14" fill="var(--tag)" />
          <rect x="56" y="44" width="14" height="14" fill="var(--tag)" />
        </>
      )}
      {symbol === 'mudanca' && (
        <path
          d="M8 14 C26 30 38 40 44 52 L44 92 L56 92 L56 52 C62 40 74 30 92 14 L84 38 C74 48 64 54 56 58 L44 58 C36 54 26 48 16 38 Z"
          fill={ink}
        />
      )}
    </svg>
  )
}

/** Fileira de símbolos de uma face (vazia = face em branco, nada). */
export function SymbolRow({ symbols, size = 24 }: { symbols: SpecialDiceFace[]; size?: number }) {
  return (
    <span className="inline-flex items-center justify-center gap-0.5" data-symbol-row={symbols.join(',')}>
      {symbols.map((symbol, i) => (
        <SpecialSymbol key={i} symbol={symbol} size={size} />
      ))}
    </span>
  )
}

/**
 * Um dado desenhado no estilo pergaminho do Atlas: forma reconhecível
 * por tipo (d20 com cara de d20, d6 quadrado…), o especial em estrela
 * dourada. `label` é o que vai no meio (tipo ou valor sorteado).
 */
export function DieShape({
  kind,
  label,
  symbols,
  size,
  dimmed = false,
}: {
  kind: DiceKind
  label?: string
  /** Símbolos da face (especiais); presente = desenha símbolos, não texto. */
  symbols?: SpecialDiceFace[]
  size: number
  dimmed?: boolean
}) {
  const special = kind === 'especial' || isSpecialDiceKind(kind)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
      style={{ filter: 'drop-shadow(0 3px 6px rgb(0 0 0 / 0.35))', opacity: dimmed ? 0.55 : 1 }}
    >
      <polygon
        points={DIE_POLYGONS[kind]}
        fill={special ? 'var(--tag)' : 'var(--raised)'}
        stroke={special ? 'var(--accent)' : 'var(--accent)'}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {kind === 'd20' && (
        <polygon points="50,24 74,66 26,66" fill="none" stroke="var(--line)" strokeWidth="3" strokeLinejoin="round" />
      )}
      {kind === 'd8' && <path d="M8 50 H92" stroke="var(--line)" strokeWidth="3" />}
      {kind === 'd10' && <path d="M10 38 H90 M50 4 V96" stroke="var(--line)" strokeWidth="2.5" fill="none" />}
      {symbols ? (
        <g
          transform={`translate(${50 - (symbols.length * Math.min(30, 84 / Math.max(1, symbols.length))) / 2} ${
            50 - Math.min(30, 84 / Math.max(1, symbols.length)) / 2
          })`}
        >
          {symbols.map((symbol, i) => {
            const unit = Math.min(30, 84 / Math.max(1, symbols.length))
            return (
              <g key={i} transform={`translate(${i * unit} 0) scale(${unit / 100})`}>
                <SpecialSymbol symbol={symbol} size={100} />
              </g>
            )
          })}
        </g>
      ) : (
        <text
          x="50"
          y="56"
          textAnchor="middle"
          dominantBaseline="middle"
          fontFamily="var(--font-serif)"
          fontWeight="700"
          fontSize={(label ?? '').length > 4 ? 15 : (label ?? '').length > 2 ? 26 : 34}
          fill={special ? 'var(--accent-ink)' : 'var(--text)'}
        >
          {label}
        </text>
      )}
    </svg>
  )
}

/* ---------------- animação da jogada (física) ---------------- */

function diceSizeFor(count: number): number {
  if (count <= 4) return 88
  if (count <= 8) return 76
  if (count <= 12) return 66
  if (count <= 20) return 56
  return 46
}

/**
 * Os dados jogados na tela: nascem perto da bolinha voando para o meio
 * da mesa, giram mostrando faces trocando, colidem e ricocheteiam
 * (física 2D), param sem se sobrepor mostrando os valores sorteados,
 * ficam alguns segundos e desaparecem.
 */
function DiceOverlay({ roll, origin }: { roll: DiceRoll; origin: { x: number; y: number } }) {
  const t = useT()
  const dismiss = useDice((s) => s.dismissOverlay)
  const [frame, setFrame] = useState(0)
  const [phase, setPhase] = useState<'rolling' | 'settled' | 'fading'>('rolling')
  const bodiesRef = useRef<DiceBody[]>([])
  const arenaRef = useRef({ width: 800, height: 600, offsetX: 0, offsetY: 0 })
  const size = diceSizeFor(roll.items.length)

  useEffect(() => {
    const margin = 58
    const offsetX = 72
    const offsetY = 64
    const arena = {
      width: Math.max(320, window.innerWidth - offsetX - margin),
      height: Math.max(280, window.innerHeight - offsetY - margin),
      offsetX,
      offsetY,
    }
    arenaRef.current = arena
    const radius = size * 0.44
    const soundOn = useDice.getState().soundEnabled
    if (soundOn) playDiceThrow(roll.items.length)
    bodiesRef.current = launchDice(roll.items.length, radius, arena, {
      x: Math.min(Math.max(origin.x - offsetX, radius + 8), arena.width - radius - 8),
      y: Math.min(Math.max(origin.y - offsetY, radius + 8), arena.height - radius - 8),
    })

    let raf = 0
    let last = performance.now()
    const started = last
    let settleTimer = 0
    let fadeTimer = 0
    let dismissTimer = 0
    let finished = false

    const finish = () => {
      if (finished) return
      finished = true
      separateDice(bodiesRef.current, arena)
      // Endireita cada dado para o valor ler sem virar a cabeça.
      for (const body of bodiesRef.current) {
        body.angle = Math.round(body.angle / 360) * 360
        body.va = 0
        body.settled = true
      }
      setPhase('settled')
      setFrame((f) => f + 1)
      fadeTimer = window.setTimeout(() => setPhase('fading'), 4200)
      dismissTimer = window.setTimeout(dismiss, 4900)
    }

    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      const elapsed = now - started
      // Na reta final o atrito aperta, para 12 dados não rolarem para sempre.
      const brake = elapsed > 1500 ? 2.4 : 1
      // Subpassos: com velocidade alta, um passo só atravessaria o
      // outro dado sem colidir.
      const steps = 3
      const impacts: number[] = []
      for (let i = 0; i < steps; i++) impacts.push(...stepDice(bodiesRef.current, arena, dt / steps, brake))
      if (soundOn && impacts.length > 0) {
        // Só as batidas mais fortes do quadro soam (o módulo também
        // limita a cadência): muitos dados não viram metralhadora.
        impacts.sort((a, b) => b - a)
        for (const impact of impacts.slice(0, 2)) playDiceClack(impact)
      }
      setFrame((f) => f + 1)
      if ((elapsed > 850 && allSettled(bodiesRef.current)) || elapsed > 2800) {
        finish()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(settleTimer)
      window.clearTimeout(fadeTimer)
      window.clearTimeout(dismissTimer)
    }
    // A animação é desta jogada; trocar de jogada remonta pelo key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roll.id])

  const arena = arenaRef.current
  const bodies = bodiesRef.current
  // Face mostrada enquanto gira: troca rápido; dado que já parou (ou a
  // jogada assentou) mostra o valor sorteado de verdade.
  const faceLabel = (item: DiceRollItem, index: number): string => {
    const body = bodies[index]
    const stopped = phase !== 'rolling' || (body?.settled && frame > 40)
    if (stopped) return String(item.value ?? '')
    const sides = DICE_SIDES[item.kind as Exclude<DiceKind, 'especial'>]
    return String(1 + ((frame * 7 + index * 13) % sides))
  }

  // Face dos especiais: girando, os símbolos trocam pelas faces da
  // tabela; parado, mostra os símbolos sorteados (ou em branco).
  const faceSymbols = (item: DiceRollItem, index: number): SpecialDiceFace[] => {
    const body = bodies[index]
    const stopped = phase !== 'rolling' || (body?.settled && frame > 40)
    if (item.kind === 'especial') {
      return stopped ? item.symbols : [SPECIAL_DICE_FACES[(frame + index * 2) % SPECIAL_DICE_FACES.length]]
    }
    if (stopped) return item.symbols
    const sides = DICE_SIDES[item.kind as Exclude<DiceKind, 'especial'>]
    return specialDiceSymbols(item.kind, 1 + ((frame + index * 3) % sides))
  }

  const symbolSummary = summarizeDiceSymbols(roll.items)
  const summaryText = symbolSummary
    ? SPECIAL_DICE_FACES.filter((f) => symbolSummary[f] > 0)
        .map((f) => `${symbolSummary[f]}× ${t(`dice.face.${f}`)}`)
        .join(' · ')
    : ''

  return (
    <div
      data-dice-overlay
      data-phase={phase}
      data-dice-sound-clacks={diceClacksPlayed()}
      className="pointer-events-none fixed inset-0 z-40 transition-opacity duration-700"
      style={{ opacity: phase === 'fading' ? 0 : 1 }}
      aria-live="polite"
      aria-label={
        [roll.total !== null ? t('dice.resultTotal', { total: roll.total }) : '', summaryText]
          .filter(Boolean)
          .join(' · ') || t('dice.nothing')
      }
    >
      {roll.items.map((item, index) => {
        const body = bodies[index]
        if (!body) return null
        return (
          <div
            key={index}
            data-dice-body={item.kind}
            className="absolute"
            style={{
              left: arena.offsetX + body.x - size / 2,
              top: arena.offsetY + body.y - size / 2,
              width: size,
              height: size,
              transform: `rotate(${body.angle}deg)`,
              transition: phase === 'settled' ? 'transform 260ms ease-out, left 260ms ease-out, top 260ms ease-out' : undefined,
            }}
          >
            {isSpecialDiceKind(item.kind) || item.kind === 'especial' ? (
              <DieShape kind={item.kind} symbols={faceSymbols(item, index)} size={size} />
            ) : (
              <DieShape kind={item.kind} label={faceLabel(item, index)} size={size} />
            )}
          </div>
        )
      })}
      {phase !== 'rolling' && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 rounded-xl border border-line bg-panel px-5 py-3 text-center shadow-lg">
          {roll.total !== null && (
            <p className="font-serif text-2xl">
              {t('dice.total')}: <strong>{roll.total}</strong>
              {roll.modifier !== 0 && (
                <span className="ml-2 text-sm text-muted">
                  ({t('dice.modifierLabel', { modifier: roll.modifier > 0 ? `+${roll.modifier}` : roll.modifier })})
                </span>
              )}
            </p>
          )}
          {symbolSummary && (
            <p className="flex items-center justify-center gap-3 font-serif text-lg" data-dice-symbol-summary>
              {SPECIAL_DICE_FACES.filter((f) => symbolSummary[f] > 0).map((f) => (
                <span key={f} className="inline-flex items-center gap-1">
                  <SpecialSymbol symbol={f} size={22} />
                  {symbolSummary[f]}× {t(`dice.face.${f}`)}
                </span>
              ))}
              {summaryText === '' && <span>{t('dice.nothing')}</span>}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------------- bolinha flutuante + menu radial ---------------- */

export function DiceBall({ worldId }: { worldId: string }) {
  const t = useT()
  const enabled = useDice((s) => s.enabled)
  const loaded = useDice((s) => s.loaded)
  const pos = useDice((s) => s.pos)
  const setPos = useDice((s) => s.setPos)
  const counts = useDice((s) => s.counts)
  const modifier = useDice((s) => s.modifier)
  const addDie = useDice((s) => s.addDie)
  const setModifier = useDice((s) => s.setModifier)
  const clearSelection = useDice((s) => s.clearSelection)
  const lastSelection = useDice((s) => s.lastSelection)
  const overlayRoll = useDice((s) => s.overlayRoll)
  const rolling = useDice((s) => s.rolling)
  const [open, setOpen] = useState(false)
  const [specialOpen, setSpecialOpen] = useState(false)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  const closeTimer = useRef(0)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null)

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!enabled) {
      setOpen(false)
      setSpecialOpen(false)
    }
  }, [enabled])

  const ballPos = useMemo(() => {
    // Nasce na direita, acima do canto dos toasts (que cobririam os
    // dados de baixo do radial) — e dá para arrastar para onde quiser.
    const fallback = { x: viewport.width - BALL_SIZE - 28, y: viewport.height - BALL_SIZE - 248 }
    const raw = dragPos ?? pos ?? fallback
    return {
      x: Math.min(Math.max(raw.x, 4), Math.max(4, viewport.width - BALL_SIZE - 4)),
      y: Math.min(Math.max(raw.y, 4), Math.max(4, viewport.height - BALL_SIZE - 4)),
    }
  }, [dragPos, pos, viewport])

  if (!loaded || !enabled) return null

  const selection = DICE_KINDS.filter((kind) => counts[kind] > 0).map((kind) => ({ kind, count: counts[kind] }))
  const totalDice = selection.reduce((sum, e) => sum + e.count, 0)

  const menuLeft = Math.min(Math.max(ballPos.x + BALL_SIZE / 2 - MENU_SIZE / 2, 6), Math.max(6, viewport.width - MENU_SIZE - 6))
  const menuTop = Math.min(Math.max(ballPos.y + BALL_SIZE / 2 - MENU_SIZE / 2, 6), Math.max(6, viewport.height - MENU_SIZE - 6))

  const openMenu = () => {
    window.clearTimeout(closeTimer.current)
    if (!dragRef.current) setOpen(true)
  }
  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      setOpen(false)
      setSpecialOpen(false)
    }, 700)
  }

  const doRoll = async () => {
    setOpen(false)
    await useDice.getState().roll(worldId)
  }
  const doRepeat = async () => {
    setOpen(false)
    await useDice.getState().repeat(worldId)
  }

  return (
    <>
      {overlayRoll && (
        <DiceOverlay
          key={overlayRoll.id}
          roll={overlayRoll}
          origin={{ x: ballPos.x + BALL_SIZE / 2, y: ballPos.y + BALL_SIZE / 2 }}
        />
      )}
      <div
        data-dice-ball-wrap
        className="fixed z-40"
        style={
          open
            ? { left: menuLeft, top: menuTop, width: MENU_SIZE, height: MENU_SIZE }
            : { left: ballPos.x, top: ballPos.y, width: BALL_SIZE, height: BALL_SIZE }
        }
        onMouseEnter={openMenu}
        onMouseMove={openMenu}
        onMouseLeave={scheduleClose}
      >
        {open && (
          <>
            {/* Fundo do radial: círculo translúcido atrás dos dados. */}
            <div
              className="absolute rounded-full border border-line bg-panel/90 shadow-lg"
              style={{ inset: 6, backdropFilter: 'blur(2px)' }}
              aria-hidden
            />
            {[...CONVENTIONAL_DICE_KINDS, 'especial' as DiceKind].map((kind, index) => {
              const angle = (-90 + index * 45) * (Math.PI / 180)
              const cx = MENU_SIZE / 2 + Math.cos(angle) * RADIAL_RADIUS
              const cy = MENU_SIZE / 2 + Math.sin(angle) * RADIAL_RADIUS
              const isSpecialOption = kind === 'especial'
              const count = isSpecialOption
                ? SPECIAL_DICE_KINDS.reduce((sum, k) => sum + counts[k], 0)
                : counts[kind]
              const label = isSpecialOption ? t('dice.specialSection') : kind
              return (
                <div
                  key={kind}
                  className="absolute"
                  style={{ left: cx - 33, top: cy - 33, width: 66, height: 66 }}
                  onMouseEnter={isSpecialOption ? () => setSpecialOpen(true) : undefined}
                >
                  <button
                    data-dice-kind={kind}
                    className="relative block rounded-full"
                    title={`${label}${isSpecialOption ? ` — ${t('dice.specialHint')}` : ''}`}
                    aria-label={isSpecialOption ? label : t('dice.addOne', { die: label })}
                    aria-expanded={isSpecialOption ? specialOpen : undefined}
                    onClick={() => (isSpecialOption ? setSpecialOpen((v) => !v) : addDie(kind, 1))}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      if (!isSpecialOption) addDie(kind, -1)
                    }}
                  >
                    <DieShape kind={kind} label={isSpecialOption ? '★' : kind} size={66} dimmed={count === 0} />
                    {count > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1 text-sm font-bold text-accent-ink shadow">
                        {count}
                      </span>
                    )}
                  </button>
                  {!isSpecialOption && count > 0 && (
                    <button
                      data-dice-remove={kind}
                      className="absolute -bottom-1 -left-1 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-raised text-base font-bold shadow"
                      title={t('dice.removeOne', { die: label })}
                      aria-label={t('dice.removeOne', { die: label })}
                      onClick={() => addDie(kind, -1)}
                    >
                      −
                    </button>
                  )}
                </div>
              )
            })}
            {/* Submenu do Especial (0.6.25): ao colocar o mouse na opção
                Especial aparecem os 3 dados do Assimilação para somar
                quantidade como os outros. Fica abaixo do círculo, ou
                acima quando o menu está encostado no fim da tela. */}
            {specialOpen && (
              <div
                data-dice-special-menu
                className="absolute left-1/2 flex -translate-x-1/2 items-start gap-2 rounded-2xl border border-line bg-panel/95 p-2 shadow-lg"
                style={
                  menuTop + MENU_SIZE / 2 > viewport.height / 2
                    ? { top: -92 }
                    : { top: MENU_SIZE + 8 }
                }
              >
                {SPECIAL_DICE_KINDS.map((kind) => {
                  const count = counts[kind]
                  const label = dieName(kind, t('dice.special'))
                  return (
                    <div key={kind} className="relative" style={{ width: 62 }}>
                      <button
                        data-dice-kind={kind}
                        className="relative block rounded-full"
                        title={`${label} — ${t('dice.specialHint')}`}
                        aria-label={t('dice.addOne', { die: label })}
                        onClick={() => addDie(kind, 1)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          addDie(kind, -1)
                        }}
                      >
                        <DieShape kind={kind} label={dieLabel(kind)} size={62} dimmed={count === 0} />
                        {count > 0 && (
                          <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1 text-sm font-bold text-accent-ink shadow">
                            {count}
                          </span>
                        )}
                      </button>
                      <p className="mt-0.5 text-center text-[11px] font-medium leading-tight">{label}</p>
                      {count > 0 && (
                        <button
                          data-dice-remove={kind}
                          className="absolute -bottom-1 -left-1 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-raised text-base font-bold shadow"
                          title={t('dice.removeOne', { die: label })}
                          aria-label={t('dice.removeOne', { die: label })}
                          onClick={() => addDie(kind, -1)}
                        >
                          −
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {/* Centro do radial: jogada montada, modificador e ações. */}
            <div
              className="absolute flex flex-col items-center gap-1.5 text-center"
              style={{ left: MENU_SIZE / 2 - 84, top: MENU_SIZE / 2 - 88, width: 168 }}
            >
              <p className="font-serif text-base leading-tight">{t('dice.menuTitle')}</p>
              <p className="min-h-5 text-sm font-medium" data-dice-summary>
                {totalDice > 0 ? selectionSummary(selection, modifier, t('dice.special')) : t('dice.noSelection')}
              </p>
              <div className="flex items-center gap-1" aria-label={t('dice.modifier')}>
                <button
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-raised font-bold"
                  aria-label={t('dice.modifierDown')}
                  onClick={() => setModifier(modifier - 1)}
                >
                  −
                </button>
                <span className="whitespace-nowrap text-xs text-muted">
                  {t('dice.modifier')} {modifier > 0 ? `+${modifier}` : modifier}
                </span>
                <button
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-raised font-bold"
                  aria-label={t('dice.modifierUp')}
                  onClick={() => setModifier(modifier + 1)}
                >
                  +
                </button>
              </div>
              <button
                data-dice-roll
                className="btn btn-primary btn-sm w-full"
                disabled={totalDice === 0 || rolling}
                onClick={() => void doRoll()}
              >
                {rolling
                  ? t('dice.rolling')
                  : totalDice === 1
                    ? t('dice.rollOne')
                    : totalDice > 1
                      ? t('dice.rollCount', { count: totalDice })
                      : t('dice.roll')}
              </button>
              <div className="flex gap-1">
                <button className="btn btn-ghost btn-sm" disabled={totalDice === 0 && modifier === 0} onClick={clearSelection}>
                  {t('dice.clearSelection')}
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={!lastSelection || rolling}
                  title={t('dice.repeat')}
                  onClick={() => void doRepeat()}
                >
                  ↻
                </button>
              </div>
            </div>
          </>
        )}

        {/* A bolinha em si: menor que a do app de trabalho, arrastável. */}
        <button
          data-dice-ball
          className="absolute flex items-center justify-center rounded-full border border-line bg-panel shadow-lg"
          style={{
            left: open ? ballPos.x - menuLeft : 0,
            top: open ? ballPos.y - menuTop : 0,
            width: BALL_SIZE,
            height: BALL_SIZE,
            cursor: dragPos ? 'grabbing' : 'grab',
            touchAction: 'none',
            opacity: open ? 0.35 : 1,
          }}
          title={`${t('dice.ballLabel')} · ${t('dice.ballHint')}`}
          aria-label={t('dice.ballLabel')}
          onPointerDown={(e) => {
            ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
            dragRef.current = { startX: e.clientX, startY: e.clientY, origX: ballPos.x, origY: ballPos.y, moved: false }
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current
            if (!drag) return
            const dx = e.clientX - drag.startX
            const dy = e.clientY - drag.startY
            if (!drag.moved && Math.hypot(dx, dy) < 5) return
            drag.moved = true
            setOpen(false)
            setDragPos({ x: drag.origX + dx, y: drag.origY + dy })
          }}
          onPointerUp={() => {
            const drag = dragRef.current
            dragRef.current = null
            if (drag?.moved && dragPos) setPos(ballPos)
            setDragPos(null)
          }}
          onClick={() => {
            // Clique (sem arrastar) também abre/fecha, para quem não
            // quer depender do hover.
            if (!dragPos) setOpen((v) => !v)
          }}
        >
          <DieShape kind="d20" label="20" size={34} />
        </button>
      </div>
    </>
  )
}

/* ---------------- aba Dados ---------------- */

function HistoryItem({ roll }: { roll: DiceRoll }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const when = new Date(roll.createdAt)
  const date = when.toLocaleDateString(locale)
  const time = when.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return (
    <li className="card-surface flex flex-wrap items-center gap-x-4 gap-y-2 p-4" data-dice-history-item>
      <div className="min-w-36">
        <p className="text-sm font-medium">{t('dice.when', { date, time })}</p>
        {roll.modifier !== 0 && (
          <p className="text-xs text-muted">
            {t('dice.modifierLabel', { modifier: roll.modifier > 0 ? `+${roll.modifier}` : roll.modifier })}
          </p>
        )}
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {roll.label && (
          <span className="rounded-lg bg-raised px-2 py-1 text-sm" data-dice-history-label>
            🎲 {roll.label}
          </span>
        )}
        {roll.items.map((item, index) => (
          <span
            key={index}
            className="flex items-center gap-1.5 rounded-lg bg-raised px-2 py-1 text-sm"
            title={dieName(item.kind, t('dice.special'))}
          >
            <DieShape kind={item.kind} label={dieLabel(item.kind)} size={26} />
            {isSpecialDiceKind(item.kind) || item.kind === 'especial' ? (
              item.symbols.length > 0 ? (
                <SymbolRow symbols={item.symbols} size={20} />
              ) : (
                <strong className="text-muted">{t('dice.nothing')}</strong>
              )
            ) : (
              <strong>{item.value}</strong>
            )}
          </span>
        ))}
      </div>
      {(() => {
        const summary = summarizeDiceSymbols(roll.items)
        return summary ? (
          <p className="flex items-center gap-3 font-serif text-lg" data-dice-symbol-summary>
            {SPECIAL_DICE_FACES.filter((f) => summary[f] > 0).map((f) => (
              <span key={f} className="inline-flex items-center gap-1">
                <SpecialSymbol symbol={f} size={20} />
                {summary[f]}× {t(`dice.face.${f}`)}
              </span>
            ))}
            {SPECIAL_DICE_FACES.every((f) => summary[f] === 0) && <span>{t('dice.nothing')}</span>}
          </p>
        ) : null
      })()}
      {roll.total !== null && (
        <p className="font-serif text-xl">
          {t('dice.total')}: <strong>{roll.total}</strong>
        </p>
      )}
    </li>
  )
}

export function DiceView({ worldId }: { worldId: string }) {
  const t = useT()
  const enabled = useDice((s) => s.enabled)
  const soundEnabled = useDice((s) => s.soundEnabled)
  const counts = useDice((s) => s.counts)
  const modifier = useDice((s) => s.modifier)
  const addDie = useDice((s) => s.addDie)
  const setModifier = useDice((s) => s.setModifier)
  const clearSelection = useDice((s) => s.clearSelection)
  const lastSelection = useDice((s) => s.lastSelection)
  const rolling = useDice((s) => s.rolling)
  const historyTick = useDice((s) => s.historyTick)
  const [history, setHistory] = useState<DiceRoll[] | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    let alive = true
    void safeCall(t('dice.loadError'), () => window.atlas.dice.history(worldId))
      .then((rolls) => {
        if (alive) setHistory(rolls)
      })
      .catch(() => {
        if (alive) setHistory([])
      })
    return () => {
      alive = false
    }
    // `t` muda a cada render; a recarga é por mundo/jogada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, historyTick])

  const selection = DICE_KINDS.filter((kind) => counts[kind] > 0).map((kind) => ({ kind, count: counts[kind] }))
  const totalDice = selection.reduce((sum, e) => sum + e.count, 0)
  const conventional = CONVENTIONAL_DICE_KINDS

  const toggleEnabled = async () => {
    const next = !enabled
    await useDice.getState().setEnabled(next)
    useUi.getState().showToast(next ? t('dice.enabledToast') : t('dice.disabledToast'))
  }

  const dieRow = (kind: DiceKind) => {
    const label = dieName(kind, t('dice.special'))
    return (
      <div key={kind} className="flex items-center gap-3 rounded-lg bg-raised px-3 py-2">
        <DieShape kind={kind} label={dieLabel(kind)} size={40} dimmed={counts[kind] === 0} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{label}</p>
          {isSpecialDiceKind(kind) && (
            <p className="flex items-center gap-1 text-xs text-muted">
              <SymbolRow symbols={SPECIAL_DICE_FACES} size={14} />
            </p>
          )}
        </div>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-panel text-lg font-bold"
          aria-label={t('dice.removeOne', { die: label })}
          disabled={counts[kind] === 0}
          onClick={() => addDie(kind, -1)}
        >
          −
        </button>
        <span className="w-8 text-center font-serif text-lg" aria-label={t('dice.countAria', { die: label })}>
          {counts[kind]}
        </span>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-panel text-lg font-bold"
          aria-label={t('dice.addOne', { die: label })}
          onClick={() => addDie(kind, 1)}
        >
          +
        </button>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto">
      <div>
        <h2 className="font-serif text-2xl">{t('dice.title')}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">{t('dice.intro')}</p>
      </div>

      <section className="card-surface flex flex-wrap items-center gap-4 p-5" aria-label={t('dice.enable')}>
        <button
          data-dice-toggle
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${enabled ? 'bg-accent' : 'bg-raised'}`}
          role="switch"
          aria-checked={enabled}
          aria-label={t('dice.enable')}
          onClick={() => void toggleEnabled()}
        >
          <span
            className="absolute top-1 h-6 w-6 rounded-full bg-panel shadow transition-all"
            style={{ left: enabled ? 26 : 4 }}
          />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t('dice.enable')}</p>
          <p className="text-sm text-muted">{t('dice.enableHint')}</p>
        </div>
        <div className="flex w-full items-center gap-4 border-t border-line pt-4">
          <button
            data-dice-sound-toggle
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${soundEnabled ? 'bg-accent' : 'bg-raised'}`}
            role="switch"
            aria-checked={soundEnabled}
            aria-label={t('dice.sound')}
            onClick={() => void useDice.getState().setSoundEnabled(!soundEnabled)}
          >
            <span
              className="absolute top-1 h-6 w-6 rounded-full bg-panel shadow transition-all"
              style={{ left: soundEnabled ? 26 : 4 }}
            />
          </button>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('dice.sound')}</p>
            <p className="text-sm text-muted">{t('dice.soundHint')}</p>
          </div>
        </div>
      </section>

      <section className="card-surface flex flex-col gap-4 p-5" aria-label={t('dice.menuTitle')}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{conventional.map(dieRow)}</div>
        <div>
          <h3 className="mb-1 font-serif text-lg">{t('dice.specialSection')}</h3>
          <p className="mb-2 text-sm text-muted">{t('dice.specialHint')}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{SPECIAL_DICE_KINDS.map(dieRow)}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2" aria-label={t('dice.modifier')}>
            <span className="text-sm text-muted">{t('dice.modifier')}</span>
            <button
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised font-bold"
              aria-label={t('dice.modifierDown')}
              onClick={() => setModifier(modifier - 1)}
            >
              −
            </button>
            <span className="w-10 text-center font-serif text-lg">{modifier > 0 ? `+${modifier}` : modifier}</span>
            <button
              className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-raised font-bold"
              aria-label={t('dice.modifierUp')}
              onClick={() => setModifier(modifier + 1)}
            >
              +
            </button>
          </div>
          <p className="min-w-32 flex-1 text-sm font-medium" data-dice-summary>
            {totalDice > 0 ? selectionSummary(selection, modifier, t('dice.special')) : t('dice.noSelection')}
          </p>
          <button
            data-dice-roll-tab
            className="btn btn-primary"
            disabled={totalDice === 0 || rolling}
            onClick={() => void useDice.getState().roll(worldId)}
          >
            {rolling
              ? t('dice.rolling')
              : totalDice === 1
                ? t('dice.rollOne')
                : totalDice > 1
                  ? t('dice.rollCount', { count: totalDice })
                  : t('dice.roll')}
          </button>
          <button
            className="btn btn-ghost"
            disabled={!lastSelection || rolling}
            onClick={() => void useDice.getState().repeat(worldId)}
          >
            ↻ {t('dice.repeat')}
          </button>
          <button className="btn btn-ghost" disabled={totalDice === 0 && modifier === 0} onClick={clearSelection}>
            {t('dice.clearSelection')}
          </button>
        </div>
      </section>

      <GeneratorsSection worldId={worldId} />

      <section className="flex flex-col gap-3" aria-label={t('dice.history')}>
        <div className="flex items-center gap-3">
          <h3 className="font-serif text-xl">{t('dice.history')}</h3>
          {history && history.length > 0 && (
            <>
              <span className="text-sm text-muted">
                {history.length === 1
                  ? t('dice.historyCount.one', { count: history.length })
                  : t('dice.historyCount.other', { count: history.length })}
              </span>
              <span className="flex-1" />
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmClear(true)}>
                {t('dice.clearHistory')}
              </button>
            </>
          )}
        </div>
        {history === null ? (
          <LoadingState label={t('documents.loading')} lines={3} />
        ) : history.length === 0 ? (
          <div className="empty-state card-surface">
            <DieShape kind="d20" label="20" size={56} dimmed />
            <p>{t('dice.historyEmpty')}</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.map((roll) => (
              <HistoryItem key={roll.id} roll={roll} />
            ))}
          </ul>
        )}
      </section>

      {confirmClear && (
        <ConfirmDialog
          title={t('dice.clearHistoryTitle')}
          message={t('dice.clearHistoryMessage')}
          confirmLabel={t('dice.clearHistoryConfirm')}
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false)
            void safeCall(t('dice.clearError'), () => window.atlas.dice.clearHistory(worldId))
              .then(() => {
                useDice.getState().bumpHistory()
                useUi.getState().showToast(t('dice.historyClearedToast'))
              })
              .catch(() => undefined)
          }}
        />
      )}
    </div>
  )
}

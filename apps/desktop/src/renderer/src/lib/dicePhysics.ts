/**
 * Física 2D dos dados jogados na tela (0.6.24, ajuste do laderic com o
 * GIF do Baldur's Gate 3: "se os dados se tocarem enquanto batem eles
 * tem fisica e vao para os lados").
 *
 * Modelo simples e convincente, mesa vista de cima: cada dado é um
 * círculo com posição, velocidade e rotação próprias; voa, bate nas
 * bordas da área de jogo e ricocheteia, colide com os outros dados
 * (troca de impulso ao longo da linha que liga os centros, com
 * separação posicional para nenhum ficar dentro do outro) e o atrito
 * da mesa vai freando tudo até parar. No fim, nenhum dado fica
 * sobreposto: a separação roda até o repouso e um empurrão final de
 * arrumação garante o espaço de cada um antes de mostrar os valores.
 *
 * Sem tela aqui dentro: só números. Quem desenha é o componente, que
 * lê os corpos a cada quadro (requestAnimationFrame).
 */

export interface DiceBody {
  x: number
  y: number
  vx: number
  vy: number
  /** Rotação atual, em graus. */
  angle: number
  /** Velocidade de giro, em graus por segundo. */
  va: number
  /** Raio de colisão (o desenho é um pouco maior que o círculo). */
  r: number
  settled: boolean
}

export interface DiceArena {
  width: number
  height: number
}

/** Atrito da mesa: fração da velocidade que sobra a cada segundo. */
const FRICTION_PER_SECOND = 0.32
/** Quanto da velocidade volta ao bater na borda. */
const WALL_BOUNCE = 0.55
/** Quanto do impacto volta ao bater em outro dado. */
const DIE_BOUNCE = 0.82
/** Abaixo disto (px/s), o dado conta como parado. */
const REST_SPEED = 14

/**
 * Cria os corpos da jogada: nascem agrupados perto do ponto de
 * lançamento (a bolinha, ou o centro-esquerda da tela) já voando em
 * direção ao meio da mesa, cada um com velocidade e giro próprios —
 * é o "jogar os dados" que espalha e faz baterem uns nos outros.
 * Quantidade maior nasce em gradezinha com folga, para não explodir
 * de sobreposição no primeiro quadro.
 */
export function launchDice(
  count: number,
  radius: number,
  arena: DiceArena,
  origin: { x: number; y: number },
  random: () => number = Math.random,
): DiceBody[] {
  const bodies: DiceBody[] = []
  const cols = Math.ceil(Math.sqrt(count))
  const spacing = radius * 2 + 6
  const centerX = arena.width / 2
  const centerY = arena.height / 2
  for (let i = 0; i < count; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const startX = origin.x + (col - (cols - 1) / 2) * spacing + (random() - 0.5) * 10
    const startY = origin.y + (row - (Math.ceil(count / cols) - 1) / 2) * spacing + (random() - 0.5) * 10
    // Direção geral: do lançamento para o meio da mesa, com desvio de
    // cada dado — uns vão mais longe, outros ficam pelo caminho e
    // viram obstáculo para os que vêm atrás.
    const toCenter = Math.atan2(centerY - startY, centerX - startX)
    const direction = toCenter + (random() - 0.5) * 1.15
    const speed = 520 + random() * 560
    bodies.push({
      x: clamp(startX, radius, arena.width - radius),
      y: clamp(startY, radius, arena.height - radius),
      vx: Math.cos(direction) * speed,
      vy: Math.sin(direction) * speed,
      angle: random() * 360,
      va: (random() < 0.5 ? -1 : 1) * (540 + random() * 720),
      r: radius,
      settled: false,
    })
  }
  return bodies
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

/**
 * Avança a simulação `dt` segundos. `brake` aperta o atrito na reta
 * final (perto do tempo máximo da animação), para a jogada sempre
 * parar em tempo razoável mesmo com muitos dados.
 *
 * Devolve a força (velocidade do impacto, px/s) de cada batida deste
 * passo — borda e dado × dado — para o som dos dados acompanhar a
 * física (0.6.25). Quem não quer som ignora o retorno.
 */
export function stepDice(bodies: DiceBody[], arena: DiceArena, dt: number, brake = 1): number[] {
  const impacts: number[] = []
  const friction = Math.pow(FRICTION_PER_SECOND, dt * brake)
  for (const body of bodies) {
    body.x += body.vx * dt
    body.y += body.vy * dt
    body.angle += body.va * dt
    body.vx *= friction
    body.vy *= friction
    body.va *= Math.pow(0.22, dt * brake)

    // Bordas da área de jogo: bate e volta para dentro.
    if (body.x < body.r) {
      impacts.push(Math.abs(body.vx))
      body.x = body.r
      body.vx = Math.abs(body.vx) * WALL_BOUNCE
      body.va += body.vy * 0.35
    } else if (body.x > arena.width - body.r) {
      impacts.push(Math.abs(body.vx))
      body.x = arena.width - body.r
      body.vx = -Math.abs(body.vx) * WALL_BOUNCE
      body.va -= body.vy * 0.35
    }
    if (body.y < body.r) {
      impacts.push(Math.abs(body.vy))
      body.y = body.r
      body.vy = Math.abs(body.vy) * WALL_BOUNCE
      body.va -= body.vx * 0.35
    } else if (body.y > arena.height - body.r) {
      impacts.push(Math.abs(body.vy))
      body.y = arena.height - body.r
      body.vy = -Math.abs(body.vy) * WALL_BOUNCE
      body.va += body.vx * 0.35
    }
  }

  // Colisão dado × dado: separa quem se tocou e troca o impulso ao
  // longo da linha dos centros — quem bate vai para o lado, quem
  // apanha sai do lugar. Duas passadas deixam o monte arrumado mesmo
  // com 8–12 dados disputando o mesmo canto.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const impact = collide(bodies[i], bodies[j], pass === 0)
        if (impact > 0) impacts.push(impact)
      }
    }
  }

  for (const body of bodies) {
    const speed = Math.hypot(body.vx, body.vy)
    body.settled = speed < REST_SPEED && Math.abs(body.va) < 40
    if (body.settled) {
      body.vx = 0
      body.vy = 0
      body.va = 0
    }
  }
  return impacts
}

/** Devolve a força do impacto (px/s), ou 0 sem batida de verdade. */
function collide(a: DiceBody, b: DiceBody, impulse: boolean): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const minDist = a.r + b.r
  const distSq = dx * dx + dy * dy
  if (distSq >= minDist * minDist) return 0
  const dist = Math.sqrt(distSq) || 0.01
  const nx = dx / dist
  const ny = dy / dist
  // Separação posicional: cada um anda metade do que falta.
  const push = (minDist - dist) / 2
  a.x -= nx * push
  a.y -= ny * push
  b.x += nx * push
  b.y += ny * push
  if (!impulse) return 0
  // Velocidade relativa ao longo da normal; só troca impulso se estão
  // se aproximando (senão já estão se afastando e o empurrão basta).
  const rvx = b.vx - a.vx
  const rvy = b.vy - a.vy
  const closing = rvx * nx + rvy * ny
  if (closing >= 0) return 0
  const j = (-(1 + DIE_BOUNCE) * closing) / 2
  a.vx -= j * nx
  a.vy -= j * ny
  b.vx += j * nx
  b.vy += j * ny
  // O toque também mexe no giro dos dois, como dado de verdade.
  const spin = closing * 0.45
  a.va += spin
  b.va -= spin
  return -closing
}

/**
 * Arrumação final: garante que nenhum dado pare sobreposto, empurrando
 * quem ficou encostado demais (e respeitando as bordas). Roda quando a
 * animação assenta, antes de travar os valores na tela.
 */
export function separateDice(bodies: DiceBody[], arena: DiceArena): void {
  for (let pass = 0; pass < 24; pass++) {
    let moved = false
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]
        const b = bodies[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const minDist = a.r + b.r + 2
        const dist = Math.hypot(dx, dy)
        if (dist >= minDist) continue
        moved = true
        const angle = dist < 0.01 ? (i * 2.4 + j) % (Math.PI * 2) : Math.atan2(dy, dx)
        const push = (minDist - dist) / 2
        a.x -= Math.cos(angle) * push
        a.y -= Math.sin(angle) * push
        b.x += Math.cos(angle) * push
        b.y += Math.sin(angle) * push
      }
    }
    for (const body of bodies) {
      body.x = clamp(body.x, body.r, arena.width - body.r)
      body.y = clamp(body.y, body.r, arena.height - body.r)
    }
    if (!moved) break
  }
}

/** Todos parados? */
export function allSettled(bodies: DiceBody[]): boolean {
  return bodies.every((b) => b.settled)
}

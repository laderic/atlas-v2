/**
 * Som dos dados caindo e rolando (0.6.25, pedido do laderic: "lembra
 * de colocar caso n tenha o som dos dados caindo e rolando").
 *
 * Gerado com WebAudio, sem arquivo externo — mesmo espírito do sino
 * do Pomodoro. Cada batida da física vira um "clack" curto: um estalo
 * de ruído filtrado (o plástico/resina batendo) com um corpo grave
 * curto por baixo (a mesa). A força da batida manda no volume e no
 * brilho, então dado que bate forte estala mais alto e o que só
 * encosta faz um toquezinho.
 *
 * Para muitos dados não virarem metralhadora: no máximo uma batida a
 * cada ~35 ms e volume geral contido — 12 dados soam como uma mão
 * cheia de dados na mesa, não como estouro.
 */

let audioContext: AudioContext | null = null
let noiseBuffer: AudioBuffer | null = null
let lastClackAt = 0
let clacksPlayed = 0

/** Quantas batidas já soaram (a sonda de verificação lê daqui). */
export function diceClacksPlayed(): number {
  return clacksPlayed
}

function context(): AudioContext | null {
  try {
    if (!audioContext) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      audioContext = new Ctor()
    }
    if (audioContext.state === 'suspended') void audioContext.resume()
    return audioContext
  } catch {
    return null
  }
}

function noise(ctx: AudioContext): AudioBuffer {
  if (!noiseBuffer) {
    const length = Math.floor(ctx.sampleRate * 0.12)
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      // Ruído que morre rápido: o estalo é o começo, o resto é cauda.
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.2)
    }
  }
  return noiseBuffer
}

/**
 * Uma batida de dado. `strength` é a velocidade do impacto em px/s
 * (a física entrega); abaixo do limiar é só encostar e não soa.
 */
export function playDiceClack(strength: number): void {
  if (strength < 90) return
  const now = performance.now()
  if (now - lastClackAt < 35) return
  const ctx = context()
  if (!ctx) return
  lastClackAt = now
  clacksPlayed++

  const force = Math.min(1, strength / 900)
  const at = ctx.currentTime

  // Estalo: ruído curto num filtro passa-banda — dado maior/mais forte
  // soa um pouco mais grave, com variação para não repetir igual.
  const source = ctx.createBufferSource()
  source.buffer = noise(ctx)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1900 + Math.random() * 1400 - force * 500
  band.Q.value = 1.1
  const clackGain = ctx.createGain()
  clackGain.gain.setValueAtTime(0.05 + force * 0.22, at)
  clackGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09)
  source.connect(band).connect(clackGain).connect(ctx.destination)
  source.start(at)
  source.stop(at + 0.12)

  // Corpo: um "toc" grave e curto da mesa respondendo à batida.
  const body = ctx.createOscillator()
  body.type = 'sine'
  body.frequency.setValueAtTime(210 + Math.random() * 60, at)
  body.frequency.exponentialRampToValueAtTime(120, at + 0.07)
  const bodyGain = ctx.createGain()
  bodyGain.gain.setValueAtTime(0.02 + force * 0.09, at)
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.08)
  body.connect(bodyGain).connect(ctx.destination)
  body.start(at)
  body.stop(at + 0.09)
}

/** O lançamento: a mão abrindo e os primeiros toques na mesa. */
export function playDiceThrow(count: number): void {
  const touches = Math.min(4, Math.max(1, count))
  for (let i = 0; i < touches; i++) {
    window.setTimeout(() => playDiceClack(420 + Math.random() * 380), i * 55)
  }
}

import type { AmbientEffect, AmbientLayer, AmbientMix } from '@atlas/core/browser'
import { AMBIENT_LAYERS } from '@atlas/core/browser'

/**
 * Motor dos sons de ambiente da Mesa (1.0.28): tudo gerado com
 * WebAudio, sem arquivo externo — mesmo espírito do som dos dados.
 * Cada camada é um ruído filtrado com vida própria:
 *
 * - chuva: ruído agudo macio, constante;
 * - vento: ruído grave que respira (vai e volta devagar);
 * - floresta: fundo suave + passarinho de vez em quando;
 * - taverna: murmúrio grave + copinhos e vozes abafadas ao acaso;
 * - fogueira: fundo grave + estalos de lenha ao acaso;
 * - rio: ruído médio borbulhando devagar.
 *
 * Efeitos pontuais: trovão, porta rangendo, espada, sino e rugido.
 * Volume contido por camada para a mistura não estourar.
 */

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let brownBuffer: AudioBuffer | null = null

interface LayerNodes {
  gain: GainNode
  stop: () => void
}

const layers = new Map<AmbientLayer, LayerNodes>()
let effectsPlayed = 0

/** Quantos efeitos já tocaram (a sonda de verificação lê daqui). */
export function ambientEffectsPlayed(): number {
  return effectsPlayed
}

/** Camadas soando agora (a sonda de verificação lê daqui). */
export function ambientPlayingLayers(): AmbientLayer[] {
  return [...layers.keys()]
}

function context(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function makeNoise(c: AudioContext, brown: boolean): AudioBuffer {
  const length = c.sampleRate * 4
  const buffer = c.createBuffer(1, length, c.sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1
    if (brown) {
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.2
    } else {
      data[i] = white
    }
  }
  // Costura do loop: mistura o fim com o começo para não estalar.
  const fade = Math.floor(c.sampleRate * 0.25)
  for (let i = 0; i < fade; i++) {
    const t = i / fade
    data[i] = data[i] * t + data[length - fade + i] * (1 - t)
  }
  return buffer
}

function noiseSource(c: AudioContext, brown = false): AudioBufferSourceNode {
  if (brown) brownBuffer ??= makeNoise(c, true)
  else noiseBuffer ??= makeNoise(c, false)
  const source = c.createBufferSource()
  source.buffer = brown ? brownBuffer : noiseBuffer
  source.loop = true
  return source
}

function filter(c: AudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const node = c.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  return node
}

/** Agenda sons miúdos ao acaso enquanto a camada viver. */
function scheduleRandom(everyMs: [number, number], play: () => void): () => void {
  let alive = true
  let timer = 0
  const tick = () => {
    if (!alive) return
    play()
    timer = window.setTimeout(tick, everyMs[0] + Math.random() * (everyMs[1] - everyMs[0]))
  }
  timer = window.setTimeout(tick, everyMs[0] * Math.random())
  return () => {
    alive = false
    window.clearTimeout(timer)
  }
}

function startLayer(c: AudioContext, layer: AmbientLayer, out: GainNode): () => void {
  const stops: (() => void)[] = []
  const chain = (source: AudioBufferSourceNode, ...nodes: AudioNode[]) => {
    let head: AudioNode = source
    for (const node of nodes) {
      head.connect(node)
      head = node
    }
    head.connect(out)
    source.start()
    stops.push(() => {
      try {
        source.stop()
      } catch {
        // já parado
      }
    })
  }
  const lfo = (target: AudioParam, base: number, depth: number, hz: number) => {
    const osc = c.createOscillator()
    osc.frequency.value = hz
    const gain = c.createGain()
    gain.gain.value = depth
    osc.connect(gain).connect(target)
    target.value = base
    osc.start()
    stops.push(() => {
      try {
        osc.stop()
      } catch {
        // já parado
      }
    })
  }

  if (layer === 'rain') {
    chain(noiseSource(c), filter(c, 'lowpass', 1400), filter(c, 'highpass', 350))
  } else if (layer === 'wind') {
    const band = filter(c, 'bandpass', 420, 0.6)
    lfo(band.frequency, 420, 260, 0.07)
    chain(noiseSource(c, true), band)
  } else if (layer === 'river') {
    const band = filter(c, 'bandpass', 750, 0.5)
    lfo(band.frequency, 750, 220, 0.23)
    chain(noiseSource(c), band, filter(c, 'lowpass', 2200))
  } else if (layer === 'forest') {
    chain(noiseSource(c, true), filter(c, 'lowpass', 520))
    // Passarinho: dois apitos curtos descendo, de vez em quando.
    stops.push(
      scheduleRandom([3500, 9000], () => {
        const at = c.currentTime
        const base = 2600 + Math.random() * 1400
        for (let i = 0; i < 2; i++) {
          const osc = c.createOscillator()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(base, at + i * 0.16)
          osc.frequency.exponentialRampToValueAtTime(base * 0.72, at + i * 0.16 + 0.1)
          const gain = c.createGain()
          gain.gain.setValueAtTime(0, at + i * 0.16)
          gain.gain.linearRampToValueAtTime(0.035, at + i * 0.16 + 0.02)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + i * 0.16 + 0.12)
          osc.connect(gain).connect(out)
          osc.start(at + i * 0.16)
          osc.stop(at + i * 0.16 + 0.14)
        }
      }),
    )
  } else if (layer === 'tavern') {
    const band = filter(c, 'bandpass', 330, 0.45)
    lfo(band.frequency, 330, 90, 0.11)
    chain(noiseSource(c, true), band)
    // Copinho e vozinha abafada ao acaso.
    stops.push(
      scheduleRandom([2200, 6500], () => {
        const at = c.currentTime
        if (Math.random() < 0.45) {
          const osc = c.createOscillator()
          osc.type = 'sine'
          osc.frequency.value = 1900 + Math.random() * 900
          const gain = c.createGain()
          gain.gain.setValueAtTime(0.02, at)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35)
          osc.connect(gain).connect(out)
          osc.start(at)
          osc.stop(at + 0.4)
        } else {
          const osc = c.createOscillator()
          osc.type = 'sawtooth'
          const base = 110 + Math.random() * 90
          osc.frequency.setValueAtTime(base, at)
          osc.frequency.linearRampToValueAtTime(base * (0.9 + Math.random() * 0.25), at + 0.28)
          const gain = c.createGain()
          gain.gain.setValueAtTime(0, at)
          gain.gain.linearRampToValueAtTime(0.012, at + 0.05)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3)
          osc.connect(filter(c, 'lowpass', 480)).connect(gain).connect(out)
          osc.start(at)
          osc.stop(at + 0.32)
        }
      }),
    )
  } else if (layer === 'fire') {
    chain(noiseSource(c, true), filter(c, 'lowpass', 380))
    // Estalo de lenha: ruído curtíssimo e seco.
    stops.push(
      scheduleRandom([180, 1400], () => {
        const at = c.currentTime
        const source = noiseSource(c)
        source.loop = false
        const gain = c.createGain()
        gain.gain.setValueAtTime(0.05 + Math.random() * 0.1, at)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.045)
        source.connect(filter(c, 'bandpass', 900 + Math.random() * 1600, 1.2)).connect(gain).connect(out)
        source.start(at, Math.random() * 3, 0.06)
      }),
    )
  }
  return () => stops.forEach((stop) => stop())
}

const LAYER_LEVEL: Record<AmbientLayer, number> = {
  rain: 0.16,
  wind: 0.5,
  forest: 0.4,
  tavern: 0.55,
  fire: 0.5,
  river: 0.2,
}

/** Aplica a mistura: liga/desliga camadas e ajusta volumes ao vivo. */
export function applyAmbientMix(mix: AmbientMix): void {
  const c = context()
  if (!c || !master) return
  for (const layer of AMBIENT_LAYERS) {
    const volume = mix.on ? mix.volumes[layer] : 0
    const current = layers.get(layer)
    if (volume <= 0) {
      if (current) {
        current.gain.gain.setTargetAtTime(0, c.currentTime, 0.15)
        const stop = current.stop
        window.setTimeout(stop, 600)
        layers.delete(layer)
      }
      continue
    }
    const level = LAYER_LEVEL[layer] * (volume / 100)
    if (current) {
      current.gain.gain.setTargetAtTime(level, c.currentTime, 0.1)
    } else {
      const gain = c.createGain()
      gain.gain.value = 0
      gain.gain.setTargetAtTime(level, c.currentTime, 0.4)
      gain.connect(master)
      const stop = startLayer(c, layer, gain)
      layers.set(layer, { gain, stop })
    }
  }
}

/** Desliga tudo (sair da Mesa não para o som; só o interruptor para). */
export function stopAmbient(): void {
  for (const [, nodes] of layers) nodes.stop()
  layers.clear()
}

/* ---------------- efeitos pontuais ---------------- */

export function playAmbientEffect(effect: AmbientEffect): void {
  const c = context()
  if (!c || !master) return
  effectsPlayed++
  const at = c.currentTime
  const out = master

  if (effect === 'thunder') {
    const source = noiseSource(c, true)
    source.loop = false
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.85, at + 0.12)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 2.8)
    source.connect(filter(c, 'lowpass', 160)).connect(gain).connect(out)
    source.start(at, Math.random() * 2, 3)
  } else if (effect === 'door') {
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(82, at)
    osc.frequency.linearRampToValueAtTime(138, at + 0.55)
    osc.frequency.linearRampToValueAtTime(96, at + 0.95)
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.045, at + 0.12)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.05)
    osc.connect(filter(c, 'bandpass', 640, 2.4)).connect(gain).connect(out)
    osc.start(at)
    osc.stop(at + 1.1)
  } else if (effect === 'sword') {
    for (const [freq, level] of [
      [2350, 0.07],
      [3520, 0.04],
      [4980, 0.02],
    ] as const) {
      const osc = c.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq * 1.25, at)
      osc.frequency.exponentialRampToValueAtTime(freq, at + 0.07)
      const gain = c.createGain()
      gain.gain.setValueAtTime(level, at)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55)
      osc.connect(gain).connect(out)
      osc.start(at)
      osc.stop(at + 0.6)
    }
  } else if (effect === 'bell') {
    for (const [freq, level, decay] of [
      [523, 0.16, 2.6],
      [1046, 0.07, 1.8],
      [1568, 0.035, 1.1],
      [2093, 0.018, 0.7],
    ] as const) {
      const osc = c.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      const gain = c.createGain()
      gain.gain.setValueAtTime(level, at)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
      osc.connect(gain).connect(out)
      osc.start(at)
      osc.stop(at + decay)
    }
  } else if (effect === 'roar') {
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(58, at)
    osc.frequency.linearRampToValueAtTime(92, at + 0.35)
    osc.frequency.linearRampToValueAtTime(64, at + 1.15)
    const growl = c.createOscillator()
    growl.frequency.value = 27
    const growlGain = c.createGain()
    growlGain.gain.value = 14
    growl.connect(growlGain).connect(osc.frequency)
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(0.22, at + 0.18)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.3)
    osc.connect(filter(c, 'lowpass', 420)).connect(gain).connect(out)
    osc.start(at)
    growl.start(at)
    osc.stop(at + 1.35)
    growl.stop(at + 1.35)
    const breath = noiseSource(c, true)
    breath.loop = false
    const breathGain = c.createGain()
    breathGain.gain.setValueAtTime(0.12, at)
    breathGain.gain.exponentialRampToValueAtTime(0.0001, at + 1.2)
    breath.connect(filter(c, 'bandpass', 300, 0.6)).connect(breathGain).connect(out)
    breath.start(at, Math.random() * 2, 1.3)
  }
}

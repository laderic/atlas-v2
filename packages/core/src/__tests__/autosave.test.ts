import { describe, expect, it } from 'vitest'
import { AutosaveBuffer } from '@atlas/core/services/autosave'

type Patch = { title?: string; content?: string }

describe('autosave seguro', () => {
  it('só limpa o pendente depois do await com sucesso', async () => {
    const buf = new AutosaveBuffer<Patch>()
    buf.stage({ title: 'Novo título' })
    expect(buf.getStatus()).toBe('dirty')
    const saved: Patch[] = []
    const status = await buf.flush(async (patch) => {
      saved.push(patch)
    })
    expect(status).toBe('saved')
    expect(saved).toEqual([{ title: 'Novo título' }])
    expect(buf.hasPending()).toBe(false)
  })

  it('falha mantém o patch pendente e marca error — nada se perde', async () => {
    const buf = new AutosaveBuffer<Patch>()
    buf.stage({ title: 'Edição importante' })
    const status = await buf.flush(async () => {
      throw new Error('banco travado')
    })
    expect(status).toBe('error')
    expect(buf.hasPending()).toBe(true)
    expect(buf.getPending()).toEqual({ title: 'Edição importante' })
    // Uma nova tentativa com sucesso limpa.
    await buf.flush(async () => undefined)
    expect(buf.getStatus()).toBe('saved')
    expect(buf.hasPending()).toBe(false)
  })

  it('chaves alteradas durante o await não são descartadas', async () => {
    const buf = new AutosaveBuffer<Patch>()
    buf.stage({ title: 'Primeiro' })
    await buf.flush(async () => {
      // O usuário continua digitando enquanto o save está em voo.
      buf.stage({ content: 'continuação' })
    })
    expect(buf.hasPending()).toBe(true)
    expect(buf.getPending()).toEqual({ content: 'continuação' })
    expect(buf.getStatus()).toBe('dirty')
  })

  it('flushSync salva no fechamento e falha sem perder o pendente', () => {
    const buf = new AutosaveBuffer<Patch>()
    buf.stage({ title: 'Última digitação' })
    const ok = buf.flushSync(() => {
      throw new Error('disco cheio')
    })
    expect(ok).toBe(false)
    expect(buf.getStatus()).toBe('error')
    expect(buf.hasPending()).toBe(true)
    const ok2 = buf.flushSync(() => undefined)
    expect(ok2).toBe(true)
    expect(buf.hasPending()).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'

import { FileQueue } from '#src/models/file-queue'

describe('FileQueue', () => {
  it('выполняет действия по одному, по порядку и после чужой ошибки', async () => {
    const queue = new FileQueue()
    const log: string[] = []
    let release = (): void => undefined

    const first = queue.run(async () => {
      log.push('first')
      await new Promise<void>((resolve) => (release = resolve))
      log.push('first failed')
      throw new Error('refused')
    })
    const second = queue.run(async () => log.push('second'))

    await new Promise(setImmediate)
    expect(log).toEqual(['first'])

    release()
    await expect(first).rejects.toThrow('refused')
    await second
    expect(log).toEqual(['first', 'first failed', 'second'])
  })
})

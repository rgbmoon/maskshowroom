import { describe, expect, it } from 'vitest'

import type { AppConfig } from '#src/config/types'
import { FileQueue } from '#src/models/file-queue'
import type { ModelsRepository } from '#src/models/models.repository'
import { ModelsService } from '#src/models/models.service'
import { SignedModelLinks } from '#src/models/signed-model-links'
import type { NewModel } from '#src/models/types'
import type { ModelStorage } from '#src/storage/types'

import { createMask } from '../../fixtures/masks'

const CONFIG = { sessionSecret: 'change-me-'.repeat(4) } as AppConfig
const ID = '33333333-3333-4333-8333-333333333333'
const SHA256 = 'a'.repeat(64)

describe('ModelsService', () => {
  const create = (save: (model: NewModel) => Promise<unknown>) => {
    const files = { save: async () => SHA256 } as unknown as ModelStorage

    return new ModelsService(
      { save } as unknown as ModelsRepository,
      files,
      files,
      new SignedModelLinks(CONFIG, () => 0),
      new FileQueue()
    )
  }

  it('после отказа базы и чтения место свободно, а во время чтения — занято', async () => {
    let isBroken = true
    const service = create(async (model) => {
      if (isBroken) throw new Error('database is down')
      return { id: ID, ...model }
    })
    const read = async () => createMask().build()

    await expect(service.upload(read)).rejects.toThrow('database is down')

    let interrupt = (): void => undefined
    const hanging = service.upload(
      () => new Promise((_resolve, reject) => (interrupt = () => reject(new Error('interrupted'))))
    )
    let wasRead = false

    await expect(
      service.upload(() => {
        wasRead = true
        return read()
      })
    ).rejects.toMatchObject({ code: 'too_many_requests' })
    expect(wasRead).toBe(false)

    interrupt()
    await expect(hanging).rejects.toThrow('interrupted')

    isBroken = false
    await expect(service.upload(read)).resolves.toMatchObject({ id: ID })
  })
})

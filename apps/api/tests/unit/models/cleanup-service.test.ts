import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CleanupService } from '#src/models/cleanup.service'
import { CLEANUP_INTERVAL_MS } from '#src/models/constants'
import { FileQueue } from '#src/models/file-queue'
import type { ModelsRepository } from '#src/models/models.repository'
import type { ModelStorage } from '#src/storage/types'

const NO_FILES = { models: [], images: [] }

describe('CleanupService', () => {
  let runs: number
  let respond: () => Promise<typeof NO_FILES>
  let service: CleanupService

  beforeEach(() => {
    vi.useFakeTimers()
    runs = 0
    respond = async () => NO_FILES
    const files = { listOlderThan: async () => [], removeTemporary: async () => undefined } as unknown as ModelStorage
    const repository = {
      deleteUnused: () => {
        runs += 1
        return respond()
      },
      listFiles: async () => NO_FILES,
    } as unknown as ModelsRepository

    service = new CleanupService(repository, files, files, new FileQueue(), () => 0)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('идёт при запуске, повторяется по таймеру и после закрытия не начинается', async () => {
    service.onApplicationBootstrap()
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toBe(1)

    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS)
    expect(runs).toBe(2)

    await service.onModuleDestroy()
    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS * 3)
    expect(runs).toBe(2)
  })

  it('сбой пишется в журнал без параметров запроса и не отменяет следующую уборку', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue()

    respond = () => Promise.reject(new Error('Failed query, params: secret', { cause: new Error('database is down') }))
    service.onApplicationBootstrap()
    await vi.advanceTimersByTimeAsync(CLEANUP_INTERVAL_MS)

    expect(runs).toBe(2)
    expect(log.mock.calls).toEqual(Array(2).fill(['Cleanup failed: database is down']))
    await service.onModuleDestroy()
  })

  it('закрытие дожидается начатой уборки', async () => {
    let finish = (): void => undefined
    let isClosed = false

    respond = () => new Promise((resolve) => (finish = () => resolve(NO_FILES)))
    service.onApplicationBootstrap()
    const closing = service.onModuleDestroy().then(() => (isClosed = true))
    await vi.advanceTimersByTimeAsync(1000)
    expect(isClosed).toBe(false)

    finish()
    await closing
    expect(isClosed).toBe(true)
  })
})

import { join } from 'node:path'

import { Logger } from '@nestjs/common'

import { TerminalPrompt } from '#src/auth/terminal-prompt'
import { loadMaskSource } from '#src/config/utils'
import { createDatabase, createPool } from '#src/db/utils'
import { DomainError } from '#src/domain-error'
import { IMAGES_DIRECTORY, MODELS_DIRECTORY } from '#src/models/constants'
import { DiskStorage } from '#src/storage/disk-storage'
import { describeError } from '#src/utils'

import { MaskSender } from './mask-sender'
import { ShowroomsRepository } from './showrooms.repository'
import { SiteClient } from './site-client'
import { parseSiteOrigin } from './utils'

const logger = new Logger('SendMasks')

const run = async (): Promise<void> => {
  const [address, login, ...rest] = process.argv.slice(2)

  // Лишний аргумент — скорее всего пароль: он остался бы в истории команд
  if (address === undefined || login === undefined || rest.length > 0) {
    throw new DomainError(
      'validation_failed',
      'Usage: npm run masks:send -- <https://site> <login>. The password is asked for later'
    )
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new DomainError('validation_failed', 'The password is typed by hand: run this command in a terminal')
  }

  const origin = parseSiteOrigin(address)
  const { databaseUrl, storageDir } = loadMaskSource()
  const pool = createPool(databaseUrl)

  try {
    const repository = new ShowroomsRepository(createDatabase(pool))
    const { length: count } = await repository.list()
    const prompt = new TerminalPrompt(process.stdin, process.stdout)

    if (count === 0) throw new DomainError('not_found', 'There are no masks on this computer')
    if (!(await prompt.confirm(`Send all masks (${count}) to ${origin}? Visitors will see them at once.`))) {
      logger.log('Nothing was sent')
      return
    }

    const site = new SiteClient(origin)

    await site.login({ login, password: await prompt.readPassword(`Password of "${login}" on ${origin}: `) })

    try {
      const files = {
        models: new DiskStorage(join(storageDir, MODELS_DIRECTORY)),
        images: new DiskStorage(join(storageDir, IMAGES_DIRECTORY)),
      }
      const { onlyThere } = await new MaskSender(repository, files, site).run(({ title, status }) =>
        logger.log(`${title}: ${status}`)
      )

      if (onlyThere.length > 0) logger.log(`Only on the site, left as they are: ${onlyThere.join(', ')}`)
    } finally {
      // Своя ошибка выхода не должна закрыть собой причину, по которой отправка оборвалась
      await site.logout().catch((error: unknown) => logger.warn(`Could not sign out: ${describeError(error)}`))
    }
  } finally {
    await pool.end()
  }
}

try {
  await run()
} catch (error) {
  logger.error(describeError(error))
  process.exitCode = 1
}

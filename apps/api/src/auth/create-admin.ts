import { Logger } from '@nestjs/common'

import { loadDatabaseUrl } from '#src/config/utils'
import { createDatabase, createPool } from '#src/db/utils'
import { DomainError } from '#src/domain-error'
import { describeError } from '#src/utils'

import { AdminCreator } from './admin-creator'
import { AdminUsersRepository } from './admin-users.repository'
import { PasswordHasher } from './password-hasher'
import { TerminalPrompt } from './terminal-prompt'

const logger = new Logger('CreateAdmin')

const run = async (): Promise<void> => {
  const [login, ...rest] = process.argv.slice(2)

  // Лишний аргумент — скорее всего пароль: он остался бы в истории команд
  if (login === undefined || rest.length > 0) {
    throw new DomainError(
      'validation_failed',
      'Usage: npm run admin:create -- <login>. The password is asked for later'
    )
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new DomainError('validation_failed', 'The password is typed by hand: run this command in a terminal')
  }

  const pool = createPool(loadDatabaseUrl())

  try {
    const repository = new AdminUsersRepository(createDatabase(pool))
    const prompt = new TerminalPrompt(process.stdin, process.stdout)
    const result = await new AdminCreator(repository, new PasswordHasher(), prompt).run(login)

    logger.log(`Admin: ${result}`)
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

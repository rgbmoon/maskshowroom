// Запускает проверку и держит соединение с `keeper`: пока оно открыто, сайт работает.

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chown, readdir, rm, stat } from 'node:fs/promises'
import { connect } from 'node:net'
import path from 'node:path'

import { KEEPER_PORT } from './settings.mjs'

const RESULTS = '/results'

const keeper = connect(KEEPER_PORT, 'keeper')
await once(keeper, 'connect')

const clear = async () => {
  for (const name of await readdir(RESULTS)) await rm(path.join(RESULTS, name), { recursive: true })
}

// Прошлый отчёт сбил бы с толку
await clear()

const [code] = await once(spawn('npx', ['playwright', 'test'], { stdio: 'inherit' }), 'exit')

// Проверка идёт от root, а разбирать снимки будет владелец папки
const { uid, gid } = await stat(import.meta.dirname)
for (const name of ['', ...(await readdir(RESULTS, { recursive: true }))])
  await chown(path.join(RESULTS, name), uid, gid)

process.exit(code ?? 1)

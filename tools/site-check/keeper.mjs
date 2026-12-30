// Останавливает сайт вслед за проверкой. Процессы базы, API и прокси живут в пространстве процессов этого контейнера, и
// когда он выходит, система завершает их все. Работает и после Ctrl+C: соединение рвётся вместе с проверкой.

import { createServer } from 'node:net'

import { KEEPER_PORT } from './settings.mjs'

/** Сайт поднимается меньше минуты. Не дождались — значит, до проверки дело не дошло. */
const START_TIMEOUT_MS = 5 * 60 * 1000

const timer = setTimeout(() => process.exit(1), START_TIMEOUT_MS)

createServer((socket) => {
  clearTimeout(timer)
  socket.resume()
  // Обрыв приходит ошибкой, а за ней всё равно следует close
  socket.on('error', () => {})
  socket.on('close', () => process.exit(0))
}).listen(KEEPER_PORT)

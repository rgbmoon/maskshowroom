// Создаёт администратора командой из README.md. Она спрашивает пароль только в терминале: его изображает `script`, а
// отвечает на вопросы этот файл.

import { execFileSync, spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

import { ADMIN } from './settings.mjs'

const QUESTIONS = ['Password: ', 'Repeat the password: ']
/** Терминал, который открывает `script`: в контейнере он единственный. */
const TERMINAL = '/dev/pts/0'

const terminal = spawn('script', ['-qec', `node dist/create-admin.js ${ADMIN.login}`, '/dev/null'], {
  stdio: ['pipe', 'pipe', 'inherit'],
})

let output = ''
let answered = 0
let isClosed = false

const isEchoOff = () => execFileSync('stty', ['-F', TERMINAL, '-a'], { encoding: 'utf8' }).includes(' -echo ')

/** Команда печатает вопрос и только потом прячет ввод. Человек за это время ответить не успеет, а программа успевает. */
const answer = async () => {
  while (!isClosed && !isEchoOff()) await sleep(10)
  if (!isClosed) terminal.stdin.write(`${ADMIN.password}\r`)
}

terminal.stdout.on('data', (chunk) => {
  process.stdout.write(chunk)
  output += chunk
  // Такой администратор уже есть: команда ждала бы ответа вечно
  if (output.includes('[y/N]')) {
    console.error('\nСайт остался с прошлого раза: docker compose -f tools/site-check.yaml down')
    process.exit(1)
  }
  // Ответ раньше вопроса потерялся бы
  if (answered < QUESTIONS.length && output.includes(QUESTIONS[answered])) {
    answered += 1
    void answer()
  }
})

terminal.on('close', (code) => {
  isClosed = true
  if (output.includes(ADMIN.password)) {
    console.error('Команда показала пароль на экране')
    process.exit(1)
  }
  process.exit(code ?? 1)
})

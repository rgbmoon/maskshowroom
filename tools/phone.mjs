#!/usr/bin/env node
// Показывает сайт с этого компьютера телефону в той же домашней сети. Без зависимостей.
//
//   npm run phone             собирает сайт, открывает его домашней сети и печатает адрес для телефона
//   npm run phone -- --stop   закрывает: сайт снова виден только на этом компьютере
//
// Телефон получает готовую сборку, сервис phone в compose.override.yaml. Новую правку показывает повторный запуск.

import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'

const STOP_FLAG = '--stop'
const ANSWER_TIMEOUT_MS = 5000

const HOME_NETWORK = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/
/** Сети VPN, Docker и виртуальных машин: телефон в них не попадает. */
const VIRTUAL_INTERFACE = /^(docker|br-|bridge|veth|virbr|vmnet|vboxnet|vEthernet|utun|tun|tap|wg|tailscale|zt)/i

/** Адреса компьютера в домашней сети: их может быть несколько, например кабель и Wi-Fi. */
export const findHomeAddresses = (interfaces) =>
  Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL_INTERFACE.test(name))
    .flatMap(([, addresses]) => addresses)
    .filter(({ family, internal, address }) => family === 'IPv4' && !internal && HOME_NETWORK.test(address))
    .map(({ address }) => address)

const compose = (args, stdout = 'ignore') =>
  execFileSync('docker', ['compose', '--profile', 'phone', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', stdout, 'inherit'],
  })

const phoneSite = {
  open: () => compose(['up', '-d', '--build', '--wait', 'phone']),
  close: () => compose(['stop', 'phone']),
  /** Порт сайта: человек мог сменить его в .env. */
  port: () => compose(['port', 'phone', '8080'], 'pipe').trim().split(':').at(-1),
}

const isAnswering = async (url) => {
  try {
    return (await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS) })).ok
  } catch {
    // Любой отказ сети означает одно: по этому адресу сайта нет
    return false
  }
}

/** Выполняет команду и возвращает код выхода. Docker, сеть и вывод подменяет тест. */
export const run = async (
  args,
  { site = phoneSite, interfaces = networkInterfaces(), answers = isAnswering, print = console.log } = {}
) => {
  if (args.some((arg) => arg !== STOP_FLAG)) {
    print(`Не понимаю: ${args.join(' ')}. Есть только ${STOP_FLAG}`)
    return 1
  }
  if (args.includes(STOP_FLAG)) {
    site.close()
    print('Закрыто: сайт виден только на этом компьютере')
    return 0
  }

  const addresses = findHomeAddresses(interfaces)
  if (addresses.length === 0) {
    print('Компьютер не в домашней сети: подключи его к Wi-Fi или роутеру. Сайт не открыт')
    return 1
  }

  site.open()
  const port = site.port()
  const urls = addresses.map((address) => `http://${address}:${port}`)
  const checks = await Promise.all(urls.map(answers))
  const working = urls.filter((_, index) => checks[index])
  if (working.length === 0) {
    site.close()
    print(`Сайт не ответил по адресу ${urls.join(', ')} и снова закрыт`)
    return 1
  }

  print(`С телефона в той же сети: ${working.join(' или ')}`)
  print('Сайт видят все, кто подключён к этой сети. Закрыть: npm run phone -- --stop')
  return 0
}

if (import.meta.main) {
  try {
    process.exitCode = await run(process.argv.slice(2))
  } catch (error) {
    // Причину Docker уже написал сам
    console.error(`Не вышло: ${error.message}`)
    process.exitCode = 1
  }
}

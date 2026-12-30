// Решения команды `npm run phone`: Docker, сеть и вывод подставные.

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { findHomeAddresses, run } from './phone.mjs'

const ipv4 = (address, internal = false) => ({ family: 'IPv4', address, internal })

const HOME = { lo: [ipv4('127.0.0.1', true)], wifi: [ipv4('192.168.0.10')] }

const start = async (args, { interfaces = HOME, answers = () => true } = {}) => {
  const calls = []
  const lines = []
  const code = await run(args, {
    site: { open: () => calls.push('open'), close: () => calls.push('close'), port: () => '8091' },
    interfaces,
    answers: async (url) => answers(url),
    print: (line) => lines.push(line),
  })
  return { code, calls, output: lines.join('\n') }
}

describe('адрес в домашней сети', () => {
  it('берёт кабель и Wi-Fi, а сам компьютер, VPN, Docker, IPv6 и внешние адреса пропускает', () => {
    const interfaces = {
      lo0: [ipv4('127.0.0.1', true)],
      en0: [{ family: 'IPv6', address: 'fe80::1', internal: false }, ipv4('192.168.0.10')],
      eth0: [ipv4('10.0.0.5')],
      utun4: [ipv4('10.8.0.2')],
      docker0: [ipv4('172.17.0.1')],
      'br-1a2b': [ipv4('172.18.0.1')],
      ppp0: [ipv4('203.0.113.7')],
      awdl0: [ipv4('169.254.10.1')],
    }

    assert.deepEqual(findHomeAddresses(interfaces), ['192.168.0.10', '10.0.0.5'])
  })
})

describe('npm run phone', () => {
  it('открывает сайт сети и печатает адрес', async () => {
    const { code, calls, output } = await start([])

    assert.equal(code, 0)
    assert.deepEqual(calls, ['open'])
    assert.match(output, /http:\/\/192\.168\.0\.10:8091/)
  })

  it('печатает только адреса, по которым сайт ответил', async () => {
    const { code, output } = await start([], {
      interfaces: { ...HOME, cable: [ipv4('10.0.0.5')] },
      answers: (url) => url.includes('10.0.0.5'),
    })

    assert.equal(code, 0)
    assert.match(output, /http:\/\/10\.0\.0\.5:8091/)
    assert.doesNotMatch(output, /192\.168/)
  })

  it('без домашней сети ничего не открывает', async () => {
    const { code, calls } = await start([], { interfaces: { lo: HOME.lo } })

    assert.equal(code, 1)
    assert.deepEqual(calls, [])
  })

  it('закрывает сайт, если он не ответил', async () => {
    const { code, calls } = await start([], { answers: () => false })

    assert.equal(code, 1)
    assert.deepEqual(calls, ['open', 'close'])
  })

  it('--stop закрывает и без сети', async () => {
    const { code, calls } = await start(['--stop'], { interfaces: {} })

    assert.equal(code, 0)
    assert.deepEqual(calls, ['close'])
  })

  it('опечатка в команде сайт не открывает', async () => {
    const { code, calls } = await start(['--stopp'])

    assert.equal(code, 1)
    assert.deepEqual(calls, [])
  })
})

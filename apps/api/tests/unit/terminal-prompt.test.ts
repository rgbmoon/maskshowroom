import { PassThrough, Writable } from 'node:stream'

import { beforeEach, describe, expect, it } from 'vitest'

import { TerminalPrompt } from '#src/auth/terminal-prompt'

const CTRL_C = '\u0003'
const BACKSPACE = '\u007f'

describe('вопросы в терминале', () => {
  let input: PassThrough
  let printed: string
  let prompt: TerminalPrompt

  beforeEach(() => {
    input = new PassThrough()
    printed = ''
    prompt = new TerminalPrompt(
      input,
      new Writable({
        write: (chunk, _encoding, done) => {
          printed += String(chunk)
          done()
        },
      })
    )
  })

  it('пароль читается с правками, но не печатается', async () => {
    const answer = prompt.readPassword('Password: ')

    input.write(`change-mee${BACKSPACE}\r`)

    expect(await answer).toBe('change-me')
    expect(printed).toBe('Password: \n')
  })

  it.each([
    ['y', true],
    ['YES', true],
    ['n', false],
    ['', false],
  ])('ответ %j на подтверждение — %s', async (typed, expected) => {
    const answer = prompt.confirm('Replace?')

    input.write(`${typed}\r`)

    expect(await answer).toBe(expected)
    expect(printed).toContain('Replace?')
  })

  it('Ctrl+C прерывает вопрос', async () => {
    const answer = prompt.readPassword('Password: ')

    input.write(`secret${CTRL_C}`)

    await expect(answer).rejects.toMatchObject({ name: 'AbortError' })
    expect(printed).not.toContain('secret')
  })
})

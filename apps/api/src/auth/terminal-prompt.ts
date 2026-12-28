import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'

import type { AdminPrompt } from './types'

/** Спрашивает в терминале. Ctrl+C и Ctrl+D прерывают вопрос ошибкой. */
export class TerminalPrompt implements AdminPrompt {
  private readonly input: NodeJS.ReadableStream
  private readonly output: NodeJS.WritableStream

  constructor(input: NodeJS.ReadableStream, output: NodeJS.WritableStream) {
    this.input = input
    this.output = output
  }

  async confirm(question: string): Promise<boolean> {
    const answer = await this.ask(`${question} [y/N] `, this.output)

    return /^y(es)?$/i.test(answer.trim())
  }

  async readPassword(question: string): Promise<string> {
    // readline повторяет каждый знак в свой вывод, поэтому вопрос печатаем сами, а вывод отдаём в никуда
    this.output.write(question)

    try {
      return await this.ask('', new Writable({ write: (_chunk, _encoding, done) => done() }))
    } finally {
      this.output.write('\n')
    }
  }

  private async ask(question: string, output: NodeJS.WritableStream): Promise<string> {
    const readline = createInterface({ input: this.input, output, terminal: true, historySize: 0 })
    const interruption = new AbortController()

    readline.once('close', () => interruption.abort())

    try {
      return await readline.question(question, { signal: interruption.signal })
    } finally {
      readline.close()
    }
  }
}

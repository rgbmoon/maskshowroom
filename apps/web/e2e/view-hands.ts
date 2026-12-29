import type { Page } from '@playwright/test'

import type { Rgb } from '../tests/fixtures/images'

import { drawCalls, waitFrames } from './gl-probe'
import { findColor } from './screen'
import type { MaskArea, Picture } from './screen'

export type Finger = { id: number; x: number; y: number }

/** Ждёт, пока сцена перестанет рисоваться. Нужен `installGlProbe`. */
export const waitStill = async (page: Page): Promise<void> => {
  for (let before = -1; ;) {
    const draws = await drawCalls(page)
    if (draws === before) return
    before = draws
    await waitFrames(page, 5)
  }
}

/** Где маска на экране, когда всё остановилось. */
export const settledArea = async (page: Page, color: Rgb): Promise<MaskArea> => {
  await waitStill(page)
  const area = await findColor(page, color)
  if (!area) throw new Error('The mask is not on the screen')
  return area
}

/** Где два снимка различаются: доля точек и полоса по высоте. Каналы отличаются больше чем на `tolerance`. */
export const changedArea = (
  before: Picture,
  after: Picture,
  tolerance = 4
): Pick<MaskArea, 'top' | 'bottom' | 'share'> => {
  const { width, height } = before
  const rows: number[] = []
  let changed = 0
  for (let i = 0; i < before.data.length; i += 4) {
    if (![0, 1, 2].some((channel) => Math.abs(before.data[i + channel] - after.data[i + channel]) > tolerance)) continue
    changed += 1
    const row = Math.floor(i / 4 / width)
    if (rows.at(-1) !== row) rows.push(row)
  }
  return { top: (rows[0] ?? 0) / height, bottom: ((rows.at(-1) ?? -1) + 1) / height, share: changed / (width * height) }
}

/** Ведёт мышь с зажатой левой кнопкой и держит её на месте, чтобы не было броска. */
export const drag = async (page: Page, [fromX, fromY]: number[], [toX, toY]: number[]): Promise<void> => {
  await page.mouse.move(fromX, fromY)
  await page.mouse.down()
  await page.mouse.move(toX, toY, { steps: 6 })
  await page.waitForFunction((until) => performance.now() > until, (await now(page)) + 120)
  await page.mouse.up()
}

/**
 * Бросает мышью: нажатие, сдвиг и отпускание за 40 мс. Время событий задано явно, а не паузами: программная отрисовка
 * держит страницу дольше, чем длится бросок.
 */
export const throwBy = async (page: Page, [x, y]: number[], shift: number): Promise<void> => {
  const client = await page.context().newCDPSession(page)
  const start = Date.now() / 1000
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', at: number, delay: number) =>
    client.send('Input.dispatchMouseEvent', {
      type,
      x: at,
      y,
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: type === 'mouseMoved' ? 0 : 1,
      timestamp: start + delay / 1000,
    })
  await Promise.all([
    send('mousePressed', x, 0),
    send('mouseMoved', x + shift / 2, 15),
    send('mouseMoved', x + shift, 30),
    send('mouseReleased', x + shift, 40),
  ])
}

const now = (page: Page): Promise<number> => page.evaluate(() => performance.now())

/** Настоящие касания через протокол браузера: у Playwright есть только одиночное нажатие. */
export const createFingers = async (page: Page) => {
  const client = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Finger[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: fingers })

  return {
    start: (...fingers: Finger[]) => send('touchStart', fingers),
    move: (...fingers: Finger[]) => send('touchMove', fingers),
    /** Остаются только эти пальцы. */
    lift: (...left: Finger[]) => send('touchEnd', left),
  }
}

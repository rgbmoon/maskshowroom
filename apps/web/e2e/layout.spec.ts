import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { contrastRatio, oklchToHex } from '#src/utils/oklch'

import { createLacquerMask, createMasks, createWhiteMask, maskButton, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { decodePng } from './screen'

const LONG_TITLE =
  'The Laughing Keeper of the Third Winter Gate, Carved for a Procession That Was Rained Off and Never Held Again in Town'

/** Слово, которое негде перенести: такой же длины, какую разрешает панель. */
const LONG_WORD = 'Maskenschnitzer'.repeat(8)

const SCREENS = [
  { size: [1440, 900], titles: [LONG_TITLE, LONG_WORD] },
  { size: [1920, 1080], titles: [LONG_TITLE] },
  { size: [820, 1180], titles: [LONG_TITLE] },
  { size: [1180, 820], titles: [LONG_TITLE] },
  { size: [390, 844], titles: [LONG_TITLE, LONG_WORD] },
  { size: [360, 640], titles: [LONG_TITLE] },
  { size: [844, 390], titles: [LONG_TITLE, LONG_WORD] },
]
const LAYOUTS = SCREENS.flatMap(({ size: [width, height], titles }) =>
  titles.map((title) => ({ width, height, title, kind: title === LONG_WORD ? 'very long word' : 'very long title' }))
)

/** Что вышло за край экрана или обрезано: пусто, когда всё на месте. */
const cutOff = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { clientWidth: width, clientHeight: height, scrollWidth } = document.documentElement
    const isFixed = document.querySelector('[data-stage-page]') !== null
    const problems = scrollWidth > width ? [`the page is ${scrollWidth - width}px wider than the screen`] : []

    for (const node of document.querySelectorAll('#app :is(h1, p, a, button, a span, [role=alert])')) {
      // Ряд масок прокручивается, а текст только для чтения с экрана нарочно в один пиксель
      if (node.closest('nav') || node.clientWidth <= 1) continue
      const { left, right, top, bottom } = node.getBoundingClientRect()
      const isOut = left < 0 || right > width + 0.5 || (isFixed && (top < 0 || bottom > height + 0.5))
      // Строка шире своего места заметна и без обрезки; по высоте у плотных строк буквы и так выходят за край
      const isWide = node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1
      const isTall = node.scrollHeight > node.clientHeight + 1 && getComputedStyle(node).overflow !== 'visible'
      if (isOut || isWide || isTall) {
        problems.push(`${node.tagName} ${node.textContent}`)
      }
    }
    return problems
  })

/** Цели меньше 44 px. */
const smallTargets = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('#app :is(a, button)')]
      .filter((node) => {
        const { width, height } = node.getBoundingClientRect()
        return width < 44 || height < 44
      })
      .map((node) => node.textContent ?? '')
  )

for (const { width, height, title: longTitle, kind } of LAYOUTS) {
  test(`fits ${width}×${height} with a ${kind}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const [red, green, blue] = await createMasks(page)
    const long = { ...green, title: longTitle }
    const { answers } = await serveMasks(page, [red, long, blue])
    const expectFits = async () => {
      await page.evaluate(() => document.fonts.ready)
      expect(await cutOff(page)).toEqual([])
      expect(await smallTargets(page)).toEqual([])
    }

    await page.goto('/')
    await expect(maskButton(page, longTitle)).toBeVisible()
    await expectFits()

    await showMask(page, long)
    await expectFits()
    // Имя в ряду сокращено, а целиком — в подсказке
    await expect(page.getByRole('navigation').getByTitle(longTitle)).toHaveCount(1)

    // Название и плашка «назад» не накрывают друг друга
    const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    const back = (await page.getByRole('link', { name: 'All masks' }).boundingBox())!
    const isApart =
      title.x >= back.x + back.width || title.y >= back.y + back.height || title.y + title.height <= back.y
    expect(isApart).toBe(true)

    await showMask(page, red)
    answers.model = (route) => route.fulfill({ status: 500, body: '' })
    await maskButton(page, longTitle).click()
    await expect(page.getByRole('alert')).toContainText(longTitle)
    await expectFits()
  })
}

/**
 * Самая тёмная и самая светлая комнаты. В тёмной тон, у которого контраст с белым наименьший, и светлая маска. `behind` —
 * цвет маски, на которой подпись этой комнаты читается хуже всего.
 */
const ROOMS: { name: string; mask: Mask; behind: string }[] = [
  {
    name: 'darkest',
    behind: '#fff',
    mask: { ...createWhiteMask(), roomColor: oklchToHex({ l: 0.5, c: 0.135, h: 150 }) },
  },
  { name: 'lightest', behind: '#000', mask: createLacquerMask(oklchToHex({ l: 0.78, c: 0.1, h: 85 })) },
]

for (const { name, mask, behind } of ROOMS) {
  for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [390, 844],
    [844, 390],
  ]) {
    test(`keeps the captions readable in the ${name} room at ${width}×${height}`, async ({ page }) => {
      await serveMasks(page, [mask, ...(await createMasks(page))])
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(maskButton(page, mask.title)).toBeVisible()
      const tileTitle = '[aria-label=Masks] > li:first-child a > span:last-child > span'
      expect(await captionContrast(page, tileTitle)).toBeGreaterThanOrEqual(4.5)

      await showMask(page, mask)
      expect(await captionContrast(page, 'h1')).toBeGreaterThanOrEqual(4.5)
      // У телефона боком имён в ряду нет
      if (height < 500) return
      expect(await captionContrast(page, 'nav span[title]')).toBeGreaterThanOrEqual(4.5)
      // Маска подошла вплотную и занимает весь экран: ряд читается и на ней
      await page.addStyleTag({ content: `#stage { background: ${behind} } #stage canvas { visibility: hidden }` })
      expect(await captionContrast(page, 'nav span[title]')).toBeGreaterThanOrEqual(4.5)
    })
  }
}

/** Наименьший контраст подписей с тем, что под ними на снимке: сами подписи на время снимка прозрачны. */
const captionContrast = async (page: Page, selector: string): Promise<number> => {
  const captions = await page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, top, width, height } = node.getBoundingClientRect()
      return { left, top, width, height, color: getComputedStyle(node).color.match(/\d+/g)!.map(Number) }
    })
  )
  const style = `${selector} { color: transparent !important; background: none !important }`
  const picture = await decodePng(page, await page.screenshot({ style }))
  const toHex = (color: ArrayLike<number>) =>
    `#${Array.from(color, (channel) => channel.toString(16).padStart(2, '0')).join('')}`

  let worst = Infinity
  for (const { left, top, width, height, color } of captions) {
    for (let y = Math.ceil(top); y < top + height; y += 2) {
      for (let x = Math.ceil(left); x < left + width; x += 2) {
        if (x < 0 || y < 0 || x >= picture.width || y >= picture.height) continue
        const start = (y * picture.width + x) * 4
        worst = Math.min(worst, contrastRatio(toHex(color), toHex(picture.data.subarray(start, start + 3))))
      }
    }
  }
  expect(worst).toBeLessThan(Infinity)
  return worst
}

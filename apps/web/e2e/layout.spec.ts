import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { contrastRatio, oklchToHex } from '#src/utils/oklch'

import { installGlProbe } from './gl-probe'
import {
  createLacquerMask,
  createMasks,
  createWhiteMask,
  FIGURE_FILE,
  maskButton,
  refuse,
  serveMasks,
  showMask,
} from './masks'
import type { Mask } from './masks'
import { decodePng, findColor } from './screen'
import { changedArea, waitStill } from './view-hands'

// Здесь важны места и цвета, а не движение: фигура стоит, и снимки можно сравнивать
test.use({ contextOptions: { reducedMotion: 'reduce' } })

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

/** Что на странице маски накрывает друг друга. Кнопки проверяем каждую: они не должны налезать и между собой. */
const overlaps = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const parts = [
      ...document.querySelectorAll(
        '#app :is(h1, nav, [aria-label=View] button, [role=alert], [aria-label="Quick tour"])'
      ),
      document.querySelector('#app [data-stage-page] > a')!,
    ].map((node) => ({ name: `${node.tagName} ${node.ariaLabel ?? ''}`, box: node.getBoundingClientRect() }))

    return parts.flatMap(({ name, box }, index) =>
      parts
        .slice(index + 1)
        .filter(({ box: other }) => {
          const width = Math.min(box.right, other.right) - Math.max(box.left, other.left)
          const height = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top)
          return width > 0.5 && height > 0.5
        })
        .map((other) => `${name} + ${other.name}`)
    )
  })

/** Панели выезжают от края: мерить их надо на месте. */
const waitPanels = (page: Page): Promise<unknown> =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations === 1)
        .map((animation) => animation.finished.catch(() => null))
    )
  )

for (const { width, height, title: longTitle, kind } of LAYOUTS) {
  test(`fits ${width}×${height} with a ${kind}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const [red, green, blue] = await createMasks(page)
    const long = { ...green, title: longTitle }
    const { answers } = await serveMasks(page, [red, long, blue])
    const expectFits = async () => {
      await page.evaluate(() => document.fonts.ready)
      await waitPanels(page)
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

    await expect(page.getByRole('group', { name: 'View' }).getByRole('button')).toHaveCount(6)
    expect(await overlaps(page)).toEqual([])

    await showMask(page, red)
    answers.model = (route) => route.fulfill({ status: 500, body: '' })
    await maskButton(page, longTitle).click()
    await expect(page.getByRole('alert')).toContainText(longTitle)
    await expectFits()
  })

  test(`keeps the tour and the help on the screen at ${width}×${height} with a ${kind}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const [red, green] = await createMasks(page)
    const long = { ...green, title: longTitle }
    await serveMasks(page, [red, long], { hasTour: true })

    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion })
      await page.goto(`/masks/${long.id}`)
      await expect(page.getByRole('region', { name: 'Quick tour' })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await waitPanels(page)
      expect(await overlaps(page), reducedMotion).toEqual([])
      expect(await cutOff(page)).toEqual([])
      expect(await smallTargets(page)).toEqual([])
    }

    await page.getByRole('button', { name: 'Help' }).click()
    const help = (await page.getByRole('dialog').boundingBox())!
    expect(help.x).toBeGreaterThanOrEqual(0)
    expect(help.y).toBeGreaterThanOrEqual(0)
    expect(help.x + help.width).toBeLessThanOrEqual(width)
    expect(help.y + help.height).toBeLessThanOrEqual(height)
    // До последней кнопки можно долистать
    await page.getByRole('button', { name: 'Reset the view' }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name: 'Reset the view' })).toBeInViewport({ ratio: 1 })
    expect(await smallTargets(page)).toEqual([])
  })
}

for (const [width, height] of [
  [1440, 900],
  [1180, 820],
  [820, 1180],
  [390, 844],
  [844, 390],
]) {
  test(`keeps the mask clear of the row, the buttons and the tour at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const [wide, tall] = await createMasks(page)
    await serveMasks(page, [wide, tall], { hasTour: true })

    for (const mask of [wide, tall]) {
      await page.goto(`/masks/${mask.id}`)
      const tour = page.getByRole('region', { name: 'Quick tour' })
      await expect(tour).toBeVisible()
      const area = (await findColor(page, mask.color))!
      const left = area.left * width
      const right = area.right * width
      const top = area.top * height
      const bottom = area.bottom * height

      const row = (await page.getByRole('navigation', { name: 'Masks' }).boundingBox())!
      const buttons = (await page.getByRole('group', { name: 'View' }).boundingBox())!
      const back = (await page.getByRole('link', { name: 'All masks' }).boundingBox())!
      // Без движения в плашке все шаги сразу: выше она не бывает
      const plaque = (await tour.boundingBox())!
      for (const [name, box] of Object.entries({ row, buttons, back, plaque })) {
        const isApart = right <= box.x || left >= box.x + box.width || bottom <= box.y || top >= box.y + box.height
        expect(isApart, `${mask.title} and the ${name}`).toBe(true)
      }
    }

    // Без ряда свободного места больше, и маска уходит в его середину. На узком экране кадр зависит ещё и от пропорций
    // места, поэтому доли совпадают не точно; не знай сцена о ряде, они разошлись бы вдвое сильнее
    const withRow = await placeInFreeZone(page, tall)
    await page.unrouteAll()
    await serveMasks(page, [tall], { hasTour: true })
    await page.goto(`/masks/${tall.id}`)
    await expect(page.getByRole('region', { name: 'Quick tour' })).toBeVisible()
    const alone = await placeInFreeZone(page, tall)
    expect(alone.free).not.toEqual(withRow.free)
    expect(Math.abs(alone.x - withRow.x)).toBeLessThan(0.03)
    expect(Math.abs(alone.y - withRow.y)).toBeLessThan(0.03)
  })
}

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [844, 390],
  [1180, 820],
]) {
  test(`keeps the feet above the row and the edge of the screen at ${width}×${height}`, async ({ page, context }) => {
    const masks = await createMasks(page)
    const bare = await context.newPage()
    await bare.route(FIGURE_FILE, refuse)
    for (const each of [page, bare]) {
      await each.setViewportSize({ width, height })
      await installGlProbe(each)
      await serveMasks(each, masks)
      await each.goto(`/masks/${masks[0].id}`)
      await showMask(each, masks[0])
      await each.getByRole('button', { name: 'Full figure' }).click()
      // Ближе всего к зрителю стопа, когда фигура стоит спиной
      for (let i = 0; i < 9; i++) await each.getByRole('button', { name: 'Turn right' }).click()
    }

    const row = (await page.getByRole('navigation', { name: 'Masks' }).boundingBox())!
    const floor = row.height > row.width ? height : row.y
    // Панели на снимках не нужны: стопа могла бы спрятаться за ними
    const shot = async (each: Page) => {
      await waitStill(each)
      return decodePng(each, await each.screenshot({ style: '#app { visibility: hidden }' }))
    }
    for (let i = 0; i < 3; i++) {
      const { bottom } = changedArea(await shot(bare), await shot(page))
      expect(bottom * height).toBeGreaterThan(floor * 0.9)
      expect(bottom * height).toBeLessThan(floor)
      for (const each of [page, bare]) await each.getByRole('button', { name: 'Turn right' }).click()
    }
  })
}

/** Середина маски в долях места, которое оставили панели. */
const placeInFreeZone = async (page: Page, { color }: Mask) => {
  const { width, height } = page.viewportSize()!
  const free = { left: 0, right: width, bottom: height }
  for (const panel of await page.locator('[aria-label=View], nav').all()) {
    const box = (await panel.boundingBox())!
    if (box.width > box.height) free.bottom = Math.min(free.bottom, box.y)
    else if (box.x < width / 2) free.left = box.x + box.width
    else free.right = box.x
  }
  const area = (await findColor(page, color))!
  return {
    free,
    x: (((area.left + area.right) / 2) * width - free.left) / (free.right - free.left),
    y: (((area.top + area.bottom) / 2) * height) / free.bottom,
  }
}

/**
 * Края обоих отрезков светлоты, которые сервер даёт комнатам. В тёмных тон, у которого контраст с белым наименьший, и
 * светлая маска. `behind` — цвет маски, на которой подпись этой комнаты читается хуже всего.
 */
const ROOMS: { name: string; mask: Mask; behind: string }[] = [
  {
    name: 'darkest',
    behind: '#fff',
    mask: { ...createWhiteMask(), roomColor: oklchToHex({ l: 0.45, c: 0.135, h: 150 }) },
  },
  {
    name: 'lightest of the dark',
    behind: '#fff',
    mask: { ...createWhiteMask(), roomColor: oklchToHex({ l: 0.5, c: 0.135, h: 150 }) },
  },
  { name: 'darkest of the light', behind: '#000', mask: createLacquerMask(oklchToHex({ l: 0.62, c: 0.1, h: 25 })) },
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
      // Длинное название достаёт до тени фигуры и до маски
      const long = { ...mask, title: LONG_TITLE }
      await installGlProbe(page)
      await serveMasks(page, [long, ...(await createMasks(page))])
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(maskButton(page, long.title)).toBeVisible()
      const tileTitle = '[aria-label=Masks] > li:first-child a > span:last-child > span'
      expect(await captionContrast(page, tileTitle)).toBeGreaterThanOrEqual(4.5)

      // У телефона боком имён в ряду нет, выбранную маску отмечает одна черта
      const captions = ['h1', 'nav [aria-current] > span:last-child', ...(height < 500 ? [] : ['nav span[title]'])]
      const expectReadable = async (view: string) => {
        await waitStill(page)
        for (const caption of captions) {
          expect(await captionContrast(page, caption), `${caption}, ${view}`).toBeGreaterThanOrEqual(4.5)
        }
      }

      await showMask(page, long)
      await expectReadable('close up')
      const buttons = await buttonContrast(page)
      expect(Math.min(...buttons.enabled)).toBeGreaterThanOrEqual(4.5)
      // Выключенная кнопка бледнее, но её всё равно видно
      expect(Math.max(...buttons.disabled)).toBeLessThan(Math.min(...buttons.enabled))
      expect(Math.min(...buttons.disabled)).toBeGreaterThanOrEqual(3)
      await expectReadable('full figure')

      // Маска подошла вплотную и занимает весь экран. Чёрная и белая — крайние случаи: у любой яркой контраст выше
      await page.addStyleTag({ content: `#stage { background: ${behind} } #stage canvas { visibility: hidden }` })
      await expectReadable('behind a mask')
    })
  }
}

/** Контраст значков и подписей кнопок вида с их плашкой: на общем плане «дальше» выключена. */
const buttonContrast = async (page: Page): Promise<{ enabled: number[]; disabled: number[] }> => {
  await page.getByRole('button', { name: 'Full figure' }).click()
  await expect(page.getByRole('button', { name: 'Zoom out' })).toHaveAttribute('aria-disabled', 'true')
  // Кнопка под указателем другого цвета
  await page.mouse.move(1, 1)
  const buttons = await page.locator('[aria-label=View] button').evaluateAll((nodes) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const toHex = (color: string) => {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const { data } = context.getImageData(0, 0, 1, 1)
      return `#${[...data.subarray(0, 3)].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
    }
    return nodes.map((node) => {
      const { color, backgroundColor } = getComputedStyle(node)
      return { color: toHex(color), background: toHex(backgroundColor), isDisabled: node.ariaDisabled === 'true' }
    })
  })
  const contrastOf = (isDisabled: boolean) =>
    buttons
      .filter((button) => button.isDisabled === isDisabled)
      .map(({ color, background }) => contrastRatio(color, background))
  return { enabled: contrastOf(false), disabled: contrastOf(true) }
}

/** Наименьший контраст подписей с тем, что под ними на снимке: сами подписи на время снимка прозрачны. */
const captionContrast = async (page: Page, selector: string): Promise<number> => {
  const captions = await page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const { left, top, width, height } = node.getBoundingClientRect()
      return { left, top, width, height, color: getComputedStyle(node).color.match(/\d+/g)!.map(Number) }
    })
  )
  const style = `${selector} { color: transparent !important }`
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

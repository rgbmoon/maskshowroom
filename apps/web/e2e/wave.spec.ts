import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { contrastRatio, oklchToHex } from '#src/utils/oklch'

import { installGlProbe, liveObjects, waitFrames } from './gl-probe'
import {
  createLacquerMask,
  createLitMask,
  createMasks,
  createWhiteMask,
  expectMaskReady,
  maskButton,
  serveMasks,
  showMask,
} from './masks'
import type { Mask } from './masks'
import { capture, decodePng } from './screen'
import type { Picture } from './screen'

/** Светлая комната с тёмной маской и тёмная со светлой: так граница видна лучше всего, а подписи меняют цвет целиком. */
const LIGHT: Mask = { ...createLacquerMask(oklchToHex({ l: 0.74, c: 0.1, h: 60 })), title: 'Long Beak' }
const DARK: Mask = { ...createWhiteMask(), title: 'Black Oni', roomColor: oklchToHex({ l: 0.47, c: 0.1, h: 25 }) }

/** Волна идёт: страница красится по кругу. */
const wavePage = (page: Page) => page.locator('[data-stage-page][data-wave]')

const pause = (page: Page) =>
  page.evaluate(() => Date.now()).then((time) => page.clock.pauseAt(new Date(time + 60_000)))

/** Показывает первую маску и останавливает время: дальше кадры волны выдаёт сам тест. */
const openStopped = async (page: Page, masks: Mask[]) => {
  await page.clock.install()
  await serveMasks(page, masks)
  await page.goto(`/masks/${masks[0].id}`)
  await showMask(page, masks[0])
  await page.evaluate(() => document.fonts.ready)
  await waitFrames(page, 5)
  await pause(page)
}

/** Начинает волну и ведёт её столько миллисекунд. */
const startWave = async (page: Page, { title }: Mask, ms: number) => {
  await maskButton(page, title).click()
  await expect(wavePage(page)).toBeAttached()
  await page.clock.runFor(ms)
}

/** Круг, каким его знает страница: по нему прокрашена подложка ряда. */
const circleOf = (page: Page) =>
  page.locator('[data-fade]').evaluate((fade: HTMLElement) => {
    const { left, top } = fade.getBoundingClientRect()
    const [x, y, radius] = /circle at (\S+)px (\S+)px, .*? ([\d.]+)px,/
      .exec(fade.style.background)!
      .slice(1)
      .map(Number)
    return { x: x + left, y: y + top, radius }
  })

/** Доля точек свободной стены, которые отличаются от другого снимка. `isInside` выбирает точки по расстоянию до центра. */
const wallDifference = (
  picture: Picture,
  other: Picture,
  { x: centerX, y: centerY }: { x: number; y: number },
  isInside: (distance: number) => boolean
) => {
  let [count, changed] = [0, 0]
  // Слева от фигуры: туда не достают ни она, ни её тень
  for (let y = 60; y < picture.height * 0.75; y += 3) {
    for (let x = 0; x < picture.width * 0.3; x += 3) {
      if (!isInside(Math.hypot(x - centerX, y - centerY))) continue
      const start = (y * picture.width + x) * 4
      count += 1
      if ([0, 1, 2].some((channel) => Math.abs(picture.data[start + channel] - other.data[start + channel]) > 4)) {
        changed += 1
      }
    }
  }
  expect(count).toBeGreaterThan(200)
  return changed / count
}

for (const [from, to] of [
  [LIGHT, DARK],
  [DARK, LIGHT],
]) {
  test(`draws ${to.title} inside the circle and ${from.title} outside it`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openStopped(page, [from, to])
    const before = await capture(page)

    await startWave(page, to, 650)
    const circle = await circleOf(page)
    const during = await capture(page)
    await page.clock.runFor(1000)
    await expect(wavePage(page)).toHaveCount(0)
    const after = await capture(page)

    expect(circle.radius).toBeGreaterThan(450)
    // Ободок светлее обеих комнат: его полоса не в счёт
    expect(wallDifference(during, before, circle, (distance) => distance > circle.radius + 50)).toBeLessThan(0.002)
    expect(wallDifference(during, after, circle, (distance) => distance < circle.radius - 50)).toBeLessThan(0.002)
    expect(wallDifference(before, after, circle, () => true)).toBeGreaterThan(0.99)
  })
}

test('keeps every caption readable while the circle passes it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openStopped(page, [LIGHT, DARK, ...(await createMasks(page))])
  await startWave(page, DARK, 16)

  let reached = 0
  for (let time = 0; time < 960; time += 96) {
    await page.clock.runFor(96)
    if ((await wavePage(page).count()) === 0) break
    const circle = await circleOf(page)
    for (const { text, contrast, distance, size } of await captionsOf(page, circle)) {
      // Граница прямо под подписью: через кадр-другой она уйдёт дальше
      if (Math.abs(distance - circle.radius) < size) continue
      expect(contrast, `${text} at ${Math.round(circle.radius)}px`).toBeGreaterThanOrEqual(4.5)
      if (distance < circle.radius) reached += 1
    }
  }
  expect(reached).toBeGreaterThan(5)
})

/** Контраст подписей с тем, что под ними на снимке, и их место относительно центра круга. */
const captionsOf = async (page: Page, { x, y }: { x: number; y: number }) => {
  // Цвет части меняют плавно, а здесь важно, к чему он придёт
  const captions = await page.locator('h1, nav span[title]').evaluateAll((nodes) => {
    for (const animation of document.getAnimations()) if (animation instanceof CSSTransition) animation.finish()
    return nodes.map((node) => {
      const { left, top, width, height } = node.getBoundingClientRect()
      const color = getComputedStyle(node).color.match(/\d+/g)!.map(Number)
      return { text: node.textContent ?? '', left, top, width, height, color }
    })
  })
  const style = ':is(h1, nav span) { color: transparent !important; transition: none !important }'
  const picture = await decodePng(page, await page.screenshot({ style }))
  const toHex = (color: ArrayLike<number>) =>
    `#${Array.from(color, (channel) => channel.toString(16).padStart(2, '0')).join('')}`

  return captions.map(({ text, left, top, width, height, color }) => {
    let contrast = Infinity
    for (let row = Math.ceil(top); row < top + height; row += 2) {
      for (let column = Math.ceil(left); column < left + width; column += 2) {
        const start = (row * picture.width + column) * 4
        contrast = Math.min(contrast, contrastRatio(toHex(color), toHex(picture.data.subarray(start, start + 3))))
      }
    }
    const distance = Math.hypot(left + width / 2 - x, top + height / 2 - y)
    return { text, contrast, distance, size: width / 2 + 20 }
  })
}

test('switches the title and its backing without a moment when they merge', async ({ page }) => {
  await openStopped(page, [LIGHT, DARK])
  await startWave(page, DARK, 16)
  // Круг доходит до названия последним
  for (let i = 0; i < 60 && (await page.locator('h1[data-reached]').count()) === 0; i++) await page.clock.runFor(16)

  const colors = await page.locator('h1').evaluate((title) => {
    const transitions = title.getAnimations().filter((animation) => animation instanceof CSSTransition)
    for (const transition of transitions) transition.pause()
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const toHex = (color: string) => {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return `#${[...context.getImageData(0, 0, 1, 1).data.subarray(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
    }
    return Array.from({ length: 15 }, (_, step) => {
      for (const transition of transitions) transition.currentTime = step * 10
      const { color, backgroundColor } = getComputedStyle(title)
      return [toHex(color), toHex(backgroundColor)]
    })
  })

  expect(new Set(colors.map(([, background]) => background)).size).toBeGreaterThan(5)
  for (const [color, background] of colors) expect(contrastRatio(color, background)).toBeGreaterThan(2.8)
})

test('leaves nothing behind after ten quick changes', async ({ page }) => {
  test.setTimeout(120_000)
  const masks = [...(await createMasks(page)), createLacquerMask(), createLitMask()]
  await serveMasks(page, masks)
  await installGlProbe(page)
  await page.goto(`/masks/${masks[0].id}`)
  await expectMaskReady(page)
  const rest = async () => {
    await expect(wavePage(page)).toHaveCount(0)
    await waitFrames(page, 3)
  }
  // Первый круг прогревает то, что three.js создаёт один раз на всё время
  for (const mask of [...masks, masks[0]]) {
    await showMask(page, mask)
    await rest()
  }
  const before = await liveObjects(page)

  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('n')
    // Через раз следующую выбирают посреди волны, иначе — пока прошлая ещё грузится
    if (i % 2 === 1) await expect(wavePage(page)).toBeAttached()
    await waitFrames(page, i % 4)
  }
  await showMask(page, masks[0])
  await rest()

  expect(await liveObjects(page)).toEqual(before)
})

test('goes on to the next mask when it is chosen in the middle of the wave', async ({ page }) => {
  const [red, green, blue] = await createMasks(page)
  await openStopped(page, [red, green, blue])
  await startWave(page, green, 400)
  const { radius } = await circleOf(page)

  await maskButton(page, blue.title).click()
  await expect(page.getByRole('status')).toHaveText(`Loading ${blue.title}`)
  await page.clock.runFor(16)
  const next = (await circleOf(page)).radius
  expect(next).toBeGreaterThan(radius)
  expect(next).toBeLessThan(radius * 1.4)

  // Осталась треть волны: втрое быстрее обычного
  await page.clock.runFor(220)
  await expect(page.getByRole('status')).toHaveText(`${blue.title} is ready.`)
  await page.clock.runFor(1000)
  await expect(wavePage(page)).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText(blue.title)
})

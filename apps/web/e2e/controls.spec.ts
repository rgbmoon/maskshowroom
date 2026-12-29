import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { createMasks, expectMaskReady, maskButton, maskHeading, serveMasks, showMask } from './masks'
import type { Mask } from './masks'
import { createFingers } from './view-hands'

// Здесь важно, что меняют кнопки и клавиши, а не движение: фигура стоит. С живой их проверяет tour.spec.ts
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true })
const scene = (page: Page) => page.getByRole('group', { name: /^Figure wearing/ })
const help = (page: Page) => page.getByRole('dialog', { name: 'How to look around' })
const row = (page: Page) => page.getByRole('navigation', { name: 'Masks' })
const pathOf = ({ id }: Mask) => `/masks/${id}`

/** Что о виде услышит посетитель с программой чтения с экрана: по этому тексту видно, что поменялось. */
const expectVoice = (page: Page, text: string) =>
  expect(page.locator('[data-stage-page] [aria-live]:not([role])')).toHaveText(text)

const openMasks = async (page: Page): Promise<Mask[]> => {
  const masks = await createMasks(page)
  await serveMasks(page, masks)
  await page.goto('/')
  await showMask(page, masks[0])
  return masks
}

/** Столько одинаковых масок, что ряд не помещается. */
const openLongRow = async (page: Page): Promise<void> => {
  const [red] = await createMasks(page)
  const masks = Array.from({ length: 30 }, (_, i) => ({
    ...red,
    id: `${String(10_000_000 + i)}-1111-4111-8111-111111111111`,
    title: `Mask ${i + 1}`,
  }))
  await serveMasks(page, masks)
  await page.goto(pathOf(masks[0]))
  await expectMaskReady(page)
}

test('turns and zooms with the buttons and keeps the focus at the limit', async ({ page }) => {
  await openMasks(page)

  await button(page, 'Turn right').click()
  await expectVoice(page, 'Facing you.')
  await button(page, 'Turn left').click()
  await button(page, 'Turn left').click()
  await expectVoice(page, 'Turned 45° left.')

  const closer = button(page, 'Zoom in')
  for (let i = 0; i < 4; i++) {
    await expect(closer).not.toHaveAttribute('aria-disabled')
    await closer.click()
  }
  await expectVoice(page, 'Zoomed in 100%.')
  await expect(closer).toHaveAttribute('aria-disabled', 'true')
  await expect(closer).toBeFocused()
  await page.keyboard.press('Enter')

  await button(page, 'Full figure').click()
  await expectVoice(page, 'Full figure.')
  await expect(button(page, 'Zoom out')).toHaveAttribute('aria-disabled', 'true')
  await expect(closer).not.toHaveAttribute('aria-disabled')
  await button(page, 'Close up').click()
  await expectVoice(page, 'Close up.')
  await expect(button(page, 'Full figure')).toBeFocused()
})

test('turns, tilts and zooms with the keys', async ({ page }) => {
  await openMasks(page)

  for (const [keys, voice] of [
    [['ArrowRight'], 'Facing you.'],
    [['Shift+ArrowRight'], 'Turned 45° right.'],
    [['ArrowLeft', 'ArrowLeft', 'ArrowLeft'], 'Facing you.'],
    [['ArrowUp'], 'From below.'],
    [['ArrowDown', 'ArrowDown'], 'From above.'],
    [['+', '='], 'Zoomed in 50%.'],
    [['-'], 'Zoomed in 25%.'],
    [['f'], 'Full figure.'],
    [['f'], 'Close up.'],
    [['0'], 'Turned 15° left, Eye level.'],
  ] as const) {
    for (const key of keys) await page.keyboard.press(key)
    await expectVoice(page, voice)
  }
})

test('knows the letters by their place on the keyboard and leaves other keys to the browser', async ({ page }) => {
  await openMasks(page)
  /** Перехватила ли страница клавишу. Настоящие сочетания увели бы браузер из теста. */
  const isTaken = (init: Pick<KeyboardEventInit, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'metaKey'>) =>
    page.evaluate(
      (options) => !window.dispatchEvent(new KeyboardEvent('keydown', { ...options, cancelable: true })),
      init
    )

  expect(await isTaken({ key: 'а', code: 'KeyF' })).toBe(true)
  await expect(button(page, 'Close up')).toBeVisible()

  for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    for (const key of [
      { key: 'f', code: 'KeyF' },
      { key: '+', code: 'Equal' },
      { key: '-', code: 'Minus' },
      { key: '0', code: 'Digit0' },
      { key: 'ArrowLeft', code: 'ArrowLeft' },
    ]) {
      expect(await isTaken({ ...key, ...modifier }), JSON.stringify({ ...key, ...modifier })).toBe(false)
    }
  }
  for (const key of ['Tab', ' ', 'Enter', 'PageUp', 'PageDown', 'Home', 'End']) {
    expect(await isTaken({ key }), key).toBe(false)
  }
  await expect(button(page, 'Close up')).toBeVisible()
})

test('changes masks with N and P around the row', async ({ page }) => {
  const [red, green, blue] = await openMasks(page)

  for (const [key, mask] of [
    ['n', green],
    ['n', blue],
    ['n', red],
    ['p', blue],
  ] as const) {
    await page.keyboard.press(key)
    await expect(page).toHaveURL(pathOf(mask))
    await expect(page.getByRole('status')).toHaveText(`${mask.title} is ready.`)
  }

  // Смены не копятся в истории
  await page.goBack()
  await expect(page).toHaveURL('/')
})

test('keeps the arrows for the row while it has the focus', async ({ page }) => {
  const [red, green, blue] = await openMasks(page)
  await maskButton(page, red.title).focus()

  await page.keyboard.press('ArrowRight')
  await expect(maskButton(page, green.title)).toBeFocused()
  // Остальные клавиши в ряду работают; повернись фигура, фраза началась бы с поворота
  await page.keyboard.press('+')
  await expectVoice(page, 'Zoomed in 25%.')
  await page.keyboard.press('-')
  await page.keyboard.press('f')
  await expectVoice(page, 'Full figure.')

  await page.keyboard.press('p')
  await expect(maskHeading(page, blue.title)).toBeVisible()
  await expect(maskButton(page, blue.title)).toBeFocused()
})

test('lets the visitor turn the single-key shortcuts off', async ({ page }) => {
  await openMasks(page)
  await page.keyboard.press('?')
  await help(page).getByRole('checkbox', { name: 'Use single-key shortcuts' }).uncheck()
  await page.keyboard.press('Escape')
  // Окно закрылось совсем, раз фокус вернулся
  await expect(button(page, 'Help')).toBeFocused()

  const expectOff = async () => {
    await page.getByRole('heading', { level: 1 }).focus()
    for (const key of ['f', '+', 'n', '?']) await page.keyboard.press(key)
    // Стрелка — не знак, она действует; больше ничего не изменилось
    await page.keyboard.press('ArrowRight')
    await expectVoice(page, 'Facing you.')
    await expect(help(page)).toBeHidden()
    await expect(page.getByRole('status')).toHaveText('Red is ready.')
  }
  await expectOff()
  await page.reload()
  await expectMaskReady(page)
  await expectOff()

  // На самой сцене они нужны и действуют. Нажатие на неё тоже переводит туда фокус
  await page.mouse.click(700, 300)
  await expect(scene(page)).toBeFocused()
  await page.keyboard.press('f')
  await expectVoice(page, 'Full figure.')
})

test('goes back with Escape one step at a time', async ({ page }) => {
  const [red] = await openMasks(page)
  await page.keyboard.press('+')
  await expect(button(page, 'Full figure')).toBeVisible()
  await button(page, 'Help').click()

  await page.keyboard.press('Escape')
  await expect(help(page)).toBeHidden()
  await expectVoice(page, 'Zoomed in 25%.')
  await page.keyboard.press('Escape')
  await expectVoice(page, 'Close up.')
  await expect(page).toHaveURL(pathOf(red))
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/')
  await expect(maskButton(page, red.title)).toBeFocused()
})

test('opens the help, keeps the keys away from the figure and gives the focus back', async ({ page }) => {
  await openMasks(page)
  await button(page, 'Turn right').click()
  await expectVoice(page, 'Facing you.')

  const openByKey = async () => {
    // Кнопки под рукой у клавиши не было: само окно вернуло бы фокус на «вправо»
    await button(page, 'Turn right').focus()
    await page.keyboard.press('h')
  }
  for (const open of [() => button(page, 'Help').click(), openByKey]) {
    await open()
    await expect(help(page)).toBeVisible()
    await expect(help(page).locator(':focus')).toHaveCount(1)
    for (const key of ['ArrowRight', 'f', 'n']) await page.keyboard.press(key)
    await button(page, 'Close help').click()
    await expect(help(page)).toBeHidden()
    await expect(button(page, 'Help')).toBeFocused()
    await expect(page.getByRole('status')).toHaveText('Red is ready.')
    await expect(button(page, 'Full figure')).toBeVisible()
  }

  // Нажатие мимо окна тоже закрывает его
  await button(page, 'Help').click()
  await page.mouse.click(20, 300)
  await expect(help(page)).toBeHidden()

  await button(page, 'Help').click()
  await button(page, 'Reset the view').click()
  await expect(help(page)).toBeHidden()
  await expectVoice(page, 'Turned 15° left.')
})

test('says where the figure faces once, when it stops', async ({ page }) => {
  await openMasks(page)
  // Дальше время идёт, только когда его двигает тест
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 60_000)
  await page.evaluate(() => {
    const voice = document.querySelector('[data-stage-page] [aria-live]:not([role])')!
    const phrases: string[] = []
    Object.assign(window, { phrases })
    new MutationObserver(() => phrases.push(voice.textContent)).observe(voice, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  })

  const phrases = () => page.evaluate(() => Reflect.get(window, 'phrases') as string[])

  for (let i = 0; i < 8; i++) {
    await page.clock.fastForward(400)
    await page.keyboard.press('ArrowRight')
  }
  await page.clock.fastForward(400)
  expect(await phrases()).toEqual([])
  await page.clock.fastForward(200)
  expect(await phrases()).toEqual(['Turned 105° right.'])
})

test('has no view buttons without WebGL', async ({ page }) => {
  const masks = await createMasks(page)
  await serveMasks(page, masks)
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto(pathOf(masks[0]))

  await expect(page.getByRole('status')).toHaveText('3D is off in this browser.')
  await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0)
  await page.keyboard.press('n')
  await expect(page).toHaveURL(pathOf(masks[1]))
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/')
})

test('scrolls the row with the wheel and does not let it zoom the page', async ({ page }) => {
  await openLongRow(page)
  await maskButton(page, 'Mask 1').hover()

  await page.mouse.wheel(0, 300)
  await expect.poll(() => row(page).evaluate((node) => node.scrollLeft)).toBeGreaterThan(200)

  // Щипок на трекпаде приходит колесом с Ctrl
  for (const over of [row(page), button(page, 'Turn left'), page.getByRole('link', { name: 'All masks' })]) {
    const isRefused = await over.evaluate(
      (node) => !node.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, bubbles: true, cancelable: true }))
    )
    expect(isRefused).toBe(true)
  }
})

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('does not zoom the page with a pinch over the panels and scrolls the row with a finger', async ({ page }) => {
    await openLongRow(page)
    const fingers = await createFingers(page)
    const scale = () => page.evaluate(() => window.visualViewport!.scale)
    const pinch = async (y: number) => {
      const at = (gap: number) => [
        { id: 1, x: 195 - gap, y },
        { id: 2, x: 195 + gap, y },
      ]
      await fingers.start(...at(20))
      for (const gap of [40, 70, 100, 140]) await fingers.move(...at(gap))
      await fingers.lift()
    }

    // Кнопки, потом ряд
    for (const y of [816, 740]) {
      await pinch(y)
      expect(await scale()).toBe(1)
    }

    const before = await row(page).evaluate((node) => node.scrollLeft)
    await fingers.start({ id: 1, x: 330, y: 740 })
    for (const x of [300, 260, 200, 140, 80]) await fingers.move({ id: 1, x, y: 740 })
    await fingers.lift()
    await expect.poll(() => row(page).evaluate((node) => node.scrollLeft)).toBeGreaterThan(before + 100)
  })
})

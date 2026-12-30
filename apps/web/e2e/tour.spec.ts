import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

import { installGlProbe } from './gl-probe'
import { createMasks, expectMaskReady, FIGURE_FILE, maskButton, refuse, serveMasks } from './masks'
import type { Mask } from './masks'
import { createFingers, drag, waitStill } from './view-hands'
import type { Finger } from './view-hands'

const tour = (page: Page) => page.getByRole('region', { name: 'Quick tour' })
const status = (page: Page) => page.getByRole('status')
/** Точка-палец или колёсико, которыми тур показывает жест. */
const pointer = (page: Page) => page.locator('[data-step]').first()
const scene = (page: Page) => page.getByRole('group', { name: /^Figure wearing/ })

const openMask = async (page: Page, count = 3): Promise<Mask[]> => {
  const masks = (await createMasks(page)).slice(0, count)
  await serveMasks(page, masks, { hasTour: true })
  await page.goto(`/masks/${masks[0].id}`)
  await expect(tour(page)).toBeVisible()
  return masks
}

const expectNoTour = async (page: Page) => {
  await page.reload()
  await expectMaskReady(page)
  await expect(tour(page)).toHaveCount(0)
}

test('leads a new visitor through all the steps once', async ({ page }) => {
  const [, green] = await openMask(page)

  await expect(status(page)).toHaveText('Step 1 of 4. Turn the figure. Drag it, or press the arrow keys.')
  await expect(tour(page)).toContainText('Turn the figure')
  await expect(pointer(page)).toBeAttached()
  // Мышью, колесом, кнопкой и клавишей: засчитывается всё
  await drag(page, [700, 300], [900, 300])
  await expect(status(page)).toHaveText('Step 2 of 4. Move in on the mask. Scroll up, or press +.')
  await page.mouse.move(700, 300)
  await page.mouse.wheel(0, -200)
  await expect(status(page)).toContainText('Step 3 of 4. Step back.')
  await page.getByRole('button', { name: 'Full figure' }).click()
  await expect(status(page)).toContainText('Step 4 of 4. Change the mask.')

  // Маску тур сам не меняет, только обводит соседнюю
  await expect(pointer(page)).toHaveCount(0)
  await expect(maskButton(page, green.title)).toHaveAttribute('data-hinted')
  await page.keyboard.press('n')
  await expect(status(page)).toHaveText('That’s all of it. Press ? to see it again.')
  await expect(tour(page)).toHaveCount(0)
  await expect(status(page)).toHaveText('Green is ready.')

  await expectNoTour(page)
})

for (const { name, skip } of [
  { name: 'the button', skip: (page: Page) => page.getByRole('button', { name: 'Skip tour' }).click() },
  { name: 'Escape', skip: (page: Page) => page.keyboard.press('Escape') },
]) {
  test(`is skipped for good with ${name}`, async ({ page }) => {
    const [red] = await openMask(page)
    await page.getByRole('button', { name: 'Skip tour' }).focus()

    await skip(page)

    await expect(tour(page)).toHaveCount(0)
    // Кнопка с фокусом исчезла: он перешёл к сцене, а страница осталась
    await expect(scene(page)).toBeFocused()
    await expect(page).toHaveURL(`/masks/${red.id}`)
    await expectNoTour(page)
  })
}

test('opens the room of the next mask in the last step and gives way to the visitor', async ({ page }) => {
  const [red, green] = (await createMasks(page)).slice(0, 2)
  const { requests } = await serveMasks(page, [red, green], { hasTour: true })
  await page.goto(`/masks/${red.id}`)
  await expect(status(page)).toContainText('Step 1 of 4.')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(status(page)).toContainText('Step 2 of 4.')
  await page.keyboard.press('+')
  await expect(status(page)).toContainText('Step 3 of 4.')
  await page.keyboard.press('f')
  await expect(status(page)).toContainText('Step 4 of 4.')

  // Круг открывается и закрывается сам, раз за разом
  const wave = page.locator('[data-wave]')
  for (let i = 0; i < 2; i++) {
    await expect(wave).toBeAttached()
    await expect(wave).toHaveCount(0)
  }
  await expect(wave).toBeAttached()
  await page.mouse.move(700, 300)
  await page.mouse.down()
  await expect(wave).toHaveCount(0)
  await page.mouse.up()

  // Модель соседней маски ради подсказки не загружали, и маска на сцене прежняя
  expect(requests.models).toEqual([red.title])
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(red.title)
})

test('has three steps with the only mask', async ({ page }) => {
  await openMask(page, 1)

  await expect(status(page)).toContainText('Step 1 of 3.')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(status(page)).toContainText('Step 2 of 3.')
  await page.keyboard.press('+')
  await expect(status(page)).toContainText('Step 3 of 3.')
  await page.keyboard.press('f')
  await expect(status(page)).toContainText('That’s all of it.')
})

test('gives the figure over as soon as it is touched', async ({ page }) => {
  await installGlProbe(page)
  // Живая фигура шевелится и сама. Без неё на сцене одна маска, и двигать её может только показ
  await page.route(FIGURE_FILE, refuse)
  await openMask(page)
  await expect(pointer(page)).toBeAttached()

  await page.mouse.move(700, 300)
  await page.mouse.down()
  await expect(pointer(page)).toHaveCount(0)
  // Пока кнопка зажата, показ ничего не двигает
  await waitStill(page)
  await page.mouse.up()

  // Посетитель ничего не сделал: показ начинается снова
  await expect(pointer(page)).toBeAttached()
  await expect(status(page)).toContainText('Step 1 of 4.')
})

test('starts again from the help', async ({ page }) => {
  await openMask(page)
  await page.getByRole('button', { name: 'Skip tour' }).click()

  await page.getByRole('button', { name: 'Help' }).click()
  await page.getByRole('button', { name: 'Show me on the figure' }).click()

  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(status(page)).toContainText('Step 1 of 4.')
  // Помощь поверх тура останавливает показ, но не сам тур
  await page.keyboard.press('h')
  await expect(pointer(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(tour(page)).toBeVisible()
})

test('lists the steps instead of the show when the visitor asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openMask(page)

  await expect(tour(page).getByRole('listitem')).toHaveCount(4)
  await expect(pointer(page)).toHaveCount(0)
  await expect(status(page)).toContainText('Step 1 of 4.')

  await page.keyboard.press('f')
  await expect(tour(page).getByRole('listitem').filter({ hasText: 'Done.' })).toHaveText(/^Step back/)
  await page.keyboard.press('Shift+ArrowRight')
  await expect(tour(page).getByRole('listitem').filter({ hasText: 'Done.' })).toHaveCount(2)
  await expect(status(page)).toContainText('Step 2 of 4. Move in on the mask.')

  await page.getByRole('button', { name: 'Got it' }).click()
  await expect(tour(page)).toHaveCount(0)
  await expectNoTour(page)
})

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('counts the gestures', async ({ page }) => {
    const [, green] = await openMask(page)
    const fingers = await createFingers(page)
    const pair = (gap: number): Finger[] => [
      { id: 1, x: 195 - gap, y: 300 },
      { id: 2, x: 195 + gap, y: 300 },
    ]

    await expect(status(page)).toHaveText('Step 1 of 4. Turn the figure. Drag sideways with one finger.')
    await fingers.start({ id: 1, x: 100, y: 300 })
    for (const x of [140, 200, 260, 300]) await fingers.move({ id: 1, x, y: 300 })
    await fingers.lift()

    await expect(status(page)).toHaveText('Step 2 of 4. Move in on the mask. Spread two fingers, or tap twice.')
    await fingers.start(...pair(40))
    for (const gap of [55, 70, 85, 100]) await fingers.move(...pair(gap))
    await fingers.lift()

    await expect(status(page)).toHaveText('Step 3 of 4. Step back. Pinch until you see the whole figure.')
    // Щипок ведёт от того, что видно: одного может не хватить до общего плана
    await expect(async () => {
      await fingers.start(...pair(170))
      for (const gap of [120, 80, 40, 15]) await fingers.move(...pair(gap))
      await fingers.lift()
      await expect(status(page)).toContainText('Step 4 of 4.', { timeout: 2000 })
    }).toPass()

    await maskButton(page, green.title).tap()
    await expect(status(page)).toHaveText('That’s all of it. Tap ? to see it again.')
  })
})

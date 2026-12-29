import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

import { SESSION_USER_FIXTURE } from '@maskshowroom/contracts/fixtures/auth'

import { PASSWORD } from './admin-api'

/** Файл для поля загрузки. */
export const glbFile = (buffer: Buffer = Buffer.from('glTF'), name = 'mask.glb') => ({
  name,
  mimeType: 'model/gltf-binary',
  buffer,
})

export const fileInput = (page: Page): Locator => page.getByLabel(/^(Choose a|Replace the) model file$/)
export const titleInput = (page: Page): Locator => page.getByRole('textbox', { name: 'Title' })
export const saveButton = (page: Page): Locator => page.getByRole('button', { name: 'Save', exact: true })
export const slider = (page: Page, name: string): Locator => page.getByRole('slider', { name, exact: true })
export const exact = (page: Page, name: string): Locator =>
  page.getByRole('spinbutton', { name: `${name}, exact value`, exact: true })
export const showroomList = (page: Page): Locator => page.getByRole('list', { name: 'Showrooms' })

export const signIn = async (page: Page, password = PASSWORD): Promise<void> => {
  await page.getByRole('textbox', { name: 'Login' }).fill(SESSION_USER_FIXTURE.login)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** Страница без горизонтальной прокрутки, и форма внутри неё тоже. */
export const expectNoSideScroll = async (page: Page): Promise<void> => {
  const overflow = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('#app *')]
      .filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== 'hidden')
      // У строчных элементов ширины нет, у `sr-only` она нарочно в пиксель, а длинный текст в поле прокручивает само поле
      .filter((node) => node.clientWidth > 1 && node.tagName !== 'INPUT')
      .map((node) => `${node.tagName} ${node.className}`)
  )
  expect(overflow).toEqual([])
}

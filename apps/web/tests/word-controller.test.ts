import { configure, runInAction } from 'mobx'
import { Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'

import { wallPlacer, wordOpacity, wordZone } from '#src/controllers/wave-utils'
import { WordController } from '#src/controllers/word'
import { MaskStore } from '#src/stores/mask'
import { ViewStore } from '#src/stores/view'
import { ROOM } from '#src/views/constants'
import type { Rect } from '#src/views/types'
import { WordView } from '#src/views/word'

import { createViewStage } from './fixtures/view-stage'
import { settle } from './fixtures/wave-stage'

configure({ enforceActions: 'always' })

const SCREENS = [
  { name: 'a desktop', width: 1440, height: 900, insets: { top: 0, right: 0, bottom: 140, left: 0 }, caption: 40 },
  { name: 'a phone', width: 390, height: 844, insets: { top: 0, right: 0, bottom: 176, left: 0 }, caption: 32 },
  {
    name: 'a phone on its side',
    width: 844,
    height: 390,
    insets: { top: 0, right: 60, bottom: 0, left: 78 },
    caption: 30,
  },
]

const setup = () => {
  const store = new MaskStore({ get: () => new Promise(() => {}) })
  const target = new ViewStore()
  const view = new WordView()
  const camera = { view: { turn: 0, zoom: 0, face: { x: 0, y: 0 }, height: 900 } }
  const ticker = { invalidate: vi.fn() }
  let finishFont = () => {}
  const load = () => new Promise<void>((resolve) => (finishFont = resolve))
  const typeset = vi.fn((title: string, zone: Rect) => ({
    image: { title } as unknown as HTMLCanvasElement,
    place: zone,
  }))
  const word = new WordController(store, target, view, { load, typeset }, camera, ticker)
  word.mount()
  word.resize(1440, 900)
  const setTitle = (title: string | null) => runInAction(() => (store.shownTitle = title))
  return { store, target, view, camera, ticker, typeset, word, setTitle, finishFont: () => finishFont() }
}

describe('wordZone', () => {
  it.each(SCREENS)('stays under the caption and away from the panels on $name', ({ caption, ...viewport }) => {
    const { insets, width, height } = viewport
    const zone = wordZone(viewport, caption)

    expect(zone.y).toBeGreaterThanOrEqual(caption + 10)
    expect(zone.x).toBeGreaterThanOrEqual(insets.left + 16)
    expect(zone.x + zone.width).toBeLessThanOrEqual(width - insets.right)
    expect(zone.y + zone.height).toBeLessThanOrEqual(height - insets.bottom)
    expect(zone.height).toBeGreaterThan(100)
  })
})

describe('wallPlacer', () => {
  /** Где на экране углы надписи, CSS-пиксели, глазами настоящей камеры. */
  const seen = ({ width, height, insets }: (typeof SCREENS)[number], place: Rect, zoom: number) => {
    const stage = createViewStage({ width, height, isReduced: true })
    stage.store.setInsets(insets)
    stage.store.zoomTo(zoom)
    const { camera } = stage
    camera.updateMatrixWorld()
    const wall = wallPlacer({ width, height, insets }, zoom)(place)
    return [new Vector3(wall.x, wall.y + wall.height, ROOM.wallZ), new Vector3(wall.x + wall.width, wall.y, ROOM.wallZ)]
      .map((corner) => corner.project(camera))
      .map(({ x, y }) => ({ x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height }))
  }

  it.each(SCREENS)('keeps the letters in the same place of the screen up to the close-up on $name', (screen) => {
    const place = wordZone(screen, screen.caption)
    for (const zoom of [-1, -0.4, 0]) {
      const [topLeft, bottomRight] = seen(screen, place, zoom)
      expect(topLeft.x).toBeCloseTo(place.x, 3)
      expect(topLeft.y).toBeCloseTo(place.y, 3)
      expect(bottomRight.x).toBeCloseTo(place.x + place.width, 3)
      expect(bottomRight.y).toBeCloseTo(place.y + place.height, 3)
    }
  })

  it('leaves the letters on the wall when the camera comes closer', () => {
    const [screen] = SCREENS
    const place = wordZone(screen, screen.caption)

    expect(wallPlacer(screen, 1)(place)).toEqual(wallPlacer(screen, 0)(place))
    const [topLeft, bottomRight] = seen(screen, place, 1)
    expect(bottomRight.x - topLeft.x).toBeGreaterThan(place.width * 1.3)
  })
})

it('fades the letters near the mask', () => {
  expect([-1, 0, 0.25, 0.5, 2].map(wordOpacity)).toEqual([1, 1, 0.575, expect.closeTo(0.15), expect.closeTo(0.15)])
})

describe('WordController', () => {
  it('writes nothing until the font is ready', async () => {
    const { word, setTitle, typeset, finishFont, ticker, view } = setup()
    setTitle('Oni')
    word.place()
    expect(typeset).not.toHaveBeenCalled()

    ticker.invalidate.mockClear()
    finishFont()
    await settle()
    expect(ticker.invalidate).toHaveBeenCalledOnce()
    word.place()
    expect(typeset.mock.calls.map(([title]) => title)).toEqual(['Oni'])
    expect(view.uniforms.inside.opacity.value).toBe(1)
  })

  it('sets the title again only when it or its place has changed', async () => {
    const { word, store, target, setTitle, typeset, finishFont, camera, view } = setup()
    finishFont()
    await settle()
    setTitle('Oni')
    word.place()
    camera.view.zoom = -1
    word.place()
    expect(typeset).toHaveBeenCalledTimes(1)

    store.setCaptionBottom(60)
    word.place()
    target.setInsets({ top: 0, right: 0, bottom: 200, left: 0 })
    word.place()
    word.resize(1000, 700)
    word.place()
    expect(typeset).toHaveBeenCalledTimes(4)

    const freed = vi.fn()
    view.uniforms.inside.letters.value?.addEventListener('dispose', freed)
    setTitle(null)
    word.place()
    expect(freed).toHaveBeenCalledOnce()
    expect(view.uniforms.inside.letters.value).toBeNull()
    expect(view.uniforms.inside.opacity.value).toBe(0)
  })

  it('hides the letters while a picture is taken, even when the scene places them again', async () => {
    const { word, setTitle, finishFont, view } = setup()
    finishFont()
    await settle()
    setTitle('Oni')
    word.place()

    const inPicture = view.whileHidden(() => {
      word.place()
      return view.uniforms.inside.opacity.value
    })

    expect(inPicture).toBe(0)
    expect(view.uniforms.inside.opacity.value).toBe(1)
  })

  it('frees both titles when destroyed', async () => {
    const { word, setTitle, finishFont, view } = setup()
    finishFont()
    await settle()
    const freed = vi.fn()
    for (const title of ['Oni', 'Crow']) {
      setTitle(title)
      word.place()
      view.uniforms.inside.letters.value?.addEventListener('dispose', freed)
      if (title === 'Oni') word.keepPrevious()
    }

    word.destroy()

    expect(freed).toHaveBeenCalledTimes(2)
  })
})

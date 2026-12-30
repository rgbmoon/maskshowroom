import { configure } from 'mobx'
import { describe, expect, it, vi } from 'vitest'

import { PEEK, WAVE_FACE, WAVE_TIME } from '#src/controllers/wave-constants'
import { MASK_STATUS } from '#src/stores/constants'
import { TOUR_STEP } from '#src/stores/tour-constants'
import { NEUTRAL_ROOM_COLOR } from '#src/utils/constants'
import { createPalette } from '#src/utils/palette'
import { WAVE_NO_EDGE, WAVE_SIDE } from '#src/views/constants'

import { createWaveStage, FACE, ROOM_COLORS, settle, STAGE, TITLES } from './fixtures/wave-stage'

configure({ enforceActions: 'always' })

const { warm, cold, green } = ROOM_COLORS
/** Кадров по 10 мс в целой волне вместе с первым, который ждёт новую маску. */
const WAVE_FRAMES = Math.round(WAVE_TIME * 100) + 1

/** Сцена с тёплой маской, волна к холодной уже началась. */
const createWave = async () => {
  const stage = await createWaveStage()
  await stage.show('warm')
  stage.frame()
  await stage.show('cold')
  return stage
}

describe('WaveController: changing the mask', () => {
  it('shows the first mask at once', async () => {
    const { show, frame, worn, store, radius, titleOf } = await createWaveStage()

    await show('warm')
    frame()

    expect(worn()).toEqual([{ name: 'warm', side: WAVE_SIDE.both, hasShadow: true }])
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(store.wave).toBeNull()
    expect(titleOf('inside')).toBe(TITLES.warm)
  })

  it('waits for the next mask with the screen as it was', async () => {
    const { store, show, frame, worn, radius, wallColor } = await createWaveStage()
    await show('warm')

    await store.select('cold')
    frame()

    expect(worn().map(({ name }) => name)).toEqual(['warm'])
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(wallColor()).toBe(warm)
    expect(store.pageColor).toBe(warm)
  })

  it('opens the circle from the face to the far corner in 0.9 s', async () => {
    const { store, frame, frames, radius, worn, waveView } = await createWave()

    // Первый кадр готовит новую маску: на экране она ещё не видна
    frame(80)
    expect(radius()).toBeLessThan(-50)
    expect(store.wave).toMatchObject({ ...FACE, radius: 0, from: warm, to: cold })
    expect(waveView.uniforms.waveCenter.value.toArray()).toEqual([FACE.x, STAGE.height - FACE.y])

    const reach = Math.hypot(800, 600) + 45
    frames(45)
    expect(radius()).toBeCloseTo(reach * 0.5 ** 1.7, 3)
    expect(store.wave?.radius).toBe(radius())
    expect(worn().map(({ name, side }) => ({ name, side }))).toEqual([
      { name: 'warm', side: WAVE_SIDE.outside },
      { name: 'cold', side: WAVE_SIDE.inside },
    ])

    frames(44)
    expect(radius()).toBeGreaterThan(Math.hypot(800, 600))
    expect(radius()).toBeLessThan(reach)
    frames(2)
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(store.wave).toBeNull()
  })

  it('leaves one mask, one title and no frames behind', async () => {
    const { frames, frame, worn, loads, titleOf, wordView } = await createWave()
    const freed = vi.fn()
    wordView.uniforms.outside.letters.value?.addEventListener('dispose', freed)
    expect(loads[0].freed()).toBe(0)

    frames(WAVE_FRAMES + 1)

    expect(worn()).toEqual([{ name: 'cold', side: WAVE_SIDE.both, hasShadow: true }])
    expect(loads.map((load) => load.freed())).toEqual([1, 0])
    expect(freed).toHaveBeenCalledOnce()
    expect([titleOf('outside'), titleOf('inside')]).toEqual([null, TITLES.cold])
    expect(frame()).toBe(false)
  })

  it('marks its frames as costly, so that they do not lower the quality', async () => {
    const { store, frame, isCostly } = await createWave()

    const costly: boolean[] = []
    while (store.wave) {
      frame()
      if (store.wave) costly.push(isCostly())
    }
    expect(costly.length).toBeGreaterThan(80)
    expect(costly).not.toContain(false)
    frame()
    expect(isCostly()).toBe(false)
  })

  it('keeps the previous room outside the circle: the wall, the light, the title and the page', async () => {
    const { store, frames, wallColor, ambientColor, waveView, titleOf, wordView, reflections } = await createWave()
    frames(20)

    expect(wallColor()).toBe(cold)
    expect(ambientColor()).toBe(createPalette(cold).ambient)
    const outside = waveView.uniforms.waveAmbient.value.clone().multiplyScalar(1 / 0.72)
    expect(`#${outside.getHexString()}`).toBe(createPalette(warm).ambient)
    expect([titleOf('outside'), titleOf('inside')]).toEqual([TITLES.warm, TITLES.cold])
    expect(`#${wordView.uniforms.outside.color.value.getHexString()}`).toBe(createPalette(warm).word)
    expect(`#${wordView.uniforms.inside.color.value.getHexString()}`).toBe(createPalette(cold).word)
    expect(store.pageColor).toBe(warm)
    // Нейтральная комната и две маски
    expect(reflections.bake).toHaveBeenCalledTimes(3)

    frames(WAVE_FRAMES)
    expect(store.pageColor).toBe(cold)
  })

  it('passes the shadow to the new mask when the circle has passed the face', async () => {
    const { frame, radius, worn } = await createWave()
    const shadows = () => worn().map(({ hasShadow }) => hasShadow)
    // Близкий план на весь экран: 0,76 м на 900 px
    const face = (WAVE_FACE * STAGE.height) / 0.76

    frame()
    while (radius() < face) {
      expect(shadows()).toEqual([true, false])
      frame()
      if (radius() < face) continue
      expect(shadows()).toEqual([false, true])
    }
  })

  it('hurries three times faster when another mask is chosen, without a jump, and then goes on to it', async () => {
    const { store, loads, frames, frame, radius, worn, titleOf } = await createWave()
    frames(31)
    const before = radius()

    await store.select('green')
    loads[2].resolve()
    await settle()
    expect(radius()).toBe(before)
    expect(store.status).toBe(MASK_STATUS.loading)
    // Осталось 0,6 с, быстрее втрое — 0,2 с
    frames(19)
    expect(worn().map(({ name }) => name)).toEqual(['warm', 'cold'])
    frames(2)
    expect(worn().map(({ name }) => name)).toEqual(['cold'])

    await settle()
    frame()
    expect(worn()).toMatchObject([
      { name: 'cold', side: WAVE_SIDE.outside },
      { name: 'green', side: WAVE_SIDE.inside },
    ])
    expect(store.wave).toMatchObject({ from: cold, to: green, radius: 0 })
    expect([titleOf('outside'), titleOf('inside')]).toEqual([TITLES.cold, TITLES.green])

    // Новая волна снова идёт с обычной скоростью
    frames(WAVE_FRAMES - 3)
    expect(worn()).toHaveLength(2)
    frames(3)
    expect(worn()).toEqual([{ name: 'green', side: WAVE_SIDE.both, hasShadow: true }])
  })

  it('keeps one mask in memory after ten quick changes', async () => {
    const { store, loads, frames, worn } = await createWave()

    for (let i = 0; i < 10; i++) {
      await store.select(['green', 'warm', 'cold'][i % 3])
      loads.at(-1)?.resolve()
      frames(3)
      await settle()
      frames(3)
      expect(worn().length).toBeLessThanOrEqual(2)
    }
    for (let i = 0; i < 4; i++) {
      frames(WAVE_FRAMES)
      await settle()
    }

    expect(worn()).toEqual([{ name: 'green', side: WAVE_SIDE.both, hasShadow: true }])
    expect(loads.filter((load) => load.freed() === 0).map(({ name }) => name)).toEqual(['green'])
    expect(loads.every((load) => load.freed() <= 1)).toBe(true)
  })

  it.each([
    { name: 'the page is left', stop: ({ store }: Stage) => store.clear(), masks: [] },
    { name: 'the canvas is resized', stop: ({ wave }: Stage) => wave.resize(800, 600), masks: ['cold'] },
    { name: 'the motion is turned off', stop: ({ motion }: Stage) => void (motion.matches = true), masks: ['cold'] },
  ])('ends at once when $name', async ({ stop, masks }) => {
    const stage = await createWave()
    stage.frames(30)

    stop(stage)
    stage.frame()

    expect(stage.worn()).toEqual(masks.map((name) => ({ name, side: WAVE_SIDE.both, hasShadow: true })))
    expect(stage.radius()).toBe(WAVE_NO_EDGE)
    expect(stage.store.wave).toBeNull()
    expect(stage.loads[0].freed()).toBe(1)
    expect(stage.titleOf('outside')).toBeNull()
    stage.frame()
    expect(stage.frame()).toBe(false)
  })

  it('changes the mask at once when the visitor asked for less motion', async () => {
    const { show, frame, worn, store, loads } = await createWaveStage({ isReduced: true })
    await show('warm')

    await show('cold')

    expect(worn()).toEqual([{ name: 'cold', side: WAVE_SIDE.both, hasShadow: true }])
    expect(loads[0].freed()).toBe(1)
    expect(store).toMatchObject({ wave: null, pageColor: cold })
    frame()
    expect(frame()).toBe(false)
  })

  it('shows a preview at once and without a title', async () => {
    const { store, loads, show, frame, worn, titleOf } = await createWaveStage()
    await show('warm')
    const content = { ...store.shown!, roomColor: cold }

    store.preview(content)
    loads[1].resolve()
    await settle()
    frame()

    expect(worn()).toHaveLength(1)
    expect(store.wave).toBeNull()
    expect(titleOf('inside')).toBeNull()
  })

  it('keeps everything as it was when the new mask cannot be put on', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('window', { reportError })
    const { store, mask, show, worn, radius, wallColor } = await createWaveStage()
    await show('warm')
    vi.spyOn(mask, 'swapModel').mockImplementation(() => {
      throw new Error('bug in the view')
    })

    await show('cold')
    vi.unstubAllGlobals()

    expect(store.status).toBe(MASK_STATUS.error)
    expect(reportError).toHaveBeenCalledOnce()
    expect(worn()).toMatchObject([{ name: 'warm', side: WAVE_SIDE.both }])
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(wallColor()).toBe(warm)
  })

  it('stops waiting for the wave when the choice is cancelled', async () => {
    const { wave } = await createWave()
    const abort = new AbortController()
    const waiting = wave.settle(abort.signal)

    abort.abort()

    await expect(waiting).resolves.toBeUndefined()
  })
})

describe('WaveController: the hint of the tour', () => {
  const NEXT = { title: TITLES.green, roomColor: green }

  /** Сцена с тёплой маской и последний шаг тура. */
  const createHint = async (options?: { isReduced: boolean }) => {
    const stage = await createWaveStage(options)
    await stage.show('warm')
    const { tour, target, frame } = stage
    tour.suggest(NEXT)
    tour.open(true)
    for (const act of [() => target.turnTo(9), () => target.zoomTo(1), () => target.zoomTo(-1)]) {
      tour.takeOver()
      act()
      tour.notice()
      tour.advance()
    }
    expect(tour.step).toBe(TOUR_STEP.swap)
    frame()
    return stage
  }
  /** Кадров по 10 мс до начала показа. */
  const DELAY = PEEK.delay * 100

  it('opens the room of the next mask to 30 % and closes it again and again', async () => {
    const { frames, radius, worn, store, wallColor, titleOf, reflections, loads } = await createHint()
    const reach = Math.hypot(800, 600) + 45
    const baked = reflections.bake.mock.calls.length

    frames(DELAY - 5)
    expect(radius()).toBe(WAVE_NO_EDGE)
    frames(105)
    expect(radius()).toBeCloseTo(reach * PEEK.reach, 0)
    expect(store.wave).toMatchObject({ from: warm, to: green })
    expect(wallColor()).toBe(green)
    expect([titleOf('outside'), titleOf('inside')]).toEqual([TITLES.warm, TITLES.green])
    // Маска одна по обе стороны круга, соседнюю никто не загружал
    expect(worn()).toEqual([{ name: 'warm', side: WAVE_SIDE.both, hasShadow: true }])
    expect(loads).toHaveLength(1)

    frames(101)
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(store).toMatchObject({ wave: null, pageColor: warm })
    expect(wallColor()).toBe(warm)
    expect(titleOf('inside')).toBe(TITLES.warm)
    expect(titleOf('outside')).toBeNull()
    expect(reflections.bake).toHaveBeenCalledTimes(baked)

    frames(PEEK.pause * 100 + 100)
    expect(radius()).toBeCloseTo(reach * PEEK.reach, -1)
  })

  it('closes quickly when the visitor takes over', async () => {
    const { tour, frames, radius, wallColor, frame } = await createHint()
    frames(DELAY + 100)
    const open = radius()

    tour.hold(1)
    frame()
    expect(radius()).toBeLessThan(open)
    expect(radius()).toBeGreaterThan(open / 2)
    frames(PEEK.close * 100)

    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(wallColor()).toBe(warm)
    frame()
    expect(frame()).toBe(false)
  })

  it('gives way to the mask the visitor has chosen', async () => {
    const { show, frames, frame, worn, store, titleOf, radius } = await createHint()
    frames(DELAY + 100)

    await show('green')
    expect(worn()).toHaveLength(1)
    frames(PEEK.close * 100 + 1)
    await settle()
    frame()

    expect(store.wave).toMatchObject({ from: warm, to: green, radius: 0 })
    expect(worn().map(({ name }) => name)).toEqual(['warm', 'green'])
    expect([titleOf('outside'), titleOf('inside')]).toEqual([TITLES.warm, TITLES.green])
    frames(WAVE_FRAMES)
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(titleOf('inside')).toBe(TITLES.green)
  })

  it('leaves a neutral room when the page is left in the middle of it', async () => {
    const { store, tour, frames, wallColor, ambientColor, radius, titleOf } = await createHint()
    frames(DELAY + 100)

    tour.close()
    store.clear()
    frames(PEEK.close * 100 + 2)

    expect(wallColor()).toBe(NEUTRAL_ROOM_COLOR)
    expect(ambientColor()).toBe(createPalette(NEUTRAL_ROOM_COLOR).ambient)
    expect(radius()).toBe(WAVE_NO_EDGE)
    expect([titleOf('outside'), titleOf('inside')]).toEqual([null, null])
  })

  it('does not open when the visitor asked for less motion', async () => {
    const { frames, radius, frame } = await createHint({ isReduced: true })
    frames(DELAY + 100)

    expect(radius()).toBe(WAVE_NO_EDGE)
    expect(frame()).toBe(false)
  })
})

type Stage = Awaited<ReturnType<typeof createWaveStage>>

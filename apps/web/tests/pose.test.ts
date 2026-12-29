import { Vector3 } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { FACE_HEIGHT } from '#src/controllers/constants'
import { BONE_PARENTS, SIDES, STILL_BODY } from '#src/views/constants'
import { createStance, pointOn, solveBody } from '#src/views/pose'
import type { Body, Joints, Stance } from '#src/views/pose'
import type { BodyOffsets, BoneName, Side } from '#src/views/types'

import { BONE_NAMES, jointsOf, loadFigure, offsetsOf } from './fixtures/figure'

/** Наборы смещений, до которых тело доходит в движении. */
const MOVES: { name: string; offsets: Partial<BodyOffsets> }[] = [
  { name: 'still', offsets: {} },
  { name: 'turned left', offsets: { hips: 0.25, chest: 0.5, head: 0.7 } },
  { name: 'turned right', offsets: { hips: -0.25, chest: -0.5, head: -0.7 } },
  { name: 'sitting lower', offsets: { drop: 0.08, lean: 0.1 } },
  { name: 'with the weight on one leg', offsets: { shift: 0.05, roll: 0.05 } },
]

let joints: Joints
let stance: Stance

beforeAll(async () => {
  vi.stubGlobal('self', globalThis)
  joints = jointsOf(await loadFigure('figure'))
  stance = createStance(joints, FIGURE_RIG)
})
afterAll(() => {
  vi.unstubAllGlobals()
})

const jointAt = (body: Body, name: BoneName) => pointOn(stance, body, name, joints[name])
const faceAt = (body: Body) => pointOn(stance, body, 'head', new Vector3(...FIGURE_RIG.slots.face.position))
/** Точка подошвы: `forward` — расстояние вперёд от сустава стопы. */
const soleAt = (body: Body, side: Side, forward: number) => {
  const { x, z } = joints[`foot${side}`]
  return pointOn(stance, body, `foot${side}`, new Vector3(x, 0, z + forward))
}

describe('the stance', () => {
  it('puts the face above the axis at the height the camera and the light expect', () => {
    const face = faceAt(solveBody(stance, STILL_BODY))

    expect(face.x).toBeCloseTo(0, 6)
    expect(face.z).toBeCloseTo(0, 6)
    expect(face.y).toBeCloseTo(FACE_HEIGHT, 4)
  })

  it.each(MOVES)('keeps both soles flat on the floor and in place: $name', ({ offsets }) => {
    const still = solveBody(stance, STILL_BODY)
    const body = solveBody(stance, offsetsOf(offsets))

    for (const side of SIDES) {
      for (const forward of [FIGURE_RIG.sole.heel, FIGURE_RIG.sole.toe]) {
        const point = soleAt(body, side, forward)
        expect(point.y).toBeCloseTo(0, 6)
        expect(point.distanceTo(soleAt(still, side, forward))).toBeCloseTo(0, 6)
      }
    }
  })

  it.each(MOVES)('bends the knees forward: $name', ({ offsets }) => {
    const body = solveBody(stance, offsetsOf(offsets))

    for (const side of SIDES) {
      const [hip, knee, ankle] = (['thigh', 'shin', 'foot'] as const).map((part) => jointAt(body, `${part}${side}`))
      const leg = ankle.clone().sub(hip).normalize()
      const toKnee = knee.clone().sub(hip)
      const bend = toKnee.addScaledVector(leg, -toKnee.dot(leg))
      expect(bend.dot(new Vector3(...FIGURE_RIG.pose.legs[side].knee))).toBeGreaterThan(0.03)
    }
  })

  it.each([...MOVES, { name: 'pulled up out of reach', offsets: { drop: -0.4 } }])(
    'never stretches a bone: $name',
    ({ offsets }) => {
      const body = solveBody(stance, offsetsOf(offsets))

      for (const name of BONE_NAMES) {
        const parent = BONE_PARENTS[name]
        expect(body.rotations[name].length()).toBeCloseTo(1, 6)
        if (!parent) continue
        const length = jointAt(body, name).distanceTo(jointAt(body, parent))
        expect(length).toBeCloseTo(joints[name].distanceTo(joints[parent]), 6)
      }
    }
  )
})

describe('the offsets', () => {
  const shiftOf = (offsets: Partial<BodyOffsets>, place: (body: Body) => Vector3) =>
    place(solveBody(stance, offsetsOf(offsets))).sub(place(solveBody(stance, STILL_BODY)))
  /** Насколько кость повернулась от стойки, радианы. */
  const turnOf = (offsets: Partial<BodyOffsets>, name: BoneName) =>
    solveBody(stance, offsetsOf(offsets)).rotations[name].angleTo(solveBody(stance, STILL_BODY).rotations[name])

  it('lowers the hips by the drop and moves them by the shift', () => {
    const hips = (body: Body) => jointAt(body, 'hips')

    expect(shiftOf({ drop: 0.06 }, hips).toArray()).toEqual([0, expect.closeTo(-0.06, 9), 0])
    expect(shiftOf({ shift: 0.04 }, hips).x).toBeCloseTo(0.04, 9)
  })

  it('turns the head alone', () => {
    expect(turnOf({ head: 0.4 }, 'head')).toBeCloseTo(0.4, 6)
    expect(turnOf({ head: 0.4 }, 'chest')).toBeCloseTo(0, 6)
  })

  it('turns the chest with the arms and leaves the hips and the head', () => {
    expect(turnOf({ chest: 0.4 }, 'chest')).toBeCloseTo(0.4, 6)
    expect(turnOf({ chest: 0.4 }, 'armL')).toBeCloseTo(0.4, 6)
    expect(turnOf({ chest: 0.4 }, 'hips')).toBeCloseTo(0, 6)
    expect(turnOf({ chest: 0.4 }, 'head')).toBeCloseTo(0, 6)
  })

  it('lifts the heel and leaves the ball of the foot on the floor', () => {
    const { heel, ball } = FIGURE_RIG.sole

    // Задняя нога — левая
    expect(shiftOf({ heel: 0.3 }, (body) => soleAt(body, 'L', heel)).y).toBeGreaterThan(0.03)
    expect(shiftOf({ heel: 0.3 }, (body) => soleAt(body, 'L', ball)).length()).toBeCloseTo(0, 6)
    expect(shiftOf({ heel: 0.3 }, (body) => soleAt(body, 'R', heel)).length()).toBeCloseTo(0, 6)
    expect(shiftOf({ heelF: 0.3 }, (body) => soleAt(body, 'R', heel)).y).toBeGreaterThan(0.03)
  })

  it.each([
    { offsets: { clothZ: 0.2 }, moved: ['skirtFL', 'skirtBR', 'tailL'] as const, kept: 'thighL' as const },
    { offsets: { tipZ: 0.2 }, moved: ['tipL', 'tipR'] as const, kept: 'tailL' as const },
    { offsets: { sleeve: 0.2 }, moved: ['sleeveL', 'sleeveR'] as const, kept: 'foreL' as const },
    { offsets: { fistL: 0.2 }, moved: ['handL'] as const, kept: 'handR' as const },
  ])('moves the cloth and the fists apart from the body: $offsets', ({ offsets, moved, kept }) => {
    for (const name of moved) expect(turnOf(offsets, name)).toBeGreaterThan(0.05)
    expect(turnOf(offsets, kept)).toBeCloseTo(0, 6)
  })
})

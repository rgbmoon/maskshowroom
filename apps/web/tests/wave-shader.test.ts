import {
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderLib,
} from 'three'
import type { Material, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'

import { FIGURE_RIG } from '#src/assets/figure/rig'
import { NO_CORRECTION, WAVE_NO_EDGE } from '#src/views/constants'
import { FigureView } from '#src/views/figure'
import { MaskView } from '#src/views/mask'
import { RoomView } from '#src/views/room'
import { extendShader } from '#src/views/shader'
import { WaveView } from '#src/views/wave'

import { createFigure } from './fixtures/figure'

const LIBRARY = { MeshBasicMaterial: 'basic', MeshLambertMaterial: 'lambert' } as Record<string, 'basic' | 'lambert'>

/** Собирает шейдер материала из исходников этой версии three.js. */
const compile = (material: Material) => {
  const { vertexShader, fragmentShader } = ShaderLib[LIBRARY[material.type] ?? 'physical']
  const shader = { vertexShader, fragmentShader, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as WebGLRenderer)
  return shader
}

const createMask = (material: Material, wave = new WaveView()) => {
  const view = new MaskView(wave)
  view.setModel(new Mesh(new PlaneGeometry(), material), NO_CORRECTION)
  return view
}

describe('the wave in the shaders of this three.js', () => {
  it('has one edge for the room, the figure and the masks', () => {
    const wave = new WaveView()
    const figure = new FigureView(wave)
    figure.setModel(createFigure(), FIGURE_RIG)
    const cloth = (figure.root.getObjectByName('body') as Mesh).material as Material
    const skin = new MeshStandardMaterial()
    createMask(skin, wave)

    for (const material of [new RoomView(wave).root.material as Material, cloth, skin]) {
      const { uniforms, vertexShader, fragmentShader } = compile(material)
      expect(uniforms.waveRadius).toBe(wave.uniforms.waveRadius)
      expect(uniforms.waveCenter).toBe(wave.uniforms.waveCenter)
      expect(vertexShader).toContain('vWaveClip = gl_Position;')
      expect(fragmentShader).toContain('irradiance = mix(waveAmbient, irradiance, waveShare);')
    }
  })

  it.each([
    { name: 'lit', material: new MeshPhysicalMaterial(), hasAmbient: true },
    { name: 'unlit', material: new MeshBasicMaterial(), hasAmbient: false },
  ])('cuts a mask of $name material along the edge', ({ material, hasAmbient }) => {
    createMask(material)
    const { fragmentShader } = compile(material)

    expect(fragmentShader).toContain('discard;')
    expect(fragmentShader.includes('mix(waveAmbient')).toBe(hasAmbient)
  })

  it('declares every value before it is used', () => {
    const { fragmentShader } = compile(new RoomView().root.material as Material)
    const order = [
      'uniform vec3 wavePaint',
      'void main() {',
      'float waveShare =',
      'withWord(wavePaint',
      'waveAmbient, irr',
    ].map((part) => fragmentShader.indexOf(part))

    expect(order.every((place) => place >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('keeps the previous color of the room and the figure outside the circle', () => {
    const wave = new WaveView()
    const [room, figure] = [new RoomView(wave), new FigureView(wave)]
    figure.setModel(createFigure(), FIGURE_RIG)
    const cloth = (figure.root.getObjectByName('body') as Mesh).material as MeshStandardMaterial
    for (const [view, material] of [
      [room, room.root.material as MeshStandardMaterial],
      [figure, cloth],
    ] as const) {
      view.setColor('#aa5533')
      view.keepPrevious()
      view.setColor('#336699')

      expect(compile(material).uniforms.wavePaint.value).toEqual(new Color('#aa5533'))
      expect(material.color).toEqual(new Color('#336699'))
    }
  })

  it('gives masks of the same kind one program and each of them its own side', () => {
    const [first, second, unlit] = [new MeshStandardMaterial(), new MeshStandardMaterial(), new MeshBasicMaterial()]
    for (const material of [first, second, unlit]) createMask(material)

    expect(first.customProgramCacheKey()).toBe(second.customProgramCacheKey())
    expect(first.customProgramCacheKey()).not.toBe(unlit.customProgramCacheKey())
    expect(compile(first).uniforms.waveSide).not.toBe(compile(second).uniforms.waveSide)
  })

  it('leaves the whole screen inside the circle when there is no wave', () => {
    const wave = new WaveView()
    expect(wave.uniforms.waveRadius.value).toBe(WAVE_NO_EDGE)
    wave.setCircle({ x: 10, y: 20 }, 30, { width: 100, height: 200 })
    expect(wave.uniforms.waveCenter.value.toArray()).toEqual([10, 180])
    wave.clear()
    expect(wave.uniforms.waveRadius.value).toBe(WAVE_NO_EDGE)
  })

  it('stops the build of a shader when three.js has changed', () => {
    const material = new MeshStandardMaterial()
    extendShader(material, [{ name: 'test', uniforms: {}, fragment: { '#include <gone>': '' } }])
    expect(() => compile(material)).toThrow('#include <gone>')
  })
})

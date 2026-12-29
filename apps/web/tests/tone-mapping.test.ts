import { runInNewContext } from 'node:vm'

import { ShaderChunk } from 'three'
import { describe, expect, it } from 'vitest'

import { TONE_MAPPING, TONE_MAPPING_PLACEHOLDER } from '#src/engine/constants'
import { installToneMapping } from '#src/engine/utils'
import { hexToOklch } from '#src/utils/oklch'

it('replaces the empty curve of the installed three.js, once', () => {
  const chunks = { tonemapping_pars_fragment: ShaderChunk.tonemapping_pars_fragment }

  installToneMapping(chunks)
  installToneMapping(chunks)

  expect(chunks.tonemapping_pars_fragment.split(TONE_MAPPING)).toHaveLength(2)
  expect(chunks.tonemapping_pars_fragment).not.toContain(TONE_MAPPING_PLACEHOLDER)
})

it('fails loudly when three.js leaves no place for the curve', () => {
  expect(() => installToneMapping({ tonemapping_pars_fragment: 'uniform float toneMappingExposure;' })).toThrow(
    'no CustomToneMapping placeholder'
  )
})

describe('the curve', () => {
  /** Множитель из самого шейдера: его строки читаются и как JavaScript. */
  const toneScale = (() => {
    const [, body] = /float toneScale\( float peak \) \{([^}]*)\}/.exec(TONE_MAPPING)!
    const source = body.replaceAll('const float ', 'const ').replaceAll('float ', 'const ')
    return runInNewContext(`(peak) => {${source}}`) as (peak: number) => number
  })()
  const mapped = (color: number[]) => color.map((value) => value * toneScale(Math.max(...color)))

  const toByte = (value: number) =>
    Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055))
  const oklchOf = (color: number[]) =>
    hexToOklch(`#${color.map((value) => toByte(value).toString(16).padStart(2, '0')).join('')}`)

  it.each([
    { name: 'orange', material: [0.9, 0.25, 0.05] },
    { name: 'yellow', material: [0.9, 0.6, 0.08] },
    { name: 'red', material: [0.75, 0.04, 0.04] },
    { name: 'blue', material: [0.05, 0.15, 0.7] },
    { name: 'green', material: [0.05, 0.45, 0.1] },
  ])('keeps the hue and the saturation of the $name mask and clips nothing under a bright light', ({ material }) => {
    const { h, c } = oklchOf(material)

    for (const light of [0.8, 1, 1.4, 2, 3]) {
      const color = mapped(material.map((value) => value * light))
      expect(Math.max(...color.map(toByte)), `light ${light}`).toBeLessThan(255)
      expect(Math.abs(oklchOf(color).h - h), `light ${light}`).toBeLessThan(0.5)
      expect(oklchOf(color).c / c, `light ${light}`).toBeGreaterThan(0.85)
    }
  })

  it('leaves dark colors alone and has no edge where the compression starts', () => {
    expect(toneScale(0.5)).toBe(1)

    const step = 0.001
    const levels = Array.from({ length: 3000 }, (_, i) => i * step * toneScale(i * step))
    const slopes = levels.slice(1).map((level, i) => (level - levels[i]) / step)
    for (const [i, slope] of slopes.slice(1).entries()) {
      expect(slope).toBeGreaterThan(0)
      expect(Math.abs(slope - slopes[i])).toBeLessThan(0.01)
    }
  })
})

import { describe, expect, it } from 'vitest'

import { fitText } from '#src/views/lettering'
import type { MeasureLine } from '#src/views/lettering'

/** Буквы шириной в половину кегля, заглавные высотой в 0,8. */
const measure: MeasureLine = (line, size) => ({
  width: [...line].length * size * 0.5,
  ascent: size * 0.8,
  descent: line.includes(',') ? size * 0.1 : 0,
})

const ZONE = { width: 900, height: 600 }
const LONG =
  'The Old Fox of the Northern Shore Who Walks at Night and Counts the Lanterns by the River until the First Morning Snow'

const fit = (title: string, zone = ZONE) => {
  const block = fitText(title, zone, measure)
  if (!block) throw new Error('Nothing was set')
  return block
}

describe('fitText', () => {
  it.each([
    { name: 'one short word', title: 'Oni' },
    { name: 'three words', title: 'Long Beak Crow' },
    { name: 'a long title', title: LONG },
    { name: 'a word of 40 letters', title: 'a'.repeat(40) },
    { name: 'digits and signs', title: 'No. 7, 2/3 (v2) & Co.' },
  ])('keeps $name inside a wide and a narrow zone, as large as it can be', ({ title }) => {
    for (const zone of [ZONE, { width: 340, height: 170 }]) {
      const block = fit(title, zone)
      expect(block.width).toBeLessThanOrEqual(zone.width)
      expect(block.height).toBeLessThanOrEqual(zone.height)
      // Ни одна буква не потерялась
      expect(block.lines.join('').replaceAll(' ', '')).toBe(title.toUpperCase().replaceAll(' ', ''))
      // Крупнее уже не вошло бы: хотя бы в одну сторону зона занята
      const [across, down] = [block.width / zone.width, block.height / zone.height]
      expect(Math.max(across, down)).toBeGreaterThan(0.75)
    }
  })

  it('breaks a title between words and after a hyphen', () => {
    expect(fit('Red Demon', { width: 300, height: 600 }).lines).toEqual(['RED', 'DEMON'])
    expect(fit('Moon-Eater', { width: 300, height: 600 }).lines).toEqual(['MOON-', 'EATER'])
    expect(fit('Moon-Eater', { width: 900, height: 100 }).lines).toEqual(['MOON-EATER'])
  })

  it('cuts only a very long word, into parts of about the same length', () => {
    expect(fit('Nightmare Hunter', { width: 100, height: 600 }).lines).toEqual(['NIGHTMARE', 'HUNTER'])
    expect(fit('a'.repeat(40)).lines.map((line) => line.length)).toEqual([13, 14, 13])
  })

  it('leaves the whole block in the zone when a sign goes under the line', () => {
    const { size, height, baseline } = fit('A,', { width: 900, height: 90 })
    expect(baseline).toBeCloseTo(size * 0.8, 9)
    expect(height).toBeCloseTo(size * 0.9, 9)
    expect(height).toBeLessThanOrEqual(90)
  })

  it('sets nothing without a title or a place', () => {
    expect(fitText('  ', ZONE, measure)).toBeNull()
    expect(fitText('Oni', { width: 900, height: -5 }, measure)).toBeNull()
  })
})

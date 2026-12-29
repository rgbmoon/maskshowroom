import type { ModelReport } from '#src/stores/admin/types'
import { LIGHT_MAX_TRIANGLES } from '@maskshowroom/contracts/constants'

import { formatCount, formatMegabytes } from './utils'

/** `good` — всё в порядке, `fixed` — исправили сами, `action` — нужен человек. */
export type ReportKind = 'good' | 'fixed' | 'action'

export type ReportItem = { kind: ReportKind; title: string; text: string }

/** Пересказывает отчёт сервера: что увидит посетитель и что с этим делать. */
export const describeReport = (report: ModelReport): ReportItem[] => [
  {
    kind: 'good',
    title: 'Computers',
    text: `Visitors see the mask in full detail: ${formatWeight(report)}.`,
  },
  describeTextures(report),
  describePhones(report),
]

const describeTextures = ({ textures: { total, resized, maxSide } }: ModelReport): ReportItem => {
  const title = 'Textures'
  if (total === 0) return { kind: 'good', title, text: 'The mask has no textures, only plain colors.' }
  if (resized === 0) return { kind: 'good', title, text: `None is larger than ${maxSide} pixels. We kept their size.` }

  return {
    kind: 'fixed',
    title,
    text: `Too large: ${resized} of ${total}. We made them smaller, up to ${maxSide} pixels on a side.`,
  }
}

const describePhones = ({ triangles, light }: ModelReport): ReportItem => {
  const title = 'Phones'
  switch (light.status) {
    case 'not_needed':
      return { kind: 'good', title, text: 'The mask is light enough. Phones show the same one as computers.' }
    case 'made': {
      const reason = triangles > LIGHT_MAX_TRIANGLES ? 'The mask' : 'Some textures'
      return {
        kind: 'fixed',
        title,
        text:
          `${reason} would be too heavy for a phone, so we made a lighter copy: ${formatWeight(light)}. ` +
          'Switch the preview to Phone and check that the shape and the drawing look right.',
      }
    }
    case 'failed':
      return {
        kind: 'action',
        title,
        text:
          'The mask is too heavy for phones, and we could not make a lighter copy without spoiling its shape. ' +
          'If you leave it as it is, phones get the full mask: it may open slowly or not open at all. ' +
          `To fix it, reduce the mesh to ${formatCount(light.targetTriangles)} triangles in your 3D editor ` +
          `(now it has ${formatCount(triangles)}), export it again and upload the new file.`,
      }
  }
}

const formatWeight = ({ triangles, sizeBytes }: { triangles: number; sizeBytes: number }): string =>
  `${formatCount(triangles)} triangles, ${formatMegabytes(sizeBytes)}`

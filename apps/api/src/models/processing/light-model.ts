import { dequantize } from '@gltf-transform/functions'

import { LIGHT_MAX_TRIANGLES, LIGHT_TEXTURE_MAX_SIDE } from '@maskshowroom/contracts/constants'

import { LIGHT_ACCEPTED_TRIANGLES } from './constants'
import { readDocument, writeCheckedModel } from './document'
import { compressGeometry } from './geometry'
import { readGlb } from './glb'
import { parseGltf } from './parse-gltf'
import { simplifyGeometry } from './simplify'
import { compressTextures, listLargeTextures } from './textures'
import type { LightModel } from './types'
import { countSceneTriangles } from './utils'

/** Делает из готовой полной модели лёгкую версию для телефона, если маска тяжелее хотя бы по одному пункту. */
export const createLightModel = async (glb: Uint8Array): Promise<LightModel> => {
  const document = await readDocument(parseGltf(readGlb(glb, { limits: false }), { limits: false }))
  const textures = await listLargeTextures(document, LIGHT_TEXTURE_MAX_SIDE)
  const before = countSceneTriangles(document)

  if (before <= LIGHT_MAX_TRIANGLES && textures.length === 0) return { glb: null, report: { status: 'not_needed' } }

  // Упрощение и повторное сжатие рассчитаны на обычные числа
  await document.transform(dequantize())
  if (before > LIGHT_MAX_TRIANGLES) await simplifyGeometry(document)

  const triangles = countSceneTriangles(document)

  if (triangles > LIGHT_ACCEPTED_TRIANGLES) {
    return { glb: null, report: { status: 'failed', targetTriangles: LIGHT_MAX_TRIANGLES } }
  }
  // Терпимое число треугольников, и убрать не вышло ни одного: копия полной версии телефону ничего не даст
  if (triangles === before && textures.length === 0) return { glb: null, report: { status: 'not_needed' } }

  await compressTextures(document, { textures, maxSide: LIGHT_TEXTURE_MAX_SIDE })
  await compressGeometry(document)
  const light = await writeCheckedModel(document)

  // Ровная сетка сжимается лучше упрощённой. Столько треугольников телефон ещё терпит, а качать пришлось бы больше
  if (before <= LIGHT_ACCEPTED_TRIANGLES && textures.length === 0 && light.byteLength >= glb.byteLength) {
    return { glb: null, report: { status: 'not_needed' } }
  }

  return { glb: light, report: { status: 'made', triangles, sizeBytes: light.byteLength } }
}

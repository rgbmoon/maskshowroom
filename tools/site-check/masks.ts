import { createFace } from '../../apps/api/tests/fixtures/face'
import { createMask, texturedMaterial } from '../../apps/api/tests/fixtures/masks'
import { createGlb } from '../../apps/web/tests/fixtures/glb'
import { createPng } from '../../apps/web/tests/fixtures/images'
import type { Rgb } from '../../apps/web/tests/fixtures/images'
import { createFaceShape } from '../../apps/web/tests/fixtures/shapes'

export type Mask = { title: string; color: Rgb; glb: Buffer }

const TEXTURE_SIDE = 512

/** Обычная маска с текстурой. Материал без освещения: её цвет на экране точно известен. */
export const createOrdinaryMask = (title: string, color: Rgb): Mask => ({
  title,
  color,
  glb: createGlb({
    size: [0.2, 0.24, 0.1],
    shape: createFaceShape(),
    color: { mimeType: 'image/png', data: createPng(TEXTURE_SIDE, color) },
    unlit: true,
  }),
})

/** Резная маска тяжелее 60 тысяч треугольников: сервер делает ей лёгкую версию и копию для тени. */
export const createHeavyMask = (title: string, color: Rgb): Mask => {
  const material = { ...texturedMaterial(0), extensions: { KHR_materials_unlit: {} } }
  const builder = createMask({ surface: createFace({ cells: 260 }), material })
  builder.addTexture(createPng(TEXTURE_SIDE, color))
  builder.json.extensionsUsed = ['KHR_materials_unlit']

  return { title, color, glb: Buffer.from(builder.build()) }
}

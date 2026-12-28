import { Logger, WebIO } from '@gltf-transform/core'
import type { Document, vec3 } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'

/** Читает готовый GLB библиотекой, мимо проверок приложения: так его увидит браузер. */
export const readModel = async (glb: Uint8Array): Promise<Document> => {
  await MeshoptDecoder.ready
  return new WebIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
    .readBinary(glb)
}

/** Треугольники сцены: по три точки в координатах сцены. */
export const listTriangles = (document: Document): vec3[][] => {
  const triangles: vec3[][] = []

  for (const node of document.getRoot().listNodes()) {
    const m = node.getWorldMatrix()
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const position = primitive.getAttribute('POSITION')
      const indices = primitive.getIndices()
      if (!position) throw new Error('no positions')

      const points = Array.from({ length: indices?.getCount() ?? position.getCount() }, (_, i): vec3 => {
        const [x, y, z] = position.getElement<number[]>(indices ? indices.getScalar(i) : i, [])
        return [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ]
      })
      for (let i = 0; i < points.length; i += 3) triangles.push(points.slice(i, i + 3))
    }
  }

  return triangles
}

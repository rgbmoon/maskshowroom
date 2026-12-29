import type { BufferGeometry } from 'three'

import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

const FLOAT = 5126
const UNSIGNED_SHORT = 5123

type Json = Record<'nodes' | 'meshes' | 'accessors' | 'bufferViews', object[]> & {
  buffers: { byteLength: number }[]
  scenes: { nodes: number[] }[]
}

/** Добавляет в GLB копию для тени, как это делает сервер: отдельный узел с именем, только точки и треугольники. */
export const withShadowCopy = (glb: Buffer, shape: BufferGeometry): Buffer<ArrayBuffer> => {
  const jsonEnd = 20 + glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, jsonEnd)) as Json
  const bin = glb.subarray(jsonEnd + 8)
  const position = Float32Array.from(shape.attributes.position.array)
  const indices = Uint16Array.from(shape.index!.array)
  const data = Buffer.concat([bin, new Uint8Array(position.buffer), new Uint8Array(indices.buffer)])
  const padded = Buffer.concat([data, Buffer.alloc(-data.length & 3)])

  shape.computeBoundingBox()
  const { min, max } = shape.boundingBox!
  const [view, accessor] = [json.bufferViews.length, json.accessors.length]
  json.bufferViews.push(
    { buffer: 0, byteOffset: bin.length, byteLength: position.byteLength },
    { buffer: 0, byteOffset: bin.length + position.byteLength, byteLength: indices.byteLength }
  )
  json.accessors.push(
    {
      bufferView: view,
      componentType: FLOAT,
      count: position.length / 3,
      type: 'VEC3',
      min: min.toArray(),
      max: max.toArray(),
    },
    { bufferView: view + 1, componentType: UNSIGNED_SHORT, count: indices.length, type: 'SCALAR' }
  )
  json.meshes.push({ primitives: [{ attributes: { POSITION: accessor }, indices: accessor + 1 }] })
  json.nodes.push({ name: SHADOW_NODE_NAME, mesh: json.meshes.length - 1 })
  json.scenes[0].nodes.push(json.nodes.length - 1)
  json.buffers[0].byteLength = padded.length

  const text = Buffer.from(JSON.stringify(json))
  const jsonLength = (text.length + 3) & ~3
  const result = Buffer.alloc(28 + jsonLength + padded.length, ' ')
  glb.copy(result, 0, 0, 8)
  result.writeUInt32LE(result.length, 8)
  result.writeUInt32LE(jsonLength, 12)
  result.write('JSON', 16, 'latin1')
  result.set(text, 20)
  result.writeUInt32LE(padded.length, 20 + jsonLength)
  result.write('BIN\0', 24 + jsonLength, 'latin1')
  result.set(padded, 28 + jsonLength)
  return result
}

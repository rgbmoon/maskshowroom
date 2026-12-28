import type { GLTF } from '@gltf-transform/core'

const COMPONENT_TYPE = new Map<unknown, GLTF.AccessorComponentType>([
  [Int8Array, 5120],
  [Uint8Array, 5121],
  [Int16Array, 5122],
  [Uint16Array, 5123],
  [Uint32Array, 5125],
  [Float32Array, 5126],
])
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }

type VertexArray = Int8Array | Uint8Array | Int16Array | Uint16Array | Uint32Array | Float32Array

export interface GlbChunk {
  type: number
  data: Uint8Array
}

export const JSON_CHUNK = 0x4e4f534a
export const BIN_CHUNK = 0x004e4942

/** Собирает контейнер из любых частей, в том числе неверных. */
export const packChunks = (chunks: GlbChunk[], header: { version?: number; length?: number } = {}): Uint8Array => {
  const body = chunks.map(({ type, data }) => {
    const padded = Buffer.alloc(8 + Math.ceil(data.byteLength / 4) * 4, type === JSON_CHUNK ? ' ' : 0)
    padded.writeUInt32LE(padded.byteLength - 8, 0)
    padded.writeUInt32LE(type, 4)
    padded.set(data, 8)
    return padded
  })
  const start = Buffer.from('glTF\0\0\0\0\0\0\0\0', 'latin1')
  start.writeUInt32LE(header.version ?? 2, 4)
  start.writeUInt32LE(header.length ?? body.reduce((sum, { byteLength }) => sum + byteLength, 12), 8)

  return new Uint8Array(Buffer.concat([start, ...body]))
}

export const packGlb = (json: unknown, bin?: Uint8Array): Uint8Array =>
  packChunks([
    { type: JSON_CHUNK, data: Buffer.from(JSON.stringify(json)) },
    ...(bin ? [{ type: BIN_CHUNK, data: bin }] : []),
  ])

/** Части готового GLB, прочитанные без кода приложения. */
export const unpackGlb = (glb: Uint8Array): { json: GLTF.IGLTF; bin: Uint8Array } => {
  const buffer = Buffer.from(glb)
  const jsonEnd = 20 + buffer.readUInt32LE(12)

  return {
    json: JSON.parse(buffer.toString('utf8', 20, jsonEnd)) as GLTF.IGLTF,
    bin: new Uint8Array(buffer.subarray(jsonEnd + 8)),
  }
}

/** Наполняет GLB данными: JSON открыт, поэтому тест может испортить любое поле. */
export class GlbBuilder {
  readonly json: GLTF.IGLTF & {
    accessors: GLTF.IAccessor[]
    bufferViews: GLTF.IBufferView[]
    images: GLTF.IImage[]
    textures: GLTF.ITexture[]
    materials: GLTF.IMaterial[]
    meshes: GLTF.IMesh[]
    nodes: GLTF.INode[]
    scenes: GLTF.IScene[]
  } = {
    asset: { version: '2.0' },
    accessors: [],
    bufferViews: [],
    images: [],
    textures: [],
    materials: [],
    meshes: [],
    nodes: [],
    scenes: [{ nodes: [] }],
    scene: 0,
  }
  private readonly parts: Uint8Array[] = []
  private size = 0

  addView(data: Uint8Array): number {
    const padded = new Uint8Array(Math.ceil(data.byteLength / 4) * 4)
    padded.set(data)
    this.parts.push(padded)
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.size, byteLength: data.byteLength })
    this.size += padded.byteLength
    return this.json.bufferViews.length - 1
  }

  addAccessor(array: VertexArray, type: GLTF.AccessorType, extra: Partial<GLTF.IAccessor> = {}): number {
    const componentType = COMPONENT_TYPE.get(array.constructor)
    if (!componentType) throw new Error('unknown array')

    this.json.accessors.push({
      bufferView: this.addView(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)),
      componentType,
      count: array.length / TYPE_SIZE[type],
      type,
      ...extra,
    })
    return this.json.accessors.length - 1
  }

  /** Картинка и текстура с ней. Возвращает номер текстуры. */
  addTexture(image: Uint8Array, mimeType = 'image/png'): number {
    this.json.images.push({ bufferView: this.addView(image), mimeType })
    this.json.textures.push({ source: this.json.images.length - 1 })
    return this.json.textures.length - 1
  }

  build(): Uint8Array {
    return packGlb({ ...this.json, buffers: [{ byteLength: this.size }] }, Buffer.concat(this.parts))
  }
}

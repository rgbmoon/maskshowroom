import type { GLTF } from '@gltf-transform/core'

import { DomainError } from '#src/domain-error'
import { MODEL_MAX_BYTES } from '@maskshowroom/contracts/constants'

import {
  GLB_CHUNK,
  GLB_CHUNK_HEADER_BYTES,
  GLB_HEADER_BYTES,
  GLB_MAGIC,
  GLB_VERSION,
  JSON_MAX_BYTES,
} from './constants'
import type { CheckOptions, GlbContent } from './types'
import { corrupted, unsupported } from './utils'

/** Проверяет контейнер GLB, от дешёвого к дорогому, и достаёт из него JSON и двоичную часть. */
export const readGlb = (input: Uint8Array, { limits }: CheckOptions = { limits: true }): GlbContent => {
  if (limits && input.byteLength > MODEL_MAX_BYTES) {
    throw new DomainError(
      'payload_too_large',
      `The model is too large. The limit is ${MODEL_MAX_BYTES / 1024 / 1024} MB`
    )
  }

  const view = new DataView(input.buffer, input.byteOffset, input.byteLength)

  if (input.byteLength < 4 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new DomainError('model_not_glb', 'The file is not a GLB model')
  }
  if (input.byteLength < GLB_HEADER_BYTES) throw corrupted('no header')
  if (view.getUint32(4, true) !== GLB_VERSION) {
    throw new DomainError('model_not_glb', 'The file is not a glTF 2.0 model. Export it as GLB, glTF 2.0')
  }
  if (view.getUint32(8, true) !== input.byteLength) throw corrupted('length mismatch')

  const [json, bin] = readChunks(input, view)

  if (json?.type !== GLB_CHUNK.json) throw corrupted('no JSON chunk')
  if (limits && json.data.byteLength > JSON_MAX_BYTES) throw corrupted('JSON chunk is too large')

  return {
    json: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json.data)) as unknown,
    // По спецификации двоичная часть может быть только второй, незнакомые части пропускаются
    bin: bin?.type === GLB_CHUNK.bin ? bin.data : undefined,
  }
}

/**
 * Нецветные текстуры сжимаются почти без потерь и могут стать тяжелее исходных JPEG. Загруженный файл предела не
 * превышал, поэтому отказ говорит о текстурах, а не о размере загрузки.
 */
export const assertResultSize = (glb: Uint8Array): void => {
  if (glb.byteLength > MODEL_MAX_BYTES) {
    const [size, limit] = [glb.byteLength, MODEL_MAX_BYTES].map((bytes) => Math.ceil(bytes / 1024 / 1024))
    throw unsupported(
      `The model takes ${size} MB after processing, the limit is ${limit} MB. Use fewer or smaller textures`
    )
  }
}

/** Возвращает первые две части: остальные формату не нужны, у них проверяются только границы. */
const readChunks = (input: Uint8Array, view: DataView): { type: number; data: Uint8Array }[] => {
  const chunks = []
  let offset = GLB_HEADER_BYTES

  while (offset < input.byteLength) {
    const start = offset + GLB_CHUNK_HEADER_BYTES
    if (start > input.byteLength) throw corrupted('chunk header is cut')

    const end = start + view.getUint32(offset, true)
    if (end > input.byteLength) throw corrupted('chunk is cut')

    if (chunks.length < 2) chunks.push({ type: view.getUint32(offset + 4, true), data: input.subarray(start, end) })
    offset = end
  }

  return chunks
}

/** Собирает GLB. Части выравниваются по четырём байтам: JSON — пробелами, двоичная — нулями. */
export const writeGlb = (json: GLTF.IGLTF, bin: Uint8Array): Uint8Array => {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const binStart = GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES + align(text.byteLength)
  const glb = new Uint8Array(binStart + GLB_CHUNK_HEADER_BYTES + align(bin.byteLength))
  const view = new DataView(glb.buffer)

  view.setUint32(0, GLB_MAGIC, true)
  view.setUint32(4, GLB_VERSION, true)
  view.setUint32(8, glb.byteLength, true)

  view.setUint32(GLB_HEADER_BYTES, align(text.byteLength), true)
  view.setUint32(GLB_HEADER_BYTES + 4, GLB_CHUNK.json, true)
  glb.fill(0x20, GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES, binStart)
  glb.set(text, GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES)

  view.setUint32(binStart, align(bin.byteLength), true)
  view.setUint32(binStart + 4, GLB_CHUNK.bin, true)
  glb.set(bin, binStart + GLB_CHUNK_HEADER_BYTES)

  return glb
}

const align = (length: number): number => Math.ceil(length / 4) * 4

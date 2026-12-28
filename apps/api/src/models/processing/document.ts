import { Format, Logger, WebIO } from '@gltf-transform/core'
import type { Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { unpartition } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

import { writeGlb } from './glb'
import type { ParsedModel } from './types'

/** Читает проверенную модель. Адресов в ней уже нет, поэтому библиотеке нечего открывать. */
export const readDocument = async (model: ParsedModel): Promise<Document> => (await createIo()).readJSON(model)

/** Собирает GLB и убирает название библиотеки, которое она дописывает от себя. */
export const writeDocument = async (document: Document): Promise<Uint8Array> => {
  await document.transform(unpartition())

  const io = await createIo()
  const { json, resources } = await io.writeJSON(document, { format: Format.GLB })

  delete json.asset.generator

  return writeGlb(json, Object.values(resources)[0])
}

const createIo = async (): Promise<WebIO> => {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])

  return new WebIO()
    .setLogger(new Logger(Logger.Verbosity.SILENT))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
}

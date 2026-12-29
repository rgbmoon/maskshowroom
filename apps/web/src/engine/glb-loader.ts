import { inject, injectable } from 'inversify'
import type { Object3D, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js'

import { TOKENS } from '#src/tokens'
import type { Fetch } from '#src/types'

import { ModelLoadError } from './model-load-error'
import type { ModelFile, ModelLoader, ModelLoadOptions } from './types'
import { disposeTextures } from './utils'

/** Скачивает и разбирает GLB. Любой сбой, кроме отмены, становится `ModelLoadError`. */
@injectable()
export class GlbLoader implements ModelLoader {
  private readonly fetch: Fetch
  private loads = 0

  constructor(@inject(TOKENS.fetch) fetch: Fetch) {
    this.fetch = fetch
  }

  /** Какая-то модель сейчас грузится: разбор занимает страницу, и кадры идут медленнее. */
  get isLoading(): boolean {
    return this.loads > 0
  }

  async load(file: ModelFile, options: ModelLoadOptions): Promise<Object3D> {
    const { signal } = options
    this.loads += 1
    try {
      return await this.parse(await this.download(file, options), signal)
    } catch (error) {
      if (signal.aborted) throw signal.reason
      if (error instanceof ModelLoadError) throw error
      throw new ModelLoadError('Cannot load the model', { cause: error })
    } finally {
      this.loads -= 1
    }
  }

  private async download(
    { url, sizeBytes }: ModelFile,
    { signal, onProgress }: ModelLoadOptions
  ): Promise<ArrayBuffer> {
    const response = await this.fetch(url, { signal })
    const { ok, status, body } = response
    if (!ok || !body) {
      await body?.cancel()
      throw new ModelLoadError(`Cannot download the model (HTTP ${status})`, { status })
    }

    if (!onProgress || !sizeBytes) return response.arrayBuffer()

    let loaded = 0
    const counted = body.pipeThrough(
      new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, stream) {
          loaded += chunk.byteLength
          onProgress(Math.min(1, loaded / sizeBytes))
          stream.enqueue(chunk)
        },
      })
    )
    return new Response(counted).arrayBuffer()
  }

  /** Начатый разбор не остановить: после отмены он доходит до конца, и его результат сразу освобождается. */
  private async parse(data: ArrayBuffer, signal: AbortSignal): Promise<Object3D> {
    signal.throwIfAborted()

    const parsers: GLTFParser[] = []
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register((parser) => {
      parsers.push(parser)
      return { name: 'parser-access' }
    })

    try {
      const { scene } = await loader.parseAsync(data, '')
      // Битую картинку GLTFLoader пропускает и отдаёт маску без текстуры
      await Promise.all(parsers.flatMap(imagesOf))
      signal.throwIfAborted()
      return scene
    } catch (error) {
      // До показа память занимают только распакованные картинки: на видеокарту ещё ничего не ушло
      const images = await Promise.allSettled(parsers.flatMap(imagesOf))
      disposeTextures(images.filter((image) => image.status === 'fulfilled').map(({ value }) => value))
      throw error
    }
  }
}

/** Картинки, которые разбор уже начал распаковывать. В типах three.js этого кэша нет. */
const imagesOf = (parser: GLTFParser): Promise<Texture>[] =>
  Object.values((parser as unknown as { sourceCache: Record<string, Promise<Texture>> }).sourceCache)

import { Color, SRGBColorSpace, WebGLRenderTarget } from 'three'
import type { Camera, Scene, WebGLRenderer } from 'three'

import type { SnapshotFormat, SnapshotSource } from './types'

/** Сглаживание снимка, выборок на пиксель: столько же обычно берёт браузер для канваса. */
const SAMPLES = 4

/** Качество JPEG. Сервер кодирует снимок заново, поэтому запас нужен. */
const JPEG_QUALITY = 0.92

/** Снимает сцену рендерером канваса в отдельную цель: на экран снимок не попадает, а выглядит как кадр на нём. */
export class Snapshotter implements SnapshotSource {
  private readonly renderer: WebGLRenderer

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer
  }

  async shoot(scene: Scene, camera: Camera, { side, contentType, isTransparent }: SnapshotFormat): Promise<Blob> {
    const target = createTarget(side)
    try {
      this.render(scene, camera, target, isTransparent ? 0 : 1)
      const pixels = new Uint8Array(side * side * 4)
      await this.renderer.readRenderTargetPixelsAsync(target, 0, 0, side, side, pixels)
      // Потерянный контекст отдаёт нули, то есть чёрный снимок
      if (this.renderer.getContext().isContextLost()) throw new Error('The WebGL context was lost during a snapshot')
      return await encode(toImage(pixels, side), contentType)
    } finally {
      target.dispose()
    }
  }

  private render(scene: Scene, camera: Camera, target: WebGLRenderTarget, clearAlpha: number): void {
    const { renderer } = this
    const [previousTarget, previousAlpha] = [renderer.getRenderTarget(), renderer.getClearAlpha()]
    const previousColor = renderer.getClearColor(new Color())
    renderer.setRenderTarget(target)
    renderer.setClearColor('#000000', clearAlpha)
    try {
      renderer.render(scene, camera)
    } finally {
      renderer.setClearColor(previousColor, previousAlpha)
      renderer.setRenderTarget(previousTarget)
    }
  }
}

/**
 * Цель, в которую three.js рисует как на экран: с тональной кривой, в sRGB и тем же шейдером. В обычную цель он пишет
 * линейный цвет без кривой, а экраном, кроме канваса, считает только цель шлема.
 */
const createTarget = (side: number): WebGLRenderTarget => {
  const target = new WebGLRenderTarget(side, side, { samples: SAMPLES, colorSpace: SRGBColorSpace })
  // Цвет переводит в sRGB шейдер: второй раз этого не должна делать видеокарта
  target.texture.internalFormat = 'RGBA8'
  return Object.assign(target, { isXRRenderTarget: true })
}

/**
 * Переводит точки цели в картинку: строки там идут снизу вверх, а цвет на сглаженном краю уже умножен на прозрачность.
 * Без деления край вырезки получил бы тёмную кайму.
 */
const toImage = (pixels: Uint8Array, side: number): ImageData => {
  const image = new ImageData(side, side)
  const stride = side * 4
  for (let y = 0; y < side; y++) {
    image.data.set(pixels.subarray((side - 1 - y) * stride, (side - y) * stride), y * stride)
  }

  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha === 0 || alpha === 255) continue
    for (let channel = i; channel < i + 3; channel++) data[channel] = (data[channel] * 255) / alpha
  }
  return image
}

const encode = (image: ImageData, contentType: string): Promise<Blob> => {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')?.putImageData(image, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Cannot encode the snapshot'))),
      contentType,
      JPEG_QUALITY
    )
  })
}

import { inject, injectable } from 'inversify'
import { CustomToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three'

import { TOKENS } from '#src/tokens'

import { ReflectionBaker } from './reflection-baker'
import { Snapshotter } from './snapshotter'
import type { StageQuality } from './stage-quality'
import type { Ticker } from './ticker'
import type { AdjustableCanvas, FrameInfo, StageScene } from './types'
import { installToneMapping } from './utils'

/**
 * Канвас на странице: создаёт его, держит по размеру хоста и рисует на нём сцену по кадрам тикера, с тем качеством, которое
 * устройство успевает.
 */
@injectable()
export class StageHost {
  private readonly element: HTMLElement
  private readonly ticker: Ticker
  private readonly stage: StageScene
  private readonly quality: StageQuality
  private readonly observer = new ResizeObserver(() => this.resize())
  private renderer: WebGLRenderer | null = null
  private reflections: ReflectionBaker | null = null
  private density: MediaQueryList | null = null

  constructor(
    @inject(TOKENS.stageElement) element: HTMLElement,
    @inject(TOKENS.ticker) ticker: Ticker,
    @inject(TOKENS.stageScene) stage: StageScene,
    @inject(TOKENS.stageQuality) quality: StageQuality
  ) {
    this.element = element
    this.ticker = ticker
    this.stage = stage
    this.quality = quality
  }

  /** Ставит канвас и запускает сцену. `false` — в браузере нет WebGL 2, на странице ничего не появилось. */
  mount(): boolean {
    const canvas = document.createElement('canvas')
    // Контекст просим сами: three.js на отказ отвечает исключением и записью в консоль
    const context = canvas.getContext('webgl2', { alpha: false, antialias: true })
    if (!context) return false

    installToneMapping()
    this.renderer = new WebGLRenderer({ canvas, context })
    this.renderer.outputColorSpace = SRGBColorSpace
    // Сжимает только яркое: светлая маска не выгорает. Точный цвет держат материалы с `toneMapped = false`
    this.renderer.toneMapping = CustomToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.reflections = new ReflectionBaker(this.renderer)
    // Слушатель three.js стоит раньше: к нашему рендерер уже восстановлен
    canvas.addEventListener('webglcontextrestored', this.onContextRestored)
    this.element.append(canvas)

    const snapshotter = new Snapshotter(this.renderer)
    this.stage.mount(this.reflections, {
      shoot: (...shot) => this.quality.whileShooting(() => snapshotter.shoot(...shot)),
    })
    this.quality.start(this.createCanvas(this.renderer))
    this.ticker.start(this.render)
    this.observer.observe(this.element)
    this.watchDensity()
    return true
  }

  destroy(): void {
    this.observer.disconnect()
    this.density?.removeEventListener('change', this.onDensityChange)
    this.ticker.stop()
    this.quality.stop()
    this.stage.destroy()
    this.reflections?.dispose()
    this.reflections = null
    if (!this.renderer) return

    const { domElement } = this.renderer
    domElement.removeEventListener('webglcontextrestored', this.onContextRestored)
    domElement.remove()
    this.renderer.dispose()
    this.renderer = null
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.element
    if (!this.renderer || clientWidth === 0 || clientHeight === 0) return

    // Размер на странице задаёт CSS
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.stage.resize(clientWidth, clientHeight)
    // Новый размер стирает канвас: ждать кадра тикера — значит мигнуть
    this.quality.resize(window.devicePixelRatio)
  }

  /** Ждёт смены плотности: на другом мониторе она другая, а размер в CSS-пикселях может остаться прежним. */
  private watchDensity(): void {
    this.density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    this.density.addEventListener('change', this.onDensityChange, { once: true })
  }

  private readonly onDensityChange = (): void => {
    this.watchDensity()
    this.resize()
  }

  private readonly render = (frame: FrameInfo): void => this.quality.render(frame)

  private createCanvas(renderer: WebGLRenderer): AdjustableCanvas {
    const { shadowMap, info } = renderer
    const context = renderer.getContext()
    const pixel = new Uint8Array(4)
    return {
      setPixelRatio: (pixelRatio) => {
        // Даже прежняя плотность стирает канвас
        if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio)
      },
      draw: (hasFreshShadow) => {
        // Снимок рисует мимо этого метода, и тень для него всегда своя
        shadowMap.autoUpdate = hasFreshShadow
        renderer.render(this.stage.scene, this.stage.camera)
        shadowMap.autoUpdate = true
      },
      // Прочитать точку можно, только когда кадр дорисован
      finish: () => context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel),
      get triangles() {
        return info.render.triangles
      },
    }
  }

  /** Буферы и текстуры three.js загружает снова сам. */
  private readonly onContextRestored = (): void => {
    this.stage.restore()
    this.quality.refresh()
    this.ticker.invalidate()
  }
}

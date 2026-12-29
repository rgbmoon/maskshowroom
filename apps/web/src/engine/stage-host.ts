import { inject, injectable } from 'inversify'
import { CustomToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three'

import { TOKENS } from '#src/tokens'

import { PIXEL_RATIO_MAX } from './constants'
import { ReflectionBaker } from './reflection-baker'
import { Snapshotter } from './snapshotter'
import type { Ticker } from './ticker'
import type { StageScene } from './types'
import { installToneMapping } from './utils'

/** Канвас на странице: создаёт его, держит по размеру хоста и рисует на нём сцену по кадрам тикера. */
@injectable()
export class StageHost {
  private readonly element: HTMLElement
  private readonly ticker: Ticker
  private readonly stage: StageScene
  private readonly observer = new ResizeObserver(() => this.resize())
  private renderer: WebGLRenderer | null = null
  private reflections: ReflectionBaker | null = null
  private density: MediaQueryList | null = null

  constructor(
    @inject(TOKENS.stageElement) element: HTMLElement,
    @inject(TOKENS.ticker) ticker: Ticker,
    @inject(TOKENS.stageScene) stage: StageScene
  ) {
    this.element = element
    this.ticker = ticker
    this.stage = stage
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

    this.stage.mount(this.reflections, new Snapshotter(this.renderer))
    this.ticker.start(this.render)
    this.observer.observe(this.element)
    this.watchDensity()
    return true
  }

  destroy(): void {
    this.observer.disconnect()
    this.density?.removeEventListener('change', this.onDensityChange)
    this.ticker.stop()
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

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO_MAX))
    // Размер на странице задаёт CSS
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.stage.resize(clientWidth, clientHeight)
    // Новый размер стирает канвас: ждать кадра тикера — значит мигнуть
    this.render()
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

  private readonly render = (): void => {
    this.renderer?.render(this.stage.scene, this.stage.camera)
  }

  /** Буферы и текстуры three.js загружает снова сам. */
  private readonly onContextRestored = (): void => {
    this.stage.restore()
    this.ticker.invalidate()
  }
}

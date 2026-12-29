import { inject, injectable } from 'inversify'
import { Box3, Mesh, PerspectiveCamera, Vector3 } from 'three'
import type { Object3D, Scene } from 'three'

import { LiveController } from '#src/engine/live-controller'
import { ModelLoadError } from '#src/engine/model-load-error'
import type { Ticker } from '#src/engine/ticker'
import type { ModelLoader, ReflectionSource, SnapshotSource } from '#src/engine/types'
import { disposeObject } from '#src/engine/utils'
import { MASK_STATUS } from '#src/stores/constants'
import type { MaskStore } from '#src/stores/mask'
import type { SnapshotStore } from '#src/stores/snapshot'
import type { MaskPictures, SnapshotRequest } from '#src/stores/snapshot-types'
import type { MaskFit, MaskStatus } from '#src/stores/types'
import { MASK_TURN } from '#src/stores/view-constants'
import { TOKENS } from '#src/tokens'
import type { FigureView } from '#src/views/figure'
import type { LightView } from '#src/views/light'
import { MaskView } from '#src/views/mask'

import type { CameraController } from './camera'
import { CAMERA_FAR, CAMERA_FOV, CAMERA_NEAR } from './constants'
import { CUTOUT_AIR, CUTOUT_FORMAT, PREVIEW_FORMAT, PREVIEW_FRAME, SNAPSHOT_LAMP } from './snapshot-constants'
import { lensFor } from './utils'

type Stage = {
  readonly scene: Scene
  readonly reflections: ReflectionSource
  readonly snapshots: SnapshotSource
}

/**
 * Снимает маску по просьбе из стора: миниатюру на фигуре и вырезку без фона. Ставит сцену для снимка и возвращает её на
 * место до следующего кадра, поэтому на экране ничего не меняется.
 */
@injectable()
export class SnapshotController extends LiveController {
  private readonly store: SnapshotStore
  private readonly mask: Pick<MaskStore, 'status' | 'shown' | 'fit'>
  private readonly loader: ModelLoader
  private readonly maskView: MaskView
  private readonly figure: FigureView
  private readonly light: LightView
  private readonly view: Pick<CameraController, 'turntable'>
  private readonly ticker: Pick<Ticker, 'invalidate'>
  private readonly camera = new PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR)
  private work: { request: SnapshotRequest; abort: AbortController } | null = null

  constructor(
    @inject(TOKENS.snapshotStore) store: SnapshotStore,
    @inject(TOKENS.maskStore) mask: Pick<MaskStore, 'status' | 'shown' | 'fit'>,
    @inject(TOKENS.glbLoader) loader: ModelLoader,
    @inject(TOKENS.maskView) maskView: MaskView,
    @inject(TOKENS.figureView) figure: FigureView,
    @inject(TOKENS.lightView) light: LightView,
    @inject(TOKENS.cameraController) view: Pick<CameraController, 'turntable'>,
    @inject(TOKENS.ticker) ticker: Pick<Ticker, 'invalidate'>
  ) {
    super()
    this.store = store
    this.mask = mask
    this.loader = loader
    this.maskView = maskView
    this.figure = figure
    this.light = light
    this.view = view
    this.ticker = ticker
  }

  mount(scene: Scene, reflections: ReflectionSource, snapshots: SnapshotSource): void {
    const stage = { scene, reflections, snapshots }
    this.watch(
      () => ({ request: this.store.request, status: this.mask.status }),
      ({ request, status }) => this.follow(stage, request, status)
    )
  }

  override destroy(): void {
    super.destroy()
    this.work?.abort.abort()
  }

  /** Начинает съёмку, когда маска показалась на сцене: вместе с ней готовы фигура и цвет комнаты. */
  private follow(stage: Stage, request: SnapshotRequest | null, status: MaskStatus): void {
    if (this.work && this.work.request !== request) {
      this.work.abort.abort()
      this.work = null
    }
    if (!request || this.work || status === MASK_STATUS.loading) return

    if (status === MASK_STATUS.ready) void this.take(stage, request)
    else this.store.reportProblem(request, 'preview')
  }

  private async take(stage: Stage, request: SnapshotRequest): Promise<void> {
    const abort = new AbortController()
    const { signal } = abort
    this.work = { request, abort }
    const spare = new MaskView()
    let model: Object3D | null = null

    try {
      // Остальные контроллеры ещё одевают сцену под эту же маску
      await Promise.resolve()
      // На сцене может стоять версия для телефона: полную тогда грузим отдельно и показываем только снимку
      if (this.mask.shown?.model.url !== request.model.url) {
        model = await this.loader.load(request.model, { signal })
        signal.throwIfAborted()
        spare.setModel(model, request.fit)
      }
      signal.throwIfAborted()

      // Цвет комнаты чужой или нет фигуры: такой снимок на сайт не годится
      if (this.mask.shown?.roomColor !== request.roomColor || this.figure.soles.length === 0) {
        this.store.reportProblem(request, 'preview')
        return
      }
      const pictures = await this.shoot(stage, request.fit, model && spare)
      if (!signal.aborted) this.store.report(request, { pictures })
    } catch (error) {
      if (signal.aborted) return
      this.store.reportProblem(request, 'preview')
      if (!(error instanceof ModelLoadError)) window.reportError(error)
    } finally {
      spare.destroy()
      if (model) disposeObject(model)
    }
  }

  /** Рисует оба снимка и сразу возвращает сцену как была: ждать остаётся только готовых файлов. */
  private shoot(stage: Stage, fit: MaskFit, spare: MaskView | null): Promise<MaskPictures> {
    const { turntable } = this.view
    const turn = turntable.rotation.y

    try {
      turntable.rotation.y = MASK_TURN
      if (spare) this.swapIn(stage, spare)
      else this.maskView.setFit(fit)
      return this.figure.whileStill(() => this.draw(stage, (spare ?? this.maskView).root))
    } finally {
      turntable.rotation.y = turn
      spare?.root.removeFromParent()
      this.maskView.root.visible = true
      const current = this.mask.fit ?? this.mask.shown?.fit
      if (current) this.maskView.setFit(current)
      // Содержимое канваса браузер после отрисовки мимо него хранить не обязан
      this.ticker.invalidate()
    }
  }

  /** Надевает полную версию вместо той, что на экране. */
  private swapIn({ reflections }: Stage, spare: MaskView): void {
    // Прежнюю карту отражений съёмка новой освобождает, поэтому новую получают обе маски
    const map = reflections.bake(this.light.surroundings)
    this.maskView.setReflections(map)
    spare.setReflections(map)
    this.maskView.root.visible = false
    this.figure.face.add(spare.root)
  }

  /** Всё рисуется до первого `await`: свет и стойка возвращаются на место раньше, чем готовы файлы. */
  private draw({ scene, snapshots }: Stage, mask: Object3D): Promise<MaskPictures> {
    scene.updateMatrixWorld()
    const face = this.figure.face.getWorldPosition(new Vector3())
    const lamp = { ...SNAPSHOT_LAMP, faceHeight: face.y, frameHeight: PREVIEW_FRAME.height }

    return this.light.whileLit(lamp, async () => {
      this.aim(face.clone().setY(face.y + PREVIEW_FRAME.centerY), PREVIEW_FRAME.height)
      const preview = snapshots.shoot(scene, this.camera, PREVIEW_FORMAT)

      const box = new Box3().setFromObject(mask, true)
      const { x, y } = box.getSize(new Vector3())
      this.aim(box.getCenter(new Vector3()), Math.max(x, y) * CUTOUT_AIR)
      const cutout = whileAlone(scene, mask, () => snapshots.shoot(scene, this.camera, CUTOUT_FORMAT))

      const [previewFile, cutoutFile] = await Promise.all([preview, cutout])
      return { preview: previewFile, cutout: cutoutFile }
    })
  }

  /** Ставит камеру напротив точки: у неё видна такая высота, метры. */
  private aim({ x, y, z }: Vector3, height: number): void {
    const { distance, fov } = lensFor(height)
    this.camera.position.set(x, y, z + distance)
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }
}

/** Прячет все меши, кроме этого объекта, пока идёт `draw`. */
const whileAlone = <T>(scene: Scene, subject: Object3D, draw: () => T): T => {
  const own = new Set<Object3D>()
  subject.traverse((node) => own.add(node))
  const others: Object3D[] = []
  scene.traverse((node) => {
    if (node instanceof Mesh && node.visible && !own.has(node)) others.push(node)
  })

  for (const node of others) node.visible = false
  try {
    return draw()
  } finally {
    for (const node of others) node.visible = true
  }
}

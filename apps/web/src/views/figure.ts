import { inject, injectable } from 'inversify'
import { Bone, Color, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import type { BufferGeometry } from 'three'

import { disposeObject } from '#src/engine/utils'
import { TOKENS } from '#src/tokens'

import { BONE_PARENTS, FIGURE_CORD_MESHES, FIGURE_SHADOW_MESHES, SHADOW_LAYER, SIDES, STILL_BODY } from './constants'
import { createStance, solveBody } from './pose'
import type { Joints, Stance } from './pose'
import { extendShader } from './shader'
import type { ShaderExtension } from './shader'
import type { BodyOffsets, BoneName, FigureRig, Sole } from './types'
import { WaveView } from './wave'
import { wavePaintShader, waveShader } from './wave-shader'

type Bones = Readonly<Record<BoneName, Bone>>

type FigureMesh = Mesh<BufferGeometry, MeshStandardMaterial>

type Figure = {
  readonly model: Object3D
  readonly bones: Bones
  readonly meshes: readonly FigureMesh[]
  readonly stance: Stance
  readonly soles: readonly Sole[]
}

/** Фигура в боевой одежде. Ноль `root` — пол под точкой лица, лицом к +Z. */
@injectable()
export class FigureView {
  readonly root = new Group()
  /** Место маски: точка лица. Пока фигуры нет, стоит там, куда поставили, потом держится головы. */
  readonly face = new Group()

  private readonly color = new Color()
  /** Цвет снаружи круга волны. */
  private readonly previousColor = { value: new Color() }
  private readonly paint: readonly ShaderExtension[]
  private figure: Figure | null = null
  private offsets = STILL_BODY
  private isShown = false

  constructor(@inject(TOKENS.waveView) wave: WaveView = new WaveView()) {
    this.paint = [waveShader(wave.uniforms), wavePaintShader(this.previousColor)]
    this.root.add(this.face)
  }

  /** Концы подошв для тени на полу. Пусто, пока фигуры не видно. */
  get soles(): readonly Sole[] {
    return this.figure && this.isShown ? this.figure.soles : []
  }

  /**
   * Ставит модель в стойку и забирает её себе. Видно её станет с `setMasked`. Если в модели не хватает костей, бросает
   * ошибку и ничего не меняет.
   */
  setModel(model: Object3D, rig: FigureRig): void {
    const bones = findBones(model)
    const joints = jointsOf(model, bones)
    const { face } = rig.slots
    const stance = createStance(joints, rig)
    const meshes = meshesOf(model)
    prepare(meshes, this.paint)

    this.release()
    this.figure = { model, bones, meshes, stance, soles: createSoles(bones, joints, rig) }
    this.root.add(model)
    bones[face.bone].add(this.face)
    this.face.position.fromArray(face.position).sub(joints[face.bone])
    const [x, y, z] = face.rotation.map(MathUtils.degToRad)
    this.face.rotation.set(x, y, z)

    this.setColor(`#${this.color.getHexString()}`)
    this.setOffsets(STILL_BODY)
  }

  /** Красит одежду, голову и шнур, `#rrggbb`. */
  setColor(color: string): void {
    this.color.set(color)
    for (const { material } of this.figure?.meshes ?? []) material.color.copy(this.color)
  }

  /** Оставляет текущий цвет снаружи круга волны: следующий `setColor` красит только внутри. */
  keepPrevious(): void {
    this.previousColor.value.copy(this.color)
  }

  /** Надета ли маска. Фигура появляется вместе с первой и остаётся на сцене; шнур виден только под маской. */
  setMasked(isMasked: boolean): void {
    if (!this.figure) return
    this.isShown ||= isMasked
    for (const mesh of this.figure.meshes) {
      mesh.visible = FIGURE_CORD_MESHES.includes(mesh.name) ? isMasked : this.isShown
    }
  }

  /** Двигает тело относительно стойки. */
  setOffsets(offsets: BodyOffsets): void {
    this.offsets = offsets
    if (!this.figure) return
    const { bones, stance } = this.figure
    const { hips, rotations } = solveBody(stance, offsets)

    bones.hips.position.copy(hips)
    for (const [name, bone] of entriesOf(bones)) {
      const parent = BONE_PARENTS[name]
      bone.quaternion.copy(rotations[name])
      if (parent) bone.quaternion.premultiply(rotations[parent].clone().invert())
    }
    // На вдохе грудь глубже
    bones.chest.scale.set(1 + offsets.breath * 0.004, 1, 1 + offsets.breath * 0.012)
  }

  /** Ставит тело в стойку, пока идёт `draw`, и возвращает как было: снимок не зависит от движения фигуры. */
  whileStill<T>(draw: () => T): T {
    const { offsets } = this
    this.setOffsets(STILL_BODY)
    try {
      return draw()
    } finally {
      this.setOffsets(offsets)
    }
  }

  destroy(): void {
    this.release()
    this.root.removeFromParent()
  }

  private release(): void {
    // Маска на лице чужая: её память освобождает тот, кто её надел
    this.root.add(this.face)
    if (!this.figure) return
    this.figure.model.removeFromParent()
    disposeObject(this.figure.model)
    this.figure = null
    this.isShown = false
  }
}

const findBones = (model: Object3D): Bones => {
  const bones = Object.keys(BONE_PARENTS).map((name) => {
    const bone = model.getObjectByName(name)
    if (!(bone instanceof Bone)) throw new Error(`The figure has no bone ${name}`)
    return [name, bone]
  })
  return Object.fromEntries(bones) as Bones
}

const jointsOf = (model: Object3D, bones: Bones): Joints => {
  model.updateMatrixWorld(true)
  return Object.fromEntries(
    Object.entries(bones).map(([name, bone]) => [name, bone.getWorldPosition(new Vector3())])
  ) as Joints
}

const createSoles = (bones: Bones, joints: Joints, { sole }: FigureRig): Sole[] =>
  SIDES.map((side) => {
    const [heel, toe] = [sole.heel, sole.toe].map((forward) => {
      const end = new Object3D()
      end.position.set(0, -joints[`foot${side}`].y, forward)
      bones[`foot${side}`].add(end)
      return end
    })
    return { heel, toe }
  })

const meshesOf = (model: Object3D): FigureMesh[] => {
  const meshes: FigureMesh[] = []
  model.traverse((node) => {
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) meshes.push(node as FigureMesh)
  })
  return meshes
}

/** Видимые меши тени не бросают: вместо них её рисуют лёгкие копии на том же скелете. */
const prepare = (meshes: readonly FigureMesh[], paint: readonly ShaderExtension[]): void => {
  for (const mesh of meshes) {
    const isShadow = FIGURE_SHADOW_MESHES.includes(mesh.name)
    // Прячем меши, а не модель: на голове может быть маска
    mesh.visible = false
    if (isShadow) mesh.layers.set(SHADOW_LAYER)
    mesh.castShadow = isShadow
    mesh.receiveShadow = !isShadow
    // Габариты three.js берёт из нейтральной позы, а в стойке тело выходит за них
    mesh.frustumCulled = false

    const { material } = mesh
    // Цвет ткани рассчитан, тональная кривая его сдвинула бы. Шум скрывает ступени на плавных переходах
    material.toneMapped = false
    material.dithering = true
    extendShader(material, paint)
  }
}

const entriesOf = (bones: Bones) => Object.entries(bones) as [BoneName, Bone][]

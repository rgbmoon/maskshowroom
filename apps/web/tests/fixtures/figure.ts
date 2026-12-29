import { readFile } from 'node:fs/promises'

import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { Object3D } from 'three'

import { GlbLoader } from '#src/engine/glb-loader'
import { BONE_PARENTS, STILL_BODY } from '#src/views/constants'
import type { Joints } from '#src/views/pose'
import type { BodyOffsets, BoneName } from '#src/views/types'

/** Модель фигуры, которая уходит на сайт. Разбору нужен `self`: его подставляет сам тест. */
export const loadFigure = async (name: 'figure' | 'figure-lite'): Promise<Object3D> => {
  const file = await readFile(new URL(`../../src/assets/figure/${name}.glb`, import.meta.url))
  const loader = new GlbLoader(async () => new Response(file))
  return loader.load({ url: name }, { signal: new AbortController().signal })
}

export const BONE_NAMES = Object.keys(BONE_PARENTS) as BoneName[]

/** Места костей модели. */
export const jointsOf = (model: Object3D): Joints => {
  model.updateMatrixWorld(true)
  return Object.fromEntries(
    BONE_NAMES.map((name) => [name, model.getObjectByName(name)!.getWorldPosition(new Vector3())])
  ) as Joints
}

export const offsetsOf = (offsets: Partial<BodyOffsets>): BodyOffsets => ({ ...STILL_BODY, ...offsets })

/** Фигура без файла: кости друг над другом и по коробке на каждый меш. */
export const createFigure = (): Object3D => {
  const bones = Object.fromEntries(BONE_NAMES.map((name) => [name, new Bone()])) as Record<BoneName, Bone>
  const root = new Group()
  for (const [index, name] of BONE_NAMES.entries()) {
    const parent = BONE_PARENTS[name]
    bones[name].name = name
    bones[name].position.set(0.01 * index, 0.1, 0.02)
    if (parent) bones[parent].add(bones[name])
    else root.add(bones[name])
  }
  for (const name of ['body', 'skull', 'cord', 'bodyShadow', 'skullShadow', 'cordShadow']) {
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    mesh.name = name
    root.add(mesh)
  }
  return root
}

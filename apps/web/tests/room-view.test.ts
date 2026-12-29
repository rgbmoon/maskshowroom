import { Object3D, Raycaster, ShaderLib, Vector3 } from 'three'
import type { MeshLambertMaterial, Vector4, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three'
import { expect, it } from 'vitest'

import { RoomView } from '#src/views/room'

const cast = (from: [number, number, number], to: [number, number, number]) => {
  const { root } = new RoomView()
  root.updateMatrixWorld()
  const origin = new Vector3(...from)
  const [hit] = new Raycaster(origin, new Vector3(...to).sub(origin).normalize()).intersectObject(root)
  return hit
}

it('stands on the floor at zero with the wall 0.8 m behind the mask', () => {
  expect(cast([0, 1, 1], [0, 0, 1]).point.y).toBeCloseTo(0, 6)
  expect(cast([0, 2, 1], [0, 2, 0]).point.z).toBeCloseTo(-0.8, 6)
})

it('joins the floor and the wall with a curve of 0.2 m', () => {
  // Центр скругления: до поверхности во все стороны одинаково
  for (const angle of [0, 0.5, 1, Math.PI / 2]) {
    const { distance } = cast([0, 0.2, -0.6], [0, 0.2 - Math.sin(angle), -0.6 - Math.cos(angle)])
    expect(distance).toBeCloseTo(0.2, 2)
  }
})

it('leans the normals of the floor to the viewer and changes them without a seam', () => {
  const { position, normal } = new RoomView().root.geometry.attributes
  expect(normal.getZ(0)).toBeGreaterThan(0.5)
  expect(position.getY(0)).toBe(0)

  const direction = new Vector3()
  const previous = new Vector3()
  for (let i = 0; i < normal.count; i += 2) {
    direction.fromBufferAttribute(normal, i)
    expect(direction.length()).toBeCloseTo(1, 6)
    if (i > 0) expect(direction.angleTo(previous)).toBeLessThan(0.05)
    previous.copy(direction)
  }
  expect(direction.toArray()).toEqual([0, 0, 1])
})

it('draws the shade under the soles of this three.js and moves it with the feet', () => {
  const room = new RoomView()
  const shader = { ...ShaderLib.lambert, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms
  ;(room.root.material as MeshLambertMaterial).onBeforeCompile(shader, {} as WebGLRenderer)
  expect(shader.fragmentShader).toContain('lightUnderFigure()')
  const { soles, soleShade } = shader.uniforms as { soles: { value: Vector4[] }; soleShade: { value: number } }
  expect(soleShade.value).toBe(0)

  const turntable = new Object3D()
  const [heel, toe] = [new Object3D(), new Object3D()]
  heel.position.set(0, 0, 0.1)
  toe.position.set(0, 0, 0.3)
  turntable.add(heel, toe)
  room.setSoles([{ heel, toe }])
  turntable.rotation.y = Math.PI / 2
  turntable.updateMatrixWorld()
  room.root.onBeforeRender(...([] as unknown as Parameters<Object3D['onBeforeRender']>))

  expect(soleShade.value).toBe(1)
  for (const [i, value] of [0.1, 0, 0.3, 0].entries()) expect(soles.value[0].toArray()[i]).toBeCloseTo(value, 9)

  room.setSoles([])
  expect(soleShade.value).toBe(0)
})

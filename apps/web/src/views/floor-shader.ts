import type { Material, Vector2, Vector4, WebGLProgramParametersWithUniforms } from 'three'

import { FLOOR_FRONT, FLOOR_SHADOW_LIFT } from './constants'

/** Подошвы на полу. Числа меняются в каждом кадре, поэтому объекты те же, что ушли в шейдер. */
export type FloorUniforms = {
  /** Пятка и носок каждой подошвы: X и Z одной точки, затем другой. */
  readonly soles: { value: Vector4[] }
  /** Высота пятки и носка над полом. */
  readonly soleLifts: { value: Vector2[] }
  /** Единица, когда фигура стоит на полу. */
  readonly soleShade: { value: number }
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vRoomPosition;
void main() {
  vRoomPosition = position;`

// Поднимается только точка, по которой ищется тень: сам пол остаётся плоским
const VERTEX_SHADOW = /* glsl */ `#include <worldpos_vertex>
#ifdef USE_SHADOWMAP
  worldPosition.y += ${FLOOR_SHADOW_LIFT.toFixed(3)} * (1.0 - smoothstep(0.0, 0.3, position.y));
#endif`

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vRoomPosition;
uniform vec4 soles[2];
uniform vec2 soleLifts[2];
uniform float soleShade;

/** Расстояние до отрезка; share — где на нём ближайшая точка. */
float distanceToLine(vec2 from, vec2 to, out float share) {
  vec2 offset = vRoomPosition.xz - from;
  vec2 line = to - from;
  share = clamp(dot(offset, line) / max(1e-5, dot(line, line)), 0.0, 1.0);
  return length(offset - line * share);
}

/** Тёмная кромка у подошвы и мягкий ореол вокруг. Под поднятой пяткой тень шире и слабее. */
float shadeOfSole(vec4 sole, vec2 lifts) {
  float share;
  float gap = max(0.0, distanceToLine(sole.xy, sole.zw, share) - 0.034);
  float lift = mix(lifts.x, lifts.y, share);
  float edge = 0.02 + lift * 0.9;
  return (0.62 * exp(-gap * gap / (edge * edge)) + 0.3 * exp(-gap * gap / 0.0121)) / (1.0 + lift * 22.0);
}

/** Сколько света доходит до пола под фигурой: тени подошв и слабая тень между ними. */
float lightUnderFigure() {
  float share;
  float gap = distanceToLine((soles[0].xy + soles[0].zw) * 0.5, (soles[1].xy + soles[1].zw) * 0.5, share);
  return (1.0 - shadeOfSole(soles[0], soleLifts[0])) * (1.0 - shadeOfSole(soles[1], soleLifts[1])) *
    (1.0 - 0.14 * exp(-gap * gap / 0.06));
}

void main() {`

const FRAGMENT_LIGHT = /* glsl */ `
  outgoingLight *= mix(1.0, lightUnderFigure(), soleShade * (1.0 - smoothstep(0.0, 0.12, vRoomPosition.y)));
  outgoingLight = mix(outgoingLight, diffuseColor.rgb * ${FLOOR_FRONT.level.toFixed(3)},
    smoothstep(${FLOOR_FRONT.from.toFixed(3)}, ${FLOOR_FRONT.to.toFixed(3)}, vRoomPosition.z));
#include <opaque_fragment>`

/** Добавляет полу контактные тени под подошвами: отдельной отрисовки у них нет. */
export const installFloorShader = (material: Material, uniforms: FloorUniforms): void => {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = insert(shader.vertexShader, {
      'void main() {': VERTEX_HEAD,
      '#include <worldpos_vertex>': VERTEX_SHADOW,
    })
    shader.fragmentShader = insert(shader.fragmentShader, {
      'void main() {': FRAGMENT_HEAD,
      '#include <opaque_fragment>': FRAGMENT_LIGHT,
    })
  }
}

/** Меняет куски шейдера. Бросает ошибку, если в этой версии three.js такого места больше нет. */
const insert = (source: string, parts: Readonly<Record<string, string>>): string =>
  Object.entries(parts).reduce((result, [place, part]) => {
    if (!result.includes(place)) throw new Error(`Cannot change the floor shader: three.js has no "${place}" in it`)
    return result.replace(place, part)
  }, source)

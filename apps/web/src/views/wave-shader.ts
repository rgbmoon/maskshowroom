import type { Color, Vector2 } from 'three'

import { WAVE_EDGE, WAVE_RING } from './constants'
import { SHADER_PLACE } from './shader'
import type { ShaderExtension } from './shader'
import type { WaveSide } from './types'

/** Круг волны, один на всю сцену. Числа меняются в каждом кадре, поэтому объекты те же, что ушли в шейдер. */
export type WaveUniforms = {
  /** Размер канваса, CSS-пиксели. */
  readonly waveSize: { value: Vector2 }
  /** Центр круга, CSS-пиксели от левого нижнего угла канваса. */
  readonly waveCenter: { value: Vector2 }
  readonly waveRadius: { value: number }
  /** Рассеянный свет снаружи круга, уже с его силой. */
  readonly waveAmbient: { value: Color }
}

const number = (value: number): string => value.toFixed(4)

// Точка экрана берётся из вершин, а не из `gl_FragCoord`: от плотности канваса и ступени качества она не зависит
const VERTEX_HEAD = /* glsl */ `
varying vec4 vWaveClip;
void main() {`

const VERTEX_POINT = /* glsl */ `#include <project_vertex>
  vWaveClip = gl_Position;`

// Доля нового цвета — `waveShare`. Вдали от границы она ровно 0 или 1, а ободок — ровно 0: в покое цвета те же, что без волны
const FRAGMENT_HEAD = /* glsl */ `
varying vec4 vWaveClip;
uniform vec2 waveSize;
uniform vec2 waveCenter;
uniform float waveRadius;
uniform vec3 waveAmbient;

void main() {
  float waveGap = distance((vWaveClip.xy / vWaveClip.w * 0.5 + 0.5) * waveSize, waveCenter) - waveRadius;
  float waveShare = 1.0 - smoothstep(-${number(WAVE_EDGE)}, ${number(WAVE_EDGE)}, waveGap);`

const FRAGMENT_AMBIENT = /* glsl */ `#include <lights_fragment_begin>
#ifdef RE_IndirectDiffuse
  irradiance = mix(waveAmbient, irradiance, waveShare);
#endif`

const FRAGMENT_RING = /* glsl */ `
  float waveAway = min(abs(waveGap) / ${number(WAVE_RING.width)}, 8.0);
  outgoingLight *= 1.0 + ${number(WAVE_RING.brightness)} * step(waveAway, 4.0) * exp(-waveAway * waveAway);
#include <opaque_fragment>`

/** Граница волны, ободок вдоль неё и рассеянный свет по обе стороны. Материалу без освещения свет не нужен. */
export const waveShader = (uniforms: WaveUniforms, isLit = true): ShaderExtension => ({
  name: isLit ? 'wave' : 'wave-unlit',
  uniforms,
  vertex: { [SHADER_PLACE.main]: VERTEX_HEAD, [SHADER_PLACE.projected]: VERTEX_POINT },
  fragment: {
    [SHADER_PLACE.main]: FRAGMENT_HEAD,
    [SHADER_PLACE.result]: FRAGMENT_RING,
    ...(isLit && { [SHADER_PLACE.lights]: FRAGMENT_AMBIENT }),
  },
})

/** Два цвета материала: свой внутри круга, `previous` — снаружи. Ставится после `waveShader`. */
export const wavePaintShader = (previous: { value: Color }): ShaderExtension => ({
  name: 'wave-paint',
  uniforms: { wavePaint: previous },
  fragment: {
    [SHADER_PLACE.main]: /* glsl */ `
uniform vec3 wavePaint;
void main() {`,
    [SHADER_PLACE.color]: 'vec4 diffuseColor = vec4( mix( wavePaint, diffuse, waveShare ), opacity );',
  },
})

/** Показывает материал только по одну сторону границы. Ставится после `waveShader`. */
export const waveSideShader = (side: { value: WaveSide }): ShaderExtension => ({
  name: 'wave-side',
  uniforms: { waveSide: side },
  fragment: {
    [SHADER_PLACE.main]: /* glsl */ `
uniform float waveSide;
void main() {`,
    [SHADER_PLACE.color]: /* glsl */ `if ( waveSide * ( waveShare - 0.5 ) < 0.0 ) discard;
  ${SHADER_PLACE.color}`,
  },
})

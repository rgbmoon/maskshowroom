import type { Color, Texture, Vector4 } from 'three'

import { SHADER_PLACE } from './shader'
import type { ShaderExtension } from './shader'

/** Одна надпись на стене. Объекты те же, что ушли в шейдер. */
export type WordUniforms = {
  /** Белые буквы на чёрном. Пустая текстура — надписи нет. */
  readonly letters: { value: Texture | null }
  /** Левый нижний угол на стене, метры, и сколько надписей поместилось бы в метре по ширине и высоте. */
  readonly place: { value: Vector4 }
  readonly color: { value: Color }
  readonly opacity: { value: number }
}

/** Надписи снаружи круга волны и внутри него. */
export type WordPair = { readonly outside: WordUniforms; readonly inside: WordUniforms }

const FRAGMENT_HEAD = /* glsl */ `
uniform sampler2D wordLettersOut;
uniform vec4 wordPlaceOut;
uniform vec3 wordColorOut;
uniform float wordOpacityOut;
uniform sampler2D wordLettersIn;
uniform vec4 wordPlaceIn;
uniform vec3 wordColorIn;
uniform float wordOpacityIn;

/** Стена с надписью. Высота и ширина считаются по самой комнате: на полу и скруглении буквам места нет. */
vec3 withWord(vec3 wall, sampler2D letters, vec4 place, vec3 color, float opacity) {
  vec2 point = (vRoomPosition.xy - place.xy) * place.zw;
  vec2 inside = step(vec2(0.0), point) * step(point, vec2(1.0));
  return mix(wall, color, texture2D(letters, point).r * inside.x * inside.y * opacity);
}

void main() {`

const FRAGMENT_COLOR = /* glsl */ `
  vec3 wallOut = withWord(wavePaint, wordLettersOut, wordPlaceOut, wordColorOut, wordOpacityOut);
  vec3 wallIn = withWord(diffuse, wordLettersIn, wordPlaceIn, wordColorIn, wordOpacityIn);
  vec4 diffuseColor = vec4(mix(wallOut, wallIn, waveShare), opacity);`

/**
 * Надпись — цвет самой стены, а не меш перед ней: свет и тень маски ложатся на буквы без отдельной отрисовки. Цвета по обе
 * стороны границы выбирает она же. Ставится после `floorShader` и `waveShader`.
 */
export const wordShader = ({ outside, inside }: WordPair, wavePaint: { value: Color }): ShaderExtension => ({
  name: 'word',
  uniforms: {
    wavePaint,
    wordLettersOut: outside.letters,
    wordPlaceOut: outside.place,
    wordColorOut: outside.color,
    wordOpacityOut: outside.opacity,
    wordLettersIn: inside.letters,
    wordPlaceIn: inside.place,
    wordColorIn: inside.color,
    wordOpacityIn: inside.opacity,
  },
  fragment: {
    [SHADER_PLACE.main]: `\nuniform vec3 wavePaint;${FRAGMENT_HEAD}`,
    [SHADER_PLACE.color]: FRAGMENT_COLOR,
  },
})

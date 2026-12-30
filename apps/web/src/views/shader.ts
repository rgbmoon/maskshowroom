import type { IUniform, Material, WebGLProgramParametersWithUniforms } from 'three'

/** Добавка к готовому шейдеру three.js. Ключи `vertex` и `fragment` — места в нём, значения — чем их заменить. */
export type ShaderExtension = {
  /** Входит в ключ программы: у разных добавок он разный. */
  readonly name: string
  readonly uniforms: Readonly<Record<string, IUniform>>
  readonly vertex?: Readonly<Record<string, string>>
  readonly fragment?: Readonly<Record<string, string>>
}

/** Места, с которых начинаются вставки. Вставка сохраняет само место: следующая добавка ищет его же. */
export const SHADER_PLACE = {
  main: 'void main() {',
  projected: '#include <project_vertex>',
  world: '#include <worldpos_vertex>',
  color: 'vec4 diffuseColor = vec4( diffuse, opacity );',
  lights: '#include <lights_fragment_begin>',
  result: '#include <opaque_fragment>',
} as const

/**
 * Дополняет шейдер материала. Добавки применяются по порядку: следующая видит переменные предыдущих. Материалы с одними
 * и теми же добавками делят программу, а числа у каждого свои.
 */
export const extendShader = (material: Material, extensions: readonly ShaderExtension[]): void => {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    for (const { uniforms, vertex = {}, fragment = {} } of extensions) {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = insert(shader.vertexShader, vertex)
      shader.fragmentShader = insert(shader.fragmentShader, fragment)
    }
  }
  const key = extensions.map(({ name }) => name).join(' ')
  material.customProgramCacheKey = () => key
}

/** Меняет куски шейдера. Бросает ошибку, если в этой версии three.js такого места больше нет. */
const insert = (source: string, parts: Readonly<Record<string, string>>): string =>
  Object.entries(parts).reduce((result, [place, part]) => {
    if (!result.includes(place)) throw new Error(`Cannot change the shader: three.js has no "${place}" in it`)
    // Функция, а не строка: `$` в шейдере ничего не значит
    return result.replace(place, () => part)
  }, source)

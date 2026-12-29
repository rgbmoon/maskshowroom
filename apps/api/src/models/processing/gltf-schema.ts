import { z } from 'zod'

import { SHADOW_NODE_NAME } from '@maskshowroom/contracts/constants'

// Схема — белый список. `z.object` отбрасывает незнакомые поля, поэтому имена, `extras`, авторство, камеры, свет, анимации
// и чужие расширения до библиотеки не доходят. Новое поле попадает в результат, только если его сюда добавить.

const index = z.int().nonnegative()
const size = z.int().nonnegative()
const count = z.int().positive()
const vec2 = z.tuple([z.number(), z.number()])
const vec3 = z.tuple([z.number(), z.number(), z.number()])
const vec4 = z.tuple([z.number(), z.number(), z.number(), z.number()])

const textureInfo = z.object({
  index,
  texCoord: index.optional(),
  extensions: z
    .object({
      KHR_texture_transform: z
        .object({
          offset: vec2.optional(),
          rotation: z.number().optional(),
          scale: vec2.optional(),
          texCoord: index.optional(),
        })
        .optional(),
    })
    .optional(),
})

/**
 * Номер развёртки из KHR_texture_transform главнее основного. Библиотека при чистке смотрит только на основной и удалила
 * бы нужную развёртку, поэтому номер переезжает туда.
 */
const moveTexCoord = <T extends z.infer<typeof textureInfo>>(info: T): T => {
  const transform = info.extensions?.KHR_texture_transform
  if (transform?.texCoord === undefined) return info

  const { texCoord, ...rest } = transform
  return { ...info, texCoord, extensions: { KHR_texture_transform: rest } }
}

const factor = z.number().optional()
const texture = textureInfo.transform(moveTexCoord).optional()
const normalTexture = textureInfo.extend({ scale: factor }).transform(moveTexCoord).optional()
const occlusionTexture = textureInfo.extend({ strength: factor }).transform(moveTexCoord).optional()

const materialExtensions = z.object({
  KHR_materials_anisotropy: z
    .object({ anisotropyStrength: factor, anisotropyRotation: factor, anisotropyTexture: texture })
    .optional(),
  KHR_materials_clearcoat: z
    .object({
      clearcoatFactor: factor,
      clearcoatTexture: texture,
      clearcoatRoughnessFactor: factor,
      clearcoatRoughnessTexture: texture,
      clearcoatNormalTexture: normalTexture,
    })
    .optional(),
  KHR_materials_dispersion: z.object({ dispersion: factor }).optional(),
  KHR_materials_emissive_strength: z.object({ emissiveStrength: factor }).optional(),
  KHR_materials_ior: z.object({ ior: factor }).optional(),
  KHR_materials_iridescence: z
    .object({
      iridescenceFactor: factor,
      iridescenceTexture: texture,
      iridescenceIor: factor,
      iridescenceThicknessMinimum: factor,
      iridescenceThicknessMaximum: factor,
      iridescenceThicknessTexture: texture,
    })
    .optional(),
  KHR_materials_sheen: z
    .object({
      sheenColorFactor: vec3.optional(),
      sheenColorTexture: texture,
      sheenRoughnessFactor: factor,
      sheenRoughnessTexture: texture,
    })
    .optional(),
  KHR_materials_specular: z
    .object({
      specularFactor: factor,
      specularTexture: texture,
      specularColorFactor: vec3.optional(),
      specularColorTexture: texture,
    })
    .optional(),
  KHR_materials_transmission: z.object({ transmissionFactor: factor, transmissionTexture: texture }).optional(),
  KHR_materials_unlit: z.object({}).optional(),
  KHR_materials_volume: z
    .object({
      thicknessFactor: factor,
      thicknessTexture: texture,
      attenuationDistance: factor,
      attenuationColor: vec3.optional(),
    })
    .optional(),
})

const material = z.object({
  pbrMetallicRoughness: z
    .object({
      baseColorFactor: vec4.optional(),
      baseColorTexture: texture,
      metallicFactor: factor,
      roughnessFactor: factor,
      metallicRoughnessTexture: texture,
    })
    .optional(),
  normalTexture,
  occlusionTexture,
  emissiveTexture: texture,
  emissiveFactor: vec3.optional(),
  alphaMode: z.enum(['OPAQUE', 'MASK', 'BLEND']).optional(),
  alphaCutoff: factor,
  doubleSided: z.boolean().optional(),
  extensions: materialExtensions.optional(),
})

/** Правила сочетания полей — из спецификации EXT_meshopt_compression: распаковщик на них полагается. */
const meshoptView = z
  .object({
    buffer: index,
    byteOffset: size.optional(),
    byteLength: size,
    byteStride: z.int().min(2).max(256),
    count,
    mode: z.enum(['ATTRIBUTES', 'TRIANGLES', 'INDICES']),
    filter: z.enum(['NONE', 'OCTAHEDRAL', 'QUATERNION', 'EXPONENTIAL']).optional(),
  })
  .refine(({ mode, byteStride, count: items, filter = 'NONE' }) => {
    if (mode !== 'ATTRIBUTES') {
      return (byteStride === 2 || byteStride === 4) && filter === 'NONE' && (mode === 'INDICES' || items % 3 === 0)
    }
    if (filter === 'OCTAHEDRAL') return byteStride === 4 || byteStride === 8
    if (filter === 'QUATERNION') return byteStride === 8
    return byteStride % 4 === 0
  })

const accessor = z.object({
  bufferView: index.optional(),
  byteOffset: size.optional(),
  componentType: z.literal([5120, 5121, 5122, 5123, 5125, 5126]),
  normalized: z.boolean().optional(),
  count,
  type: z.enum(['SCALAR', 'VEC2', 'VEC3', 'VEC4', 'MAT2', 'MAT3', 'MAT4']),
  sparse: z
    .object({
      count,
      indices: z.object({
        bufferView: index,
        byteOffset: size.optional(),
        componentType: z.literal([5121, 5123, 5125]),
      }),
      values: z.object({ bufferView: index, byteOffset: size.optional() }),
    })
    .optional(),
})

/** Свои атрибуты вида `_NAME` сайту не нужны, а имя может назвать автора. */
const VERTEX_ATTRIBUTE = /^(POSITION|NORMAL|TANGENT|(TEXCOORD|COLOR|JOINTS|WEIGHTS)_\d)$/

const attributes = z
  .record(z.string(), z.unknown())
  .transform((all) => Object.fromEntries(Object.entries(all).filter(([name]) => VERTEX_ATTRIBUTE.test(name))))
  .pipe(z.record(z.string(), index))

const node = z.object({
  // Чужие имена дальше не идут, а по этому сайт находит копию для тени
  name: z.literal(SHADOW_NODE_NAME).optional().catch(undefined),
  children: z.array(index).optional(),
  mesh: index.optional(),
  skin: index.optional(),
  matrix: z.array(z.number()).length(16).optional(),
  translation: vec3.optional(),
  rotation: vec4.optional(),
  scale: vec3.optional(),
  weights: z.array(z.number()).optional(),
})

const alternativeSource = z.object({ source: index }).optional()

export const gltfSchema = z.object({
  asset: z.object({ version: z.string().regex(/^2\.\d+$/) }),
  extensionsUsed: z.array(z.string()).default([]),
  extensionsRequired: z.array(z.string()).default([]),
  buffers: z
    .array(
      z.object({
        uri: z.string().optional(),
        byteLength: count,
        extensions: z
          .object({ EXT_meshopt_compression: z.object({ fallback: z.boolean().optional() }).optional() })
          .optional(),
      })
    )
    .default([]),
  bufferViews: z
    .array(
      z.object({
        buffer: index,
        byteOffset: size.optional(),
        byteLength: count,
        byteStride: z.int().min(4).max(252).optional(),
        extensions: z.object({ EXT_meshopt_compression: meshoptView.optional() }).optional(),
      })
    )
    .default([]),
  accessors: z.array(accessor).default([]),
  images: z.array(z.object({ uri: z.string().optional(), bufferView: index.optional() })).default([]),
  samplers: z
    .array(
      z.object({
        magFilter: z.literal([9728, 9729]).optional(),
        minFilter: z.literal([9728, 9729, 9984, 9985, 9986, 9987]).optional(),
        wrapS: z.literal([33071, 33648, 10497]).optional(),
        wrapT: z.literal([33071, 33648, 10497]).optional(),
      })
    )
    .default([]),
  textures: z
    .array(
      z.object({
        sampler: index.optional(),
        source: index.optional(),
        extensions: z.object({ EXT_texture_webp: alternativeSource, EXT_texture_avif: alternativeSource }).optional(),
      })
    )
    .default([]),
  materials: z.array(material).default([]),
  meshes: z
    .array(
      z.object({
        primitives: z.array(
          z.object({
            attributes,
            indices: index.optional(),
            material: index.optional(),
            mode: z.literal([0, 1, 2, 3, 4, 5, 6]).default(4),
            // Содержимое морф-форм не нужно: важно только, что они есть
            targets: z.unknown().optional(),
          })
        ),
        weights: z.array(z.number()).optional(),
      })
    )
    .default([]),
  skins: z
    .array(z.object({ inverseBindMatrices: index.optional(), skeleton: index.optional(), joints: z.array(index) }))
    .default([]),
  nodes: z.array(node).default([]),
  scenes: z.array(z.object({ nodes: z.array(index).default([]) })).default([]),
  scene: index.default(0),
})

export type Gltf = z.infer<typeof gltfSchema>

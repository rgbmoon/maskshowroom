import type { BufferGeometry, Material, Object3D, Skeleton, Texture, TextureSource } from 'three'

/** Освобождает всё, что объект и его потомки заняли в памяти видеокарты и браузера. Объект после этого не показывают. */
export const disposeObject = (root: Object3D): void => {
  const resources = new Set<BufferGeometry | Material | Skeleton>()

  root.traverse((node) => {
    const { geometry, material, customDepthMaterial, skeleton } = node as Partial<{
      geometry: BufferGeometry
      material: Material | Material[]
      customDepthMaterial: Material
      skeleton: Skeleton
    }>
    if (geometry) resources.add(geometry)
    if (skeleton) resources.add(skeleton)
    for (const item of [material ?? [], customDepthMaterial ?? []].flat()) resources.add(item)
  })

  disposeTextures([...resources].flatMap((resource) => ('isMaterial' in resource ? texturesOf(resource) : [])))
  for (const resource of resources) resource.dispose()
}

/** Освобождает текстуры вместе с их картинками: `ImageBitmap` держит память, пока его не закроют. */
export const disposeTextures = (textures: Iterable<Texture>): void => {
  const sources = new Set<TextureSource<unknown>>()

  for (const texture of new Set(textures)) {
    sources.add(texture.source)
    texture.dispose()
  }

  // Одну картинку могут делить несколько текстур
  for (const { data } of sources) {
    if (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap) data.close()
  }
}

const texturesOf = (material: Material): Texture[] => Object.values(material).filter(isTexture)

const isTexture = (value: unknown): value is Texture =>
  typeof value === 'object' && value !== null && 'isTexture' in value

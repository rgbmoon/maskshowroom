/** Сигнатура GLB, `glTF` в порядке little-endian. */
export const GLB_MAGIC = 0x46546c67
export const GLB_VERSION = 2
export const GLB_HEADER_BYTES = 12
export const GLB_CHUNK_HEADER_BYTES = 8
export const GLB_CHUNK = { json: 0x4e4f534a, bin: 0x004e4942 } as const

// ------------------------------------------------------------------------------------------------- пределы разбора
//
// Файл в 90 МБ может описать в сотни раз больше данных: общие буферы, сжатие, пустые массивы. Пределы с запасом вмещают
// маску в миллион с лишним треугольников и считаются по JSON, до распаковки.

/** JSON описывает структуру, а не данные: у маски это десятки килобайт. */
export const JSON_MAX_BYTES = 8 * 1024 * 1024

/**
 * Распакованная геометрия. Массив считается столько раз, сколько примитивов на него ссылается: при сжатии библиотека
 * делает копию на каждый примитив. Миллион треугольников без общих вершин — около 100 МБ.
 */
export const GEOMETRY_MAX_BYTES = 256 * 1024 * 1024

export const NODES_MAX = 5000
/** Узлы обходятся рекурсией и в библиотеке, и в браузере. */
export const NODE_DEPTH_MAX = 64
export const PRIMITIVES_MAX = 4096
/** Треугольники сцены вместе с повторами: один меш могут показывать много узлов. */
export const TRIANGLES_MAX = 10_000_000
/** Материалы сравниваются попарно. */
export const MATERIALS_MAX = 256

/** Время разбора скелетов растёт как квадрат их числа. */
export const SKINS_MAX = 16
/** Суставы всех скелетов вместе. */
export const JOINTS_MAX = 1024

export const IMAGES_MAX = 64
/** Одна картинка: 8192 × 8192, около 270 МБ в памяти. */
export const IMAGE_MAX_PIXELS = 8192 * 8192
/**
 * Все картинки вместе, 12 текстур 4096 × 4096. Нецветная такая текстура занимает ядро на 13 с, а запрос на загрузку
 * должен уложиться в 100 с, после которых соединение обрывает Cloudflare.
 */
export const IMAGES_MAX_PIXELS = 12 * 4096 * 4096

// ------------------------------------------------------------------------------------------------------ расширения

/** Расширения, без которых модель не прочитать и которые понимают и gltf-transform, и загрузчик three.js. */
export const SUPPORTED_EXTENSIONS: ReadonlySet<string> = new Set([
  'EXT_meshopt_compression',
  'EXT_texture_avif',
  'EXT_texture_webp',
  'KHR_materials_anisotropy',
  'KHR_materials_clearcoat',
  'KHR_materials_dispersion',
  'KHR_materials_emissive_strength',
  'KHR_materials_ior',
  'KHR_materials_iridescence',
  'KHR_materials_sheen',
  'KHR_materials_specular',
  'KHR_materials_transmission',
  'KHR_materials_unlit',
  'KHR_materials_volume',
  'KHR_mesh_quantization',
  'KHR_texture_transform',
])

/** Удаляются намеренно, поэтому не мешают, даже когда файл называет их обязательными. */
export const DISCARDED_EXTENSIONS: ReadonlySet<string> = new Set(['KHR_lights_punctual', 'KHR_xmp', 'KHR_xmp_json_ld'])

/** Без этих расширений модель показалась бы неверно, даже если файл называет их необязательными. */
export const REJECTED_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ['KHR_draco_mesh_compression', 'The model uses Draco compression. Export it again without compression'],
  [
    'KHR_materials_pbrSpecularGlossiness',
    'The model uses outdated specular-glossiness materials. Convert them to metallic-roughness and export again',
  ],
  ['KHR_texture_basisu', 'The model uses KTX2 textures. Export it again with PNG or JPEG textures'],
  [
    'EXT_mesh_gpu_instancing',
    'The model uses GPU instancing. Convert the instances to regular meshes and export again',
  ],
])

// ---------------------------------------------------------------------------------------------------------- сжатие

/** Масштаб, который заменяет нулевой: с нулём матрицу узла не разложить, а на экране разницы нет. */
export const MIN_SCALE = 1e-9

/** Сколько текстур сжимается сразу. Нецветная 4096 × 4096 занимает одно ядро на десяток секунд. */
export const TEXTURE_CONCURRENCY = 3

/** Цветные текстуры: потерь не видно и на полном приближении. */
export const COLOR_TEXTURE_QUALITY = 90

/** Нецветные: обычный WebP портит нормали прореживанием цвета, поэтому сжатие почти без потерь. */
export const DATA_TEXTURE_QUALITY = 60

/**
 * Разрядность вершин. Развёртка — 16 бит: при 12 шаг равен целому пикселю текстуры 4096. Нормали — 12 бит: на глянце
 * при 8 видны полосы.
 */
export const VERTEX_BITS = { position: 16, normal: 12, texcoord: 16, color: 16 } as const

// --------------------------------------------------------------------------------------------------- цвет комнаты

/** Сторона уменьшенной текстуры: узор ещё не сливается в серое. */
export const COLOR_SAMPLE_SIDE = 128

/** Насыщенность, с которой точка участвует в выборе тона. */
export const VIVID_CHROMA = 0.04

/** Доля насыщенной площади, ниже которой маска считается почти серой. */
export const VIVID_MIN_SHARE = 0.04

export const HUE_BINS = 36
/** Полуширина тона вокруг выбранного пика, градусы. */
export const HUE_SPREAD = 20

export const ROOM_CHROMA_MAX = 0.135
/** Ниже этой насыщенности цвет почти серый и получает `ROOM_NEUTRAL_CHROMA`. */
export const ROOM_NEUTRAL_LIMIT = 0.02
export const ROOM_NEUTRAL_CHROMA = 0.012
/** Тон для чисто серой маски, градусы OKLCH: тёплый. */
export const ROOM_NEUTRAL_HUE = 70

/**
 * Разрешённая светлота: тёмный и светлый отрезки. Между ними плохо читается и светлый, и тёмный текст. У тёмного
 * отрезка есть запас: стена под светом сцены ещё светлее.
 */
export const ROOM_LIGHTNESS = { min: 0.45, darkMax: 0.5, lightMin: 0.62, max: 0.78 } as const

// -------------------------------------------------------------------------------------------------- лёгкая версия

/**
 * Насколько лёгкая версия вправе отойти от исходной формы, в долях габарита маски: полмиллиметра на маске в 25 см.
 * Измерено на резной личине в 860 тысяч треугольников: при 60 тысячах худшая точка отходит на 0,05 %, а если дойти до
 * самого допуска — на 0,27 %, и прорези глаз теряют меньше 1 % площади.
 */
export const LIGHT_SHAPE_TOLERANCE = 0.002

/** Сколько треугольников лёгкой версии ещё терпим, когда до цели при этом допуске не дойти. */
export const LIGHT_ACCEPTED_TRIANGLES = 90_000

/** Важность свойств вершины рядом с её положением: нормали держат блики на глянце, развёртка — рисунок. */
export const ATTRIBUTE_WEIGHTS = { NORMAL: 1, COLOR: 1, TEXCOORD: 10 } as const

// ------------------------------------------------------------------------------------------------ копия для тени

/** Маске легче этого копия не нужна: тень от неё и так недорогая. */
export const SHADOW_MIN_TRIANGLES = 10_000

/** Тяжелее этого копию не делаем: вершины всех повторов сводятся вместе, и память ушла бы на одну тень. */
export const SHADOW_SOURCE_MAX_TRIANGLES = 3_000_000

/** Сколько треугольников у копии. Край тени от них отходит меньше чем на 1 % её площади. */
export const SHADOW_TARGET_TRIANGLES = 5000

/** Сколько ещё терпим, когда при допуске до цели не дойти: копия едет к посетителю вместе с маской. */
export const SHADOW_ACCEPTED_TRIANGLES = 20_000

/**
 * Насколько копия вправе отойти от формы, в долях габарита маски. До цели хватает и 0,15 %, предел нужен неровным
 * сеткам: при 1 % прорезь в 7 мм теряет до 60 % просвета, при 0,5 % — до 40 %.
 */
export const SHADOW_SHAPE_TOLERANCE = 0.005
